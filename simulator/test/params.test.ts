import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  changedIn1999,
  comparing1999,
  evidence,
  labor,
  nhe,
  raw,
  sources,
  year1999,
} from '../src/load.ts';
import { type Confidence, listParams } from '../src/params.ts';

const rows = listParams(raw);
const rows1999 = [...changedIn1999(), ...comparing1999()];
const known = new Set(Object.keys(sources));

test('every number names a known source and says how sure it is', () => {
  const levels: Confidence[] = ['reported', 'estimate', 'calibrated', 'assumption'];
  assert.ok(rows.length > 200, `only ${rows.length} parameters found`);
  assert.ok(rows1999.length > 90, `only ${rows1999.length} parameters found for 1999`);
  for (const r of [...rows, ...rows1999]) {
    assert.ok(known.has(r.source), `${r.path}: unknown source "${r.source}"`);
    assert.ok(levels.includes(r.confidence), `${r.path}: unknown confidence "${r.confidence}"`);
  }
  const { facts, then, levers, fees, shortfall, overTime, market } = evidence;
  const { refuse, limits, bigBills, exchange, open, basics, states, simple, growth } = evidence;
  const { germany, insurers } = evidence;
  const groups = {
    facts,
    then,
    levers,
    fees,
    shortfall,
    overTime,
    market,
    refuse,
    limits,
    bigBills,
    exchange,
    open,
    basics,
    states,
    simple,
    growth,
    germany,
    insurers,
  };
  for (const [group, list] of Object.entries(groups))
    for (const [key, x] of Object.entries(list))
      assert.ok(known.has(x.s), `${group}.${key}: unknown source "${x.s}"`);
});

test('a number resting on a modelling choice alone is never called reported', () => {
  for (const r of [...rows, ...rows1999])
    if (r.source === 'model') assert.notEqual(r.confidence, 'reported', r.path);
});

test('the central value lies inside its own range', () => {
  const walk = (node: unknown, path: string): number => {
    if (typeof node !== 'object' || node === null || Array.isArray(node)) return 0;
    const leaf = node as { v?: unknown; lo?: number; hi?: number };
    if ('v' in leaf) {
      if (leaf.lo === undefined) return 0;
      assert.ok(leaf.hi! > leaf.lo, `${path}: empty range`);
      if (typeof leaf.v === 'number')
        assert.ok(leaf.v >= leaf.lo && leaf.v <= leaf.hi!, `${path}: value outside its range`);
      return 1;
    }
    return Object.entries(node).reduce((n, [k, x]) => n + walk(x, `${path}.${k}`), 0);
  };
  assert.ok(walk(raw, 'params') > 25);
  walk(year1999, '1999');
});

test('the range tried for private hospital prices reaches every published reading', () => {
  const { lo, hi } = raw.markets.bargaining.hospitalMultiple;
  const { privatePaymentToCost, medicarePaymentToCost } = evidence.facts;
  const inAccounts = privatePaymentToCost.v[0]! / medicarePaymentToCost.v[0]!;
  assert.ok(lo < inAccounts + 0.005, `the hospital association's survey says ${inAccounts}`);
  assert.ok(hi >= 2.54, 'RAND says 2.54');
});

test('every source is cited somewhere, and can be looked up', () => {
  const folder = new URL('../params/', import.meta.url);
  const code = new URL('../src/', import.meta.url);
  const text =
    readdirSync(folder)
      .filter((f) => f !== 'sources.json')
      .map((f) => readFileSync(new URL(f, folder), 'utf8'))
      .join() +
    readFileSync(new URL('validate.ts', code), 'utf8') +
    `"${labor.source}" "${nhe.source}"`;
  for (const [id, s] of Object.entries(sources)) {
    assert.ok(new RegExp(`["']${id}["']`).test(text), `nothing cites ${id}`);
    assert.match(s.url, /^(https:\/\/|\.\.\/)/, id);
  }
});

test('every parameter is used by the model', () => {
  const code = new URL('../src/', import.meta.url);
  const text = readdirSync(code)
    .map((f) => readFileSync(new URL(f, code), 'utf8'))
    .join();
  for (const r of rows) {
    const name = r.path.split('.').at(-1)!;
    assert.match(text, new RegExp(`\\b${name}\\b`), `${r.path} is never read`);
  }
});
