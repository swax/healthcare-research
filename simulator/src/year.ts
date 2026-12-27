// One person's year: what care they use, what it is priced at, and who pays each part.
//
// The same code produces the national totals and the "follow one person" trace, so the
// story told about an individual is exactly what was added up for the country.
import { type Item, QUICK_VISIT, useFactors } from './care.ts';
import type { Params } from './params.ts';
import type { Plan } from './plans.ts';
import type { Policy } from './policy.ts';
import { DRAW } from './population.ts';
import {
  buildPrices,
  commercialMultiple,
  hospitalIndex,
  type PriceBook,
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
import { expectedShares, type World } from './world.ts';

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
const RESPONSIVE = new Set(['service', 'generic', 'brand', 'skilled', 'homeHealth']);

/** Long-lasting care a person either gets all year or does not get. */
const YES_OR_NO = new Set(['nursing', 'community', 'homeAide']);

/** Care that can be planned, so that patients could compare prices first. */
export const SHOPPABLE: ReadonlySet<string> = new Set([
  'opSurgery',
  'opTests',
  'procedures',
  'tests',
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

/** Chronic conditions a prevention policy works on. */
const PREVENTABLE: Condition[] = ['obesity', 'diabetes', 'hypertension', 'heartDisease'];

/**
 * What providers have to spend on the same care, and what they charge for it, once a policy saves
 * them billing work or liability premiums. Both are shares of what they take in today.
 */
export function afterSavings(
  P: Params,
  policy: Policy,
  sector: Sector,
): { needed: number; price: number } {
  if (sector === 'rx' || sector === 'dme' || sector === 'nondurable')
    return { needed: 1, price: 1 };
  const B = P.finance.billing;
  const share =
    sector === 'hospital'
      ? B.hospitalShare
      : sector === 'physician'
        ? B.physicianShare
        : B.otherShare;
  const billing = share * (1 - (policy.billingCost ?? 1));
  const premiums = policy.malpracticeReform ? P.levers.malpracticePremiums : 0;
  // A single public plan sets its prices itself. Other payers get back part of what is saved.
  const passed = policy.singlePayer ? 0 : P.levers.adminPassThrough;
  return { needed: 1 - billing - premiums, price: 1 - passed * billing - premiums };
}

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
  #weights: Float64Array;
  #shares: Float32Array;
  #factors = new Float64Array(GROUPS.length);
  #useFactor: Float64Array;
  /** Price change for every payer when providers spend less on billing or liability cover. */
  readonly priceFactor: Float64Array;
  /** Change in the price of each item under a policy that touches fees one service at a time. */
  #fees: { medicare: number; programs: number; private: number }[];
  /** Visits that go to a quick clinic instead, when a policy opens them. */
  #clinics: Clinics | null;
  #rng = new Rng();
  // Working space for sharing out one person's bills.
  #gross: Float64Array;
  #copay: Float64Array;
  #pooled: Float64Array;
  #familyDeductible: Float32Array;
  #familyPaid: Float32Array;
  #defaultPlan: Plan;

  constructor(world: World, policy: Policy, calibration: Calibration) {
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
    this.#familyDeductible = new Float32Array(world.pop.n);
    this.#familyPaid = new Float32Array(world.pop.n);
    this.#averageCost = 1 - P.finance.hospital.medicareMargin;
    this.#weights = sectorWeights(world.items, calibration).total;
    this.book = buildPrices(P.markets, world.map, policy, this.#averageCost, world.seed);
    this.#shares =
      policy.deductibleFactor === undefined
        ? world.patientShare
        : expectedShares(P, world.pop, world.cov, world.plans, policy.deductibleFactor);
    this.#defaultPlan = {
      employer: -1,
      selfInsured: false,
      insurer: 0,
      deductible: P.levers.newCoverage.deductible,
      max: P.levers.newCoverage.max,
      coinsurance: P.levers.newCoverage.coinsurance,
      highDeductible: false,
    };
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
    this.#fees = world.items.map((item) => {
      const fee = policy.doctorFees?.[item.id] ?? 1;
      const onScale = (P.levers.feeScale as Record<string, number>)[item.id] ?? 0;
      const visit =
        (SHARED_VISITS.has(item.id) ? rolesPrice(policy) : 1) *
        (item.id === QUICK_VISIT ? (policy.quickClinics?.price ?? 1) : 1);
      return {
        medicare: visit * fee * (policy.medicareBargains ? 1 + onScale * (item.ratio - 1) : 1),
        programs: visit * fee,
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
    if (policy.singlePayer) this.#rationToSupply(policy.singlePayer.supplyLimit);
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
    return c === COV.uninsured && this.policy.coverUninsured ? COV.nongroup : c;
  }

  #patientShare(i: number): number {
    const S = this.policy.singlePayer;
    if (S) return S.patientShare;
    if (this.policy.coverUninsured && this.world.cov.main[i] === COV.uninsured)
      return this.#params.levers.newCoverage.expectedShare;
    return this.#shares[i]!;
  }

  #setFactors(i: number): void {
    // Under one public plan everyone has the same access as privately insured people today.
    const coverage = this.policy.singlePayer ? COV.employer : this.coverageOf(i);
    const today = this.world.cov.main[i]!;
    useFactors(this.#params.care, coverage, this.#patientShare(i), this.#factors, today);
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
        after += x * this.#factors[item.group]!;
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
        if (RESPONSIVE.has(item.kind)) expected *= this.#factors[item.group]!;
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
    if (this.policy.singlePayer) this.#payPublicPlan();
    else if (coverage === COV.employer || coverage === COV.nongroup) this.#payPrivate(i);
    else if (coverage === COV.medicare) this.#payMedicare(i);
    else if (coverage === COV.medicareAdvantage) this.#payAdvantage(i);
    else if (coverage === COV.uninsured) this.#payUninsured(i);
    else this.#payProgram(coverage);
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

  /** Long-stay, community and small items were already settled. */
  #isMedical(item: Item): boolean {
    return !YES_OR_NO.has(item.kind) && item.kind !== 'simple';
  }

  #payPrivate(i: number): void {
    const { world, policy, book } = this;
    const P = this.#params;
    const C = P.coverage;
    const planIndex = world.plans.of[i]!;
    const plan = planIndex >= 0 ? world.plans.plans[planIndex]! : this.#defaultPlan;
    const holder = planIndex >= 0 ? world.cov.holder[i]! : i;
    const factor = plan.employer >= 0 ? (policy.deductibleFactor ?? 1) : 1;
    const deductible = plan.deductible * factor;
    const max = Math.max(plan.max, deductible);
    const h = world.pop.household[i]!;
    const insurer = world.insurerOf[i]!;
    const hospital =
      book.hospital[hospitalIndex(book, world.hospitalOf[h]!, insurer, plan.selfInsured)]!;
    const physician = book.physician[world.marketOf[h]! * book.insurers + insurer]!;

    let copays = 0;
    let pool = 0;
    for (const k of this.touched) {
      const item = world.items[k]!;
      if (!this.#isMedical(item)) continue;
      const n = this.events[k]!;
      let copay = 0;
      let pooled = 0;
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
        if (plan.highDeductible) pooled = Math.max(gross, policy.brandPrice ? gross : list);
        else copay = Math.min(flat * n, list);
      } else {
        const relative =
          item.side === 'hospital' ? hospital : item.side === 'physician' ? physician : 1;
        gross =
          this.value[k]! *
          this.#paid(
            item,
            commercialMultiple(P.levers, item, relative, policy) * this.#fees[k]!.private,
          );
        const visit = COPAY[item.id];
        if (visit) {
          const free = item.id === 'primaryVisit' ? C.preventiveShare : 0;
          const flat = C.copays[visit];
          if (plan.highDeductible) pooled = gross * (1 - free);
          else copay = Math.min(flat * n, gross) * (1 - free);
        } else if (item.id === 'emergency' && !plan.highDeductible) {
          copay = Math.min(C.copays.emergency * n, gross);
          pooled = (gross - copay) * C.sharedBills;
        } else pooled = gross * (plan.highDeductible ? 1 : C.sharedBills);
      }
      this.#gross[k] = gross;
      this.#copay[k] = copay;
      this.#pooled[k] = pooled;
      copays += copay;
      pool += pooled;
    }

    const dedLeft = Math.min(
      deductible,
      Math.max(0, 2 * deductible - this.#familyDeductible[holder]!),
    );
    const limit = Math.min(max, Math.max(0, 2 * max - this.#familyPaid[holder]!));
    Object.assign(this.bill, { copays, pool, deductible: dedLeft, limit });
    this.bill.coinsurance = plan.coinsurance;
    const shared = sharedOf(this.bill, pool);
    const owed = copays + shared;
    const paid = Math.min(owed, limit);
    this.#familyDeductible[holder]! += Math.min(pool, dedLeft);
    this.#familyPaid[holder]! += paid;
    const scale = owed > 0 ? paid / owed : 0;
    for (const k of this.touched) {
      if (!this.#isMedical(world.items[k]!)) continue;
      const oop = (this.#copay[k]! + (pool > 0 ? (this.#pooled[k]! / pool) * shared : 0)) * scale;
      this.#add(k, PAY.oop, oop);
      this.#add(k, PAY.phi, this.#gross[k]! - oop);
    }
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
    let partB = 0;
    let drugs = 0;
    for (const k of this.touched) {
      const item = world.items[k]!;
      if (!this.#isMedical(item)) continue;
      let gross = this.value[k]!;
      let share = 0; // the member's part, before any second coverage
      if (item.drug) {
        gross *= this.#netShare(item, true);
        drugs += gross;
      } else {
        gross *= this.#paid(item, this.#publicHospital(item, 1) * this.#fees[k]!.medicare);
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
      if (!this.#isMedical(item)) continue;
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
    let medical = 0;
    let drugs = 0;
    for (const k of this.touched) {
      const item = world.items[k]!;
      if (!this.#isMedical(item)) continue;
      let gross = this.value[k]!;
      if (item.drug) {
        gross *= this.#netShare(item, true);
        drugs += gross;
      } else {
        gross *= this.#paid(item, this.#publicHospital(item, price) * this.#fees[k]!.medicare);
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
      if (!this.#isMedical(item)) continue;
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
  #payProgram(coverage: number): void {
    const P = this.#params;
    const M = P.markets.publicPrices;
    const parity = this.policy.medicaidParity;
    const medicaid = coverage === COV.medicaid;
    const payer = medicaid ? PAY.medicaid : coverage === COV.chip ? PAY.chip : PAY.dod;
    const sharing =
      coverage === COV.military ? P.coverage.militarySharing : P.coverage.medicaidSharing;
    for (const k of this.touched) {
      const item = this.world.items[k]!;
      if (!this.#isMedical(item)) continue;
      let gross: number;
      if (item.drug) {
        const deal = medicaid && item.kind === 'brand' ? P.care.medicaidDrugNet : 1;
        gross = this.#units[k]! * item.drug.list * this.#netShare(item, false) * deal;
      } else {
        const hospital = M.medicaidHospital + M.medicaidSupplement;
        const price = medicaid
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
    const market = this.world.marketOf[h]!;
    for (const k of this.touched) {
      const item = this.world.items[k]!;
      if (!this.#isMedical(item)) continue;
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
      const relative =
        item.side === 'physician' ? this.book.physician[market * this.book.insurers]! : 1;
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

  /** One public plan: same price for everyone, small cost sharing. */
  #payPublicPlan(): void {
    const S = this.policy.singlePayer!;
    for (const k of this.touched) {
      const item = this.world.items[k]!;
      if (!this.#isMedical(item)) continue;
      let gross = this.value[k]!;
      if (item.drug)
        gross =
          this.#units[k]! *
          item.drug.list *
          item.drug.net *
          (item.kind === 'brand' ? S.brandPrice : 1);
      else if (item.side === 'hospital') gross *= S.hospitalPrice;
      else if (item.side === 'physician') gross *= S.physicianPrice;
      this.#add(k, PAY.oop, gross * S.patientShare);
      this.#add(k, PAY.medicare, gross * (1 - S.patientShare));
    }
  }
}
