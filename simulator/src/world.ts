// Assembles one simulated country: people, coverage, markets, plans and health needs.
// Building it is the slow part. After that, any number of policies can be run on it.
import { buildItems, buildNeeds, type Item, type Needs } from './care.ts';
import { assignCoverage, type CoverageMap } from './coverage.ts';
import type { Filings } from './filings.ts';
import { buildMarkets, marketAt, type MarketMap } from './markets.ts';
import type { Params } from './params.ts';
import {
  assignPlans,
  averageShare,
  bigBillTerms,
  type Plan,
  type PlanMap,
  termsUnder,
  typicalYears,
} from './plans.ts';
import { type Policy, TODAY } from './policy.ts';
import { buildPopulation, DRAW, type Population } from './population.ts';
import { pick, Rng } from './rng.ts';
import { bandOf, COV, EXTRA } from './types.ts';

export interface World {
  params: Params;
  seed: number;
  pop: Population;
  cov: CoverageMap;
  map: MarketMap;
  /** Local market of each household. */
  marketOf: Int32Array;
  /** Hospital each household normally uses. */
  hospitalOf: Int32Array;
  /**
   * Insurer running each person's private or Medicare Advantage plan. For uninsured people, the
   * one they would join if a policy covered them. -1 for everyone else.
   */
  insurerOf: Int8Array;
  plans: PlanMap;
  /** Share of medical bills each person expects to pay today. */
  patientShare: Float32Array;
  items: Item[];
  needs: Needs;
}

export interface WorldOptions {
  /** Number of simulated people. Default: one per 1,000 residents. */
  agents?: number;
  seed?: number;
}

/** The plan that a policy gives to people who have no insurance today. */
export const newPlan = (P: Params): Plan => {
  const { coinsurance, deductible, max } = P.levers.newCoverage;
  return {
    ...{ employer: -1, selfInsured: false, insurer: 0, highDeductible: false },
    ...{ coinsurance, deductible, max },
  };
};

/** Whether somebody is in the plan for big bills: people with private insurance or none, or all. */
export const inBigBills = (cov: CoverageMap, policy: Policy, i: number): boolean => {
  const main = cov.main[i]!;
  return (
    policy.bigBills !== undefined &&
    (policy.singlePayer !== undefined ||
      main === COV.employer ||
      main === COV.nongroup ||
      main === COV.uninsured)
  );
};

/**
 * Share of the bill people expect to pay, given how they are covered. In a private plan a family's
 * deductible and limit hold for its members together. So what counts is the family's usual year:
 * what people of its members' ages need, and how far years lie apart.
 */
export function expectedShares(
  P: Params,
  pop: Population,
  cov: CoverageMap,
  plans: PlanMap,
  policy: Policy = TODAY,
  /** What care costs, if today is 1. The cheaper it is, the more of it stays below a deductible. */
  priceLevel = 1,
): Float32Array {
  const C = P.coverage;
  const { household, households } = pop;
  const { byAge, cv, mean } = C.typicalYear;
  /** On an exchange whose plans follow income, people without insurance today get one like others. */
  const joins = policy.coverUninsured === true && policy.exchange?.plans !== undefined;
  const isMember = (i: number): boolean =>
    policy.bigBills
      ? inBigBills(cov, policy, i)
      : cov.main[i] === COV.employer ||
        cov.main[i] === COV.nongroup ||
        (joins && cov.main[i] === COV.uninsured);
  const members = new Uint8Array(households.n);
  const bills = new Float64Array(households.n);
  const squares = new Float64Array(households.n);
  for (let i = 0; i < pop.n; i++) {
    if (!isMember(i)) continue;
    const h = household[i]!;
    const usual = byAge[bandOf(P.care.bands, pop.age[i]!)]!;
    members[h]!++;
    bills[h]! += usual;
    squares[h]! += usual * usual;
  }

  const years = new Map<number, Float64Array>();
  const known = new Map<string, number>();
  /** In steps of 2%, so that families that are alike need one calculation. */
  const rounded = (x: number): number => Math.exp(Math.round(50 * Math.log(x)) / 50);
  const shareInPlan = (i: number): number => {
    const h = household[i]!;
    const home = { income: households.income[h]!, fpl: households.fpl[h]! };
    const terms = policy.bigBills
      ? bigBillTerms(policy.bigBills, home)
      : termsUnder(plans.plans[plans.of[i]!] ?? newPlan(P), policy, home);
    const { allBills, coinsurance } = terms;
    const alone = members[h] === 1;
    const usual = priceLevel * mean * bills[h]!;
    const deductible = rounded((alone ? terms.deductible : terms.familyDeductible) / usual);
    const max = rounded((alone ? terms.max : terms.familyMax) / usual);
    const spread = rounded((cv * Math.sqrt(squares[h]!)) / bills[h]!);
    const key = [deductible, max, spread, coinsurance, allBills].join('|');
    let share = known.get(key);
    if (share === undefined) {
      let typical = years.get(spread);
      if (!typical) years.set(spread, (typical = typicalYears(1, spread)));
      // Flat charges stay the same in dollars when care gets cheaper.
      const [through, flat] = allBills ? [1, 0] : [C.sharedBills, C.copayShare / priceLevel];
      share = averageShare({ deductible, max, coinsurance }, typical, through, flat);
      known.set(key, share);
    }
    return share;
  };

  const out = new Float32Array(pop.n);
  const M = C.medicareExpectedShare;
  const extra = [M.none, M.medigap, M.retiree, M.medicaid];
  for (let i = 0; i < pop.n; i++) {
    const main = cov.main[i]!;
    out[i] = isMember(i)
      ? shareInPlan(i)
      : main === COV.uninsured
        ? P.care.uninsuredEffectiveShare
        : main === COV.medicare
          ? extra[cov.extra[i]!]!
          : main === COV.medicareAdvantage
            ? cov.extra[i] === EXTRA.medicaid
              ? 0.005
              : C.medicareAdvantageSharing
            : main === COV.military
              ? C.militarySharing
              : C.medicaidSharing;
  }
  return out;
}

/** It takes a pass over everyone, so it is found once for each world. */
const needsOfInsured = new WeakMap<World, InsuredNeeds>();
interface InsuredNeeds {
  employer: Float64Array;
  own: Float64Array;
}

/**
 * What all people with private insurance need of each kind of care in a year: those with an
 * employer's plan, and those with one of their own.
 */
export function insuredNeeds(world: World): InsuredNeeds {
  const before = needsOfInsured.get(world);
  if (before) return before;
  const { cov, items, needs, pop } = world;
  const K = items.length;
  const medical = items.filter((x) => x.kind === 'service' || x.drug);
  const found = { employer: new Float64Array(K), own: new Float64Array(K) };
  for (let i = 0; i < pop.n; i++) {
    const c = cov.main[i];
    if (c !== COV.employer && c !== COV.nongroup) continue;
    const units = c === COV.employer ? found.employer : found.own;
    for (const { index } of medical) units[index]! += needs.rate[i * K + index]!;
  }
  needsOfInsured.set(world, found);
  return found;
}

export function buildWorld(params: Params, filings: Filings, options: WorldOptions = {}): World {
  const seed = options.seed ?? 1;
  const agents = options.agents ?? Math.round(params.people.population / 1000);
  const pop = buildPopulation(params.people, seed, agents);
  const cov = assignCoverage(params.coverage, pop, seed);
  const map = buildMarkets(params.markets, filings, params.people.population, seed);

  // Households are spread evenly over markets in proportion to population.
  const rng = new Rng();
  const marketOf = new Int32Array(pop.households.n);
  const hospitalOf = new Int32Array(pop.households.n);
  const shares = map.markets.map((m) => m.hospitals.map((x) => x.share));
  const offset = rng.seed(seed, 0, DRAW.market * 10 + 2).next();
  for (let h = 0; h < pop.households.n; h++) {
    marketOf[h] = marketAt(map, (offset + h * 0.6180339887498949) % 1);
    const u = rng.seed(seed, h, DRAW.market * 10 + 3).next();
    hospitalOf[h] = map.markets[marketOf[h]!]!.hospitals[pick(u, shares[marketOf[h]!]!)]!.id;
  }
  const plans = assignPlans(
    params.coverage,
    params.markets.insurers,
    pop,
    cov,
    map,
    marketOf,
    seed,
  );
  const insurerOf = new Int8Array(pop.n).fill(-1);
  for (let i = 0; i < pop.n; i++) {
    if (plans.of[i]! >= 0) insurerOf[i] = plans.plans[plans.of[i]!]!.insurer;
    else if (cov.main[i] === COV.medicareAdvantage)
      insurerOf[i] = pick(
        rng.seed(seed, i, DRAW.plan + 1000).next(),
        params.coverage.medicareAdvantageInsurers,
      );
    else if (cov.main[i] === COV.uninsured)
      insurerOf[i] = pick(
        rng.seed(seed, i, DRAW.plan + 1000).next(),
        map.markets[marketOf[pop.household[i]!]!]!.insurerShare,
      );
  }
  const patientShare = expectedShares(params, pop, cov, plans);
  const items = buildItems(params.care);
  const needs = buildNeeds(params.care, items, pop, cov, patientShare, seed);
  return {
    params,
    seed,
    pop,
    cov,
    map,
    marketOf,
    hospitalOf,
    insurerOf,
    plans,
    patientShare,
    items,
    needs,
  };
}
