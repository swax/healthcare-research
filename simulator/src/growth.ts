// Why does health care cost so much more than in 1999, and what would bring that back?
//
// The rise is split into causes that add up. Each simulated year is first put into the same table:
// how many people there are of each age, health and kind of insurance, how often such people use
// each kind of care, and what is paid for it. Then one part of the table after another is switched
// from 1999 to today, in every possible order, and the effect is averaged. So no cause gains or
// loses by its place in the list, and a dollar that two causes bring about together is shared.
//
// The second half tries four ways to get spending back to where it was, step by step.
import { type Item, useFactors } from './care.ts';
import { balances, KINDS_OF_END, providerPath } from './flows.ts';
import { BIG_MARKET, type LeverResult, leversOf, runLever, type Study } from './levers.ts';
import { laborIn, raw, type Year as YearNumber, year1999 } from './load.ts';
import type { Params } from './params.ts';
import { combine, type Policy } from './policy.ts';
import type { Population } from './population.ts';
import { shapley } from './rootcause.ts';
import { moveRepairs } from './sensitivity.ts';
import { INCOME_BANDS, simulate, spendAt } from './simulate.ts';
import {
  before,
  newStudy,
  scalePhysicianMultiple,
  setHospitalMultiple,
  THEN,
  YEAR,
} from './study.ts';
import { bandOf, bit, COV, COVERAGES, GROUPS, PAYERS, SECTORS } from './types.ts';
import { RESPONSIVE, sectorWeights } from './year.ts';

/** Causes that work through the table, and those that are read off the national accounts. */
const SWITCHES = ['ages', 'illness', 'cover', 'care', 'drugs', 'markup', 'unknown'] as const;
export const CAUSES = [...SWITCHES, 'overhead', 'others'] as const;
export type CauseId = (typeof CAUSES)[number];
type Switch = (typeof SWITCHES)[number];

/** What each cause is called, and which of the 50 changes work against it. */
const ABOUT: Record<CauseId, { label: string; against: string[] }> = {
  ages: { label: 'People are older', against: [] },
  illness: { label: 'More people have obesity and diabetes', against: ['prevention'] },
  cover: { label: 'More people are insured', against: [] },
  care: {
    label: 'More care, or costlier care, for the same person',
    against: ['lean', 'low-value'],
  },
  drugs: { label: 'Newer drugs at higher prices', against: ['brand-peers'] },
  markup: {
    label: 'Private plans pay more for the same care',
    against: ['working-market', 'cap150'],
  },
  unknown: { label: 'Not explained', against: [] },
  overhead: { label: 'Running the insurance', against: ['big-bills', 'single-payer'] },
  others: { label: 'Public health, research and buildings', against: [] },
};
/** What people could bring back to the level of 1999, at least in principle. */
const REVERSIBLE: CauseId[] = ['drugs', 'markup', 'overhead', 'illness'];

/** Age groups of five years each; the last one is open. */
const AGES = 18;
/** With neither, obesity, diabetes or both: the illnesses whose number in 1999 is known. */
const HEALTH = 4;
const [OBESE, DIABETIC, BOTH] = [1, 2, 3];
/** Children, adults under 45, adults under 65 and seniors, by their first age group. */
const STAGES = [0, 4, 9, 13];
/** Fewer simulated people than this do not show what a group is like. */
const FEW = 20;

const C = COVERAGES.length;
const S = SECTORS.length;
const Q = PAYERS.length;
const isPrivate = (c: number): boolean => c === COV.employer || c === COV.nongroup;
/** Drugs from the pharmacy, and those given in hospitals and clinics. */
const isDrug = ({ id, side }: Item): boolean =>
  side === 'drug' || id === 'opDrugs' || id === 'clinicInfusions';
/** What private plans bargain over. */
const isBargained = ({ side }: Item): boolean => side === 'hospital' || side === 'physician';

/** One year as a table. Amounts are in today's dollars. */
interface Year {
  items: Item[];
  /** Share of people in each age group. */
  ages: Float64Array;
  /** [age * HEALTH + health]: share of an age group. */
  health: Float64Array;
  /** [(age * HEALTH + health) * C + coverage]: share of those people. */
  cover: Float64Array;
  /** [(age * HEALTH + health) * K + item]: units per person if everybody could get care for free. */
  need: Float64Array;
  /** [(coverage * STAGES + stage) * K + item]: how much more people with a kind of insurance need. */
  sicker: Float64Array;
  /** The same index: how much of what they need they go and get. */
  access: Float64Array;
  /** By item: what Medicare pays. */
  rate: Float64Array;
  /** [coverage * K + item]: what is paid, where Medicare pays 1. */
  multiple: Float64Array;
  /** [private or not, 0 or 1 * S + line]: spending per person in the national accounts. */
  accounts: Float64Array;
  /** The rest of the national accounts, per person, by who receives it. */
  rest: Record<string, number>;
  total: number;
}

const add = (list: Iterable<number>): number => {
  let sum = 0;
  for (const x of list) sum += x;
  return sum;
};
const stageOf = (age: number): number => bandOf(STAGES, age);

/** The group a person is in, by age and health. */
const cellOf = ({ age, conditions }: Population, i: number): number =>
  Math.min(AGES - 1, Math.floor(age[i]! / 5)) * HEALTH +
  (conditions[i]! & bit('obesity') ? OBESE : 0) +
  (conditions[i]! & bit('diabetes') ? DIABETIC : 0);

/** How much of the extra care of people with an illness is due to that illness. */
export interface Extra {
  obesity: number;
  diabetes: number;
}

/**
 * Simulated people with diabetes or obesity are often ill in other ways as well, and not all of that
 * comes from it. So what such a person costs more than others of the same age is set to what
 * studies found that kept other differences apart. Obesity also counts for the diabetes it brings.
 */
export function extraOf({ base }: Study, at: 'v' | 'lo' | 'hi' = 'v'): Extra {
  const { pop } = base.world;
  const count = new Float64Array(AGES * HEALTH);
  const spent = new Float64Array(count.length);
  for (let i = 0; i < pop.n; i++) {
    const cell = cellOf(pop, i);
    count[cell]! += 1;
    spent[cell]! += base.outcome.personTotal[i]!;
  }
  let [diabetic, diabetes] = [0, 0];
  let [obese, obesity, through] = [0, 0, 0];
  for (let first = 0; first < count.length; first += HEALTH) {
    const n = (health: number): number => count[first + health]!;
    const each = (health: number): number => spent[first + health]! / n(health);
    if ([0, OBESE, DIABETIC, BOTH].some((health) => n(health) < FEW)) continue;
    const more = [each(DIABETIC) - each(0), each(BOTH) - each(OBESE)] as const;
    diabetic += n(DIABETIC) + n(BOTH);
    diabetes += n(DIABETIC) * more[0] + n(BOTH) * more[1];
    const [plain, heavy] = [n(0) + n(DIABETIC), n(OBESE) + n(BOTH)];
    obese += heavy;
    obesity += n(OBESE) * (each(OBESE) - each(0)) + n(BOTH) * (each(BOTH) - each(DIABETIC));
    through += heavy * (n(BOTH) / heavy - n(DIABETIC) / plain) * more[1];
  }
  const { diabetesCost, obesityCost } = year1999;
  const own = diabetesCost[at] / (diabetes / diabetic);
  return {
    diabetes: own,
    obesity: Math.max(0, (obesityCost[at] - (own * through) / obese) / (obesity / obese)),
  };
}

/** Let the illnesses explain only their own part of the extra need. Each age keeps its average. */
function ownPart(need: Float64Array, health: Float64Array, K: number, extra: Extra): Float64Array {
  const out = new Float64Array(need.length);
  for (let first = 0; first < AGES * HEALTH; first += HEALTH)
    for (let k = 0; k < K; k++) {
      const [none, obese, diabetic, both] = [0, OBESE, DIABETIC, BOTH].map(
        (x) => need[(first + x) * K + k]!,
      ) as [number, number, number, number];
      const more = [
        0,
        extra.obesity * (obese - none),
        extra.diabetes * (diabetic - none),
        extra.obesity * (obese - none) + extra.diabetes * (both - obese),
      ];
      let average = 0;
      for (let x = 0; x < HEALTH; x++)
        average += health[first + x]! * (need[(first + x) * K + k]! - more[x]!);
      for (let x = 0; x < HEALTH; x++) out[(first + x) * K + k] = average + more[x]!;
    }
  return out;
}

/** Put one simulated year into the table. */
export function tableOf({ base }: Study, extra: Extra, worth = 1): Year {
  const { world, accounts, outcome } = base;
  const { pop, cov, items, needs, params } = world;
  const K = items.length;
  const wanted = items.filter((x) => x.id !== 'quickVisit');
  /** Expected use, with a hospital stay counted by what it takes at that age. */
  const needOf = (i: number, item: Item): number =>
    needs.rate[i * K + item.index]! *
    (item.id === 'inpatient' ? needs.staySeverity[bandOf(params.care.bands, pop.age[i]!)]! : 1);

  const count = new Float64Array(AGES * HEALTH);
  const cover = new Float64Array(AGES * HEALTH * C);
  const need = new Float64Array(AGES * HEALTH * K);
  for (let i = 0; i < pop.n; i++) {
    const cell = cellOf(pop, i);
    count[cell]! += 1;
    cover[cell * C + cov.main[i]!]! += 1;
    for (const item of wanted) need[cell * K + item.index]! += needOf(i, item);
  }
  // A group with too few people is taken to be like the same group a little younger or older.
  const like = (cell: number): number => {
    for (let step = 0; step < AGES; step++)
      for (const x of [cell - step * HEALTH, cell + step * HEALTH])
        if (x >= 0 && x < count.length && count[x]! >= FEW) return x;
    return cell;
  };
  const perPerson = (sums: Float64Array, width: number): Float64Array =>
    sums.map((_, x) => {
      const from = like(Math.floor(x / width));
      return sums[from * width + (x % width)]! / count[from]!;
    });
  const ages = new Float64Array(AGES);
  count.forEach((n, cell) => (ages[Math.floor(cell / HEALTH)]! += n));
  const health = count.map((n, cell) => n / ages[Math.floor(cell / HEALTH)]!);
  const year = {
    ages: ages.map((n) => n / pop.n),
    health,
    cover: perPerson(cover, C),
    need: ownPart(perPerson(need, K), health, K, extra),
  };

  // People with one kind of insurance can be sicker than others of the same age. That is not what
  // the insurance does to them, so it is kept apart from how much of their need it lets them meet.
  const usual = new Float64Array(C * STAGES.length * K);
  const theirs = new Float64Array(usual.length);
  const got = new Float64Array(usual.length);
  const factors = new Float64Array(GROUPS.length);
  for (let i = 0; i < pop.n; i++) {
    const cell = cellOf(pop, i);
    const c = cov.main[i]!;
    const row = (c * STAGES.length + stageOf(Math.floor(cell / HEALTH))) * K;
    useFactors(params.care, c, world.patientShare[i]!, factors);
    for (const item of wanted) {
      const x = needOf(i, item);
      usual[row + item.index]! += year.need[cell * K + item.index]!;
      theirs[row + item.index]! += x;
      got[row + item.index]! += RESPONSIVE.has(item.kind) ? x * factors[item.group]! : x;
    }
  }
  const ratio = (a: Float64Array, b: Float64Array): Float64Array =>
    a.map((x, at) => (b[at]! > 0 ? x / b[at]! : NaN));

  // Prices as they were published, without the correction to the national accounts.
  const raw = simulate(world, outcome.policy, {});
  const multiple = new Float64Array(C * K);
  for (let c = 0; c < C; c++)
    for (const { index } of wanted) {
      let paid = 0;
      for (let b = 0; b < INCOME_BANDS.length; b++)
        for (let q = 0; q < Q; q++) paid += raw.spend[spendAt(world, c, b, index, q)]!;
      multiple[c * K + index] = paid / raw.value[c * K + index]!;
    }

  // What the national accounts say. Money that no simulated person brings in counts as public.
  const perHead = worth / (pop.n * pop.weight);
  const lines = new Float64Array(2 * S);
  const { split } = sectorWeights(items, base.calibration);
  for (let c = 0; c < C; c++)
    for (let k = 0; k < K; k++)
      for (let s = 0; s < S; s++) {
        const share = split[(c * K + k) * S + s]!;
        if (share === 0) continue;
        for (let b = 0; b < INCOME_BANDS.length; b++)
          for (let q = 0; q < Q; q++)
            lines[(isPrivate(c) ? S : 0) + s]! +=
              outcome.spend[spendAt(world, c, b, k, q)]! * share * base.fit[s * Q + q]! * perHead;
      }
  accounts.notSimulated.forEach((x, at) => (lines[Math.floor(at / Q)]! += x * perHead));
  const { overhead, governmentAdmin, publicHealth, investment, total } = accounts;
  return {
    ...year,
    items,
    sicker: ratio(theirs, usual),
    access: ratio(got, theirs),
    rate: Float64Array.from(items, (x) => x.medicareRate * worth),
    multiple,
    accounts: lines,
    rest: {
      'end/insurers': (add(Object.values(overhead)) + governmentAdmin) * perHead,
      'provider/publicHealth': publicHealth * perHead,
      'provider/investment': investment * perHead,
    },
    total: total * perHead,
  };
}

/** Where one year has nobody to show a ratio, take that of the other year, or 1. */
function fillGaps(was: Year, is: Year): void {
  for (const key of ['sicker', 'access', 'multiple'] as const)
    for (let x = 0; x < was[key].length; x++) {
      const [a, b] = [was[key][x]!, is[key][x]!];
      if (!Number.isFinite(a)) was[key][x] = Number.isFinite(b) ? b : 1;
      if (!Number.isFinite(b)) is[key][x] = Number.isFinite(a) ? a : 1;
    }
}

/** Spending per person by item and line, with some causes as they are today. */
export function spendingWith(was: Year, is: Year): (on: ReadonlySet<string>) => Float64Array {
  fillGaps(was, is);
  const { items } = is;
  const K = items.length;
  /** What the table alone gives, by [private or not, line] and by item in each of them. */
  const bills = (on: ReadonlySet<string>): Float64Array => {
    const pick = (cause: Switch): Year => (on.has(cause) ? is : was);
    const { ages } = pick('ages');
    const { health } = pick('illness');
    const { cover, access } = pick('cover');
    const out = new Float64Array(2 * S * K);
    for (const item of items) {
      if (item.id === 'quickVisit') continue;
      const k = item.index;
      const { need, sicker, rate, multiple } = pick(isDrug(item) ? 'drugs' : 'care');
      const units = new Float64Array(C);
      for (let cell = 0; cell < AGES * HEALTH; cell++) {
        const age = Math.floor(cell / HEALTH);
        const people = ages[age]! * health[cell]!;
        if (people === 0) continue;
        const row = (c: number): number => (c * STAGES.length + stageOf(age)) * K + k;
        // Moving people to other insurance does not make them sicker.
        let average = 0;
        for (let c = 0; c < C; c++) average += cover[cell * C + c]! * sicker[row(c)]!;
        if (average === 0) continue;
        for (let c = 0; c < C; c++)
          units[c]! +=
            ((people * cover[cell * C + c]! * need[cell * K + k]! * sicker[row(c)]!) / average) *
            access[row(c)]!;
      }
      for (let c = 0; c < C; c++) {
        const own = isPrivate(c);
        const times = own && isBargained(item) ? pick('markup').multiple : multiple;
        const money = units[c]! * rate[k]! * times[c * K + k]!;
        for (const [sector, share] of item.sectors)
          out[((own ? S : 0) + SECTORS.indexOf(sector)) * K + k]! += money * share;
      }
    }
    return out;
  };
  const byLine = (list: Float64Array): Float64Array =>
    Float64Array.from({ length: 2 * S }, (_, x) => add(list.subarray(x * K, (x + 1) * K)));
  const all = new Set<string>(SWITCHES);
  const own = { was: byLine(bills(new Set())), is: byLine(bills(all)) };
  /** What the accounts show for each dollar on the bills. Nobody knows why this changes. */
  const fit = (on: ReadonlySet<string>): Float64Array =>
    on.has('unknown')
      ? is.accounts.map((x, at) => x / own.is[at]!)
      : was.accounts.map((x, at) => x / own.was[at]!);
  return (on) => {
    const times = fit(on);
    return bills(on).map((x, at) => (x === 0 ? 0 : x * times[Math.floor(at / K)]!));
  };
}

/** One split of the rise. Amounts are per person and year, in today's dollars. */
export interface Split {
  perPerson: Both;
  /** All that the country produced, per person. */
  economy: Both;
  /** Each cause's part of the rise, by who receives the money first. */
  places: Record<CauseId, Record<string, number>>;
  /** What today's spending would change by if only this cause were as in 1999. */
  undone: Record<CauseId, number>;
  /** Today's spending with all of `REVERSIBLE` as in 1999. */
  reversed: number;
  /** Who ends up with the money. */
  received: Record<string, Both>;
  /** People who work in health care, per 1,000 people. */
  workers: Both;
}
interface Both {
  then: number;
  now: number;
}

export function splitRise(then: Study, now: Study, extra: Extra): Split {
  const worth = year1999.toToday.v;
  const [was, is] = [tableOf(then, extra, worth), tableOf(now, extra)];
  const K = is.items.length;
  const spent = spendingWith(was, is);
  const placeOf = SECTORS.map((sector) => providerPath(sector).split('/').slice(0, 2).join('/'));
  const places = [...new Set(placeOf)];
  const known = new Map<string, number[]>();
  /** Spending by place with some causes as they are today. */
  const sumsOf = (on: ReadonlySet<string>): number[] => {
    const key = SWITCHES.filter((x) => on.has(x)).join();
    let sums = known.get(key);
    if (!sums) {
      const list = spent(on);
      sums = places.map(() => 0);
      for (let x = 0; x < 2 * S; x++)
        sums[places.indexOf(placeOf[x % S]!)]! += add(list.subarray(x * K, (x + 1) * K));
      known.set(key, sums);
    }
    return sums;
  };
  const parts = places.map((_, p) => shapley(SWITCHES, (on) => sumsOf(on)[p]!));
  const without = (...causes: CauseId[]): number =>
    add(sumsOf(new Set(SWITCHES.filter((x) => !causes.includes(x))))) -
    add(sumsOf(new Set(SWITCHES)));
  const grown = (id: string): number => is.rest[id]! - was.rest[id]!;
  const running = grown('end/insurers');
  const [health, buildings] = ['provider/publicHealth', 'provider/investment'];
  const others = { [health!]: grown(health!), [buildings!]: grown(buildings!) };

  const people = ({ base }: Study): number => base.world.pop.n * base.world.pop.weight;
  const [from, to] = [people(then), people(now)];
  const both = (of: (study: Study, year: YearNumber) => number): Both => ({
    then: of(then, THEN) / from,
    now: of(now, YEAR) / to,
  });
  const income = [then, now].map(({ flows }) => {
    const nodes = balances(flows, new Set(['end/insurers']));
    return new Map(nodes.map((x) => [x.node, x.in]));
  });
  const ends = [...KINDS_OF_END, 'insurers/running', 'insurers/profit'];
  return {
    perPerson: { then: was.total, now: is.total },
    economy: {
      then: (worth * year1999.economy.v.then * 1e9) / from,
      now: (year1999.economy.v.now * 1e9) / to,
    },
    places: {
      ...(Object.fromEntries(
        SWITCHES.map((cause, k) => [
          cause,
          Object.fromEntries(places.map((place, p) => [place, parts[p]![k]!])),
        ]),
      ) as Record<Switch, Record<string, number>>),
      overhead: { 'end/insurers': running },
      others,
    },
    undone: {
      ...(Object.fromEntries(SWITCHES.map((cause) => [cause, without(cause)])) as Record<
        Switch,
        number
      >),
      overhead: -running,
      others: -add(Object.values(others)),
    },
    reversed: is.total + without(...REVERSIBLE) - running,
    received: Object.fromEntries(
      ends.map((end) => [
        end,
        {
          then: (worth * (income[0]!.get(`end/${end}`) ?? 0)) / from,
          now: (income[1]!.get(`end/${end}`) ?? 0) / to,
        },
      ]),
    ),
    workers: both((_, year) => {
      const { sectors } = laborIn(year);
      return 1000 * add(Object.values(sectors).map((x) => x.total!.jobs));
    }),
  };
}

/** Another reading of the numbers that the split rests on. */
interface Case {
  now?: (P: Params) => void;
  then?: (P: Params) => void;
  illness?: 'lo' | 'hi';
  seed?: number;
}
const multiple = raw.markets.bargaining.hospitalMultiple;
const [doctorsLow, doctorsHigh] = raw.markets.physicianMultipleRange.v as [number, number];
const { lo: calm, hi: keen } = raw.care.priceSensitivity;
const reacting = (x: number): Case => {
  const edit = (P: Params): void => void (P.care.priceSensitivity = x);
  return { now: edit, then: edit };
};
export const CASES = {
  central: {},
  hospitalsLow: { now: (P) => setHospitalMultiple(P, multiple.lo) },
  hospitalsHigh: { now: (P) => setHospitalMultiple(P, multiple.hi) },
  // The survey that tells what private plans paid hospitals in 1999 shows less for recent years than
  // insurance claims do. It may have missed as much in 1999.
  hospitalsThen: {
    then: (P) =>
      setHospitalMultiple(P, (P.markets.bargaining.hospitalMultiple * multiple.v) / multiple.lo),
  },
  doctorsLow: { now: (P) => scalePhysicianMultiple(P, doctorsLow) },
  doctorsHigh: { now: (P) => scalePhysicianMultiple(P, doctorsHigh) },
  illnessLow: { illness: 'lo' },
  illnessHigh: { illness: 'hi' },
  reactingLess: reacting(calm),
  reactingMore: reacting(keen),
  otherPeople: { seed: 1 },
} satisfies Record<string, Case> as Record<string, Case>;
/** The same readings in groups that have a simulated year in common, the central one first. */
export const TOGETHER = [
  ['central', 'illnessLow', 'illnessHigh', 'hospitalsThen'],
  ['hospitalsLow', 'hospitalsHigh'],
  ['doctorsLow', 'doctorsHigh'],
  ['reactingLess'],
  ['reactingMore'],
  ['otherPeople'],
];

interface Size {
  agents: number;
  seed: number;
}
/** Split the rise under each of these readings. A year that several of them share is simulated once. */
export function splitsUnder({ agents, seed }: Size, ids: string[]): Split[] {
  const known: { year: YearNumber; seed: number; edit: Case['now']; study: Study }[] = [];
  const simulated = (year: YearNumber, more: number, edit: Case['now']): Study => {
    const same = known.find((x) => x.year === year && x.seed === more && x.edit === edit);
    if (same) return same.study;
    const size = { agents, seed: seed + more };
    const study = newStudy({ ...(year === THEN ? before(size) : size), edit });
    known.push({ year, seed: more, edit, study });
    return study;
  };
  return ids.map((id) => {
    const { now, then, illness, seed: more = 0 } = CASES[id]!;
    const today = simulated(YEAR, more, now);
    return splitRise(simulated(THEN, more, then), today, extraOf(today, illness));
  });
}

/** Four ways to spend less, each with the same steps after the first. */
export const WAYS = {
  market: {
    label: 'Let the market work',
    first: 'Insurance for big bills only, and every repair to the market',
    plain:
      'Buyers can say no, sellers compete, and people under 65 pay most small bills themselves. The law still sets two prices: what a hospital gets if it cannot agree with an insurer, and what a brand-name drug costs, because a patent rules out competition.',
  },
  rules: {
    label: 'Limit prices by law',
    first:
      'Private plans pay hospitals at most 1.5 times what Medicare pays, and doctors 1.1 times',
    plain:
      'The same care also costs the same in a clinic and in a hospital, private Medicare plans get no extra money, and lawsuits against doctors are limited.',
  },
  one: {
    label: 'One public plan for everybody',
    first: 'The government pays all bills and sets all prices',
    plain:
      'Everybody is covered and pays a small part of each bill. Hospitals get what care costs them on average.',
  },
  perfect: {
    label: 'If competition were perfect',
    first: 'Private plans pay hospitals what care costs them, and doctors what Medicare pays',
    plain:
      'Nobody knows a way to get there. This shows the most that competition among hospitals and doctors could do. Private Medicare plans get no extra money, and lawsuits against doctors are limited.',
  },
} as const;
export type WayId = keyof typeof WAYS;
const LATER = [
  'The same care takes less work and fewer things, and most of the saving reaches payers',
  'A quarter of the care that does not help patients stops',
  'Brand-name drugs cost what other rich countries pay',
  'A fifth less obesity, diabetes, high blood pressure and heart disease, so people need less care',
];

/** Where spending stands after a step and all those before it. */
export interface Step {
  /** Change in national health spending, $ a year and as a share. */
  change: number;
  percent: number;
  /** Change in the amount of care, and the same if hospitals and doctors do less for less pay. */
  care: number;
  careOffered: number;
  /** Change in the number of hospitals that lose more than 5% a year. */
  atRisk: number;
}

/** Whether all goes as expected, or as badly or as well as studies allow, everywhere at once. */
export type Luck = 'expected' | 'least' | 'most';

/** What each step adds to the rules. */
function stepsOf(study: Study, way: WayId): Policy[][] {
  const levers = leversOf(study);
  const { finance, levers: L, peers } = study.base.world.params;
  const lever = (id: string): Policy => levers.find((x) => x.policy.id === id)!.policy;
  const part = (rules: Partial<Policy>): Policy => ({ id: '', label: '', ...rules });
  const both = [lever('ma-parity'), lever('malpractice')];
  const first = {
    market: [lever(BIG_MARKET)],
    rules: [lever('cap150'), lever('site-neutral'), part({ physicianCap: 1.1 }), ...both],
    one: [lever('single-payer')],
    perfect: [lever('perfect-market'), ...both],
  }[way];
  // One set of billing rules is part of leaner offices. Small bills without a claim are not, and
  // neither is what a single payer saves beyond that.
  const billingCost = {
    market: L.bigBillsBilling,
    one: finance.billing.singleRuleShare / L.simplerBilling,
    rules: 1,
    perfect: 1,
  }[way];
  return [
    first,
    [lever('lean'), part({ passedOn: L.marketPassThrough, billingCost })],
    [lever('low-value')],
    way === 'one'
      ? [part({ singlePayer: { ...L.singlePayer, brandPrice: peers.brandDrugPrice } })]
      : [lever('brand-peers')],
    [lever('prevention')],
  ];
}

function moveAll(P: Params, luck: 'least' | 'most'): void {
  const most = luck === 'most';
  const end = ({ lo, hi }: { lo: number; hi: number }): number => (most ? hi : lo);
  moveRepairs(P, luck);
  setHospitalMultiple(P, end(multiple));
  scalePhysicianMultiple(P, most ? doctorsHigh : doctorsLow);
  P.peers.brandDrugPrice = raw.peers.brandDrugPrice[most ? 'lo' : 'hi'];
  P.levers.preventionReach = end(raw.levers.preventionReach);
  const { v: range } = raw.levers.singlePayerRange;
  for (const key of ['hospitalPrice', 'physicianPrice', 'supplyLimit'] as const)
    P.levers.singlePayer[key] = range[key][most ? 0 : 1]!;
}

/** Take each of these ways step by step. If all goes badly or well, only the last step counts. */
export function takeWays(size: Size, ways: WayId[], luck: Luck = 'expected'): Step[][] {
  const study = newStudy({
    ...size,
    edit: luck === 'expected' ? undefined : (P) => moveAll(P, luck),
  });
  return ways.map((way) => {
    const steps = stepsOf(study, way);
    const from = luck === 'expected' ? 1 : steps.length;
    return steps.slice(from - 1).map((_, k) => {
      const policy = combine('way', 'way', ...steps.slice(0, from + k).flat());
      const { result: r } = runLever(study, {
        policy,
        group: 'package',
        basis: 'assumed',
        plain: '',
      });
      return {
        change: r.change,
        percent: r.percent,
        care: r.care,
        careOffered: r.careOffered,
        atRisk: r.hospitals.atRisk,
      };
    });
  });
}

export interface Cause {
  id: CauseId;
  label: string;
  /** Its part of the rise in spending per person, $ a year, and how far other readings move it. */
  amount: number;
  low: number;
  high: number;
  /** What today's spending would change by if only this were as in 1999, $ per person. */
  undone: number;
  /** The same part by who receives the money first, as in the comparison of both years. */
  places: Record<string, number>;
}
/** One of the simulator's changes that works against a cause. Amounts are $ per person and year. */
export interface Against {
  cause: CauseId;
  /** The change, by id and by name. */
  id: string;
  label: string;
  /** What it does to all spending, and to the part of it that the cause is about. */
  total: number;
  own: number;
  /** Change in the amount of care, and the same if hospitals and doctors do less for less pay. */
  care: number;
  careOffered: number;
}
export interface Way {
  id: WayId;
  label: string;
  plain: string;
  steps: (Step & { label: string })[];
  /** The last step if everything works as badly, or as well, as studies allow. */
  least: Step;
  most: Step;
  /** Years without growth beyond prices that it would still take to reach 1999's share. */
  years: number;
}

export interface Growth extends Pick<
  Split,
  'perPerson' | 'economy' | 'reversed' | 'received' | 'workers'
> {
  /** From the largest part of the rise to the smallest. What nobody can explain comes last. */
  causes: Cause[];
  /** The causes that are back at the level of 1999 in `reversed`. */
  reversible: CauseId[];
  /** What works against them, each tried alone. Empty if the changes were not run. */
  against: Against[];
  /** Spending per person if it took the same share of the economy as in 1999, $. */
  sameShare: number;
  /** How much faster than prices the economy has grown per person, a year. */
  yearly: number;
  /** Years until 1999's share is back if spending per person only follows prices from now on. */
  years: number;
  ways: Way[];
}

/** Look up what the changes that work against a cause do. */
export const worksAgainst = (perPerson: number, levers: readonly LeverResult[]): Against[] =>
  CAUSES.flatMap((cause) =>
    ABOUT[cause].against.map((id) => {
      const { label, change, percent, incomes, care, careOffered } = levers.find(
        (x) => x.id === id,
      )!;
      const total = percent * perPerson;
      const insurers = incomes['insurers/running']! + incomes['insurers/profit']!;
      const own = cause === 'overhead' ? (total * insurers) / change : total;
      return { cause, id, label, total, own, care, careOffered };
    }),
  );

export function growthFrom(
  central: Split,
  /** The same with fewer people, and then with other readings. */
  [small, ...others]: Split[],
  taken: Record<WayId, Record<Luck, Step[]>>,
): Growth {
  const amount = ({ places }: Split, id: CauseId): number => add(Object.values(places[id]));
  const causes = CAUSES.map((id): Cause => {
    const moves = others.map((x) => amount(x, id) - amount(small!, id));
    const mine = amount(central, id);
    return {
      id,
      label: ABOUT[id].label,
      amount: mine,
      low: mine + Math.min(0, ...moves),
      high: mine + Math.max(0, ...moves),
      undone: central.undone[id],
      places: central.places[id],
    };
  });
  const last = (x: Cause): number => (x.id === 'unknown' ? -Infinity : x.amount);
  const { perPerson, economy, reversed, received, workers } = central;
  const sameShare = (perPerson.then / economy.then) * economy.now;
  const yearly = (economy.now / economy.then) ** (1 / (YEAR - THEN)) - 1;
  const yearsFrom = (spending: number): number =>
    Math.max(0, Math.log(spending / sameShare) / Math.log(1 + yearly));
  return {
    perPerson,
    economy,
    received,
    workers,
    causes: causes.sort((a, b) => last(b) - last(a)),
    reversible: REVERSIBLE,
    against: [],
    reversed,
    sameShare,
    yearly,
    years: yearsFrom(perPerson.now),
    ways: (Object.keys(WAYS) as WayId[]).map((id): Way => {
      const { expected, least, most } = taken[id];
      const { label, first, plain } = WAYS[id];
      return {
        ...{ id, label, plain },
        steps: expected.map((step, k) => ({ label: [first, ...LATER][k]!, ...step })),
        least: least[0]!,
        most: most[0]!,
        years: yearsFrom(perPerson.now * (1 + expected.at(-1)!.percent)),
      };
    }),
  };
}
