// One price for all patients of a hospital: does every hospital find the price that pays best, do
// patients who cannot choose push it up by as much as they should, and does the money add up? In
// small made-up countries the answer is known from a formula. The real map has to behave as well.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hospitalsUnder } from '../src/hospitals.ts';
import { leversOf, ONE_PRICE, runLever } from '../src/levers.ts';
import type { Hospital, MarketMap } from '../src/markets.ts';
import { choices, type Field, highest, reactionFor, settle } from '../src/oneprice.ts';
import type { Policy } from '../src/policy.ts';
import {
  averageOver,
  hospitalCare,
  openPrice,
  placeAt,
  plannedPart,
  pricesFor,
  pricesToday,
  urgentPart,
} from '../src/prices.ts';
import { newStudy } from '../src/study.ts';

const near = (x: number, wanted: number, off: number, what: string): void =>
  assert.ok(Math.abs(x - wanted) <= off, `${what}: ${x}, not ${wanted}`);

/** One state whose areas have hospitals of the same size, given by their owners. */
function country(...areas: number[][]): MarketMap {
  const hospitals: Hospital[] = [];
  const markets = areas.map((owners, market) => {
    const list = owners.map((owner) => {
      const share = 1 / owners.length;
      const system = { id: owner, share: share * owners.filter((x) => x === owner).length };
      const filing = { city: 'Springfield, XX' };
      const h = { id: hospitals.length, market, share, system, filing } as unknown as Hospital;
      hospitals.push(h);
      return h;
    });
    return { id: market, population: 1, hospitals: list };
  });
  return { hospitals, markets } as unknown as MarketMap;
}
/** Where every hospital takes 1 today, and one more patient costs 0.3. */
function field(map: MarketMap, travel = 0): Field {
  const all = (x: number): Float64Array => new Float64Array(map.hospitals.length).fill(x);
  return {
    map,
    today: all(1),
    cost: all(0.3),
    owner: map.hospitals.map((h) => h.system.id),
    travel,
  };
}
const all = ({ today }: Field, x: number): Float64Array => today.map(() => x);

test('the highest point of a curve is found, even behind a lower peak', () => {
  const two = (x: number): number =>
    Math.exp(-((x - 1) ** 2) * 40) + 1.2 * Math.exp(-((x - 3) ** 2) * 40);
  near(highest(two, 0, 5), 3, 0.005, 'the second peak');
  near(
    highest((x) => x, 0, 2),
    2,
    1e-9,
    'the end of a line',
  );
  near(
    highest((x) => -x, 0.5, 2),
    0.5,
    1e-9,
    'its beginning',
  );
});

test('two rivals ask for cost plus what patients let them have', () => {
  const F = field(country([1, 2]));
  // Each loses half of those who leave a dearer place to the other, so the extra is 2 / reaction.
  for (const reaction of [2, 4, 8]) {
    const { asked } = settle(F, [{ part: all(F, 1), reaction }]);
    for (const x of asked) near(x, 0.3 + 2 / reaction, 0.005, `reaction ${reaction}`);
  }
});

test('a price that no reaction can bring about still gives an answer', () => {
  const F = field(country([1, 2]));
  const at = (aim: number): number => reactionFor(F, all(F, 1), aim);
  near(at(0.8), 4, 0.01, 'within reach');
  assert.equal(at(0.2), 12, 'below cost: as strong as it gets');
  assert.equal(at(6), 0.3, 'above every price: as weak as it gets');
});

test('patients who cannot leave raise the one price for everybody', () => {
  const F = field(country([1, 2]));
  const price = (captive: number, most = 1.33): number =>
    settle(F, [{ part: all(F, 1 - captive), reaction: 4 }], {
      part: all(F, captive),
      most: all(F, most),
    }).asked[0]!;
  // The extra grows as the part of the patients shrinks who can leave.
  for (const captive of [0, 0.1, 0.2, 0.4])
    near(price(captive), 0.3 + 2 / (4 * (1 - captive)), 0.01, `${captive} cannot leave`);
  assert.equal(price(0.4, 1), 1, 'nobody gets more than the most');
  assert.equal(price(1), 1.33, 'with nobody who can leave it is the most');
  // If a hospital gets enough for them, it pays to give up all others.
  assert.ok(price(0.2, 4) > 1.5, `${price(0.2, 4)}`);
});

test('an owner alone in its area asks for more, and patients who travel hold it back', () => {
  const [rivals, alone] = [
    [1, 2],
    [1, 1],
  ].map((owners) => country(owners)) as [MarketMap, MarketMap];
  const price = (map: MarketMap, travel: number): number => {
    const F = field(map, travel);
    return settle(F, [{ part: all(F, 0.8), reaction: 4 }], {
      part: all(F, 0.2),
      most: all(F, 1.33),
    }).asked[0]!;
  };
  assert.equal(price(alone, 0), 1.33);
  assert.ok(price(alone, 0.3) < 1.33);
  assert.ok(price(rivals, 0.3) < price(alone, 0.3));
});

test('patients go where it is cheaper, and none get lost', () => {
  const F = field(country([1, 2, 3]), 0);
  const asked = Float64Array.of(1.2, 1, 0.8);
  const { come, paid } = choices(F, 3, { asked, away: all(F, 1) });
  assert.ok(come[0]! < come[1]! && come[1]! < come[2]!);
  near((come[0]! + come[1]! + come[2]!) / 3, 1, 1e-9, 'all patients');
  assert.ok(paid[0]! < 1, 'on average they pay less than if they went anywhere');
});

const study = newStudy({ agents: 20000 });
const { base, hospitals: today } = study;
const { world } = base;
const { map, params } = world;
const { levers: L, markets: M } = params;
const lever = (id: string): Policy => leversOf(study).find((l) => l.policy.id === id)!.policy;
const one = lever(ONE_PRICE);
const { onePrice } = one.openDoors!;
const book = pricesFor(world, one);
const { apart, asked, busy, other, planned } = book.chosen!;
const own = pricesToday(M, map, world.seed);

test('what private patients come for adds up, and follows how many stays are emergencies', () => {
  const total = (): [all: number, urgent: number] => {
    const { stays, visits } = hospitalCare(world);
    const sum = (x: typeof stays): number => x.planned + x.urgent + x.other;
    return [sum(stays) + sum(visits), stays.urgent + visits.urgent];
  };
  const usual = M.refuse.emergencyStays;
  const [whole, urgent] = total();
  near(whole, 1, 1e-9, 'all of the money');
  M.refuse.emergencyStays = usual + 0.1;
  const [, more] = total();
  M.refuse.emergencyStays = usual;
  assert.ok(more > urgent + 0.02, `${more}, ${urgent}`);
});

test('real hospitals stay between their cost and the most they can get', () => {
  const cost =
    (M.bargaining.variableCostShare * (1 - params.finance.hospital.medicareMargin)) /
    M.bargaining.hospitalMultiple;
  asked.forEach((x, h) => {
    // A few take so little today that even a third more does not cover the cost.
    const most = onePrice!.most * own[h]!;
    assert.ok(x >= Math.min(cost, most) - 1e-9 && x <= most + 1e-9, `hospital ${h}: ${x}`);
  });
  // Alone, patients who plan would pay what is assumed. With one price for all they pay more, but an
  // emergency costs less than if hospitals could ask what they like.
  const [plan, rest, everybody] = [planned, other, asked].map((x) => averageOver(map, x)) as [
    number,
    number,
    number,
  ];
  near(averageOver(map, apart), L.shoppedPrice, 0.03, 'a price for those who plan');
  assert.ok(plan > L.shoppedPrice + 0.05, `${plan}`);
  assert.ok(everybody < onePrice!.most - 0.1, `${everybody}`);
  // Those who choose pay a little less than the average hospital asks.
  assert.ok(plan < rest && rest < everybody);
});

test('real prices come to rest at the same point wherever they start', () => {
  const F: Field = {
    map,
    today: Float64Array.from(own),
    cost: new Float64Array(own.length).fill(0.3),
    owner: map.hospitals.map((h) => h.system.id),
    travel: 0.22,
  };
  const most = Float64Array.from(own, (x) => 1.33 * x);
  const from = (start: Float64Array): Float64Array =>
    settle(F, [{ part: all(F, 0.8), reaction: 2.2 }], { part: all(F, 0.2), most }, start).asked;
  const [usual, high] = [from(F.today), from(most)];
  usual.forEach((x, h) => near(high[h]!, x, 0.02, `hospital ${h}`));
  from(usual).forEach((x, h) => near(x, usual[h]!, 0.01, `hospital ${h} once more`));
});

test('the more hospitals lean on patients who cannot choose, the more everybody pays', () => {
  const at = (pull: number): number => {
    const doors = { ...one.openDoors!, onePrice: { ...onePrice!, pull } };
    return averageOver(map, pricesFor(world, { ...one, openDoors: doors }).chosen!.asked);
  };
  assert.ok(at(0) < at(0.5) && at(0.5) < at(1));
});

test('breaking up large owners, and a limit where one is alone, both lower the price', () => {
  const broken = { ...one, maxSystemShare: 0.3 };
  const doors = { ...one.openDoors!, onePrice: { ...onePrice!, limitAlone: true } };
  const [now, rivals, limited] = [one, broken, { ...broken, openDoors: doors }].map((p) =>
    averageOver(map, pricesFor(world, p).chosen!.asked),
  ) as [number, number, number];
  assert.ok(limited < rivals && rivals < now, `${now}, ${rivals}, ${limited}`);
});

test('a plan pays the one price in an emergency, and what patients chose otherwise', () => {
  const item = (id: string) => world.items.find((x) => x.id === id)!;
  for (const at of [0, 100, 4000]) {
    const place = placeAt(book, at, own[at]!);
    const pays = (id: string): number => openPrice(M, one.openDoors!, item(id), place);
    assert.equal(pays('emergency'), asked[at]);
    assert.equal(pays('opTests'), planned[at]);
    assert.equal(pays('birth'), other[at]);
    const [soon, later] = [urgentPart(M, 'inpatient'), plannedPart(M, 'inpatient')];
    near(pays('inpatient'), soon * asked[at]! + later * planned[at]!, 1e-9, 'a stay');
  }
});

test('patients who move are missing at one hospital and found at another', () => {
  const { outcome } = runLever(study, {
    policy: one,
    group: 'market',
    basis: 'assumed',
    plain: '',
  });
  const still = { ...book, chosen: { ...book.chosen!, busy: busy.map(() => 1) } };
  const [moved, stayed] = [book, still].map((x) =>
    hospitalsUnder(base, today, outcome, x, one),
  ) as [typeof today, typeof today];
  const units = ({ books }: typeof today): number[] => books.map((b) => b.units * b.privateShare);
  const sum = (list: number[]): number => list.reduce((s, x) => s + x, 0);
  const [now, before] = [units(moved), units(stayed)];
  near(sum(now) / sum(before), 1, 1e-9, 'all private patients');
  near(moved.revenue / stayed.revenue, 1, 1e-9, 'what they pay');
  const average = sum(now.map((_, h) => map.hospitals[h]!.care.private * busy[h]!));
  const scale = average / sum(map.hospitals.map((h) => h.care.private));
  now.forEach((x, h) => near(x / before[h]!, busy[h]! / scale, 1e-6, `hospital ${h}`));
});
