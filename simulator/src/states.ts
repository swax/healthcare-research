// In about half of the states nobody may open or enlarge a hospital without a permit from the state, a
// so-called certificate of need. In many of them other hospitals may object. So this compares the
// states that ask for one with those that do not: do fewer hospitals open there, and do private plans
// pay more?
//
// Nobody handed out these laws at random. States with a permit lie more in the East, grow more slowly
// and differ in much else, so each question is put in several ways, and with the permits handed to
// states by lot, to see how large a difference comes up by chance.
//
// New hospitals come from public reports to Medicare. Prices come from RAND, which does not allow
// passing them on by hospital: only averages over half the country leave this file.
import { type Case, type Change, priceCases, trust } from './claims.ts';
import { type Filings, stateOf } from './filings.ts';
import { fit } from './fit.ts';
import type { Params } from './params.ts';
import { careShare, kept, perUnit } from './reported.ts';
import { Rng } from './rng.ts';

/** General hospitals that opened, found by scripts/derive-openings.ts. */
export interface Openings {
  from: string;
  to: string;
  hospitals: { name: string; city: string; state: string; beds: number; opened: string }[];
}

/** All states that ask for a permit, or all that do not, taken together. */
export interface StateGroup {
  states: number;
  people: number;
  /** Growth in people from 2010 to 2020. */
  grown: number;
  /** New general hospitals, their number per 10 million people, and the beds of the middle one. */
  opened: number;
  rate: number;
  newBeds: number;
  /** General hospitals in 2023 per million people, and their beds per 1,000 people. */
  hospitals: number;
  beds: number;
  /** What private plans pay, multiple of Medicare, at how many hospitals, and $ per stay. */
  priced: number;
  price: number;
  perStay: number;
  /** RAND's published averages by state, weighted by people. */
  published: number;
  /**
   * The owner's share of local stays, the share of income kept, and spending on the same care
   * relative to all hospitals compared.
   */
  local: number;
  kept: number;
  cost: number;
}

export interface StatesReport {
  from: string;
  to: string;
  permit: StateGroup;
  free: StateGroup;
  /** New hospitals per 10 million people, counted in other ways. */
  openings: { label: string; permit: number; free: number }[];
  /**
   * How many more hospitals opened per 10 million people where a permit is needed, with the growth in
   * people held constant. Below 0 means fewer.
   */
  opened: Change;
  /** How much more private plans pay where a permit is needed, as a share. Below 0 means less. */
  prices: (Change & { label: string; hospitals: number })[];
  /** Within regions, between hospitals alike: the owner's local share, spending, and what is kept. */
  beside: Record<'local' | 'cost' | 'kept', Change>;
  /** Metro areas with hospitals on both sides of such a border. */
  borders: number;
  /** How often permits handed out by lot give differences as large as the real ones. */
  chance: { opened: number; price: number };
  /** New hospitals in the state that dropped its permit, before and after. */
  ended: { state: string; when: string; before: number; after: number };
}

const DRAWS = { opened: 4000, price: 300 };
const GROWING = 0.07;

const sum = <T>(list: readonly T[], f: (x: T) => number): number =>
  list.reduce((s, x) => s + f(x), 0);
const middle = (list: number[]): number => [...list].sort((a, b) => a - b)[list.length >> 1]!;

export function compareStates(P: Params, filings: Filings, openings: Openings): StatesReport {
  const { permitNeeded, noPermit, disputed, ended, regions, residents } = P.states;
  const people = residents as unknown as Record<string, [then: number, now: number]>;
  const now = (states: readonly string[]): number => sum(states, (s) => people[s]![1]);
  const grown = (states: readonly string[]): number =>
    now(states) / sum(states, (s) => people[s]![0]) - 1;
  const region = new Map(
    Object.entries(regions as Record<string, string[]>).flatMap(([name, list]) =>
      list.map((s) => [s, name] as const),
    ),
  );
  const both = [...permitNeeded, ...noPermit];
  const needsPermit = new Set(permitNeeded);

  const newIn = (states: readonly string[], least = 0): Openings['hospitals'] =>
    openings.hospitals.filter((h) => states.includes(h.state) && h.beds >= least);
  const rate = (states: readonly string[], least?: number): number =>
    (1e7 * newIn(states, least).length) / now(states);

  // ---- Prices ----
  const cases = priceCases(P.markets, filings).filter((r) => both.includes(stateOf(r.f)));
  const state = (r: Case): string => stateOf(r.f);
  const permit = (r: Case): number => (needsPermit.has(state(r)) ? 1 : 0);
  const inArea = new Map<number, number>();
  for (const f of filings.hospitals) inArea.set(f.area, (inArea.get(f.area) ?? 0) + f.stays);
  const rural = (r: Case): number => (filings.areas[r.f.area]!.rural ? 1 : 0);
  const hospital = [
    (r: Case): number => Math.log(r.f.beds),
    (r: Case): number => Math.min(1, r.f.residents / r.f.beds),
    (r: Case): number => (r.f.owner === 'f' ? 1 : 0),
    (r: Case): number => (r.f.owner === 'g' ? 1 : 0),
    (r: Case): number => careShare(r, 'medicaid', 'uninsured'),
  ];
  const place = [rural, (r: Case): number => Math.log(inArea.get(r.f.area)! + 1)];
  const weight = trust(P.markets);
  interface Asked {
    effect?: (r: Case) => number;
    held?: ((r: Case) => number)[];
    within?: (r: Case) => unknown;
    list?: Case[];
    cause?: (r: Case) => number;
  }
  const ask = ({
    effect = (r) => Math.log(r.price),
    held = [],
    within,
    list = cases,
    cause = permit,
  }: Asked): Change => {
    const { slopes, give } = fit({
      effect: list.map(effect),
      causes: [cause, ...held].map((f) => list.map(f)),
      weight: list.map(weight),
      within: within && list.map(within),
      // Hospitals of one state share its law, so they count as one for the error.
      alike: list.map(state),
    });
    return { change: slopes[0]!, give: give[0]! };
  };
  const inRegion = (r: Case): unknown => region.get(state(r));
  const alike = { held: [...hospital, ...place], within: inRegion };
  const sides = Map.groupBy(
    cases.filter((r) => rural(r) === 0),
    (r) => r.f.area,
  );
  const across = [...sides.values()].filter((list) => new Set(list.map(permit)).size === 2);
  const reading = (label: string, q: Asked): StatesReport['prices'][number] => ({
    label,
    hospitals: (q.list ?? cases).length,
    ...ask(q),
  });

  // ---- By lot ----
  const draw = new Rng();
  /** Share of draws in which as many states, picked at random, differ by as much as the real ones. */
  const byLot = (times: number, gap: (chosen: ReadonlySet<string>) => number): number => {
    const real = Math.abs(gap(needsPermit));
    draw.seed(1, both.length, times);
    let larger = 0;
    for (let k = 0; k < times; k++) {
      const order = both.map((s) => [draw.next(), s] as const).sort((a, b) => a[0] - b[0]);
      const chosen = new Set(order.slice(0, permitNeeded.length).map(([, s]) => s));
      if (Math.abs(gap(chosen)) >= real) larger++;
    }
    return larger / times;
  };
  /** New hospitals per 10 million people by state, against permits and growth. */
  const moreOpened = (chosen: ReadonlySet<string>): Change => {
    const { slopes, give } = fit({
      effect: both.map((s) => rate([s])),
      causes: [both.map((s) => (chosen.has(s) ? 1 : 0)), both.map((s) => grown([s]))],
      weight: both.map((s) => now([s])),
      alike: both,
    });
    return { change: slopes[0]!, give: give[0]! };
  };

  const published = P.markets.privatePriceByState as Record<string, number>;
  const usual = perUnit(cases, (r) => r.w.cost);
  const group = (states: readonly string[]): StateGroup => {
    const mine = cases.filter((r) => states.includes(state(r)));
    const today = filings.hospitals.filter((f) => f.kind === 'g' && states.includes(stateOf(f)));
    const average = (f: (r: Case) => number | undefined): number => {
      const known = mine.filter((r) => f(r) !== undefined);
      return sum(known, (r) => f(r)! * r.w.care.private) / sum(known, (r) => r.w.care.private);
    };
    // RAND leaves out Maryland, where the state sets one price for everybody.
    const listed = states.filter((s) => s !== 'MD' && published[s] !== undefined);
    return {
      states: states.length,
      people: now(states),
      grown: grown(states),
      opened: newIn(states).length,
      rate: rate(states),
      newBeds: middle(newIn(states).map((h) => h.beds)),
      hospitals: (1e6 * today.length) / now(states),
      beds: (1000 * sum(today, (f) => f.beds)) / now(states),
      priced: mine.length,
      price: average((r) => r.price),
      perStay: average((r) => r.f.claim?.perStay),
      published: sum(listed, (s) => published[s]! * people[s]![1]) / now(listed) / 100,
      local: perUnit(mine, (r) => r.h.system.share),
      kept: kept(mine),
      cost: perUnit(mine, (r) => r.w.cost) / usual,
    };
  };
  const without = (drop: readonly string[]): string[] => noPermit.filter((s) => !drop.includes(s));
  const [fast, slow] = [
    (s: string): boolean => grown([s]) > GROWING,
    (s: string): boolean => grown([s]) <= GROWING,
  ];
  const counted = (
    label: string,
    [mine, others]: readonly [string[], string[]],
    least?: number,
  ): StatesReport['openings'][number] => ({
    label,
    permit: rate(mine, least),
    free: rate(others, least),
  });
  const lists = [permitNeeded, noPermit] as const;
  const wasOpened = newIn([ended.state]).map((h) => h.opened);

  return {
    from: openings.from,
    to: openings.to,
    permit: group(permitNeeded),
    free: group(noPermit),
    openings: [
      counted('With at least 25 beds', lists, 25),
      counted('With at least 100 beds', lists, 100),
      counted('States that grew by more than 7% in ten years', [
        permitNeeded.filter(fast),
        noPermit.filter(fast),
      ]),
      counted('States that grew by less', [permitNeeded.filter(slow), noPermit.filter(slow)]),
      counted('Indiana and Nebraska counted as states with a permit', [
        [...permitNeeded, ...disputed],
        without(disputed),
      ]),
      counted('Without Florida, whose permit ended in 2019', [
        permitNeeded,
        without([ended.state]),
      ]),
    ],
    opened: moreOpened(needsPermit),
    prices: [
      reading('As they are', {}),
      reading('Hospitals alike in size, owner, teaching, patients and place', { held: alike.held }),
      reading('The same, compared within the four regions of the country', alike),
      reading('In the same metro area, on two sides of a state border', {
        held: hospital,
        within: (r) => r.f.area,
        list: across.flat(),
      }),
    ],
    beside: {
      local: ask({ ...alike, effect: (r) => r.h.system.share }),
      cost: ask({ ...alike, effect: (r) => Math.log(r.w.cost) }),
      kept: ask({ ...alike, effect: (r) => r.w.margin }),
    },
    borders: across.length,
    chance: {
      opened: byLot(DRAWS.opened, (chosen) => moreOpened(chosen).change),
      price: byLot(
        DRAWS.price,
        (chosen) => ask({ ...alike, cause: (r) => (chosen.has(state(r)) ? 1 : 0) }).change,
      ),
    },
    ended: {
      ...ended,
      before: wasOpened.filter((when) => when < ended.when).length,
      after: wasOpened.filter((when) => when >= ended.when).length,
    },
  };
}
