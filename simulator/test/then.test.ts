// The simulated 1999: its money must add up, it must resemble the records of that year, and
// comparing it with today must not mix up the two kinds of dollars.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { balances } from '../src/flows.ts';
import { changedIn1999, loadParams, nhe, raw, year1999 } from '../src/load.ts';
import { overlay } from '../src/params.ts';
import { newStudy } from '../src/study.ts';
import { earlierYear, recordYear, thenAndNow } from '../src/then.ts';
import { repriced } from '../src/town.ts';

const past = earlierYear({ agents: 50000, seed: 1 });
const now = recordYear(newStudy({ agents: 50000 }));
const compared = thenAndNow(past, now);
const worth = year1999.toToday.v;
const add = (list: Iterable<number>): number => [...list].reduce((s, x) => s + x, 0);
const shift = (id: string) => compared.shifts.find((s) => s.id === id)!;

test('only listed inputs differ in 1999, and a wrong name is refused', () => {
  const [then, today] = [loadParams(1999), loadParams()];
  assert.equal(then.people.population, 279e6);
  assert.equal(today.people.population, 338e6);
  assert.deepEqual(then.peers, today.peers);
  assert.deepEqual(then.levers, today.levers);
  assert.deepEqual(then.care.priceSensitivity, today.care.priceSensitivity);
  assert.ok(changedIn1999().length > 90);
  assert.throws(() => overlay(raw, { people: { populaton: { v: 1 } } }), /no such parameter/);
});

test('every dollar of 1999 has a payer and a receiver', () => {
  const published = nhe.totals.nhe['1999'] * 1e6;
  assert.ok(Math.abs(past.total / published - 1) < 1e-6, `${past.total} of ${published}`);
  const nodes = balances(past.flows);
  const paid = add(nodes.filter((n) => n.in === 0).map((n) => n.out));
  const received = add(nodes.filter((n) => n.out === 0).map((n) => n.in));
  assert.ok(Math.abs(paid / past.total - 1) < 1e-6);
  assert.ok(Math.abs(received / past.total - 1) < 1e-6);
  for (const n of nodes)
    if (n.in > 0 && n.out > 0)
      assert.ok(Math.abs(n.in - n.out) < 1e-6 * past.total, `${n.node}: ${n.in} in, ${n.out} out`);
});

test('the simulated 1999 resembles the records of 1999', () => {
  const gap = (id: string): number => past.checks.find((c) => c.id === `then-${id}`)!.gap;
  // None of these was set. Private bills and premiums are what the comparison rests on.
  assert.ok(gap('private') < 0.05, `private claims off by ${gap('private')}`);
  assert.ok(gap('privateHospital') < 0.08, `hospital claims off by ${gap('privateHospital')}`);
  assert.ok(gap('medicare') < 0.05, `Medicare claims off by ${gap('medicare')}`);
  assert.ok(gap('premiumSingle') < 0.15 && gap('premiumFamily') < 0.15, 'premiums');
  for (const c of past.checks) assert.ok(c.gap < 0.35, `${c.label}: off by ${c.gap}`);
});

test('the comparison is per person and in one kind of dollar', () => {
  const { perPerson, places } = compared;
  assert.ok(Math.abs(perPerson.then - (worth * nhe.totals.nhe['1999'] * 1e6) / 279e6) < 2);
  assert.ok(Math.abs(perPerson.now - (nhe.totals.nhe['2023'] * 1e6) / 338e6) < 2);
  for (const side of ['then', 'now'] as const)
    assert.ok(Math.abs(add(places.map((p) => p[side])) / perPerson[side] - 1) < 1e-6, side);
  const people = compared.shifts.filter((s) => s.id.endsWith('People'));
  for (const side of ['then', 'now'] as const)
    assert.ok(Math.abs(add(people.map((p) => p[side])) - 1000) < 0.01, side);
});

test('somebody set the price of every dollar, in both years', () => {
  const { perPerson, sameThing, setters } = compared;
  for (const side of ['then', 'now'] as const) {
    assert.ok(Math.abs(add(setters.map((s) => s[side])) / perPerson[side] - 1) < 1e-6, side);
    for (const { id, onList, ...amounts } of setters) {
      assert.ok(amounts[side] > 0 && onList[side] < amounts[side], `${id}, ${side}`);
      // The committee's list is for doctors, whose prices are posted or bargained for.
      const doctors = ['posted', 'linked', 'bargained'].includes(id);
      assert.equal(onList[side] > 0, doctors, `${id}, ${side}`);
    }
  }
  // Private Medicare plans have multiplied since 1999.
  const linked = setters.find((s) => s.id === 'linked')!;
  assert.ok(linked.now > 3 * linked.then);
  // The list of things that people bought in both years runs from the largest fall to the largest rise.
  const changes = sameThing.map((x) => x.change);
  assert.deepEqual(
    changes,
    [...changes].sort((a, b) => a - b),
  );
  const stay = shift('stayJob');
  assert.ok(changes.includes(stay.now / stay.then - 1));
});

test('what the findings say about 1999 holds in the model', () => {
  // An older population explains little of the growth.
  assert.ok(compared.agesAlone < -0.06 && compared.agesAlone > -0.11, `${compared.agesAlone}`);
  // Hospitals: fewer stays, but each costs private insurers about twice as much.
  assert.ok(shift('stays').now < 0.85 * shift('stays').then);
  assert.ok(shift('stayJob').now > 1.9 * shift('stayJob').then);
  // Private and Medicare prices were close; now they are far apart.
  assert.ok(shift('stayJob').then < 1.25 * shift('stayMedicare').then);
  assert.ok(shift('stayJob').now > 1.6 * shift('stayMedicare').now);
  // That explains part of the growth, and less of it if the hospital association's survey is right.
  const { privatePrices, privatePricesLow } = compared.hospital;
  assert.ok(privatePrices > 0.3 && privatePrices < 0.45, `${privatePrices}`);
  assert.ok(privatePricesLow > 0.18 && privatePricesLow < 0.3, `${privatePricesLow}`);
  // Most prescriptions were brands, at a much lower price each.
  assert.ok(shift('generic').then < 0.5 && shift('generic').now > 0.85);
  assert.ok(shift('brand').now > 3 * shift('brand').then);
  // More people had no insurance, and patients paid a larger share themselves.
  assert.ok(shift('uninsuredPeople').then > 1.7 * shift('uninsuredPeople').now);
  assert.ok(shift('counter').then > shift('counter').now + 0.03);
});

test("putting the town in today's dollars changes amounts and nothing else", () => {
  const { town } = past;
  const today = repriced(town, worth);
  const amounts = (rows: number[][]): number =>
    add(rows.flatMap((row) => row.filter((_, k) => k >= 2 && k % 2 === 0)));
  const times = amounts(today.year.flat()) / amounts(town.year.flat());
  assert.ok(Math.abs(times / worth - 1) < 0.001, `bills grew ${times} times`);
  today.year.forEach((rows, i) =>
    rows.forEach((row, x) => {
      const was = town.year[i]![x]!;
      assert.deepEqual([row[0], row[1], row[3]], [was[0], was[1], was[3]]);
      assert.equal(row.length, was.length);
    }),
  );
  today.residents.forEach((r, i) =>
    assert.deepEqual(r.slice(0, 6), town.residents[i]!.slice(0, 6)),
  );
  assert.deepEqual(today.prices, town.prices);
  assert.ok(Math.abs(today.homes[0]![0] - town.homes[0]![0] * worth) <= 50);
  assert.ok(Math.abs(today.jobs[0]![2] - town.jobs[0]![2] * worth) <= 0.5);
});
