// The split of the gap with other countries.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { privateDollar } from '../src/hospitals.ts';
import { explainGap, peerCategories, priceExperiments, shapley } from '../src/rootcause.ts';
import { newStudy } from '../src/study.ts';

const { base, hospitals, labor } = newStudy({ agents: 20000 });
const close = (a: number, b: number, slack: number, what = ''): void =>
  assert.ok(Math.abs(a - b) <= slack, `${what} ${a} against ${b}`);

test('independent factors get exactly their own effect', () => {
  const effect: Record<string, number> = { a: 3, b: -1, c: 10 };
  const value = (on: ReadonlySet<string>): number => [...on].reduce((s, k) => s + effect[k]!, 100);
  const got = shapley(['a', 'b', 'c'], value);
  [3, -1, 10].forEach((want, k) => close(got[k]!, want, 1e-9));
});

test('factors that multiply share the overlap, and the parts add up to the whole', () => {
  // Price doubles and volume doubles: spending goes from 1 to 4, and each deserves half of 3.
  const value = (on: ReadonlySet<string>): number =>
    (on.has('price') ? 2 : 1) * (on.has('volume') ? 2 : 1);
  const [price, volume] = shapley(['price', 'volume'], value) as [number, number];
  close(price, 1.5, 1e-9);
  close(volume, 1.5, 1e-9);
});

test('both ways of splitting the gap add up to the same gap', () => {
  const r = explainGap(base, labor, 20);
  const P = base.world.params.peers;
  close(r.us, P.usPerPerson, 0.01 * P.usPerPerson, 'US spending');
  close(r.gap, r.us - r.peers, 1e-6, 'gap');
  for (const view of [r.price, r.income]) {
    const parts = view.factors.reduce((s, f) => s + f.amount, 0);
    close(parts + view.unexplained, r.gap, 1e-6, 'parts');
    for (const f of view.factors) assert.ok(f.low <= f.high, f.factor);
  }
});

test('spending abroad by category adds up to the published total', () => {
  const V = base.world.params.peers;
  const total = Object.values(peerCategories(V)).reduce((s, x) => s + x, 0);
  close(total, V.peerPerPerson, 1e-6);
});

test('each change to the market lowers the average private price', () => {
  const steps = Object.fromEntries(priceExperiments(base).map((x) => [x.id, x.price]));
  const { today } = steps as { today: number };
  assert.equal(today, base.world.params.markets.bargaining.hospitalMultiple);
  for (const id of ['full-cost', 'competition', 'incentive', 'big-insurer', 'fallback'])
    assert.ok(steps[id]! < today && steps[id]! >= 1, `${id}: ${steps[id]}`);
});

test('what private plans pay hospitals covers their own patients, others, and a surplus', () => {
  const d = privateDollar(base);
  const uses = [d.own, d.medicare, d.medicaid, d.uninsured, d.left];
  for (const x of uses) assert.ok(x > 0, uses.join(', '));
  close(
    uses.reduce((s, x) => s + x, 0),
    d.paid,
    1e-6 * d.paid,
    'uses',
  );
  // The rest of the surplus comes from other programs, such as workers' compensation.
  assert.ok(d.left < hospitals.revenue - hospitals.cost, 'more left over than the whole surplus');
});

test('making up for other payers would tie private prices to who else is treated', () => {
  // Swap one patient in a hundred, private for public, and find the private price that leaves
  // income per patient alone. The hospitals' own books give the shares and prices.
  const { books, paymentToCost: paid } = hospitals;
  const units = books.reduce((s, b) => s + b.units, 0);
  const share = books.reduce((s, b) => s + b.units * b.privateShare, 0) / units;
  const swapped = [paid.medicare, paid.advantage, paid.medicaid].map(
    (x) => (paid.private * share - 0.01 * x) / (share - 0.01) / paid.private - 1,
  );
  const { perPoint } = privateDollar(base);
  assert.ok(perPoint > 0.9 * Math.min(...swapped) && perPoint < Math.max(...swapped));
});
