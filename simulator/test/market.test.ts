// Whether it is a market that fails: what the page says about who sets prices, about owners, about
// money for Medicaid and about repairs to the market is true of the numbers. These tests read the
// page's own data file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../explorer/data.js';
import type { Pack } from '../src/explorer.ts';
import { REPAIRED } from '../src/levers.ts';

const { SIM: sim } = globalThis as unknown as { SIM: Pack };
const { perPerson, sameThing, setters } = sim.then!;
const { market } = sim;
const between = (x: number, low: number, high: number, claim: string): void =>
  assert.ok(x >= low && x <= high, `"${claim}" does not hold: ${x}`);
const setter = (id: string) => setters.find((s) => s.id === id)!;
const policy = (id: string): Pack['policies'][number] => sim.policies.find((p) => p.id === id)!;

test('little is bought where buyers can compare, and that part grew least', () => {
  const part = (id: string, year: 'then' | 'now'): number => setter(id)[year] / perPerson[year];
  between(part('compared', 'now'), 0.11, 0.13, 'about $12 of each $100');
  assert.ok(part('compared', 'now') < part('compared', 'then'));
  const grew = (id: string): number => setter(id).now / setter(id).then;
  for (const { id } of setters)
    if (id !== 'compared' && id !== 'other') assert.ok(grew(id) > grew('compared'), id);
  const listed = setters.reduce((s, x) => s + x.onList.now, 0);
  between(listed / perPerson.now, 0.145, 0.165, 'the list of the committee: $15 of each $100');
});

test('prices fell where many makers compete, and rose most where one may sell', () => {
  const [first, ...others] = sameThing;
  assert.equal(first!.label, 'A generic drug, many makers');
  assert.ok(first!.change < 0 && others.every((x) => x.change > 0));
  assert.equal(others.at(-1)!.setter, 'patent');
  const rose = (label: string): number => sameThing.find((x) => x.label.startsWith(label))!.change;
  for (const what of ['A doctor visit', 'A hospital stay'])
    assert.ok(rose(`${what}, an insurer`) > rose(`${what}, Medicare`), what);
  // The exception that the findings name: patients can compare dentists.
  assert.ok(rose('A dental visit') > rose('A doctor visit, an insurer'));
  // The more makers a generic has, the cheaper it is.
  assert.deepEqual(
    market.makers,
    [...market.makers!].sort((a, b) => a - b),
  );
});

test('profit explains little of the price', () => {
  const { besideNonprofit, owners } = sim.hospitals.claims;
  const [nonprofit, forProfit, publicOnes] = owners;
  assert.deepEqual(
    owners.map((g) => g.label),
    ['Nonprofit', 'For-profit', 'Public'],
  );
  assert.ok(Math.abs(owners.reduce((s, g) => s + g.ofAllCare, 0) - 1) < 1e-4);
  between(nonprofit!.ofAllCare + publicOnes!.ofAllCare, 0.88, 0.9, '89% of all hospital care');
  for (const g of owners) assert.ok(g.price > 2, `${g.label}: more than twice Medicare's price`);
  // For-profit hospitals get a little more than similar ones, and keep far more of it.
  between(besideNonprofit.forProfit.change, 0.03, 0.13, 'about 9% more');
  assert.ok(besideNonprofit.public.change + besideNonprofit.public.give < 0);
  assert.ok(forProfit!.kept > 3 * nonprofit!.kept && forProfit!.cost < nonprofit!.cost);
});

test('the example of a tax on hospitals adds up', () => {
  const [tax, added, raised, kept] = market.taxExample!;
  assert.equal(tax! + added!, raised! + kept!);
  assert.ok(raised! > tax!, 'together the hospitals get back more than they pay');
  const [own, all] = market.ownTaxes!;
  assert.ok(own! / all! > 0.8);
});

test('repairs to the market save less than rules on prices', () => {
  const [repaired, perfect, rules] = [REPAIRED, 'perfect-market', 'strong'].map(policy);
  assert.ok(repaired!.change > perfect!.change && perfect!.change > rules!.change);
  // "Rules on prices would save more than twice as much."
  assert.ok(rules!.change < 2 * repaired!.change);
  between((-1000 * repaired!.change) / sim.total, 0.045, 0.055, 'about 5%');
  // "If all did as well as the most hopeful studies say, they would save more than the rules. If all
  // did badly, health care would cost more."
  between(repaired!.low / rules!.change, 1.05, 1.3, 'at best more than the rules');
  between(repaired!.high / -repaired!.change, 0.1, 0.45, 'at worst nothing is saved');
  // Taking the government's list of fees away saves nothing.
  assert.ok(policy('fees-bargain').low > 0);
  const { gap, us } = sim.why.gap;
  const closes = (p: typeof repaired): number => ((-1000 * p!.change) / sim.total) * (us / gap);
  between(closes(repaired), 0.1, 0.13, 'a little more than a tenth of the gap');
  between(closes(perfect), 0.18, 0.23, 'about a fifth');
  between(closes(rules), 0.22, 0.25, 'almost a quarter');
});

test('every text counts the changes to the rules correctly', () => {
  const places = ['../../README.md', '../README.md', '../explorer/index.html'] as const;
  for (const place of places) {
    const text = readFileSync(new URL(place, import.meta.url), 'utf8');
    const counts = [...text.matchAll(/(\d+) (?:policy )?changes/g)].map((m) => Number(m[1]));
    assert.ok(counts.length > 0, `${place} no longer says how many`);
    for (const n of counts) assert.equal(n, sim.policies.length, place);
  }
});
