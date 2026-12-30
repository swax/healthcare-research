// What would each hospital ask if it had to name one price for all its private patients?
//
// Three kinds of patients come to a hospital. Those who plan their care pay or keep the difference
// to other places, so some of them go to a cheaper one. Those who come for births, infusions and the
// like can do that too, but fewer compare. After an emergency nobody can. The plan then pays what the
// hospital asks, up to what hospitals without a contract got from plans that pay any bill.
//
// Every hospital picks the price that leaves it the most, given what the others nearby ask, and does
// so again until none of them wants another one. How strongly patients react is set so that a price
// for one kind of patients alone comes out where it is assumed to. So the rule adds nothing to what
// is assumed about patients: the same people and hospitals meet, but a hospital has one number for
// all of them.
import { stateOf } from './filings.ts';
import { type MarketMap, usersOf } from './markets.ts';
import type { OpenDoors } from './policy.ts';

/** What people come for: care they can plan, emergencies, and the rest. */
export type Parts = Record<'planned' | 'urgent' | 'other', number>;

/** What private patients come to hospitals for, as shares of all that is paid for them there. */
export interface HospitalCare {
  /** With a night in the hospital, and without. */
  stays: Parts;
  visits: Parts;
}

export interface OnePrice {
  /** What each hospital asks of everybody, if the national average today is 1. */
  asked: Float64Array;
  /**
   * What patients who can choose pay on average in the area of each hospital, wherever they go: for
   * care they plan, and for the rest.
   */
  planned: Float64Array;
  other: Float64Array;
  /** Private care that each hospital gives, relative to today. */
  busy: Float64Array;
  /** What each hospital would ask of patients who plan if the price were for them alone. */
  apart: Float64Array;
  /** Part of the care that can be planned that is given at another hospital than today. */
  moved: number;
}

/** What hospitals know when they name a price. All prices are in dollars, if today's average is 1. */
export interface Field {
  map: MarketMap;
  /** What each hospital takes today. */
  today: Float64Array;
  /** What one more patient costs each hospital. */
  cost: Float64Array;
  /** Who owns each hospital. */
  owner: ArrayLike<number>;
  /** Share of care that patients get in another area even if all prices are alike. */
  travel: number;
}

/** Patients who can choose: their part of each hospital's private care, and how strongly they react. */
interface Choosers {
  part: Float64Array;
  reaction: number;
}
/** Patients who cannot, and the most a hospital gets for them. */
interface Captives {
  part: Float64Array;
  most: Float64Array;
}
interface Prices {
  asked: Float64Array;
  /** The average in the state of each hospital, which is what patients pay who leave the area. */
  away: Float64Array;
}

const ROUNDS = 40;
/** No price comes near this multiple of today's average as long as patients can go elsewhere. */
const UNLIMITED = 5;
const SETTLED = 0.002;

/** Where a function is highest: the best of 33 points, and then closer around it. */
export function highest(f: (x: number) => number, low: number, high: number): number {
  const steps = 32;
  const at = (j: number): number => low + ((high - low) * Math.max(0, Math.min(steps, j))) / steps;
  let [best, top, from] = [low, -Infinity, 0];
  for (let j = 0; j <= steps; j++) {
    const y = f(at(j));
    if (y > top) [top, best, from] = [y, at(j), j];
  }
  const golden = (Math.sqrt(5) - 1) / 2;
  let [left, right] = [at(from - 1), at(from + 1)];
  let [a, b] = [right - golden * (right - left), left + golden * (right - left)];
  let [fa, fb] = [f(a), f(b)];
  for (let j = 0; j < 9; j++)
    if (fa > fb) {
      [right, b, fb] = [b, a, fa];
      a = right - golden * (right - left);
      fa = f(a);
    } else {
      [left, a, fa] = [a, b, fb];
      b = left + golden * (right - left);
      fb = f(b);
    }
  const [x, y] = fa > fb ? [a, fa] : [b, fb];
  return y > top ? x : best;
}

/** The average over the state of each hospital, counting the people who use it. */
function averageByState(map: MarketMap, price: Float64Array): Float64Array {
  const states = new Map<string, { people: number; paid: number }>();
  for (const h of map.hospitals) {
    const state = stateOf(h.filing);
    const s = states.get(state) ?? { people: 0, paid: 0 };
    s.people += usersOf(map, h);
    s.paid += usersOf(map, h) * price[h.id]!;
    states.set(state, s);
  }
  return Float64Array.from(map.hospitals, (h) => {
    const { paid, people } = states.get(stateOf(h.filing))!;
    return paid / people;
  });
}

/** Hospitals name prices until none of them wants another one. */
export function settle(
  { cost, map, owner, today, travel }: Field,
  choosers: readonly Choosers[],
  captives?: Captives,
  start = today,
): Prices {
  const elsewhere = travel / (1 - travel);
  const asked = start.slice();
  const sum = new Float64Array(asked.length);
  let [counted, moved] = [0, Infinity];
  for (let round = 0; round < ROUNDS && moved > SETTLED; round++) {
    const away = averageByState(map, asked);
    moved = 0;
    for (const { hospitals } of map.markets) {
      const far = away[hospitals[0]!.id]!;
      /** Patients of each kind go to a place in proportion to this. */
      const drawn = choosers.map(({ reaction }) =>
        hospitals.map((h) => h.share * Math.exp(-reaction * (asked[h.id]! - far))),
      );
      const all = drawn.map((list) => list.reduce((s, x) => s + x, elsewhere));
      hospitals.forEach(({ id, share }, j) => {
        const captive = captives ? captives.part[id]! * share : 0;
        const rivals = choosers.map(({ part, reaction }, k) => {
          // Patients who go to a hospital of the same owner are not lost.
          let sisters = 0;
          hospitals.forEach((x, i) => {
            if (i !== j && owner[x.id] === owner[id])
              sisters += part[x.id]! * (asked[x.id]! - cost[x.id]!) * drawn[k]![i]!;
          });
          return { others: all[k]! - drawn[k]![j]!, part: part[id]! * share, reaction, sisters };
        });
        const left = (price: number): number => {
          const each = price - cost[id]!;
          let gain = captive * each;
          for (const { others, part, reaction, sisters } of rivals) {
            const pull = Math.exp(-reaction * (price - far));
            const everybody = others + share * pull;
            gain += part * each * pull * (1 / everybody + travel) + sisters / everybody;
          }
          return gain;
        };
        const most = captives?.most[id] ?? UNLIMITED;
        const best = highest(left, Math.min(cost[id]!, most), most);
        moved = Math.max(moved, Math.abs(best - asked[id]!));
        asked[id] = best;
        choosers.forEach(({ reaction }, k) => {
          const now = share * Math.exp(-reaction * (best - far));
          all[k]! += now - drawn[k]![j]!;
          drawn[k]![j] = now;
        });
      });
    }
    if (round < ROUNDS / 2) continue;
    counted++;
    asked.forEach((x, h) => (sum[h]! += x));
  }
  // In some places prices never come to rest: one hospital undercuts the other until it pays more to
  // give up. There it is the average of the later rounds.
  if (moved > SETTLED) sum.forEach((x, h) => (asked[h] = x / counted));
  return { asked, away: averageByState(map, asked) };
}

/** Where patients of one kind go, and what they pay there. */
export function choices(
  { map, travel }: Field,
  reaction: number,
  { asked, away }: Prices,
): {
  /** What patients in the area of each hospital pay on average. */
  paid: Float64Array;
  /** How many come to each hospital, relative to today. */
  come: Float64Array;
} {
  const [paid, come] = [new Float64Array(asked.length), new Float64Array(asked.length)];
  const elsewhere = travel / (1 - travel);
  for (const { hospitals } of map.markets) {
    const far = away[hospitals[0]!.id]!;
    const pull = hospitals.map((h) => Math.exp(-reaction * (asked[h.id]! - far)));
    let [all, money] = [elsewhere, elsewhere * far];
    hospitals.forEach(({ id, share }, j) => {
      all += share * pull[j]!;
      money += share * pull[j]! * asked[id]!;
    });
    hospitals.forEach(({ id }, j) => {
      paid[id] = money / all;
      come[id] = pull[j]! * (1 / all + travel);
    });
  }
  return { paid, come };
}

/** National average of a number for each hospital, counting the people who use it. */
function average(map: MarketMap, list: Float64Array): number {
  let [people, sum] = [0, 0];
  for (const h of map.hospitals) {
    people += usersOf(map, h);
    sum += usersOf(map, h) * list[h.id]!;
  }
  return sum / people;
}

/** How strongly patients react, if a price for them alone comes out at `aim` on average. */
export function reactionFor(F: Field, part: Float64Array, aim: number): number {
  let reaction = 2 / aim;
  let start = F.today;
  let before: { reaction: number; miss: number } | undefined;
  for (let k = 0; k < 10; k++) {
    const prices = settle(F, [{ part, reaction }], undefined, start);
    start = prices.asked;
    const miss = average(F.map, choices(F, reaction, prices).paid) - aim;
    if (Math.abs(miss) < 0.0005) break;
    // At the end of the range, or where prices do not follow, another round finds nothing better.
    if (reaction === before?.reaction || miss === before?.miss) break;
    const next: number = before
      ? reaction - (miss * (reaction - before.reaction)) / (miss - before.miss)
      : reaction * (1 + 1.4 * miss);
    before = { reaction, miss };
    reaction = Math.min(12, Math.max(0.3, next));
  }
  return reaction;
}

/**
 * What private patients come to each hospital for. All that its report shows is how much of its work
 * is for people who do not stay overnight. Within the two groups every hospital is like the average.
 */
function partsOf(
  map: MarketMap,
  { stays, visits }: HospitalCare,
): Record<keyof Parts, Float64Array> {
  const odds = (share: number): number => {
    const x = Math.max(0.1, Math.min(0.9, share));
    return x / (1 - x);
  };
  const outpatient = Float64Array.from(map.hospitals, (h) => h.filing.outpatient);
  const usual = odds(average(map, outpatient));
  const mix = map.hospitals.map(({ filing }): Parts => {
    const more = Math.max(0.25, Math.min(4, odds(filing.outpatient) / usual));
    const of = (kind: keyof Parts): number => stays[kind] + more * visits[kind];
    const all = of('planned') + of('urgent') + of('other');
    return { planned: of('planned') / all, urgent: of('urgent') / all, other: of('other') / all };
  });
  return {
    planned: Float64Array.from(mix, (x) => x.planned),
    urgent: Float64Array.from(mix, (x) => x.urgent),
    other: Float64Array.from(mix, (x) => x.other),
  };
}

/** What the prices depend on besides the rule itself. */
export interface Hospitals {
  /** Each hospital's price today, if the national average is 1. */
  own: readonly number[];
  /** What one more patient costs, in the same measure. */
  cost: number;
  /**
   * Dollars that a price of 1 stands for at each hospital. Prices are multiples of what Medicare
   * pays, and that is more at small rural hospitals. Patients compare dollars.
   */
  dollars: readonly number[];
  /** The usual price in the state of each hospital. */
  usual: readonly number[];
  care: HospitalCare;
  /** An owner with more than this share of the care in an area has been broken up. */
  largest: number;
}

/** It takes many passes over all hospitals, so the answers are kept. */
type Known<T> = WeakMap<MarketMap, Map<string, T>>;
const found: Known<OnePrice> = new WeakMap();
const reactions: Known<number> = new WeakMap();
function once<T>(all: Known<T>, map: MarketMap, key: unknown, f: () => T): T {
  const known = all.get(map) ?? new Map<string, T>();
  all.set(map, known);
  const name = JSON.stringify(key);
  const before = known.get(name);
  if (before !== undefined) return before;
  const out = f();
  known.set(name, out);
  return out;
}

export function onePriceForAll(
  map: MarketMap,
  { care, cost, dollars, largest, own, usual }: Hospitals,
  doors: OpenDoors & Required<Pick<OpenDoors, 'onePrice'>>,
): OnePrice {
  const { limitAlone, most, pull, travel } = doors.onePrice;
  return once(found, map, [doors, cost, care, largest], () => {
    const { hospitals, markets } = map;
    // In dollars, so that the average today is 1 again.
    const level = average(
      map,
      Float64Array.from(own, (x, h) => x * dollars[h]!),
    );
    const worth = dollars.map((x) => x / level);
    const inDollars = (price: (h: number) => number): Float64Array =>
      Float64Array.from(worth, (x, h) => price(h) * x);
    const now: Field = {
      map,
      today: inDollars((h) => own[h]!),
      cost: inDollars(() => cost),
      owner: hospitals.map((h) => h.system.id),
      travel,
    };
    const parts = partsOf(map, care);
    // Patients are the same whoever owns the hospitals.
    const choosers = (kind: 'planned' | 'other'): Choosers => ({
      part: parts[kind],
      reaction: once(reactions, map, [kind, doors[kind], cost, care, travel], () =>
        reactionFor(now, parts[kind], doors[kind]),
      ),
    });
    const [planned, other] = [choosers('planned'), choosers('other')];

    const F: Field = {
      ...now,
      owner: hospitals.map((h) => (h.system.share > largest ? -1 - h.id : h.system.id)),
    };
    const alone = markets.map((m) => new Set(m.hospitals.map((h) => F.owner[h.id])).size === 1);
    const prices = settle(F, [planned, other], {
      part: parts.urgent.map((x) => pull * x),
      most: inDollars((h) =>
        limitAlone && alone[hospitals[h]!.market]
          ? Math.min(most * own[h]!, usual[h]!)
          : most * own[h]!,
      ),
    });
    const planners = choices(F, planned.reaction, prices);
    const others = choices(F, other.reaction, prices);
    const back = (list: Float64Array): Float64Array => list.map((x, h) => x / worth[h]!);
    return {
      asked: back(prices.asked),
      planned: back(planners.paid),
      other: back(others.paid),
      busy: parts.urgent.map(
        (x, h) => x + parts.planned[h]! * planners.come[h]! + parts.other[h]! * others.come[h]!,
      ),
      apart: back(settle(F, [planned]).asked),
      moved: average(
        map,
        planners.come.map((x) => Math.abs(x - 1) / 2),
      ),
    };
  });
}
