// What if insurers had no contracts with hospitals and doctors? Patients could go wherever they
// like, in any state. Without insurance through a job either, that is about as open as a market for
// health care can get. This asks:
//
//   steps      what the country would spend, one change after another
//   more       what one thing more or less would do to the whole
//   onePrice   what each hospital would ask if it had one price for all its patients
//   reach      how much of the money is for care that patients can choose a place for
//   stay       what an emergency could cost a patient if no rule limits the price
//   travel     the most that going to another state could save
//   families   who pays more and who pays less, if everybody has to buy a plan and gets help by need
//   free       what a plan costs if insurers may ask who is ill, and for whom that is too much
//   hospitals  which of them take in more and which less
//
// Contracts are how an insurer says no: a hospital that wants too much is left out. Without them that
// is up to the patient, who can do it only where there is time to choose and something to gain. After
// an emergency it takes a rule: a limit, or one price for all, which others have chosen.
import { LASTING_BITS, priceOfOne, pricesPaid } from './bigbills.ts';
import {
  type Effect,
  effectOf,
  type Exchange,
  examplesOf,
  whoPays,
  type Why,
  whyRules,
} from './exchange.ts';
import type { Flow } from './flows.ts';
import { stateOf } from './filings.ts';
import { hospitalsUnder } from './hospitals.ts';
import { leversOf, ONE_PRICE, OPEN_MARKET, runLever, type Study } from './levers.ts';
import { usersOf } from './markets.ts';
import type { Parts } from './oneprice.ts';
import { combine, type OpenDoors, type Policy, TODAY } from './policy.ts';
import { type Before, premiumsIn } from './premiums.ts';
import {
  averageOver,
  hospitalCare,
  plannedPart,
  pricesFor,
  pricesToday,
  urgentPart,
  usualPrices,
} from './prices.ts';
import { INCOME_BANDS, type Outcome, spendAt } from './simulate.ts';
import { COV, PAYERS } from './types.ts';

/** One change after another. The first is an alternative to the second. */
export const STEPS = {
  bills: 'No contracts, and insurance pays every bill',
  amount: 'No contracts, and insurance pays a fixed amount. Patients pay or keep the difference',
  rule: 'In an emergency nobody pays more than the usual price in the state',
  jobs: 'No insurance through a job. The insured buy a plan on one exchange for the whole country',
  everybody: 'Everybody without insurance buys a plan there too',
} as const;
/** The same market with one thing more or less. */
export const MORE = {
  anyBill: 'Insurance pays every bill, in place of a fixed amount',
  noRule: 'No rule for emergencies: patients owe what a hospital asks above today’s price',
  running: 'Running the plans costs what it does on the exchanges here today',
  contracts: 'Plans have contracts and may leave hospitals out',
  repairs: 'Every other repair to the market',
  programs: 'The members of Medicare, Medicaid and the military join',
} as const;
/**
 * One price for all private patients of a hospital, in place of the rule for emergencies. The first
 * three are for people who are insured today, one change after another. The last is the whole.
 */
export const ONE = {
  onePrice: 'Each hospital has one price for all its patients, in place of that rule',
  rivals: 'No owner has more than 30% of the hospital care in an area',
  limitAlone: 'An owner without a rival may not ask more than the usual price in the state',
  oneForAll: 'One price in the whole open market, in place of the rule for emergencies',
} as const;
type StepId = keyof typeof STEPS;
type MoreId = keyof typeof MORE;
type OneId = keyof typeof ONE;
type VersionId = StepId | MoreId | OneId;

/** An effect, and how far it moves if all assumptions are as good or as bad as studies allow. */
export type Ranged<Id extends string> = Effect<Id> & { low: number; high: number };

/** What the money of people with private insurance goes to, as shares of it. */
export const REACH = {
  planned: 'Care that can be planned',
  urgent: 'Emergencies',
  drugs: 'Drugs from the pharmacy',
  other: 'Visits, births and everything else',
} as const;

/** People of about the same age, and what their plans have to take in, $ a year for each. */
export interface ByHealth {
  label: string;
  well: { people: number; cost: number };
  ill: { people: number; cost: number };
}

/** Hospitals with similar prices for their state. */
export interface HospitalGroup {
  /** Private price today, if the usual one in the state is 1. */
  price: number;
  /** Change in all they take in, share. */
  income: number;
  /** How many of them lose more than 5% a year. */
  atRisk: [now: number, then: number];
}

/** Areas with about the same number of hospital owners, and prices there if today's average is 1. */
export interface Nearby {
  owners: string;
  hospitals: number;
  /** Share of all patients. */
  people: number;
  today: number;
  /** For patients who plan, if hospitals had a price for them alone. */
  apart: number;
  /** For everybody. */
  one: number;
}

export interface Open {
  steps: Ranged<StepId>[];
  more: Ranged<MoreId>[];
  onePrice: {
    versions: Ranged<OneId>[];
    /**
     * What each kind of patient pays hospitals on average, if today's average is 1: if the price is
     * for them alone and nothing limits it, and if there is one for all.
     */
    paid: Record<keyof Parts, [alone: number, one: number]>;
    /** Part of the care that can be planned that is given at another hospital than today. */
    moved: number;
    /**
     * What becomes of it if hospitals can get more, or less, after an emergency, relative to today:
     * the average price of an emergency, and of all hospital care of private patients.
     */
    limits: { most: number; urgent: number; all: number }[];
    areas: Nearby[];
    /** From the cheapest fifth of hospitals to the most expensive. */
    hospitals: HospitalGroup[];
    /** Hospitals that ask for more than today, and those that ask for all they can get. */
    more: number;
    most: number;
  };
  /** What private plans pay a hospital where Medicare pays 1: today, if they pay any bill, and here. */
  hospitalPrice: [now: number, anyBill: number, open: number];
  /** $ a year for people with private insurance, and what it goes to. */
  reach: { money: number; parts: Record<keyof typeof REACH, number> };
  /**
   * What an average hospital stay costs an employer's plan, $, what patients would owe on top in an
   * emergency without a rule, $, and how many such stays there are in a year.
   */
  stay: { price: number; owed: number; stays: number };
  /**
   * If as many private patients as Medicare patients had planned hospital care elsewhere, in the
   * quarter of states with the lowest prices: how much of it, what it costs there if the average is 1,
   * and what that saves, $ a year.
   */
  travel: { part: number; states: string[]; price: number; saved: number };
  premiums: { employers: number; own: number; open: number };
  /** What insurers keep of all private plans, $ a year. */
  kept: [now: number, then: number];
  families: Pick<Exchange, 'workers' | 'allWorkers' | 'own' | 'none' | 'kinds'> & {
    /** The most a family pays with help by need, as a share of its income above the poverty line. */
    limit: number;
    helped: number;
    raise: number;
  };
  examples: Exchange['examples'];
  why: Why;
  free: {
    ages: ByHealth[];
    child: number;
    /** People in families whose plans would cost more than a tenth and a fifth of their income. */
    tenth: number;
    fifth: number;
    /** All who buy a plan. */
    people: number;
  };
  /** From the cheapest fifth of hospitals to the most expensive, with no change but open doors. */
  hospitals: HospitalGroup[];
}

/** Every version of an open market, as the assumptions stand. */
function policiesOf(study: Study): Record<VersionId, Policy> {
  const { levers: L } = study.base.world.params;
  const levers = leversOf(study);
  const lever = (id: string): Policy => levers.find((l) => l.policy.id === id)!.policy;
  const open = lever(OPEN_MARKET);
  const rule = open.openDoors!;
  const one = lever(ONE_PRICE);
  const rivals = { ...one, maxSystemShare: lever('antitrust').maxSystemShare };
  const limited: OpenDoors = {
    ...one.openDoors!,
    onePrice: { ...one.openDoors!.onePrice!, limitAlone: true },
  };
  const anyBill: OpenDoors = {
    planned: L.noContract,
    urgent: L.noContract,
    other: L.noContract,
  };
  const amount: OpenDoors = {
    planned: rule.planned,
    urgent: L.noContract,
    other: rule.other,
    patientOwes: true,
  };
  const named = (id: string, policy: Partial<Policy>): Policy => ({ ...policy, id, label: id });
  // Contracts, transparent prices and a free choice of insurer have no place here, or are part of it.
  const repairs = [
    ...['antitrust', 'more-doctors', 'fees-measured', 'quick-clinics', 'wider-roles'],
    ...['simpler-billing', 'ma-parity', 'malpractice'],
  ].map(lever);
  return {
    bills: named('bills', { openDoors: anyBill }),
    amount: named('amount', { openDoors: amount }),
    rule: named('rule', { openDoors: rule }),
    jobs: named('jobs', { ...open, coverUninsured: undefined }),
    everybody: open,
    anyBill: named('anyBill', { ...open, openDoors: anyBill }),
    noRule: named('noRule', { ...open, openDoors: amount }),
    running: named('running', { ...open, exchange: { load: L.workersChooseLoad } }),
    contracts: named('contracts', {
      ...open,
      openDoors: undefined,
      workersChoose: L.workersChoose,
      shoppedPrice: rule.planned,
    }),
    repairs: combine('repairs', 'repairs', ...repairs, open),
    programs: named('programs', { ...open, exchange: { ...open.exchange!, programs: true } }),
    onePrice: one,
    rivals: named('rivals', rivals),
    limitAlone: named('limitAlone', { ...rivals, openDoors: limited }),
    oneForAll: named('oneForAll', { ...open, openDoors: one.openDoors }),
  };
}

type Run = ReturnType<typeof runLever>;
/** People get the same care for the same money whatever it costs to run the plans. */
const SAME: Partial<Record<VersionId, StepId>> = { running: 'everybody' };

function runAll(study: Study): Record<VersionId, Run> {
  const policies = policiesOf(study);
  const out = {} as Record<VersionId, Run>;
  for (const [id, policy] of Object.entries(policies) as [VersionId, Policy][]) {
    const same = SAME[id] && out[SAME[id]].outcome;
    out[id] = runLever(
      study,
      { policy, group: 'market', basis: 'assumed', plain: '' },
      same && { ...same, policy },
    );
  }
  return out;
}

export type Changes = Record<VersionId, number>;
/** Only the changes in spending, to see how far they move. */
export const changesOf = (study: Study): Changes =>
  Object.fromEntries(
    Object.entries(runAll(study)).map(([id, { result }]) => [id, result.change]),
  ) as Changes;

const isPrivate = (c: number): boolean => c === COV.employer || c === COV.nongroup;

/** $ a year that people with private insurance and their plans pay, by kind of care. */
function privateMoney({ world }: Study['base'], outcome: Outcome): Float64Array {
  const out = new Float64Array(world.items.length);
  for (const c of Object.values(COV).filter(isPrivate))
    for (const { index } of world.items)
      for (let b = 0; b < INCOME_BANDS.length; b++)
        for (let q = 0; q < PAYERS.length; q++)
          out[index]! += outcome.spend[spendAt(world, c, b, index, q)]!;
  return out;
}

function reachOf({ base }: Study): Open['reach'] {
  const { items, params } = base.world;
  const parts = { planned: 0, urgent: 0, drugs: 0, other: 0 };
  const paid = privateMoney(base, base.outcome);
  for (const { id, index, side } of items) {
    const money = paid[index]!;
    if (side === 'drug') parts.drugs += money;
    if (side !== 'hospital' && side !== 'physician') continue;
    const [planned, urgent] = [plannedPart(params.markets, id), urgentPart(params.markets, id)];
    parts.planned += planned * money;
    parts.urgent += urgent * money;
    parts.other += (1 - planned - urgent) * money;
  }
  const money = Object.values(parts).reduce((s, x) => s + x, 0);
  for (const key of Object.keys(parts) as (keyof typeof parts)[]) parts[key] /= money;
  return { money, parts };
}

function travelOf({ base }: Study, outcome: Outcome): Open['travel'] {
  const { items, map, params, seed } = base.world;
  const usual = usualPrices(params.markets, map, seed);
  const states = [...Map.groupBy(map.hospitals, (h) => stateOf(h.filing))]
    .map(([state, list]) => ({
      state,
      price: usual[list[0]!.id]!,
      people: list.reduce((s, h) => s + map.markets[h.market]!.population * h.share, 0),
    }))
    .sort((a, b) => a.price - b.price);
  const cheap = states.slice(0, Math.round(states.length / 4));
  const people = cheap.reduce((s, x) => s + x.people, 0);
  const price = cheap.reduce((s, x) => s + x.people * x.price, 0) / people;
  const paid = privateMoney(base, outcome);
  const planned = items
    .filter((x) => x.side === 'hospital')
    .reduce((s, { id, index }) => s + plannedPart(params.markets, id) * paid[index]!, 0);
  const part = params.levers.careTravel;
  return {
    part,
    states: cheap.map((x) => x.state),
    price,
    saved: planned * part * (1 - price),
  };
}

/** What insurers keep of the plans of employers and of people themselves. */
function keptOfPlans(flows: readonly Flow[]): number {
  let all = 0;
  for (const { amount, from, to } of flows)
    if (
      from.startsWith('payer/private/') &&
      !from.endsWith('/supplement') &&
      to.startsWith('end/insurers/')
    )
      all += amount;
  return all;
}

/** Adults by age, as [label, from, to]. */
const AGES = [
  ['19 to 34', 19, 34],
  ['35 to 54', 35, 54],
  ['55 to 64', 55, 64],
] as const;

/** Every buyer pays what people of the same age and health cost, and nobody gets any help. */
function withoutRules(
  { base }: Study,
  policy: Policy,
  outcome: Outcome,
  { buyers, byEmployer, fromPay }: Before,
): Open['free'] {
  const { pop } = base.world;
  const { age, conditions, households, weight } = pop;
  const load = policy.exchange!.load;
  const cost = (i: number): number =>
    (outcome.personTotal[i]! - outcome.personOop[i]!) / (1 - load);
  const isIll = (i: number): boolean => (conditions[i]! & LASTING_BITS) !== 0;
  const groupOf = (i: number): string => {
    if (age[i]! < 19) return 'child';
    const at = AGES.findIndex(([, , to]) => age[i]! <= to);
    return `${at < 0 ? AGES.length - 1 : at}/${isIll(i) ? 'ill' : 'well'}`;
  };
  const groups = Map.groupBy(buyers.flat(), groupOf);
  const mean = new Map(
    [...groups].map(([key, list]) => [key, list.reduce((s, i) => s + cost(i), 0) / list.length]),
  );
  const side = (key: string): { people: number; cost: number } => ({
    people: weight * (groups.get(key)?.length ?? 0),
    cost: mean.get(key) ?? 0,
  });
  let [tenth, fifth, people] = [0, 0, 0];
  buyers.forEach((list, h) => {
    const price = list.reduce((s, i) => s + mean.get(groupOf(i))!, 0);
    const income = households.income[h]! + byEmployer[h]! - fromPay[h]!;
    people += weight * list.length;
    if (price > 0.1 * income) tenth += weight * list.length;
    if (price > 0.2 * income) fifth += weight * list.length;
  });
  return {
    ages: AGES.map(([label], at) => ({
      label,
      well: side(`${at}/well`),
      ill: side(`${at}/ill`),
    })),
    child: mean.get('child')!,
    tenth,
    fifth,
    people,
  };
}

function hospitalGroups(study: Study, outcome: Outcome): HospitalGroup[] {
  const { base, hospitals: today } = study;
  const { map, params, seed } = base.world;
  const usual = usualPrices(params.markets, map, seed);
  const { byHospital } = pricesFor(base.world, TODAY);
  const { policy } = outcome;
  const then = hospitalsUnder(base, today, outcome, pricesFor(base.world, policy), policy);
  const price = (at: number): number => {
    const { id } = today.books[at]!.hospital;
    return byHospital[id]! / usual[id]!;
  };
  const order = [...today.books.keys()].sort((a, b) => price(a) - price(b));
  const risk = params.levers.hospitalRisk;
  return Array.from({ length: 5 }, (_, k): HospitalGroup => {
    const list = order.slice((k * order.length) / 5, ((k + 1) * order.length) / 5);
    const sum = (books: typeof today.books, f: (b: (typeof today.books)[number]) => number) =>
      list.reduce((s, at) => s + f(books[at]!), 0);
    const income = (books: typeof today.books): number => sum(books, (b) => b.revenue);
    const failing = (books: typeof today.books): number =>
      sum(books, (b) => (b.margin < risk ? 1 : 0));
    return {
      price:
        list.reduce((s, at) => s + today.books[at]!.revenue * price(at), 0) / income(today.books),
      income: income(then.books) / income(today.books) - 1,
      atRisk: [failing(today.books), failing(then.books)],
    };
  });
}

/** Areas by how many owners share their hospitals, as [from, name]. */
const OWNERS = [
  [1, 'One'],
  [2, 'Two'],
  [3, 'Three or four'],
  [5, 'Five to nine'],
  [10, 'Ten or more'],
] as const;

/** Other limits to what hospitals can get after an emergency, if they get 1 today. */
const LIMITS = [2, 3, 4];

/** What hospitals would ask if they had one price for all, and what that depends on. */
function onePriceIn(study: Study, outcome: Outcome): Omit<Open['onePrice'], 'versions'> {
  const { base } = study;
  const { policy } = outcome;
  const { map, params, seed } = base.world;
  const { hospitals, markets } = map;
  const { apart, asked, moved, other, planned } = pricesFor(base.world, policy).chosen!;
  const today = Float64Array.from(pricesToday(params.markets, map, seed));
  const { onePrice, ...doors } = policy.openDoors!;
  const { most } = onePrice!;
  const { stays, visits } = hospitalCare(base.world);
  const limitedTo = (most: number): Open['onePrice']['limits'][number] => {
    const { chosen } = pricesFor(base.world, {
      ...policy,
      openDoors: { ...doors, onePrice: { ...onePrice!, most } },
    });
    const urgent = averageOver(map, chosen!.asked);
    const paid = {
      planned: averageOver(map, chosen!.planned),
      urgent,
      other: averageOver(map, chosen!.other),
    };
    const kinds = Object.keys(paid) as (keyof typeof paid)[];
    return {
      most,
      urgent,
      all: kinds.reduce((s, kind) => s + (stays[kind] + visits[kind]) * paid[kind], 0),
    };
  };
  const all = hospitals.reduce((s, h) => s + usersOf(map, h), 0);
  const rise = asked.map((x, h) => x / today[h]!);
  return {
    paid: {
      planned: [policy.openDoors!.planned, averageOver(map, planned)],
      urgent: [most, averageOver(map, asked)],
      other: [policy.openDoors!.other, averageOver(map, other)],
    },
    moved,
    limits: [most, ...LIMITS].map(limitedTo),
    areas: OWNERS.map(([from, owners], k): Nearby => {
      const to = OWNERS[k + 1]?.[0] ?? Infinity;
      const list = hospitals.filter(({ market }) => {
        const n = markets[market]!.systems.length;
        return n >= from && n < to;
      });
      const people = list.reduce((s, h) => s + usersOf(map, h), 0);
      const mean = (price: Float64Array): number =>
        list.reduce((s, h) => s + usersOf(map, h) * price[h.id]!, 0) / people;
      return {
        owners,
        hospitals: list.length,
        people: people / all,
        today: mean(today),
        apart: mean(apart),
        one: mean(asked),
      };
    }),
    hospitals: hospitalGroups(study, outcome),
    more: rise.filter((x) => x > 1).length,
    most: rise.filter((x) => x > 0.99 * most).length,
  };
}

export function compareOpen(study: Study): Open {
  const { base } = study;
  const { params } = base.world;
  const ran = runAll(study);
  const ranged = <Id extends VersionId>(labels: Record<Id, string>): Ranged<Id>[] =>
    (Object.entries(labels) as [Id, string][]).map(([id, label]) => {
      const effect = effectOf(id, label, ran[id]);
      return { ...effect, low: effect.change, high: effect.change };
    });

  const full = ran.everybody;
  const open = full.outcome.policy;
  const now = premiumsIn(study.flows);
  const needed = premiumsIn(full.flows).own;
  const paid = whoPays(study, open, full.outcome, needed);
  const { before, byNeed, workers, allWorkers, own, none, kinds, helped, raise } = paid;

  const { hospital } = pricesPaid(study, [COV.employer, COV.nongroup]);
  const priceUnder = (id: StepId): number => hospital * (1 + ran[id].result.privatePrices.hospital);
  const { index: stay } = base.world.items.find((x) => x.id === 'inpatient')!;
  const stays = Object.values(COV)
    .filter(isPrivate)
    .reduce((s, c) => s + base.outcome.events[c * base.world.items.length + stay]!, 0);
  const price = priceOfOne(base.world)('inpatient');

  return {
    steps: ranged(STEPS),
    more: ranged(MORE),
    onePrice: { versions: ranged(ONE), ...onePriceIn(study, ran.onePrice.outcome) },
    hospitalPrice: [hospital, priceUnder('bills'), priceUnder('rule')],
    reach: reachOf(study),
    stay: {
      price,
      owed: price * (params.levers.noContract - 1),
      stays: stays * urgentPart(params.markets, 'inpatient'),
    },
    travel: travelOf(study, full.outcome),
    premiums: { ...now, open: needed },
    kept: [keptOfPlans(study.flows), keptOfPlans(full.flows)],
    families: { workers, allWorkers, own, none, kinds, limit: byNeed.limit, helped, raise },
    examples: examplesOf(study, before, byNeed),
    why: whyRules(study, open, full.outcome, before),
    free: withoutRules(study, open, full.outcome, before),
    hospitals: hospitalGroups(study, ran.rule.outcome),
  };
}

/** Move each answer by as much as it moves in a smaller country. */
export function withRanges(open: Open, usual: Changes, ends: readonly Changes[]): Open {
  const add = <Id extends VersionId>(list: Ranged<Id>[]): Ranged<Id>[] =>
    list.map((x) => {
      const moved = ends.map((end) => x.change + end[x.id] - usual[x.id]);
      return { ...x, low: Math.min(x.change, ...moved), high: Math.max(x.change, ...moved) };
    });
  return {
    ...open,
    steps: add(open.steps),
    more: add(open.more),
    onePrice: { ...open.onePrice, versions: add(open.onePrice.versions) },
  };
}
