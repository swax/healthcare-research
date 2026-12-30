// One person's year: what care they use, what it is priced at, and who pays each part.
//
// The same code produces the national totals and the "follow one person" trace, so the
// story told about an individual is exactly what was added up for the country.
import {
  feltShare,
  inHealthPlans,
  type Item,
  QUICK_VISIT,
  SHOPPABLE,
  useFactors,
  YES_OR_NO,
} from './care.ts';
import type { End } from './flows.ts';
import type { Params } from './params.ts';
import { bigBillTerms, type Home, type Plan, termsUnder } from './plans.ts';
import { type Policy, TODAY } from './policy.ts';
import { DRAW } from './population.ts';
import {
  averagePlace,
  averagePrice,
  chosenPrice,
  commercialMultiple,
  hospitalIndex,
  openExtra,
  openPrice,
  type Place,
  placeAt,
  type PriceBook,
  pricesFor,
  siteNeutralFactor,
} from './prices.ts';
import { lognormal, poisson, Rng } from './rng.ts';
import {
  bandOf,
  bit,
  type Condition,
  COV,
  COVERAGES,
  EXTRA,
  GROUPS,
  PAY,
  PAYERS,
  type Sector,
  SECTORS,
} from './types.ts';
import { expectedShares, insuredNeeds, newPlan, type World } from './world.ts';

/** Groups of people whose spending is scaled separately when matching the national accounts. */
export const CALIBRATION_GROUPS = [
  'private',
  'medicare',
  'medicaid',
  'chip',
  'military',
  'uninsured',
] as const;
export type CalibrationGroup = (typeof CALIBRATION_GROUPS)[number];
/** Correction factor per group and line of the national accounts. Missing entries mean 1. */
export type Calibration = Partial<Record<CalibrationGroup, Partial<Record<Sector, number>>>>;

export const groupOf = (coverage: number): CalibrationGroup =>
  coverage === COV.employer || coverage === COV.nongroup
    ? 'private'
    : coverage === COV.medicare || coverage === COV.medicareAdvantage
      ? 'medicare'
      : coverage === COV.medicaid
        ? 'medicaid'
        : coverage === COV.chip
          ? 'chip'
          : coverage === COV.military
            ? 'military'
            : 'uninsured';

/** How each item's money divides over the national accounts, after calibration. */
export function sectorWeights(
  items: Item[],
  calibration: Calibration,
): { total: Float64Array; split: Float64Array } {
  const S = SECTORS.length;
  const C = COVERAGES.length;
  const total = new Float64Array(C * items.length);
  const split = new Float64Array(C * items.length * S);
  for (let c = 0; c < C; c++)
    for (const item of items) {
      const at = c * items.length + item.index;
      const factors = calibration[groupOf(c)] ?? {};
      for (const [sector, share] of item.sectors) {
        const x = share * (factors[sector] ?? 1);
        total[at]! += x;
        split[at * S + SECTORS.indexOf(sector)]! += x;
      }
      for (let s = 0; s < S; s++) split[at * S + s]! /= total[at] || 1;
    }
  return { total, split };
}

/** Kinds of care whose use responds to coverage. The rest is fixed by circumstance. */
export const RESPONSIVE: ReadonlySet<string> = new Set([
  'service',
  'generic',
  'brand',
  'skilled',
  'homeHealth',
]);

/** Visits that nurses and pharmacists can take over. */
export const SHARED_VISITS: ReadonlySet<string> = new Set(['primaryVisit', 'specialistVisit']);
/** What an average visit costs once they do, relative to today. */
export const rolesPrice = ({ widerRoles: r }: Policy): number =>
  r ? 1 - r.share * (1 - r.fee) : 1;

/** Visits with a fixed charge at the counter, and which one. */
const COPAY: Readonly<Record<string, 'primaryVisit' | 'specialistVisit'>> = {
  primaryVisit: 'primaryVisit',
  [QUICK_VISIT]: 'primaryVisit',
  specialistVisit: 'specialistVisit',
  mentalVisit: 'specialistVisit',
};

/**
 * What patients pay the same for, whatever its price. Ordinary private plans charge fixed amounts
 * for visits and drugs, and traditional Medicare for a stay. Medicaid, CHIP and military plans
 * charge next to nothing for anything.
 */
type Fixed = 'nothing' | 'visitsAndDrugs' | 'stays' | 'everything';
const isFixed: Record<Fixed, (item: Item) => boolean> = {
  nothing: () => false,
  visitsAndDrugs: ({ drug, id }) => drug !== undefined || id in COPAY,
  stays: ({ id, kind }) => id === 'inpatient' || kind === 'birth' || kind === 'homeHealth',
  everything: () => true,
};

/** Where person i pays, and how. */
interface Counter {
  coverage: number;
  fixed: Fixed;
  /** Whether the plan charges the list price of a drug as long as its deductible is not used up. */
  listed: boolean;
  /** What private plans pay in this person's hospital and doctors' offices, if the average is 1. */
  hospital: Place;
  physician: number;
  /** What this person's plan pays for each kind of care, if an employer's plan of today pays 1. */
  plan: Float64Array;
}

/** Chronic conditions a prevention policy works on. */
const PREVENTABLE: Condition[] = ['obesity', 'diabetes', 'hypertension', 'heartDisease'];

/** What a policy that saves providers work or materials does to one kind of provider. */
export interface Savings {
  /** What the same care still takes, and what they charge for it, as shares of today's income. */
  needed: number;
  price: number;
  /** Who no longer gets the difference, as shares of today's income. */
  less: Partial<Record<End, number>>;
}

export function afterSavings(P: Params, policy: Policy, sector: Sector): Savings {
  if (sector === 'rx' || sector === 'dme' || sector === 'nondurable')
    return { needed: 1, price: 1, less: {} };
  const B = P.finance.billing;
  const share =
    sector === 'hospital'
      ? B.hospitalShare
      : sector === 'physician'
        ? B.physicianShare
        : B.otherShare;
  const billing = share * (1 - (policy.billingCost ?? 1));
  const premiums = policy.malpracticeReform ? P.levers.malpracticePremiums : 0;
  const less = { ...policy.leaner?.[sector] };
  const saved = billing + Object.values(less).reduce((sum, x) => sum + x, 0);
  less.office = (less.office ?? 0) + billing + premiums;
  // Payers get back part of what is saved. A single public plan sets its prices itself, so they only
  // follow if the policy says so.
  const passed = policy.passedOn ?? (policy.singlePayer ? 0 : P.levers.adminPassThrough);
  return { needed: 1 - saved - premiums, price: 1 - passed * saved - premiums, less };
}

/** The average hospital today. */
const AVERAGE: Place = { normal: 1, urgent: 1 };

/** A year of bills under a private plan, before they are divided. */
export interface Bill {
  /** Flat charges at the counter, $. */
  copays: number;
  /** All that counts toward the deductible and the percentage after it, $. */
  pool: number;
  /** What is left of the deductible and of the yearly limit, $. Relatives may have used up some. */
  deductible: number;
  limit: number;
  /** The patient's part once the deductible is used up. */
  coinsurance: number;
}
/** The patient's part of what counts toward the deductible, before any yearly limit. */
const sharedOf = (b: Bill, pool: number): number => {
  const first = Math.min(pool, b.deductible);
  return first + b.coinsurance * (pool - first);
};
/** What a patient would have to pay for a year if the plan had no yearly limit. */
export const owedOn = (b: Bill): number => b.copays + sharedOf(b, b.pool);

/** A cheaper place is one that charges this much less. */
export const CHEAPER = 0.2;

/**
 * What patients with private insurance keep of each dollar saved at a cheaper place, on average:
 * for care that can be planned and for hospital stays.
 */
interface Kept {
  planned: number;
  stays: number;
}
/** It takes a pass over everyone, so it is found once for each world and policy. */
const keptIn = new WeakMap<World, WeakMap<Policy, Kept>>();

function keptBy(world: World, policy: Policy, calibration: Calibration): Kept {
  const known = keptIn.get(world) ?? new WeakMap<Policy, Kept>();
  keptIn.set(world, known);
  const before = known.get(policy);
  if (before) return before;
  const year = new YearSimulator(world, policy, calibration, false);
  const kept: Kept = { planned: 0, stays: 0 };
  const paid: Kept = { planned: 0, stays: 0 };
  for (let i = 0; i < world.pop.n; i++) {
    if (groupOf(year.coverageOf(i)) !== 'private') continue;
    year.run(i);
    for (const k of year.touched) {
      const { id } = world.items[k]!;
      const kind = SHOPPABLE.has(id) ? 'planned' : id === 'inpatient' ? 'stays' : undefined;
      if (!kind) continue;
      const price = year.priceOf(k);
      paid[kind] += price;
      kept[kind] += price * year.patientKeeps(k, CHEAPER);
    }
  }
  const found = { planned: kept.planned / paid.planned, stays: kept.stays / paid.stays };
  known.set(policy, found);
  return found;
}

/** It takes a pass over everyone, so it is found once for each world. */
const paidAlike = new WeakMap<World, Float64Array>();

/**
 * What private plans pay for each kind of care today, on average over all their members, if each
 * place took from every plan what it takes from the plans in its area on average.
 */
function onAverage(world: World): Float64Array {
  const known = paidAlike.get(world);
  if (known) return known;
  const { hospitalOf, insurerOf, items, map, marketOf, needs, params, plans, pop } = world;
  const { markets } = params;
  const book = pricesFor(world, TODAY);
  const usual = map.markets.map(({ id, insurerShare }) =>
    insurerShare.reduce((s, x, k) => s + x * book.physician[id * book.insurers + k]!, 0),
  );
  const K = items.length;
  const care = items.filter((x) => x.side === 'hospital' || x.side === 'physician');
  const [paid, alike] = [new Float64Array(K), new Float64Array(K)];
  for (let i = 0; i < pop.n; i++) {
    if (groupOf(world.cov.main[i]!) !== 'private') continue;
    const h = pop.household[i]!;
    const plan = plans.plans[plans.of[i]!]!;
    const [at, market] = [hospitalOf[h]!, marketOf[h]!];
    const hospital = book.hospital[hospitalIndex(book, at, insurerOf[i]!, plan.selfInsured)]!;
    const physician = book.physician[market * book.insurers + insurerOf[i]!]!;
    for (const item of care) {
      const rate = needs.rate[i * K + item.index]!;
      if (rate === 0) continue;
      const own = plan.employer < 0 ? chosenPrice(markets, item) : 1;
      const atHospital = item.side === 'hospital';
      paid[item.index]! += rate * own * (atHospital ? hospital : physician);
      alike[item.index]! += rate * (atHospital ? book.byHospital[at]! : usual[market]!);
    }
  }
  // Nobody goes to a quick clinic yet. Its price is that of a visit.
  const visit = items.findIndex((x) => x.id === 'primaryVisit');
  const found = paid.map((_, k) => {
    const from = items[k]!.id === QUICK_VISIT ? visit : k;
    return alike[from]! > 0 ? paid[from]! / alike[from]! : 1;
  });
  paidAlike.set(world, found);
  return found;
}

/** Today's prices, to compare a policy's with. They are the same for every policy. */
const pricedToday = new WeakMap<World, YearSimulator>();

/** What moves to quick clinics. The lists have one entry per kind of care. */
interface Clinics {
  /** Position of the clinics themselves in the list of care. */
  at: number;
  /** Share of each kind of care that moves there, for children and for adults. */
  child: Float64Array;
  adult: Float64Array;
  /** Average value of the care that stays, relative to today. */
  stays: Float64Array;
  /** Visits to a clinic for each one that moved: people also come who stayed home before. */
  visits: number;
}

export class YearSimulator {
  readonly world: World;
  readonly policy: Policy;
  readonly book: PriceBook;

  /** Results for the last person simulated. Only entries listed in `touched` are valid. */
  readonly touched: number[] = [];
  readonly events: Float64Array;
  /** Value of the care at Medicare prices, $. */
  readonly value: Float64Array;
  /** Amount paid: pay[item * PAYERS + payer], $. */
  readonly pay: Float64Array;
  /** Cost of care nobody paid for, $. */
  readonly unpaid: Float64Array;
  /** The same person's year of bills, if they have private insurance. */
  readonly bill: Bill = { copays: 0, pool: 0, deductible: 0, limit: 0, coinsurance: 0 };

  #units: Float64Array;
  #params: Params;
  #averageCost: number;
  /** The average hospital under this policy. */
  #usual: Place;
  #weights: Float64Array;
  /** Share of the bill that people expect to pay: at today's prices, and at the policy's. */
  #shares: Float32Array;
  #sharesThen: Float32Array;
  #factors = new Float64Array(GROUPS.length);
  /** The country at today's prices, if patients respond to different ones. */
  #before: YearSimulator | null = null;
  /** What different prices do to one person's use, for each kind of care. */
  #reaction: Float64Array;
  /** The kinds of care whose price patients feel, by what they pay the same for in any case. */
  #felt: Record<Fixed, Item[]>;
  #useFactor: Float64Array;
  /** Price change for every payer when providers spend less on billing or liability cover. */
  readonly priceFactor: Float64Array;
  /** Price of each item in a plan that people buy for themselves, if an employer's pays 1 today. */
  #ownPlan: Float64Array;
  /** Whether Medicare pays doctors, or doctors and hospitals, what private plans pay. */
  #bargains: Policy['medicareBargains'];
  /** The same in employers' plans: 1, unless workers choose the insurer. */
  #employerPlan: Float64Array;
  /** Change in the price of each item under a policy that touches fees one service at a time. */
  #fees: { medicare: number; programs: number; private: number }[];
  /** Visits that go to a quick clinic instead, when a policy opens them. */
  #clinics: Clinics | null;
  #rng = new Rng();
  // Working space for sharing out one person's bills.
  #gross: Float64Array;
  #copay: Float64Array;
  #pooled: Float64Array;
  /** What the patient owes besides, because no contract limits the price of an emergency. */
  #extra: Float64Array;
  #familyDeductible: Float32Array;
  #familyPaid: Float32Array;
  #defaultPlan: Plan;

  constructor(
    world: World,
    policy: Policy,
    calibration: Calibration,
    /**
     * Whether prices move when a policy changes what patients keep of a dollar saved, and patients
     * respond to the prices they find.
     */
    settled = true,
  ) {
    this.world = world;
    this.policy = policy;
    const P = (this.#params = world.params);
    const K = world.items.length;
    this.events = new Float64Array(K);
    this.value = new Float64Array(K);
    this.pay = new Float64Array(K * PAYERS.length);
    this.unpaid = new Float64Array(K);
    this.#units = new Float64Array(K);
    this.#gross = new Float64Array(K);
    this.#copay = new Float64Array(K);
    this.#pooled = new Float64Array(K);
    this.#extra = new Float64Array(K);
    this.#reaction = new Float64Array(K).fill(1);
    const felt = (fixed: Fixed): Item[] =>
      world.items.filter((item) => RESPONSIVE.has(item.kind) && !isFixed[fixed](item));
    this.#felt = {
      nothing: felt('nothing'),
      visitsAndDrugs: felt('visitsAndDrugs'),
      stays: felt('stays'),
      everything: [],
    };
    this.#familyDeductible = new Float32Array(world.pop.n);
    this.#familyPaid = new Float32Array(world.pop.n);
    this.#averageCost = 1 - P.finance.hospital.medicareMargin;
    this.#weights = sectorWeights(world.items, calibration).total;
    this.book = pricesFor(world, policy);
    this.#usual = this.book.chosen ? averagePlace(world.map, this.book, 1) : AVERAGE;
    const newTerms =
      policy.deductibleFactor !== undefined ||
      policy.yearlyLimit !== undefined ||
      policy.patientPart !== undefined ||
      policy.bigBills !== undefined ||
      policy.exchange?.plans !== undefined;
    this.#defaultPlan = newPlan(P);
    // Policies that change how much of each service is delivered, whoever pays.
    const lowValue = P.levers.lowValue as Record<string, number>;
    this.#useFactor = Float64Array.from(world.items, (item) => {
      let x = 1 - (policy.lowValueCut ?? 0) * (lowValue[item.id] ?? 0);
      if (policy.malpracticeReform && (item.side === 'hospital' || item.side === 'physician'))
        x *= P.levers.malpractice;
      const fee = policy.doctorFees?.[item.id];
      if (fee !== undefined) x *= 1 + P.levers.feeResponse * (fee - 1);
      return x;
    });
    // On an exchange all plans compete for the same people, so all pay the same. Without contracts
    // they do in any case: what all of them together pay today.
    const { exchange, openDoors, workersChoose = 0 } = policy;
    const all = openDoors && onAverage(world);
    this.#ownPlan =
      all ??
      Float64Array.from(world.items, (item) =>
        chosenPrice(P.markets, item, exchange ? workersChoose : 1),
      );
    this.#employerPlan =
      all ?? Float64Array.from(world.items, (item) => chosenPrice(P.markets, item, workersChoose));
    this.#bargains = exchange?.programs ? 'all' : policy.medicareBargains;
    this.#fees = world.items.map((item) => {
      const fee = policy.doctorFees?.[item.id] ?? 1;
      const onScale = (P.levers.feeScale as Record<string, number>)[item.id] ?? 0;
      const visit =
        (SHARED_VISITS.has(item.id) ? rolesPrice(policy) : 1) *
        (item.id === QUICK_VISIT ? (policy.quickClinics?.price ?? 1) : 1);
      const market = Math.min(
        item.ratio * this.#toPrograms(item) * this.#takes(item, this.#usual, 1),
        policy.physicianCap ?? Infinity,
      );
      const medicare = visit * fee * (this.#bargains ? 1 + onScale * (market - 1) : 1);
      return {
        medicare,
        programs: exchange?.programs ? medicare : visit * fee,
        private:
          visit *
          (1 + P.levers.feeFollow * (fee - 1)) *
          (SHOPPABLE.has(item.id) ? (policy.shoppedPrice ?? 1) : 1),
      };
    });
    this.#clinics = policy.quickClinics ? this.#openClinics(policy.quickClinics.extra) : null;
    this.priceFactor = Float64Array.from(world.items, (item) =>
      item.sectors.reduce(
        (sum, [sector, share]) => sum + share * afterSavings(P, policy, sector).price,
        0,
      ),
    );
    // One public plan sets its prices, whatever patients keep of a dollar saved.
    // Where a plan pays a fixed amount, patients keep the whole difference in any case.
    if (settled && newTerms && !policy.singlePayer && !openDoors) this.#compete(calibration);
    const { cov, plans, pop } = world;
    const sharesAt = (level: number): Float32Array =>
      newTerms || level !== 1
        ? expectedShares(P, pop, cov, plans, policy, level)
        : world.patientShare;
    this.#sharesThen = sharesAt(policy === TODAY ? 1 : this.#priceLevel());
    this.#shares = settled ? sharesAt(1) : this.#sharesThen;
    if (settled && policy !== TODAY) {
      this.#before = pricedToday.get(world) ?? new YearSimulator(world, TODAY, calibration);
      pricedToday.set(world, this.#before);
    }
    if (policy.singlePayer) this.#rationToSupply(policy.singlePayer.supplyLimit);
  }

  /** Patients who keep more of what a cheaper place saves push prices down, and the reverse. */
  #compete(calibration: Calibration): void {
    const { most, perPoint } = this.#params.levers.priceResponse;
    const now = keptBy(this.world, TODAY, calibration);
    const then = keptBy(this.world, this.policy, calibration);
    const factor = (kind: 'planned' | 'stays'): number =>
      1 - Math.min(most, perPoint * (then[kind] - now[kind]));
    for (const { id, index } of this.world.items) {
      if (SHOPPABLE.has(id)) this.#fees[index]!.private *= factor('planned');
      else if (id === 'inpatient') this.#fees[index]!.private *= factor('stays');
    }
  }

  /** What a hospital or doctor takes for an item under this policy, if the average today is 1. */
  #takes(item: Item, hospital: Place, physician: number): number {
    const { openDoors } = this.policy;
    const { side } = item;
    if (side !== 'hospital' && side !== 'physician') return 1;
    const place = side === 'hospital' ? hospital : { normal: physician, urgent: physician };
    return openDoors ? openPrice(this.#params.markets, openDoors, item, place) : place.normal;
  }
  /** What patients owe besides, whatever their plan says. */
  #owedOnTop(item: Item, hospital: Place, physician: number): number {
    const { openDoors } = this.policy;
    const { side } = item;
    if (!openDoors?.patientOwes || (side !== 'hospital' && side !== 'physician')) return 0;
    const place = side === 'hospital' ? hospital : { normal: physician, urgent: physician };
    return openExtra(this.#params.markets, openDoors, item, place);
  }

  /** What the usual care of people with private insurance costs under this policy, if today is 1. */
  #priceLevel(): number {
    const { book, policy, world } = this;
    const { levers, markets } = this.#params;
    const insured = insuredNeeds(world);
    const normal = averagePrice(markets, world.map, book.hospital);
    const hospital = averagePlace(world.map, book, normal);
    const physician = (policy.physicianPriceFactor ?? 1) * (policy.openContracts?.physician ?? 1);
    let [today, now] = [0, 0];
    for (const item of world.items) {
      const { drug, index: k, medicareRate } = item;
      const unit = drug ? drug.list : medicareRate;
      const relative = this.#takes(item, hospital, physician);
      for (const [needed, before, after] of [
        [insured.employer[k]!, 1, this.#employerPlan[k]!],
        [insured.own[k]!, chosenPrice(markets, item), this.#ownPlan[k]!],
      ] as const) {
        if (needed === 0) continue;
        const price = policy.singlePayer
          ? this.#planPrice(item)
          : drug
            ? this.#netShare(item, false)
            : this.#paid(
                item,
                commercialMultiple(levers, item, relative * after, policy) * this.#fees[k]!.private,
              );
        today += needed * unit * (drug ? drug.net : item.ratio * before);
        now += needed * unit * price * this.priceFactor[k]!;
      }
    }
    const level = now / today;
    return Math.abs(level - 1) < 1e-9 ? 1 : level;
  }

  #openClinics(extra: number): Clinics {
    const { items } = this.world;
    const { quickVisits: moves, quickEmergencyCost } = this.#params.levers;
    const share = (visits: number): Float64Array =>
      Float64Array.from(items, ({ id }) =>
        id === 'primaryVisit' ? visits : id === 'emergency' ? moves.emergency : 0,
      );
    // The emergency visits that move are the cheap ones, so the rest cost more on average.
    const left = (1 - moves.emergency * quickEmergencyCost) / (1 - moves.emergency);
    return {
      at: items.findIndex((x) => x.id === QUICK_VISIT),
      child: share(moves.child),
      adult: share(moves.adult),
      stays: Float64Array.from(items, ({ id }) => (id === 'emergency' ? left : 1)),
      visits: 1 / (1 - extra),
    };
  }

  /** What a payer pays for a service on average, once its simple part costs no more than it must. */
  #paid(item: Item, multiple: number): number {
    const simple = this.policy.simpleCare?.[item.id];
    return simple ? multiple - simple.share * Math.max(0, multiple - simple.cost) : multiple;
  }

  /** Coverage this person has under the policy being run. */
  coverageOf(i: number): number {
    const c = this.world.cov.main[i]!;
    const { bigBills, coverUninsured, singlePayer } = this.policy;
    return c === COV.uninsured && (coverUninsured || (bigBills && !singlePayer)) ? COV.nongroup : c;
  }

  #patientShare(i: number, shares = this.#shares): number {
    const S = this.policy.singlePayer;
    if (this.policy.bigBills) return shares[i]!;
    if (S) return S.patientShare;
    const { coverUninsured, exchange } = this.policy;
    if (coverUninsured && !exchange?.plans && this.world.cov.main[i] === COV.uninsured)
      return this.#params.levers.newCoverage.expectedShare;
    return shares[i]!;
  }

  /** What programs that pay private plans' prices pay, if an employer's plan of today pays 1. */
  #toPrograms = (item: Item): number =>
    this.policy.exchange?.programs ? this.#ownPlan[item.index]! : 1;

  #setFactors(i: number): void {
    // Under one public plan everyone has the same access as privately insured people today.
    const coverage = this.policy.singlePayer ? COV.employer : this.coverageOf(i);
    const today = this.world.cov.main[i]!;
    useFactors(this.#params.care, coverage, this.#patientShare(i), this.#factors, today);
    if (this.#before) this.#react(i, this.#before);
  }

  /**
   * What the prices under this policy do to the care that person i uses. Whoever pays part of a bill
   * pays less if the bill is smaller, and then uses more care, as with a better plan. Fixed charges
   * do not follow the price. Neither do deductibles and yearly limits, so patients pay a larger
   * share of smaller bills.
   */
  #react(i: number, before: YearSimulator): void {
    this.#reaction.fill(1);
    const now = this.#counterOf(i);
    const items = this.#felt[now.fixed];
    if (items.length === 0) return;
    const { care } = this.#params;
    const then = before.#counterOf(i);
    const usual = feltShare(care, this.#patientShare(i));
    const share = this.#patientShare(i, this.#sharesThen);
    for (const item of items) {
      const today = before.#priceAt(then, item);
      const price = this.#priceAt(now, item) / today;
      const change = feltShare(care, share * price + this.#extraAt(now, item) / today) - usual;
      if (change !== 0)
        this.#reaction[item.index] = Math.exp(
          -care.priceSensitivity * care.sensitivityByGroup[item.group]! * change,
        );
    }
  }

  #counterOf(i: number): Counter {
    const { book, policy, world } = this;
    const coverage = this.coverageOf(i);
    const out: Counter = {
      coverage,
      fixed: 'nothing',
      listed: false,
      hospital: this.#usual,
      physician: 1,
      plan: this.#employerPlan,
    };
    const group = groupOf(coverage);
    const h = world.pop.household[i]!;
    const office = world.marketOf[h]! * book.insurers;
    if (group === 'private') {
      const plan = world.plans.plans[world.plans.of[i]!] ?? this.#defaultPlan;
      const insurer = world.insurerOf[i]!;
      const { allBills } = termsUnder(plan, policy, this.#homeOf(i));
      if (!allBills) out.fixed = 'visitsAndDrugs';
      out.listed = allBills && this.#drugsListed();
      out.hospital = this.#hospitalFor(h, insurer, plan);
      out.physician = book.physician[office + insurer]!;
      out.plan = this.#planOf(plan);
    } else if (group === 'uninsured') out.physician = book.physician[office]!;
    else if (coverage === COV.medicare) out.fixed = 'stays';
    else if (group !== 'medicare') out.fixed = 'everything';
    if (group === 'medicare' && this.#bargains === 'all') out.hospital = this.#hospitalOf(i);
    // One public plan has no fixed charges. People who pay next to nothing today are not asked to
    // look at prices then either.
    if (policy.singlePayer && out.fixed !== 'everything') out.fixed = 'nothing';
    return out;
  }

  /** What a plan pays for each kind of care, if an employer's plan of today pays 1. */
  #planOf = ({ employer }: Plan): Float64Array =>
    employer < 0 ? this.#ownPlan : this.#employerPlan;

  /** The price that a patient's part of the bill is worked out from: of list prices, or Medicare's. */
  #priceAt({ coverage, hospital, listed, physician, plan }: Counter, item: Item): number {
    const { policy } = this;
    const { drug, id, index, kind, side } = item;
    const factor = this.priceFactor[index]!;
    if (policy.singlePayer) return factor * this.#planPrice(item);
    const medicare = groupOf(coverage) === 'medicare';
    if (drug)
      return coverage === COV.uninsured
        ? kind === 'brand'
          ? drug.net
          : 1
        : listed
          ? 1
          : this.#netShare(item, medicare);
    const { levers, markets } = this.#params;
    const fees = this.#fees[index]!;
    if (medicare) {
      const usual = coverage === COV.medicare ? 1 : markets.publicPrices.medicareAdvantage;
      const neutral = policy.siteNeutral && side === 'hospital';
      return (
        factor *
        this.#paid(item, this.#medicareHospital(hospital, item, usual) * fees.medicare) *
        (neutral ? siteNeutralFactor(levers, id) : 1)
      );
    }
    const relative = this.#takes(item, hospital, physician);
    const price =
      coverage === COV.uninsured
        ? relative + this.#owedOnTop(item, hospital, physician)
        : relative * plan[index]!;
    return (
      factor * this.#paid(item, commercialMultiple(levers, item, price, policy) * fees.private)
    );
  }
  /** What people with a private plan owe on top of that price. */
  #extraAt({ coverage, hospital, physician, plan }: Counter, item: Item): number {
    if (!this.policy.openDoors?.patientOwes || groupOf(coverage) !== 'private') return 0;
    return item.ratio * this.#owedOnTop(item, hospital, physician) * plan[item.index]!;
  }

  /** If demand outruns what doctors and hospitals can deliver, everyone gets a bit less. */
  #rationToSupply(limit: number): void {
    const { items, needs, pop, patientShare, cov } = this.world;
    const K = items.length;
    const now = new Float64Array(GROUPS.length);
    let before = 0;
    let after = 0;
    for (let i = 0; i < pop.n; i++) {
      useFactors(this.#params.care, cov.main[i]!, patientShare[i]!, now);
      this.#setFactors(i);
      for (const item of items) {
        if (item.side !== 'hospital' && item.side !== 'physician') continue;
        if (item.kind !== 'service') continue;
        const x = needs.rate[i * K + item.index]! * item.medicareRate;
        before += x * now[item.group]!;
        after += x * this.#factors[item.group]! * this.#reaction[item.index]!;
      }
    }
    const scale = Math.min(1, ((1 + limit) * before) / after);
    for (const item of items)
      if (item.kind === 'service' && (item.side === 'hospital' || item.side === 'physician'))
        this.#useFactor[item.index]! *= scale;
  }

  /** Simulate person i. People must be run in order within a household. */
  run(i: number): void {
    const { items, needs, pop, seed } = this.world;
    const K = items.length;
    const rng = this.#rng;
    const coverage = this.coverageOf(i);
    for (const k of this.touched) {
      this.events[k] = 0;
      this.value[k] = 0;
      this.unpaid[k] = 0;
      this.pay.fill(0, k * PAYERS.length, (k + 1) * PAYERS.length);
    }
    this.touched.length = 0;
    this.#setFactors(i);
    const band = bandOf(this.#params.care.bands, pop.age[i]!);
    const spared = this.#sparedBy(i);
    const clinics = this.#clinics;
    const leaves = clinics && clinics[pop.age[i]! < 18 ? 'child' : 'adult'];
    let moved = 0;

    for (let k = 0; k < K; k++) {
      let expected = needs.rate[i * K + k]!;
      if (clinics?.at === k) expected = moved * clinics.visits;
      if (!(expected > 0)) continue;
      const item = items[k]!;
      if (clinics?.at !== k) {
        if (RESPONSIVE.has(item.kind)) expected *= this.#factors[item.group]! * this.#reaction[k]!;
        expected *= this.#useFactor[k]!;
        if (spared) expected *= spared[item.group]!;
      }
      if (leaves) {
        moved += expected * leaves[k]!;
        expected *= 1 - leaves[k]!;
      }

      rng.seed(seed, i, DRAW.care + k);
      const u = rng.next();
      let events: number;
      if (item.kind === 'birth' || item.kind === 'newborn') events = 1;
      else if (YES_OR_NO.has(item.kind)) events = u < expected ? 1 : 0;
      else if (item.drug && item.drug.fillsPerUser > 0) {
        const fills = item.drug.fillsPerUser;
        events = u < expected / fills ? fills : 0;
      } else events = poisson(u, expected);
      if (events === 0) continue;

      let units = events * lognormal(rng.normal(), item.cv / Math.sqrt(events));
      if (item.id === 'inpatient') units *= needs.staySeverity[band]!;
      units *= this.#weights[coverage * K + k]!;
      this.touched.push(k);
      this.events[k] = events;
      this.#units[k] = units;
      this.value[k] = units * item.medicareRate;
      if (clinics) this.value[k]! *= clinics.stays[k]!;
    }
    this.#settle(i, coverage);
  }

  /** Prevention: some people never develop the condition, so its extra care disappears. */
  #sparedBy(i: number): Float64Array | null {
    const reach = this.policy.prevention;
    if (!reach) return null;
    let out: Float64Array | null = null;
    this.#rng.seed(this.world.seed, i, DRAW.health + 1000);
    for (const c of PREVENTABLE) {
      const spared = this.#rng.next() < reach;
      if (!spared || !(this.world.pop.conditions[i]! & bit(c))) continue;
      out ??= new Float64Array(GROUPS.length).fill(1);
      const risk = (this.#params.care.risk as Record<string, number[]>)[c]!;
      for (let g = 0; g < GROUPS.length; g++) out[g]! *= Math.exp(-risk[g]!);
    }
    return out;
  }

  #add(k: number, payer: number, amount: number): void {
    this.pay[k * PAYERS.length + payer]! += amount;
  }

  /** Net price of a drug to an insurer, per fill at list price 1. */
  #netShare(item: Item, medicare: boolean): number {
    const brand = item.kind === 'brand';
    const lever = this.policy.brandPrice;
    const factor = brand && lever && (lever.payers === 'all' || medicare) ? lever.factor : 1;
    const program = brand && medicare ? this.#params.care.medicareBrandNet : 1;
    return item.drug!.net * factor * program;
  }

  #settle(i: number, coverage: number): void {
    // Long-stay nursing care and community care follow Medicaid rules, whatever the coverage.
    const medicaid = coverage === COV.medicaid || this.world.cov.extra[i] === EXTRA.medicaid;
    const L = this.#params.care.longTerm;
    const simple = this.#params.care.simplePayers as Record<string, Record<string, number>>;
    for (const k of this.touched) {
      const item = this.world.items[k]!;
      const v = this.value[k]!;
      if (item.kind === 'nursing') {
        if (medicaid) {
          this.#add(k, PAY.oop, v * L.nursingResidentShare);
          this.#add(k, PAY.medicaid, v * (1 - L.nursingResidentShare));
        } else {
          const insured = this.#params.coverage.privateNursingInsurance;
          this.#add(k, PAY.phi, v * item.ratio * insured);
          this.#add(k, PAY.oop, v * item.ratio * (1 - insured));
        }
      } else if (item.kind === 'community') this.#add(k, PAY.medicaid, v);
      else if (item.kind === 'homeAide') {
        const insured = this.#params.coverage.privateHomeCareInsurance;
        this.#add(k, PAY.phi, v * insured);
        this.#add(k, PAY.oop, v * (1 - insured));
      } else if (item.kind === 'simple') {
        const share = simple[item.id]![COVERAGES[coverage]!]!;
        const payer =
          coverage === COV.medicaid
            ? PAY.medicaid
            : coverage === COV.chip
              ? PAY.chip
              : coverage === COV.military
                ? PAY.dod
                : coverage === COV.medicareAdvantage ||
                    (coverage === COV.medicare && item.id !== 'dental')
                  ? PAY.medicare
                  : PAY.phi;
        this.#add(k, payer, v * share);
        this.#add(k, PAY.oop, v * (1 - share));
      }
    }
    if (this.policy.singlePayer) this.#payPublicPlan(i);
    else if (coverage === COV.employer || coverage === COV.nongroup) this.#payPrivate(i);
    else if (coverage === COV.medicare) this.#payMedicare(i);
    else if (coverage === COV.medicareAdvantage) this.#payAdvantage(i);
    else if (coverage === COV.uninsured) this.#payUninsured(i);
    else this.#payProgram(i, coverage);
    for (const k of this.touched) {
      const factor = this.priceFactor[k]!;
      if (factor === 1) continue;
      for (let q = 0; q < PAYERS.length; q++) this.pay[k * PAYERS.length + q]! *= factor;
    }
  }

  /** Price a public program pays for hospital care, unless every payer pays the same. */
  #publicHospital(item: Item, multiple: number): number {
    const uniform = this.policy.uniformHospitalPrice;
    return uniform !== undefined && item.side === 'hospital' ? uniform : multiple;
  }

  /**
   * Price that Medicare or a private Medicare plan pays for hospital care. If Medicare bargains, it
   * is what private plans pay at that place.
   */
  #medicareHospital(place: Place, item: Item, multiple: number): number {
    return this.#bargains === 'all' && item.side === 'hospital'
      ? commercialMultiple(
          this.#params.levers,
          item,
          this.#takes(item, place, 1) * this.#toPrograms(item),
          this.policy,
        )
      : this.#publicHospital(item, multiple);
  }

  /** What private plans pay the hospital of person i, relative to the average. */
  #hospitalOf(i: number): Place {
    const at = this.world.hospitalOf[this.world.pop.household[i]!]!;
    return placeAt(this.book, at, this.book.byHospital[at]!);
  }
  /** What a certain plan pays the hospital of household h, relative to the average. */
  #hospitalFor(h: number, insurer: number, { selfInsured }: Plan): Place {
    const { book } = this;
    const at = this.world.hospitalOf[h]!;
    return placeAt(book, at, book.hospital[hospitalIndex(book, at, insurer, selfInsured)]!);
  }

  /** Whether patients who pay a drug themselves pay its list price, as today, or what insurers pay. */
  #drugsListed(): boolean {
    const { bigBills, brandPrice, patientPart } = this.policy;
    return brandPrice === undefined && patientPart === undefined && bigBills === undefined;
  }

  #homeOf(i: number): Home {
    const { household, households } = this.world.pop;
    const h = household[i]!;
    return { income: households.income[h]!, fpl: households.fpl[h]! };
  }

  #payPrivate(i: number): void {
    const { world, policy, book } = this;
    const P = this.#params;
    const C = P.coverage;
    const planIndex = world.plans.of[i]!;
    const plan = planIndex >= 0 ? world.plans.plans[planIndex]! : this.#defaultPlan;
    const holder = planIndex >= 0 ? world.cov.holder[i]! : i;
    const h = world.pop.household[i]!;
    const terms = termsUnder(plan, policy, this.#homeOf(i));
    const { allBills, coinsurance, deductible, familyMax, max } = terms;
    const insurer = world.insurerOf[i]!;
    const hospital = this.#hospitalFor(h, insurer, plan);
    const physician = book.physician[world.marketOf[h]! * book.insurers + insurer]!;
    const factors = this.#planOf(plan);

    let copays = 0;
    let pool = 0;
    for (const k of this.touched) {
      const item = world.items[k]!;
      if (!inHealthPlans(item)) continue;
      const n = this.events[k]!;
      let copay = 0;
      let pooled = 0;
      let extra = 0;
      let gross: number;
      if (item.drug) {
        // Patients in the deductible pay list price; the insurer keeps the rebate.
        const list = this.#units[k]! * item.drug.list;
        gross = list * this.#netShare(item, false);
        const flat =
          item.drug.tier === 'generic'
            ? C.copays.genericDrug
            : item.drug.tier === 'brand'
              ? C.copays.brandDrug
              : C.copays.specialtyDrug;
        if (allBills) pooled = Math.max(gross, this.#drugsListed() ? list : gross);
        else copay = Math.min(flat * n, list);
      } else {
        const relative = this.#takes(item, hospital, physician);
        gross =
          this.value[k]! *
          this.#paid(
            item,
            commercialMultiple(P.levers, item, relative * factors[k]!, policy) *
              this.#fees[k]!.private,
          );
        extra =
          this.value[k]! * item.ratio * this.#owedOnTop(item, hospital, physician) * factors[k]!;
        const visit = COPAY[item.id];
        if (visit) {
          const free = item.id === 'primaryVisit' ? C.preventiveShare : 0;
          const flat = C.copays[visit];
          if (allBills) pooled = gross * (1 - free);
          else copay = Math.min(flat * n, gross) * (1 - free);
        } else if (item.id === 'emergency' && !allBills) {
          copay = Math.min(C.copays.emergency * n, gross);
          pooled = (gross - copay) * C.sharedBills;
        } else pooled = gross * (allBills ? 1 : C.sharedBills);
      }
      this.#gross[k] = gross;
      this.#copay[k] = copay;
      this.#pooled[k] = pooled;
      this.#extra[k] = extra;
      copays += copay;
      pool += pooled;
    }

    // What follows income holds for the household, even if it has two plans.
    const first = world.pop.households.start[h]!;
    const pot = policy.bigBills ? first : holder;
    const purse = policy.bigBills || policy.yearlyLimit ? first : holder;
    const dedLeft = Math.min(
      deductible,
      Math.max(0, terms.familyDeductible - this.#familyDeductible[pot]!),
    );
    const limit = Math.min(max, Math.max(0, familyMax - this.#familyPaid[purse]!));
    Object.assign(this.bill, { copays, pool, deductible: dedLeft, limit, coinsurance });
    const shared = sharedOf(this.bill, pool);
    const owed = copays + shared;
    const paid = Math.min(owed, limit);
    this.#familyDeductible[pot]! += Math.min(pool, dedLeft);
    this.#familyPaid[purse]! += paid;
    const scale = owed > 0 ? paid / owed : 0;
    for (const k of this.touched) {
      if (!inHealthPlans(world.items[k]!)) continue;
      const oop = (this.#copay[k]! + (pool > 0 ? (this.#pooled[k]! / pool) * shared : 0)) * scale;
      this.#add(k, PAY.oop, oop + this.#extra[k]!);
      this.#add(k, PAY.phi, this.#gross[k]! - oop);
    }
  }

  /** What the last person simulated, if privately insured, and their plan paid for service k, $. */
  priceOf(k: number): number {
    return this.#gross[k]!;
  }

  /**
   * What the last person simulated, if privately insured, would have kept of each dollar saved on
   * service k by going to a place that charges this much less. The plan keeps the rest. `limits` is
   * how high yearly limits are, relative to the model's.
   */
  patientKeeps(k: number, cheaper: number, limits = 1): number {
    const { bill } = this;
    const paid = (pool: number): number =>
      Math.min(limits * bill.limit, bill.copays + sharedOf(bill, pool));
    const saved = paid(bill.pool) - paid(bill.pool - cheaper * this.#pooled[k]!);
    return saved / (cheaper * this.#gross[k]!);
  }

  #payMedicare(i: number): void {
    const { world, policy } = this;
    const C = this.#params.coverage;
    const second = world.cov.extra[i]!;
    const hospital = this.#hospitalOf(i);
    let partB = 0;
    let drugs = 0;
    for (const k of this.touched) {
      const item = world.items[k]!;
      if (!inHealthPlans(item)) continue;
      let gross = this.value[k]!;
      let share = 0; // the member's part, before any second coverage
      if (item.drug) {
        gross *= this.#netShare(item, true);
        drugs += gross;
      } else {
        gross *= this.#paid(
          item,
          this.#medicareHospital(hospital, item, 1) * this.#fees[k]!.medicare,
        );
        if (policy.siteNeutral && item.side === 'hospital')
          gross *= siteNeutralFactor(this.#params.levers, item.id);
        if (item.id === 'inpatient' || item.kind === 'birth')
          share = Math.min(gross, C.medicarePartADeductible * this.events[k]!);
        else if (item.kind === 'skilled') share = gross * C.skilledSharing;
        else if (item.kind !== 'homeHealth' && item.kind !== 'newborn') partB += gross;
      }
      this.#gross[k] = gross;
      this.#copay[k] = share;
    }
    const partBShare =
      Math.min(partB, C.medicarePartBDeductible) +
      C.medicareCoinsurance * Math.max(0, partB - C.medicarePartBDeductible);
    const drugShare = Math.min(C.partDMax, drugs * C.partDSharing);
    const S = C.supplementPays;
    const D = C.otherDrugCover;
    for (const k of this.touched) {
      const item = world.items[k]!;
      if (!inHealthPlans(item)) continue;
      const gross = this.#gross[k]!;
      let share = this.#copay[k]!;
      if (item.drug && !C.medicareDrugPlan) {
        // Before 2006 Medicare left drugs to whatever second coverage a member had.
        const covered = gross * [D.none, D.medigap, D.retiree, D.medicaid][second]!;
        this.#add(k, second === EXTRA.medicaid ? PAY.medicaid : PAY.phi, covered);
        this.#add(k, PAY.oop, gross - covered);
        continue;
      }
      if (item.drug) {
        const oop = second === EXTRA.medicaid ? 0 : drugs > 0 ? (gross / drugs) * drugShare : 0;
        this.#add(k, PAY.oop, oop);
        // Retiree plans carry their own drug cover instead of Medicare's Part D.
        this.#add(k, second === EXTRA.retiree ? PAY.phi : PAY.medicare, gross - oop);
        continue;
      }
      if (share === 0 && item.kind !== 'homeHealth' && item.kind !== 'newborn' && partB > 0)
        share = (gross / partB) * partBShare;
      this.#add(k, PAY.medicare, gross - share);
      if (second === EXTRA.medicaid) {
        this.#add(k, PAY.medicaid, share * S.medicaid);
        this.unpaid[k]! += share * (1 - S.medicaid);
      } else {
        const covered =
          second === EXTRA.medigap ? S.medigap : second === EXTRA.retiree ? S.retiree : 0;
        this.#add(k, PAY.phi, share * covered);
        this.#add(k, PAY.oop, share * (1 - covered));
      }
    }
  }

  #payAdvantage(i: number): void {
    const { world, policy } = this;
    const C = this.#params.coverage;
    const price = this.#params.markets.publicPrices.medicareAdvantage;
    const hospital = this.#hospitalOf(i);
    let medical = 0;
    let drugs = 0;
    for (const k of this.touched) {
      const item = world.items[k]!;
      if (!inHealthPlans(item)) continue;
      let gross = this.value[k]!;
      if (item.drug) {
        gross *= this.#netShare(item, true);
        drugs += gross;
      } else {
        gross *= this.#paid(
          item,
          this.#medicareHospital(hospital, item, price) * this.#fees[k]!.medicare,
        );
        if (policy.siteNeutral && item.side === 'hospital')
          gross *= siteNeutralFactor(this.#params.levers, item.id);
        medical += gross;
      }
      this.#gross[k] = gross;
    }
    const free = world.cov.extra[i] === EXTRA.medicaid;
    const medicalShare = free
      ? 0
      : Math.min(C.medicareAdvantageMax, medical * C.medicareAdvantageSharing);
    const drugShare = free ? 0 : Math.min(C.partDMax, drugs * C.partDSharing);
    for (const k of this.touched) {
      const item = world.items[k]!;
      if (!inHealthPlans(item)) continue;
      const gross = this.#gross[k]!;
      if (item.drug && free && !C.medicareDrugPlan) {
        this.#add(k, PAY.medicaid, gross);
        continue;
      }
      const oop = item.drug
        ? drugs > 0
          ? (gross / drugs) * drugShare
          : 0
        : medical > 0
          ? (gross / medical) * medicalShare
          : 0;
      this.#add(k, PAY.oop, oop);
      this.#add(k, PAY.medicare, gross - oop);
    }
  }

  /** Medicaid, CHIP and military coverage: announced prices, little cost sharing. */
  #payProgram(i: number, coverage: number): void {
    const P = this.#params;
    const M = P.markets.publicPrices;
    const { exchange, medicaidParity: parity } = this.policy;
    const local = this.#hospitalOf(i);
    const medicaid = coverage === COV.medicaid;
    const payer = medicaid ? PAY.medicaid : coverage === COV.chip ? PAY.chip : PAY.dod;
    const sharing =
      coverage === COV.military ? P.coverage.militarySharing : P.coverage.medicaidSharing;
    for (const k of this.touched) {
      const item = this.world.items[k]!;
      if (!inHealthPlans(item)) continue;
      let gross: number;
      if (item.drug) {
        const deal = medicaid && item.kind === 'brand' ? P.care.medicaidDrugNet : 1;
        gross = this.#units[k]! * item.drug.list * this.#netShare(item, false) * deal;
      } else {
        const hospital = M.medicaidHospital + M.medicaidSupplement;
        const price = exchange?.programs
          ? this.#medicareHospital(local, item, 1)
          : medicaid
            ? item.side === 'hospital'
              ? Math.max(hospital, parity ? 1 : 0)
              : item.side === 'physician'
                ? parity
                  ? 1
                  : M.medicaidPhysician
                : 1
            : coverage === COV.chip
              ? M.chip
              : M.military;
        gross =
          this.value[k]! *
          this.#paid(item, this.#publicHospital(item, price) * this.#fees[k]!.programs);
      }
      this.#add(k, PAY.oop, gross * sharing);
      this.#add(k, payer, gross * (1 - sharing));
    }
  }

  #payUninsured(i: number): void {
    const P = this.#params;
    const pays = P.coverage.uninsuredPays;
    const h = this.world.pop.household[i]!;
    const physician = this.book.physician[this.world.marketOf[h]! * this.book.insurers]!;
    for (const k of this.touched) {
      const item = this.world.items[k]!;
      if (!inHealthPlans(item)) continue;
      if (item.drug) {
        this.#add(
          k,
          PAY.oop,
          this.#units[k]! *
            item.drug.list *
            pays.drugs *
            (item.kind === 'brand' ? item.drug.net : 1),
        );
        continue;
      }
      const hospital = this.#usual;
      const relative =
        this.#takes(item, hospital, physician) + this.#owedOnTop(item, hospital, physician);
      const price =
        this.value[k]! *
        this.#paid(
          item,
          commercialMultiple(P.levers, item, relative, this.policy) * this.#fees[k]!.private,
        );
      const paid = price * (item.side === 'hospital' ? pays.hospital : pays.physician);
      this.#add(k, PAY.oop, paid);
      this.unpaid[k]! += Math.max(0, this.value[k]! * this.#averageCost - paid);
    }
  }

  /** What one public plan pays: a share of a drug's list price, else a multiple of Medicare's. */
  #planPrice({ drug, kind, side }: Item): number {
    const S = this.policy.singlePayer!;
    if (drug) return drug.net * (kind === 'brand' ? S.brandPrice : 1);
    return side === 'hospital' ? S.hospitalPrice : side === 'physician' ? S.physicianPrice : 1;
  }

  /** One public plan: same price for everyone. Patients pay a small share, or only small bills. */
  #payPublicPlan(i: number): void {
    const S = this.policy.singlePayer!;
    const { bigBills } = this.policy;
    let pool = 0;
    for (const k of this.touched) {
      const item = this.world.items[k]!;
      if (!inHealthPlans(item)) continue;
      const listed = item.drug ? this.#units[k]! * item.drug.list : this.value[k]!;
      const gross = listed * this.#planPrice(item);
      this.#gross[k] = gross;
      this.#pooled[k] =
        item.id === 'primaryVisit' ? gross * (1 - this.#params.coverage.preventiveShare) : gross;
      pool += this.#pooled[k]!;
    }
    let share = S.patientShare;
    if (bigBills) {
      const { coinsurance, deductible, max } = bigBillTerms(bigBills, this.#homeOf(i));
      const first = this.world.pop.households.start[this.world.pop.household[i]!]!;
      const left = Math.max(0, deductible - this.#familyDeductible[first]!);
      const limit = Math.max(0, max - this.#familyPaid[first]!);
      Object.assign(this.bill, { copays: 0, pool, deductible: left, limit, coinsurance });
      const paid = Math.min(limit, sharedOf(this.bill, pool));
      this.#familyDeductible[first]! += Math.min(pool, left);
      this.#familyPaid[first]! += paid;
      share = pool > 0 ? paid / pool : 0;
    }
    for (const k of this.touched) {
      if (!inHealthPlans(this.world.items[k]!)) continue;
      const oop = share * (bigBills ? this.#pooled[k]! : this.#gross[k]!);
      this.#add(k, PAY.oop, oop);
      this.#add(k, PAY.medicare, this.#gross[k]! - oop);
    }
  }
}
