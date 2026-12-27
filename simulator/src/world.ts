// Assembles one simulated country: people, coverage, markets, plans and health needs.
// Building it is the slow part. After that, any number of policies can be run on it.
import { buildItems, buildNeeds, type Item, type Needs } from './care.ts';
import { assignCoverage, type CoverageMap } from './coverage.ts';
import type { Filings } from './filings.ts';
import { buildMarkets, marketAt, type MarketMap } from './markets.ts';
import type { Params } from './params.ts';
import { assignPlans, averageShare, type PlanMap, typicalYears } from './plans.ts';
import { buildPopulation, DRAW, type Population } from './population.ts';
import { pick, Rng } from './rng.ts';
import { COV, EXTRA } from './types.ts';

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

/** Share of the bill people expect to pay, given how they are covered. */
export function expectedShares(
  P: Params,
  pop: Population,
  cov: CoverageMap,
  plans: PlanMap,
  deductibleFactor = 1,
): Float32Array {
  const C = P.coverage;
  const years = typicalYears(C.typicalYear.mean, C.typicalYear.cv);
  const perPlan = new Map<string, number>();
  const planShare = plans.plans.map((plan) => {
    const factor = plan.employer >= 0 ? deductibleFactor : 1;
    const terms = {
      deductible: plan.deductible * factor,
      max: Math.max(plan.max, plan.deductible * factor),
      coinsurance: plan.coinsurance,
    };
    const [through, flat] = plan.highDeductible ? [1, 0] : [C.sharedBills, C.copayShare];
    const key = `${Math.round(terms.deductible / 50)}|${terms.max}|${terms.coinsurance}|${through}`;
    let share = perPlan.get(key);
    if (share === undefined) perPlan.set(key, (share = averageShare(terms, years, through, flat)));
    return share;
  });
  const out = new Float32Array(pop.n);
  const M = C.medicareExpectedShare;
  const extra = [M.none, M.medigap, M.retiree, M.medicaid];
  for (let i = 0; i < pop.n; i++) {
    const main = cov.main[i]!;
    out[i] =
      main === COV.employer || main === COV.nongroup
        ? planShare[plans.of[i]!]!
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
