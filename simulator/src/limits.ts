// What if the most that patients pay in a year followed their income? The yearly limit of a private
// plan keeps families from ruin. But whoever has reached it saves nothing by going to a cheaper
// place, and the plan pays whatever the price is. This compares the plans of today with three other
// designs, for the same people and the same illnesses:
//
//   income   the limit is a share of the family's income
//   none     there is no limit at all. Nobody proposes this. It shows how much the limit matters
//   half     patients pay half of every bill up to a limit that follows income
//
// For each it asks how much is spent, who pays it, and what patients keep if they find a lower price.
import type { Baseline } from './accounts.ts';
import { runLever, type Study } from './levers.ts';
import type { Params } from './params.ts';
import { type Policy, TODAY } from './policy.ts';
import { refusals } from './refuse.ts';
import { amountsOfCare, INCOME_BANDS, type Outcome } from './simulate.ts';
import { bandOf, COV } from './types.ts';
import type { World } from './world.ts';
import { groupOf, owedOn, YearSimulator } from './year.ts';

export const DESIGNS = ['today', 'income', 'none', 'half'] as const;
export type DesignId = (typeof DESIGNS)[number];

export interface Design {
  id: DesignId;
  label: string;
  /** Change in national health spending, $ per year. */
  change: number;
  /**
   * Change in what is spent on the hospitals, doctors and drugs of people with private insurance,
   * and in the amount of care they get, share.
   */
  spending: number;
  care: number;
  /** Share of these people who reach their limit, and of the money that is spent on them. */
  atLimit: number;
  reached: number;
  /** What patients keep of each dollar saved at a place that charges a fifth less. */
  keeps: { planned: number; stays: number };
  /** By income, as in INCOME_BANDS. */
  families: Families[];
}

export interface Families {
  /** Families with somebody in a private plan. */
  count: number;
  /** What such a family pays for care in a year, on average, $. Premiums are not included. */
  paid: number;
  /** Share of them who pay more than a tenth of their income. */
  heavy: number;
}

export interface Limits {
  designs: Design[];
  /** Change in national health spending if the limit is another share of income, $ per year. */
  levels: { share: number; change: number }[];
}

const HEAVY = 0.1;
/** Other limits to try, as shares of income. */
const LEVELS = [0.05, 0.1];

export const designs = (L: Params['levers']): Policy[] => [
  { ...TODAY, label: 'Today\u2019s plans' },
  { id: 'income', label: 'The limit is 7.5% of income', yearlyLimit: L.incomeLimit },
  { id: 'none', label: 'No limit at all', yearlyLimit: 'none' },
  {
    id: 'half',
    label: 'Half of every bill, up to 7.5% of income',
    patientPart: L.halfUntilLimit.part,
    yearlyLimit: L.halfUntilLimit,
  },
];

/** What families with a private plan pay for care in a year, by income. */
export function familiesUnder({ world, calibration }: Baseline, policy: Policy): Families[] {
  const { households, household, n, weight } = world.pop;
  const year = new YearSimulator(world, policy, calibration);
  const paid = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    if (groupOf(year.coverageOf(i)) !== 'private') continue;
    year.run(i);
    const h = household[i]!;
    paid.set(h, (paid.get(h) ?? 0) + Math.min(year.bill.limit, owedOn(year.bill)));
  }
  const rows = INCOME_BANDS.map(() => ({ count: 0, paid: 0, heavy: 0 }));
  for (const [h, x] of paid) {
    const row = rows[bandOf(INCOME_BANDS, households.fpl[h]!)]!;
    row.count++;
    row.paid += x;
    if (x > HEAVY * households.income[h]!) row.heavy++;
  }
  return rows.map(({ count, paid, heavy }) => ({
    count: count * weight,
    paid: paid / count,
    heavy: heavy / count,
  }));
}

/** Amount of care of people with private insurance, at what Medicare pays, $. */
function careOf(world: World, outcome: Outcome): number {
  const K = world.items.length;
  const of = (c: number): Float64Array =>
    amountsOfCare(world, outcome).subarray(c * K, (c + 1) * K);
  return [...of(COV.employer), ...of(COV.nongroup)].reduce((sum, x) => sum + x, 0);
}

export function compareLimits(study: Study): Limits {
  const { base } = study;
  const { world } = base;
  const today = refusals(base);
  const under = (policy: Policy): ReturnType<typeof runLever> =>
    runLever(study, { policy, group: 'use', basis: 'model', plain: '' });
  const rows = designs(world.params.levers).map((policy, x): Design => {
    const same = x === 0;
    const ran = same ? undefined : under(policy);
    const r = same ? today : refusals(base, policy, ran!.outcome);
    return {
      id: DESIGNS[x]!,
      label: policy.label,
      change: ran?.result.change ?? 0,
      spending: r.money / today.money - 1,
      care: ran ? careOf(world, ran.outcome) / careOf(world, base.outcome) - 1 : 0,
      atLimit: r.atLimit.part,
      reached: r.reasons.limit.part,
      keeps: { planned: r.keeps.planned.part, stays: r.keeps.stays.part },
      families: familiesUnder(base, policy),
    };
  });
  const levels = LEVELS.map((share) => {
    const policy = { id: 'level', label: 'Level', yearlyLimit: { above: [0], share: [share] } };
    return { share, change: under(policy).result.change };
  });
  return { designs: rows, levels };
}
