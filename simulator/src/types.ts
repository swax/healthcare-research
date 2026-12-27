// Shared vocabulary: who can be covered by what, who pays, and what is bought.

/** Main coverage. The position in the list is the code stored per person. */
export const COVERAGES = [
  'uninsured',
  'employer',
  'nongroup',
  'medicaid',
  'chip',
  'medicare', // traditional Medicare
  'medicareAdvantage',
  'military',
] as const;
export type Coverage = (typeof COVERAGES)[number];
export const COV: Readonly<Record<Coverage, number>> = {
  uninsured: 0,
  employer: 1,
  nongroup: 2,
  medicaid: 3,
  chip: 4,
  medicare: 5,
  medicareAdvantage: 6,
  military: 7,
};

/** Second coverage held by Medicare members. */
export const EXTRA = { none: 0, medigap: 1, retiree: 2, medicaid: 3 } as const;

/** Columns of the national accounts. */
export const PAYERS = ['oop', 'phi', 'medicare', 'medicaid', 'chip', 'dod', 'va', 'other'] as const;
export type Payer = (typeof PAYERS)[number];
export const PAY: Readonly<Record<Payer, number>> = {
  oop: 0,
  phi: 1,
  medicare: 2,
  medicaid: 3,
  chip: 4,
  dod: 5,
  va: 6,
  other: 7,
};
export const PAYER_LABEL: Readonly<Record<Payer, string>> = {
  oop: 'Out of pocket',
  phi: 'Private insurance',
  medicare: 'Medicare',
  medicaid: 'Medicaid',
  chip: 'CHIP',
  dod: 'Defense',
  va: 'Veterans Affairs',
  other: 'Other payers',
};

/** Rows of the national accounts. */
export const SECTORS = [
  'hospital',
  'physician',
  'otherProf',
  'dental',
  'homeHealth',
  'nursing',
  'otherCare',
  'rx',
  'dme',
  'nondurable',
] as const;
export type Sector = (typeof SECTORS)[number];
export const SECTOR_LABEL: Readonly<Record<Sector, string>> = {
  hospital: 'Hospitals',
  physician: 'Physicians and clinics',
  otherProf: 'Other professionals',
  dental: 'Dentists',
  homeHealth: 'Home health and hospice',
  nursing: 'Nursing homes',
  otherCare: 'Community and personal care',
  rx: 'Retail drugs',
  dme: 'Medical equipment',
  nondurable: 'Over-the-counter products',
};

/** Risk groups: services that rise and fall together with a person's health. */
export const GROUPS = [
  'stay',
  'er',
  'outpatient',
  'infusion',
  'visit',
  'mental',
  'generic',
  'ltss',
  'minor',
] as const;
export type Group = (typeof GROUPS)[number];

/** Chronic conditions. The position is the bit used in a person's condition mask. */
export const CONDITIONS = [
  'hypertension',
  'highCholesterol',
  'obesity',
  'arthritis',
  'depression',
  'diabetes',
  'asthma',
  'heartDisease',
  'cancer',
  'copd',
  'stroke',
  'kidneyDisease',
  'seriousMentalIllness',
  'dementia',
  'disability',
  'activeCancer',
] as const;
export type Condition = (typeof CONDITIONS)[number];
export const bit = (c: Condition): number => 1 << CONDITIONS.indexOf(c);
/** The twelve conditions CDC counts when it reports "two or more chronic conditions". */
export const CDC_TWELVE = CONDITIONS.slice(0, 12).reduce((m, c) => m | bit(c), 0);

/** Position of the last edge that is <= x. */
export function bandOf(edges: readonly number[], x: number): number {
  let k = 0;
  while (k + 1 < edges.length && x >= edges[k + 1]!) k++;
  return k;
}
