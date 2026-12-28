// The levers. A policy is a set of changes to the rules; anything left out stays as it is
// today. Policies can be combined with `combine`.
import type { End } from './flows.ts';
import type { Sector } from './types.ts';

/** What each kind of provider can do without, by who gets the money today. */
export type Leaner = Partial<Record<Sector, Partial<Record<End, number>>>>;

export interface Policy {
  id: string;
  label: string;
  /** Most a commercial plan may pay a hospital, as a multiple of Medicare. */
  hospitalCap?: number;
  /** Most a commercial plan may pay a physician, as a multiple of Medicare. */
  physicianCap?: number;
  /** Cap on out-of-network hospital prices only. In-network prices then drift toward it. */
  outOfNetworkCap?: number;
  /**
   * A hospital without a contract gets what private plans in its state pay on average today.
   * Prices above that move this far toward it.
   */
  usualPriceFallback?: number;
  /**
   * Hospitals may not keep an insurer from sending patients to a cheaper place, or make it take all
   * of their hospitals or none. Private prices change by these factors.
   */
  openContracts?: { hospital: number; physician: number };
  /** Every payer pays hospitals this multiple of Medicare. */
  uniformHospitalPrice?: number;
  /** Same price for the same outpatient service in a hospital or an office. */
  siteNeutral?: boolean;
  /** Largest share of a local market any hospital system may hold. */
  maxSystemShare?: number;
  /** Physician fees change by this factor for private plans (more doctors, wider scope). */
  physicianPriceFactor?: number;
  /**
   * Medicare's fee for a kind of doctor care changes by this factor. Medicaid and military
   * fees are tied to it, and private fees follow in part.
   */
  doctorFees?: Record<string, number>;
  /** Medicare pays doctors, or doctors and hospitals, what private plans have negotiated. */
  medicareBargains?: 'doctors' | 'all';
  /** Private plans pay this fraction of today's price for care that patients can shop for. */
  shoppedPrice?: number;
  /** Buyers' reluctance to walk away changes by this factor (transparency, reference prices). */
  buyerDependence?: number;
  /** Insurers bargain as hard with an employer's money as they do with their own. */
  carefulInsurers?: boolean;

  /** A quick clinic in every drugstore. Visits for simple problems move there. */
  quickClinics?: {
    /** Price of a visit relative to a visit to the doctor. */
    price: number;
    /** Share of the clinics' visits by people who would otherwise have stayed at home. */
    extra: number;
  };
  /** Share of doctor visits that nurses and pharmacists take over, and their pay for a visit
   * relative to a doctor's. */
  widerRoles?: { share: number; fee: number };
  /**
   * By service: the share that is simple, and what simple care has to cost as a multiple of
   * Medicare's price. No payer pays more than that for it.
   */
  simpleCare?: Record<string, { share: number; cost: number }>;

  /** US net price of branded drugs, as a fraction of today's, for the payers listed. */
  brandPrice?: { factor: number; payers: 'medicare' | 'all' };

  /** Fraction of provider billing cost that remains. */
  billingCost?: number;
  /**
   * The same care with less work and fewer things: what each kind of provider no longer has to
   * spend, as shares of all it takes in today, by who gets that money. Billing comes on top.
   */
  leaner?: Leaner;
  /** Share of what providers save that reaches prices. Default: what has been measured. */
  passedOn?: number;
  /** One public plan covers everyone. */
  singlePayer?: {
    /** Hospital and physician prices as multiples of Medicare. */
    hospitalPrice: number;
    physicianPrice: number;
    /** Share of the bill patients pay. */
    patientShare: number;
    /** Overhead as a share of claims. */
    overhead: number;
    /** Branded drug price relative to today's private net price. */
    brandPrice: number;
    /** Cap on growth in use that doctors and hospitals can physically supply. */
    supplyLimit: number;
  };
  /** Uninsured people get a plan like the ones others buy for themselves, paid for by taxes. */
  coverUninsured?: boolean;

  /** Employer-plan deductibles multiplied by this. */
  deductibleFactor?: number;
  /**
   * The most that a family pays in a year under a private plan. Either nothing limits it, or it
   * follows income: a share of it for families above each multiple of the poverty line.
   */
  yearlyLimit?: 'none' | { above: readonly number[]; share: readonly number[] };
  /**
   * Under a private plan patients pay this part of every bill until they reach the yearly limit.
   * There is no deductible and no flat charge.
   */
  patientPart?: number;
  /**
   * Insurance for big bills only. Everybody who has private insurance or none gets the same plan,
   * which taxes pay for. A family pays its own bills until they reach a share of what it earns
   * above the poverty line, and a small part of each bill after that. Together with
   * `singlePayer` it takes in everybody, at that plan's prices.
   */
  bigBills?: {
    /** What a family pays first, and at most, as shares of its income above the poverty line. */
    deductible: number;
    most: number;
    /** Its part of each bill in between. */
    part: number;
    /** What is left of the overhead of the private plans it replaces. */
    overhead: number;
  };
  /** Pay Medicare Advantage plans what traditional Medicare would have spent. */
  medicareAdvantageParity?: boolean;
  /** Medicaid pays physicians and hospitals the full Medicare rate. */
  medicaidParity?: boolean;
  /** Share of low-value care that stops. */
  lowValueCut?: number;
  /** Fraction of new diagnoses avoided, applied to diabetes, obesity, hypertension and heart disease. */
  prevention?: number;
  /** Less care ordered for legal protection, and lower liability premiums. */
  malpracticeReform?: boolean;

  /** Share of a revenue change hospitals absorb by changing their costs. Default from data. */
  costFollowsRevenue?: number;
}

export const TODAY: Policy = { id: 'today', label: 'Today' };

/** Different ways to do the same care with less, taken together. */
export function addUp(...list: Leaner[]): Leaner {
  const out: Leaner = {};
  for (const leaner of list)
    for (const [sector, ends] of Object.entries(leaner) as [Sector, Partial<Record<End, number>>][])
      for (const [end, share] of Object.entries(ends) as [End, number][]) {
        const row = (out[sector] ??= {});
        row[end] = (row[end] ?? 0) + share;
      }
  return out;
}

/**
 * Merge policies. Later entries win where two set the same lever, except that work and things no
 * longer needed add up.
 */
export function combine(id: string, label: string, ...policies: Policy[]): Policy {
  const all = Object.assign({}, ...policies, { id, label }) as Policy;
  const leaner = policies.flatMap((p) => p.leaner ?? []);
  return leaner.length > 1 ? { ...all, leaner: addUp(...leaner) } : all;
}
