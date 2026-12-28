// What happens to the amount of care under every change: is it worked out for all of them, does it
// move the way patients and sellers would, and does the page say it?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../explorer/data.js';
import '../explorer/dots.js';
import './no-browser.ts';
import '../explorer/ui.js';
import type { Pack } from '../src/explorer.ts';
import { type LeverResult, leversOf, runLever } from '../src/levers.ts';
import type { Params } from '../src/params.ts';
import { newStudy } from '../src/study.ts';

type Shown = Pick<Pack['policies'][number], 'care' | 'careWhy' | 'careOffered' | 'group'>;
/** The parts of explorer/ui.js used here. It is plain JavaScript. */
interface Page {
  careText(policy: Shown): string;
  careRange(policy: Pick<Shown, 'care' | 'careOffered'>): string;
}
const { SIM: sim, UI: page } = globalThis as unknown as { SIM: Pack; UI: Page };

const study = newStudy({ agents: 20000 });
const levers = leversOf(study);
const results = new Map(levers.map((l) => [l.policy.id, runLever(study, l).result]));
const of = (id: string): LeverResult => results.get(id)!;
/** The same country with one of its inputs changed. */
function withInput(edit: (P: Params) => void): (id: string) => LeverResult {
  const other = newStudy({ agents: 20000, edit });
  const list = leversOf(other);
  return (id) => runLever(other, list.find((l) => l.policy.id === id)!).result;
}

test('every change says how much care people get, and why', () => {
  for (const [id, r] of results) {
    assert.ok(Math.abs(r.care) < 0.08, `${id}: ${r.care}`);
    assert.ok(Math.abs(r.careOffered) < 0.15, `${id}: ${r.careOffered}`);
    // A reason stands exactly where there is something to explain.
    assert.equal(r.careWhy !== '', Math.abs(r.care) >= 0.0005, `${id}: ${r.care} ${r.careWhy}`);
    if (r.careWhy.includes('part of the bill'))
      assert.ok(r.careWhy.endsWith(r.care > 0 ? 'shrinks' : 'grows'), id);
  }
});

test('patients use a little more care where prices fall, and less where they rise', () => {
  for (const id of ['cap200', 'cap150', 'site-neutral', 'physician-cap', 'brand-peers'])
    assert.ok(of(id).care > 0 && of(id).care < 0.01, `${id}: ${of(id).care}`);
  assert.ok(of('cap150').care > of('cap200').care);
  assert.ok(of('no-official-prices').care < 0);
  // Members of a private Medicare plan pay fixed amounts, whatever Medicare pays the plan.
  assert.equal(of('ma-parity').care, 0);
  // People with Medicaid pay next to nothing, so its prices do not reach them.
  assert.ok(Math.abs(of('medicaid-parity').care) < 0.0005);
});

test('they do so because the trial behind the model says that people respond to prices', () => {
  const numb = withInput((P) => void (P.care.priceSensitivity = 0));
  for (const id of ['cap150', 'brand-peers', 'no-official-prices'])
    assert.ok(Math.abs(numb(id).care) < 1e-9, `${id}: ${numb(id).care}`);
});

test('if sellers follow their pay, lower prices mean less care and higher ones more', () => {
  for (const id of ['cap200', 'cap150', 'oon-cap', 'site-neutral', 'perfect-market'])
    assert.ok(of(id).careOffered < 0, `${id}: ${of(id).careOffered}`);
  assert.ok(of('cap150').careOffered < of('cap200').careOffered);
  assert.ok(of('no-official-prices').careOffered > 0);
  assert.ok(of('medicaid-parity').careOffered > 0);
  // Whoever saves on the way to the same care has no reason to do less of it.
  for (const id of ['lean', 'short-records', 'simpler-billing', 'more-doctors'])
    assert.ok(Math.abs(of(id).careOffered - of(id).care) < 1e-4, id);
  // The policies themselves leave this out.
  const cap = withInput((P) => void (P.levers.offerResponse = 0))('cap200');
  assert.ok(Math.abs(cap.careOffered - cap.care) < 1e-9);
  assert.ok(Math.abs(cap.change - of('cap200').change) < 1);
});

test('the page says it for every change, in words that fit', () => {
  assert.equal(sim.policies.length, levers.length);
  const SHORT =
    /^(as much care as today|\d+\.\d% less to \d+\.\d% more care|(0|\d+\.\d%) to \d+\.\d% (more|less) care|\d+\.\d% (more|less) care)$/;
  for (const p of sim.policies) {
    const text = page.careText(p);
    assert.match(
      text,
      /^People get (about as much care as today|\d+\.\d% (more|less) care, .+?)\./,
    );
    assert.ok(!/undefined|NaN|0\.0%|, \./.test(text), `${p.id}: ${text}`);
    assert.match(page.careRange(p), SHORT, p.id);
    assert.equal(/developed/.test(text), p.group === 'drugs', p.id);
  }
});

test('the wording follows the numbers', () => {
  const say = (care: number, careOffered: number, careWhy = 'because of a test'): string =>
    page.careText({ care, careOffered, careWhy, group: 'prices' });
  assert.equal(say(0.0002, 0.0001, ''), 'People get about as much care as today.');
  assert.equal(say(-0.012, -0.0121), 'People get 1.2% less care, because of a test.');
  assert.equal(say(0.0014, 0.0008), 'People get 0.1% more care, because of a test.');
  assert.equal(
    say(0.001, -0.024),
    'People get 0.1% more care, because of a test. If hospitals and doctors also did 1% less for every 1% less in pay, it would be 2.4% less.',
  );
  assert.equal(
    say(0, 0.013, ''),
    'People get about as much care as today. If hospitals and doctors also did 1% more for every 1% more in pay, it would be 1.3% more.',
  );
  const range = (care: number, careOffered: number): string =>
    page.careRange({ care, careOffered });
  assert.equal(range(0.001, -0.024), '2.4% less to 0.1% more care');
  assert.equal(range(-0.008, 0.027), '0.8% less to 2.7% more care');
  assert.equal(range(-0.004, -0.032), '0.4% to 3.2% less care');
  assert.equal(range(0.053, 0.018), '1.8% to 5.3% more care');
  assert.equal(range(0, 0.013), '0 to 1.3% more care');
  assert.equal(range(0.0001, -0.0002), 'as much care as today');
  assert.equal(range(-0.0079, -0.0081), '0.8% less care');
});
