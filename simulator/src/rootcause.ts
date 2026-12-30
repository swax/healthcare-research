// Why does the US pay so much more than other wealthy countries?
//
// The gap per person is split up twice, because one dollar can be described two ways:
//   by price   who sets it: private negotiation, Medicare's own rates, drug makers...
//   by income  who receives it: staff pay, paperwork, drugs, surplus...
// The two lists describe the same money and must never be added together.
//
// Each split switches US values to the peer value, one factor at a time, in every possible
// order, and averages the effect (a Shapley value). That way the answer does not depend on
// which factor happens to be switched first. Peer values are uncertain, so the whole
// exercise is repeated with values drawn from their published ranges.
import type { Baseline } from './accounts.ts';
import { costShares } from './flows.ts';
import { type PrivateDollar, privateDollar } from './hospitals.ts';
import { raw } from './load.ts';
import type { Market } from './markets.ts';
import type { Params } from './params.ts';
import { DRAW } from './population.ts';
import { averagePrice, hospitalPrices, type Terms } from './prices.ts';
import { Rng } from './rng.ts';
import { INCOME_BANDS, spendAt } from './simulate.ts';
import { COV, COVERAGES, PAYERS, type Sector, SECTORS } from './types.ts';
import { sectorWeights } from './year.ts';

export const CATEGORIES = [
  'care',
  'drugsAndGoods',
  'administration',
  'prevention',
  'longTerm',
] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<Category, string> = {
  care: 'Hospitals, doctors, dentists',
  drugsAndGoods: 'Drugs and medical goods',
  administration: 'Insurance and government administration',
  prevention: 'Public health',
  longTerm: 'Long-term and other care',
};

export const PRICE_FACTORS = [
  'privatePrice',
  'publicPrice',
  'drugs',
  'payerAdmin',
  'volume',
  'longTerm',
] as const;
export const INCOME_FACTORS = [
  'wages',
  'doctorPremium',
  'providerAdmin',
  'supplies',
  'surplus',
  'drugs',
  'payerAdmin',
  'volume',
  'longTerm',
] as const;
export type Factor = (typeof PRICE_FACTORS)[number] | (typeof INCOME_FACTORS)[number];
export const FACTOR_LABEL: Record<Factor, string> = {
  privatePrice: 'Private insurers pay hospitals and doctors more than Medicare does',
  publicPrice: "Medicare's own prices are above public prices abroad",
  drugs: 'Brand-name drugs cost more',
  payerAdmin: 'Insurance administration costs more',
  volume: 'Different amounts and kinds of care',
  longTerm: 'Long-term care and other services',
  wages: 'Everyone earns more in America, health workers included',
  doctorPremium: "Doctors' pay beyond that",
  providerAdmin: 'Paperwork inside hospitals and practices',
  supplies: 'Devices, supplies, buildings and equipment cost more',
  surplus: 'Surplus and profit of hospitals and practices',
};

type PeerValues = Params['peers'];

/** What a hospital is paid for. Medicare's price is further from prices abroad for some than others. */
export type Setting = 'stay' | 'operation' | 'test' | 'emergency' | 'infusion';
const SETTING: Record<string, Setting> = {
  inpatient: 'stay',
  birth: 'stay',
  newborn: 'stay',
  opSurgery: 'operation',
  opTests: 'test',
  emergency: 'emergency',
  opDrugs: 'infusion',
};
const PRICE_ABROAD = {
  stay: 'publicStayPrice',
  operation: 'publicOperationPrice',
  test: 'publicTestPrice',
  emergency: 'publicEmergencyPrice',
} as const;

/** The US health system boiled down to what the comparison needs, $ per person. */
export interface Summary {
  /** Hospital, physician and clinic care by kind and by whether a private plan pays. */
  care: {
    sector: Sector;
    /** Decides how much of it people get abroad. */
    kind: 'stay' | 'outpatient' | 'visit' | 'emergency' | 'infusion' | 'other';
    /** Hospital care only: decides what it costs abroad. */
    setting?: Setting;
    side: 'hospital' | 'physician' | 'other';
    isPrivate: boolean;
    money: number;
    /** The same care at Medicare prices. */
    atMedicare: number;
  }[];
  brand: number;
  generic: number;
  goods: number;
  longTerm: number;
  prevention: number;
  administration: number;
  shares: ReturnType<typeof costShares>;
  /** Average multiple of Medicare used for private hospital care. */
  hospitalMultiple: number;
}

export function summarise(base: Baseline, laborFile: unknown): Summary {
  const { world, outcome, accounts, calibration, targets, fit } = base;
  const P = world.params;
  const K = world.items.length;
  const S = SECTORS.length;
  const Q = PAYERS.length;
  const { split } = sectorWeights(world.items, calibration);
  // The OECD comparison used an earlier vintage of the US accounts; scale to its total.
  const perPerson = P.peers.usPerPerson / (accounts.total - accounts.investment);
  const cells = new Map<string, Summary['care'][number]>();
  let brand = 0;
  let generic = 0;
  const kindOf = (id: string, group: string): Summary['care'][number]['kind'] => {
    if (id === 'opDrugs' || id === 'clinicInfusions') return 'infusion';
    if (id === 'inpatient') return 'stay';
    if (
      id === 'birth' ||
      id === 'newborn' ||
      id === 'emergency' ||
      id === 'ambulance' ||
      id === 'mentalVisit'
    )
      return 'emergency';
    if (group === 'visit') return 'visit';
    if (group === 'outpatient') return 'outpatient';
    return 'other';
  };
  const groups = P.care.riskOrder;
  for (let c = 0; c < COVERAGES.length; c++)
    for (const item of world.items) {
      const isPrivate = c === COV.employer || c === COV.nongroup;
      for (let s = 0; s < S; s++) {
        const share = split[(c * K + item.index) * S + s]!;
        if (share === 0) continue;
        let money = 0;
        for (let b = 0; b < INCOME_BANDS.length; b++)
          for (let q = 0; q < Q; q++)
            money += outcome.spend[spendAt(world, c, b, item.index, q)]! * share * fit[s * Q + q]!;
        const sector = SECTORS[s]!;
        if (item.side === 'drug') {
          if (item.kind === 'generic') generic += money;
          else brand += money;
          continue;
        }
        // Medical goods are taken from the accounts below, and other care counts as long-term.
        if (sector === 'dme' || sector === 'nondurable' || sector === 'otherCare') continue;
        if (item.side !== 'hospital' && item.side !== 'physician' && sector !== 'dental') continue;
        const kind = sector === 'dental' ? 'other' : kindOf(item.id, groups[item.group]!);
        const side =
          sector === 'hospital' ? 'hospital' : sector === 'physician' ? 'physician' : 'other';
        const setting = side === 'hospital' ? SETTING[item.id] : undefined;
        if (side === 'hospital' && !setting) throw new Error(`no price abroad for ${item.id}`);
        const key = `${sector}|${kind}|${setting}|${isPrivate}`;
        const cell = cells.get(key) ?? {
          ...{ sector, kind, side, isPrivate, money: 0, atMedicare: 0 },
          ...(setting ? { setting } : {}),
        };
        cell.money += money;
        // Out-of-pocket scaling applies to the money, so apply the same ratio to its value.
        cell.atMedicare +=
          item.side === 'simple' ? money : outcome.value[c * K + item.index]! * share;
        cells.set(key, cell);
      }
    }
  // Money no simulated person generates behaves like public money with the sector's average mix.
  const rest = (sector: Sector): number => {
    const s = SECTORS.indexOf(sector);
    let sum = 0;
    for (let q = 0; q < Q; q++) sum += Math.max(0, accounts.notSimulated[s * Q + q]!);
    return sum;
  };
  for (const sector of ['hospital', 'physician', 'otherProf', 'dental'] as const) {
    const mine = [...cells.values()].filter((x) => x.sector === sector && !x.isPrivate);
    const total = mine.reduce((sum, x) => sum + x.money, 0);
    const extra = rest(sector);
    for (const x of mine) {
      const grow = 1 + extra / total;
      x.money *= grow;
      x.atMedicare *= grow;
    }
  }
  const all = (sector: Sector): number => (targets.matrix[sector]?.total ?? 0) * 1e6;
  const drugRest = rest('rx');
  const drugs = brand + generic;
  const scale = (x: number): number => x * perPerson;
  const hospital = [...cells.values()].filter((x) => x.isPrivate && x.side === 'hospital');
  return {
    care: [...cells.values()].map((x) => ({
      ...x,
      money: scale(x.money),
      atMedicare: scale(x.atMedicare),
    })),
    brand: scale(brand * (1 + drugRest / drugs)),
    generic: scale(generic * (1 + drugRest / drugs)),
    goods: scale(all('dme') + all('nondurable')),
    longTerm: scale(all('nursing') + all('homeHealth') + all('otherCare')),
    prevention: scale(accounts.publicHealth),
    administration: scale(
      accounts.overhead.private +
        accounts.overhead.medicare +
        accounts.overhead.medicaid +
        accounts.overhead.other +
        accounts.governmentAdmin,
    ),
    shares: costShares(base, laborFile),
    hospitalMultiple:
      hospital.reduce((s, x) => s + x.money, 0) / hospital.reduce((s, x) => s + x.atMedicare, 0),
  };
}

type Totals = Record<Category, number>;

/** What public plans abroad pay for this care where Medicare pays 1. */
const priceAbroad = (V: PeerValues, { side, setting }: Summary['care'][number]): number =>
  side === 'physician'
    ? V.physicianPrice
    : side === 'hospital' && setting !== 'infusion'
      ? V[PRICE_ABROAD[setting!]]
      : V.otherPay;

const volumeOf = (V: PeerValues, kind: Summary['care'][number]['kind']): number =>
  kind === 'stay'
    ? V.hospitalVolume
    : kind === 'outpatient'
      ? V.outpatientVolume
      : kind === 'visit'
        ? V.visitVolume
        : kind === 'infusion'
          ? V.drugVolume
          : kind === 'emergency'
            ? V.erVolume
            : 1;

/** Spending per person with some factors switched to peer values, seen through prices. */
function byPrice(U: Summary, V: PeerValues, on: ReadonlySet<string>, multiple: number): Totals {
  // A different reading of today's private price moves money between price and quantity.
  const restate = U.hospitalMultiple / multiple;
  let care = 0;
  for (const x of U.care) {
    let money = x.money;
    if (x.isPrivate && on.has('privatePrice') && x.kind !== 'infusion') {
      const at = x.side === 'hospital' ? x.atMedicare * restate : x.atMedicare;
      money = Math.min(money, at);
    } else if (x.isPrivate && on.has('privatePrice')) money = Math.min(money, x.atMedicare);
    if (on.has('publicPrice') && x.kind !== 'infusion') money *= priceAbroad(V, x);
    if (on.has('drugs') && x.kind === 'infusion') money *= V.brandDrugPrice;
    if (on.has('volume')) money *= volumeOf(V, x.kind);
    care += money;
  }
  return { care, ...others(U, V, on) };
}

function others(U: Summary, V: PeerValues, on: ReadonlySet<string>): Omit<Totals, 'care'> {
  const use = on.has('volume') ? V.drugVolume : 1;
  const brand = U.brand * use * (on.has('drugs') ? V.brandDrugPrice : 1);
  const generic = U.generic * use * (on.has('drugs') ? V.genericDrugPrice : 1);
  return {
    drugsAndGoods: brand + generic + U.goods,
    administration: on.has('payerAdmin') ? V.payerAdmin : U.administration,
    prevention: U.prevention,
    longTerm: U.longTerm * (on.has('longTerm') ? V.longTermSpending : 1),
  };
}

/** The same exercise, seen through who receives the money. */
function byIncome(
  U: Summary,
  V: PeerValues,
  on: ReadonlySet<string>,
  billing: Params['finance']['billing'],
): Totals {
  let care = 0;
  for (const sector of ['hospital', 'physician', 'otherProf', 'dental'] as const) {
    const rows = U.care.filter((x) => x.sector === sector);
    const money = rows.reduce((s, x) => s + x.money, 0);
    // Drugs given in clinics are bought at about the Medicare price and are part of supplies.
    const drugCost =
      rows.reduce((s, x) => s + (x.kind === 'infusion' ? Math.min(x.money, x.atMedicare) : 0), 0) /
      1.06;
    const share = U.shares[sector];
    const doctors =
      share.doctors *
      (on.has('wages') ? V.generalWages : 1) *
      (on.has('doctorPremium') ? V.physicianPay / V.generalWages : 1);
    const nurses = share.nurses * (on.has('wages') ? V.nursePay : 1);
    const pay = on.has('wages') ? V.otherPay : 1;
    const staff = (share.caregivers + share.office + share.support) * pay;
    // Paperwork, as a share of today's revenue.
    let paperwork = 0;
    if (on.has('providerAdmin'))
      paperwork =
        sector === 'hospital'
          ? Math.max(0, billing.hospitalAdminShare - V.hospitalAdminShare) * (1 - share.owners)
          : (sector === 'physician' ? billing.physicianShare : billing.otherShare) *
            (1 - V.billingRatio);
    const goods = on.has('supplies') ? V.suppliesPrice : 1;
    const drugs = drugCost * (on.has('drugs') ? V.brandDrugPrice : 1);
    const supplies =
      (Math.max(0, share.suppliers * money - drugCost) + share.buildings * money) * goods;
    const surplus = on.has('surplus') ? Math.min(share.owners, V.providerSurplus) : share.owners;
    // Different amounts of care, weighted by what each kind costs today.
    const plain = rows.filter((x) => x.kind !== 'infusion');
    const plainMoney = plain.reduce((s, x) => s + x.atMedicare, 0);
    const volume = on.has('volume')
      ? plain.reduce((s, x) => s + x.atMedicare * volumeOf(V, x.kind), 0) / plainMoney
      : 1;
    const drugVolume = on.has('volume') ? V.drugVolume : 1;
    // Supplies in the accounts can be smaller than the clinic drug bill; keep the total intact.
    const missing = Math.min(0, share.suppliers * money - drugCost);
    care +=
      (money * (doctors + nurses + staff - paperwork * pay + share.untraced + surplus) +
        supplies +
        missing) *
        volume +
      drugs * drugVolume;
  }
  return { care, ...others(U, V, on) };
}

/** Average effect of each factor over every order in which they could be switched. */
export function shapley(
  factors: readonly string[],
  value: (on: ReadonlySet<string>) => number,
): number[] {
  const n = factors.length;
  const cache = new Float64Array(1 << n);
  for (let mask = 0; mask < 1 << n; mask++)
    cache[mask] = value(new Set(factors.filter((_, k) => mask & (1 << k))));
  const factorial = [1];
  for (let k = 1; k <= n; k++) factorial.push(factorial[k - 1]! * k);
  return factors.map((_, k) => {
    let sum = 0;
    for (let mask = 0; mask < 1 << n; mask++) {
      if (mask & (1 << k)) continue;
      let size = 0;
      for (let m = mask; m; m &= m - 1) size += 1;
      sum +=
        ((factorial[size]! * factorial[n - size - 1]!) / factorial[n]!) *
        (cache[mask | (1 << k)]! - cache[mask]!);
    }
    return sum;
  });
}

export interface FactorResult {
  factor: Factor;
  label: string;
  /** $ per person of the gap it accounts for; negative means the US spends less here. */
  amount: number;
  low: number;
  high: number;
}

export interface RootCause {
  us: number;
  peers: number;
  gap: number;
  price: {
    factors: FactorResult[];
    unexplained: number;
    unexplainedLow: number;
    unexplainedHigh: number;
  };
  income: {
    factors: FactorResult[];
    unexplained: number;
    unexplainedLow: number;
    unexplainedHigh: number;
  };
  /** Per category: US today, peers in reality, and the US with every factor at peer values. */
  closure: { category: Category; label: string; us: number; peers: number; model: number }[];
  /** What a country as rich as the US would be expected to spend. */
  wealth: { expected: number; low: number; high: number };
}

/** Peer spending per person by category, moved from 2021 to 2023 with the total. */
export function peerCategories(V: PeerValues): Totals {
  const g = V.gapShares as Record<string, number[]>;
  const move = V.peerPerPerson / g.total![1]!;
  const known = g.care![1]! + g.drugsAndGoods![1]! + g.administration![1]! + g.prevention![1]!;
  return {
    care: g.care![1]! * move,
    drugsAndGoods: g.drugsAndGoods![1]! * move,
    administration: g.administration![1]! * move,
    prevention: g.prevention![1]! * move,
    longTerm: (g.total![1]! - known) * move,
  };
}

/** Draw every peer value from its range: lo and hi are read as the 5th and 95th percentile. */
function drawPeers(V: PeerValues, rng: Rng): PeerValues {
  const out = structuredClone(V) as Record<string, unknown>;
  for (const [key, leaf] of Object.entries(raw.peers)) {
    if (typeof leaf !== 'object' || !('lo' in leaf) || !('hi' in leaf)) continue;
    const { v, lo, hi } = leaf as { v: number; lo: number; hi: number };
    const z = rng.normal() / 1.645;
    out[key] = z < 0 ? v + z * (v - lo) : v + z * (hi - v);
  }
  return out as PeerValues;
}

export function explainGap(base: Baseline, laborFile: unknown, draws = 300): RootCause {
  const P = base.world.params;
  const V = P.peers;
  const U = summarise(base, laborFile);
  const sum = (t: Totals): number => CATEGORIES.reduce((s, c) => s + t[c], 0);
  const none = new Set<string>();
  const us = sum(byPrice(U, V, none, U.hospitalMultiple));
  const gap = us - V.peerPerPerson;

  const views = {
    price: (peer: PeerValues, on: ReadonlySet<string>, m: number): Totals =>
      byPrice(U, peer, on, m),
    income: (peer: PeerValues, on: ReadonlySet<string>): Totals =>
      byIncome(U, peer, on, P.finance.billing),
  };
  const rng = new Rng();
  const range = raw.markets.bargaining.hospitalMultiple;
  const solve = (view: keyof typeof views, factors: readonly Factor[]): RootCause['price'] => {
    const run = (peer: PeerValues, m: number): number[] =>
      shapley(factors, (on) => sum(views[view](peer, on, m))).map((x) => -x);
    const central = run(V, U.hospitalMultiple);
    const samples: number[][] = [];
    for (let d = 0; d < draws; d++) {
      rng.seed(base.world.seed, d, DRAW.market * 10 + 9);
      const z = rng.normal() / 1.645;
      const m =
        U.hospitalMultiple *
        (z < 0 ? 1 + z * (1 - range.lo / range.v) : 1 + z * (range.hi / range.v - 1));
      const got = run(drawPeers(V, rng), m);
      samples.push([...got, gap - got.reduce((s, x) => s + x, 0)]);
    }
    const at = (k: number, p: number): number => {
      const list = samples.map((s) => s[k]!).sort((a, b) => a - b);
      return list[Math.floor(p * (list.length - 1))]!;
    };
    return {
      factors: factors.map((factor, k) => ({
        factor,
        label: FACTOR_LABEL[factor],
        amount: central[k]!,
        low: at(k, 0.1),
        high: at(k, 0.9),
      })),
      unexplained: gap - central.reduce((s, x) => s + x, 0),
      unexplainedLow: at(factors.length, 0.1),
      unexplainedHigh: at(factors.length, 0.9),
    };
  };
  const price = solve('price', PRICE_FACTORS);
  const income = solve('income', INCOME_FACTORS);

  const now = byPrice(U, V, none, U.hospitalMultiple);
  const then = byPrice(U, V, new Set(PRICE_FACTORS), U.hospitalMultiple);
  const real = peerCategories(V);
  const richer = raw.peers.gdpPerPersonRatio;
  const elastic = raw.peers.incomeElasticity;
  return {
    us,
    peers: V.peerPerPerson,
    gap,
    price,
    income,
    closure: CATEGORIES.map((category) => ({
      category,
      label: CATEGORY_LABEL[category],
      us: now[category],
      peers: real[category],
      model: then[category],
    })),
    wealth: {
      expected: V.peerPerPerson * richer.v ** elastic.v,
      low: V.peerPerPerson * richer.lo ** elastic.lo,
      high: V.peerPerPerson * richer.hi ** elastic.hi,
    },
  };
}

export interface PriceExperiment {
  id: string;
  label: string;
  /** Average private hospital price, multiple of Medicare. */
  price: number;
}

/** Why the US pays more, and why private plans pay hospitals more than Medicare does. */
export interface Why {
  gap: RootCause;
  prices: PriceExperiment[];
  dollar: PrivateDollar;
}

/**
 * Why can a hospital charge a private plan twice what Medicare pays? Remove one feature of
 * the market at a time and see how far the average price moves.
 */
export function priceExperiments(base: Baseline): PriceExperiment[] {
  const { world } = base;
  const P = world.params.markets;
  const average = P.bargaining.hospitalMultiple;
  /** The average price when deals are made on other terms. */
  const under = (change: (now: Terms, market: Market) => Terms): number =>
    average * averagePrice(P, world.map, hospitalPrices(P, world.map, world.seed, change));
  const cost = 1 - world.params.finance.hospital.medicareMargin;
  const reach = world.params.levers.outOfNetworkReach;
  const { medicare: shortfall, paid } = privateDollar(base);
  return [
    { id: 'today', label: 'Today', price: average },
    {
      id: 'full-cost',
      label: "Medicare pays all that its patients' care costs",
      price: average * (1 - (world.params.levers.costShift * shortfall) / paid),
    },
    {
      id: 'competition',
      label: 'Every market has at least five equal hospital systems',
      price: under((t) => ({ ...t, share: Math.min(t.share, 0.2) })),
    },
    {
      id: 'incentive',
      label: "Insurers spend employers' money as carefully as their own",
      price: under((t) => ({ ...t, self: 0 })),
    },
    {
      id: 'big-insurer',
      label: 'One insurer negotiates for 80% of private patients in every market',
      // Few real markets go beyond 80%, so the measured slope is not stretched further.
      price: under((t, m) => ({ ...t, insurer: Math.max(...m.insurerShare, 0.8) })),
    },
    {
      id: 'fallback',
      label: "The law sets Medicare's price for when talks fail",
      price: average + reach * (1 - average),
    },
    { id: 'cost', label: "Hospitals' average cost, for comparison", price: cost },
  ];
}
