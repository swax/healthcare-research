// Who do private insurers work for? For whoever picks them. And bills that rise for everybody pay
// them more.
//
// This looks at five things. What each kind of plan leaves insurers once they have paid for care,
// who picks the insurer there, and who pays when a bill is higher. How what they keep has followed
// the bills since 1960. What it means for them when hospitals and doctors charge every private plan
// more or less, and when only one insurer gets a better price. What would change if workers picked
// their insurer. And, among the published facts, what the largest companies earn from the firms they
// own that sell drugs and treat patients.
//
// The history comes from the national accounts, the earnings from the companies' own reports, and
// the rest from the simulated people and their plans.
import { accountsUnder, type Baseline, overheadFrom, sumOf } from './accounts.ts';
import type { Item } from './care.ts';
import { nhe, raw, year1999 } from './load.ts';
import { TODAY } from './policy.ts';
import { FUNDING, type Funding, fundingOf, INCOME_BANDS, simulate, spendAt } from './simulate.ts';
import { COV, COVERAGES, PAY } from './types.ts';

/** Who picks the insurer in each kind of plan, and who pays when hospitals and doctors charge more. */
export const PLANS = {
  selfInsured: {
    label: 'An employer pays every bill itself and hires an insurer to run the plan',
    picks: 'The employer',
    pays: 'The employer, at once',
  },
  insured: {
    label: 'An employer buys insurance',
    picks: 'The employer',
    pays: 'The insurer until the next premium, then the employer and its workers',
  },
  nongroup: {
    label: 'People buy a plan for themselves',
    picks: 'The member, every year',
    pays: 'The insurer until the next premium, then members and taxpayers',
  },
  advantage: {
    label: 'Private Medicare plans',
    picks: 'The member, every year',
    pays: 'The insurer until Medicare pays more, then taxpayers',
  },
  medicaid: {
    label: 'Medicaid plans',
    picks: 'The state hires a few, and the member picks one of them',
    pays: 'The insurer until the state pays more, then taxpayers',
  },
  supplement: {
    label: 'Supplements to Medicare, and plans for teeth and long-term care',
    picks: 'The member, or a former employer',
    pays: 'The insurer until the next premium, then the member',
  },
} as const;
export type PlanKind = keyof typeof PLANS;

export interface PlanLedger {
  /**
   * People in such plans. Not given for Medicaid, where surveys and rolls disagree, nor for
   * supplements, where the same people have several.
   */
  members: number | null;
  /** What insurers pay for care in a year, and what they keep, $. */
  claims: number;
  kept: number;
  /** What they keep of each dollar that comes in. */
  share: number;
  /** What they keep per member, $. Without plans for teeth, which others count apart as well. */
  perMember: number | null;
}

/** What happens if every hospital and doctor changes what private plans pay by the same part. */
export interface PriceMove {
  prices: number;
  /** Change in what the country spends, $ a year: the bills, and what insurers keep. */
  spending: number;
  kept: number;
  /** What insurers earn of what they keep, before investments and income tax. */
  profit: number;
}

export interface Insurers {
  plans: Record<PlanKind, PlanLedger>;
  /** All that insurers keep, and earn, $ a year. Medicare's drug plans are counted here too. */
  kept: number;
  profit: number;
  /** What private insurers kept of each premium dollar, year by year. */
  history: { year: number; share: number }[];
  /** How far the bills that private insurers pay, and what they keep, grew per person. */
  since: { from: number; to: number; bills: number; kept: number };
  moves: PriceMove[];
  /**
   * One insurer alone gets lower prices from hospitals and doctors and passes them on. How far its
   * premiums fall, and how many more members it needs to keep as much money as before: for employers
   * that buy insurance, and for people who buy it themselves.
   */
  alone: { prices: number } & Record<'insured' | 'nongroup', { premium: number; members: number }>;
  /**
   * If workers picked their own insurer: the change in what care costs and in what the plans cost to
   * run, $ a year. And both together if prices fall as little, and the plans cost as much, as studies
   * allow.
   */
  choice: { care: number; running: number; worst: number };
}

/** Plans for teeth and for long-term care are sold on their own. */
const soldApart = ({ side }: Item): boolean => side === 'simple' || side === 'longTerm';
const bargained = ({ side }: Item): boolean => side === 'hospital' || side === 'physician';

/** What insurers paid in one kind of private plan, $ a year, for all care or for some of it. */
function claimsOf(
  { outcome, world }: Baseline,
  kind: Funding,
  of?: (item: Item) => boolean,
): number {
  const { items } = world;
  let sum = 0;
  outcome.privateClaims.forEach((x, at) => {
    if (FUNDING[Math.floor(at / items.length) % FUNDING.length] !== kind) return;
    if (!of || of(items[at % items.length]!)) sum += x;
  });
  return sum;
}

/** What each kind of plan leaves insurers. */
export function planLedgers(base: Baseline): Insurers['plans'] {
  const { accounts, outcome, overheadFactor, world } = base;
  const { cov, items, pop } = world;
  const P = world.params.finance.insurer;

  const members = { selfInsured: 0, insured: 0, nongroup: 0, advantage: 0, supplement: 0 };
  for (let i = 0; i < pop.n; i++) {
    const c = cov.main[i];
    if (c === COV.employer || c === COV.nongroup) members[fundingOf(world, i, TODAY)] += pop.weight;
    else if (c === COV.medicareAdvantage) members.advantage += pop.weight;
  }
  const ledger = (claims: number, kept: number, count: number | null, part = 1): PlanLedger => ({
    members: count,
    claims,
    kept,
    share: kept / (kept + claims),
    perMember: count === null ? null : (part * kept) / count,
  });

  const { byFunding } = overheadFrom(world, outcome);
  const own = (kind: Funding): PlanLedger => {
    const claims = claimsOf(base, kind);
    return ledger(
      claims,
      byFunding[FUNDING.indexOf(kind)]! * overheadFactor.private,
      kind === 'supplement' ? null : members[kind],
      1 - claimsOf(base, kind, soldApart) / claims,
    );
  };
  const inAdvantage = sumOf(outcome.advantageClaims);
  const load = P.medicareAdvantageLoad;
  let medicaid = 0;
  for (let c = 0; c < COVERAGES.length; c++)
    for (let b = 0; b < INCOME_BANDS.length; b++)
      for (const { index } of items)
        for (const payer of [PAY.medicaid, PAY.chip])
          medicaid += outcome.spend[spendAt(world, c, b, index, payer)]!;
  return {
    selfInsured: own('selfInsured'),
    insured: own('insured'),
    nongroup: own('nongroup'),
    advantage: ledger(
      inAdvantage,
      ((inAdvantage * load) / (1 - load)) * overheadFactor.medicare,
      members.advantage,
    ),
    medicaid: ledger(medicaid * P.medicaidPlanShare, accounts.overhead.medicaid, null),
    supplement: own('supplement'),
  };
}

/** What changes if workers pick the insurer, given how far prices fall and what such plans cost to run. */
function choiceOf(
  base: Baseline,
  { workersChoose, workersChooseLoad }: { workersChoose: number; workersChooseLoad: number },
): { care: number; running: number } {
  const { accounts, calibration, world } = base;
  const params = { ...world.params, levers: { ...world.params.levers, workersChooseLoad } };
  const outcome = simulate(
    world,
    { id: 'workers-choose', label: 'Workers choose their own insurer', workersChoose },
    calibration,
  );
  const then = accountsUnder({ ...base, world: { ...world, params } }, outcome, outcome.policy);
  const running = then.overhead.private - accounts.overhead.private;
  return { care: then.total - accounts.total - running, running };
}

export function whoInsurersWorkFor(base: Baseline): Insurers {
  const { accounts, world } = base;
  const { overhead } = accounts;
  const earned = world.params.finance.insurer.profitShareOfLoad;

  const moves = [0.1, -0.1].map((prices): PriceMove => {
    const outcome = simulate(
      world,
      {
        id: 'moved',
        label: 'Every hospital and doctor charges private plans more, or less',
        openContracts: { hospital: 1 + prices, physician: 1 + prices },
      },
      base.calibration,
    );
    const then = accountsUnder(base, outcome, outcome.policy);
    const kept = then.overhead.private - overhead.private;
    return { prices, spending: then.total - accounts.total, kept, profit: kept * earned.private };
  });

  // One insurer alone. What it keeps of each member moves with the bills, as for all of them.
  const lower = 0.1;
  const alone = (kind: Funding): { premium: number; members: number } => {
    const premium = (lower * claimsOf(base, kind, bargained)) / claimsOf(base, kind);
    return { premium: -premium, members: 1 / (1 - premium) - 1 };
  };

  const { workersChoose, workersChooseLoad } = raw.levers;
  const worst = choiceOf(base, {
    workersChoose: workersChoose.lo,
    workersChooseLoad: workersChooseLoad.hi,
  });

  const { premiums, kept } = nhe.insurance as Record<'premiums' | 'kept', Record<string, number>>;
  const [from, to] = [1999, 2023];
  /** Growth per person after inflation. */
  const grew = (f: (year: number) => number): number =>
    ((f(to) / f(from)) * year1999.changes.people.population.v) /
    (world.pop.n * world.pop.weight) /
    year1999.toToday.v;

  return {
    plans: planLedgers(base),
    kept: overhead.private + overhead.medicare + overhead.medicaid,
    profit:
      overhead.private * earned.private +
      overhead.medicare * earned.medicare +
      overhead.medicaid * earned.medicaid,
    history: Object.keys(kept).map((year) => ({
      year: Number(year),
      share: kept[year]! / premiums[year]!,
    })),
    since: {
      from,
      to,
      bills: grew((y) => premiums[y]! - kept[y]!) - 1,
      kept: grew((y) => kept[y]!) - 1,
    },
    moves,
    alone: { prices: -lower, insured: alone('insured'), nongroup: alone('nongroup') },
    choice: { ...choiceOf(base, world.params.levers), worst: worst.care + worst.running },
  };
}
