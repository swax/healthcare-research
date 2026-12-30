// The list of policies tried, and one consistent way of scoring them.
//
// Every lever is scored on the same questions: how much total spending changes, which
// households feel it and through which channel, whose income falls, how much care changes,
// and what happens to hospitals. Nothing is ranked by whether it is a good idea.
import { accountsUnder, type Baseline, buildBaseline, type Targets } from './accounts.ts';
import { type Books, booksOf, savingOf, waysToSave } from './basics.ts';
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
import { pricesFor } from './prices.ts';
import {
  amountsOfCare,
  INCOME_BANDS,
  type Outcome,
  paidForCare,
  simulate,
  spendAt,
} from './simulate.ts';
import { COV, PAYERS } from './types.ts';
import type { World } from './world.ts';
import { afterSavings, type Calibration, rolesPrice, SHARED_VISITS } from './year.ts';

export type LeverGroup =
  | 'prices'
  | 'fees'
  | 'simple'
  | 'drugs'
  | 'paperwork'
  | 'lean'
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
/** The lever that combines everything that lets patients or insurers refuse a price. */
export const SAY_NO = 'say-no';
/** Insurance for big bills only: by itself, and together with every repair to the market. */
export const BIG_BILLS = 'big-bills';
export const BIG_MARKET = 'big-bills-market';
/** The same care with less, in a market with every repair. */
export const LEAN_MARKET = 'lean-market';
/** No insurance through a job. Everybody without a public program buys a plan on an exchange. */
export const EXCHANGE = 'exchange';

/** That, and no contracts between insurers and hospitals either. Patients go where they like. */
export const OPEN_MARKET = 'open-market';
/** No contracts either, but each hospital names one price for all its private patients. */
export const ONE_PRICE = 'one-price';

/** Every lever for this country. */
export const leversOf = (study: Study): Lever[] =>
  allLevers(study.base.world.params, neutralHospitalPrice(study), booksOf(study));

/** Without the books of today's providers, the policies that save on them have nothing to save. */
export function allLevers(P: Params, neutralPrice: number, books?: Books): Lever[] {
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
    label: 'Cap private hospital prices at twice Medicare\u2019s',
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
    label: 'Brand-name drug prices halfway to other countries',
    brandPrice: { factor: (1 + brandToPeers) / 2, payers: 'all' },
  };
  const advantage: Policy = {
    id: 'ma-parity',
    label: 'End extra payments to private Medicare plans',
    medicareAdvantageParity: true,
  };
  const lowValue: Policy = {
    id: 'low-value',
    label: 'Stop a quarter of low-value care',
    lowValueCut: 0.25,
  };
  const cap150: Policy = {
    id: 'cap150',
    label: 'Cap private hospital prices at 1.5 times Medicare\u2019s',
    hospitalCap: 1.5,
  };

  // Prices come from the market, but a hospital can no longer name its own if talks fail.
  const usualPrice: Policy = {
    id: 'oon-usual',
    label: 'A hospital without a contract gets the usual price in its state',
    usualPriceFallback: L.outOfNetworkReach,
  };
  const incomeLimit: Policy = {
    id: 'income-limit',
    label: 'Yearly limit of 7.5% of income',
    yearlyLimit: L.incomeLimit,
  };

  // Repairs to the market. None of them sets a price.
  const antitrust: Policy = {
    id: 'antitrust',
    label: 'Break up dominant hospital systems',
    maxSystemShare: 0.3,
  };
  const openContracts: Policy = {
    id: 'open-contracts',
    label: 'Ban contracts that keep insurers from saying no',
    openContracts: {
      hospital: 1 - L.openContracts.hospital * L.openContracts.part,
      physician: 1 - L.openContracts.physician * L.openContracts.part,
    },
  };
  const transparency: Policy = {
    id: 'transparency',
    label: 'Make every price public',
    buyerDependence: L.transparency,
  };
  const careful: Policy = {
    id: 'careful-insurers',
    label: 'Insurers spend employers\u2019 money as carefully as their own',
    carefulInsurers: true,
  };
  const choice: Policy = {
    id: 'workers-choose',
    label: 'Workers choose their own insurer, with their employer\u2019s money',
    workersChoose: L.workersChoose,
  };
  const shopping: Policy = {
    id: 'shop-around',
    label: 'Patients shop for tests and planned surgery',
    shoppedPrice: L.shoppedPrice,
  };
  const moreDoctors: Policy = {
    id: 'more-doctors',
    label: '10% more doctors and nurse practitioners',
    physicianPriceFactor: L.moreDoctors,
  };
  const measured: Policy = {
    id: 'fees-measured',
    label: 'Set doctor fees by measured time, without the AMA\u2019s committee',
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
    label: 'Limit what courts award for malpractice',
    malpracticeReform: true,
  };
  const repairs = [
    antitrust,
    openContracts,
    transparency,
    careful,
    choice,
    shopping,
    moreDoctors,
    measured,
    clinics,
    roles,
    billing,
    advantage,
    taxCap,
    malpractice,
  ];

  const bigBills: Policy = {
    id: BIG_BILLS,
    label: 'Insurance for big bills only',
    bigBills: { ...L.bigBills, overhead: L.bigBillsOverhead },
    billingCost: L.bigBillsBilling,
  };

  // The same care with less.
  const less = books && waysToSave(P, books);
  const allLess: Policy = {
    id: 'lean',
    label: 'The same care with less, in every way at once',
    leaner: less?.all,
  };

  return [
    make(
      'prices',
      'model',
      cap200,
      'No private plan may pay a hospital more than twice what Medicare pays for the same service.',
    ),
    make(
      'prices',
      'model',
      cap150,
      'No private plan may pay a hospital more than one and a half times what Medicare pays for the same service.',
    ),
    make(
      'prices',
      'model',
      {
        id: 'oon-cap',
        label: 'A hospital without a contract gets at most twice Medicare\u2019s price',
        outOfNetworkCap: 2,
      },
      'Hospitals stay free to bargain. But if a hospital and an insurer cannot agree, the hospital can collect only twice what Medicare pays.',
    ),
    make(
      'prices',
      'model',
      usualPrice,
      'If a hospital and an insurer cannot agree, the hospital collects what private plans in its state pay on average today. Medicare\u2019s prices play no part.',
    ),
    make(
      'prices',
      'model',
      {
        id: 'all-payer',
        label: 'Every payer pays hospitals the same price',
        uniformHospitalPrice: neutralPrice,
      },
      'One hospital price for Medicare, Medicaid and private plans, set so hospitals take in the same total as today.',
    ),
    make(
      'prices',
      'model',
      {
        id: 'no-official-prices',
        label: 'No official prices: Medicare pays what private plans pay',
        medicareBargains: 'all',
      },
      'Medicare gives up its price lists. It and the private Medicare plans pay hospitals and doctors today\u2019s market price.',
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
      openContracts,
      'A hospital system may not make an insurer take all of its hospitals or none, or forbid it to send patients to a cheaper place. The size of the effect lies between two official estimates that are far apart.',
    ),
    make(
      'prices',
      'imported',
      transparency,
      'Prices are public and can be compared. The size of the effect is taken from Congress\u2019s budget office (CBO).',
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
      choice,
      'Employers still pay their part, but each worker picks the insurer, as people without employer insurance do. Insurers then have to win over the worker, not the employer. Plans that people buy for themselves pay doctors 7% less than employers\u2019 plans and hospitals 13% to 26% less, partly because fewer of them take such plans. They also cost more to run. Here employers\u2019 plans go most of that way.',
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
        label: 'Cap private doctor fees at 1.25 times Medicare\u2019s',
        physicianCap: 1.25,
      },
      'No private plan may pay a doctor or clinic more than one and a quarter times what Medicare pays for the same service.',
    ),
    make(
      'fees',
      'assumed',
      moreDoctors,
      'More training places for doctors, and wider roles for nurse practitioners.',
    ),
    make(
      'fees',
      'assumed',
      measured,
      'Medicare stops asking a committee of the American Medical Association what each service is worth, and measures the work instead. Visits gain 10%. Procedures, scans and tests lose as many dollars, because the law keeps Medicare\u2019s total the same. Private plans follow most of the way.',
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
        medicareBargains: 'doctors',
      },
      'Medicare gives up its list of fees and pays doctors what private plans have negotiated for the same service.',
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
      'What Americans pay for brand-name drugs moves half the distance to the average of other countries.',
    ),
    make(
      'drugs',
      'model',
      {
        id: 'brand-peers',
        label: 'Brand-name drug prices at the level of other countries',
        brandPrice: { factor: brandToPeers, payers: 'all' },
      },
      'Everyone in the US pays what other countries pay for brand-name drugs.',
    ),
    make(
      'drugs',
      'model',
      {
        id: 'brand-medicare',
        label: 'Medicare bargains for all brand-name drugs',
        brandPrice: { factor: 0.6, payers: 'medicare' },
      },
      'Medicare gets 40% off what it pays today, after rebates, for every brand-name drug. Private plans pay the same as now.',
    ),
    make(
      'paperwork',
      'assumed',
      billing,
      'Every insurer uses the same forms, the same rules and the same way to ask for approval before a treatment. A quarter of the billing work in hospitals and practices goes away. They keep most of what they save, because prices hardly follow what a hospital spends.',
    ),
    make(
      'paperwork',
      'model',
      advantage,
      'Private Medicare plans, also called Medicare Advantage, are paid what the same person would cost in traditional Medicare. Today they get more.',
    ),
    make(
      'lean',
      'imported',
      { id: 'ai-notes', label: 'Software writes the notes', leaner: less?.notes },
      'A program listens to the visit and drafts the note, and nurses get shorter forms. It saves a doctor 13 minutes in eight hours of appointments and a nurse 18 minutes in a 12-hour shift. In the study doctors used the time for more visits and higher bills. Here it becomes fewer paid hours.',
    ),
    make(
      'lean',
      'imported',
      {
        id: 'short-records',
        label: 'Records as short as in other countries',
        leaner: less?.records,
      },
      'Whoever treats patients spends a third less time on records. That is how much less it takes in other countries, with the same software. Records here are longer, probably because they also have to justify the bill.',
    ),
    make(
      'lean',
      'imported',
      {
        id: 'lean-offices',
        label: 'Offices as lean as in the Netherlands',
        leaner: less?.offices,
      },
      'Hospitals in the Netherlands also deal with private insurers that compete. They spend 20% of their costs on administration, against 25% here. The same share of the office work goes in doctors\u2019 offices and everywhere else.',
    ),
    make(
      'lean',
      'imported',
      {
        id: 'fuller-beds',
        label: 'Fuller hospitals: 80% of beds in use, not 65%',
        leaner: less?.beds,
      },
      'The same patients in fewer hospitals. A building, its machines and much of its staff cost the same whether beds are full or empty. It also means longer trips, less room for an epidemic, and fewer hospitals to choose from.',
    ),
    make(
      'lean',
      'imported',
      {
        id: 'focused-surgery',
        label: 'Day surgery in places that do nothing else',
        leaner: less?.surgery,
      },
      'Operations without a night in the hospital take a quarter less time in surgery centers. Here hospitals learn to do them the same way. This counts only the lower cost. The lower price of surgery centers is counted under \u201cSame price in a hospital clinic or an office\u201d.',
    ),
    make(
      'lean',
      'imported',
      {
        id: 'better-buying',
        label: 'Every provider buys supplies as cheaply as the best quarter',
        leaner: less?.buying,
      },
      'Hospitals pay prices for the same item in the same month that are 18% apart. Here everybody pays what the cheapest quarter pays.',
    ),
    make(
      'lean',
      'imported',
      allLess,
      'Shorter records, leaner offices, fuller hospitals, focused surgery and better buying together. Each one saves on what the ones before it have left. A quarter of what providers save reaches payers, as today.',
    ),
    make(
      'use',
      'model',
      { id: 'deductibles', label: 'Raise employer deductibles by half', deductibleFactor: 1.5 },
      'Patients pay more before the plan starts to pay, so they use less care, both needed and unneeded.',
    ),
    make(
      'use',
      'model',
      taxCap,
      'What an employer pays for insurance is not taxed as pay. With a limit on that, employers would offer plans with higher deductibles.',
    ),
    make(
      'use',
      'model',
      incomeLimit,
      'No family with private insurance pays more than 7.5% of its income for care in a year. For low incomes that is less than today\u2019s limits, for high ones more. All families together pay about the same as today.',
    ),
    make(
      'use',
      'model',
      {
        id: 'half-until-limit',
        label: 'Patients pay half of every bill, up to 7.5% of income',
        patientPart: L.halfUntilLimit.part,
        yearlyLimit: L.halfUntilLimit,
      },
      'A proposal of 2007. There is no deductible and no fixed charge. Patients pay half of each bill until they reach the limit, which is 5% of income below twice the poverty line. Below one and a half times that line, care is free.',
    ),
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
      'A healthier population, however it is achieved. The cost of getting there and of longer lives is not counted.',
    ),
    make(
      'use',
      'imported',
      malpractice,
      'Doctors order less care just to be safe in court, and their insurance against lawsuits gets cheaper. The size is taken from Congress\u2019s budget office (CBO).',
    ),
    make(
      'coverage',
      'model',
      { id: 'cover-uninsured', label: 'Cover everyone who is uninsured', coverUninsured: true },
      'Uninsured people get a private plan that leaves them little to pay at the counter. Taxes pay for it.',
    ),
    make(
      'coverage',
      'imported',
      {
        id: EXCHANGE,
        label: 'No insurance through a job: everybody buys a plan on an exchange',
        workersChoose: L.workersChoose,
        coverUninsured: true,
        exchange: { load: L.workersChooseLoad },
      },
      'Employers pay out as wages what insurance costs them today. Everybody who has private insurance, or none, has to buy a plan on an exchange, where all insurers sell under the same rules. They must take everybody. They may ask an older adult for up to three times as much as a young one, but nobody for more because of an illness. The raise is taxed like other pay. That money, with what helps people buy plans today, goes to families whose premium is high for their income. Medicare and Medicaid stay as they are.',
    ),
    make(
      'coverage',
      'model',
      {
        id: 'medicaid-parity',
        label: 'Medicaid pays doctors what Medicare pays',
        medicaidParity: true,
      },
      'Today it pays them less. More doctors may then accept Medicaid, which is not counted here.',
    ),
    make(
      'coverage',
      'model',
      bigBills,
      'Everybody who has private insurance today, or none, gets the same simple plan, paid for by taxes. A family pays its own bills until they reach 10% of what it earns above the poverty line, then 5% of each further bill, and never more than 14.5%. Below the poverty line care is free, and check-ups are free for all. Small bills need no claim. Medicare and Medicaid stay as they are.',
    ),
    make(
      'market',
      'imported',
      combine(REPAIRED, 'Repair the market in every way at once', ...repairs),
      'No hospital system dominates its area or dictates whom an insurer has to take. Prices are public, patients shop, and workers choose their own insurer. There are more doctors, quick clinics and wider roles for nurses. Fees no longer rest on advice from a committee of doctors. Billing follows one set of rules, courts award less for malpractice, and the extra money for private Medicare plans and part of the tax break for insurance end. None of this sets a price, and patents stay as they are. The range lets every repair work as badly, or as well, as studies allow, all at once.',
    ),
    make(
      'market',
      'imported',
      combine(
        SAY_NO,
        'Let buyers say no in every way at once',
        antitrust,
        openContracts,
        transparency,
        careful,
        choice,
        shopping,
        incomeLimit,
        usualPrice,
      ),
      'Only the changes that let somebody refuse a price. No hospital system dominates its area or dictates whom an insurer has to take, and workers choose their own insurer. Prices are public, and patients who pick a more expensive place for care that can be planned pay the difference. Their yearly limit follows their income. If talks fail, the usual price in the state applies. Medicare\u2019s prices play no part.',
    ),
    make(
      'market',
      'assumed',
      {
        id: ONE_PRICE,
        label: 'One price for all patients of a hospital, and no contracts',
        openDoors: {
          planned: L.shoppedPrice,
          urgent: 1,
          other: L.otherWithoutContract,
          onePrice: { most: L.noContract, pull: L.captivePull, travel: L.careTravel },
        },
      },
      'Insurers have no contracts with hospitals and doctors. A plan pays a fixed amount for each service, and its members pay or keep the difference. Each hospital names one price for everybody with private insurance, and no office limits it. After an emergency, when nobody can choose, the plan pays that price. So patients who compare prices protect those who cannot. But their own price falls less, because a hospital that asks for more loses only those who can leave. Medicare and Medicaid stay as they are.',
    ),
    make(
      'market',
      'assumed',
      {
        id: OPEN_MARKET,
        label: 'An open market: any hospital, any state, no insurance through a job',
        openDoors: {
          planned: L.shoppedPrice,
          urgent: 1,
          other: L.otherWithoutContract,
          emergencyRise: L.emergencyRise,
        },
        coverUninsured: true,
        exchange: { load: L.runningFederal },
      },
      'Insurers have no contracts with hospitals and doctors. A plan pays a fixed amount for each service, and its members go where they like, in any state. If a place charges more, they pay the difference. If it charges less, they keep it. In an emergency nobody has to pay more than the usual price in the state. Employers pay out as wages what insurance costs them today. Everybody who has private insurance, or none, buys a plan on one exchange for the whole country, which costs as little to run as the plans for federal workers. Medicare and Medicaid stay as they are.',
    ),
    make(
      'market',
      'imported',
      combine(
        BIG_MARKET,
        'Insurance for big bills only, and every repair to the market',
        // Without employer plans there is no tax break left to limit.
        ...repairs.filter((policy) => policy !== taxCap),
        usualPrice,
        bigBills,
        { id: '', label: '', billingCost: L.bigBillsBilling * L.simplerBilling },
      ),
      'Insurance pays only for big bills, people choose who runs it for them, and the market is repaired in every way. If a hospital and an insurer cannot agree, the usual price in the state applies. That is the only new price set by law. The range lets everything work as badly, or as well, as studies allow, all at once.',
    ),
    make(
      'market',
      'assumed',
      combine(
        LEAN_MARKET,
        'The same care with less, in a repaired market',
        // One set of billing rules is part of leaner offices.
        ...repairs.filter((policy) => policy !== billing),
        allLess,
        { id: '', label: '', passedOn: L.marketPassThrough },
      ),
      'Every repair to the market, and the same care with less. Three quarters of what providers save reaches payers, in place of one quarter. That is what members of private Medicare plans get of an extra dollar where competition is strongest. Nobody has measured it for hospitals. It also takes Medicare and Medicaid to lower what they pay as costs fall. The range lets everything work as badly, or as well, as studies allow, all at once.',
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
      'Everybody is in one plan. Hospitals get what care costs them on average, patients pay little at the counter, and drug prices move partway to those of other countries.',
    ),
    make(
      'package',
      'model',
      combine(
        'moderate',
        'A moderate package of rules',
        cap200,
        siteNeutral,
        billing,
        brandHalf,
        advantage,
        lowValue,
      ),
      'Private hospital prices are capped at twice Medicare\u2019s. Clinics and offices get the same price, billing follows one set of rules, brand-name drug prices move halfway to those of other countries, private Medicare plans get no extra money, and a quarter of low-value care stops.',
    ),
    make(
      'package',
      'model',
      combine(
        'strong',
        'A strong package of rules',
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
      'Private hospital prices are capped at 1.5 times Medicare\u2019s and private doctor fees at 1.1 times. Brand-name drugs cost what other countries pay, and the uninsured are covered. Clinics and offices get the same price, billing follows one set of rules, private Medicare plans get no extra money, and a quarter of low-value care stops.',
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
  /** What providers no longer have to spend for the same care, $. Prices follow only in part. */
  saved: number;
  /**
   * Change in the amount of care that people get, share: what a policy does to patients directly,
   * and what they do when their part of the bill changes.
   */
  care: number;
  /** Why, in a few words that follow "People get more care, ". Empty if it hardly changes. */
  careWhy: string;
  /** The same if hospitals and doctors also did less for less pay, or more for more. */
  careOffered: number;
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

const sum = (list: ArrayLike<number> & Iterable<number>): number => {
  let all = 0;
  for (const x of list) all += x;
  return all;
};

/** Why people get more or less care, where it is not because of their part of the bill. */
const CARE_WHY: Record<string, string> = {
  'quick-clinics': 'because the clinics are so easy to reach',
  [REPAIRED]: 'mostly because quick clinics are so easy to reach',
  [LEAN_MARKET]: 'mostly because quick clinics are so easy to reach',
  'income-limit': 'because families with lower incomes pay less at the counter',
  'low-value': 'all of it care that does not help them',
  moderate: 'because care that does not help them is cut',
  prevention: 'because fewer of them are ill',
  malpractice: 'because doctors order less just to be safe in court',
  'cover-uninsured': 'because the uninsured go to the doctor more often once they are covered',
  [EXCHANGE]: 'because the uninsured go to the doctor more often once they are covered',
  [OPEN_MARKET]: 'because the uninsured go to the doctor more often once they are covered',
  strong: 'mostly because the uninsured are covered',
  'single-payer': 'because everybody is covered and pays little at the counter',
};
/** A smaller change than this is none. The page rounds to a tenth of a percent. */
const HARDLY = 0.0005;
const whyCare = (id: string, care: number): string =>
  Math.abs(care) < HARDLY
    ? ''
    : (CARE_WHY[id] ?? `because their part of the bill ${care > 0 ? 'shrinks' : 'grows'}`);

/**
 * The amount of care, $ at what Medicare pays, if hospitals and doctors did less when they are paid
 * less for it, and more when they are paid more. What a policy saves them, or lets others do, is no
 * loss to them.
 */
function careOffered(study: Study, policy: Policy, outcome: Outcome): number {
  const { world, outcome: before } = study.base;
  const { items, params } = world;
  const { offerResponse, singlePayer } = params.levers;
  const K = items.length;
  /** People without insurance count with those who buy their own, which is what they would get. */
  const joined = (list: Float64Array): Float64Array => {
    const out = list.slice();
    for (let k = 0; k < K; k++) {
      out[COV.nongroup * K + k]! += out[COV.uninsured * K + k]!;
      out[COV.uninsured * K + k] = 0;
    }
    return out;
  };
  const [usual, paidUsual] = [amountsOfCare(world, before), paidForCare(world, before)].map(joined);
  const [amounts, paid] = [amountsOfCare(world, outcome), paidForCare(world, outcome)].map(joined);
  const response = (side: 'hospital' | 'physician'): number => {
    const { needed } = afterSavings(params, policy, side);
    // More doctors share the same work.
    const hands = side === 'physician' ? (policy.physicianPriceFactor ?? 1) : 1;
    let [now, asToday, enough] = [0, 0, 0];
    paid!.forEach((x, at) => {
      const item = items[at % K]!;
      if (item.side !== side || !(usual![at]! > 0)) return;
      // Simple care at cost is done elsewhere, by whoever needs no more for it.
      const same = policy.simpleCare?.[item.id]
        ? x
        : (paidUsual![at]! / usual![at]!) * amounts![at]!;
      const visits = SHARED_VISITS.has(item.id) ? rolesPrice(policy) : 1;
      now += x;
      asToday += same;
      enough += policy.simpleCare?.[item.id] ? x : same * needed * hands * visits;
    });
    const pay = now > asToday ? now / asToday - 1 : Math.min(0, now / enough - 1);
    return Math.min(singlePayer.supplyLimit, offerResponse * pay);
  };
  const by = { hospital: response('hospital'), physician: response('physician') };
  return sum(
    amounts!.map((x, at) => {
      const { side } = items[at % K]!;
      return side === 'hospital' || side === 'physician' ? x * (1 + by[side]) : x;
    }),
  );
}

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
  const flows = buildFlows(base, outcome, accounts, labor, {
    hospitals: { today, now },
    today: study.flows,
  });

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

  const K = world.items.length;
  // Today's private care at today's prices, and the same care at the new prices.
  const price = { hospital: [0, 0], physician: [0, 0] };
  for (let c = 0; c < outcome.value.length / K; c++)
    for (const item of world.items) {
      const at = c * K + item.index;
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
  const paidToday = paidForCare(world, base.outcome);
  paidForCare(world, outcome).forEach((x, at) => (shifts[at % K]! += x - paidToday[at]!));
  const [gained, lost] = [1, -1].map((sign) =>
    shifts.reduce((sum, x) => sum + Math.max(0, sign * x), 0),
  ) as [number, number];

  const careToday = sum(amountsOfCare(world, base.outcome));
  const care = sum(amountsOfCare(world, outcome)) / careToday - 1;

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
      saved: savingOf(study, lever).saved,
      care,
      careWhy: whyCare(policy.id, care),
      careOffered: careOffered(study, policy, outcome) / careToday - 1,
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
