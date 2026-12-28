// What comes first, high prices or high costs? One year cannot tell. So this follows hospitals from
// 2016 to 2024 and asks five things:
//
//   - Prices. Do private prices in insurance claims rise after a hospital's costs rose?
//   - Extra money. Medicaid sometimes pays a hospital far more, or far less, from one year to the
//     next. Does spending follow?
//   - Extra costs. In 2021 and 2022 nurses were scarce, and hospitals had to hire temporary staff at
//     far higher pay. Does income follow?
//   - Timing. If one of the two grew, income or spending, does the other grow later?
//   - Fuller beds. If a hospital treats more people than before, how much more does it spend?
//
// Every hospital is compared with itself some years before, for the same amount of care, and that
// change with the changes at other hospitals in its state. Whatever happens to all hospitals of a
// state at once, such as inflation or Covid, drops out, so nothing here says who pays for that.
//
// One thing can fool all of this: a hospital that takes on harder cases earns more and spends more,
// and neither is the cause of the other. test/follow.test.ts has a made-up country with such
// hospitals, where the truth is known, to see how far off the answers are.
import type { Change } from './claims.ts';
import { fit } from './fit.ts';

/** One report to Medicare. Everything is counted over the days it covers. */
export interface PeriodReport {
  /** First and last day, counted from January 1, 1970. */
  from: number;
  to: number;
  stays: number;
  days: number;
  medicareStays: number;
  /** What Medicare paid for its stays before any extras, $. */
  medicareBasic: number;
  /** Charges, $. They show how care divides between stays and outpatient visits, and by payer. */
  inpatient: number;
  outpatient: number;
  medicaid: number;
  /** Income from patients, and Medicaid's part of it, $. */
  income: number;
  medicaidIncome: number;
  /** All spending, and the pay for own and for temporary staff in it, $. */
  spending: number;
  payroll: number;
  temporary: number;
}
const FLOWS = [
  ...(['stays', 'days', 'medicareStays', 'medicareBasic', 'inpatient', 'outpatient'] as const),
  ...(['medicaid', 'income', 'medicaidIncome', 'spending', 'payroll', 'temporary'] as const),
];
export type Flows = Record<(typeof FLOWS)[number], number>;

/** RAND's collections of insurance claims, by number: 2016 to 2018, 2018 to 2020, 2020 to 2022. */
export type Round = 3 | 4 | 5;
export interface PaidByPlans {
  /** What private plans paid, multiple of what Medicare would have paid. */
  price?: number;
  /** $ per outpatient service and per stay of average difficulty. */
  perVisit?: number;
  perStay?: number;
  /** What Medicare would have paid for all the care in the claims, $ millions. */
  seen: number;
}

export interface Followed {
  id: string;
  state: string;
  /** Its metro area, or the rural part of its state. */
  area: string;
  owner: 'n' | 'f' | 'g';
  /** The company that runs it, or its own number. */
  company: string;
  reports: PeriodReport[];
  claims: Partial<Record<Round, PaidByPlans>>;
}

/** Calendar years. Two of them even out what falls into which report. */
type Years = readonly [first: number, last: number];
const EARLY: Years = [2016, 2017];
/** The last years before Covid. */
const BASE: Years = [2018, 2019];
/** When temporary staff cost the most, and the latest reports. */
const SCARCE: Years = [2021, 2022];
const LATE: Years = [2023, 2024];

const sum = <T>(list: readonly T[], f: (x: T) => number): number =>
  list.reduce((s, x) => s + f(x), 0);
const within = (x: number, low: number, high: number): number => Math.max(low, Math.min(high, x));
export const middle = (list: number[]): number =>
  [...list].sort((a, b) => a - b)[list.length >> 1]!;
const dayOf = (year: number): number => Date.UTC(year, 0, 1) / 864e5;

type Averages = Flows & { covered: number };
const known = new WeakMap<Followed, Map<string, Averages>>();
/** Yearly averages over some years, and the share of their days that reports cover. */
export function yearly(h: Followed, years: Years): Averages {
  const before = known.get(h) ?? new Map<string, Averages>();
  known.set(h, before);
  const [key, [first, last]] = [years.join(), years];
  const found = before.get(key);
  if (found) return found;

  const [start, end] = [dayOf(first), dayOf(last + 1) - 1];
  const out = Object.fromEntries(FLOWS.map((k) => [k, 0])) as Flows;
  let days = 0;
  for (const r of h.reports) {
    const n = Math.min(end, r.to) - Math.max(start, r.from) + 1;
    if (n <= 0) continue;
    days += n;
    for (const k of FLOWS) out[k] += (r[k] * n) / (r.to - r.from + 1);
  }
  for (const k of FLOWS) out[k] *= days > 0 ? 365.25 / days : 0;
  const answer = { ...out, covered: days / (end - start + 1) };
  before.set(key, answer);
  return answer;
}
export const inYear = (h: Followed, year: number): Averages => yearly(h, [year, year]);

/** Whether these years can be compared with others: most days covered, and accounts that make sense. */
const usable = (x: Averages): boolean =>
  x.covered > 0.6 &&
  x.stays > 200 &&
  x.days > 300 &&
  x.inpatient > 0 &&
  x.payroll > 0 &&
  x.income > 0.3 * x.spending &&
  x.income < 2.2 * x.spending;

/** All care relative to the care of its stays, if charges are to be believed. */
const beside = (x: Flows): number => 1 + x.outpatient / x.inpatient;
export const allCare = (x: Flows): number => x.stays * beside(x);
export const medicaidPart = (x: Flows): number => x.medicaid / (x.inpatient + x.outpatient);
/** Medicare's basic price of a stay: how sick the patients are. */
const sickness = (x: Flows): number =>
  x.medicareStays > 50 ? x.medicareBasic / x.medicareStays : NaN;

/** Whether income divides into Medicaid's and that of the other payers in a way that makes sense. */
const divided = (x: Flows): boolean =>
  x.medicaidIncome > 0 && x.medicaid > 0 && medicaidPart(x) < 0.9 && x.income > x.medicaidIncome;
/** What Medicaid pays for the same care, and what everyone else does. */
export const medicaidPays = (x: Flows): number => x.medicaidIncome / (allCare(x) * medicaidPart(x));
export const othersPay = (x: Flows): number =>
  (x.income - x.medicaidIncome) / (allCare(x) * (1 - medicaidPart(x)));

/** A hospital before and after, and what came from outside in between, as a share of its spending. */
export interface Case {
  h: Followed;
  a: Flows;
  b: Flows;
  push: number;
  /** The year of a sudden change, or of the one that did not come. */
  year?: number;
}
type Push = (a: Flows, b: Flows) => number;

/** Medicaid's money beyond what the patients of today would have brought at the old rates. */
const extraMoney: Push = (a, b) => {
  const old = medicaidPays(a) * allCare(b) * medicaidPart(b);
  const extra = (b.medicaidIncome - old) / a.spending;
  return divided(a) && divided(b) && Math.abs(extra) < 0.4 ? extra : NaN;
};
/** What temporary staff cost beyond what it used to. */
export const extraCosts: Push = (a, b) =>
  within((b.temporary - a.temporary) / a.spending, -0.02, 0.15);
/** The same, but only as far as a larger part of all pay went to them. */
export const largerPart: Push = (a, b) => {
  const part = (x: Flows): number => x.temporary / (x.temporary + x.payroll);
  return within(((part(b) - part(a)) * (a.temporary + a.payroll)) / a.spending, -0.02, 0.15);
};

/** The most extreme values say more about mistakes in reports than about hospitals. */
function trimmed(values: number[], part = 0.02): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number): number => sorted[Math.floor(q * (sorted.length - 1))]!;
  return values.map((x) => within(x, at(part), at(1 - part)));
}
const growth = (a: Flows, b: Flows, f: (x: Flows) => number): number => Math.log(f(b) / f(a));
/** How the amount of care grew, which is held constant: stays, days in them, and outpatient care. */
const careGrowth = (a: Flows, b: Flows): number[] =>
  [(x: Flows) => x.stays, (x: Flows) => x.days, beside].map((f) => growth(a, b, f));
const columns = (rows: number[][]): number[][] =>
  (rows[0] ?? []).map((_, k) => trimmed(rows.map((r) => r[k]!)));

/** What is compared with what. */
interface Design {
  /** What the push changes first. The question is how much of that shows up on the other side. */
  first: 'income' | 'spending';
  /** What else is held constant, besides the amount of care. */
  held?: (c: Case) => number[];
  /** Hospitals that are not independent of each other. */
  alike: (h: Followed) => string;
  /** How much more a larger hospital counts: 0.5 for the square root of its income. */
  size?: number;
}
const MONEY: Design = {
  first: 'income',
  held: ({ a }) => [a.medicaidIncome / a.spending],
  alike: (h) => h.state,
};
const COSTS: Design = { first: 'spending', alike: (h) => h.company };

/** What follows extra money or extra costs. */
export interface Reaction {
  /** Hospitals compared. One can count several times, for different years. */
  cases: number;
  /** In how many of them money suddenly changed, if that is what was looked for. */
  jumps?: number;
  /** How many of these changes were raises, and what the middle one brought, as a share of spending. */
  raises?: { cases: number; usual: number };
  /** Change in %, where the push was worth 1% of a hospital's spending. */
  income: Change;
  spending: Change;
  payroll: Change;
  /**
   * What became of each extra dollar. If money came first, the part of it that was spent. If costs
   * came first, the part that came back as income. Strictly this is % for each 1%, which is about
   * the same, because hospitals spend nearly all they take in.
   */
  passed: Change;
}

/** Results of a comparison as numbers with their margins of error. */
const change = (x: { slopes: number[]; give: number[] }, k = 0): Change => ({
  change: x.slopes[k]!,
  give: x.give[k]!,
});

/** What follows a push. */
function react(
  cases: Case[],
  d: Design,
  group = (c: Case): string => `${c.h.state} ${c.year}`,
): Reaction {
  const push = trimmed(cases.map((c) => c.push));
  const held = columns(cases.map((c) => [...(d.held?.(c) ?? []), ...careGrowth(c.a, c.b)]));
  const grown = (f: (x: Flows) => number): number[] =>
    trimmed(cases.map(({ a, b }) => growth(a, b, f)));
  const income = grown((x) => x.income);
  const spending = grown((x) => x.spending);
  const payroll = grown((x) => x.payroll + x.temporary);
  const shared = {
    weight: cases.map(({ a }) => (a.income / 1e8) ** (d.size ?? 0.5)),
    within: cases.map(group),
    alike: cases.map((c) => d.alike(c.h)),
  };
  const after = (effect: number[]): Change =>
    change(fit({ effect, causes: [push, ...held], ...shared }));
  const [cause, effect] = d.first === 'income' ? [income, spending] : [spending, income];
  return {
    cases: cases.length,
    income: after(income),
    spending: after(spending),
    payroll: after(payroll),
    // Only the part of the first change that the push set off counts.
    passed: change(fit({ effect, causes: [cause, ...held], instead: [push, ...held], ...shared })),
  };
}

/** Years in which Medicaid's pay may have jumped. Two years before and one after must be known. */
export const JUMPS = [2018, 2019, 2020, 2021, 2022, 2023];
interface Sudden {
  /** Whose pay: Medicaid's, or Medicare's basic price of a stay by the same rule. */
  payer?: 'medicaid' | 'medicare';
  /** How far pay must move to count, as a logarithm: 0.3 is 35% up or 26% down. */
  least?: number;
  /** Look at Medicaid's pay compared with that of the hospital's other payers. */
  compared?: boolean;
  /** Leave out hospitals whose other payers changed what they pay by more than others did. */
  steady?: boolean;
}

/**
 * Hospitals before and after a year in which Medicaid's pay for the same care jumped, and stayed
 * there, and hospitals where it hardly moved in the same year. Harder cases would show in what
 * everyone pays, and rarely come from one year to the next.
 */
export function sudden(
  hospitals: readonly Followed[],
  { payer = 'medicaid', least = 0.3, compared, steady }: Sudden = {},
): Case[] {
  const medicare = payer === 'medicare';
  const perStay = (x: Flows): number => x.medicareBasic / x.medicareStays;
  const pay = medicare
    ? perStay
    : (x: Flows): number => medicaidPays(x) / (compared ? othersPay(x) : 1);
  const clear = medicare
    ? (x: Flows): boolean => x.medicareStays > 200 && x.medicareBasic > 0
    : divided;
  return JUMPS.flatMap((year) => {
    const cases = hospitals.flatMap((h): Case[] => {
      const single = [-2, -1, 0, 1].map((k) => inYear(h, year + k));
      const [a, b] = [yearly(h, [year - 2, year - 1]), yearly(h, [year, year + 1])];
      if (![...single, a, b].every((x) => usable(x) && clear(x))) return [];
      const [before, last, next, later] = single as [Averages, Averages, Averages, Averages];
      const [earlier, first, lasting] = [
        growth(before, last, pay),
        growth(last, next, pay),
        growth(last, later, pay),
      ];
      const jump = first * lasting > 0 && Math.min(Math.abs(first), Math.abs(lasting)) > least;
      const still = Math.abs(first) < 0.12 && Math.abs(lasting) < 0.15;
      if (Math.abs(earlier) > 0.15 || (!jump && !still)) return [];
      const part = a.medicaidIncome / a.spending;
      const extra = medicare
        ? (b.medicareBasic - pay(a) * b.medicareStays) / a.spending
        : compared
          ? part * (pay(b) / pay(a) - 1)
          : extraMoney(a, b);
      return Math.abs(extra) < 0.4 ? [{ h, a, b, push: jump ? extra : 0, year }] : [];
    });
    if (!steady) return cases;
    const others = cases.map(({ a, b }) => growth(a, b, othersPay));
    const usual = middle(others);
    return cases.filter((_, k) => Math.abs(others[k]! - usual) < 0.1);
  });
}
/** What follows when Medicaid suddenly pays more or less. */
export function afterMoney(hospitals: readonly Followed[], how?: Sudden, size?: number): Reaction {
  const cases = sudden(hospitals, how);
  const jumps = cases.filter((c) => c.push !== 0).length;
  const up = cases.map((c) => c.push).filter((x) => x > 0);
  const raises = { cases: up.length, usual: up.length > 0 ? middle(up) : 0 };
  return { ...react(cases, { ...MONEY, size }), jumps, raises };
}

/** All hospitals in two pairs of years, and what came from outside in between. */
const between = (
  hospitals: readonly Followed[],
  push: Push,
  [from, to]: readonly [Years, Years],
  seen = to,
): Case[] =>
  hospitals.flatMap((h): Case[] => {
    const [a, b, late] = [from, to, seen].map((years) => yearly(h, years)) as [
      ...[Averages, Averages, Averages],
    ];
    if (![a, b, late].every(usable)) return [];
    const extra = push(a, b);
    return Number.isFinite(extra) ? [{ h, a, b: late, push: extra }] : [];
  });
/** What follows when temporary staff cost more than they used to. */
export const afterCosts = (
  hospitals: readonly Followed[],
  { push = extraCosts, seen = SCARCE, size }: { push?: Push; seen?: Years; size?: number } = {},
): Reaction => react(between(hospitals, push, [BASE, SCARCE], seen), { ...COSTS, size });

/** All hospitals of an area taken as one, to see what happens when costs rise for all of them. */
function wholeAreas(hospitals: readonly Followed[]): Change {
  const cases = [...Map.groupBy(hospitals, (h) => h.area).values()].flatMap((list): Case[] => {
    const rows = list
      .map((h) => [yearly(h, BASE), yearly(h, SCARCE)] as const)
      .filter((pair) => pair.every(usable));
    if (rows.length < 2) return [];
    const [a, b] = ([0, 1] as const).map(
      (k) => Object.fromEntries(FLOWS.map((f) => [f, sum(rows, (r) => r[k][f])])) as Flows,
    );
    return [{ h: list[0]!, a: a!, b: b!, push: extraCosts(a!, b!) }];
  });
  return react(cases, { ...COSTS, alike: (h) => h.state }, () => '').passed;
}

/** How far income and spending had moved by some year, for each extra dollar that came or was spent. */
export interface Step {
  /** Years since the last one before a jump, or the first of two calendar years. */
  when: number;
  income: Change;
  spending: Change;
}
function steps(
  when: readonly number[],
  start: number,
  whole: number,
  at: (k: number) => Reaction,
): Step[] {
  const share = (x: Change): Change => ({ change: x.change / whole, give: x.give / whole });
  const none = { change: 0, give: 0 };
  return when.map((k) => {
    if (k === start) return { when: k, income: none, spending: none };
    const r = at(k);
    return { when: k, income: share(r.income), spending: share(r.spending) };
  });
}
function aroundJumps(hospitals: readonly Followed[]): Step[] {
  const cases = sudden(hospitals);
  return steps([-2, -1, 0, 1, 2, 3], 0, react(cases, MONEY).income.change, (k) =>
    react(
      cases.flatMap((c): Case[] => {
        const [a, b] = [inYear(c.h, c.year! - 1), inYear(c.h, c.year! - 1 + k)];
        return usable(a) && usable(b) ? [{ ...c, a, b }] : [];
      }),
      MONEY,
    ),
  );
}
const aroundScarcity = (hospitals: readonly Followed[]): Step[] =>
  steps(
    [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023],
    BASE[0],
    afterCosts(hospitals).spending.change,
    (year) => afterCosts(hospitals, { seen: [year, year + 1] }),
  );

/** What grew later where something had grown by 1% more for two years, in %. */
interface Later {
  income: Change;
  spending: Change;
}
export interface Timing {
  /** Over how many years later growth is counted. */
  years: number;
  cases: number;
  afterIncome: Later;
  afterSpending: Later;
}
/**
 * Two years of growth against growth in the years after. The year in between is left out: a mistake
 * in a report that counted for both would look like growth that is taken back.
 */
export function timing(hospitals: readonly Followed[], years: number): Timing {
  const cases = [2019, 2020, 2021, 2022, 2023]
    .filter((year) => year + years <= 2024)
    .flatMap((year) =>
      hospitals.flatMap((h) => {
        const x = [year - 3, year - 1, year, year + years].map((y) => inYear(h, y));
        if (!x.every(usable)) return [];
        const [a, b, c, d] = x as [Averages, Averages, Averages, Averages];
        return [{ h, year, past: [a, b] as const, next: [c, d] as const }];
      }),
    );
  const held = columns(cases.map((c) => [...careGrowth(...c.next), ...careGrowth(...c.past)]));
  const grown = (when: 'past' | 'next', what: 'income' | 'spending'): number[] =>
    trimmed(cases.map((c) => growth(...c[when], (x) => x[what])));
  const causes = [grown('past', 'income'), grown('past', 'spending'), ...held];
  const [income, spending] = (['income', 'spending'] as const).map((what) =>
    fit({
      effect: grown('next', what),
      causes,
      weight: cases.map((c) => Math.sqrt(c.next[0].income / 1e8)),
      within: cases.map((c) => `${c.h.state} ${c.year}`),
      alike: cases.map((c) => c.h.company),
    }),
  );
  const after = (k: number): Later => ({
    income: change(income!, k),
    spending: change(spending!, k),
  });
  return { years, cases: cases.length, afterIncome: after(0), afterSpending: after(1) };
}

/** What a hospital spends when it treats more people, in % for each 1% more care. */
export interface Fuller {
  /** First and last years compared. */
  from: Years;
  to: Years;
  cases: number;
  spending: Change;
  payroll: Change;
}
/**
 * If beds, machines and staff were always just enough, 1% more care would cost 1% more. The less it
 * costs, the more of the hospital was standing ready anyway. Mistakes in the number of patients
 * would look like that too. So stays, and the days in them, which are counted apart, have to agree.
 */
export function whenFuller(hospitals: readonly Followed[], from: Years, to: Years): Fuller {
  const cases = hospitals.flatMap((h) => {
    const span = pair(h, from, to);
    return span?.every((x) => sickness(x) > 0) ? [{ h, a: span[0], b: span[1] }] : [];
  });
  const grown = (f: (x: Flows) => number): number[] =>
    trimmed(cases.map(({ a, b }) => growth(a, b, f)));
  const sicker = grown(sickness);
  const after = (f: (x: Flows) => number): Change =>
    change(
      fit({
        effect: grown(f),
        causes: [grown(allCare), sicker],
        instead: [grown((x) => x.days * beside(x)), sicker],
        weight: cases.map(({ a }) => Math.sqrt(a.income / 1e8)),
        within: cases.map((c) => c.h.state),
        alike: cases.map((c) => c.h.company),
      }),
    );
  return {
    ...{ from, to, cases: cases.length },
    spending: after((x) => x.spending),
    payroll: after((x) => x.payroll + x.temporary),
  };
}

/** Change in private prices, in %, and at how many hospitals. */
export type Priced = Change & { hospitals: number };
/** How prices in claims changed from round 4 to round 5, in %, for one unit of a cause. */
function pricesAfter(
  hospitals: readonly Followed[],
  cause: (h: Followed) => number,
  held: (h: Followed) => number[] = () => [],
  what: 'price' | 'perVisit' | 'perStay' = 'price',
): Priced {
  const list = hospitals.flatMap((h) => {
    const [was, is] = [h.claims[4], h.claims[5]];
    if (!was?.[what] || !is?.[what]) return [];
    const seen = Math.min(was.seen, is.seen);
    const [x, others] = [cause(h), held(h)];
    if (seen < 0.5 || ![x, ...others].every(Number.isFinite)) return [];
    return [{ h, x, others, seen, rise: within(Math.log(is[what] / was[what]), -0.6, 0.6) }];
  });
  const answer = fit({
    effect: list.map((r) => r.rise),
    causes: [trimmed(list.map((r) => r.x)), ...columns(list.map((r) => r.others))],
    weight: list.map((r) => r.seen / (r.seen + 3)),
    within: list.map((r) => r.h.state),
    alike: list.map((r) => r.h.company),
  });
  return { ...change(answer), hospitals: list.length };
}
/** The years of a hospital, if they can be compared. */
const pair = (h: Followed, from: Years, to: Years): [Averages, Averages] | undefined => {
  const [a, b] = [yearly(h, from), yearly(h, to)];
  return usable(a) && usable(b) ? [a, b] : undefined;
};

/** Whether prices rise where 10% more had come to be spent on the same care, asked in several ways. */
export function pricesAfterCosts(hospitals: readonly Followed[]): (Priced & { label: string })[] {
  const ask = (
    label: string,
    [from, to]: readonly [Years, Years],
    f = (x: Flows): number => x.spending,
    what?: 'perVisit' | 'perStay',
  ): Priced & { label: string } => ({
    label,
    ...pricesAfter(
      hospitals,
      (h) => {
        const years = pair(h, from, to);
        return years ? growth(...years, f) / 10 : NaN;
      },
      (h) => {
        const years = pair(h, from, to);
        return years ? careGrowth(...years) : [NaN];
      },
      what,
    ),
  });
  const before = [EARLY, BASE] as const;
  return [
    ask('Spending, from 2016 and 2017 to 2018 and 2019', before),
    ask('Spending in the years of the claims, to 2021 and 2022', [BASE, SCARCE]),
    ask('Pay for staff instead of all spending', before, (x) => x.payroll + x.temporary),
    ask('The price of outpatient services', before, undefined, 'perVisit'),
    ask('The price of a stay', before, undefined, 'perStay'),
  ];
}

/** Income or spending for the same care, on a scale where 0.1 is about 10%. */
const perCare = (h: Followed, what: 'income' | 'spending', years: Years): number => {
  const x = yearly(h, years);
  return usable(x) ? Math.log(x[what] / (allCare(x) * sickness(x))) : NaN;
};

/**
 * Whether prices in claims show in the hospitals' own books: how much more income they have from
 * the same care, in %, where the price is 10% higher, and where it rose by 10% between rounds.
 */
function inBooks(hospitals: readonly Followed[]): { level: Change; rise: Change } {
  const rows = hospitals.flatMap((h) => {
    const [was, is] = [h.claims[4], h.claims[5]];
    const [before, after] = [BASE, SCARCE].map((years) => perCare(h, 'income', years));
    if (!was?.price || !is?.price || !Number.isFinite(before! + after!)) return [];
    const seen = Math.min(was.seen, is.seen);
    if (seen < 0.5) return [];
    const price = Math.log(is.price);
    return [
      { h, price, seen, income: after!, rose: price - Math.log(was.price), more: after! - before! },
    ];
  });
  const shared = {
    weight: rows.map((r) => r.seen / (r.seen + 3)),
    within: rows.map((r) => r.h.state),
    alike: rows.map((r) => r.h.company),
  };
  const ten = (effect: number[], cause: number[]): Change => {
    const { slopes, give } = fit({ effect: trimmed(effect), causes: [trimmed(cause)], ...shared });
    return { change: 10 * slopes[0]!, give: 10 * give[0]! };
  };
  return {
    level: ten(
      rows.map((r) => r.income),
      rows.map((r) => r.price),
    ),
    rise: ten(
      rows.map((r) => r.more),
      rows.map((r) => r.rose),
    ),
  };
}

/** Whether hospitals keep their place among all others from one round to the next. */
function places(
  hospitals: readonly Followed[],
  from: Round,
  to: Round,
): OverTime['prices']['places'] {
  const both = hospitals.filter((h) =>
    [h.claims[from], h.claims[to]].every((c) => c?.price && c.seen >= 1),
  );
  const top = (round: Round, part: number): Set<Followed> =>
    new Set(
      [...both]
        .sort((x, y) => y.claims[round]!.price! - x.claims[round]!.price!)
        .slice(0, Math.round(part * both.length)),
    );
  const [first, still] = [top(from, 0.2), top(to, 0.4)];
  const logs = ([from, to] as const).map((r) => both.map((h) => Math.log(h.claims[r]!.price!)));
  const { explained } = fit({
    effect: logs[1]!,
    causes: [logs[0]!],
    weight: both.map(() => 1),
    alike: both,
  });
  return {
    hospitals: both.length,
    alike: Math.sqrt(explained),
    stillHigh: [...first].filter((h) => still.has(h)).length / first.size,
  };
}

/** One test, for all hospitals and by owner, year by year, and with the comparison made otherwise. */
export interface Tested {
  owners: Record<'all' | Followed['owner'], Reaction>;
  path: Step[];
  /** What became of each extra dollar, see `Reaction.passed`. */
  otherwise: (Change & { label: string })[];
}
export interface OverTime {
  /** All general hospitals: spending, and what of it went to temporary staff, $ billions. */
  years: { year: number; spending: number; temporary: number }[];
  prices: {
    /** From claims of 2016 to 2018 to those of 2020 to 2022. */
    places: { hospitals: number; alike: number; stillHigh: number };
    /** See `inBooks`. */
    books: { level: Change; rise: Change };
    /** See `pricesAfterCosts`. All these are changes from claims of 2018 to 2020 to 2020 to 2022. */
    afterCosts: (Priced & { label: string })[];
    /** Where a hospital spent 10% more on the same care than others to begin with. */
    ifExpensive: Priced;
    /** Where temporary staff, or extra money from Medicaid, were worth 1% of its spending. */
    afterStaff: Priced;
    afterMoney: Priced;
  };
  /** After Medicaid suddenly paid more or less. */
  money: Tested & {
    /** Lowest and highest part spent if any one state is left out. */
    withoutOneState: [low: number, high: number];
  };
  /** After extra costs for temporary staff, from 2018 and 2019 to 2021 and 2022. */
  costs: Tested;
  timing: Timing[];
  fuller: Fuller[];
}

/** The states left out: Maryland sets prices itself, and D.C. has too few hospitals to compare. */
export const APART: ReadonlySet<string> = new Set(['MD', 'DC']);

/** Everything above for all general hospitals. */
export function follow(everyone: readonly Followed[]): OverTime {
  const hospitals = everyone.filter((h) => !APART.has(h.state));
  const owned = (test: (list: readonly Followed[]) => Reaction): Tested['owners'] => {
    const by = (owner: Followed['owner']): Reaction =>
      test(hospitals.filter((h) => h.owner === owner));
    return { all: test(hospitals), n: by('n'), f: by('f'), g: by('g') };
  };

  // The first file starts in the middle of 2015 for many hospitals, so totals begin a year later.
  const years = [2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024].map((year) => {
    const rows = everyone.map((h) => inYear(h, year));
    const all = (f: (x: Flows) => number): number =>
      sum(rows, (x) => f(x) * Math.min(1, x.covered)) / 1e9;
    return { year, spending: all((x) => x.spending), temporary: all((x) => x.temporary) };
  });
  const without = [...new Set(hospitals.map((h) => h.state))].map(
    (state) => afterMoney(hospitals.filter((h) => h.state !== state)).passed.change,
  );
  const pushed =
    (push: Push) =>
    (h: Followed): number => {
      const span = pair(h, BASE, SCARCE);
      return span ? push(...span) : NaN;
    };
  return {
    years,
    prices: {
      places: places(hospitals, 3, 5),
      books: inBooks(hospitals),
      afterCosts: pricesAfterCosts(hospitals),
      ifExpensive: pricesAfter(hospitals, (h) => perCare(h, 'spending', EARLY) / 10),
      afterStaff: pricesAfter(hospitals, pushed(extraCosts)),
      afterMoney: pricesAfter(hospitals, pushed(extraMoney), (h) => [
        medicaidPart(yearly(h, BASE)),
      ]),
    },
    money: {
      owners: owned((list) => afterMoney(list)),
      path: aroundJumps(hospitals),
      otherwise: [
        {
          label: 'Smaller jumps as well, from a fifth up',
          ...afterMoney(hospitals, { least: 0.2 }).passed,
        },
        {
          label: 'Only where other payers paid as usual',
          ...afterMoney(hospitals, { steady: true }).passed,
        },
        {
          label: 'Jumps compared with the other payers',
          ...afterMoney(hospitals, { compared: true }).passed,
        },
        { label: 'Larger hospitals count more', ...afterMoney(hospitals, {}, 1).passed },
        {
          // Less reliable: harder cases can pass for extra money when changes are small or slow.
          label: 'All changes to 2023 and 2024, small ones too (less reliable)',
          ...react(between(hospitals, extraMoney, [BASE, LATE]), MONEY).passed,
        },
      ],
      withoutOneState: [Math.min(...without), Math.max(...without)],
    },
    costs: {
      owners: owned((list) => afterCosts(list)),
      path: aroundScarcity(hospitals),
      otherwise: [
        { label: 'Two years later', ...afterCosts(hospitals, { seen: LATE }).passed },
        {
          label: 'Only as a larger part of all pay for staff',
          ...afterCosts(hospitals, { push: largerPart }).passed,
        },
        { label: 'Larger hospitals count more', ...afterCosts(hospitals, { size: 1 }).passed },
        { label: 'Whole areas instead of single hospitals', ...wholeAreas(hospitals) },
      ],
    },
    timing: [timing(hospitals, 2), timing(hospitals, 4)],
    fuller: [
      whenFuller(hospitals, EARLY, BASE),
      whenFuller(hospitals, BASE, LATE),
      whenFuller(hospitals, EARLY, LATE),
    ],
  };
}
