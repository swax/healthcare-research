// Runs one policy over the whole simulated country and adds up the results.
import { careWeight, QUICK_VISIT } from './care.ts';
import type { Policy } from './policy.ts';
import { bandOf, COV, COVERAGES, PAY, PAYERS, SECTORS } from './types.ts';
import type { World } from './world.ts';
import { type Calibration, sectorWeights, YearSimulator } from './year.ts';

/** Income groups, as multiples of the poverty line. */
export const INCOME_BANDS = [0, 1, 2, 4, 6] as const;

/** Ways private insurance is funded. */
export const FUNDING = ['selfInsured', 'insured', 'nongroup', 'supplement'] as const;
export type Funding = (typeof FUNDING)[number];
/** Position of all supplement money in the private books. */
const SUPPLEMENT = FUNDING.indexOf('supplement');

export interface Outcome {
  policy: Policy;
  /** $ paid, indexed by `spendAt`. */
  spend: Float64Array;
  /**
   * The part of own-plan money that belongs to people who have no insurance today, $:
   * [(income * items + item) * PAYERS + payer]. All zero unless a policy covers them.
   */
  joined: Float64Array;
  /** [coverage * items + item]: number of visits, stays, fills. */
  events: Float64Array;
  /** [coverage * items + item]: value at Medicare prices, $. */
  value: Float64Array;
  /** [coverage * items + item]: cost of care nobody paid for, $. */
  unpaid: Float64Array;
  /** Private claims paid by insurers, $: [(insurer * FUNDING + funding) * items + item]. */
  privateClaims: Float64Array;
  /** Medicare Advantage claims paid, $: [insurer * items + item]. */
  advantageClaims: Float64Array;

  /** Per simulated person: all spending, own payments, and value of care at Medicare prices. */
  personTotal: Float32Array;
  personOop: Float32Array;
  /** All spending except over-the-counter products, which household surveys leave out. */
  personCare: Float32Array;
  /** Per simulated person: doctor visits, emergency visits and hospital stays in the year. */
  personVisits: Uint16Array;
  personEmergency: Uint16Array;
  personStays: Uint16Array;
}

export const spendAt = (
  world: World,
  coverage: number,
  income: number,
  item: number,
  payer: number,
): number =>
  ((coverage * INCOME_BANDS.length + income) * world.items.length + item) * PAYERS.length + payer;

/** Care that people get in a year, at what Medicare pays for it, $: [coverage * items + item]. */
export const amountsOfCare = ({ items }: World, { value }: Outcome): Float64Array =>
  value.map((x, at) => x * careWeight(items[at % items.length]!));

/** What is paid for care in a year, $: [coverage * items + item]. */
export function paidForCare({ items }: World, { spend }: Outcome): Float64Array {
  const K = items.length;
  const out = new Float64Array(COVERAGES.length * K);
  spend.forEach((x, at) => {
    const row = Math.floor(at / PAYERS.length);
    const coverage = Math.floor(row / (INCOME_BANDS.length * K));
    out[coverage * K + (row % K)]! += x;
  });
  return out;
}

export function fundingOf(world: World, i: number, policy: Policy): Funding {
  const plan = world.plans.of[i]!;
  if (plan < 0 || policy.exchange) return 'nongroup';
  const p = world.plans.plans[plan]!;
  if (p.employer < 0) return 'nongroup';
  // Where workers choose, employers still pay premiums, but no longer the claims themselves.
  return p.selfInsured && policy.workersChoose === undefined ? 'selfInsured' : 'insured';
}

export function simulate(world: World, policy: Policy, calibration: Calibration = {}): Outcome {
  const { items, pop } = world;
  const K = items.length;
  const Q = PAYERS.length;
  const C = COVERAGES.length;
  const insurers = world.params.markets.insurers.length;
  const year = new YearSimulator(world, policy, calibration);
  const out: Outcome = {
    policy,
    spend: new Float64Array(C * INCOME_BANDS.length * K * Q),
    joined: new Float64Array(INCOME_BANDS.length * K * Q),
    events: new Float64Array(C * K),
    value: new Float64Array(C * K),
    unpaid: new Float64Array(C * K),
    privateClaims: new Float64Array(insurers * FUNDING.length * K),
    advantageClaims: new Float64Array(insurers * K),

    personTotal: new Float32Array(pop.n),
    personOop: new Float32Array(pop.n),
    personCare: new Float32Array(pop.n),
    personVisits: new Uint16Array(pop.n),
    personEmergency: new Uint16Array(pop.n),
    personStays: new Uint16Array(pop.n),
  };
  const w = pop.weight;

  const otc = items.findIndex((x) => x.id === 'otc');
  const countIn: Record<string, Uint16Array> = {
    primaryVisit: out.personVisits,
    specialistVisit: out.personVisits,
    [QUICK_VISIT]: out.personVisits,
    emergency: out.personEmergency,
    inpatient: out.personStays,
    birth: out.personStays,
  };
  const counter = items.map((x) => countIn[x.id]);
  for (let i = 0; i < pop.n; i++) {
    year.run(i);
    const h = pop.household[i]!;
    const coverage = year.coverageOf(i);
    const joins = coverage !== world.cov.main[i];
    const income = bandOf(INCOME_BANDS, pop.households.fpl[h]!);

    const row = (coverage * INCOME_BANDS.length + income) * K * Q;
    const insurer = world.insurerOf[i]!;
    const isPrivate = coverage === COV.employer || coverage === COV.nongroup;
    // Supplements, retiree plans, private dental and long-term-care cover count as one group.
    const book = isPrivate
      ? Math.max(0, insurer) * FUNDING.length + FUNDING.indexOf(fundingOf(world, i, policy))
      : SUPPLEMENT;
    let total = 0;
    let oop = 0;
    let shelf = 0;
    for (const k of year.touched) {
      out.events[coverage * K + k]! += year.events[k]! * w;
      const count = counter[k];
      if (count) count[i]! += year.events[k]!;
      out.value[coverage * K + k]! += year.value[k]! * w;
      out.unpaid[coverage * K + k]! += year.unpaid[k]! * w;
      for (let q = 0; q < Q; q++) {
        const amount = year.pay[k * Q + q]!;
        if (amount === 0) continue;
        total += amount;
        if (k === otc) shelf += amount;
        out.spend[row + k * Q + q]! += amount * w;
        if (joins) out.joined[(income * K + k) * Q + q]! += amount * w;

        if (q === PAY.oop) oop += amount;
        else if (q === PAY.phi) out.privateClaims[book * K + k]! += amount * w;
        else if (q === PAY.medicare && coverage === COV.medicareAdvantage)
          out.advantageClaims[insurer * K + k]! += amount * w;
      }
    }
    out.personTotal[i] = total;
    out.personOop[i] = oop;
    out.personCare[i] = total - shelf;
  }
  return out;
}

/** Dollars by [national-accounts line][payer], from the simulated people only. */
export function toAccounts(
  world: World,
  outcome: Outcome,
  calibration: Calibration = {},
): Float64Array {
  const S = SECTORS.length;
  const Q = PAYERS.length;
  const K = world.items.length;
  const { split } = sectorWeights(world.items, calibration);
  const out = new Float64Array(S * Q);
  for (let c = 0; c < COVERAGES.length; c++)
    for (let b = 0; b < INCOME_BANDS.length; b++)
      for (let k = 0; k < K; k++)
        for (let q = 0; q < Q; q++) {
          const amount = outcome.spend[spendAt(world, c, b, k, q)]!;
          if (amount === 0) continue;
          for (let s = 0; s < S; s++) out[s * Q + q]! += amount * split[(c * K + k) * S + s]!;
        }
  return out;
}
