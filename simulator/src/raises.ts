// What was behind the years in which Medicaid suddenly paid a hospital far more? src/follow.ts uses
// them to see whether spending follows money. This looks at the raises themselves: how common they
// are beside Medicare's, whether money went up or patients went away, where and when they came, and
// whether the hospitals of a state ended up with more money in all.
//
// The hospitals' reports give no reasons. What can be done is to see whether a raise falls into a
// state and a year in which a new program of extra pay is on record, see params/states.json. That
// makes the program the likely reason, but it proves nothing about a single hospital.
import {
  allCare,
  APART,
  type Case,
  type Flows,
  type Followed,
  inYear,
  JUMPS,
  medicaidPart,
  medicaidPays,
  middle,
  othersPay,
  sudden,
} from './follow.ts';

/** Hospitals in a year that could be judged, and how many of them were suddenly paid more or less. */
export interface Judged {
  judged: number;
  raises: number;
  cuts: number;
}

export interface Raises {
  medicaid: Judged;
  /** The same rule for Medicare's basic price of a stay. */
  medicare: Judged;
  /** What the middle raise did to Medicaid's pay for the same care: 1.5 is half as much again. */
  times: number;
  /**
   * Medicaid's pay as a part of what everyone else pays for the same care, before and after: where
   * it was raised, and where it hardly moved.
   */
  beside: Record<'raised' | 'same', [before: number, after: number]>;
  /** Raises by what moved: only Medicaid's money, money and patients, or hardly any money. */
  kinds: { money: number; both: number; patients: number };
  /** Raises that came to two or more hospitals of one company in the same state and year. */
  together: number;
  /** Extra money from all raises, $ a year, and the part of it in the thirty largest. */
  money: number;
  largest: number;
  /** Where and when they came, by money. */
  places: (Judged & { state: string; year: number; money: number })[];
  /** Hospitals of some states taken together, by year, and those of all others. */
  states: Record<string, StateIncome>;
}
export interface StateIncome {
  /** Medicaid's part of all income from patients, by year. */
  medicaid: number[];
  /** All income relative to 2020, beside that of the other states: 1.05 is 5% more. */
  income: number[];
}

/** States with a program on record, which are followed one by one. */
const FOLLOWED = ['NC', 'KY', 'TX', 'IL', 'FL', 'LA'];
const BASE = JUMPS.indexOf(2020);

const sum = <T>(list: readonly T[], f: (x: T) => number): number =>
  list.reduce((s, x) => s + f(x), 0);

const count = (cases: readonly Case[]): Judged => ({
  judged: cases.length,
  raises: cases.filter((c) => c.push > 0).length,
  cuts: cases.filter((c) => c.push < 0).length,
});
const moneyOf = (c: Case): number => c.push * c.a.spending;
/** All of Medicaid's patients of a hospital, counted in stays. */
const patients = (x: Flows): number => allCare(x) * medicaidPart(x);

/** What of a raise was money and what was a loss of patients, whose fewer stays then "pay more". */
function kindOf({ a, b }: Case): keyof Raises['kinds'] {
  const money = Math.log(b.medicaidIncome / a.medicaidIncome);
  const fewer = Math.log(patients(b) / patients(a)) <= -0.1;
  if (!fewer) return 'money';
  return money > 0.1 ? 'both' : 'patients';
}

/** Hospitals with reports in every year, so that openings and closings change nothing. */
function incomes(hospitals: readonly Followed[]): Raises['states'] {
  const steady = hospitals.filter((h) =>
    JUMPS.every((year) => {
      const x = inYear(h, year);
      return x.covered > 0.6 && x.stays > 200 && x.income > 0 && x.medicaidIncome > 0;
    }),
  );
  const totals = (list: readonly Followed[]): { income: number; medicaid: number }[] =>
    JUMPS.map((year) => {
      const rows = list.map((h) => inYear(h, year));
      return { income: sum(rows, (x) => x.income), medicaid: sum(rows, (x) => x.medicaidIncome) };
    });
  const others = totals(steady.filter((h) => !FOLLOWED.includes(h.state)));
  const usual = others.map((x) => x.income / others[BASE]!.income);
  const row = (list: { income: number; medicaid: number }[]): StateIncome => ({
    medicaid: list.map((x) => x.medicaid / x.income),
    income: list.map((x, k) => x.income / list[BASE]!.income / usual[k]!),
  });
  return Object.fromEntries([
    ...FOLLOWED.map((s) => [s, row(totals(steady.filter((h) => h.state === s)))] as const),
    ['others', row(others)],
  ]);
}

export function behindRaises(everyone: readonly Followed[]): Raises {
  const hospitals = everyone.filter((h) => !APART.has(h.state));
  const cases = sudden(hospitals);
  const raises = cases.filter((c) => c.push > 0);
  const same = cases.filter((c) => c.push === 0);
  const relative = (x: Flows): number => medicaidPays(x) / othersPay(x);
  const levels = (list: readonly Case[]): [number, number] => [
    middle(list.map((c) => relative(c.a))),
    middle(list.map((c) => relative(c.b))),
  ];
  const kinds = { money: 0, both: 0, patients: 0 };
  for (const c of raises) kinds[kindOf(c)]++;
  const companies = Map.groupBy(
    raises.filter((c) => c.h.company !== c.h.id),
    (c) => `${c.h.company}|${c.h.state}|${c.year}`,
  );
  const money = sum(raises, moneyOf);
  const places = [...Map.groupBy(cases, (c) => `${c.h.state} ${c.year}`).values()]
    .map((list) => ({
      state: list[0]!.h.state,
      year: list[0]!.year!,
      ...count(list),
      money: sum(
        list.filter((c) => c.push > 0),
        moneyOf,
      ),
    }))
    .filter((p) => p.raises > 0)
    .sort((a, b) => b.money - a.money);
  return {
    medicaid: count(cases),
    medicare: count(sudden(hospitals, { payer: 'medicare' })),
    times: middle(raises.map((c) => medicaidPays(c.b) / medicaidPays(c.a))),
    beside: { raised: levels(raises), same: levels(same) },
    kinds,
    together: sum(
      [...companies.values()].filter((list) => list.length > 1),
      (list) => list.length,
    ),
    money,
    largest:
      sum(
        raises
          .map(moneyOf)
          .sort((a, b) => b - a)
          .slice(0, 30),
        Number,
      ) / money,
    places,
    states: incomes(hospitals),
  };
}

/** Raises in states and years in which a new or larger program of extra pay is on record. */
export function onRecord(
  raises: Raises,
  programs: Readonly<Record<string, readonly number[]>>,
): { raises: number; money: number; byState: Record<string, Judged & { money: number }> } {
  const byState = Object.fromEntries(
    Object.entries(programs).map(([state, years]) => {
      const mine = raises.places.filter((p) => p.state === state && years.includes(p.year));
      const all = (f: (p: Raises['places'][number]) => number): number => sum(mine, f);
      return [
        state,
        {
          judged: all((p) => p.judged),
          raises: all((p) => p.raises),
          cuts: all((p) => p.cuts),
          money: all((p) => p.money),
        },
      ];
    }),
  );
  const list = Object.values(byState);
  return { raises: sum(list, (x) => x.raises), money: sum(list, (x) => x.money), byState };
}
