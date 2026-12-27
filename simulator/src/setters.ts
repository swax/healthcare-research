// Who set the price? Every dollar of health spending, sorted by the deal behind it.
//
// The national accounts say who pays, which is a different question. A patient's deductible pays a
// price that the insurer agreed to, and a Medicare member's supplement pays a price that Medicare
// posts. So the money of the simulated people is sorted by who covers them and what they bought:
//
//   posted     a government posts the price, and hospitals and doctors take it or leave it
//   linked     private Medicare plans bargain, but Medicare's price applies when talks fail
//   bargained  private insurers bargain with hospitals, doctors and therapists
//   patent     one company makes the product and nobody else may: brand drugs
//   compared   buyers see a price and can go elsewhere: dentists, generics, drugstore goods,
//              glasses, and home care and nursing homes that people pay for themselves
//   insurance  what it costs to run insurers and programs
//   other      public health, research, buildings, gifts, and small programs that nobody in the
//              model is in, such as workers' compensation
import type { Baseline } from './accounts.ts';
import { INCOME_BANDS, spendAt } from './simulate.ts';
import { COV, COVERAGES, PAY, PAYERS, SECTORS } from './types.ts';
import { sectorWeights } from './year.ts';

export const SETTERS = [
  'posted',
  'bargained',
  'compared',
  'patent',
  'linked',
  'insurance',
  'other',
] as const;
export type Setter = (typeof SETTERS)[number];

export const SETTER_LABEL: Readonly<Record<Setter, string>> = {
  posted: 'A government posts it',
  bargained: 'An insurer bargains for it',
  compared: 'Buyers can compare and go elsewhere',
  patent: 'Only one company may sell it',
  linked: 'An insurer bargains, with Medicare\u2019s price to fall back on',
  insurance: 'Running the insurance',
  other: 'Everything else',
};

export interface Settled {
  /** $ by who set the price. Together they are all health spending. */
  amounts: Record<Setter, number>;
  /** The part of each that pays doctors for services on the list the AMA's committee advises on. */
  onList: Record<Setter, number>;
}

const PUBLIC: ReadonlySet<number> = new Set([
  PAY.medicare,
  PAY.medicaid,
  PAY.chip,
  PAY.dod,
  PAY.va,
]);
/** Drugs that a hospital or a clinic gives and bills for. */
const INFUSED: ReadonlySet<string> = new Set(['opDrugs', 'clinicInfusions']);
/** Medicare pays clinics the average price that a drug's maker gets, plus 6%. */
const CLINIC_MARKUP = 1.06;
/**
 * The part of the money for hospital or doctor care that goes to the maker of an infused drug, who
 * sets most of its price, whoever bills for it. `value` is what Medicare would pay.
 */
export const makersPart = (item: string, money: number, value: number): number =>
  INFUSED.has(item) ? Math.min(money, value) / CLINIC_MARKUP : 0;

const zeros = (): Record<Setter, number> =>
  Object.fromEntries(SETTERS.map((s) => [s, 0])) as Record<Setter, number>;

export function whoSets({ world, outcome, calibration, fit, accounts }: Baseline): Settled {
  const amounts = zeros();
  const onList = zeros();
  const K = world.items.length;
  const Q = PAYERS.length;
  const S = SECTORS.length;
  const { split } = sectorWeights(world.items, calibration);
  const { feeScale } = world.params.levers;

  /** Who sets what the people with some coverage pay hospitals and doctors. */
  const deal = (coverage: number): 'posted' | 'linked' | 'bargained' =>
    coverage === COV.medicareAdvantage
      ? 'linked'
      : coverage === COV.employer || coverage === COV.nongroup || coverage === COV.uninsured
        ? 'bargained'
        : 'posted';

  for (let c = 0; c < COVERAGES.length; c++)
    for (const item of world.items)
      for (let s = 0; s < S; s++) {
        const share = split[(c * K + item.index) * S + s]!;
        if (share === 0) continue;
        let money = 0;
        let byPublic = 0;
        for (let q = 0; q < Q; q++) {
          let paid = 0;
          for (let b = 0; b < INCOME_BANDS.length; b++)
            paid += outcome.spend[spendAt(world, c, b, item.index, q)]!;
          paid *= share * fit[s * Q + q]!;
          money += paid;
          if (PUBLIC.has(q)) byPublic += paid;
        }
        if (item.side === 'drug') amounts[item.kind === 'generic' ? 'compared' : 'patent'] += money;
        else if (item.side === 'hospital' || item.side === 'physician') {
          const maker = makersPart(item.id, money, outcome.value[c * K + item.index]! * share);
          amounts.patent += maker;
          amounts[deal(c)] += money - maker;
          const listed = (feeScale as Record<string, number>)[item.id] ?? 0;
          onList[deal(c)] += listed * money;
        } else {
          // Programs post a price for these too. Everyone else pays what the seller asks.
          amounts.posted += byPublic;
          amounts.compared += money - byPublic;
        }
      }

  // Money that no simulated person generates.
  accounts.notSimulated.forEach((x, at) => {
    const payer = at % Q;
    amounts[payer === PAY.other ? 'other' : PUBLIC.has(payer) ? 'posted' : 'compared'] += x;
  });
  const { overhead, governmentAdmin, publicHealth, investment } = accounts;
  amounts.insurance +=
    overhead.private + overhead.medicare + overhead.medicaid + overhead.other + governmentAdmin;
  amounts.other += publicHealth + investment;
  return { amounts, onList };
}

/**
 * The same thing bought in both years, by who sets its price. The names are those of the
 * comparisons in then.ts. The label says who sets the price, because that is the point.
 */
export const SAME_THING: readonly { id: string; setter: Setter; label: string }[] = [
  { id: 'genericPrice', setter: 'compared', label: 'A generic drug, many makers' },
  { id: 'visitMedicare', setter: 'posted', label: 'A doctor visit, Medicare posts the price' },
  { id: 'visitJob', setter: 'bargained', label: 'A doctor visit, an insurer bargains' },
  { id: 'stayMedicare', setter: 'posted', label: 'A hospital stay, Medicare posts the price' },
  { id: 'dentalPrice', setter: 'compared', label: 'A dental visit, patients can compare' },
  { id: 'stayJob', setter: 'bargained', label: 'A hospital stay, an insurer bargains' },
  { id: 'brand', setter: 'patent', label: 'A brand-name drug, one maker' },
];
