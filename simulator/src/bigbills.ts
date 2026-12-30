// What if insurance paid only for big bills? Today it pays most of every bill, down to a sore throat.
// Patients have little reason to ask for the price, and every small bill needs a claim. Here a family
// pays its own bills until they reach a line that follows its income. One standard plan, paid for by
// taxes, pays almost everything beyond. This asks four things:
//
//   outside    how much care leaves insurance that way, and how much money
//   steps      what the plan saves, and what repairs to the market would add
//   families   who pays more and who pays less, by income
//   prices     what the same plan would cost for everybody, Medicare and Medicaid included. That
//              depends on what it has to pay for the big bills
import { overheadFrom } from './accounts.ts';
import { careWeight, inHealthPlans } from './care.ts';
import type { Flow } from './flows.ts';
import { BIG_BILLS, BIG_MARKET, leversOf, runLever, type Study } from './levers.ts';
import { bigBillTerms } from './plans.ts';
import { combine, type Policy, TODAY } from './policy.ts';
import { refusals } from './refuse.ts';
import { INCOME_BANDS, type Outcome, simulate, spendAt } from './simulate.ts';
import { bandOf, bit, type Condition, COV, PAY, PAYERS } from './types.ts';
import { inBigBills, type World } from './world.ts';
import { owedOn, YearSimulator } from './year.ts';

/** What families pay directly, for everybody in the plan. */
export interface Outside {
  people: number;
  families: number;
  /** The line: what a family pays in full before the plan starts, $ a year on average. */
  line: number;
  /** Share of families whose bills go past the line, and of those who end up paying the most. */
  past: number;
  most: number;
  /** Share of their visits, of their billing work and of their bills that is below the line. */
  visits: number;
  billing: number;
  money: number;
  /** Share of all their bills that they pay in the end. */
  paid: number;
  /** The same visits and billing work as a share of everybody's. */
  ofAllVisits: number;
  ofAllBilling: number;
}

/** What the plan does, and what repairs to the market add, in this order. */
export const STEPS = {
  use: 'Families use less care',
  compare: 'Prices fall a little, because patients compare',
  overhead: 'Insurers need half the overhead',
  claims: 'Small bills need no claim',
  planned: 'A set sum for care that can be planned',
  usual: 'The usual price if a hospital and an insurer cannot agree',
  systems: 'No dominant systems, open contracts, public prices, people who pick their insurer',
  sellers: 'More doctors, quick clinics and every other repair',
} as const;
export type StepId = keyof typeof STEPS;
/** The last thing that belongs to the plan itself. */
export const LAST_OF_PLAN: StepId = 'claims';

export interface Step {
  id: StepId;
  label: string;
  /** Change in national health spending up to here, $ a year. */
  change: number;
}

/** What one family pays in a year, $: at the counter, in premiums and lost pay, and in taxes. */
export interface Paid {
  counter: number;
  premiums: number;
  taxes: number;
}
export interface IncomeGroup {
  /** Families with somebody in the plan. */
  families: number;
  now: Paid;
  then: Paid;
  /** Change in the amount of care they get, share. */
  care: number;
}

/** What families owe at the counter in a year, $, and how many of them go past the line. */
export interface Ill {
  families: number;
  now: number;
  then: number;
  past: number;
}

/** The same plan for everybody, at one level of prices. */
export interface AtPrice {
  id: string;
  label: string;
  /** What it pays hospitals and doctors, as multiples of Medicare's price. */
  hospital: number;
  physician: number;
  change: number;
  /** Change in the number of hospitals that lose more than 5% a year. */
  atRisk: number;
}

/** One family that is easy to picture: its line, and the most it pays in a year, $. */
export interface Example {
  people: number;
  income: number;
  line: number;
  most: number;
  /** If this were its only bill: a doctor's visit, a hospital stay, a very bad year. */
  bills: { id: 'visit' | 'stay' | 'year'; bill: number; pays: number }[];
}

export interface BigBills {
  /** What families pay: all of it up to a share of their income, a part beyond, and the most. */
  rule: { deductible: number; part: number; most: number };
  example: Example;
  outside: { plan: Outside; everybody: Outside };
  steps: Step[];
  /** By income, as in INCOME_BANDS. */
  families: IncomeGroup[];
  /** Change in the amount of care for people who have private insurance today, and for the rest. */
  care: { insured: number; uninsured: number };
  /** Families in the plan with and without somebody who has a lasting illness. */
  illness: { ill: Ill; others: Ill };
  /** Everybody outside the plan, and how much more tax each of them pays, $ a year. */
  others: { people: number; taxes: number };
  /** What patients keep of a dollar saved at a cheaper place, and the money spent past any limit. */
  keeps: Record<'now' | 'then', { planned: number; stays: number; pastLimit: number }>;
  prices: AtPrice[];
  /** Where the plan for everybody costs as much as today. */
  even: { hospital: number; physician: number };
  /** Change in spending as RAND counts it: less use, and overhead in step with the claims, $. */
  asRandCounts: number;
}

const VISITS: ReadonlySet<string> = new Set([
  'primaryVisit',
  'specialistVisit',
  'mentalVisit',
  'emergency',
]);
/** Illnesses that need care year after year. */
const LASTING: Condition[] = ['diabetes', 'heartDisease', 'copd', 'stroke', 'kidneyDisease'];
export const LASTING_BITS = [...LASTING, 'activeCancer' as const].reduce(
  (all, c) => all | bit(c),
  0,
);

const sum = (list: ArrayLike<number>): number => {
  let all = 0;
  for (let k = 0; k < list.length; k++) all += list[k]!;
  return all;
};

/** A year under the plan, family by family. */
function liveUnder(study: Study, policy: Policy) {
  const { world, calibration, outcome: today } = study.base;
  const { cov, items, params, pop } = world;
  const { household, households, weight } = pop;
  const minutes = params.finance.billing.minutes as Record<string, number>;
  const K = items.length;
  const H = households.n;
  const year = new YearSimulator(world, policy, calibration);
  const members = new Uint8Array(H);
  const [bills, visits, billing] = [0, 1, 2].map(() => new Float64Array(H)) as [
    Float64Array,
    Float64Array,
    Float64Array,
  ];
  /** Care of people in the plan at Medicare's prices, by income, and by whether they are insured now. */
  const care = new Float64Array(INCOME_BANDS.length);
  const cared = { insured: 0, uninsured: 0 };
  for (let i = 0; i < pop.n; i++) {
    if (!inBigBills(cov, policy, i)) continue;
    const h = household[i]!;
    members[h]!++;
    year.run(i);
    bills[h]! += year.bill.pool;
    for (const k of year.touched) {
      const item = items[k]!;
      if (!inHealthPlans(item)) continue;
      const { id } = item;
      const amount = weight * year.value[k]! * careWeight(item);
      care[bandOf(INCOME_BANDS, households.fpl[h]!)]! += amount;
      cared[cov.main[i] === COV.uninsured ? 'uninsured' : 'insured'] += amount;
      // Check-ups are free, so the plan pays for them however small the bill.
      const paid = id === 'primaryVisit' ? params.coverage.preventiveShare : 0;
      const times = year.events[k]! * (1 - paid);
      if (VISITS.has(id)) visits[h]! += times;
      billing[h]! += times * (minutes[id] ?? 0);
    }
  }
  const terms = Array.from({ length: H }, (_, h) =>
    bigBillTerms(policy.bigBills!, { income: households.income[h]!, fpl: households.fpl[h]! }),
  );
  /** What each family owes for the year. */
  const owed = bills.map((pool, h) => {
    const { coinsurance, deductible, max } = terms[h]!;
    return Math.min(max, owedOn({ copays: 0, pool, deductible, limit: max, coinsurance }));
  });
  const below = bills.map((x, h) => Math.min(x, terms[h]!.deductible));
  const direct = (list: Float64Array): number =>
    sum(list.map((x, h) => (bills[h]! > 0 ? (x * below[h]!) / bills[h]! : 0)));
  const inPlan = [...members.keys()].filter((h) => members[h]! > 0);
  const share = (test: (h: number) => boolean): number =>
    inPlan.filter(test).length / inPlan.length;
  const everybodys = (each: (id: string) => number): number => {
    let all = 0;
    today.events.forEach((n, at) => (all += n * each(items[at % K]!.id)));
    return all / weight;
  };
  const outside: Outside = {
    people: weight * sum(members),
    families: weight * inPlan.length,
    line: inPlan.reduce((s, h) => s + terms[h]!.deductible, 0) / inPlan.length,
    past: share((h) => bills[h]! > terms[h]!.deductible),
    most: share((h) => terms[h]!.max > 0 && owed[h]! > 0.999 * terms[h]!.max),
    visits: direct(visits) / sum(visits),
    billing: direct(billing) / sum(billing),
    money: sum(below) / sum(bills),
    paid: sum(owed) / sum(bills),
    ofAllVisits: direct(visits) / everybodys((id) => (VISITS.has(id) ? 1 : 0)),
    ofAllBilling: direct(billing) / everybodys((id) => minutes[id] ?? 0),
  };
  return { outside, bills, terms, owed, care, cared, inPlan };
}

/** The same people today: what families owe at the counter, and how much care they get. */
function liveToday(study: Study, plan: Policy) {
  const { world, calibration } = study.base;
  const { cov, items, pop } = world;
  const { household, households, weight } = pop;
  const year = new YearSimulator(world, TODAY, calibration);
  const owed = new Float64Array(households.n);
  const care = new Float64Array(INCOME_BANDS.length);
  const cared = { insured: 0, uninsured: 0 };
  for (let i = 0; i < pop.n; i++) {
    if (!inBigBills(cov, plan, i)) continue;
    const h = household[i]!;
    year.run(i);
    for (const k of year.touched) {
      const item = items[k]!;
      if (!inHealthPlans(item)) continue;
      const amount = weight * year.value[k]! * careWeight(item);
      owed[h]! += year.pay[k * PAYERS.length + PAY.oop]!;
      care[bandOf(INCOME_BANDS, households.fpl[h]!)]! += amount;
      cared[cov.main[i] === COV.uninsured ? 'uninsured' : 'insured'] += amount;
    }
  }
  return { owed, care, cared };
}

const CHANNEL: Readonly<Record<string, keyof Paid>> = {
  'out of pocket': 'counter',
  premium: 'premiums',
  'premium taken from pay': 'premiums',
  'pay replaced by premiums': 'premiums',
  taxes: 'taxes',
};
/** What people with certain coverage pay in a year, by income, $. */
function paidBy(flows: Flow[], coverages: readonly number[]): Paid[] {
  const rows = INCOME_BANDS.map((): Paid => ({ counter: 0, premiums: 0, taxes: 0 }));
  for (const { from, what, amount } of flows) {
    const [people, coverage, band] = from.split('/');
    if (people !== 'people') continue;
    if (coverages.includes(COV[coverage as keyof typeof COV]))
      rows[Number(band)]![CHANNEL[what]!] += amount;
  }
  return rows;
}
const each = (paid: Paid, count: number): Paid => ({
  counter: paid.counter / count,
  premiums: paid.premiums / count,
  taxes: paid.taxes / count,
});

/** What some payers' patients cost today, per unit of care: hospitals, doctors and brand drugs. */
export function pricesPaid(
  study: Study,
  coverages: readonly number[],
): { hospital: number; physician: number; brand: number } {
  const { world, outcome } = study.base;
  const K = world.items.length;
  const average = (test: (item: (typeof world.items)[number]) => boolean): number => {
    let [paid, value] = [0, 0];
    for (const item of world.items.filter(test))
      for (const c of coverages) {
        value += outcome.value[c * K + item.index]!;
        for (let b = 0; b < INCOME_BANDS.length; b++)
          for (let q = 0; q < PAYERS.length; q++)
            paid += outcome.spend[spendAt(world, c, b, item.index, q)]!;
      }
    return paid / value;
  };
  return {
    hospital: average((x) => x.side === 'hospital'),
    physician: average((x) => x.side === 'physician'),
    brand: average((x) => x.kind === 'brand'),
  };
}

/** What employers' plans pay for one use of a service, as in published claims, $. */
export function priceOfOne(world: World): (id: string) => number {
  const claims = simulate(world, TODAY, {});
  return (id) => {
    const { index } = world.items.find((x) => x.id === id)!;
    let paid = 0;
    for (let b = 0; b < INCOME_BANDS.length; b++)
      for (let q = 0; q < PAYERS.length; q++)
        paid += claims.spend[spendAt(world, COV.employer, b, index, q)]!;
    return paid / claims.events[COV.employer * world.items.length + index]!;
  };
}

function exampleOf({ base }: Study, rule: NonNullable<Policy['bigBills']>): Example {
  const { world } = base;
  const { povertyLineEach, povertyLineOne } = world.params.people;
  const [people, income] = [4, 100_000];
  const fpl = income / (povertyLineOne + (people - 1) * povertyLineEach);
  const { coinsurance, deductible, max } = bigBillTerms(rule, { income, fpl });
  const price = priceOfOne(world);
  const bills = [
    { id: 'visit', bill: price('primaryVisit') },
    { id: 'stay', bill: price('inpatient') },
    { id: 'year', bill: 200_000 },
  ] as const;
  return {
    people,
    income,
    line: deductible,
    most: max,
    bills: bills.map(({ id, bill }) => {
      const owed = owedOn({ copays: 0, pool: bill, deductible, limit: max, coinsurance });
      return { id, bill, pays: Math.min(max, owed) };
    }),
  };
}

/** Overhead of private plans if it moved in step with the claims, less what it is today, $. */
function overheadInStep({ base }: Study, outcome: Outcome): number {
  const { accounts, overheadFactor, world } = base;
  return overheadFrom(world, outcome).private * overheadFactor.private - accounts.overhead.private;
}

/**
 * The price at which a plan costs as much as today. Between two of the prices the change is close to
 * a straight line. If all of them save money, or none does, the line through the nearest two goes on.
 */
export function breakEven(
  prices: readonly Pick<AtPrice, 'hospital' | 'physician' | 'change'>[],
): Pick<AtPrice, 'hospital' | 'physician'> {
  const over = prices.findIndex((p) => p.change > 0);
  const at = over < 0 ? prices.length - 1 : Math.max(1, over);
  const [low, high] = [prices[at - 1]!, prices[at]!];
  const part = low.change / (low.change - high.change);
  return {
    hospital: low.hospital + part * (high.hospital - low.hospital),
    physician: low.physician + part * (high.physician - low.physician),
  };
}

export function compareBigBills(study: Study): BigBills {
  const { base } = study;
  const { world } = base;
  const { params, pop } = world;
  const levers = leversOf(study);
  const lever = (id: string): Policy => levers.find((l) => l.policy.id === id)!.policy;
  const run = (policy: Policy): ReturnType<typeof runLever> =>
    runLever(study, { policy, group: 'coverage', basis: 'model', plain: '' });
  const plan = lever(BIG_BILLS);

  // What the plan saves, one effect after another, and what the repairs add. Two of the runs are the
  // levers themselves.
  const { priceResponse } = params.levers;
  const { perPoint } = priceResponse;
  const rule = plan.bigBills!;
  const only: Policy = { id: 'only', label: 'Big bills only', bigBills: rule };
  const sameOverhead: Policy = { ...only, bigBills: { ...rule, overhead: 1 } };
  priceResponse.perPoint = 0;
  let use: ReturnType<typeof run>;
  try {
    use = run(sameOverhead);
  } finally {
    priceResponse.perPoint = perPoint;
  }
  const own = run(plan);
  const full = run(lever(BIG_MARKET));
  /** The plan together with some of the repairs. */
  const withRepairs = (...ids: string[]): Policy =>
    combine('step', 'Step', ...ids.map(lever), plan);
  const buyers = [
    ...['antitrust', 'open-contracts', 'transparency'],
    ...['careful-insurers', 'workers-choose'],
  ];
  const saved = (policy: Policy): number => run(policy).result.change;
  const steps: Step[] = [
    { id: 'use', change: use.result.change },
    { id: 'compare', change: saved(sameOverhead) },
    { id: 'overhead', change: saved(only) },
    { id: 'claims', change: own.result.change },
    { id: 'planned', change: saved(withRepairs('shop-around')) },
    { id: 'usual', change: saved(withRepairs('shop-around', 'oon-usual')) },
    { id: 'systems', change: saved(withRepairs('shop-around', 'oon-usual', ...buyers)) },
    { id: 'sellers', change: full.result.change },
  ].map(({ id, change }) => ({ id: id as StepId, label: STEPS[id as StepId], change }));

  // Who pays.
  const MEMBERS = [COV.employer, COV.nongroup, COV.uninsured];
  const rest = Object.values(COV).filter((c) => !MEMBERS.includes(c as (typeof MEMBERS)[number]));
  const now = liveToday(study, plan);
  const then = liveUnder(study, plan);
  const count = INCOME_BANDS.map(() => 0);
  for (const h of then.inPlan) count[bandOf(INCOME_BANDS, pop.households.fpl[h]!)]! += pop.weight;
  const [paidNow, paidThen] = [study.flows, own.flows].map((f) => paidBy(f, MEMBERS)) as [
    Paid[],
    Paid[],
  ];
  const families = count.map(
    (n, b): IncomeGroup => ({
      families: n,
      now: each(paidNow[b]!, n),
      then: each(paidThen[b]!, n),
      care: then.care[b]! / now.care[b]! - 1,
    }),
  );
  const taxes = (flows: Flow[]): number => sum(paidBy(flows, rest).map((x) => x.taxes));
  let outsiders = 0;
  for (let i = 0; i < pop.n; i++) if (!inBigBills(world.cov, plan, i)) outsiders += pop.weight;

  const ill = new Uint8Array(pop.households.n);
  for (let i = 0; i < pop.n; i++)
    if (inBigBills(world.cov, plan, i) && pop.conditions[i]! & LASTING_BITS)
      ill[pop.household[i]!] = 1;
  const illness = (yes: 0 | 1): Ill => {
    const list = then.inPlan.filter((h) => ill[h] === yes);
    const mean = (f: (h: number) => number): number =>
      list.reduce((s, h) => s + f(h), 0) / list.length;
    return {
      families: list.length * pop.weight,
      now: mean((h) => now.owed[h]!),
      then: mean((h) => then.owed[h]!),
      past: mean((h) => (then.bills[h]! > then.terms[h]!.deductible ? 1 : 0)),
    };
  };
  const keeps = (r: ReturnType<typeof refusals>): BigBills['keeps']['now'] => ({
    planned: r.keeps.planned.part,
    stays: r.keeps.stays.part,
    pastLimit: r.reasons.limit.part,
  });

  // The same plan for everybody, at the prices that different payers pay today.
  const insured = Object.values(COV).filter((c) => c !== COV.uninsured);
  const average = pricesPaid(study, insured);
  const privately = pricesPaid(study, [COV.employer, COV.nongroup]);
  const everybody = (hospital: number, physician: number): Policy => ({
    id: 'everybody',
    label: 'Big bills only, for everybody',
    bigBills: rule,
    singlePayer: {
      ...params.levers.singlePayer,
      hospitalPrice: hospital,
      physicianPrice: physician,
      // Drug prices stay what all payers together pay today.
      brandPrice: average.brand / privately.brand,
    },
    billingCost: params.finance.billing.singleRuleShare,
  });
  const at = (id: string, label: string, hospital: number, physician: number): AtPrice => {
    const { result } = run(everybody(hospital, physician));
    const { change, hospitals } = result;
    return { id, label, hospital, physician, change, atRisk: hospitals.atRisk };
  };
  const { privatePrices } = full.result;
  const prices = [
    at('medicare', 'What Medicare pays', 1, 1),
    at('average', 'What all payers pay today, on average', average.hospital, average.physician),
    at(
      'market',
      'What private plans would pay after every repair',
      privately.hospital * (1 + privatePrices.hospital),
      privately.physician * (1 + privatePrices.physician),
    ),
    at('private', 'What private plans pay today', privately.hospital, privately.physician),
  ];
  const even = breakEven(prices);

  const { deductible, most, part: beyond } = rule;
  return {
    rule: { deductible, part: beyond, most },
    example: exampleOf(study, rule),
    outside: {
      plan: then.outside,
      everybody: liveUnder(study, everybody(average.hospital, average.physician)).outside,
    },
    steps,
    families,
    care: {
      insured: then.cared.insured / now.cared.insured - 1,
      uninsured: then.cared.uninsured / now.cared.uninsured - 1,
    },
    illness: { ill: illness(1), others: illness(0) },
    others: { people: outsiders, taxes: (taxes(own.flows) - taxes(study.flows)) / outsiders },
    keeps: { now: keeps(refusals(base)), then: keeps(refusals(base, plan, own.outcome)) },
    prices,
    even,
    asRandCounts: use.result.change + overheadInStep(study, use.outcome),
  };
}
