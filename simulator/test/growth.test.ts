// Why spending grew since 1999: do the causes add up, does each one only answer for what it is
// about, and is what the page says about them true? The page's claims are read from its own data.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../explorer/data.js';
import type { Pack } from '../src/explorer.ts';
import {
  CAUSES,
  type CauseId,
  extraOf,
  spendingWith,
  splitRise,
  tableOf,
  takeWays,
  WAYS,
  type WayId,
} from '../src/growth.ts';
import { BIG_MARKET, leversOf, runLever } from '../src/levers.ts';
import { loadParams, year1999 } from '../src/load.ts';
import { before, newStudy, setHospitalMultiple } from '../src/study.ts';
import { earlierYear, recordYear, thenAndNow } from '../src/then.ts';
import { bit } from '../src/types.ts';

const { SIM: sim } = globalThis as unknown as { SIM: Pack };
const size = { agents: 30000, seed: 1 };
const [then, now] = [newStudy(before(size)), newStudy(size)];
const extra = extraOf(now);
const split = splitRise(then, now, extra);
const add = (list: Iterable<number>): number => [...list].reduce((s, x) => s + x, 0);
const amount = (id: CauseId): number => add(Object.values(split.places[id]));
const between = (x: number, low: number, high: number, claim: string): void =>
  assert.ok(x >= low && x <= high, `"${claim}" does not hold: ${x}`);

test('the causes add up to the whole rise, in all and at each place', () => {
  const rise = split.perPerson.now - split.perPerson.then;
  assert.ok(Math.abs(add(CAUSES.map(amount)) - rise) < 1e-6 * rise);
  // The same places as in the comparison of both years, which reads the national accounts.
  const { places } = thenAndNow(earlierYear(size), recordYear(now));
  for (const { id, ...x } of places) {
    const here = add(CAUSES.map((cause) => split.places[cause][id] ?? 0));
    assert.ok(Math.abs(here - (x.now - x.then)) < 0.01, `${id}: ${here} of ${x.now - x.then}`);
  }
  // Whoever receives the money, it is the same money.
  const received = Object.values(split.received);
  for (const year of ['then', 'now'] as const)
    assert.ok(Math.abs(add(received.map((x) => x[year])) / split.perPerson[year] - 1) < 1e-6);
});

test('all switches off is 1999, all on is today, and no switch does anything within one year', () => {
  const worth = year1999.toToday.v;
  const [was, is] = [tableOf(then, extra, worth), tableOf(now, extra)];
  const all = new Set<string>(CAUSES);
  const spent = spendingWith(was, is);
  for (const [on, year] of [
    [new Set<string>(), was],
    [all, is],
  ] as const)
    assert.ok(Math.abs(add(spent(on)) / add(year.accounts) - 1) < 1e-9);
  const same = spendingWith(is, is);
  for (const id of CAUSES)
    assert.ok(Math.abs(add(same(new Set([id]))) / add(is.accounts) - 1) < 1e-9, id);
});

test('reading private prices as higher moves prices and nothing else', () => {
  // One year read twice. Private plans pay the same, 1.5 times Medicare's price in one reading and
  // 2.3 times in the other. So Medicare's prices, and what stays unexplained, make up for it.
  const low = newStudy({ ...size, edit: (P) => setHospitalMultiple(P, 1.5) });
  const spent = spendingWith(tableOf(low, extra), tableOf(now, extra));
  const start = add(spent(new Set()));
  const change = (...on: CauseId[]): number => add(spent(new Set(on))) / start - 1;
  const markup = change('markup');
  assert.ok(markup > 0.04, `${markup}`);
  assert.ok(change('care') < -0.04, `${change('care')}`);
  for (const id of ['ages', 'illness', 'cover'] as const)
    assert.ok(Math.abs(change(id)) < 0.01 * markup, `${id}: ${change(id)}`);
  assert.ok(Math.abs(change('markup', 'care', 'drugs', 'unknown')) < 0.01 * markup);
});

test('an illness counts for what studies found, and more of it if they found more', () => {
  const illness = (['lo', 'v', 'hi'] as const).map((at) =>
    add(Object.values(splitRise(then, now, extraOf(now, at)).places.illness)),
  );
  assert.ok(illness[0]! < illness[1]! && illness[1]! < illness[2]!, illness.join());
  // Simulated people with obesity are often ill for other reasons too, so only a part counts. The
  // more diabetes costs, the less of what studies found for obesity is left for obesity itself.
  between(extra.obesity, 0.05, 0.6, 'a part of what they cost more');
  between(extra.diabetes, 0.8, 1.6, 'about what they cost more');
  const [low, high] = [extraOf(now, 'lo'), extraOf(now, 'hi')];
  assert.ok(low.diabetes < extra.diabetes && extra.diabetes < high.diabetes);
  assert.ok(low.obesity > extra.obesity && extra.obesity > high.obesity);
});

test('a way starts with the changes it names, and each step adds to the last', () => {
  const small = { agents: 20000, seed: 1 };
  const study = newStudy(small);
  const alone = (id: string): number =>
    runLever(study, leversOf(study).find((l) => l.policy.id === id)!).result.change;
  const [market, one] = takeWays(small, ['market', 'one']);
  assert.equal(market![0]!.change, alone(BIG_MARKET));
  const [first, ...later] = one!;
  assert.equal(first!.change, alone('single-payer'));
  assert.equal(later.length, 4);
  for (const way of sim.growth.ways)
    way.steps.forEach((s, k) =>
      assert.ok(k === 0 || s.change < way.steps[k - 1]!.change, `${way.id}: ${s.label}`),
    );
});

const cause = (id: CauseId): Pack['growth']['causes'][number] =>
  sim.growth.causes.find((c) => c.id === id)!;
const share = (x: number): number => x / sim.growth.economy.now;

test('what the page says about the causes is true', () => {
  const { causes, perPerson, sameShare } = sim.growth;
  assert.ok(Math.abs(add(causes.map((c) => c.amount)) - (perPerson.now - perPerson.then)) < 1);
  // It lists them by size. What nobody can explain comes last.
  assert.deepEqual(
    causes.map((c) => c.id),
    [...causes]
      .sort(
        (a, b) => Number(a.id === 'unknown') - Number(b.id === 'unknown') || b.amount - a.amount,
      )
      .map((c) => c.id),
  );
  assert.ok(sameShare > perPerson.then && sameShare < perPerson.now);

  const { shifts, sameThing, places } = sim.then!;
  const shift = (id: string): (typeof shifts)[number] => shifts.find((s) => s.id === id)!;
  const brands = (year: 'then' | 'now'): number =>
    shift('fills')[year] * (1 - shift('generic')[year]);
  between(brands('now') / brands('then'), 0.35, 0.499, 'less than half as many brand-name drugs');
  between(shift('brand').now / shift('brand').then, 4.5, 5, 'almost five times as much each');
  assert.ok(sameThing.find((x) => x.label.startsWith('A dental visit'))!.change > 0.2);
  for (const id of ['daySurgery', 'emergency', 'visits'])
    assert.ok(shift(id).now > 1.2 * shift(id).then, id);
  assert.ok(shift('stays').now < 0.9 * shift('stays').then);
  assert.ok(shift('stayMedicare').now > 1.2 * shift('stayMedicare').then);

  const { hospitalMultiple } = loadParams().markets.bargaining;
  between(loadParams(1999).markets.bargaining.hospitalMultiple, 1.15, 1.25, 'a fifth more');
  assert.ok(hospitalMultiple > 2, 'more than twice as much');
  const insurers = places.find((p) => p.id === 'end/insurers')!;
  assert.ok(insurers.now > 2 * insurers.then, 'more than twice as much on themselves');
  assert.ok(cause('unknown').places['provider/physician']! > 0.7 * cause('unknown').amount);
});

test('what the page says about illness and about workers is true', () => {
  const adults = (study: typeof now, id: 'obesity' | 'diabetes'): number => {
    const { pop } = study.base.world;
    let [all, ill] = [0, 0];
    for (let i = 0; i < pop.n; i++) {
      if (pop.age[i]! < 18) continue;
      all++;
      if (pop.conditions[i]! & bit(id)) ill++;
    }
    return ill / all;
  };
  between(adults(then, 'obesity'), 0.17, 0.22, 'up from a fifth');
  between(adults(now, 'obesity'), 0.31, 0.35, 'a third of adults have obesity');
  between(1 / adults(then, 'diabetes'), 13, 15.5, 'one in fourteen');
  between(1 / adults(now, 'diabetes'), 7.5, 8.8, 'one in eight');

  const { received, workers } = sim.growth;
  const paid = (year: 'then' | 'now'): number =>
    add(['doctors', 'nurses', 'caregivers', 'office', 'support'].map((id) => received[id]![year]));
  const more = Math.log(paid('now') / paid('then'));
  between(Math.log(workers.now / workers.then) / more, 0.45, 0.55, 'half of that is more people');
  // Pay in 1999 for each dollar of today, both in today's dollars.
  const pay = -Math.log(year1999.pay.v.total * year1999.toToday.v);
  between(pay / more, 0.3, 0.45, 'higher pay is most of the other half');
});

test('what the page says about turning it back is true', () => {
  const { against, facts, perPerson, reversed, reversible, sameShare, ways, years } = sim.growth;
  // Four causes are the main reason why health care takes a larger part of the economy.
  const [was, is] = [perPerson.then / sim.growth.economy.then, share(perPerson.now)];
  between((is - share(reversed)) / (is - was), 0.8, 0.98, 'the main reason');
  // A change undoes half to two thirds of its cause, or a third.
  for (const id of reversible) {
    const best = against.find((x) => x.cause === id)!;
    between(best.own / cause(id).undone, 0.25, 0.8, `${id}: how far one change gets`);
  }
  const alone = (id: string): (typeof against)[number] => against.find((x) => x.id === id)!;
  between(alone('cap150').own / alone('working-market').own, 0.85, 1.15, 'about as much');
  assert.ok(alone('single-payer').own < cause('overhead').undone, 'undoes the whole rise');

  for (const way of ways) {
    const after = (s: { percent: number }): number => perPerson.now * (1 + s.percent);
    assert.ok(after(way.most) > perPerson.then, `${way.id}: 1999's dollars are out of reach`);
    assert.ok(after(way.most) < sameShare, `${way.id}: its share of the economy is not`);
    between(-way.steps.at(-1)!.percent, 0.185, 0.215, 'save about a fifth');
    assert.ok(way.least.percent > way.steps.at(-1)!.percent, way.id);
    assert.ok(way.most.percent < way.steps.at(-1)!.percent, way.id);
    assert.ok(way.years < years / 3, way.id);
  }
  assert.deepEqual(
    ways.map((w) => w.id),
    Object.keys(WAYS) as WayId[],
  );
  // Finland came down by a fifth.
  const [from, to] = facts.finland!;
  between(1 - to! / from!, 0.17, 0.22, 'a fifth less');
});
