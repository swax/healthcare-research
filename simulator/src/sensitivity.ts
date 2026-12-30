// How sure are the lever results? Each uncertain assumption is moved to the ends of its range,
// one at a time, and every lever is run again. The span of answers is the range reported.
import type { Flow } from './flows.ts';
import {
  BIG_BILLS,
  BIG_MARKET,
  EXCHANGE,
  LEAN_MARKET,
  type LeverResult,
  leversOf,
  ONE_PRICE,
  OPEN_MARKET,
  REPAIRED,
  runLever,
  SAY_NO,
} from './levers.ts';
import { raw } from './load.ts';
import type { Params } from './params.ts';
import { newStudy, scalePhysicianMultiple, setHospitalMultiple } from './study.ts';
import { type CareChange, careUnder } from './town.ts';

const PRICE_LEVERS = [
  'cap200',
  'cap150',
  'oon-cap',
  'oon-usual',
  'all-payer',
  'no-official-prices',
  'site-neutral',
  'antitrust',
  'open-contracts',
  'transparency',
  'careful-insurers',
  'workers-choose',
  'shop-around',
];

const FEES = ['physician-cap', 'more-doctors', 'fees-measured', 'fees-trim', 'fees-bargain'];
const SIMPLE = ['quick-clinics', 'wider-roles', 'simple-at-cost'];
const DRUGS = ['brand-halfway', 'brand-peers', 'brand-medicare'];
const MARKET = [
  REPAIRED,
  SAY_NO,
  BIG_MARKET,
  LEAN_MARKET,
  ONE_PRICE,
  OPEN_MARKET,
  'perfect-market',
];
/** Levers that let providers do the same care with less. */
const LEAN = [
  'ai-notes',
  'short-records',
  'lean-offices',
  'fuller-beds',
  'focused-surgery',
  'better-buying',
  'lean',
];
/** Levers that change what patients pay. */
const TERMS = ['deductibles', 'tax-cap', 'income-limit', 'half-until-limit', BIG_BILLS];

/** Assumptions about today's system. Changing one means rebuilding the country. */
export const STRUCTURAL = {
  hospitalMultiple: {
    levers: [
      ...PRICE_LEVERS,
      'quick-clinics',
      'simple-at-cost',
      'cover-uninsured',
      EXCHANGE,
      BIG_BILLS,
      ...MARKET,
      'single-payer',
      'moderate',
      'strong',
    ],
    label: 'How much more private plans pay hospitals than Medicare does',
    range: [raw.markets.bargaining.hospitalMultiple.lo, raw.markets.bargaining.hospitalMultiple.hi],
    set: setHospitalMultiple,
  },
  physicianMultiple: {
    levers: [
      'physician-cap',
      'fees-bargain',
      'no-official-prices',
      ...SIMPLE,
      'cover-uninsured',
      EXCHANGE,
      BIG_BILLS,
      ...MARKET,
      'single-payer',
      'strong',
    ],
    label: 'How much more private plans pay doctors than Medicare does',
    range: raw.markets.physicianMultipleRange.v,
    set: scalePhysicianMultiple,
  },
  priceSensitivity: {
    levers: [
      ...PRICE_LEVERS,
      ...FEES,
      ...SIMPLE,
      ...DRUGS,
      ...TERMS,
      'cover-uninsured',
      EXCHANGE,
      ...MARKET,
      'single-payer',
      'moderate',
      'strong',
    ],
    label: 'How strongly patients cut back when they pay more',
    range: [raw.care.priceSensitivity.lo, raw.care.priceSensitivity.hi],
    set: (P: Params, x: number): void => void (P.care.priceSensitivity = x),
  },
  beyondTested: {
    levers: [...TERMS, BIG_MARKET],
    label: 'How fast patients cut back once they pay most of the bill',
    range: [raw.care.beyondTested.lo, raw.care.beyondTested.hi],
    set: (P: Params, x: number): void => void (P.care.beyondTested.slower = x),
  },
  concentrationSlope: {
    levers: ['antitrust'],
    label: 'How much local market share raises prices',
    most: 1,
    range: [
      raw.markets.bargaining.concentrationSlope.lo,
      raw.markets.bargaining.concentrationSlope.hi,
    ],
    set: (P: Params, x: number): void => void (P.markets.bargaining.concentrationSlope = x),
  },
  selfInsuredPenalty: {
    levers: ['careful-insurers', 'workers-choose', EXCHANGE],
    label: 'How much more hospitals get when the employer pays the bills',
    most: 1,
    range: [
      raw.markets.bargaining.selfInsuredPenalty.lo,
      raw.markets.bargaining.selfInsuredPenalty.hi,
    ],
    set: (P: Params, x: number): void => void (P.markets.bargaining.selfInsuredPenalty = x),
  },
} as const;
export type Structural = keyof typeof STRUCTURAL;

interface Knob {
  label: string;
  range: readonly number[];
  set: (P: Params, x: number) => void;
  /**
   * For assumptions about how well a repair of the market works: the end of the range, first or
   * second, at which it saves most.
   */
  most?: 0 | 1;
}

/**
 * Assumptions that only matter once a lever is pulled, with the levers they affect.
 * `booksOnly`: people do and pay the same, so there is no need to run them again.
 */
const KNOBS: { levers: 'all' | string[]; booksOnly?: true; knob: Knob }[] = [
  {
    levers: 'all',
    booksOnly: true,
    knob: {
      label: 'How far insurers\u2019 own costs shrink along with the bills they pay',
      range: [
        raw.finance.insurer.overheadFollowsClaims.lo,
        raw.finance.insurer.overheadFollowsClaims.hi,
      ],
      set: (P, x) => void (P.finance.insurer.overheadFollowsClaims = x),
    },
  },
  {
    levers: ['oon-cap', 'oon-usual'],
    knob: {
      label: 'How strongly a price for when talks fail pulls the other prices along',
      most: 1,
      range: [raw.levers.outOfNetworkReach.lo, raw.levers.outOfNetworkReach.hi],
      set: (P, x) => void (P.levers.outOfNetworkReach = x),
    },
  },
  {
    levers: ['open-contracts'],
    knob: {
      label: 'Which of the two official estimates is right',
      most: 1,
      range: [raw.levers.openContracts.lo, raw.levers.openContracts.hi],
      set: (P, x) => void (P.levers.openContracts.part = x),
    },
  },
  {
    levers: TERMS,
    knob: {
      label: 'Whether prices fall when patients keep more of a saving',
      most: 1,
      range: [raw.levers.priceResponse.lo, raw.levers.priceResponse.hi],
      set: (P, x) => void (P.levers.priceResponse.perPoint = x),
    },
  },
  {
    levers: ['site-neutral', 'moderate', 'strong'],
    knob: {
      label: 'Savings when care is paid at the office price',
      range: [raw.levers.siteNeutral.lo, raw.levers.siteNeutral.hi],
      set: (P, x) => {
        const s = P.levers.siteNeutral as Record<string, number>;
        for (const key of Object.keys(s)) s[key] = 1 - (1 - s[key]!) * x;
      },
    },
  },
  {
    levers: [BIG_BILLS],
    knob: {
      label: 'How much overhead is left when insurers pay only big bills',
      most: 0,
      range: [raw.levers.bigBillsOverhead.lo, raw.levers.bigBillsOverhead.hi],
      set: (P, x) => void (P.levers.bigBillsOverhead = x),
    },
  },
  {
    levers: [BIG_BILLS],
    knob: {
      label: 'How much billing work is left when small bills need no claim',
      most: 0,
      range: [raw.levers.bigBillsBilling.lo, raw.levers.bigBillsBilling.hi],
      set: (P, x) => void (P.levers.bigBillsBilling = x),
    },
  },
  {
    levers: ['cover-uninsured', EXCHANGE, OPEN_MARKET, BIG_BILLS, 'single-payer', 'strong'],
    knob: {
      label: 'How much emergency and hospital use changes when coverage does',
      range: [raw.care.extraUseStays.lo, raw.care.extraUseStays.hi],
      set: (P, x) => void (P.care.extraUseStays = x),
    },
  },
  {
    levers: ['transparency'],
    knob: {
      label: 'How far prices fall once everybody can see them',
      most: 0,
      range: [raw.levers.transparency.lo, raw.levers.transparency.hi],
      set: (P, x) => void (P.levers.transparency = x),
    },
  },
  {
    levers: ['workers-choose', EXCHANGE],
    knob: {
      label: 'How far prices fall once workers pick the insurer',
      most: 1,
      range: [raw.levers.workersChoose.lo, raw.levers.workersChoose.hi],
      set: (P, x) => void (P.levers.workersChoose = x),
    },
  },
  {
    levers: ['workers-choose', EXCHANGE],
    knob: {
      label: 'What it costs to run plans that workers pick',
      most: 0,
      range: [raw.levers.workersChooseLoad.lo, raw.levers.workersChooseLoad.hi],
      set: (P, x) => void (P.levers.workersChooseLoad = x),
    },
  },
  {
    levers: [ONE_PRICE],
    knob: {
      label: 'The most a hospital can get once insurers have no contracts',
      most: 0,
      range: [raw.levers.noContract.lo, raw.levers.noContract.hi],
      set: (P, x) => void (P.levers.noContract = x),
    },
  },
  {
    levers: [ONE_PRICE],
    knob: {
      label: 'How far hospitals raise their one price because some patients cannot choose',
      most: 0,
      range: [raw.levers.captivePull.lo, raw.levers.captivePull.hi],
      set: (P, x) => void (P.levers.captivePull = x),
    },
  },
  {
    levers: [ONE_PRICE, OPEN_MARKET],
    knob: {
      label: 'What visits and births cost if insurers have no contracts',
      most: 0,
      range: [raw.levers.otherWithoutContract.lo, raw.levers.otherWithoutContract.hi],
      set: (P, x) => void (P.levers.otherWithoutContract = x),
    },
  },
  {
    levers: [OPEN_MARKET],
    knob: {
      label: 'How far cheaper hospitals raise their price in an emergency to what the law allows',
      most: 0,
      range: [raw.levers.emergencyRise.lo, raw.levers.emergencyRise.hi],
      set: (P, x) => void (P.levers.emergencyRise = x),
    },
  },
  {
    levers: [ONE_PRICE, OPEN_MARKET],
    knob: {
      label: 'How many hospital stays are emergencies',
      most: 0,
      range: [raw.markets.refuse.emergencyStays.lo, raw.markets.refuse.emergencyStays.hi],
      set: (P, x) => void (P.markets.refuse.emergencyStays = x),
    },
  },
  {
    levers: [OPEN_MARKET],
    knob: {
      label: 'What it costs to run plans on one exchange for the whole country',
      most: 0,
      range: [raw.levers.runningFederal.lo, raw.levers.runningFederal.hi],
      set: (P, x) => void (P.levers.runningFederal = x),
    },
  },
  {
    levers: ['shop-around', ONE_PRICE, OPEN_MARKET],
    knob: {
      label: 'How far prices fall when patients compare them',
      most: 0,
      range: [raw.levers.shoppedPrice.lo, raw.levers.shoppedPrice.hi],
      set: (P, x) => void (P.levers.shoppedPrice = x),
    },
  },
  {
    levers: ['fees-measured'],
    knob: {
      label: 'How far visits are underpaid today',
      range: [raw.levers.visitsUnderpaid.lo, raw.levers.visitsUnderpaid.hi],
      set: (P, x) => void (P.levers.visitsUnderpaid = x),
    },
  },
  {
    levers: ['fees-trim'],
    knob: {
      label: 'How far procedures, scans and tests are overpaid today',
      range: [raw.levers.proceduresOverpaid.lo, raw.levers.proceduresOverpaid.hi],
      set: (P, x) => void (P.levers.proceduresOverpaid = x),
    },
  },
  {
    levers: ['fees-measured', 'fees-trim'],
    knob: {
      label: 'How closely private fees follow Medicare\u2019s',
      range: [raw.levers.feeFollow.lo, raw.levers.feeFollow.hi],
      set: (P, x) => void (P.levers.feeFollow = x),
    },
  },
  {
    levers: ['fees-measured', 'fees-trim'],
    knob: {
      label: 'Whether doctors do less of what pays less',
      most: 0,
      range: [raw.levers.feeResponse.lo, raw.levers.feeResponse.hi],
      set: (P, x) => void (P.levers.feeResponse = x),
    },
  },
  {
    levers: ['more-doctors'],
    knob: {
      label: 'How far fees fall when more people compete for the work',
      most: 0,
      range: [raw.levers.moreDoctors.lo, raw.levers.moreDoctors.hi],
      set: (P, x) => void (P.levers.moreDoctors = x),
    },
  },
  {
    levers: ['quick-clinics'],
    knob: {
      label: 'How many visits to a quick clinic are extra',
      most: 0,
      range: [raw.levers.quickExtra.lo, raw.levers.quickExtra.hi],
      set: (P, x) => void (P.levers.quickExtra = x),
    },
  },
  {
    levers: ['quick-clinics'],
    knob: {
      label: 'How much cheaper a quick clinic is',
      most: 0,
      range: [raw.levers.quickPrice.lo, raw.levers.quickPrice.hi],
      set: (P, x) => void (P.levers.quickPrice = x),
    },
  },
  {
    levers: ['wider-roles'],
    knob: {
      label: 'How many visits nurses and pharmacists take over',
      most: 1,
      range: [raw.levers.widerRoles.lo, raw.levers.widerRoles.hi],
      set: (P, x) => void (P.levers.widerRoles = x),
    },
  },
  {
    levers: ['wider-roles'],
    knob: {
      label: 'What nurses and pharmacists are paid for a visit',
      most: 0,
      range: [raw.levers.widerRolesFee.lo, raw.levers.widerRolesFee.hi],
      set: (P, x) => void (P.levers.widerRolesFee = x),
    },
  },
  {
    levers: ['simple-at-cost'],
    knob: {
      label: 'How much of care is simple',
      range: [raw.levers.simpleCare.lo, raw.levers.simpleCare.hi],
      set: (P, x) => {
        for (const s of Object.values(P.levers.simpleCare)) s.share *= x;
      },
    },
  },
  {
    levers: ['simple-at-cost'],
    knob: {
      label: 'How busy a clinic is',
      range: [raw.clinic.busyDay.lo, raw.clinic.busyDay.hi],
      set: (P, x) => void (P.clinic.busyDay = x),
    },
  },
  {
    levers: ['brand-halfway', 'brand-peers', 'moderate', 'strong'],
    knob: {
      label: 'How cheap brand-name drugs are abroad',
      range: [raw.peers.brandDrugPrice.lo, raw.peers.brandDrugPrice.hi],
      set: (P, x) => void (P.peers.brandDrugPrice = x),
    },
  },
  {
    levers: ['simpler-billing', 'moderate', 'strong'],
    knob: {
      label: 'How much billing work is left with one set of rules',
      most: 0,
      range: [raw.levers.simplerBilling.lo, raw.levers.simplerBilling.hi],
      set: (P, x) => void (P.levers.simplerBilling = x),
    },
  },
  {
    levers: ['ai-notes'],
    knob: {
      label: 'How much time software saves doctors',
      most: 1,
      range: [raw.levers.notesDoctors.lo, raw.levers.notesDoctors.hi],
      set: (P, x) => void (P.levers.notesDoctors = x),
    },
  },
  {
    levers: ['ai-notes'],
    knob: {
      label: 'How much time shorter forms save nurses',
      most: 1,
      range: [raw.levers.notesNurses.lo, raw.levers.notesNurses.hi],
      set: (P, x) => void (P.levers.notesNurses = x),
    },
  },
  {
    levers: ['short-records', 'lean'],
    knob: {
      label: 'How much of the work on records is not needed',
      most: 1,
      range: [raw.levers.shorterRecords.lo, raw.levers.shorterRecords.hi],
      set: (P, x) => void (P.levers.shorterRecords = x),
    },
  },
  {
    levers: ['short-records', 'lean'],
    knob: {
      label: 'How much of the working day goes to records',
      most: 1,
      range: [0, 1],
      set: (P, x) => {
        for (const [who, day] of Object.entries(P.basics.time))
          day.onRecords =
            raw.basics.time[who as keyof typeof raw.basics.time].onRecords[x ? 'hi' : 'lo'];
      },
    },
  },
  {
    levers: ['lean-offices', 'lean'],
    knob: {
      label: 'How much office work is not needed',
      most: 1,
      range: [raw.levers.leanOffices.lo, raw.levers.leanOffices.hi],
      set: (P, x) => void (P.levers.leanOffices = x),
    },
  },
  {
    levers: ['fuller-beds', 'lean'],
    knob: {
      label: 'How much cheaper full hospitals are',
      most: 1,
      range: [raw.levers.fullerBeds.lo, raw.levers.fullerBeds.hi],
      set: (P, x) => void (P.levers.fullerBeds = x),
    },
  },
  {
    levers: ['focused-surgery', 'lean'],
    knob: {
      label: 'How much cheaper focused surgery is',
      most: 1,
      range: [raw.levers.focusedSurgery.lo, raw.levers.focusedSurgery.hi],
      set: (P, x) => void (P.levers.focusedSurgery = x),
    },
  },
  {
    levers: ['better-buying', 'lean'],
    knob: {
      label: 'How much providers can save on supplies',
      most: 1,
      range: [raw.levers.betterBuying.lo, raw.levers.betterBuying.hi],
      set: (P, x) => void (P.levers.betterBuying = x),
    },
  },
  {
    levers: [LEAN_MARKET],
    knob: {
      label: 'How much of what providers save reaches payers where they compete',
      most: 1,
      range: [raw.levers.marketPassThrough.lo, raw.levers.marketPassThrough.hi],
      set: (P, x) => void (P.levers.marketPassThrough = x),
    },
  },
  {
    levers: ['simpler-billing', ...LEAN, BIG_BILLS, 'moderate', 'strong'],
    knob: {
      label: 'How much of what providers save reaches prices',
      most: 1,
      range: [raw.levers.adminPassThrough.lo, raw.levers.adminPassThrough.hi],
      set: (P, x) => void (P.levers.adminPassThrough = x),
    },
  },
  {
    levers: ['ma-parity', 'moderate', 'strong'],
    knob: {
      label: 'How much of the cut private Medicare plans absorb',
      most: 0,
      range: [raw.levers.advantageParity.lo, raw.levers.advantageParity.hi],
      set: (P, x) => void (P.levers.advantageParity = x),
    },
  },
  {
    levers: ['tax-cap'],
    knob: {
      label: 'How much employers raise deductibles',
      most: 1,
      range: [raw.levers.taxCapDeductible.lo, raw.levers.taxCapDeductible.hi],
      set: (P, x) => void (P.levers.taxCapDeductible = x),
    },
  },
  {
    levers: ['prevention'],
    knob: {
      label: 'How much disease is avoided',
      range: [raw.levers.preventionReach.lo, raw.levers.preventionReach.hi],
      set: (P, x) => void (P.levers.preventionReach = x),
    },
  },
  {
    levers: ['malpractice'],
    knob: {
      label: 'How much care is ordered for legal protection',
      most: 0,
      range: [raw.levers.malpractice.lo, raw.levers.malpractice.hi],
      set: (P, x) => void (P.levers.malpractice = x),
    },
  },
  ...(['hospitalPrice', 'physicianPrice', 'supplyLimit', 'patientShare'] as const).map((key) => ({
    levers: ['single-payer'],
    knob: {
      label: {
        hospitalPrice: 'Hospital prices the public plan pays',
        physicianPrice: 'Doctor fees the public plan pays',
        supplyLimit: 'How much more care the system can deliver',
        patientShare: 'What patients still pay',
      }[key],
      range: raw.levers.singlePayerRange.v[key],
      set: (P: Params, x: number): void => void (P.levers.singlePayer[key] = x),
    },
  })),
];

/** Let every repair of the market save as little, or as much, as its own assumptions allow. */
export function moveRepairs(P: Params, to: 'least' | 'most'): void {
  const all: Knob[] = [...Object.values(STRUCTURAL), ...KNOBS.map((x) => x.knob)];
  for (const { most, range, set } of all)
    if (most !== undefined) set(P, range[to === 'most' ? most : 1 - most]!);
}

export interface Variant {
  assumption: string;
  side: 'low' | 'high' | 'again';
  /** The unchanged run every other one is compared with. */
  first?: boolean;
  results: LeverResult[];
  /** When asked for: every route money takes under each lever, and what happens to visits. */
  flows?: Flow[][];
  care?: CareChange[];
}

export interface Job {
  agents: number;
  seed: number;
  structural?: { key: Structural; side: 0 | 1 };
  /** Let every repair of the market work as badly, or as well, as any study found. */
  repairs?: 'least' | 'most';
  /** Also move the assumptions that only affect levers. */
  knobs?: boolean;
  /** Levers to run. Default: all of them. */
  only?: readonly string[];
  /** Also return the money network of each lever and its effect on visits. */
  flows?: boolean;
}

/** One country, every lever. Runs in a worker so several can go side by side. */
export function runJob(job: Job): Variant[] {
  const { structural, repairs, agents, seed } = job;
  const study = newStudy({
    agents,
    seed,
    edit: structural
      ? (P) => STRUCTURAL[structural.key].set(P, STRUCTURAL[structural.key].range[structural.side]!)
      : repairs
        ? (P) => moveRepairs(P, repairs)
        : undefined,
  });
  const wanted = (id: string): boolean => !job.only || job.only.includes(id);
  const [name, side]: [string, Variant['side']] = structural
    ? [STRUCTURAL[structural.key].label, structural.side === 0 ? 'low' : 'high']
    : repairs
      ? ['How well each of its parts works', repairs === 'least' ? 'low' : 'high']
      : ['central', 'again'];
  const mine = leversOf(study).filter((l) => wanted(l.policy.id));
  const ran = mine.map((l) => runLever(study, l));
  const out: Variant[] = [
    {
      assumption: name,
      side,
      first: job.knobs === true,
      results: ran.map((x) => x.result),
      ...(job.flows
        ? {
            flows: ran.map((x) => x.flows),
            care: mine.map((l) => careUnder(study.base, l.policy)),
          }
        : {}),
    },
  ];
  if (!job.knobs) return out;
  const { params } = study.base.world;
  const outcomes = new Map(ran.map((x) => [x.result.id, x.outcome]));
  for (const { levers, booksOnly, knob } of KNOBS)
    knob.range.forEach((x, end) => {
      const keep = structuredClone(params);
      knob.set(params, x);
      const chosen = leversOf(study).filter(
        (l) => wanted(l.policy.id) && (levers === 'all' || levers.includes(l.policy.id)),
      );
      out.push({
        assumption: knob.label,
        side: end === 0 ? 'low' : 'high',
        results: chosen.map(
          (l) => runLever(study, l, booksOnly && outcomes.get(l.policy.id)).result,
        ),
      });
      Object.assign(params, keep);
    });
  return out;
}

export interface Range {
  low: number;
  high: number;
  /** The assumption that moves the answer most. */
  driver: string;
}

/** Combine the runs: how far each lever's saving moves from the central case of the same size. */
export function rangesFrom(central: LeverResult[], variants: Variant[]): Record<string, Range> {
  // The first run at the smaller size with unchanged assumptions, which may come in parts.
  const plain = variants.filter((v) => v.assumption === 'central' && v.first);
  const out: Record<string, Range> = {};
  for (const r of central) {
    const at = plain.flatMap((v) => v.results).find((x) => x.id === r.id)!.change;
    let low = r.change;
    let high = r.change;
    let driver = 'none';
    let widest = 0;
    const spread = new Map<string, number>();
    for (const v of variants) {
      const hit = v.results.find((x) => x.id === r.id);
      if (!hit || plain.includes(v)) continue;
      const moved = r.change + (hit.change - at);
      low = Math.min(low, moved);
      high = Math.max(high, moved);
      if (v.assumption === 'central') continue; // same assumptions, different random people
      const total = (spread.get(v.assumption) ?? 0) + Math.abs(hit.change - at);
      spread.set(v.assumption, total);
      if (total > widest) {
        widest = total;
        driver = v.assumption;
      }
    }
    out[r.id] = { low, high, driver };
  }
  return out;
}
