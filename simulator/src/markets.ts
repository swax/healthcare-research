// Local markets: the real hospitals and the areas they serve, which hospitals negotiate together,
// and how large each insurer is locally.
//
// The hospitals, their size and their patients are real, and so are their owners if RAND's list of
// them is at hand. Otherwise owners are told from the hospitals' names. How strong each insurer is in
// a given place is not known: it is filled in so that the country as a whole matches published
// statistics. What is worked out from it says something about the country, never about one town.
import { type Filing, type Filings, type Workload, workloads } from './filings.ts';
import type { Params } from './params.ts';
import { DRAW } from './population.ts';
import { Rng } from './rng.ts';

/** Hospitals of one area that negotiate together. */
export interface HospitalSystem {
  id: number;
  /** Share of all hospital stays in the area. */
  share: number;
  /** Unexplained part of its negotiating strength (log scale). */
  luck: number;
}

export interface Hospital extends Workload {
  /** Position in the list of hospitals. */
  id: number;
  filing: Filing;
  market: number;
  system: HospitalSystem;
  /** Share of all hospital stays in the area. */
  share: number;
}

export interface Market {
  id: number;
  rural: boolean;
  /** People its hospitals serve: the nation divided up by hospital stays. */
  population: number;
  hospitals: Hospital[];
  systems: HospitalSystem[];
  /** Local market share of each insurer, in the order of params.markets.insurers. */
  insurerShare: number[];
  /** Share of physician services from hospital-owned practices. */
  employedPhysicians: number;
}

export interface MarketMap {
  markets: Market[];
  hospitals: Hospital[];
  /** Whether hospitals are grouped by their real owners or by their names. */
  ownersKnown: boolean;
  /** Cumulative population shares, for placing households. */
  cumulative: Float64Array;
}

const sum = (list: readonly number[]): number => list.reduce((s, x) => s + x, 0);

/** People who use a hospital, under any plan. */
export const usersOf = (map: MarketMap, h: Hospital): number =>
  map.markets[h.market]!.population * h.share;

/**
 * Hospitals of one area that belong to the same system, as positions in the reports. A hospital that
 * RAND does not list, such as a children's hospital, goes with those that share a name with it.
 */
function byOwner({ areas, hospitals }: Filings): number[][][] {
  const place = (f: Filing): string => `${f.area} ${f.family}`;
  const namesakes = new Map<string, string>();
  // The largest hospital of a name comes first, and decides.
  for (const f of hospitals)
    if (f.claim?.system && !namesakes.has(place(f))) namesakes.set(place(f), f.claim.system);
  const owner = (f: Filing): string =>
    f.claim ? (f.claim.system ?? f.id) : (namesakes.get(place(f)) ?? `name ${f.family}`);
  const groups = areas.map(() => new Map<string, number[]>());
  hospitals.forEach((f, id) => {
    const area = groups[f.area]!;
    area.set(owner(f), [...(area.get(owner(f)) ?? []), id]);
  });
  return groups.map((area) => [...area.values()]);
}

/** The same without a list of owners: hospitals of one area with a name in common. */
function byName(filings: Filings, dominated: number, rng: Rng): number[][][] {
  const areas: number[][][] = filings.areas.map(() => []);
  filings.hospitals.forEach((f, id) => (areas[f.area]![f.family] ??= []).push(id));
  // Names miss some owners. Groups are joined in the metro areas that come closest to having one
  // dominant system, until as many have one as in reality.
  const size = (group: number[]): number => sum(group.map((id) => filings.hospitals[id]!.stays));
  const largest = (area: number[][]): number => {
    const sizes = area.map(size);
    return Math.max(...sizes) / sum(sizes);
  };
  const metros = areas.filter((_, k) => !filings.areas[k]!.rural);
  const contested = metros.filter((m) => largest(m) < 0.5).sort((a, b) => largest(b) - largest(a));
  const missing = Math.round(dominated * metros.length) - (metros.length - contested.length);
  for (const metro of contested.slice(0, Math.max(0, missing))) {
    metro.sort((a, b) => size(b) - size(a));
    while (largest(metro) < 0.5)
      metro[0]!.push(...metro.splice(1 + rng.int(metro.length - 1), 1)[0]!);
  }
  return areas;
}

export function buildMarkets(
  P: Params['markets'],
  filings: Filings,
  population: number,
  seed: number,
): MarketMap {
  const rng = new Rng();
  const ownersKnown = filings.hospitals.some((f) => f.claim);
  const areas = ownersKnown
    ? byOwner(filings)
    : byName(filings, P.dominantSystem, rng.seed(seed, 0, DRAW.market * 10 + 4));
  const work = workloads(P, filings.hospitals);
  const staysAt = (id: number): number => filings.hospitals[id]!.stays;
  const allStays = sum(filings.hospitals.map((f) => f.stays));

  const hospitals: Hospital[] = [];
  let systems = 0;
  const markets = areas.map((groups, market): Market => {
    const stays = sum(groups.flat().map(staysAt));
    const people = (population * stays) / allStays;
    const local = groups.map((group): HospitalSystem => {
      const id = systems++;
      const luck = rng.seed(seed, id, DRAW.market * 10 + 5).normal();
      const system = { id, share: sum(group.map(staysAt)) / stays, luck };
      for (const h of group)
        hospitals[h] = {
          ...work[h]!,
          id: h,
          filing: filings.hospitals[h]!,
          market,
          system,
          share: staysAt(h) / stays,
        };
      return system;
    });
    rng.seed(seed, market, DRAW.market);
    const tilt = (people / 1e6) ** -P.dominantInsurerTilt;
    const insurers = P.insurers.map(
      (ins, k) => ins.share * Math.exp(ins.spread * rng.normal()) * (k === 0 ? tilt : 1),
    );
    const allInsurers = sum(insurers);
    return {
      id: market,
      rural: filings.areas[market]!.rural,
      population: people,
      hospitals: groups.flat().map((h) => hospitals[h]!),
      systems: local,
      insurerShare: insurers.map((x) => x / allInsurers),
      employedPhysicians: Math.min(
        0.95,
        Math.max(0.15, P.physicianEmployedShare + 0.15 * rng.normal()),
      ),
    };
  });

  const cumulative = new Float64Array(markets.length);
  let people = 0;
  markets.forEach((m, k) => {
    people += m.population / population;
    cumulative[k] = people;
  });
  return { markets, hospitals, ownersKnown, cumulative };
}

/** Market a uniform draw lands in. */
export function marketAt(map: MarketMap, u: number): number {
  const c = map.cumulative;
  let lo = 0;
  let hi = c.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (c[mid]! < u) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
