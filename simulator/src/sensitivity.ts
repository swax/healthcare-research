// How sure are the lever results? Each uncertain assumption is moved to the ends of its range,
// one at a time, and every lever is run again. The span of answers is the range reported.
import type { Flow } from './flows.ts';
import {
  allLevers,
  type Lever,
  type LeverResult,
  neutralHospitalPrice,
  runLever,
  type Study,
} from './levers.ts';
import { raw } from './load.ts';
import type { Params } from './params.ts';
import { newStudy, scalePhysicianMultiple, setHospitalMultiple } from './study.ts';
import { type CareChange, careUnder } from './town.ts';

const PRICE_LEVERS = [
  'cap200',
  'cap150',
  'oon-cap',
  'all-payer',
  'site-neutral',
  'antitrust',
  'transparency',
  'shop-around',
];

const SIMPLE = ['quick-clinics', 'wider-roles', 'simple-at-cost'];

/** Assumptions about today's system. Changing one means rebuilding the country. */
export const STRUCTURAL = {
  hospitalMultiple: {
    levers: [
      ...PRICE_LEVERS,
      'quick-clinics',
      'simple-at-cost',
      'cover-uninsured',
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
      ...SIMPLE,
      'cover-uninsured',
      'single-payer',
      'strong',
    ],
    label: 'How much more private plans pay doctors than Medicare does',
    range: raw.markets.physicianMultipleRange.v,
    set: scalePhysicianMultiple,
  },
  priceSensitivity: {
    levers: ['deductibles', 'tax-cap', 'cover-uninsured', 'single-payer', 'strong'],
    label: 'How strongly patients cut back when they pay more',
    range: [raw.care.priceSensitivity.lo, raw.care.priceSensitivity.hi],
    set: (P: Params, x: number): void => void (P.care.priceSensitivity = x),
  },
  concentrationSlope: {
    levers: ['antitrust'],
    label: 'How much local market share raises prices',
    range: [
      raw.markets.bargaining.concentrationSlope.lo,
      raw.markets.bargaining.concentrationSlope.hi,
    ],
    set: (P: Params, x: number): void => void (P.markets.bargaining.concentrationSlope = x),
  },
} as const;
export type Structural = keyof typeof STRUCTURAL;

interface Knob {
  label: string;
  range: readonly number[];
  set: (P: Params, x: number) => void;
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
      label: 'How far insurer overhead shrinks along with claims',
      range: [
        raw.finance.insurer.overheadFollowsClaims.lo,
        raw.finance.insurer.overheadFollowsClaims.hi,
      ],
      set: (P, x) => void (P.finance.insurer.overheadFollowsClaims = x),
    },
  },
  {
    levers: ['oon-cap'],
    knob: {
      label: 'How strongly the fallback price pulls negotiated prices',
      range: [raw.levers.outOfNetworkReach.lo, raw.levers.outOfNetworkReach.hi],
      set: (P, x) => void (P.levers.outOfNetworkReach = x),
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
    levers: ['cover-uninsured', 'single-payer', 'strong'],
    knob: {
      label: 'How much emergency and hospital use changes when coverage does',
      range: [raw.care.extraUseStays.lo, raw.care.extraUseStays.hi],
      set: (P, x) => void (P.care.extraUseStays = x),
    },
  },
  {
    levers: ['transparency'],
    knob: {
      label: 'Effect of transparency found by CBO',
      range: [raw.levers.transparency.lo, raw.levers.transparency.hi],
      set: (P, x) => void (P.levers.transparency = x),
    },
  },
  {
    levers: ['shop-around'],
    knob: {
      label: 'How far prices fall when patients compare them',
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
      range: [raw.levers.feeResponse.lo, raw.levers.feeResponse.hi],
      set: (P, x) => void (P.levers.feeResponse = x),
    },
  },
  {
    levers: ['more-doctors'],
    knob: {
      label: 'Fee cut that more clinicians would bring',
      range: [raw.levers.moreDoctors.lo, raw.levers.moreDoctors.hi],
      set: (P, x) => void (P.levers.moreDoctors = x),
    },
  },
  {
    levers: ['quick-clinics'],
    knob: {
      label: 'How many visits to a quick clinic are extra',
      range: [raw.levers.quickExtra.lo, raw.levers.quickExtra.hi],
      set: (P, x) => void (P.levers.quickExtra = x),
    },
  },
  {
    levers: ['quick-clinics'],
    knob: {
      label: 'How much cheaper a quick clinic is',
      range: [raw.levers.quickPrice.lo, raw.levers.quickPrice.hi],
      set: (P, x) => void (P.levers.quickPrice = x),
    },
  },
  {
    levers: ['wider-roles'],
    knob: {
      label: 'How many visits nurses and pharmacists take over',
      range: [raw.levers.widerRoles.lo, raw.levers.widerRoles.hi],
      set: (P, x) => void (P.levers.widerRoles = x),
    },
  },
  {
    levers: ['wider-roles'],
    knob: {
      label: 'What nurses and pharmacists are paid for a visit',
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
      label: 'How cheap brand drugs are abroad',
      range: [raw.peers.brandDrugPrice.lo, raw.peers.brandDrugPrice.hi],
      set: (P, x) => void (P.peers.brandDrugPrice = x),
    },
  },
  {
    levers: ['simpler-billing', 'moderate', 'strong'],
    knob: {
      label: 'Billing work left after simplification',
      range: [raw.levers.simplerBilling.lo, raw.levers.simplerBilling.hi],
      set: (P, x) => void (P.levers.simplerBilling = x),
    },
  },
  {
    levers: ['simpler-billing', 'moderate', 'strong'],
    knob: {
      label: 'How much of what providers save on billing reaches prices',
      range: [raw.levers.adminPassThrough.lo, raw.levers.adminPassThrough.hi],
      set: (P, x) => void (P.levers.adminPassThrough = x),
    },
  },
  {
    levers: ['ma-parity', 'moderate', 'strong'],
    knob: {
      label: 'How much of the cut private Medicare plans absorb',
      range: [raw.levers.advantageParity.lo, raw.levers.advantageParity.hi],
      set: (P, x) => void (P.levers.advantageParity = x),
    },
  },
  {
    levers: ['tax-cap'],
    knob: {
      label: 'How much employers raise deductibles',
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

const leversOf = (study: Study): Lever[] =>
  allLevers(study.base.world.params, neutralHospitalPrice(study));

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
  /** Also move the assumptions that only affect levers. */
  knobs?: boolean;
  /** Levers to run. Default: all of them. */
  only?: readonly string[];
  /** Also return the money network of each lever and its effect on visits. */
  flows?: boolean;
}

/** One country, every lever. Runs in a worker so several can go side by side. */
export function runJob(job: Job): Variant[] {
  const { structural, agents, seed } = job;
  const study = newStudy({
    agents,
    seed,
    edit: structural
      ? (P) => STRUCTURAL[structural.key].set(P, STRUCTURAL[structural.key].range[structural.side]!)
      : undefined,
  });
  const wanted = (id: string): boolean => !job.only || job.only.includes(id);
  const name = structural ? STRUCTURAL[structural.key].label : 'central';
  const mine = leversOf(study).filter((l) => wanted(l.policy.id));
  const ran = mine.map((l) => runLever(study, l));
  const out: Variant[] = [
    {
      assumption: name,
      side: structural ? (structural.side === 0 ? 'low' : 'high') : 'again',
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
    knob.range.forEach((x, side) => {
      const keep = structuredClone(params);
      knob.set(params, x);
      const chosen = leversOf(study).filter(
        (l) => wanted(l.policy.id) && (levers === 'all' || levers.includes(l.policy.id)),
      );
      out.push({
        assumption: knob.label,
        side: side === 0 ? 'low' : 'high',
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
