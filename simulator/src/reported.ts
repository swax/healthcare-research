// What makes a hospital expensive? What the hospitals' own reports say. Nothing here is simulated.
//
// A report shows what a hospital took in, spent and kept, and roughly whose patients it treated.
// It does not show what private plans paid. So the question is asked in four ways:
//   - What do hospitals that keep more of their income have in common?
//   - Do hospitals that take in more for the same care also spend more on it?
//   - RAND publishes private prices by state. How do hospitals in expensive states differ from others?
//   - What must private plans have paid on average, given what everyone else paid?
//
// These are comparisons, not experiments. Where two things go together, either can be the cause.
import {
  type Book,
  type Filing,
  type Filings,
  stateOf,
  type Workload,
  workloads,
} from './filings.ts';
import { raw } from './load.ts';
import type { Params } from './params.ts';

/** Some of the hospitals, taken together. */
export interface Group {
  label: string;
  hospitals: number;
  /** Share of their income that they keep. */
  kept: number;
  /** Share of them that spend more than they take in. */
  losing: number;
  /** Spending on patients per unit of care, relative to all. Missing where care is not measured. */
  cost?: number;
}

export interface Comparison {
  id: 'owner' | 'medicaid' | 'medicare' | 'local' | 'beds' | 'teaching' | 'pressure';
  title: string;
  groups: Group[];
}

/** Averages of some states, counting each state once. */
export interface StateGroup {
  label: string;
  states: number;
  /** Private price, multiple of Medicare. */
  price: number;
  /** Spending on patients per unit of care, relative to all hospitals. */
  cost: number;
  kept: number;
  /** Share of care that goes to people on Medicare, private Medicare plans included. */
  medicare: number;
  /** Share of care that goes to people on Medicare or Medicaid. */
  public: number;
  /** Share of local beds that a hospital has. */
  local: number;
  /** Share of care given by for-profit hospitals. */
  forProfit: number;
}
type StateFact = 'cost' | 'kept' | 'medicare' | 'public' | 'local' | 'forProfit';

export interface Reported {
  hospitals: number;
  metros: number;
  rural: number;
  beds: number;
  /** Millions of stays, and $ billions. */
  stays: number;
  revenue: number;
  spending: number;
  comparisons: Comparison[];
  states: {
    groups: StateGroup[];
    /** How closely each fact goes with the private price: 0 not at all, 1 or -1 in lockstep. */
    follows: Record<StateFact, number>;
    /** Costs and what is kept, taken together: share of the price differences explained. */
    explained: number;
    /** Rise in log price with log cost, and with the share of income kept. */
    slopes: { cost: number; kept: number };
  };
  /**
   * Beside a hospital of the same kind in the same state that takes in 1% less for the same care,
   * how many percent more does a hospital spend on it? Two answers, see `extraSpent`.
   */
  extraSpent: { label: string; low: number; high: number }[];
  /** What private plans must have paid, multiple of Medicare, and how far each reading moves it. */
  privatePrice: { middle: number; readings: { label: string; low: number; high: number }[] };
}

export interface Row {
  f: Filing;
  w: Workload;
  /** What counts toward its operating margin, $ millions. */
  income: number;
  /** Share of the beds in its area. */
  local: number;
}
/** A hospital with usable accounts whose care can be measured. */
export type Measured = Row & { w: { income: number; cost: number; margin: number } };
export const isMeasured = (r: Row): r is Measured =>
  r.w.income !== undefined && r.w.cost !== undefined && r.w.margin !== undefined;

const sum = <T>(list: readonly T[], f: (x: T) => number): number =>
  list.reduce((s, x) => s + f(x), 0);
const mean = <T>(list: readonly T[], f: (x: T) => number): number => sum(list, f) / list.length;
/** Average over all the care that these hospitals give. */
export const perUnit = <R extends Row>(list: readonly R[], f: (r: R) => number): number =>
  sum(list, (r) => f(r) * r.w.units) / sum(list, (r) => r.w.units);
/** Share of its care that goes to patients of these payers. */
export const careShare = (r: Row, ...books: Book[]): number =>
  sum(books, (b) => r.w.care[b]) / r.w.units;
/** Share of their income that some hospitals keep together. */
export const kept = (list: readonly Row[]): number =>
  1 - sum(list, (r) => r.f.spending) / sum(list, (r) => r.income);

export function readRows(P: Params['markets'], { hospitals }: Filings): Row[] {
  const beds = new Map<number, number>();
  for (const f of hospitals) beds.set(f.area, (beds.get(f.area) ?? 0) + f.beds);
  return workloads(P, hospitals).map((w, k): Row => {
    const f = hospitals[k]!;
    const income = f.revenue + P.reports.operatingIncome * f.otherIncome;
    return { f, w, income, local: f.beds / beds.get(f.area)! };
  });
}

function compare(rows: Row[], isRural: (r: Row) => boolean): Comparison[] {
  const usual = perUnit(rows.filter(isMeasured), (r) => r.w.cost);
  const group = (label: string, list: Row[]): Group => {
    const known = list.filter(isMeasured);
    return {
      label,
      hospitals: list.length,
      kept: kept(list),
      losing: list.filter((r) => r.w.margin! < 0).length / list.length,
      // The few that can be measured do not speak for all small rural or children's hospitals.
      cost: known.length < list.length / 2 ? undefined : perUnit(known, (r) => r.w.cost) / usual,
    };
  };
  const all = rows.filter((r) => r.w.margin !== undefined);
  // Small rural and children's hospitals are paid by other rules, so they are kept apart.
  const general = all.filter((r) => r.f.kind === 'g');
  const some = (label: string, test: (r: Row) => boolean, list = general): Group =>
    group(label, list.filter(test));
  /** Five groups of equal size, from the least to the most, each named after its middle one. */
  const fifths = (f: (r: Row) => number, list = general, unit = ''): Group[] => {
    const sorted = [...list].sort((a, b) => f(a) - f(b));
    const at = (k: number): number => Math.round((k * sorted.length) / 5);
    return [0, 1, 2, 3, 4].map((k) => {
      const part = sorted.slice(at(k), at(k + 1));
      const middle = f(part[Math.floor(part.length / 2)]!);
      return group(`About ${unit ? `${middle} ${unit}` : `${Math.round(100 * middle)}%`}`, part);
    });
  };
  const residents = (r: Row): number => r.f.residents / r.f.beds;
  /** What it keeps of its income from everyone but traditional Medicare, which pays 1 per unit. */
  const elsewhere = (r: Measured): number =>
    1 - (r.f.spending - r.w.cost * r.w.care.medicare) / (r.income - r.w.care.medicare);
  return [
    {
      id: 'owner',
      title: 'Kind of hospital',
      groups: [
        some('Nonprofit', (r) => r.f.owner === 'n'),
        some('For-profit', (r) => r.f.owner === 'f'),
        some('Government', (r) => r.f.owner === 'g'),
        some('Small rural hospitals, any owner', (r) => r.f.kind === 'c', all),
        some("Children's hospitals, any owner", (r) => r.f.kind === 'k', all),
        group('All hospitals', all),
      ],
    },
    {
      id: 'medicaid',
      title: 'Share of care given to people on Medicaid',
      groups: fifths((r) => careShare(r, 'medicaid')),
    },
    {
      id: 'medicare',
      title: 'Share of care given to people on Medicare',
      groups: fifths((r) => careShare(r, 'medicare', 'advantage')),
    },
    {
      id: 'local',
      title: 'Share of the beds in its metro area',
      groups: fifths(
        (r) => r.local,
        general.filter((r) => !isRural(r)),
      ),
    },
    { id: 'beds', title: 'Size', groups: fifths((r) => r.f.beds, general, 'beds') },
    {
      id: 'teaching',
      title: 'Doctors in training',
      groups: [
        some('None', (r) => residents(r) === 0),
        some('Up to one for every two beds', (r) => residents(r) > 0 && residents(r) < 0.5),
        some('More', (r) => residents(r) >= 0.5),
      ],
    },
    {
      // The two groups that MedPAC compares, but for one year instead of several.
      id: 'pressure',
      title: 'Kept of the income from everyone but traditional Medicare',
      groups: [
        some('1% or less', (r) => isMeasured(r) && elsewhere(r) <= 0.01),
        some('More than 5%', (r) => isMeasured(r) && elsewhere(r) > 0.05),
      ],
    },
  ];
}

/**
 * Income and spending are both divided by the same count of care, so errors in that count make them
 * look alike. A second count, by days of stay, has errors of its own. Comparing one with the other
 * leaves out what is wrong in only one of them. The truth should lie between the two answers.
 */
function extraSpent(rows: Row[]): Reported['extraSpent'] {
  const kinds = [
    ['Nonprofit', 'n'],
    ['For-profit', 'f'],
    ['Government', 'g'],
  ] as const;
  return kinds.map(([label, owner]) => {
    const list = rows.filter(isMeasured).filter((r) => r.f.owner === owner);
    /** How far each hospital is from the average of its state. */
    const beside = (f: (r: Measured) => number): number[] => {
      const states = Map.groupBy(list, (r) => stateOf(r.f));
      const usual = new Map([...states].map(([state, all]) => [state, mean(all, f)]));
      return list.map((r) => f(r) - usual.get(stateOf(r.f))!);
    };
    const days = (r: Measured): number =>
      (r.f.stays * r.f.stayDays) / Math.max(0.1, 1 - r.f.outpatient);
    const spent = beside((r) => Math.log(r.w.cost));
    const income = beside((r) => Math.log(r.w.income));
    const byDays = beside((r) => Math.log((r.w.income * r.w.units) / days(r)));
    const slope = (by: number[]): number =>
      sum(
        list.map((_, k) => by[k]! * spent[k]!),
        Number,
      ) /
      sum(
        list.map((_, k) => by[k]! * income[k]!),
        Number,
      );
    const ends = [slope(income), slope(byDays)];
    return { label, low: Math.min(...ends), high: Math.max(...ends) };
  });
}

function compareStates(P: Params['markets'], rows: Row[]): Reported['states'] {
  const known = rows.filter(isMeasured);
  const usual = perUnit(known, (r) => r.w.cost);
  const states = Object.entries(P.privatePriceByState as Record<string, number>)
    // RAND leaves out Maryland, where the state sets hospital prices.
    .filter(([state]) => state !== 'MD')
    .map(([state, percent]) => {
      const list = known.filter((r) => stateOf(r.f) === state);
      return {
        price: percent / 100,
        cost: perUnit(list, (r) => r.w.cost) / usual,
        kept: kept(list),
        medicare: perUnit(list, (r) => careShare(r, 'medicare', 'advantage')),
        public: perUnit(list, (r) => careShare(r, 'medicare', 'advantage', 'medicaid')),
        local: perUnit(list, (r) => r.local),
        forProfit: perUnit(list, (r) => (r.f.owner === 'f' ? 1 : 0)),
      };
    })
    .sort((a, b) => a.price - b.price);
  type State = (typeof states)[number];

  const third = (label: string, k: number): StateGroup => {
    const at = (x: number): number => Math.round((x * states.length) / 3);
    const part = states.slice(at(k), at(k + 1));
    const average = (key: keyof State): number => mean(part, (s) => s[key]);
    return {
      label,
      states: part.length,
      price: average('price'),
      cost: average('cost'),
      kept: average('kept'),
      medicare: average('medicare'),
      public: average('public'),
      local: average('local'),
      forProfit: average('forProfit'),
    };
  };

  // Prices and costs multiply, so they are compared on a log scale.
  const price = (s: State): number => Math.log(s.price);
  const cost = (s: State): number => Math.log(s.cost);
  const surplus = (s: State): number => s.kept;
  /** How much two facts move together (covariance). */
  const both = (f: (s: State) => number, g: (s: State) => number): number =>
    mean(states, (s) => f(s) * g(s)) - mean(states, f) * mean(states, g);
  const follows = (f: (s: State) => number): number =>
    both(price, f) / Math.sqrt(both(price, price) * both(f, f));
  // Least squares with two causes at once.
  const [cc, ck, kk] = [both(cost, cost), both(cost, surplus), both(surplus, surplus)];
  const [pc, pk] = [both(price, cost), both(price, surplus)];
  const slopes = {
    cost: (pc * kk - pk * ck) / (cc * kk - ck ** 2),
    kept: (pk * cc - pc * ck) / (cc * kk - ck ** 2),
  };
  return {
    groups: [third('Lowest third', 0), third('Middle third', 1), third('Highest third', 2)],
    follows: {
      cost: follows(cost),
      kept: follows(surplus),
      medicare: follows((s) => s.medicare),
      public: follows((s) => s.public),
      local: follows((s) => s.local),
      forProfit: follows((s) => s.forProfit),
    },
    explained: (slopes.cost * pc + slopes.kept * pk) / both(price, price),
    slopes,
  };
}

/** What is left of hospitals' income for private patients, per unit of the care they got. */
export function leftForPrivate(P: Params['markets'], known: readonly Measured[]): number {
  const { medicareAdvantage, medicaidHospital, medicaidSupplement } = P.publicPrices;
  const left = sum(known, ({ f, w }) => {
    // Where a report leaves out what Medicaid paid, use what it usually pays.
    const medicaid =
      f.medicaidRevenue > 0
        ? f.medicaidRevenue
        : (medicaidHospital + medicaidSupplement) * w.care.medicaid;
    // Care counted as uninsured is by definition care that nobody paid for.
    return w.income * w.units - w.care.medicare - medicareAdvantage * w.care.advantage - medicaid;
  });
  return left / sum(known, (r) => r.w.care.private);
}
const privatePriceFrom = (P: Params['markets'], filings: Filings): number =>
  leftForPrivate(P, readRows(P, filings).filter(isMeasured));

const READINGS = {
  otherStays: "How big other patients' stays are",
  outpatientWorth: 'How much outpatient care counts',
  outpatientMedicare: "Medicare's part of outpatient care",
  outsideIncome: 'How much income belongs to employed doctors',
  unpaidUninsured: 'How much unpaid care went to uninsured people',
} as const;

export function readReports(P: Params['markets'], filings: Filings): Reported {
  const rows = readRows(P, filings);
  const { hospitals, areas } = filings;
  const metros = areas.filter((a) => !a.rural).length;
  return {
    hospitals: hospitals.length,
    metros,
    rural: areas.length - metros,
    beds: sum(hospitals, (f) => f.beds),
    stays: sum(hospitals, (f) => f.stays) / 1e6,
    revenue: sum(hospitals, (f) => f.revenue) / 1e3,
    spending: sum(hospitals, (f) => f.spending) / 1e3,
    comparisons: compare(rows, (r) => areas[r.f.area]!.rural),
    states: compareStates(P, rows),
    extraSpent: extraSpent(rows),
    privatePrice: {
      middle: privatePriceFrom(P, filings),
      readings: Object.entries(READINGS).map(([key, label]) => {
        const { lo, hi } = raw.markets.reports[key as keyof typeof READINGS];
        const ends = [lo, hi].map((x) =>
          privatePriceFrom({ ...P, reports: { ...P.reports, [key]: x } }, filings),
        );
        return { label, low: Math.min(...ends), high: Math.max(...ends) };
      }),
    },
  };
}
