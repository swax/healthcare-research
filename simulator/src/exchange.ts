// What if nobody got insurance through a job? Everybody who is not in a public program buys a plan
// on an exchange, as people without insurance from work can today, and as everybody does in
// Switzerland and the Netherlands. This asks six things:
//
//   steps     what the country would spend, and how much more could be saved on top
//   families  who pays more and who pays less, by income, if employers pay out what they pay now
//   kinds     the same by age, for two rules about prices
//   kept      why such plans cost more to run than those of employers, or than in Switzerland
//   why       what such a market needs so that the sick can buy a plan too
//   programs  what happens if the members of Medicare and Medicaid join as well
import { LASTING_BITS, pricesPaid } from './bigbills.ts';
import { inHealthPlans } from './care.ts';
import type { Flow } from './flows.ts';
import { EXCHANGE, leversOf, REPAIRED, runLever, type Study } from './levers.ts';
import { raw } from './load.ts';
import type { Params } from './params.ts';
import { ownPlans } from './plans.ts';
import { combine, type Policy } from './policy.ts';
import {
  type Before,
  type Bought,
  buyOnExchange,
  helpMoney,
  premiumsIn,
  premiumsToday,
  type PriceRule,
  pricesByAge,
} from './premiums.ts';
import { INCOME_BANDS, type Outcome } from './simulate.ts';
import { bandOf, COV } from './types.ts';

/** What changes, and what could be added on top of the exchange, each by itself. */
export const STEPS = {
  insured: 'Everybody who has private insurance buys it on the exchange',
  everybody: 'Everybody without insurance buys a plan there too',
} as const;
export const MORE = {
  lean: 'People pick plans as lean as those they buy for themselves today',
  federal: 'Running the plans costs what it does in those that federal workers choose from',
  running: 'Running the plans costs as little as in Switzerland',
  repairs: 'Every other repair to the market, and the usual price in the state if talks fail',
  all: 'Lean plans, run as for federal workers, and every other repair',
} as const;
/** What insurers keep of a premium, by what it is for. */
export const KEPT = {
  run: 'Running the plan: claims, computers, offices',
  sell: 'Selling it: brokers and sales staff',
  fee: 'The fee for running the exchange',
  profit: 'Profit, and refunds that the law orders',
  tax: 'Taxes',
} as const;
/** What plans pay if the members of the public programs join. */
export const PROGRAMS = {
  bargain: 'What exchange plans pay everywhere',
  usual: 'No more than the usual price in the state if there is no contract',
  medicare: 'No more than Medicare’s price if there is no contract',
} as const;

export interface Effect<Id extends string> {
  id: Id;
  label: string;
  /** Change in national health spending against today, $ a year. */
  change: number;
  /** Change in the amount of care, and the same if hospitals and doctors do less for less pay. */
  care: number;
  careOffered: number;
  /** Change in the number of hospitals that lose more than 5% a year. */
  atRisk: number;
}

/** One part of what insurers keep. */
export interface KeptPart {
  id: keyof typeof KEPT;
  label: string;
  /** Part of the premium: in plans that people here buy for themselves, and in Switzerland. */
  here: number;
  abroad: number;
  /** $ a year if everybody bought on the exchange, and how much less it would be in Switzerland. */
  cost: number;
  gap: number;
}

/** Ways to pay for help with premiums. */
export const WAYS = {
  need: 'Help goes to those whose premium is high for their income',
  equal: 'Everybody gets the same amount',
  keep: 'The tax break stays, and new taxes pay for help to those without insurance from work',
} as const;
export type Way = keyof typeof WAYS;

/** What a run says about one change. */
export const effectOf = <Id extends string>(
  id: Id,
  label: string,
  { result }: ReturnType<typeof runLever>,
): Effect<Id> => ({
  id,
  label,
  change: result.change,
  care: result.care,
  careOffered: result.careOffered,
  atRisk: result.hospitals.atRisk,
});

/** Families that are insured the same way today, $ a year for each, on average. */
export interface Group {
  families: number;
  /** What employers pay for them, tax that nobody pays on it, and their own plans after help. */
  byEmployer: number;
  taxBreak: number;
  own: number;
  /** On the exchange: the premium, and help with it by need. */
  price: number;
  help: number;
  /** At the counter, now and then. */
  counter: [now: number, then: number];
  /** Change in all they pay, tax on their raise included, and how many of them pay more. */
  change: Record<Way, number>;
  more: number;
}

/** Kinds of families in which everybody who buys has a plan from work today. */
export const KINDS = {
  young: 'Single, 19 to 34',
  middle: 'Single, 35 to 54',
  older: 'Single, 55 to 64',
  couple: 'Two or more adults, the oldest 55 to 64',
  children: 'With children',
} as const;
export type Kind = keyof typeof KINDS;

export interface Exchange {
  steps: Effect<keyof typeof STEPS>[];
  more: Effect<keyof typeof MORE>[];
  programs: Effect<keyof typeof PROGRAMS>[];
  /** What insurers on the exchange would keep, by what it is for. */
  kept: KeptPart[];
  /** Taxes on private plans and the fee for the exchange, $ a year. */
  fees: [now: number, then: number];
  /**
   * What insurers keep of the premium in the plans that federal workers choose from, and the change in
   * spending if plans on the exchange kept the least or the most that this may be.
   */
  federal: {
    kept: Record<'usual' | 'least' | 'most', number>;
    change: Record<'least' | 'most', number>;
  };
  /** What private plans pay a hospital where Medicare pays 1, today and on the exchange. */
  hospitalPrice: [now: number, then: number];
  /** $ a year: what employers pay today, and what plans on the exchange have to take in. */
  premiums: { employers: number; own: number; exchange: number };
  /** $ a year for help with premiums: the tax break, and what helps people today. */
  money: { taxBreak: number; credits: number };
  /** The most a family pays with help by need, as a share of its income above the poverty line. */
  limit: number;
  /** $ a person if everybody gets the same, and the new taxes it takes to keep the tax break, $. */
  equal: number;
  newTaxes: number;
  /** Share of families that get help by need. */
  helped: number;
  /**
   * $ a month for a 40-year-old: in a plan like those of employers today, and in one that pays 70%
   * of the bills, like the plans that set the help on today's exchanges.
   */
  forty: { likeEmployers: number; silver: number };
  /** Families with a plan from work today, by income as in INCOME_BANDS. Then all of them. */
  workers: Group[];
  allWorkers: Group;
  /** Families that buy their own plan today, and those without any insurance: low incomes, others. */
  own: [low: Group, others: Group];
  none: [low: Group, others: Group];
  /** By kind of family, with a plan from work today: premium and change in all, for each rule. */
  kinds: {
    id: Kind;
    label: string;
    families: number;
    today: number;
    price: Record<PriceRule, number>;
    change: Record<PriceRule, number>;
  }[];
  examples: Example[];
  /** What the rules are for. */
  why: Why;
  /** What employers have to pay out to a family with a plan from work, on average, $ a year. */
  raise: number;
}

/** A family that is easy to picture, with a plan from work today, $ a year. */
export interface Example {
  ages: number[];
  income: number;
  byEmployer: number;
  price: number;
  help: number;
  tax: number;
  change: number;
}

export interface Why {
  /** If the tenth of buyers who need least care stayed out: their part of the cost, and the rise in
   * everybody else's premium. */
  healthiest: { part: number; rise: number };
  /** What a plan has to take in for an adult with a lasting illness, and for others, $ a year. */
  ill: { people: number; cost: number };
  others: { people: number; cost: number };
}

/** Below this multiple of the poverty line an income counts as low here. */
const LOW = 2;
/** Part of the bills that a silver plan pays, the kind that sets the help on today's exchanges. */
const SILVER = 0.7;

const sum = (list: ArrayLike<number>): number => {
  let all = 0;
  for (let k = 0; k < list.length; k++) all += list[k]!;
  return all;
};

/** Everybody without a public program, by household, with what the family pays under each way. */
export function whoPays(study: Study, policy: Policy, outcome: Outcome, needed: number) {
  const { world, outcome: today } = study.base;
  const { cov, pop } = world;
  const { households, weight } = pop;
  const H = households.n;
  const before = premiumsToday(world, premiumsIn(study.flows));
  const buy = (rule: PriceRule, help: 'need' | 'equal'): Bought =>
    buyOnExchange(world, policy, before, needed, { rule, help });
  const [byNeed, same, oneForAll] = [buy('age', 'need'), buy('same', 'need'), buy('age', 'equal')];
  const counter = [today, outcome].map((o) => {
    const paid = new Float64Array(H);
    before.buyers.forEach((list, h) => {
      for (const i of list) paid[h]! += o.personOop[i]!;
    });
    return paid;
  }) as [Float64Array, Float64Array];
  const { byEmployer, credits, own, taxBreak } = before;
  /** What changes for a family whatever it pays for insurance on the exchange. */
  const besides = (h: number): number =>
    counter[1][h]! - counter[0][h]! - byEmployer[h]! - (own[h]! - credits[h]!);
  const change = ({ helped, price }: Bought, h: number): number =>
    price[h]! - helped[h]! + taxBreak[h]! + besides(h);
  /** With the tax break kept, families with a plan from work are taxed on the difference only. */
  const kept = (h: number): number => {
    if (!(byEmployer[h]! > 0)) return change(byNeed, h);
    const taxed = taxBreak[h]! / byEmployer[h]!;
    return byNeed.price[h]! + taxed * (byEmployer[h]! - byNeed.price[h]!) + besides(h);
  };
  const buyers = [...before.buyers.keys()].filter((h) => before.buyers[h]!.length > 0);
  const groupOf = (list: number[]): Group => {
    const mean = (f: (h: number) => number): number =>
      list.reduce((s, h) => s + f(h), 0) / list.length;
    return {
      families: weight * list.length,
      byEmployer: mean((h) => byEmployer[h]!),
      taxBreak: mean((h) => taxBreak[h]!),
      own: mean((h) => own[h]! - credits[h]!),
      price: mean((h) => byNeed.price[h]!),
      help: mean((h) => byNeed.helped[h]!),
      counter: [mean((h) => counter[0][h]!), mean((h) => counter[1][h]!)],
      change: {
        need: mean((h) => change(byNeed, h)),
        equal: mean((h) => change(oneForAll, h)),
        keep: mean(kept),
      },
      more: mean((h) => (change(byNeed, h) > 0 ? 1 : 0)),
    };
  };
  const has = (h: number, coverage: number): boolean =>
    before.buyers[h]!.some((i) => cov.main[i] === coverage);
  const workers = buyers.filter((h) => byEmployer[h]! > 0);
  const others = buyers.filter((h) => !(byEmployer[h]! > 0));
  const owners = others.filter((h) => has(h, COV.nongroup));
  const none = others.filter((h) => !has(h, COV.nongroup));
  const low = (h: number): boolean => households.fpl[h]! < LOW;
  const split = (list: number[]): [Group, Group] => [
    groupOf(list.filter(low)),
    groupOf(list.filter((h) => !low(h))),
  ];
  // Keeping the tax break leaves today's credits for everybody else's help. New taxes pay the rest.
  const helpToOthers = others.reduce((s, h) => s + byNeed.helped[h]!, 0);
  const breakThen = workers.reduce(
    (s, h) => s + (taxBreak[h]! / byEmployer[h]!) * byNeed.price[h]!,
    0,
  );
  const newTaxes = weight * (helpToOthers + breakThen - sum(taxBreak)) - weight * sum(credits);

  const ageOf = (h: number): number[] => before.buyers[h]!.map((i) => pop.age[i]!);
  const kindOf = (h: number): Kind | undefined => {
    if (!before.buyers[h]!.every((i) => cov.main[i] === COV.employer)) return undefined;
    const ages = ageOf(h);
    if (ages.some((x) => x < 18)) return ages.some((x) => x >= 18) ? 'children' : undefined;
    const oldest = Math.max(...ages);
    if (oldest > 64) return undefined;
    if (ages.length > 1) return oldest >= 55 ? 'couple' : undefined;
    return oldest < 19 ? undefined : oldest < 35 ? 'young' : oldest < 55 ? 'middle' : 'older';
  };
  const byKind = new Map<Kind, number[]>();
  for (const h of workers) {
    const kind = kindOf(h);
    if (kind) byKind.set(kind, [...(byKind.get(kind) ?? []), h]);
  }
  const kinds = (Object.keys(KINDS) as Kind[]).map((id) => {
    const list = byKind.get(id)!;
    const mean = (f: (h: number) => number): number =>
      list.reduce((s, h) => s + f(h), 0) / list.length;
    return {
      id,
      label: KINDS[id],
      families: weight * list.length,
      today: mean((h) => byEmployer[h]!),
      price: { age: mean((h) => byNeed.price[h]!), same: mean((h) => same.price[h]!) },
      change: { age: mean((h) => change(byNeed, h)), same: mean((h) => change(same, h)) },
    };
  });
  return {
    before,
    byNeed,
    oneForAll,
    newTaxes,
    helped: buyers.filter((h) => byNeed.helped[h]! > 0).length / buyers.length,
    workers: INCOME_BANDS.map((_, b) =>
      groupOf(workers.filter((h) => bandOf(INCOME_BANDS, households.fpl[h]!) === b)),
    ),
    allWorkers: groupOf(workers),
    own: split(owners),
    none: split(none),
    kinds,
    raise: (sum(byEmployer) - sum(before.fromPay)) / workers.length,
  };
}

/** Three families that are easy to picture. Everybody in them has a plan from work today. */
export function examplesOf(
  { base }: Study,
  { single, taxedAt }: Before,
  { limit, unit }: Bought,
): Example[] {
  const { coverage, finance, people } = base.world.params;
  const { familyPlan, familyShare, singleShare } = finance.employer;
  return [
    { ages: [27], income: 45_000 },
    { ages: [62], income: 60_000 },
    { ages: [42, 40, 12, 9], income: 100_000 },
  ].map(({ ages, income }) => {
    const family = ages.length > 1;
    const byEmployer = single * (family ? familyPlan : 1);
    const poverty = people.povertyLineOne + (ages.length - 1) * people.povertyLineEach;
    const raise = byEmployer * (1 - (family ? familyShare : singleShare));
    const price = unit * sum(pricesByAge(coverage, 'age', ages));
    const help = Math.max(0, price - limit * Math.max(0, income + raise - poverty));
    const tax = byEmployer * taxedAt(income / poverty);
    return { ages, income, byEmployer, price, help, tax, change: price - help + tax - byEmployer };
  });
}

/** Why insurers may not ask who is ill, and why everybody has to buy a plan. */
export function whyRules(study: Study, policy: Policy, outcome: Outcome, before: Before): Why {
  const { world } = study.base;
  const { items, needs, params, pop } = world;
  const K = items.length;
  const load = policy.exchange!.load;
  const covered = items.filter(inHealthPlans);
  const buyers = before.buyers.flat();
  /** What the plan of person i has to take in, $ a year. */
  const cost = (i: number): number =>
    (outcome.personTotal[i]! - outcome.personOop[i]!) / (1 - load);
  /** What somebody of this health usually needs, for each dollar of the premium at that age. */
  const expected = (i: number): number => {
    let all = 0;
    for (const { drug, index, medicareRate } of covered)
      all += needs.rate[i * K + index]! * (drug ? drug.list * drug.net : medicareRate);
    return all / pricesByAge(params.coverage, 'age', [pop.age[i]!])[0]!;
  };
  const worth = new Map(buyers.map((i) => [i, expected(i)]));
  const sorted = [...buyers].sort((a, b) => worth.get(a)! - worth.get(b)!);
  const leave = sorted.slice(0, Math.round(buyers.length / 10));
  const counts = (list: number[]): number =>
    list.reduce((s, i) => s + pricesByAge(params.coverage, 'age', [pop.age[i]!])[0]!, 0);
  const costs = (list: number[]): number => list.reduce((s, i) => s + cost(i), 0);
  const [costGone, countGone] = [costs(leave) / costs(buyers), counts(leave) / counts(buyers)];
  const adults = buyers.filter((i) => pop.age[i]! >= 18 && pop.age[i]! < 65);
  const average = (ill: boolean): Why['ill'] => {
    const list = adults.filter((i) => ((pop.conditions[i]! & LASTING_BITS) !== 0) === ill);
    return { people: pop.weight * list.length, cost: costs(list) / list.length };
  };
  return {
    healthiest: { part: costGone, rise: (1 - costGone) / (1 - countGone) - 1 },
    ill: average(true),
    others: average(false),
  };
}

/**
 * What insurers on the exchange keep in these flows, divided as in plans that people buy for
 * themselves today. In Switzerland it would be `less` by so much, and divided as there.
 */
export function keptOf({ levers }: Params, flows: readonly Flow[], less: number): KeptPart[] {
  const { keptParts, keptPartsAbroad } = levers;
  let all = 0;
  for (const { amount, from, to } of flows)
    if (from.endsWith('/nongroup') && to.startsWith('end/insurers/')) all += amount;
  const [here, abroad] = [keptParts, keptPartsAbroad].map((x) => sum(Object.values(x)));
  return (Object.keys(KEPT) as KeptPart['id'][]).map((id) => {
    const cost = (all * keptParts[id]) / here!;
    return {
      id,
      label: KEPT[id],
      here: keptParts[id],
      abroad: keptPartsAbroad[id],
      cost,
      gap: cost - ((all - less) * keptPartsAbroad[id]) / abroad!,
    };
  });
}

/** Taxes and fees that private plans pay today, $ a year. */
function feesToday({ levers }: Params, flows: readonly Flow[]): number {
  const { employerPlanFees, keptParts } = levers;
  const rates = { insured: employerPlanFees, nongroup: keptParts.fee + keptParts.tax };
  let all = 0;
  for (const { to, amount } of flows) {
    const [payer, group, , kind] = to.split('/');
    if (payer === 'payer' && group === 'private') all += amount * (rates[kind as 'insured'] ?? 0);
  }
  return all;
}

export function compareExchange(study: Study): Exchange {
  const { world } = study.base;
  const { params } = world;
  const levers = leversOf(study);
  const lever = (id: string): Policy => levers.find((l) => l.policy.id === id)!.policy;
  /** Pass the `outcome` if people do and pay the same as under a policy that has been run. */
  const run = (policy: Policy, outcome?: Outcome): ReturnType<typeof runLever> =>
    runLever(
      study,
      { policy, group: 'coverage', basis: 'model', plain: '' },
      outcome && { ...outcome, policy },
    );
  const exchange = lever(EXCHANGE);
  const on = (id: string, more: Partial<Policy>): Policy =>
    combine(id, id, exchange, { id, label: id, ...more });
  const rule = exchange.exchange!;
  const full = run(exchange);
  const steps = [
    effectOf('insured', STEPS.insured, run({ ...exchange, coverUninsured: undefined })),
    effectOf('everybody', STEPS.everybody, full),
  ];
  // Everything else that repairs the market. There is no tax break left to limit, and people on the
  // exchange already pick their insurer.
  const repairs = { ...lever(REPAIRED), deductibleFactor: undefined };
  const usual = { usualPriceFallback: params.levers.outOfNetworkReach };
  const plans = ownPlans(params.coverage);
  const { runningAbroad, runningFederal: load } = params.levers;
  const abroad = { exchange: { ...rule, load: runningAbroad } };
  const added: [keyof typeof MORE, Policy, Outcome?][] = [
    ['lean', on('lean', { exchange: { ...rule, plans } })],
    ['federal', on('federal', { exchange: { ...rule, load } }), full.outcome],
    ['running', on('running', abroad), full.outcome],
    ['repairs', combine('repairs', 'Repairs', repairs, usual as Policy, exchange)],
    [
      'all',
      combine('all', 'All', repairs, usual as Policy, on('all', { exchange: { plans, load } })),
    ],
  ];
  const more = added.map(([id, policy, outcome]) => effectOf(id, MORE[id], run(policy, outcome)));
  const { hi: most, lo: least } = raw.levers.runningFederal;
  const ifKept = (part: number): number =>
    run(on('federal', { exchange: { ...rule, load: part } }), full.outcome).result.change;
  const everybody = { exchange: { ...rule, programs: true } };
  const programs = [
    effectOf('bargain', PROGRAMS.bargain, run(on('bargain', everybody))),
    effectOf('usual', PROGRAMS.usual, run(on('usual', { ...everybody, ...usual }))),
    // In private Medicare plans, hospitals and doctors without a contract get Medicare's price.
    effectOf(
      'medicare',
      PROGRAMS.medicare,
      run(on('medicare', { ...everybody, outOfNetworkCap: 1, physicianCap: 1 })),
    ),
  ];

  const now = premiumsIn(study.flows);
  const needed = premiumsIn(full.flows).own;
  const paid = whoPays(study, exchange, full.outcome, needed);
  const { before, byNeed } = paid;
  const credits = world.pop.weight * sum(before.credits);
  const [forty] = pricesByAge(params.coverage, 'age', [40]);
  const month = (byNeed.unit * forty!) / 12;

  const { hospital } = pricesPaid(study, [COV.employer, COV.nongroup]);
  const swiss = more.find((x) => x.id === 'running')!;
  const kept = keptOf(params, full.flows, full.result.change - swiss.change);
  const cost = (...ids: KeptPart['id'][]): number =>
    kept.reduce((s, part) => s + (ids.includes(part.id) ? part.cost : 0), 0);

  return {
    steps,
    more,
    programs,
    kept,
    fees: [feesToday(params, study.flows), cost('fee', 'tax')],
    federal: {
      kept: { usual: load, least, most },
      change: { least: ifKept(least), most: ifKept(most) },
    },
    hospitalPrice: [hospital, hospital * (1 + full.result.privatePrices.hospital)],
    premiums: { ...now, exchange: needed },
    money: { taxBreak: helpMoney(world, before) - credits, credits },
    limit: byNeed.limit,
    equal: paid.oneForAll.limit,
    newTaxes: paid.newTaxes,
    helped: paid.helped,
    forty: { likeEmployers: month, silver: (month * SILVER) / byNeed.usual },
    workers: paid.workers,
    allWorkers: paid.allWorkers,
    own: paid.own,
    none: paid.none,
    kinds: paid.kinds,
    examples: examplesOf(study, before, byNeed),
    why: whyRules(study, exchange, full.outcome, before),
    raise: paid.raise,
  };
}
