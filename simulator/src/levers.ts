// The list of policies tried, and one consistent way of scoring them.
//
// Every lever is scored on the same questions: how much total spending changes, which
// households feel it and through which channel, whose income falls, how much care changes,
// and what happens to hospitals. Nothing is ranked by whether it is a good idea.
import { accountsUnder, type Baseline, buildBaseline, type Targets } from './accounts.ts';
import { QUICK_VISIT } from './care.ts';
import { totalOf, visitCost, visitPrices } from './clinic.ts';
import { balances, buildFlows, type Flow } from './flows.ts';
import {
  hospitalsBelow,
  type HospitalReport,
  hospitalsToday,
  hospitalsUnder,
} from './hospitals.ts';
import { raw } from './load.ts';
import type { Params } from './params.ts';
import { combine, type Policy, TODAY } from './policy.ts';
import { buildPrices } from './prices.ts';
import { INCOME_BANDS, type Outcome, simulate, spendAt } from './simulate.ts';
import { COV, PAYERS } from './types.ts';
import type { World } from './world.ts';
import type { Calibration } from './year.ts';

export type LeverGroup =
  | 'prices'
  | 'fees'
  | 'simple'
  | 'drugs'
  | 'paperwork'
  | 'use'
  | 'coverage'
  | 'market'
  | 'package';

export interface Lever {
  policy: Policy;
  group: LeverGroup;
  /**
   * `model`: the effect emerges from the simulation. `imported`: its size is taken from
   * published work. `assumed`: nobody has measured it, so its size is a guess with a wide range.
   */
  basis: 'model' | 'imported' | 'assumed';
  /** What it does, in one sentence. */
  plain: string;
}

/** A world with today's results, ready to compare policies against. */
export interface Study {
  base: Baseline;
  hospitals: HospitalReport;
  flows: Flow[];
  labor: unknown;
}

export function openStudy(
  world: World,
  targets: Targets,
  labor: unknown,
  calibration?: Calibration,
): Study {
  const base = buildBaseline(world, targets, calibration);
  const hospitals = hospitalsToday(base, pricesFor(world, TODAY), TODAY);
  const flows = buildFlows(base, base.outcome, base.accounts, labor);
  return { base, hospitals, flows, labor };
}

const pricesFor = (world: World, policy: Policy): ReturnType<typeof buildPrices> =>
  buildPrices(
    world.params.markets,
    world.map,
    policy,
    1 - world.params.finance.hospital.medicareMargin,
    world.seed,
  );

/** The hospital price that, paid by everyone, leaves total hospital revenue unchanged. */
export function neutralHospitalPrice(study: Study): number {
  const { world, outcome } = study.base;
  const K = world.items.length;
  const hospital = world.items.filter((x) => x.side === 'hospital').map((x) => x.index);
  let units = 0;
  let money = 0;
  const { spend } = outcome;
  const Q = PAYERS.length;
  for (let x = 0; x < spend.length / Q; x++) {
    if (!hospital.includes(x % K)) continue;
    for (let q = 0; q < Q; q++) money += spend[x * Q + q]!;
  }
  for (let c = 0; c < outcome.value.length / K; c++)
    for (const k of hospital) {
      if (c === COV.uninsured) continue;
      units += outcome.value[c * K + k]!;
    }
  return money / units;
}

const VISITS = ['primaryVisit', 'specialistVisit', 'mentalVisit'];

/**
 * Medicare's doctor fees if visits gained and everything else on the scale lost, with
 * Medicare's own spending unchanged.
 */
function feesTilted(P: Params, up: number): Record<string, number> {
  const scale = Object.entries(P.levers.feeScale);
  const services = P.care.services as Record<string, { medicareSpend: number }>;
  const paid = (visits: boolean): number =>
    scale
      .filter(([id]) => VISITS.includes(id) === visits)
      .reduce((s, [id, onScale]) => s + onScale * services[id]!.medicareSpend, 0);
  const down = (up * paid(true)) / paid(false);
  return Object.fromEntries(
    scale.map(([id, onScale]) => [id, 1 + onScale * (VISITS.includes(id) ? up : -down)]),
  );
}

/**
 * What simple care costs when it is done in the cheapest place that is safe: quick visits and
 * check-ups at the cost of a busy clinic that takes cash, the rest at the cost set by hand.
 */
function simpleAtCost(P: Params): Policy['simpleCare'] {
  const { simpleCare, checkups, quickVisits } = P.levers;
  const { busyDay, jobs } = P.clinic;
  const cost = (minutes: number): number =>
    totalOf(visitCost(P, { who: 'nurse', inUse: busyDay, billed: false }, minutes)) /
    visitPrices(P).medicare;
  return {
    ...simpleCare,
    // Check-ups as a share of the visits that are left once the quick ones have moved.
    primaryVisit: {
      share: checkups / (1 - quickVisits.adult),
      cost: cost(jobs.checkup.minutes),
    },
    [QUICK_VISIT]: { share: 1, cost: cost(jobs.quick.minutes) },
  };
}

/** The lever that combines every repair to the market. */
export const REPAIRED = 'working-market';

export function allLevers(P: Params, neutralPrice: number): Lever[] {
  const L = P.levers;
  const brandToPeers = P.peers.brandDrugPrice;
  const make = (
    group: LeverGroup,
    basis: Lever['basis'],
    policy: Policy,
    plain: string,
  ): Lever => ({ policy, group, basis, plain });

  const cap200: Policy = {
    id: 'cap200',
    label: 'Cap private hospital prices at 2 x Medicare',
    hospitalCap: 2,
  };
  const siteNeutral: Policy = {
    id: 'site-neutral',
    label: 'Same price in a hospital clinic or an office',
    siteNeutral: true,
  };
  const billing: Policy = {
    id: 'simpler-billing',
    label: 'One set of billing rules',
    billingCost: L.simplerBilling,
  };
  const brandHalf: Policy = {
    id: 'brand-halfway',
    label: 'Brand-drug prices halfway to other countries',
    brandPrice: { factor: (1 + brandToPeers) / 2, payers: 'all' },
  };
  const advantage: Policy = {
    id: 'ma-parity',
    label: 'End extra payments to Medicare Advantage plans',
    medicareAdvantageParity: true,
  };
  const lowValue: Policy = {
    id: 'low-value',
    label: 'Stop a quarter of low-value care',
    lowValueCut: 0.25,
  };
  const cap150: Policy = {
    id: 'cap150',
    label: 'Cap private hospital prices at 1.5 x Medicare',
    hospitalCap: 1.5,
  };

  // Repairs to the market. None of them sets a price.
  const antitrust: Policy = {
    id: 'antitrust',
    label: 'Break up dominant hospital systems',
    maxSystemShare: 0.3,
  };
  const transparency: Policy = {
    id: 'transparency',
    label: 'Full price transparency',
    buyerDependence: L.transparency,
  };
  const careful: Policy = {
    id: 'careful-insurers',
    label: 'Insurers spend employers\u2019 money as carefully as their own',
    carefulInsurers: true,
  };
  const shopping: Policy = {
    id: 'shop-around',
    label: 'Patients shop for tests and planned surgery',
    shoppedPrice: L.shoppedPrice,
  };
  const moreDoctors: Policy = {
    id: 'more-doctors',
    label: '10% more clinicians',
    physicianPriceFactor: L.moreDoctors,
  };
  const measured: Policy = {
    id: 'fees-measured',
    label: 'Set doctor fees by measured time, without the AMA committee',
    doctorFees: feesTilted(P, L.visitsUnderpaid),
  };
  const clinics: Policy = {
    id: 'quick-clinics',
    label: 'A quick clinic in every drugstore',
    quickClinics: { price: L.quickPrice, extra: L.quickExtra },
  };
  const roles: Policy = {
    id: 'wider-roles',
    label: 'Nurses and pharmacists take over a quarter of doctors\u2019 visits',
    widerRoles: { share: L.widerRoles, fee: L.widerRolesFee },
  };
  const taxCap: Policy = {
    id: 'tax-cap',
    label: 'Limit the tax break on employer insurance',
    deductibleFactor: L.taxCapDeductible,
  };
  const malpractice: Policy = {
    id: 'malpractice',
    label: 'Malpractice reform',
    malpracticeReform: true,
  };

  return [
    make(
      'prices',
      'model',
      cap200,
      'No private plan may pay a hospital more than twice what Medicare pays for the same service.',
    ),
    make('prices', 'model', cap150, 'The same limit, set at one and a half times Medicare.'),
    make(
      'prices',
      'model',
      {
        id: 'oon-cap',
        label: 'Cap out-of-network hospital prices at 2 x Medicare',
        outOfNetworkCap: 2,
      },
      'Hospitals stay free to negotiate, but a hospital that refuses a contract can collect only twice Medicare.',
    ),
    make(
      'prices',
      'model',
      {
        id: 'all-payer',
        label: 'Every payer pays hospitals the same rate',
        uniformHospitalPrice: neutralPrice,
      },
      'One hospital price for Medicare, Medicaid and private plans, set so hospitals take in the same total as today.',
    ),
    make(
      'prices',
      'model',
      siteNeutral,
      'Services that can safely be done in an office are paid the office price everywhere.',
    ),
    make(
      'prices',
      'model',
      antitrust,
      'No hospital system may hold more than 30% of its local market.',
    ),
    make(
      'prices',
      'imported',
      transparency,
      'Prices are public and comparable. The size of the effect is taken from CBO.',
    ),
    make(
      'prices',
      'imported',
      careful,
      'Most large employers pay the bills themselves and only rent an insurer\u2019s contracts, so a high price costs the insurer nothing. Hospitals get about 8% more under such plans. Here the insurer bargains as hard as if it paid. The size of the gap is taken from a study in Massachusetts.',
    ),
    make(
      'prices',
      'imported',
      shopping,
      'Private plans pay one set price for scans, lab tests and planned procedures. Patients who choose a more expensive place pay the difference, so sellers have to compete. The size of the effect is taken from firms that tried it.',
    ),
    make(
      'fees',
      'model',
      {
        id: 'physician-cap',
        label: 'Cap private physician fees at 1.25 x Medicare',
        physicianCap: 1.25,
      },
      'No private plan may pay a doctor or clinic more than one and a quarter times what Medicare pays for the same service.',
    ),
    make(
      'fees',
      'assumed',
      moreDoctors,
      'More residencies and wider roles for nurse practitioners.',
    ),
    make(
      'fees',
      'assumed',
      measured,
      'Medicare stops asking the AMA\u2019s committee what each service is worth and measures the work instead. Visits gain 10%. Procedures, scans and tests lose as many dollars, because the law keeps Medicare\u2019s total the same. Private plans follow most of the way.',
    ),
    make(
      'fees',
      'assumed',
      {
        id: 'fees-trim',
        label: 'Cut doctor fees that are set too high, and keep the savings',
        doctorFees: Object.fromEntries(
          ['procedures', 'tests'].map((id) => [
            id,
            1 - L.proceduresOverpaid * (L.feeScale as Record<string, number>)[id]!,
          ]),
        ),
      },
      'Medicare pays 10% less for procedures, scans and tests and does not raise other fees in return. Private plans follow most of the way.',
    ),
    make(
      'fees',
      'model',
      {
        id: 'fees-bargain',
        label: 'No official doctor fees: Medicare pays the market price',
        medicareBargains: true,
      },
      'Medicare gives up its fee schedule and pays doctors what private plans have negotiated for the same service.',
    ),
    make(
      'simple',
      'imported',
      clinics,
      'Visits for sore throats, rashes and other simple problems move from doctors\u2019 offices and emergency rooms to walk-in clinics run by nurse practitioners, which cost a third less. Because the clinics are so easy to reach, people also go more often. The size of both effects is taken from published studies.',
    ),
    make(
      'simple',
      'imported',
      roles,
      'Every state lets nurse practitioners, physician assistants and pharmacists treat what they are trained for. They are paid 85% of a doctor\u2019s fee for a visit, as in Medicare today.',
    ),
    make(
      'simple',
      'assumed',
      {
        id: 'simple-at-cost',
        label: 'All simple care at what it has to cost',
        quickClinics: { price: 1, extra: 0 },
        simpleCare: simpleAtCost(P),
      },
      'The most there is to save. Every simple visit, test, scan and small operation is done in the cheapest place that is safe and is paid what it costs there, and nobody uses more of it.',
    ),
    make(
      'drugs',
      'model',
      brandHalf,
      'US brand-drug prices move half the distance to the average of other wealthy countries, for everyone.',
    ),
    make(
      'drugs',
      'model',
      {
        id: 'brand-peers',
        label: 'Brand-drug prices at the level of other countries',
        brandPrice: { factor: brandToPeers, payers: 'all' },
      },
      'Everyone in the US pays what other wealthy countries pay for brand drugs.',
    ),
    make(
      'drugs',
      'model',
      {
        id: 'brand-medicare',
        label: 'Medicare negotiates all brand drugs',
        brandPrice: { factor: 0.6, payers: 'medicare' },
      },
      "Medicare gets 40% off today's net price on every brand drug; private plans pay the same as now.",
    ),
    make(
      'paperwork',
      'assumed',
      billing,
      'Every insurer uses the same claim form, rules and prior-approval process. A quarter of the billing work in hospitals and practices goes away. They keep most of what they save, because prices hardly follow what a hospital spends.',
    ),
    make(
      'paperwork',
      'model',
      advantage,
      'Private Medicare plans are paid what the same person would cost in traditional Medicare.',
    ),
    make(
      'use',
      'model',
      { id: 'deductibles', label: 'Raise employer deductibles by half', deductibleFactor: 1.5 },
      'Patients pay more of the bill, so they use less care, both needed and unneeded.',
    ),
    make('use', 'model', taxCap, 'Employers respond by offering plans with higher deductibles.'),
    make(
      'use',
      'model',
      lowValue,
      'Fewer tests, scans and procedures that do not help the patient.',
    ),
    make(
      'use',
      'model',
      {
        id: 'prevention',
        label: 'A fifth less obesity, diabetes and heart disease',
        prevention: L.preventionReach,
      },
      'A healthier population, however achieved. Ignores the cost of getting there and of longer lives.',
    ),
    make(
      'use',
      'imported',
      malpractice,
      'Less defensive care and lower liability premiums. The size is taken from CBO.',
    ),
    make(
      'coverage',
      'model',
      { id: 'cover-uninsured', label: 'Cover everyone who is uninsured', coverUninsured: true },
      'Uninsured people get a private plan with low cost sharing, paid for by taxes.',
    ),
    make(
      'coverage',
      'model',
      { id: 'medicaid-parity', label: 'Medicaid pays Medicare rates', medicaidParity: true },
      'Raises what Medicaid pays doctors. More of them may then accept it, which is not counted here.',
    ),
    make(
      'market',
      'imported',
      combine(
        REPAIRED,
        'Repair the market in every way at once',
        antitrust,
        transparency,
        careful,
        shopping,
        moreDoctors,
        measured,
        clinics,
        roles,
        billing,
        advantage,
        taxCap,
        malpractice,
      ),
      'No hospital system dominates its area. Prices are public, patients shop, and insurers bargain hard for employers. There are more doctors, quick clinics and wider roles for nurses. Fees no longer rest on advice from a committee of doctors. Billing follows one set of rules, malpractice is reformed, and the extra money for private Medicare plans and part of the tax break for insurance end. No law sets a price, and patents stay as they are. The range lets every repair work as badly, or as well, as studies allow, all at once.',
    ),
    make(
      'market',
      'assumed',
      {
        id: 'perfect-market',
        label: 'A perfect market for private patients',
        hospitalCap: 1 - P.finance.hospital.medicareMargin,
        physicianCap: 1,
      },
      'The most that competition could do. Private plans pay hospitals only what the care costs them, and doctors only what Medicare pays. No study shows a way to get there.',
    ),
    make(
      'package',
      'model',
      {
        id: 'single-payer',
        label: 'One public plan for everyone',
        singlePayer: L.singlePayer,
        billingCost: P.finance.billing.singleRuleShare,
      },
      'One plan, hospital prices at average cost, small cost sharing, drug prices partway to other countries.',
    ),
    make(
      'package',
      'model',
      combine(
        'moderate',
        'A moderate package',
        cap200,
        siteNeutral,
        billing,
        brandHalf,
        advantage,
        lowValue,
      ),
      'The 2x cap, same-price clinics, simpler billing, drug prices halfway to other countries, no extra Medicare Advantage payments, and less low-value care, all at once.',
    ),
    make(
      'package',
      'model',
      combine(
        'strong',
        'A strong package',
        cap150,
        siteNeutral,
        billing,
        {
          id: '',
          label: '',
          brandPrice: { factor: brandToPeers, payers: 'all' },
          physicianCap: 1.1,
          coverUninsured: true,
        },
        advantage,
        lowValue,
      ),
      "The 1.5x cap, a fee cap for doctors, drug prices at other countries' level, everything else in the moderate package, and coverage for the uninsured.",
    ),
  ];
}

export interface LeverResult {
  id: string;
  label: string;
  group: LeverGroup;
  basis: Lever['basis'];
  plain: string;
  /** Change in national health spending, $ per year and share. */
  change: number;
  percent: number;
  /** Change in what households pay, by channel, $. Negative = households keep it. */
  households: Record<string, number>;
  /** Change in income by who receives it, $. */
  incomes: Record<string, number>;
  /** Change in the amount of care delivered, share. */
  care: number;
  /** Money that one kind of care loses and another gains, $. */
  moved: number;
  /** Change in private hospital and physician prices, share. */
  privatePrices: { hospital: number; physician: number };
  hospitals: {
    margin: number;
    unitCost: number;
    /** Change in the number of hospitals that lose more than 5% a year. */
    atRisk: number;
    /** The same if hospitals cut their costs more, or less, than expected. */
    atRiskRange: [low: number, high: number];
  };
}

const HOUSEHOLD_CHANNELS: Record<string, string> = {
  'out of pocket': 'outOfPocket',
  premium: 'ownPremiums',
  'premium taken from pay': 'workerPremiums',
  'pay replaced by premiums': 'lostWages',
  taxes: 'taxes',
};

/** Score one lever. Pass the `outcome` if the same people have already lived under it. */
export function runLever(
  study: Study,
  lever: Lever,
  outcome = simulate(study.base.world, lever.policy, study.base.calibration),
): { result: LeverResult; flows: Flow[]; outcome: Outcome } {
  const { base, hospitals: today, labor } = study;
  const { world } = base;
  const { policy } = lever;
  const accounts = accountsUnder(base, outcome, policy);
  const prices = pricesFor(world, policy);
  const now = hospitalsUnder(base, today, outcome, prices, policy);
  const atRisk = (r: HospitalReport): number =>
    hospitalsBelow(r, world.params.levers.hospitalRisk) -
    hospitalsBelow(today, world.params.levers.hospitalRisk);
  const { lo, hi } = raw.finance.hospital.costFollowsRevenue;
  const range = [lo, hi].map((x) =>
    atRisk(hospitalsUnder(base, today, outcome, prices, { ...policy, costFollowsRevenue: x })),
  );
  const flows = buildFlows(base, outcome, accounts, labor, { hospitals: { today, now } });

  const households: Record<string, number> = {};
  const tally = (list: Flow[], sign: number): void => {
    for (const f of list) {
      if (!f.from.startsWith('people/')) continue;
      const channel = HOUSEHOLD_CHANNELS[f.what] ?? f.what;
      households[channel] = (households[channel] ?? 0) + sign * f.amount;
    }
  };
  tally(flows, 1);
  tally(study.flows, -1);
  const incomes: Record<string, number> = {};
  const ends = (list: Flow[], sign: number): void => {
    for (const b of balances(list, new Set(['end/insurers'])))
      if (b.node.startsWith('end/')) {
        const name = b.node.slice(4);
        incomes[name] = (incomes[name] ?? 0) + sign * b.in;
      }
  };
  ends(flows, 1);
  ends(study.flows, -1);

  let before = 0;
  let after = 0;
  const K = world.items.length;
  // Today's private care at today's prices, and the same care at the new prices.
  const price = { hospital: [0, 0], physician: [0, 0] };
  for (let c = 0; c < outcome.value.length / K; c++)
    for (const item of world.items) {
      const at = c * K + item.index;
      before += base.outcome.value[at]!;
      after += outcome.value[at]!;
      if (
        (c === COV.employer || c === COV.nongroup) &&
        (item.side === 'hospital' || item.side === 'physician')
      ) {
        const p = price[item.side];
        const paid = (o: Outcome): number => {
          let sum = 0;
          for (let b = 0; b < INCOME_BANDS.length; b++)
            for (let q = 0; q < PAYERS.length; q++)
              sum += o.spend[spendAt(world, c, b, item.index, q)]!;
          return sum;
        };
        if (!(outcome.value[at]! > 0)) continue;
        p[0]! += paid(base.outcome);
        p[1]! += (paid(outcome) * base.outcome.value[at]!) / outcome.value[at]!;
      }
    }
  const priceChange = (p: number[]): number => p[1]! / p[0]! - 1;
  const change = accounts.total - base.accounts.total;
  const shifts = world.items.map(() => 0);
  outcome.spend.forEach((x, at) => {
    shifts[Math.floor(at / PAYERS.length) % K]! += x - base.outcome.spend[at]!;
  });
  const [gained, lost] = [1, -1].map((sign) =>
    shifts.reduce((sum, x) => sum + Math.max(0, sign * x), 0),
  ) as [number, number];

  return {
    flows,
    outcome,
    result: {
      id: policy.id,
      label: policy.label,
      group: lever.group,
      basis: lever.basis,
      plain: lever.plain,
      change,
      percent: change / base.accounts.total,
      households,
      incomes,
      care: after / before - 1,
      // Whole dollars, so rounding errors do not count as money changing hands.
      moved: Math.round(Math.min(gained, lost)),
      privatePrices: {
        hospital: priceChange(price.hospital),
        physician: priceChange(price.physician),
      },
      hospitals: {
        margin: now.margin,
        unitCost: now.unitCost / today.unitCost - 1,
        atRisk: atRisk(now),
        atRiskRange: [Math.min(atRisk(now), ...range), Math.max(atRisk(now), ...range)],
      },
    },
  };
}
