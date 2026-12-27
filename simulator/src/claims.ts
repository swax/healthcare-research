// What private plans really pay each hospital, and what goes with a high price. Nothing here is
// simulated: prices from insurance claims (RAND) are set beside the hospitals' own reports.
//
//   - Do hospitals that get more from private plans keep more, or spend more?
//   - Does the price follow the patients, the local market, or who owns the hospital?
//   - Do hospitals with many public patients charge private plans more to make up for it?
//   - Do claims and the hospitals' own books agree?
//
// These are comparisons, not experiments. Where two things go together, either can be the cause.
// Only groups of hospitals are reported: RAND does not allow passing on its prices by hospital.
import { type Filings, stateOf } from './filings.ts';
import { apartFrom, fit } from './fit.ts';
import { buildMarkets, type Hospital } from './markets.ts';
import type { Params } from './params.ts';
import {
  careShare,
  kept,
  leftForPrivate,
  type Measured,
  perUnit,
  readRows,
  isMeasured,
} from './reported.ts';

/** General hospitals that have something in common. */
export interface PriceGroup {
  hospitals: number;
  /** What private plans pay according to claims, multiple of Medicare. */
  price: number;
  /** What the hospitals' own books leave for private patients, in the same measure. */
  books: number;
  /** Share of income kept, and share of the hospitals that spend more than they take in. */
  kept: number;
  losing: number;
  /** Spending on patients per unit of care, relative to all hospitals. */
  cost: number;
  medicare: number;
  medicaid: number;
  /** Share of local stays that the owner has. */
  local: number;
  /** Share of the hospitals that are not part of a system. */
  alone: number;
  /** Share of the rated hospitals that Medicare gives four or five stars. */
  good: number;
}

/** What goes with 10 points or 10% more of something, and how far off that may be. */
export interface Change {
  change: number;
  give: number;
}

/**
 * How much higher prices are, in %, beside hospitals of about the same size that have 10 points
 * less of something. The question is put in several ways, because each has its flaws.
 */
export interface Reading {
  label: string;
  /** Patients on public programs or without insurance. */
  public: Change;
  /** Of these, the ones hospitals lose most on: those on Medicaid or without insurance. */
  poor: Change;
  /** The owner's share of local stays. */
  local: Change;
}

export interface ClaimsReport {
  /** Hospitals with a price, and their part of all beds and of all care for private patients. */
  hospitals: number;
  beds: number;
  care: number;
  /** Hospitals whose owner is known, how many of them stand alone, and the number of systems. */
  listed: number;
  alone: number;
  systems: number;
  /** Metro areas where one owner has at least half of all stays. */
  dominated: number;
  /** Fifths of the hospitals, from the lowest private prices to the highest. */
  fifths: PriceGroup[];
  /** By kind of owner, with its part of all hospital care in the country. */
  owners: (PriceGroup & { label: string; ofAllCare: number })[];
  /**
   * How much more, as a share, private plans pay for-profit and public hospitals than nonprofit
   * ones of the same state, size, teaching role, local share and share of poor patients.
   */
  besideNonprofit: { forProfit: Change; public: Change };
  /** Hospitals in metro areas whose owner has less than this share of the local stays. */
  byShare: (PriceGroup & { below: number })[];
  /** Share of the price differences between hospitals that goes with each of these. */
  follows: { sisters: number; state: number; reports: number; patients: number; local: number };
  readings: Reading[];
  /** How much more is spent on the same care, in %, where higher prices bring in 10% more for it. */
  spent: (Change & { label: string })[];
  /** Metro areas with three owners or more: the dearest one's price relative to the cheapest's. */
  sameCity: { metros: number; ratio: number };
  /**
   * What the model takes from all this, see `pricesToday`: how much the log of the price changes
   * with one more unit of each, within states and with the others held constant.
   */
  used: Record<'local' | 'cost' | 'kept' | 'smallRural', Change>;
}

/** Shares of the local stays at which the groups of `byShare` begin and end. */
const SHARES = [0, 0.1, 0.25, 0.5, Infinity];

const sum = <T>(list: readonly T[], f: (x: T) => number): number =>
  list.reduce((s, x) => s + f(x), 0);

export type Case = Measured & { h: Hospital; price: number; seen: number };

/**
 * General hospitals with a price in claims, their books and their place in the market. Small rural
 * hospitals are kept apart: Medicare pays them by other rules, so their prices relative to
 * Medicare's mean something else.
 */
export function priceCases(P: Params['markets'], filings: Filings): Case[] {
  const map = buildMarkets(P, filings, 1, 1);
  return readRows(P, filings)
    .map((r, k) => ({ ...r, ...r.f.claim, h: map.hospitals[k]! }))
    .filter(
      (r): r is typeof r & Case => r.f.kind === 'g' && isMeasured(r) && r.price !== undefined,
    );
}
/** A price from few patients says little, and a large hospital matters more than a small one. */
export const trust =
  (P: Params['markets']) =>
  (r: Case): number =>
    (Math.sqrt(r.w.care.private) * r.seen) / (r.seen + P.claims.enough);

export function readClaims(P: Params['markets'], filings: Filings): ClaimsReport {
  const map = buildMarkets(P, filings, 1, 1);
  const rows = readRows(P, filings);
  const all = rows.map((r, k) => ({ ...r, h: map.hospitals[k]!, claim: r.f.claim }));
  const listed = all.filter((r) => r.claim);
  const priced = all.filter((r) => r.claim?.price !== undefined);
  const cases = priceCases(P, filings);

  const usual = perUnit(cases, (r) => r.w.cost);
  const group = (list: Case[]): PriceGroup => ({
    hospitals: list.length,
    price: sum(list, (r) => r.price * r.w.care.private) / sum(list, (r) => r.w.care.private),
    books: leftForPrivate(P, list),
    kept: kept(list),
    losing: list.filter((r) => r.w.margin < 0).length / list.length,
    cost: perUnit(list, (r) => r.w.cost) / usual,
    medicare: perUnit(list, (r) => careShare(r, 'medicare', 'advantage')),
    medicaid: perUnit(list, (r) => careShare(r, 'medicaid')),
    local: perUnit(list, (r) => r.h.system.share),
    alone: list.filter((r) => !r.f.claim!.system).length / list.length,
    good:
      list.filter((r) => r.f.claim!.stars! >= 4).length /
      list.filter((r) => r.f.claim!.stars !== undefined).length,
  });
  const sorted = [...cases].sort((a, b) => a.price - b.price);
  const at = (k: number): number => Math.round((k * sorted.length) / 5);

  const weightOf = trust(P);
  const state = (r: Case): string => stateOf(r.f);
  const area = (r: Case): number => r.f.area;
  const company = (r: Case): string => r.f.claim!.system ?? r.f.id;
  const size = (r: Case): number => Math.log(r.f.beds);
  const local = (r: Case): number => r.h.system.share;
  const poorShare = (r: Case): number => careShare(r, 'medicaid', 'uninsured');
  const publicShare = (r: Case): number =>
    careShare(r, 'medicare', 'advantage', 'medicaid', 'uninsured');
  const reading = (
    label: string,
    price: (r: Case) => number | undefined,
    within: (r: Case) => unknown,
  ): Reading => {
    const list = cases.filter((r) => price(r) !== undefined);
    const rise = (cause: (r: Case) => number): Change => {
      const { slopes, give } = fit({
        effect: list.map((r) => Math.log(price(r)!)),
        causes: [list.map(cause), list.map(size)],
        weight: list.map(weightOf),
        within: list.map(within),
        alike: list.map(company),
      });
      return { change: 0.1 * slopes[0]!, give: 0.1 * give[0]! };
    };
    return { label, public: rise(publicShare), poor: rise(poorShare), local: rise(local) };
  };

  const spent = (label: string, owner: string): ClaimsReport['spent'][number] => {
    const list = cases.filter((r) => r.f.owner === owner);
    const { slopes, give } = fit({
      effect: list.map((r) => Math.log(r.w.cost)),
      causes: [list.map((r) => Math.log(r.w.income))],
      // Income and spending come from the same report and share its errors. The price does not.
      instead: [list.map((r) => Math.log(r.price))],
      weight: list.map((r) => (r.w.units * r.seen) / (r.seen + P.claims.enough)),
      within: list.map(state),
      alike: list.map(company),
    });
    return { label, change: 0.1 * slopes[0]!, give: 0.1 * give[0]! };
  };

  const owned = (owner: string) => (r: Case) => (r.f.owner === owner ? 1 : 0);
  const teaching = (r: Case): number => Math.min(1, r.f.residents / r.f.beds);
  const beside = fit({
    effect: cases.map((r) => Math.log(r.price)),
    causes: [owned('f'), owned('g'), size, local, teaching, poorShare].map((f) => cases.map(f)),
    weight: cases.map(weightOf),
    within: cases.map(state),
    alike: cases.map(company),
  });
  /** A difference of logarithms as a share of the price of a nonprofit hospital. */
  const dearer = (k: number): Change => {
    const times = Math.exp(beside.slopes[k]!);
    return { change: times - 1, give: times * beside.give[k]! };
  };

  // What the price follows. Prices from under $1 million of care are too shaky for this.
  const sure = cases.filter((r) => r.seen >= 1);
  const prices = sure.map((r) => Math.log(r.price));
  const weight = sure.map(weightOf);
  const explained = (...causes: ((r: Case) => number)[]): number =>
    fit({
      effect: prices,
      causes: causes.map((f) => sure.map(f)),
      weight,
      alike: sure.map(company),
    }).explained;
  /** How well the other hospitals of its state predict a hospital's price. */
  const byState = (): number => {
    const states = Map.groupBy(
      sure.map((_, k) => k),
      (k) => state(sure[k]!),
    );
    const off = apartFrom(prices, weight);
    let left = 0;
    for (const list of states.values())
      for (const k of list) {
        const others = list.filter((j) => j !== k);
        const guess =
          others.length > 0
            ? sum(others, (j) => weight[j]! * off[j]!) / sum(others, (j) => weight[j]!)
            : 0;
        left += weight[k]! * (off[k]! - guess) ** 2;
      }
    return (
      1 -
      left /
        sum(
          off.map((e, k) => weight[k]! * e * e),
          Number,
        )
    );
  };
  /** How much hospitals of one owner in one area have in common, beyond what any two have. */
  const sisters = (): number => {
    const families = [...Map.groupBy(sure, (r) => r.h.system.id).values()].filter(
      (list) => list.length > 1,
    );
    const spread = (list: Case[]): number => {
      const logs = list.map((r) => Math.log(r.price));
      const middle = sum(logs, Number) / logs.length;
      return sum(logs, (x) => (x - middle) ** 2);
    };
    const members = families.flat();
    const among = sum(families, spread) / (members.length - families.length);
    return 1 - among / (spread(members) / (members.length - 1));
  };

  // All hospitals with a price this time, small rural ones too.
  const every = priced.map((r) => ({ ...r, price: r.claim!.price!, seen: r.claim!.seen! }) as Case);
  const drivers = fit({
    effect: every.map((r) => Math.log(r.price)),
    causes: [
      every.map(local),
      every.map((r) => r.h.against.cost),
      every.map((r) => r.h.against.margin),
      every.map((r) => (r.f.kind === 'c' ? 1 : 0)),
    ],
    weight: every.map(weightOf),
    within: every.map(state),
    alike: every.map(company),
  });
  const nth = (k: number): Change => ({
    change: drivers.slopes[k]!,
    give: drivers.give[k]!,
  });

  const inMetro = (k: number): boolean => !filings.areas[k]!.rural;
  const cities = [...Map.groupBy(sure, area)]
    .filter(([k]) => inMetro(k))
    .map(([, list]) =>
      [...Map.groupBy(list, (r) => r.h.system.id).values()].map(
        (own) => sum(own, (r) => r.price * r.w.care.private) / sum(own, (r) => r.w.care.private),
      ),
    )
    .filter((owners) => owners.length >= 3)
    .map((owners) => Math.max(...owners) / Math.min(...owners))
    .sort((a, b) => a - b);
  const metros = map.markets.filter((m) => !m.rural);

  return {
    hospitals: priced.length,
    beds: sum(priced, (r) => r.f.beds) / sum(all, (r) => r.f.beds),
    care: sum(priced, (r) => r.w.care.private) / sum(all, (r) => r.w.care.private),
    listed: listed.length,
    alone: listed.filter((r) => !r.claim!.system).length,
    systems: new Set(listed.map((r) => r.claim!.system).filter(Boolean)).size,
    dominated: metros.filter((m) => m.systems.some((s) => s.share >= 0.5)).length / metros.length,
    fifths: [0, 1, 2, 3, 4].map((k) => group(sorted.slice(at(k), at(k + 1)))),
    owners: (
      [
        ['Nonprofit', 'n'],
        ['For-profit', 'f'],
        ['Public', 'g'],
      ] as const
    ).map(([label, owner]) => ({
      label,
      ...group(cases.filter((r) => r.f.owner === owner)),
      ofAllCare:
        sum(
          all.filter((r) => r.f.owner === owner),
          (r) => r.w.units,
        ) / sum(all, (r) => r.w.units),
    })),
    besideNonprofit: { forProfit: dearer(0), public: dearer(1) },
    byShare: SHARES.slice(1).map((end, k) => ({
      below: Math.min(1, end),
      ...group(cases.filter((r) => inMetro(area(r)) && local(r) >= SHARES[k]! && local(r) < end)),
    })),
    follows: {
      sisters: sisters(),
      state: byState(),
      reports: explained(
        local,
        (r) => careShare(r, 'medicare', 'advantage'),
        (r) => careShare(r, 'medicaid'),
        (r) => careShare(r, 'uninsured'),
        owned('f'),
        owned('g'),
        size,
        teaching,
        (r) => (r.f.claim!.system ? 0 : 1),
      ),
      patients: explained(publicShare),
      local: explained(local),
    },
    // Medicare pays teaching hospitals and those with many poor patients extra for stays, so their
    // private prices look low beside Medicare's. Outpatient care has no such extras, and neither
    // has the plain price of a stay, compared within one area.
    readings: [
      reading('All care, relative to Medicare, within states', (r) => r.price, state),
      reading('Outpatient care only', (r) => r.f.claim!.outpatientPrice, state),
      reading('Dollars per stay, within one area', (r) => r.f.claim!.perStay, area),
    ],
    spent: [spent('Nonprofit', 'n'), spent('For-profit', 'f')],
    sameCity: { metros: cities.length, ratio: cities[Math.floor(cities.length / 2)]! },
    used: {
      local: nth(0),
      cost: nth(1),
      kept: nth(2),
      smallRural: nth(3),
    },
  };
}
