// How a price gets set.
//
// Public programs announce a price. Private insurers negotiate one, hospital system by
// hospital system. A deal is worth a lot to both sides, and they split what it is worth:
//
//     price = variable cost + the hospital's part of what the insurer would lose without it
//
// The second term is the "dependence" of the buyer. It rises with the hospital's local
// market share, falls with the insurer's, and is large even in competitive markets because
// employers want broad networks and patients rarely see or pay the price.
//
// If the law fixes what happens when talks fail, the negotiated price is pulled toward that
// fallback. Medicare Advantage shows how strongly: the same private insurers and the same
// hospitals agree on about Medicare's own price. A hospital that refuses must accept Medicare
// rates anyway, and members can go back to traditional Medicare.
import type { Item } from './care.ts';
import { stateOf } from './filings.ts';
import type { Hospital, Market, MarketMap } from './markets.ts';
import type { Params } from './params.ts';
import type { Policy } from './policy.ts';
import { DRAW } from './population.ts';
import { Rng } from './rng.ts';

export interface PriceBook {
  /** Hospital price relative to the national commercial average: [hospital][insurer][self-insured]. */
  hospital: Float64Array;
  /** The same for each hospital, on average over the insurers it deals with. */
  byHospital: Float64Array;
  /** Physician price relative to the national commercial average: [market][insurer]. */
  physician: Float64Array;
  /** National average commercial hospital price, multiple of Medicare. */
  averageHospital: number;
  insurers: number;
}

export const hospitalIndex = (
  book: PriceBook,
  hospital: number,
  insurer: number,
  self: boolean,
): number => (hospital * book.insurers + insurer) * 2 + (self ? 1 : 0);

/** What the two sides of a deal bring to the table. */
export interface Terms {
  /** The hospital system's share of local hospital stays. */
  share: number;
  /** The insurer's share of local private patients. */
  insurer: number;
  /** 1 if an employer pays the claims itself, else 0. */
  self: number;
}

/** People who use a hospital, under any plan. */
const usersOf = (map: MarketMap, h: Hospital): number =>
  map.markets[h.market]!.population * h.share;

/**
 * Each hospital's average private price today, relative to the national average. Insurance claims
 * show it for most hospitals. They cover only some of the patients, so a price counts by how far it
 * can be trusted, and the rest is what hospitals like it get in the state. Where claims show
 * nothing, that is all there is to go by, and chance moves the price up or down.
 */
export function pricesToday(P: Params['markets'], map: MarketMap, seed: number): number[] {
  const B = P.bargaining;
  const { hospitals } = map;
  /** Average of some hospitals' prices, counting the people who use them. */
  const average = (list: readonly Hospital[], price: (h: Hospital) => number): number =>
    list.reduce((s, h) => s + usersOf(map, h) * price(h), 0) /
    list.reduce((s, h) => s + usersOf(map, h), 0);
  const known = hospitals.filter((h) => h.filing.claim?.price !== undefined);

  // What hospitals like this one get: the average of the state, moved by what sets them apart.
  const lucks = marketLucks(map, seed);
  const apart = hospitals.map((h) => {
    const chance = B.marketSpread * lucks[h.market]! + B.systemSpread * h.system.luck;
    return Math.exp(
      B.concentrationSlope * h.system.share +
        B.costSlope * h.against.cost +
        B.marginSlope * h.against.margin +
        (h.filing.kind === 'c' ? B.smallRural : 0) +
        (h.filing.claim?.price === undefined ? chance : 0),
    );
  });
  const usual = new Float64Array(hospitals.length);
  for (const [state, list] of Map.groupBy(hospitals, (h) => stateOf(h.filing))) {
    const level = (P.privatePriceByState as Record<string, number>)[state]! / 100;
    const scale = level / average(list, (h) => apart[h.id]!);
    for (const h of list) usual[h.id] = scale * apart[h.id]!;
  }
  // The averages by state are for 2022, the claims for 2020 to 2022, when prices were a bit lower.
  const since =
    known.length > 0
      ? average(known, (h) => h.filing.claim!.price!) / average(known, (h) => usual[h.id]!)
      : 1;

  const prices = hospitals.map((h) => {
    const like = since * usual[h.id]!;
    const { price, seen = 0 } = h.filing.claim ?? {};
    if (price === undefined) return like;
    const weight = (P.claims.trust * seen) / (seen + P.claims.enough);
    return like * (price / like) ** weight;
  });
  const all = average(hospitals, (h) => prices[h.id]!);
  return prices.map((x) => x / all);
}

/**
 * Every hospital's price for every insurer, relative to today's national average, in the order of
 * a PriceBook. Insurers differ in what they pay a hospital, and on average it gets its own price.
 * `change` alters the terms of a deal: prices then move from today's level.
 */
export function hospitalPrices(
  P: Params['markets'],
  map: MarketMap,
  seed: number,
  change?: (now: Terms, market: Market) => Terms,
): Float64Array {
  const B = P.bargaining;
  const n = P.insurers.length;
  const own = pricesToday(P, map, seed);
  const out = new Float64Array(map.hospitals.length * n * 2);
  const price = (t: Terms): number =>
    Math.exp(
      B.concentrationSlope * t.share - B.insurerSlope * t.insurer + B.selfInsuredPenalty * t.self,
    );
  for (const h of map.hospitals) {
    const m = map.markets[h.market]!;
    let people = 0;
    let paid = 0;
    for (let k = 0; k < n; k++)
      for (const self of [0, 1]) {
        const now = { share: h.system.share, insurer: m.insurerShare[k]!, self };
        const w = weightOf(P, map, h.id, k, self);
        people += w;
        paid += w * price(now);
        out[(h.id * n + k) * 2 + self] = price(change ? change(now, m) : now);
      }
    const scale = (own[h.id]! * people) / paid;
    for (let k = 0; k < n * 2; k++) out[h.id * n * 2 + k]! *= scale;
  }
  return out;
}

/** People who use a hospital with a given insurer and kind of plan. */
const weightOf = (
  P: Params['markets'],
  map: MarketMap,
  hospital: number,
  insurer: number,
  self: number,
): number => {
  const h = map.hospitals[hospital]!;
  return (
    usersOf(map, h) *
    map.markets[h.market]!.insurerShare[insurer]! *
    (self ? P.selfInsuredShare : 1 - P.selfInsuredShare)
  );
};

/** National average of a list of hospital prices in the order of a PriceBook. */
export function averagePrice(P: Params['markets'], map: MarketMap, prices: Float64Array): number {
  const n = P.insurers.length;
  let people = 0;
  let paid = 0;
  prices.forEach((price, at) => {
    const w = weightOf(P, map, Math.floor(at / (n * 2)), Math.floor(at / 2) % n, at % 2);
    people += w;
    paid += w * price;
  });
  return paid / people;
}

/** Average of a list of hospital prices in the order of a PriceBook, for each hospital. */
function averageByHospital(
  P: Params['markets'],
  map: MarketMap,
  prices: Float64Array,
): Float64Array {
  const n = P.insurers.length;
  return Float64Array.from(map.hospitals, ({ id }) => {
    let people = 0;
    let paid = 0;
    for (let x = 0; x < n * 2; x++) {
      const w = weightOf(P, map, id, Math.floor(x / 2), x % 2);
      people += w;
      paid += w * prices[id * n * 2 + x]!;
    }
    return paid / people;
  });
}

/** What private plans pay hospitals today, on average over the state each hospital is in. */
export function usualPrices(P: Params['markets'], map: MarketMap, seed: number): number[] {
  const own = pricesToday(P, map, seed);
  const usual: number[] = [];
  for (const list of Map.groupBy(map.hospitals, (h) => stateOf(h.filing)).values()) {
    let people = 0;
    let paid = 0;
    for (const h of list) {
      people += usersOf(map, h);
      paid += usersOf(map, h) * own[h.id]!;
    }
    for (const h of list) usual[h.id] = paid / people;
  }
  return usual;
}

/** What makes a place dearer or cheaper than its hospitals and insurers explain. */
const marketLucks = (map: MarketMap, seed: number): number[] => {
  const rng = new Rng();
  return map.markets.map((m) => rng.seed(seed, m.id, DRAW.market * 10 + 1).normal());
};

export function buildPrices(
  P: Params['markets'],
  map: MarketMap,
  policy: Policy,
  /** Average cost of hospital care in multiples of the Medicare rate. */
  averageCost: number,
  seed: number,
): PriceBook {
  const B = P.bargaining;
  const insurers = P.insurers.length;
  const average = B.hospitalMultiple;
  // An antitrust limit splits any larger system into independent rivals of that size, so each of
  // its hospitals now bargains with at most the permitted share behind it.
  const { maxSystemShare: limit = 1, carefulInsurers } = policy;
  const hospital = hospitalPrices(P, map, seed, (t) => ({
    ...t,
    share: Math.min(t.share, limit),
    self: carefulInsurers ? 0 : t.self,
  }));
  if (policy.buyerDependence !== undefined) {
    // price = variable cost + dependence, in multiples of Medicare
    const cost = B.variableCostShare * averageCost;
    const { buyerDependence } = policy;
    hospital.forEach((x, at) => {
      hospital[at] = (cost + (x * average - cost) * buyerDependence) / average;
    });
  }
  const { openContracts, usualPriceFallback: reach } = policy;
  if (openContracts) hospital.forEach((x, at) => (hospital[at] = x * openContracts.hospital));
  if (reach !== undefined) {
    const usual = usualPrices(P, map, seed);
    hospital.forEach((x, at) => {
      hospital[at] = x - reach * Math.max(0, x - usual[Math.floor(at / (insurers * 2))]!);
    });
  }

  // Physicians: hospital-owned practices charge more; part of the market effect carries over.
  const physician = new Float64Array(map.markets.length * insurers);
  const lucks = marketLucks(map, seed);
  const level = P.privatePriceByState as Record<string, number>;
  let people = 0;
  let paid = 0;
  for (const m of map.markets) {
    const place =
      m.hospitals.reduce((s, h) => s + h.share * Math.log(level[stateOf(h.filing)]! / 100), 0) +
      B.marketSpread * lucks[m.id]!;
    m.insurerShare.forEach((share, k) => {
      const x = Math.exp(
        0.6 * place -
          0.5 * B.insurerSlope * share +
          Math.log(1 + P.physicianEmployedPremium * m.employedPhysicians),
      );
      physician[m.id * insurers + k] = x;
      people += m.population * share;
      paid += m.population * share * x;
    });
  }
  const scale =
    (people / paid) * (policy.physicianPriceFactor ?? 1) * (openContracts?.physician ?? 1);
  for (let x = 0; x < physician.length; x++) physician[x]! *= scale;
  const byHospital = averageByHospital(P, map, hospital);
  return { hospital, byHospital, physician, averageHospital: average, insurers };
}

/** Average price of an outpatient service when hospitals are paid the office price for it. */
export function siteNeutralFactor(P: Params['levers'], id: string): number {
  const office = (P.siteNeutral as Record<string, number>)[id];
  const eligible = (P.siteNeutralEligible as Record<string, number>)[id];
  return office === undefined || eligible === undefined ? 1 : 1 - eligible * (1 - office);
}

/** Price a commercial plan pays for one unit, as a multiple of the Medicare rate. */
export function commercialMultiple(
  P: Params['levers'],
  item: Item,
  relative: number,
  policy: Policy,
): number {
  if (item.side === 'hospital' && policy.uniformHospitalPrice !== undefined)
    return policy.uniformHospitalPrice;
  let multiple = item.ratio * relative;
  if (item.side === 'hospital') {
    if (policy.siteNeutral) multiple *= siteNeutralFactor(P, item.id);
    if (policy.outOfNetworkCap !== undefined && multiple > policy.outOfNetworkCap)
      multiple += P.outOfNetworkReach * (policy.outOfNetworkCap - multiple);
    if (policy.hospitalCap !== undefined) multiple = Math.min(multiple, policy.hospitalCap);
  } else if (item.side === 'physician' && policy.physicianCap !== undefined) {
    multiple = Math.min(multiple, policy.physicianCap);
  }
  return multiple;
}
