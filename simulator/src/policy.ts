// The levers. A policy is a set of changes to the rules; anything left out stays as it is
// today. Policies can be combined with `combine`.

export interface Policy {
  id: string;
  label: string;
  /** Most a commercial plan may pay a hospital, as a multiple of Medicare. */
  hospitalCap?: number;
  /** Most a commercial plan may pay a physician, as a multiple of Medicare. */
  physicianCap?: number;
  /** Cap on out-of-network hospital prices only. In-network prices then drift toward it. */
  outOfNetworkCap?: number;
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
  /** Medicare pays doctors what private plans have negotiated. */
  medicareBargains?: boolean;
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

/** Merge policies. Later entries win where two set the same lever. */
export function combine(id: string, label: string, ...policies: Policy[]): Policy {
  return Object.assign({}, ...policies, { id, label }) as Policy;
}
