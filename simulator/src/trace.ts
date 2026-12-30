// Follow one simulated person through a year: what happened, what it cost, who paid, and what
// the identical care would have cost under other coverage. Uses the same code that produces
// the national totals. The people are made up, and so is the price they meet: it is what the model
// finds for a hospital like theirs, so neither the hospital nor the place is named.
import type { Baseline } from './accounts.ts';
import type { Item } from './care.ts';
import { TODAY } from './policy.ts';
import { chosenPrice, commercialMultiple, hospitalIndex } from './prices.ts';
import { bit, CONDITIONS, COV, COVERAGES, EXTRA, PAYER_LABEL, PAYERS } from './types.ts';
import { YearSimulator } from './year.ts';

export interface TraceLine {
  id: string;
  label: string;
  count: number;
  /** What Medicare would pay for this care, $. Drugs after rebates. Missing if it covers none. */
  medicare?: number;
  /** What was paid in total, and by whom, $. */
  paid: number;
  by: Record<string, number>;
  /** Cost of the care that nobody paid for, $. */
  unpaid: number;
  /** Staff minutes spent on billing. */
  billingMinutes: number;
}

export interface Trace {
  person: number;
  age: number;
  sex: 'woman' | 'man' | 'girl' | 'boy';
  conditions: string[];
  /** Household income, $ and as a multiple of the poverty line. */
  income: number;
  poverty: number;
  coverage: string;
  plan?: { insurer: string; deductible: number; selfInsured: boolean; highDeductible: boolean };
  /** Where they live: how many people its hospitals serve, and how many systems run them. */
  market: { population: number; systems: number };
  /** Their hospital: its system's local share, and its price for their plan. */
  hospital: { share: number; price?: number };
  lines: TraceLine[];
  total: number;
  outOfPocket: number;
  /** The same care priced by each kind of payer, $. Hospital and doctor care only. */
  samePerson: { payer: string; amount: number }[];
}

export const CONDITION_LABEL: Record<string, string> = {
  hypertension: 'high blood pressure',
  highCholesterol: 'high cholesterol',
  obesity: 'obesity',
  arthritis: 'arthritis',
  depression: 'depression',
  diabetes: 'diabetes',
  asthma: 'asthma',
  heartDisease: 'heart disease',
  cancer: 'a past cancer',
  copd: 'chronic lung disease',
  stroke: 'a past stroke',
  kidneyDisease: 'kidney disease',
  seriousMentalIllness: 'a serious mental illness',
  dementia: 'dementia',
  disability: 'a disability',
  activeCancer: 'cancer in treatment',
};

/** Typical people to follow, each found by a simple description. */
export const PORTRAITS = [
  { id: 'worker', label: 'A worker with an employer plan who lands in the hospital' },
  { id: 'family', label: 'A new parent with an employer plan' },
  { id: 'senior', label: 'A retiree on traditional Medicare' },
  { id: 'medicaid', label: 'A Medicaid member with several conditions' },
  { id: 'uninsured', label: 'An uninsured person with an emergency' },
] as const;
export type Portrait = (typeof PORTRAITS)[number]['id'];

export function tracer(base: Baseline): (i: number) => Trace {
  const { world, calibration } = base;
  const year = new YearSimulator(world, TODAY, calibration);
  const { pop, cov, plans, items, map } = world;
  const P = world.params;
  const minutes = P.finance.billing.minutes as Record<string, number>;
  const pub = P.markets.publicPrices;
  return (i) => {
    // Family deductibles depend on relatives who come first in the household.
    let first = i;
    while (first > 0 && pop.household[first - 1] === pop.household[i]) first--;
    for (let j = first; j <= i; j++) year.run(j);

    const h = pop.household[i]!;
    const coverage = cov.main[i]!;
    const market = map.markets[world.marketOf[h]!]!;
    const mine = map.hospitals[world.hospitalOf[h]!]!;
    const plan = plans.of[i]! >= 0 ? plans.plans[plans.of[i]!] : undefined;
    const { book } = year;
    const insurer = plan?.insurer ?? 0;
    /** Plans that people buy for themselves pay less than employers' plans. */
    const price = (item: Item): number =>
      plan && plan.employer < 0 ? chosenPrice(P.markets, item) : 1;
    const hospital =
      book.hospital[hospitalIndex(book, mine.id, insurer, plan?.selfInsured ?? false)]!;
    const physician = book.physician[market.id * book.insurers + insurer]!;

    const lines: TraceLine[] = [];
    const same = { medicare: 0, advantage: 0, medicaid: 0, private: 0 };
    const Q = PAYERS.length;
    for (const k of [...year.touched].sort((a, b) => a - b)) {
      const item: Item = items[k]!;
      const by: Record<string, number> = {};
      let paid = 0;
      for (let q = 0; q < Q; q++) {
        const amount = year.pay[k * Q + q]!;
        if (amount < 0.5) continue;
        by[PAYER_LABEL[PAYERS[q]!]] = amount;
        paid += amount;
      }
      const value = year.value[k]!;
      const net = item.drug
        ? item.drug.net * (item.kind === 'brand' ? P.care.medicareBrandNet : 1)
        : 1;
      lines.push({
        id: item.id,
        label: item.label,
        count: year.events[k]!,
        ...(item.id === 'dental' || item.id === 'otc' ? {} : { medicare: value * net }),
        paid,
        by,
        unpaid: year.unpaid[k]!,
        billingMinutes: (minutes[item.id] ?? 0) * year.events[k]!,
      });
      if (item.side !== 'hospital' && item.side !== 'physician') continue;
      const relative = item.side === 'hospital' ? hospital : physician;
      same.medicare += value;
      same.advantage += value * pub.medicareAdvantage;
      same.medicaid +=
        value *
        (item.side === 'hospital'
          ? pub.medicaidHospital + pub.medicaidSupplement
          : pub.medicaidPhysician);
      same.private += value * commercialMultiple(P.levers, item, relative * price(item), TODAY);
    }
    const treated = pop.conditions[i]! & bit('activeCancer');
    const conditions = CONDITIONS.filter(
      (c) => pop.conditions[i]! & bit(c) && !(treated && c === 'cancer'),
    ).map((c) => CONDITION_LABEL[c]!);
    const adult = pop.age[i]! >= 18;
    return {
      person: i,
      age: pop.age[i]!,
      sex: pop.female[i] ? (adult ? 'woman' : 'girl') : adult ? 'man' : 'boy',
      conditions,
      income: pop.households.income[h]!,
      poverty: pop.households.fpl[h]!,
      coverage: COVERAGES[coverage]!,
      ...(plan
        ? {
            plan: {
              insurer: P.markets.insurers[plan.insurer]!.label,
              deductible: plan.deductible,
              selfInsured: plan.selfInsured,
              highDeductible: plan.highDeductible,
            },
          }
        : {}),
      market: { population: market.population, systems: market.systems.length },
      hospital: {
        share: mine.system.share,
        ...(plan ? { price: hospital * book.averageHospital } : {}),
      },
      lines,
      total: lines.reduce((s, x) => s + x.paid, 0),
      outOfPocket: lines.reduce((s, x) => s + (x.by[PAYER_LABEL.oop] ?? 0), 0),
      samePerson: [
        { payer: 'Traditional Medicare', amount: same.medicare },
        { payer: 'Private Medicare plan', amount: same.advantage },
        { payer: 'Medicaid', amount: same.medicaid },
        { payer: 'Private plan here', amount: same.private },
      ],
    };
  };
}

/** Find a person who fits a portrait and had a fairly ordinary year for someone like them. */
export function findPortrait(base: Baseline, want: Portrait): number {
  const { world, outcome } = base;
  const { pop, cov } = world;
  const has = (i: number, c: Parameters<typeof bit>[0]): boolean =>
    (pop.conditions[i]! & bit(c)) !== 0;
  const K = world.items.length;
  const need = (i: number, id: string): number =>
    world.needs.rate[i * K + world.items.findIndex((x) => x.id === id)]!;
  const fits = (i: number): boolean => {
    const age = pop.age[i]!;
    const c = cov.main[i]!;
    const fpl = pop.households.fpl[pop.household[i]!]!;
    if (has(i, 'activeCancer') || fpl > 6) return false;
    switch (want) {
      case 'worker':
        return (
          c === COV.employer &&
          pop.employed[i] === 1 &&
          age >= 48 &&
          age <= 60 &&
          has(i, 'diabetes') &&
          need(i, 'inpatient') > 0.08
        );
      case 'family':
        return c === COV.employer && pop.gaveBirth[i] === 1 && age >= 27 && age <= 36 && fpl > 2.5;
      case 'senior':
        return (
          c === COV.medicare &&
          cov.extra[i] === EXTRA.medigap &&
          age >= 70 &&
          age <= 78 &&
          has(i, 'hypertension') &&
          has(i, 'heartDisease')
        );
      case 'medicaid':
        return (
          c === COV.medicaid && age >= 35 && age <= 55 && has(i, 'diabetes') && has(i, 'depression')
        );
      default:
        return c === COV.uninsured && age >= 28 && age <= 50 && fpl < 3;
    }
  };
  const mustHave: Record<Portrait, string> = {
    worker: 'inpatient',
    family: 'birth',
    senior: 'opSurgery',
    medicaid: 'emergency',
    uninsured: 'emergency',
  };
  const year = new YearSimulator(world, TODAY, base.calibration);
  // Prices differ a lot between towns. An example should come from a town with ordinary ones.
  const ordinaryPrice = (i: number): boolean => {
    const plan = world.plans.of[i]! >= 0 ? world.plans.plans[world.plans.of[i]!]! : undefined;
    if (!plan) return true;
    const hospital = world.hospitalOf[pop.household[i]!]!;
    const { book } = year;
    const at = hospitalIndex(book, hospital, plan.insurer, plan.selfInsured);
    return Math.abs(book.hospital[at]! - 1) < 0.08;
  };
  const wanted = world.items.findIndex((x) => x.id === mustHave[want]);
  const found: { i: number; total: number }[] = [];
  for (let i = 0; i < pop.n && found.length < 60; i++) {
    if (!fits(i) || !ordinaryPrice(i)) continue;
    year.run(i);
    if (year.touched.includes(wanted) && year.touched.length >= 5)
      found.push({ i, total: outcome.personTotal[i]! });
  }
  if (found.length === 0) throw new Error(`nobody in this sample fits "${want}"; use more agents`);
  found.sort((a, b) => a.total - b.total);
  return found[Math.floor(found.length / 2)]!.i;
}
