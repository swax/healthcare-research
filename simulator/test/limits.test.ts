// What patients pay in a year at most, and other ways to let somebody say no to a price: do the new
// rules do what they say, and is what the page says about them true? The page's claims are read from
// its own data file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../explorer/data.js';
import type { Pack } from '../src/explorer.ts';
import { leversOf, runLever, SAY_NO } from '../src/levers.ts';
import { compareLimits, designs, familiesUnder } from '../src/limits.ts';
import { type Policy, TODAY } from '../src/policy.ts';
import { buildPrices, usualPrices } from '../src/prices.ts';
import { INCOME_BANDS, simulate } from '../src/simulate.ts';
import { newStudy } from '../src/study.ts';
import { COV, PAY, PAYERS } from '../src/types.ts';
import { groupOf, owedOn, YearSimulator } from '../src/year.ts';

const { SIM: sim } = globalThis as unknown as { SIM: Pack };
const study = newStudy({ agents: 20000 });
const { base } = study;
const { world, calibration } = base;
const { params, pop } = world;
const [today, income, none, half] = designs(params.levers) as [Policy, Policy, Policy, Policy];
const lever = (id: string): Policy => leversOf(study).find((l) => l.policy.id === id)!.policy;
const change = (policy: Policy): ReturnType<typeof runLever>['result'] =>
  runLever(study, { policy, group: 'use', basis: 'model', plain: '' }).result;
const between = (x: number, low: number, high: number, claim: string): void =>
  assert.ok(x >= low && x <= high, `"${claim}" does not hold: ${x}`);

/** What each family with a private plan pays in a year under a policy, $. */
function paidBy(policy: Policy): Map<number, number> {
  const year = new YearSimulator(world, policy, calibration);
  const paid = new Map<number, number>();
  for (let i = 0; i < pop.n; i++) {
    if (groupOf(year.coverageOf(i)) !== 'private') continue;
    year.run(i);
    const h = pop.household[i]!;
    paid.set(h, (paid.get(h) ?? 0) + Math.min(year.bill.limit, owedOn(year.bill)));
  }
  return paid;
}

test('a limit that follows income holds for the family as a whole, and only touches those above it', () => {
  const free = paidBy(none);
  const limited = paidBy(income);
  const [share] = params.levers.incomeLimit.share;
  let [above, below] = [0, 0];
  for (const [h, x] of limited) {
    const limit = share! * pop.households.income[h]!;
    assert.ok(x <= limit * (1 + 1e-5) + 0.01, `family ${h} pays ${x} of at most ${limit}`);
    if (free.get(h)! > 1.5 * limit) {
      above++;
      assert.ok(x > 0.999 * limit, `family ${h} pays ${x}, although its limit is ${limit}`);
    } else below++;
  }
  assert.ok(above > 200 && below > 3000, `${above}, ${below}`);
});

test('where patients pay half, they pay half until the limit, and the poor pay nothing', () => {
  const year = new YearSimulator(world, half, calibration);
  const visits = world.items.find((x) => x.id === 'primaryVisit')!.index;
  const { above, part, share } = params.levers.halfUntilLimit;
  let [checked, poor] = [0, 0];
  for (let i = 0; i < pop.n; i++) {
    if (groupOf(year.coverageOf(i)) !== 'private') continue;
    year.run(i);
    const fpl = pop.households.fpl[pop.household[i]!]!;
    let [all, free, own] = [0, 0, 0];
    for (const k of year.touched) {
      const { side } = world.items[k]!;
      if (side === 'simple' || side === 'longTerm') continue;
      const paid = year.priceOf(k);
      all += paid;
      // Preventive visits stay free, as the law requires.
      if (k === visits) free += params.coverage.preventiveShare * paid;
      own += year.pay[k * PAYERS.length + PAY.oop]!;
    }
    if (fpl < above[1]!) {
      poor++;
      assert.ok(own < 0.01, `person ${i}, at ${fpl} times the poverty line, pays ${own}`);
    } else if (owedOn(year.bill) < year.bill.limit && all > 0) {
      checked++;
      assert.ok(Math.abs(own / (part * (all - free)) - 1) < 1e-4, `person ${i}: ${own} of ${all}`);
    }
  }
  assert.ok(checked > 3000 && poor > 200, `${checked}, ${poor}`);
  assert.deepEqual([...share], [0, 0.05, 0.075]);
});

test('without a limit nobody reaches one, and today\u2019s design is today', () => {
  const { designs: four, levels } = compareLimits(study);
  const [now, byIncome, free, halves] = four;
  assert.deepEqual([now!.change, now!.spending, now!.care], [0, 0, 0]);
  assert.equal(free!.atLimit, 0);
  assert.equal(free!.reached, 0);
  // Without a limit families pay more, and more of them pay a lot.
  const heavy = (d: typeof now): number =>
    d!.families.reduce((s, f) => s + f.count * f.heavy, 0) /
    d!.families.reduce((s, f) => s + f.count, 0);
  assert.ok(heavy(free) > 1.3 * heavy(now), `${heavy(free)}, ${heavy(now)}`);
  for (let b = 0; b < INCOME_BANDS.length; b++) {
    assert.ok(free!.families[b]!.paid > now!.families[b]!.paid);
    assert.equal(byIncome!.families[b]!.heavy, 0, 'nobody pays over a tenth of their income');
    assert.equal(halves!.families[b]!.heavy, 0);
    assert.equal(byIncome!.families[b]!.count, now!.families[b]!.count);
  }
  // The lower the limit, the more it costs.
  const [strict, loose] = levels;
  assert.ok(strict!.share < 0.075 && loose!.share > 0.075);
  assert.ok(strict!.change > byIncome!.change && byIncome!.change > loose!.change);
  // Whoever pays more uses less care, and the reverse.
  assert.ok(halves!.care < free!.care && free!.care < 0);
  assert.ok(free!.keeps.stays > byIncome!.keeps.stays && byIncome!.keeps.stays > now!.keeps.stays);
  assert.ok(halves!.keeps.planned > free!.keeps.planned);
  // Low incomes pay less than today, high ones more.
  const paid = (d: typeof now, b: number): number => d!.families[b]!.paid;
  assert.ok(paid(byIncome, 0) < 0.7 * paid(now, 0) && paid(byIncome, 4) > 1.05 * paid(now, 4));
  assert.deepEqual(
    familiesUnder(base, today).map((f) => f.paid),
    now!.families.map((f) => f.paid),
  );
});

test('prices follow what patients keep only as far as the model is told', () => {
  const { priceResponse } = params.levers;
  const usual = priceResponse.perPoint;
  // A new policy each time, because what patients keep is found once for each.
  const under = (perPoint: number): ReturnType<typeof change> => {
    priceResponse.perPoint = perPoint;
    const r = change({ ...half });
    priceResponse.perPoint = usual;
    return r;
  };
  const [never, always] = [under(0), under(0.74)];
  // People at expensive hospitals may cut back more than others, which moves the average a little.
  assert.ok(Math.abs(never.privatePrices.hospital) < 0.005, `${never.privatePrices.hospital}`);
  assert.ok(Math.abs(never.privatePrices.physician) < 0.005, `${never.privatePrices.physician}`);
  assert.ok(always.privatePrices.hospital < -0.02 && always.change < never.change);
  // Even then less use does most of it.
  assert.ok(never.change < 0.75 * always.change, `${never.change}, ${always.change}`);
});

test('the usual price in the state only pulls down the hospitals above it', () => {
  const P = params.markets;
  const cost = 1 - params.finance.hospital.medicareMargin;
  const book = (policy: Policy): ReturnType<typeof buildPrices> =>
    buildPrices(P, world.map, policy, cost, world.seed);
  const before = book(TODAY);
  const after = book({ ...TODAY, usualPriceFallback: 1 });
  const usual = usualPrices(P, world.map, world.seed);
  const each = before.insurers * 2;
  let [pulled, left] = [0, 0];
  before.hospital.forEach((x, at) => {
    const state = usual[Math.floor(at / each)]!;
    const now = after.hospital[at]!;
    assert.ok(
      Math.abs(now - Math.min(x, state)) < 1e-9,
      `${x} became ${now} in a state at ${state}`,
    );
    if (x > state) pulled++;
    else left++;
  });
  assert.ok(pulled > 0.2 * before.hospital.length && left > 0.2 * before.hospital.length);
  // Medicare's own price plays no part in it.
  assert.equal(lever('oon-usual').outOfNetworkCap, undefined);
  assert.equal(lever(SAY_NO).outOfNetworkCap, undefined);
  assert.equal(lever(SAY_NO).hospitalCap, undefined);
});

test('contracts that bind insurers count for a part of what the White House expects', () => {
  const { hospital, part, physician } = params.levers.openContracts;
  const r = change(lever('open-contracts'));
  // Patients use a hair more care then, so the averages are not of exactly the same care.
  assert.ok(Math.abs(r.privatePrices.hospital + hospital * part) < 5e-4);
  assert.ok(Math.abs(r.privatePrices.physician + physician * part) < 1e-4);
  assert.ok(r.care > 0 && r.care < 0.001, `${r.care}`);
});

test('without official prices Medicare pays what private plans pay, and they pay the same as before', () => {
  const now = base.outcome;
  const then = simulate(world, lever('no-official-prices'), calibration);
  const K = world.items.length;
  const paid = (o: typeof now, c: number, k: number): number => {
    let sum = 0;
    for (let b = 0; b < INCOME_BANDS.length; b++)
      for (let q = 0; q < PAYERS.length; q++)
        sum += o.spend[((c * INCOME_BANDS.length + b) * K + k) * PAYERS.length + q]!;
    return sum / o.value[c * K + k]!;
  };
  const stays = world.items.find((x) => x.id === 'inpatient')!.index;
  assert.equal(paid(then, COV.employer, stays), paid(now, COV.employer, stays));
  const [medicare, job] = [paid(then, COV.medicare, stays), paid(then, COV.employer, stays)];
  // Members of Medicare live elsewhere and need other care, so the two are close and not equal.
  assert.ok(Math.abs(medicare / job - 1) < 0.1, `${medicare}, ${job}`);
  assert.ok(Math.abs(paid(now, COV.medicare, stays) - 1) < 0.1);
});

test('what the page says about yearly limits is true', () => {
  const [now, byIncome, free, halves] = sim.limits.designs;
  // It gives the same numbers as the part about saying no.
  assert.equal(now!.atLimit, sim.refuse.atLimit.part);
  assert.equal(now!.keeps.planned, sim.refuse.keeps.planned.part);
  between(byIncome!.keeps.planned, 0.065, 0.075, 'patients would keep $7 of each $100, not $6');
  between(free!.keeps.planned, 0.095, 0.115, 'about $10 without any limit');
  between(halves!.keeps.planned, 0.13, 0.16, 'about $14 if they pay half');
  // All families together pay about what they pay today, or a little more.
  const all = (d: typeof now): number => d!.families.reduce((s, f) => s + f.count * f.paid, 0);
  between(all(byIncome) / all(now) - 1, -0.01, 0.04, 'together about the same as today');
  // Furman expected 13% to 30% less spending. Patients in the RAND experiment cut back less.
  const [, least] = sim.limits.facts.halfUntilLimit!;
  between(halves!.spending / least!, 0.5, 1, 'less than the proposal expected');
  // Those with low incomes pay less, those with high incomes more.
  const [before, after] = [now!, byIncome!].map((d) => d.families.map((f) => f.paid));
  after!.forEach((x, b) => assert.ok(b < 3 ? x < before![b]! : x > before![b]!, `band ${b}: ${x}`));
  between(now!.families[1]!.heavy, 0.1, 0.2, 'many families just above the poverty line');
});

test('what the page says about saying no in every way at once is true', () => {
  const page = (id: string): Pack['policies'][number] => sim.policies.find((p) => p.id === id)!;
  const [all, contracts] = [page(SAY_NO), page('open-contracts')];
  // "It saves about as much as a limit on prices, one between 1.5 and 2 times what Medicare pays."
  assert.ok(all.change < page('cap200').change && all.change > page('cap150').change);
  const parts = ['shop-around', 'oon-usual', 'careful-insurers', 'antitrust', 'transparency'];
  for (const id of [...parts, 'workers-choose'])
    assert.ok(all.change < page(id).change && page(id).change < 0, id);
  // "The White House expects four times as much, and Congress's budget office a quarter."
  between(contracts.low / contracts.change, 3.8, 4.2, 'four times as much');
  between(contracts.high / contracts.change, 0.2, 0.3, 'a quarter');
  // "Most of it needs no price set by a law."
  const policy = lever(SAY_NO);
  const free = change({ ...policy, usualPriceFallback: undefined });
  between(free.change / change(policy).change, 0.8, 0.95, 'most of it needs no price set by a law');
});

test('what the page says about limits on prices and Medicare\u2019s own prices is true', () => {
  const cost = sim.why.prices.at(-1)!.price;
  between(cost, 1.125, 1.135, 'care costs about $113 where Medicare pays $100');
  between(2 / cost - 1, 0.76, 0.78, '77% on top of the cost');
  // Leaving prices to today's market costs far more than any change here saves.
  const market = sim.policies.find((p) => p.id === 'no-official-prices')!;
  assert.ok(market.low > 300);
  assert.ok(sim.policies.every((p) => -p.change < market.change));
});
