// The simulated country: is it built as described, does it repeat, and does the money add up?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { balances, costShares, KINDS_OF_END } from '../src/flows.ts';
import { labelOf } from '../src/labels.ts';
import { raw } from '../src/load.ts';
import { averageShare, memberPays, typicalYears } from '../src/plans.ts';
import { TODAY } from '../src/policy.ts';
import { buildPrices, hospitalIndex } from '../src/prices.ts';
import { inverseNormal, lognormal, poisson, Rng } from '../src/rng.ts';
import { newStudy } from '../src/study.ts';
import { tracer } from '../src/trace.ts';
import { COV, EXTRA, SECTORS } from '../src/types.ts';
import { judge } from '../src/validate.ts';

const study = newStudy({ agents: 20000 });
const { base, flows } = study;
const { world, accounts, targets } = base;
const { pop, cov, map } = world;
const near = (a: number, b: number, share: number, what: string): void =>
  assert.ok(Math.abs(a - b) <= share * Math.abs(b), `${what}: ${a} is not within ${share} of ${b}`);

test('chance behaves: averages come out right', () => {
  const rng = new Rng().seed(1, 2, 3);
  const n = 40000;
  let events = 0;
  let cost = 0;
  for (let k = 0; k < n; k++) {
    events += poisson(rng.next(), 1.7);
    cost += lognormal(rng.normal(), 1.5);
  }
  near(events / n, 1.7, 0.02, 'poisson mean');
  near(cost / n, 1, 0.04, 'lognormal mean');
  near(inverseNormal(0.975), 1.95996, 1e-4, 'normal quantile');
  assert.equal(poisson(0.5, 0), 0);
});

test('a plan charges the deductible, then a share, then stops at the limit', () => {
  const plan = { deductible: 1000, coinsurance: 0.2, max: 3000 };
  assert.equal(memberPays(plan, 400), 400);
  assert.equal(memberPays(plan, 6000), 2000);
  assert.equal(memberPays(plan, 1e6), 3000);
  const years = typicalYears(6000, 3);
  const share = averageShare(plan, years);
  assert.ok(share > averageShare({ ...plan, deductible: 100 }, years));
  assert.ok(share > 0 && share < 1);
});

test('households are families that add up to the population', () => {
  const { households: H } = pop;
  assert.equal(
    H.size.reduce((s, x) => s + x, 0),
    pop.n,
  );
  for (let h = 1; h < H.n; h++) assert.equal(H.start[h], H.start[h - 1]! + H.size[h - 1]!);
  for (let i = 0; i < pop.n; i++) {
    if (pop.age[i] !== 0) continue;
    const start = H.start[pop.household[i]!]!;
    const home = Array.from({ length: H.size[pop.household[i]!]! }, (_, k) => start + k);
    assert.ok(
      home.some((j) => pop.gaveBirth[j]),
      `infant ${i} has no mother`,
    );
  }
});

test('coverage matches published head counts', () => {
  const T = raw.coverage.targets;
  const count = (...codes: number[]): number =>
    cov.main.reduce((s, c) => s + (codes.includes(c) ? pop.weight : 0), 0);
  near(count(COV.employer), T.employer.v, 0.02, 'employer plans');
  near(count(COV.medicaid), T.medicaid.v, 0.02, 'Medicaid');
  near(count(COV.medicare, COV.medicareAdvantage), T.medicare.v, 0.02, 'Medicare');
  near(count(COV.nongroup), T.nongroup.v, 0.02, 'own plans');
  const share = raw.coverage.medicareAdvantageShare.v;
  near(count(COV.medicareAdvantage), T.medicare.v * share, 0.03, 'Medicare Advantage');
  // Second coverage belongs to Medicare members only.
  for (let i = 0; i < pop.n; i++)
    if (cov.extra[i] !== EXTRA.none)
      assert.ok(cov.main[i] === COV.medicare || cov.main[i] === COV.medicareAdvantage);
});

test('the same seed gives the same country, another seed a different one', () => {
  const small = { agents: 5000 };
  const [a, b, c] = [newStudy(small), newStudy(small), newStudy({ ...small, seed: 2 })];
  assert.deepEqual(a.base.outcome.personTotal, b.base.outcome.personTotal);
  assert.notDeepEqual(a.base.outcome.personTotal, c.base.outcome.personTotal);
});

test('simulated and copied money together equal the national accounts, cell by cell', () => {
  accounts.simulated.forEach((x, k) => {
    assert.ok(x >= 0 && accounts.notSimulated[k]! >= -1, `cell ${k}`);
  });
  const care = SECTORS.reduce((s, x) => s + (targets.matrix[x]?.total ?? 0) * 1e6, 0);
  const sum = [...accounts.simulated, ...accounts.notSimulated].reduce((s, x) => s + x, 0);
  near(sum, care, 1e-4, 'care');
  const { overhead: o, governmentAdmin, publicHealth, investment } = accounts;
  const rest = o.private + o.medicare + o.medicaid + o.other;
  near(sum + rest + governmentAdmin + publicHealth + investment, accounts.total, 1e-3, 'all');
  assert.equal(accounts.total, targets.nhe * 1e6);
});

test('correction factors stay within their limits', () => {
  for (const group of Object.values(base.calibration))
    for (const [sector, f] of Object.entries(group!))
      assert.ok(f >= 0.5 && f <= 2, `${sector} ${f}`);
});

test('every dollar that enters a box leaves it, and every box has a name', () => {
  let paid = 0;
  let received = 0;
  for (const b of balances(flows)) {
    assert.ok(labelOf(b.node).every((x) => x.length > 0));
    if (b.in === 0) paid += b.out;
    else if (b.out === 0) received += b.in;
    else near(b.in, b.out, 1e-6, b.node);
  }
  near(paid, accounts.total, 1e-3, 'paid by households');
  near(received, accounts.total, 1e-3, 'received');
  for (const f of flows) {
    labelOf(f.from);
    labelOf(f.to);
    assert.ok(Number.isFinite(f.amount), `${f.from} > ${f.to}`);
  }
});

test('what providers spend never exceeds what they take in', () => {
  for (const [sector, row] of Object.entries(costShares(base, study.labor))) {
    near(
      KINDS_OF_END.reduce((s, e) => s + row[e], 0),
      1,
      1e-9,
      sector,
    );
    for (const e of KINDS_OF_END) assert.ok(row[e] >= 0, `${sector}: negative ${e}`);
  }
});

test('insurers keep the profit that regulators counted for each kind of plan', () => {
  const shares = world.params.finance.insurer.profitShareOfLoad;
  const profit = (from: string): number =>
    flows.reduce(
      (s, f) => s + (f.to === 'end/insurers/profit' && f.from.startsWith(from) ? f.amount : 0),
      0,
    );
  for (const [plan, path] of [
    ['private', 'payer/private'],
    ['medicare', 'payer/medicare/advantage'],
    ['medicaid', 'payer/medicaid'],
  ] as const)
    near(profit(path), shares[plan] * accounts.overhead[plan], 1e-6, plan);
  // At the shares of any year in the regulators' report it stays below 1.5% of spending.
  const all = profit('payer/') / accounts.total;
  assert.ok(all > 0.002 && all < 0.015, `insurer profit is ${all} of spending`);
});

test('no one uses an impossible amount of care, and averages by age still hold', () => {
  const { items, needs } = world;
  const K = items.length;
  const bands = world.params.care.bands;
  for (const { id, index, most } of items) {
    let top = 0;
    for (let i = 0; i < pop.n; i++) top = Math.max(top, needs.rate[i * K + index]!);
    assert.ok(top <= most, `${id}: someone expects ${top} a year, the ceiling is ${most}`);
  }
  assert.ok(Math.max(...base.outcome.personVisits) < 150, 'doctor visits in a year');

  // Hospital stays by age follow the published pattern, below and above 65.
  const stays = items.find((x) => x.id === 'inpatient')!.index;
  const shape = raw.care.services.inpatient.v.byAge;
  const level = bands.map((from, b) => {
    const to = bands[b + 1] ?? Infinity;
    let sum = 0;
    let people = 0;
    for (let i = 0; i < pop.n; i++)
      if (pop.age[i]! >= from && pop.age[i]! < to) {
        people += 1;
        sum += needs.rate[i * K + stays]!;
      }
    return sum / people / shape[b]!;
  });
  bands.forEach((from, b) => near(level[b]!, level[from < 65 ? 0 : 5]!, 1e-3, `age ${from}`));
});

test("one person's year is exactly what was added to the national total", () => {
  const follow = tracer(base);
  for (const i of [11, 5000, 12345, 19999]) {
    const t = follow(i);
    near(t.total + 1, base.outcome.personTotal[i]! + 1, 1e-3, `person ${i}`);
    near(t.outOfPocket + 1, base.outcome.personOop[i]! + 1, 1e-3, `person ${i}, own payments`);
  }
});

test('private hospital prices average the published multiple and follow bargaining power', () => {
  const P = world.params.markets;
  const book = buildPrices(P, map, TODAY, 1.13, world.seed);
  let people = 0;
  let sum = 0;
  for (const m of map.markets)
    for (const h of m.hospitals)
      m.insurerShare.forEach((share, k) => {
        const [own, self] = [false, true].map(
          (x) => book.hospital[hospitalIndex(book, h.id, k, x)]!,
        ) as [number, number];
        // Insurers bargain less hard with an employer's money.
        assert.ok(self > own);
        const w = m.population * h.share * share;
        people += w;
        sum += w * (own * (1 - P.selfInsuredShare) + self * P.selfInsuredShare);
        // The larger insurer in a town pays the lower price at the same hospital.
        m.insurerShare.forEach((other, j) => {
          if (other > share + 1e-9)
            assert.ok(book.hospital[hospitalIndex(book, h.id, j, false)]! < own);
        });
      });
  near(sum / people, 1, 1e-6, 'average price');
});

test('a check is judged by its distance to the nearer end of the published range', () => {
  assert.equal(judge(1, 0.9, 1.1).verdict, 'match');
  assert.equal(judge(0.96, 1, 1).verdict, 'match');
  assert.equal(judge(1.3, 0.9, 1.1).verdict, 'close');
  // A wide range must not make a miss look smaller.
  assert.equal(judge(18, 22.5, 34.6).verdict, 'close');
  assert.equal(judge(17.9, 22.5, 34.6).verdict, 'miss');
  // Margins sit near zero: 1.4 points off counts as 14%, not 35%.
  assert.ok(Math.abs(judge(-0.026, -0.04, -0.04).gap - 0.14) < 1e-9);
});
