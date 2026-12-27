// States beside each other: who may open a hospital, what private plans pay there, and what was behind
// the years in which Medicaid suddenly paid a hospital more. New hospitals and Medicaid's pay come from
// public reports. Prices come from RAND, so tests that need them are skipped without its file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../explorer/data.js';
import type { Pack } from '../src/explorer.ts';
import { type Filings, stateOf } from '../src/filings.ts';
import { type Followed, JUMPS, type PeriodReport } from '../src/follow.ts';
import { hasClaims, loadFilings, loadParams, openings, overTime } from '../src/load.ts';
import { behindRaises, onRecord } from '../src/raises.ts';
import { compareStates, type StatesReport } from '../src/states.ts';

const { SIM: sim } = globalThis as unknown as { SIM: Pack };
const P = loadParams();
const { disputed, ended, noPermit, permitNeeded, programs, regions, residents } = P.states;
const file = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
/** The comparison as saved with the results. */
const saved = JSON.parse(file('results/states.json')) as StatesReport;
const withClaims = {
  skip: hasClaims ? false : "RAND's prices by hospital are not on this machine",
};
const between = (x: number, low: number, high: number, claim: string): void =>
  assert.ok(x >= low && x <= high, `"${claim}" does not hold: ${x}`);
const sum = (list: readonly number[]): number => list.reduce((s, x) => s + x, 0);
/** Whether two results are the same but for rounding. */
function same(a: unknown, b: unknown, path = ''): void {
  if (typeof a === 'number' && typeof b === 'number')
    assert.ok(Math.abs(a - b) <= 1e-5 * Math.abs(b) + 1e-9, `${path}: ${a}, not ${b}`);
  else if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    assert.deepEqual(Object.keys(a), Object.keys(b), path);
    for (const [key, x] of Object.entries(a))
      same(x, (b as typeof a)[key as never], `${path}.${key}`);
  } else assert.equal(a, b, path);
}

test('every state stands on one list, in one region, with its people', () => {
  const all = [...permitNeeded, ...noPermit, 'MN', 'NV', 'WI'].sort();
  assert.equal(new Set(all).size, 51, '50 states and Washington, D.C.');
  assert.deepEqual(Object.keys(residents).sort(), all);
  assert.deepEqual(Object.values(regions).flat().sort(), all);
  for (const s of [...disputed, ended.state]) assert.ok(noPermit.includes(s), s);
  // The census counted 308.7 million people in the states in 2010 and 331.4 million in 2020.
  const people = Object.values(residents) as [number, number][];
  const total = (k: 0 | 1): number => sum(people.map((x) => x[k])) / 1e6;
  assert.ok(Math.abs(total(0) - 308.7) < 0.1 && Math.abs(total(1) - 331.4) < 0.1);
});

test('every new hospital opened in these years, in a known state, once', () => {
  const { from, hospitals, to } = openings;
  assert.ok(hospitals.length > 80, `${hospitals.length}`);
  assert.equal(new Set(hospitals.map((h) => `${h.name} ${h.city}`)).size, hospitals.length);
  for (const h of hospitals) {
    assert.ok(h.opened >= from && h.opened <= to, `${h.name}: ${h.opened}`);
    assert.ok(h.beds >= 8 && h.state in residents, h.name);
  }
  const opened = (states: readonly string[]): number =>
    hospitals.filter((h) => states.includes(h.state)).length;
  assert.equal(opened(permitNeeded), saved.permit.opened);
  assert.equal(opened(noPermit), saved.free.opened);
});

// ---- Medicaid's raises ----

const YEARS = [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024];
const day = (year: number): number => Date.UTC(year, 0, 1) / 864e5;
/** A made-up hospital whose accounts change as told from one year on. */
function hospital(
  id: string,
  state: string,
  from: number,
  after: Partial<Record<'medicaid' | 'medicaidIncome' | 'medicareBasic', number>>,
  company = id,
): Followed {
  const reports = YEARS.map((year): PeriodReport => {
    const now = (k: keyof typeof after): number => (year >= from ? (after[k] ?? 1) : 1);
    const medicaidIncome = 25e6 * now('medicaidIncome');
    return {
      ...{ from: day(year), to: day(year + 1) - 1 },
      ...{ stays: 5000, days: 25000, medicareStays: 2000 },
      medicareBasic: 2e7 * now('medicareBasic'),
      ...{ inpatient: 3e8, outpatient: 3e8 },
      medicaid: 9e7 * now('medicaid'),
      income: 275e6 + medicaidIncome,
      medicaidIncome,
      ...{ spending: 29e7, payroll: 12e7, temporary: 2e6 },
    };
  });
  return { id, state, area: state, owner: 'n', company, reports, claims: {} };
}

test("raises are told from cuts, from a loss of patients, and Medicaid's from Medicare's", () => {
  const raised = { medicaidIncome: 1.7 };
  const found = behindRaises([
    hospital('a', 'NC', 2021, raised, 'chain'),
    hospital('b', 'NC', 2021, raised, 'chain'),
    // The same company in another state, and in another year.
    hospital('c', 'TX', 2021, raised, 'chain'),
    hospital('d', 'NC', 2019, raised, 'chain'),
    // More money for fewer patients, and the same money for far fewer.
    hospital('e', 'OH', 2020, { medicaid: 0.8, medicaidIncome: 1.3 }),
    hospital('f', 'OH', 2020, { medicaid: 0.6 }),
    hospital('g', 'OH', 2022, { medicaidIncome: 0.6 }),
    hospital('h', 'OH', 2022, { medicareBasic: 1.5 }),
    hospital('i', 'OH', 2022, { medicaidIncome: 1.1 }),
    // Maryland sets all prices itself, so it is left out.
    hospital('j', 'MD', 2021, raised),
  ]);
  assert.equal(found.medicaid.raises, 6);
  assert.equal(found.medicaid.cuts, 1);
  assert.deepEqual([found.medicare.raises, found.medicare.cuts], [1, 0]);
  assert.deepEqual(found.kinds, { money: 4, both: 1, patients: 1 });
  assert.equal(found.together, 2, 'one company, one state, one year');
  // Four raises of $17.5 million, one of $12.5 million beyond the old rate, one of $10 million.
  // Leap years make years differ by a day.
  const millions = (x: number, expected: number): void =>
    assert.ok(Math.abs(x / 1e6 / expected - 1) < 1e-3, `${x}, not ${expected} million`);
  millions(found.money, 4 * 17.5 + 12.5 + 10);
  const carolina = found.places.find((p) => p.state === 'NC' && p.year === 2021)!;
  assert.deepEqual([carolina.raises, carolina.cuts], [2, 0]);
  millions(carolina.money, 35);
  const known = onRecord(found, { NC: [2021], TX: [2020], OH: [2020, 2021] });
  assert.equal(known.raises, 2 + 0 + 2);
  millions(known.money, 35 + 12.5 + 10);
});

test('the real raises add up', () => {
  const { beside, kinds, largest, medicaid, medicare, money, places, together } = overTime.raises;
  assert.equal(sum(Object.values(kinds)), medicaid.raises);
  assert.equal(sum(places.map((p) => p.raises)), medicaid.raises);
  assert.ok(Math.abs(sum(places.map((p) => p.money)) / money - 1) < 0.01);
  // The same raises and cuts as in the test of what hospitals do with the money.
  const { jumps, raises } = overTime.money.owners.all;
  assert.deepEqual([medicaid.raises, medicaid.raises + medicaid.cuts], [raises!.cases, jumps]);
  const often = (x: typeof medicaid): number => x.raises / x.judged;
  assert.ok(often(medicaid) > 10 * often(medicare), "Medicare's pay hardly ever jumps");
  // Raises lifted hospitals from below the others to above them.
  assert.ok(beside.raised[0] < beside.same[0] && beside.raised[1] > beside.same[1]);
  between(largest, 0.4, 0.5, 'almost half of it in the thirty largest');
  assert.ok(together < medicaid.raises);
});

test('programs of extra pay are in the years they are said to be', () => {
  const { raises } = overTime;
  const known = onRecord(raises, programs);
  between(known.money / raises.money, 0.3, 0.37, 'a third of the money');
  const page = file('explorer/sections.js');
  for (const [state, years] of Object.entries(programs)) {
    assert.ok(state in raises.states, state);
    assert.ok(
      years.every((y) => JUMPS.includes(y)),
      state,
    );
    assert.ok(known.byState[state]!.raises > 0, `${state} has no raise in these years`);
    // The page's table names the first and the last of them.
    const label = page.match(new RegExp(`\\b${state}: \\[\\s*'([^']+)'`))?.[1] ?? '';
    for (const y of [Math.min(...years), Math.max(...years)])
      assert.ok(label.includes(String(y)), `${state}: "${label}" does not name ${y}`);
  }
  // North Carolina: nearly every hospital at once, mostly the same money in another form.
  const { judged, raises: count } = known.byState.NC!;
  assert.ok(count / judged > 0.9);
  const [then, now] = [JUMPS.indexOf(2020), JUMPS.indexOf(2022)];
  const { NC, KY } = raises.states;
  assert.ok(NC!.medicaid[now]! > 1.5 * NC!.medicaid[then]! && NC!.income[now]! < 1.01);
  // Kentucky: new money.
  assert.ok(KY!.medicaid.at(-1)! > KY!.medicaid[then]! && KY!.income.at(-1)! > 1.05);
});

// ---- Permits and prices ----

test('the saved comparison of states follows from the prices', withClaims, () => {
  const filings = loadFilings();
  const now = compareStates(P, filings, openings);
  same(now, saved);

  // If private plans paid a fifth more in every state with a permit, each comparison would say so.
  const dearer: Filings = {
    ...filings,
    hospitals: filings.hospitals.map((f) =>
      f.claim?.price !== undefined && permitNeeded.includes(stateOf(f))
        ? { ...f, claim: { ...f.claim, price: 1.2 * f.claim.price } }
        : f,
    ),
  };
  const then = compareStates(P, dearer, openings);
  then.prices.forEach((x, k) => {
    const rise = x.change - now.prices[k]!.change;
    assert.ok(Math.abs(rise - Math.log(1.2)) < 1e-6, `${x.label}: ${rise}`);
  });
  assert.ok(then.chance.price < 0.5 * now.chance.price);
});

test('what the page says about permits is true', () => {
  const { chance, ended: end, free, opened, openings: counted, permit, prices } = sim.states;
  assert.equal(permit.states - 1, 26, '26 states and Washington, D.C.');
  assert.equal(free.states, 21);
  between(permit.rate / free.rate, 0.14, 0.19, 'a sixth as many open');
  for (const x of counted) assert.ok(x.permit < 0.3 * x.free, x.label);
  assert.ok(opened.change + opened.give < 0 && chance.opened < 0.01);
  // Prices are not higher where a permit is needed, and every difference is within its margin.
  assert.ok(permit.price < free.price && permit.published < free.published);
  for (const x of prices) assert.ok(Math.abs(x.change) < x.give, x.label);
  const alike = prices.find((x) => x.label.includes('regions'))!;
  assert.ok(Math.abs(alike.change) < 0.01 && chance.price > 0.5);
  between(alike.give, 0.1, 0.12, 'give or take 11%');
  // New hospitals are few and small everywhere.
  between((free.hospitals * free.people) / 1e6, 1500, 1650, 'about 1,600 hospitals stand');
  assert.ok(free.newBeds < 50 && free.opened < 0.06 * 1600);
  assert.deepEqual([end.state, end.before, end.after], ['FL', 1, 7]);
});

test('the example of Louisiana adds up', () => {
  const [raise, own, before, after] = sim.states.facts.louisiana!;
  between(own! / raise!, 0.135, 0.145, 'the hospitals pay $14 of each $100');
  assert.ok(after! > before! && after! < 1);
  const [payment, federal, budget, tax] = sim.states.facts.sharedPayment!;
  assert.equal(federal! + budget! + tax!, payment);
});
