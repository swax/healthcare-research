// Builds the simulated country: people with an age and sex, grouped into households that
// share an income, each person with a set of chronic conditions.
//
// A household here is a family unit: people who share income and can share insurance.
// Roommates and relatives who only share an address count separately, so there are more
// and smaller units than in the census (about 170M, close to the number of tax returns).
//
// Each agent stands for `weight` real people. Ages are laid out evenly rather than drawn at
// random, so the age structure is exact at any sample size.
import type { Params } from './params.ts';
import { inverseNormal, pick, Rng, shuffle } from './rng.ts';
import { bandOf, bit, CONDITIONS, type Condition } from './types.ts';

/** Purposes for random streams. Each number names one independent use of chance. */
export const DRAW = {
  layout: 1,
  household: 2,
  health: 3,
  work: 4,
  coverage: 5,
  plan: 6,
  market: 7,
  firm: 8,
  town: 9,
  care: 100, // care streams use 100 + item index
} as const;

export interface Population {
  n: number;
  /** Real people per agent. */
  weight: number;
  age: Uint8Array;
  female: Uint8Array;
  /** Bit mask over CONDITIONS. */
  conditions: Uint32Array;
  /** Shared frailty, standard normal; higher is sicker. */
  frailty: Float32Array;
  /** Readiness to seek care at the same level of health, standard normal. */
  careSeeking: Float32Array;
  employed: Uint8Array;
  /** 1 for the mother of a newborn in the same household. */
  gaveBirth: Uint8Array;
  household: Int32Array;
  households: {
    n: number;
    /** Members of household h are the agents start[h] .. start[h] + size[h] - 1. */
    start: Int32Array;
    size: Uint8Array;
    /** Income as a multiple of the poverty line for that household size. */
    fpl: Float32Array;
    /** Income in dollars. */
    income: Float32Array;
  };
}

interface Draft {
  age: number;
  female: boolean;
}

/** Ages and sexes in exact proportion to the census bands. */
function layOutPeople(P: Params['people'], n: number): Draft[] {
  const edges = P.ageBands;
  const shares = P.ageShares;
  const total = shares.reduce((s, x) => s + x, 0);
  const people: Draft[] = [];
  let band = 0;
  let before = 0;
  for (let i = 0; i < n; i++) {
    const u = ((i + 0.5) / n) * total;
    while (band < shares.length - 1 && u > before + shares[band]!) before += shares[band++]!;
    const lo = edges[band]!;
    const hi = edges[band + 1]!;
    const within = Math.min(0.999, (u - before) / shares[band]!);
    // Survivors thin out quickly past 75, so the top bands lean young.
    const lean = lo >= 85 ? 1.9 : lo >= 75 ? 1.2 : 1;
    const age = Math.floor(lo + within ** lean * (hi - lo));
    // A golden-ratio sequence spreads the two sexes evenly along the age ladder.
    const female = (i * 0.6180339887498949) % 1 < P.femaleShare[band]!;
    people.push({ age, female });
  }
  return people;
}

/** Piles of people by age, so a household can ask for "a woman of about 34". */
class Shelf {
  #piles: Draft[][] = Array.from({ length: 101 }, () => []);

  constructor(people: Draft[], rng: Rng) {
    for (const p of shuffle(people, rng)) this.#piles[p.age]!.push(p);
  }

  take(age: number, reach: number): Draft | null {
    const a = Math.round(age);
    for (let d = 0; d <= reach; d++)
      for (const candidate of d === 0 ? [a] : [a - d, a + d]) {
        const p = this.#piles[candidate]?.pop();
        if (p) return p;
      }
    return null;
  }

  rest(): Draft[] {
    return this.#piles.flat();
  }
}

/** Groups people into households: families with children, couples, singles, adult children. */
function formHouseholds(P: Params['people'], people: Draft[], seed: number): Draft[][] {
  const rng = new Rng().seed(seed, 0, DRAW.household);
  const kids = people.filter((p) => p.age < 18);
  const adults = people.filter((p) => p.age >= 18);
  const youngAtHome: Draft[] = [];
  const independent: Draft[] = [];
  for (const p of adults) {
    const share = p.age < 25 ? P.youngAdultsAtHome[0]! : p.age < 30 ? P.youngAdultsAtHome[1]! : 0;
    (rng.next() < share ? youngAtHome : independent).push(p);
  }
  const women = new Shelf(
    independent.filter((p) => p.female),
    rng,
  );
  const men = new Shelf(
    independent.filter((p) => !p.female),
    rng,
  );
  // Infants are placed first so that each one finds a mother.
  const infants = kids.filter((p) => p.age === 0);
  const older = new Shelf(
    kids.filter((p) => p.age > 0),
    rng,
  );
  const homes: Draft[][] = [];

  const startFamily = (first: Draft): void => {
    const children = [first];
    const extra = pick(rng.next(), P.childrenPerFamily);
    for (let k = 0; k < extra; k++) {
      const spread = first.age === 0 ? 2 + 3 * rng.next() : 3 * rng.normal();
      const sibling = older.take(Math.min(17, Math.max(1, first.age + spread)), 6);
      if (sibling) children.push(sibling);
    }
    const youngest = Math.min(...children.map((c) => c.age));
    const parentAge = Math.min(56, Math.max(18, youngest + 29.5 + 5.6 * rng.normal()));
    const two = rng.next() < P.partnerWithChildren;
    const fatherOnly = !two && youngest > 0 && rng.next() < 0.2;
    const mother = fatherOnly ? null : women.take(parentAge, 14);
    const father = two || fatherOnly ? men.take(parentAge + 2 + 3 * rng.normal(), 14) : null;
    const home = [mother, father].filter((p): p is Draft => p !== null);
    homes.push([...home, ...children]);
  };
  for (const infant of infants) startFamily(infant);
  for (let kid = older.take(9, 17); kid; kid = older.take(rng.next() * 18, 17)) startFamily(kid);

  // Everyone else is a couple or lives alone.
  const partnered = (age: number): number =>
    P.partneredByAge[bandOf([18, 25, 35, 45, 55, 65, 75, 85], age)]!;
  for (const w of shuffle(women.rest(), rng)) {
    const man = rng.next() < partnered(w.age) ? men.take(w.age + 2 + 3 * rng.normal(), 9) : null;
    homes.push(man ? [w, man] : [w]);
  }
  for (const m of men.rest()) homes.push([m]);

  // Grown children move back in with parents of a plausible age.
  const byHeadAge: Draft[][][] = Array.from({ length: 101 }, () => []);
  for (const home of homes)
    if (home[0]!.age >= 36 && home.length < 8) byHeadAge[home[0]!.age]!.push(home);
  for (const p of youngAtHome) {
    let placed = false;
    const target = Math.round(Math.min(66, p.age + 29 + 5.6 * rng.normal()));
    for (let d = 0; d < 20 && !placed; d++)
      for (const a of [target + d, target - d]) {
        const options = byHeadAge[a];
        if (!options?.length) continue;
        options[rng.int(options.length)]!.push(p);
        placed = true;
        break;
      }
    if (!placed) homes.push([p]);
  }
  return shuffle(homes, rng);
}

/** Chance of each condition at this age, before income and frailty are considered. */
function prevalence(P: Params['people'], c: Condition, age: number): number {
  if (c === 'activeCancer') return 0; // decided separately
  return (P.conditions[c] as number[])[bandOf(P.conditionBands, age)]!;
}

const METABOLIC = new Set<Condition>([
  'hypertension',
  'highCholesterol',
  'obesity',
  'diabetes',
  'heartDisease',
  'stroke',
  'kidneyDisease',
]);

export function buildPopulation(P: Params['people'], seed: number, agents: number): Population {
  const people = layOutPeople(P, agents);
  // CDC reports one prevalence per wide age band, so it belongs at the band's average age.
  const bandMean = P.conditionBands.map((lo, i) => {
    const hi = P.conditionBands[i + 1] ?? 101;
    const members = people.filter((p) => p.age >= lo && p.age < hi);
    return members.reduce((s, p) => s + p.age, 0) / Math.max(1, members.length);
  });
  const homes = formHouseholds(P, people, seed);
  const n = agents;
  const pop: Population = {
    n,
    weight: P.population / n,
    age: new Uint8Array(n),
    female: new Uint8Array(n),
    conditions: new Uint32Array(n),
    frailty: new Float32Array(n),
    careSeeking: new Float32Array(n),
    employed: new Uint8Array(n),
    gaveBirth: new Uint8Array(n),
    household: new Int32Array(n),
    households: {
      n: homes.length,
      start: new Int32Array(homes.length),
      size: new Uint8Array(homes.length),
      fpl: new Float32Array(homes.length),
      income: new Float32Array(homes.length),
    },
  };
  const bandWidth = P.conditionBands.map((lo, i) => (P.conditionBands[i + 1] ?? 90) - lo);
  const workAges = [18, 25, 35, 45, 55, 65, 75, 85];
  const rng = new Rng();
  const link = P.healthIncomeLink;

  let i = 0;
  for (let h = 0; h < homes.length; h++) {
    const home = homes[h]!;
    pop.households.start[h] = i;
    pop.households.size[h] = home.length;
    // One latent number captures how well off the household is; it drives work, pay and health.
    const lone = home.some((p) => p.age < 18) && home.filter((p) => p.age >= 18).length === 1;

    const means =
      rng.seed(seed, h, DRAW.household + 1000).normal() - (lone ? P.singleParentGap : 0);
    let earners = 0;
    let motherPlaced = false;
    const hasInfant = home.some((p) => p.age === 0);
    for (const p of home) {
      pop.age[i] = p.age;
      pop.female[i] = p.female ? 1 : 0;
      pop.household[i] = h;
      if (hasInfant && !motherPlaced && p.female && p.age >= 18 && p.age <= 56) {
        pop.gaveBirth[i] = 1;
        motherPlaced = true;
      }

      // Health: conditions share a frailty factor (and a metabolic one), so they cluster.
      rng.seed(seed, i, DRAW.health);
      const frailty = rng.normal();
      const metabolic = rng.normal();
      const band = bandOf(P.conditionBands, p.age);
      const slope = band >= 2 ? P.conditionAgeSlope : 0;
      const drift = slope * (p.age - bandMean[band]!);
      const driftVariance = (slope * bandWidth[band]!) ** 2 / 12;
      let mask = 0;
      for (const c of CONDITIONS) {
        const own = rng.normal(); // drawn even if unused, to keep the stream aligned
        const base = prevalence(P, c, p.age);
        if (base <= 0) continue;
        const m = METABOLIC.has(c) ? P.metabolicLoading : 0;
        const f = P.sharedFrailty;
        const latent =
          f * frailty + m * metabolic + Math.sqrt(1 - f * f - m * m) * own + drift - link * means;
        const spread = Math.sqrt(1 + driftVariance + link * link);
        if (latent > inverseNormal(1 - base) * spread) mask |= bit(c);
      }
      const inTreatment = rng.next();
      if (mask & bit('cancer') && inTreatment < P.activeCancerShare) mask |= bit('activeCancer');
      pop.conditions[i] = mask >>> 0;
      pop.frailty[i] = (frailty - link * means) / Math.sqrt(1 + link * link);
      const readiness = rng.normal();
      const { ages, share, level } = P.rarelySeeksCare;
      pop.careSeeking[i] = rng.next() < share[bandOf(ages, p.age)]! ? level : readiness;

      // Work.
      if (p.age >= 18) {
        let chance = P.employedByAge[bandOf(workAges, p.age)]!;
        if (mask & bit('disability')) chance *= 0.3;
        if (mask & bit('dementia')) chance = 0;
        chance = Math.min(0.97, chance * (1 + 0.1 * means));
        if (rng.seed(seed, i, DRAW.work).next() < chance) {
          pop.employed[i] = 1;
          earners += 1;
        }
      }
      i += 1;
    }

    // Income: a typical level for the number of earners, scaled by how well off they are.
    const retired = earners === 0 && home[0]!.age >= 65;
    const median = retired ? P.medianFplRetired : P.medianFplByEarners[Math.min(2, earners)]!;
    const fpl = median * Math.exp(P.fplSigma * means);
    pop.households.fpl[h] = fpl;
    pop.households.income[h] = fpl * (P.povertyLineOne + (home.length - 1) * P.povertyLineEach);
  }
  return pop;
}
