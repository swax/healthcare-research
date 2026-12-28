// Plain-language names for every box in the money network.

/** Short name for a box on the map, and a longer one that explains it. */
export type Label = readonly [short: string, long: string];

const LABELS: Record<string, Label> = {
  'people/uninsured': ['Uninsured', 'People without insurance'],
  'people/employer': ['Employer plan', 'People with an employer plan'],
  'people/nongroup': ['Own plan', 'People who buy their own plan'],
  'people/medicaid': ['Medicaid', 'People on Medicaid'],
  'people/chip': ['CHIP', 'Children on CHIP'],
  'people/medicare': ['Medicare', 'People on traditional Medicare'],
  'people/medicareAdvantage': ['Private Medicare', 'People on Medicare Advantage'],
  'people/military': ['Military', 'Military families'],
  elsewhere: ['Other income', 'Gifts, investments and other business'],

  employers: ['Employers', 'Employers, paying with money that would otherwise be wages'],
  'government/federal': ['Federal taxes', 'Federal taxes'],
  'government/state': ['State taxes', 'State and local taxes'],

  'payer/private': ['Private insurers', 'Private insurance companies'],
  'payer/medicare': ['Medicare', 'Medicare, including its private plans'],
  'payer/medicare/traditional': ['Traditional', 'Traditional Medicare, run by the government'],
  'payer/medicare/advantage': ['Private plans', 'Medicare Advantage, run by private insurers'],
  'payer/medicare/public': ['Public plan', 'One public plan for everyone'],
  'payer/medicaid': ['Medicaid', 'Medicaid and CHIP'],
  'payer/medicaid/medicaid': ['Medicaid', 'Medicaid'],
  'payer/medicaid/chip': ['CHIP', "Children's Health Insurance Program"],
  'payer/military': ['Military, VA', 'Defense and Veterans Affairs'],
  'payer/military/dod': ['Defense', 'Defense health program'],
  'payer/military/va': ['VA', 'Veterans Affairs'],
  'payer/other': [
    'Other programs',
    "Workers' compensation, school clinics, state and local programs",
  ],
  'payer/publicHealth': ['Public health', 'Public health budgets'],
  'payer/investment': ['Investment', 'Budgets for research and construction'],

  'provider/hospital': ['Hospitals', 'Hospitals'],
  'provider/hospital/inpatient': [
    'Hospital stays',
    'Hospital stays (medical, surgical, psychiatric)',
  ],
  'provider/hospital/emergency': ['Emergency', 'Emergency visits'],
  'provider/hospital/opSurgery': ['Day surgery', 'Outpatient surgery at a hospital'],
  'provider/hospital/opTests': [
    'Outpatient tests',
    'Outpatient imaging, lab work, clinics and therapy',
  ],
  'provider/hospital/opDrugs': ['Infused drugs', 'Drugs infused at a hospital clinic'],
  'provider/hospital/birth': ['Childbirth', 'Childbirth stays'],
  'provider/hospital/newborn': ['Newborns', 'Newborn stays'],
  'provider/physician': ['Doctors, clinics', "Doctors' offices, clinics and labs"],
  'provider/physician/primaryVisit': [
    'Primary care',
    'Primary-care, urgent-care and nurse-practitioner visits',
  ],
  'provider/physician/specialistVisit': [
    'Specialists',
    'Specialist, emergency and hospital physician visits',
  ],
  'provider/physician/mentalVisit': ['Mental health', 'Mental-health visits'],
  'provider/physician/procedures': ['Procedures', 'Surgeons, anesthesia and other procedures'],
  'provider/physician/tests': ['Tests, imaging', 'Office and independent-lab imaging and tests'],
  'provider/physician/clinicInfusions': [
    'Office infusions',
    'Drugs and dialysis given in an office or clinic',
  ],
  'provider/physician/opSurgery': ['Surgery centers', 'Independent surgery centers'],
  'provider/physician/opTests': ['Test centers', 'Independent test centers'],
  'provider/clinics': ['Quick clinics', 'Quick clinics in stores'],
  'provider/drugs': ['Prescriptions', 'Prescription drugs from a pharmacy'],
  'provider/drugs/generic': ['Generics', 'Generic drugs'],
  'provider/drugs/glp1': ['GLP-1 drugs', 'GLP-1 drugs for diabetes and weight loss'],
  'provider/drugs/immunology': [
    'Immune drugs',
    'Biologics for arthritis, psoriasis and bowel disease',
  ],
  'provider/drugs/oncology': ['Cancer pills', 'Cancer pills'],
  'provider/drugs/antiviral': ['HIV, antivirals', 'HIV and other branded anti-infectives'],
  'provider/drugs/cns': ['Brain, mood', 'Branded psychiatric and neurological drugs'],
  'provider/drugs/respiratory': ['Inhalers', 'Branded inhalers'],
  'provider/drugs/hormones': ['Hormones', 'Branded hormones and contraceptives'],
  'provider/drugs/insulin': ['Insulin', 'Insulin'],
  'provider/drugs/cardio': ['Heart drugs', 'Branded heart drugs and blood thinners'],
  'provider/drugs/otherBrand': ['Other brands', 'All other branded drugs'],
  'provider/longTerm': ['Long-term care', 'Nursing homes, home health and community care'],
  'provider/longTerm/nursing': ['Nursing homes', 'Nursing homes'],
  'provider/longTerm/homeHealth': ['Home health', 'Home health and hospice'],
  'provider/longTerm/otherCare': ['Community care', 'Home and community programs, ambulances'],
  'provider/other': [
    'Dental, other',
    'Dentists, therapists, equipment and over-the-counter products',
  ],
  'provider/other/dental': ['Dentists', 'Dentists'],
  'provider/other/otherProf': [
    'Therapists',
    'Therapists, optometrists, podiatrists and similar professionals',
  ],
  'provider/other/dme': ['Equipment', 'Glasses, hearing aids, wheelchairs, oxygen'],
  'provider/other/nondurable': ['Drugstore items', 'Over-the-counter medicines and supplies'],
  'provider/publicHealth': ['Public health', 'Public health departments'],
  'provider/investment': ['Investment', 'Research labs and construction'],

  'end/doctors': ['Doctors', 'Doctors and dentists'],
  'end/nurses': ['Nurses', 'Nurses'],
  'end/caregivers': ['Aides, techs', 'Other clinical staff and aides'],
  'end/office': ['Office staff', 'Office and billing staff'],
  'end/support': ['Support, labs', 'Support staff, public health and research'],
  'end/drugCompanies': ['Drug makers', 'Drug makers'],
  'end/suppliers': ['Suppliers', 'Suppliers and pharmacies'],
  'end/buildings': ['Buildings', 'Buildings, equipment and interest'],
  'end/owners': ['Surplus', 'Surplus of providers and drug middlemen'],
  'end/insurers': ['Insurer costs', 'Insurers and program administration'],
  'end/insurers/running': ['Running costs', 'Insurer and program running costs'],
  'end/insurers/profit': ['Insurer profit', 'Insurer profit'],
  'end/untraced': ["Can't trace", 'Purchased services we cannot trace'],
};

const INSURER: Record<string, Label> = {
  blue: ['Blue Cross plans', 'Blue Cross Blue Shield plans, including Elevance and HCSC'],
  united: ['UnitedHealthcare', 'UnitedHealthcare'],
  aetna: ['CVS Aetna', 'CVS Aetna'],
  cigna: ['Cigna', 'Cigna'],
  kaiser: ['Kaiser', 'Kaiser Permanente'],
  regional: ['Other insurers', 'Regional and other insurers'],
};
/** Names that were different in 1999. */
const THEN: Record<string, Label> = {
  'people/medicareAdvantage': ['Medicare HMOs', 'People in Medicare HMOs'],
  'payer/medicare/advantage': ['HMOs', 'Medicare HMOs, run by private insurers'],
};
const INSURER_THEN: Record<string, Label> = {
  ...INSURER,
  blue: ['Blue Cross plans', 'Blue Cross Blue Shield plans'],
  aetna: ['Aetna', 'Aetna'],
};
const FUNDED: Record<string, Label> = {
  selfInsured: ['Self-insured', 'employer pays the claims itself'],
  insured: ['Fully insured', 'employer buys coverage'],
  nongroup: ['Own plans', 'people buy it themselves'],
  supplement: ['Supplements', 'Medicare supplements, retiree and dental cover'],
};
/** Income groups, as in INCOME_BANDS. */
export const BAND: readonly Label[] = [
  ['Below poverty', 'below the poverty line'],
  ['1-2x poverty', '1 to 2 times the poverty line'],
  ['2-4x poverty', '2 to 4 times the poverty line'],
  ['4-6x poverty', '4 to 6 times the poverty line'],
  ['Over 6x poverty', 'above 6 times the poverty line'],
];

export function labelOf(path: string, year = 2023): Label {
  const known = (year === 1999 && THEN[path]) || LABELS[path];
  if (known) return known;
  const insurer = year === 1999 ? INSURER_THEN : INSURER;
  const parts = path.split('/');
  const last = parts[parts.length - 1]!;
  const parent = parts.slice(0, -1).join('/');
  if (last === 'rest')
    return ['Not simulated', `${labelOf(parent, year)[1]}: money the model does not simulate`];
  if (parts[0] === 'people') {
    const [short, long] = BAND[Number(last)]!;
    return [short, `${labelOf(parent, year)[1]}, income ${long}`];
  }
  if (insurer[last])
    return parts.length === 3 || parts[1] === 'medicare' ? insurer[last] : [last, last];
  if (FUNDED[last]) {
    const [short, long] = FUNDED[last];
    return [short, `${insurer[parts[2]!]![1]}: ${long}`];
  }
  throw new Error(`no label for ${path}`);
}
