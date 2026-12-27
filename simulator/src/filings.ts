// What real hospitals report to Medicare every year, and what can be worked out from it.
//
// A report shows beds, stays, charges, income and spending. It does not show what private plans
// paid, or which patients had a private Medicare plan. So how much care a hospital gives, and to
// whose patients, is worked out here from what it does show, the same way for every hospital.
// Differences between hospitals are more reliable than any single result.
import type { Params } from './params.ts';

/** Payer groups on a hospital's books. */
export const BOOKS = [
  'private',
  'medicare',
  'advantage',
  'medicaid',
  'uninsured',
  'other',
] as const;
export type Book = (typeof BOOKS)[number];

/** What insurance claims collected by RAND show about a hospital. This is not in its report. */
export interface Claim {
  /** The system that runs it. Missing if it is on its own. */
  system?: string;
  /** What private plans paid, multiple of what Medicare would have paid it for the same care. */
  price?: number;
  /** The same for stays and for outpatient care. */
  stayPrice?: number;
  outpatientPrice?: number;
  /** $ that private plans paid for a stay of average difficulty. */
  perStay?: number;
  /** What Medicare would have paid for all the care in the claims, $ millions. */
  seen?: number;
  /** Medicare's rating of the hospital, 1 to 5. */
  stars?: number;
}

/** One hospital's report. `data/hospitals.json` says what each number means. */
export interface Filing {
  id: string;
  name: string;
  /** City and state, as in "Tulsa, OK". */
  city: string;
  area: number;
  family: number;
  owner: 'n' | 'f' | 'g';
  kind: 'g' | 'c' | 'k';
  beds: number;
  stays: number;
  stayDays: number;
  medicareStays: number;
  medicareDays: number;
  medicarePerStay: number;
  medicaid: number;
  outpatient: number;
  revenue: number;
  otherIncome: number;
  spending: number;
  careCost: number;
  medicaidRevenue: number;
  unpaid: number;
  residents: number;
  /** Missing where RAND does not list the hospital, or if its file is not on this machine. */
  claim?: Claim;
}

export interface Filings {
  /** Metro areas first, then rural ones, each from the largest to the smallest. */
  areas: { code: string; name: string; rural: boolean }[];
  hospitals: Filing[];
}

export const stateOf = (f: Filing): string => f.city.slice(-2);

/** What one hospital does in a year. */
export interface Workload {
  /** All care given, $ millions at Medicare prices. */
  units: number;
  /**
   * The part given to each payer's patients. Reports do not tell private plans from small programs,
   * so both get everything that is left: compare hospitals, do not add up payers.
   */
  care: Record<Book, number>;
  /** Share of its income that it keeps. Unknown if its accounts cannot be used. */
  margin: number | undefined;
  /** Income from its own patients, and spending on their care, per unit of care. */
  income: number | undefined;
  cost: number | undefined;
  /**
   * The hospital beside others in its state, 0 where unknown: what it spends per unit of care
   * (log scale), and the share of its income that it keeps.
   */
  against: { cost: number; margin: number };
}

const total = <T>(list: readonly T[], f: (x: T) => number): number =>
  list.reduce((s, x) => s + f(x), 0);
const within = (x: number, limit: number): number => Math.max(-limit, Math.min(limit, x));

/** Who a hospital's patients are, as shares of all its care, and how much is given in all. */
function patients(
  P: Params['markets'],
  f: Filing,
): {
  medicare: number;
  advantage: number;
  medicaid: number;
  uninsured: number;
  /** All care relative to the care of its stays, with a Medicare stay as the measure. */
  perStay: number;
} {
  const R = P.reports;
  const plans = (P.medicareAdvantageByState as Record<string, number>)[stateOf(f)]!;
  // Members of private Medicare plans use hospitals about as much as everyone else on Medicare.
  const traditional = Math.min(0.9, f.medicareStays);
  const advantage = Math.min(0.92 - traditional, (traditional * plans) / (1 - plans));
  const stays = traditional + advantage;
  const size = stays + (1 - stays) * R.otherStays;
  const beside = Math.min(12, f.outpatient / Math.max(0.05, 1 - f.outpatient)) * R.outpatientWorth;
  const outpatient = beside / (1 + beside);
  const seniors = (stays / size) * (1 - outpatient + outpatient * R.outpatientMedicare);
  const uninsured =
    f.spending > 0 ? Math.min(0.15, (R.unpaidUninsured * f.unpaid) / f.spending) : 0;
  const medicaid = f.medicaid || R.usualMedicaid;
  // Every hospital has some patients with private insurance.
  const fit = Math.min(1, (0.97 - uninsured) / (seniors + medicaid));
  return {
    medicare: (fit * seniors * traditional) / (stays || 1),
    advantage: (fit * seniors * advantage) / (stays || 1),
    medicaid: fit * medicaid,
    uninsured,
    perStay: size * (1 + beside),
  };
}

/** How each hospital differs from its state's average, with every unit of care counted once. */
function besideState(
  rows: readonly { f: Filing; units: number }[],
  values: readonly (number | undefined)[],
  limit: number,
): number[] {
  const states = new Map<string, { units: number; sum: number }>();
  rows.forEach(({ f, units }, k) => {
    if (values[k] === undefined) return;
    const s = states.get(stateOf(f)) ?? { units: 0, sum: 0 };
    states.set(stateOf(f), { units: s.units + units, sum: s.sum + units * values[k] });
  });
  return rows.map(({ f }, k) => {
    const s = states.get(stateOf(f));
    return s && values[k] !== undefined ? within(values[k] - s.sum / s.units, limit) : 0;
  });
}

/** Works out every hospital's care and money from the reports. */
export function workloads(P: Params['markets'], filings: readonly Filing[]): Workload[] {
  const R = P.reports;
  const rows = filings.map((f) => {
    const mix = patients(P, f);
    // What Medicare pays per stay measures how much a stay involves. Small rural and children's
    // hospitals are paid in other ways, and Maryland pays by its own rules.
    const measured =
      f.kind === 'g' &&
      f.medicarePerStay > 0 &&
      f.stays * f.medicareStays >= 100 &&
      stateOf(f) !== 'MD';
    // Employed doctors and other businesses are on the books, but are not hospital care.
    const outside = R.outsideIncome * Math.max(0, f.spending - f.careCost);
    return {
      f,
      mix,
      measured,
      units: measured ? (f.stays * f.medicarePerStay * mix.perStay) / 1e6 : 0,
      /** From its own patients. 0 if the accounts cannot be used. */
      income: Math.max(0.3 * f.revenue, f.revenue - outside),
    };
  });
  // Medicare pays small rural hospitals 1% more than their care costs, which tells what it is worth
  // at Medicare's prices. Elsewhere income tells it, and if that is missing too, the stays do.
  const known = rows.filter((r) => r.measured && r.income > 0);
  const usual = total(known, (r) => r.income) / total(known, (r) => r.units);
  for (const r of rows)
    if (!r.measured) r.units = r.f.kind === 'c' ? 1.01 * r.f.careCost : r.income / usual;
  for (const r of rows) {
    if (r.units > 0) continue;
    const alike = rows.filter((x) => x.f.kind === r.f.kind && x.income > 0);
    r.units = (r.f.stays * total(alike, (x) => x.units)) / total(alike, (x) => x.f.stays);
  }

  const income = rows.map((r) => (r.measured && r.income > 0 ? r.income / r.units : undefined));
  const margin = rows.map(({ f }) =>
    f.revenue > 0
      ? within(1 - f.spending / (f.revenue + R.operatingIncome * f.otherIncome), 0.5)
      : undefined,
  );
  const cost = rows.map((r) =>
    r.measured && r.f.careCost > 0 ? r.f.careCost / r.units : undefined,
  );
  const dearer = besideState(
    rows,
    cost.map((x) => (x === undefined ? undefined : Math.log(x))),
    0.5,
  );
  const kept = besideState(rows, margin, 0.3);
  return rows.map(({ units, mix }, k): Workload => {
    const rest = 1 - mix.medicare - mix.advantage - mix.medicaid - mix.uninsured;
    return {
      units,
      care: {
        private: units * rest,
        medicare: units * mix.medicare,
        advantage: units * mix.advantage,
        medicaid: units * mix.medicaid,
        uninsured: units * mix.uninsured,
        other: units * rest,
      },
      margin: margin[k],
      income: income[k],
      cost: cost[k],
      against: { cost: dearer[k]!, margin: kept[k]! },
    };
  });
}
