// Private insurance as patients meet it: which plan each policyholder has, and how a plan
// splits a bill between the member and the insurer.
//
// Workers are grouped into synthetic employers. Everyone at the same employer shares one
// plan, so the plan's terms depend on the employer, not on the person.
import type { CoverageMap } from './coverage.ts';
import type { MarketMap } from './markets.ts';
import type { Params } from './params.ts';
import type { Policy } from './policy.ts';
import { DRAW, type Population } from './population.ts';
import { inverseNormal, pick, Rng } from './rng.ts';
import { bandOf, COV } from './types.ts';

export interface Plan {
  /** Employer number, or -1 for a plan bought directly. */
  employer: number;
  /** The employer pays the claims itself and hires an insurer only to run the plan. */
  selfInsured: boolean;
  /** Position in the insurer list. */
  insurer: number;
  /** $ per person per year. A family pays at most twice this. */
  deductible: number;
  /** Most a person pays in a year. A family pays at most twice this. */
  max: number;
  coinsurance: number;
  /** Everything except prevention hits the deductible first; no flat copays. */
  highDeductible: boolean;
}

/** What a plan leaves to its member. */
export type Share = Pick<Plan, 'deductible' | 'max' | 'coinsurance'>;
/** Plans that people buy for themselves leave less to them if their income is low. */
export interface OwnPlans {
  /** The income up to which that holds, as a multiple of the poverty line. */
  below: number;
  reduced: Share;
  usual: Share;
}
/** The plans that people buy for themselves today. */
export const ownPlans = (P: Params['coverage']): OwnPlans => ({
  below: P.nongroupReducedBelow,
  reduced: {
    deductible: P.nongroupReducedDeductible,
    max: P.nongroupOutOfPocketMax * 0.35,
    coinsurance: 0.15,
  },
  usual: { deductible: P.nongroupDeductible, max: P.nongroupOutOfPocketMax, coinsurance: 0.25 },
});
const shareFor = ({ below, reduced, usual }: OwnPlans, fpl: number): Share =>
  fpl < below ? reduced : usual;

export interface PlanMap {
  plans: Plan[];
  /** Plan of each person with private coverage, else -1. */
  of: Int32Array;
}

export function assignPlans(
  P: Params['coverage'],
  insurers: Params['markets']['insurers'],
  pop: Population,
  cov: CoverageMap,
  markets: MarketMap,
  marketOf: Int32Array,
  seed: number,
): PlanMap {
  const plans: Plan[] = [];
  const of = new Int32Array(pop.n).fill(-1);
  const byEmployer = new Map<number, number>();
  const rng = new Rng();
  const national = insurers.map((x) => x.share);
  const own = ownPlans(P);

  let policies = 0;
  for (let i = 0; i < pop.n; i++)
    if (cov.main[i] === COV.employer && cov.holder[i] === i) policies++;
  // How many employers of each size it takes to cover all those workers.
  const employers = P.firmSizes.map((size, k) =>
    Math.max(1, Math.round((policies * pop.weight * P.coveredWorkersBySize[k]!) / size)),
  );

  for (let i = 0; i < pop.n; i++) {
    if (cov.holder[i] !== i) continue;
    const local = markets.markets[marketOf[pop.household[i]!]!]!.insurerShare;
    if (cov.main[i] === COV.nongroup) {
      rng.seed(seed, i, DRAW.plan);
      of[i] = plans.length;
      plans.push({
        employer: -1,
        selfInsured: false,
        insurer: pick(rng.next(), local),
        ...shareFor(own, pop.households.fpl[pop.household[i]!]!),
        highDeductible: false,
      });
      continue;
    }
    rng.seed(seed, i, DRAW.plan);
    const size = pick(rng.next(), P.coveredWorkersBySize);
    const employer = size * 1e7 + rng.int(employers[size]!);
    let plan = byEmployer.get(employer);
    if (plan === undefined) {
      plan = plans.length;
      byEmployer.set(employer, plan);
      rng.seed(seed, employer, DRAW.firm);
      const highDeductible = rng.next() < P.highDeductibleShare;
      const spread = Math.exp(P.deductibleSpread * rng.normal() - P.deductibleSpread ** 2 / 2);
      const deductible = Math.min(
        P.outOfPocketMax,
        P.deductibleBySize[size]! * spread * (highDeductible ? 1.35 : 0.86),
      );
      plans.push({
        employer,

        selfInsured: rng.next() < P.selfInsuredBySize[size]!,
        // Big employers buy nationally, small ones from whoever is strong locally.
        insurer: pick(rng.next(), size >= 3 ? national : local),
        deductible: Math.round(Math.max(P.deductibleFloor, deductible)),
        max: Math.round(Math.max(P.outOfPocketMax, deductible * 1.15)),
        coinsurance: P.coinsurance,
        highDeductible,
      });
    }
    of[i] = plan;
  }
  for (let i = 0; i < pop.n; i++) {
    const holder = cov.holder[i]!;
    if (holder >= 0) of[i] = of[holder]!;
  }
  return { plans, of };
}

/** A family's income in $, and as a multiple of the poverty line. */
export interface Home {
  income: number;
  fpl: number;
}
/** What a family earns above the poverty line, $. */
export const spareIncome = ({ income, fpl }: Home): number =>
  fpl > 1 ? income * (1 - 1 / fpl) : 0;

/** What a plan asks of a member once a policy has changed it. */
export interface Terms {
  /** $ per person per year, and for a whole family. */
  deductible: number;
  familyDeductible: number;
  /** Most a person pays in a year, and most a whole family does, $. */
  max: number;
  familyMax: number;
  coinsurance: number;
  /** Everything except prevention counts toward the deductible and the percentage after it. */
  allBills: boolean;
}

/** Insurance for big bills only: everything counts, and the family is counted as one. */
export function bigBillTerms(rule: NonNullable<Policy['bigBills']>, home: Home): Terms {
  const spare = spareIncome(home);
  const [first, most] = [rule.deductible * spare, rule.most * spare];
  return {
    deductible: first,
    familyDeductible: first,
    max: most,
    familyMax: most,
    coinsurance: rule.part,
    allBills: true,
  };
}

export function termsUnder(had: Plan, policy: Policy, home: Home): Terms {
  const { bigBills, exchange, patientPart, yearlyLimit } = policy;
  if (bigBills) return bigBillTerms(bigBills, home);
  const plan = exchange?.plans
    ? { ...had, ...shareFor(exchange.plans, home.fpl), highDeductible: false }
    : had;
  const factor = plan.employer >= 0 ? (policy.deductibleFactor ?? 1) : 1;
  const deductible = patientPart === undefined ? plan.deductible * factor : 0;
  const usual = Math.max(plan.max, deductible);
  // A limit that follows income holds for the family as a whole.
  const most =
    yearlyLimit === undefined
      ? undefined
      : yearlyLimit === 'none'
        ? Infinity
        : yearlyLimit.share[bandOf(yearlyLimit.above, home.fpl)]! * home.income;
  return {
    deductible,
    familyDeductible: 2 * deductible,
    max: most ?? usual,
    familyMax: most ?? 2 * usual,
    coinsurance: patientPart ?? plan.coinsurance,
    allBills: patientPart !== undefined || plan.highDeductible,
  };
}

/** What one person pays of a year's bills that run through the deductible. */
export function memberPays(plan: Share, bill: number): number {
  const first = Math.min(bill, plan.deductible);
  return Math.min(plan.max, first + plan.coinsurance * (bill - first));
}

/** Annual spending of a typical insured person, as evenly spaced points of a skewed curve. */
export function typicalYears(mean: number, cv: number, points = 160): Float64Array {
  const sigma2 = Math.log(1 + cv * cv);
  return Float64Array.from({ length: points }, (_, k) => {
    const z = inverseNormal((k + 0.5) / points);
    return mean * Math.exp(Math.sqrt(sigma2) * z - sigma2 / 2);
  });
}

/** Share of all bills that members of a plan pay themselves, on average. */
export function averageShare(
  plan: Share,
  years: Float64Array,
  /** Share of bills that run through the deductible, and flat fees as a share of all bills. */
  through = 1,
  flat = 0,
): number {
  let paid = 0;
  let total = 0;
  for (const bill of years) {
    paid += Math.min(plan.max, flat * bill + memberPays(plan, through * bill));
    total += bill;
  }
  return paid / total;
}
