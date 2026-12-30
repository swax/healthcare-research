// Insurance for big bills only: does the plan do what it says, does money stay money when bills move
// from insurers to patients, and is what the page says about it true? The page's claims are read
// from its own data file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../explorer/data.js';
import { breakEven, LAST_OF_PLAN } from '../src/bigbills.ts';
import { inHealthPlans } from '../src/care.ts';
import type { Pack } from '../src/explorer.ts';
import type { Flow } from '../src/flows.ts';
import { BIG_BILLS, BIG_MARKET, leversOf, runLever, type Study } from '../src/levers.ts';
import { spareIncome } from '../src/plans.ts';
import { type Policy, TODAY } from '../src/policy.ts';
import { INCOME_BANDS } from '../src/simulate.ts';
import { newStudy } from '../src/study.ts';
import { bandOf, COV, PAY, PAYERS } from '../src/types.ts';
import { randExperiment } from '../src/validate.ts';
import { expectedShares, inBigBills } from '../src/world.ts';
import { YearSimulator } from '../src/year.ts';

const { SIM: sim } = globalThis as unknown as { SIM: Pack };
const study = newStudy({ agents: 20000 });
const { world, calibration } = study.base;
const { cov, items, needs, params, plans, pop } = world;
const lever = (id: string, from: Study = study): Policy =>
  leversOf(from).find((l) => l.policy.id === id)!.policy;
const run = (policy: Policy, from: Study = study): ReturnType<typeof runLever> =>
  runLever(from, { policy, group: 'coverage', basis: 'model', plain: '' });
const plan = lever(BIG_BILLS);
/** Doctors and hospitals that spend less on billing charge everybody a little less. Not here. */
const samePrices: Policy = { ...plan, billingCost: undefined };
const between = (x: number, low: number, high: number, claim: string): void =>
  assert.ok(x >= low && x <= high, `"${claim}" does not hold: ${x}`);
const total = (flows: Flow[], test: (f: Flow) => boolean): number =>
  flows.filter(test).reduce((s, f) => s + f.amount, 0);
const isPrivate = (i: number): boolean =>
  cov.main[i] === COV.employer || cov.main[i] === COV.nongroup;

test('a family pays its own bills up to a line that follows its income, then a small part', () => {
  const { deductible, most, part } = plan.bigBills!;
  const year = new YearSimulator(world, samePrices, calibration);
  const { fpl, income, n } = pop.households;
  const [bills, paid] = [new Float64Array(n), new Float64Array(n)];
  for (let i = 0; i < pop.n; i++) {
    if (!inBigBills(cov, plan, i)) continue;
    year.run(i);
    const h = pop.household[i]!;
    bills[h]! += year.bill.pool;
    for (const k of year.touched) {
      if (inHealthPlans(items[k]!)) paid[h]! += year.pay[k * PAYERS.length + PAY.oop]!;
    }
  }
  const seen = { poor: 0, below: 0, past: 0, limit: 0 };
  for (let h = 0; h < n; h++) {
    if (bills[h] === 0) continue;
    const spare = spareIncome({ income: income[h]!, fpl: fpl[h]! });
    const line = deductible * spare;
    const owed = Math.min(
      most * spare,
      Math.min(bills[h]!, line) + part * Math.max(0, bills[h]! - line),
    );
    assert.ok(Math.abs(paid[h]! - owed) < 0.001 * owed + 1, `family ${h}: ${paid[h]} for ${owed}`);
    if (spare === 0) {
      assert.ok(fpl[h]! <= 1 && paid[h]! < 0.01);
      seen.poor++;
    } else if (bills[h]! < line) seen.below++;
    else if (owed < most * spare) seen.past++;
    else seen.limit++;
  }
  assert.ok(Math.min(...Object.values(seen)) > 100, JSON.stringify(seen));
});

test('it covers everybody with private insurance or none, and changes nothing for others', () => {
  const [now, then] = [TODAY, samePrices].map((p) => new YearSimulator(world, p, calibration)) as [
    YearSimulator,
    YearSimulator,
  ];
  const paid = (year: YearSimulator, payer: number): number =>
    year.touched.reduce((s, k) => s + year.pay[k * PAYERS.length + payer]!, 0);
  for (let i = 0; i < pop.n; i++) {
    const inPlan = isPrivate(i) || cov.main[i] === COV.uninsured;
    assert.equal(inBigBills(cov, plan, i), inPlan);
    assert.notEqual(then.coverageOf(i), COV.uninsured);
    if (inPlan) continue;
    now.run(i);
    then.run(i);
    for (const payer of [PAY.oop, PAY.medicare, PAY.medicaid])
      assert.ok(Math.abs(paid(now, payer) - paid(then, payer)) < 0.01, `person ${i}`);
  }
});

test('taxes take the place of premiums, except for teeth and glasses', () => {
  const { flows, result } = run(plan);
  const members = /^people\/(employer|nongroup|uninsured)\//;
  const premiums = (list: Flow[]): number =>
    total(list, (f) => members.test(f.from) && f.what.includes('premium'));
  const taxes = (list: Flow[]): number =>
    total(list, (f) => f.from.startsWith('people/') && f.what === 'taxes');
  const [before, after] = [premiums(study.flows), premiums(flows)];
  assert.ok(after > 0.02 * before && after < 0.12 * before, `${after} of ${before}`);
  assert.ok(taxes(flows) > taxes(study.flows) + 0.4 * before);
  // What people pay in all falls by what the country saves, and by nothing else.
  const all = (list: Flow[]): number => total(list, (f) => f.from.startsWith('people/'));
  const rest = (list: Flow[]): number => total(list, (f) => f.from === 'elsewhere');
  const less = all(flows) + rest(flows) - all(study.flows) - rest(study.flows);
  assert.ok(Math.abs(less - result.change) < 2e9, `${less}, ${result.change}`);
});

test('when patients pay a bill in place of their insurer, the money does not vanish', () => {
  // Nobody uses less and no price moves, so doctors and hospitals must get what they get today.
  const still = newStudy({
    agents: 20000,
    edit: (P) => {
      P.care.priceSensitivity = 0;
      P.levers.priceResponse.perPoint = 0;
    },
  });
  const care = (list: Flow[]): number =>
    total(list, (f) => f.to.startsWith('provider/') && !f.from.startsWith('provider/'));
  for (const id of ['half-until-limit', 'deductibles']) {
    const { flows, result } = run(lever(id, still), still);
    assert.ok(Math.abs(care(flows) / care(still.flows) - 1) < 0.002, `${id}: ${care(flows)}`);
    // Insurers handle fewer claims, so only their overhead falls.
    assert.ok(result.change < 0 && result.change > -40e9, `${id}: ${result.change}`);
  }
});

test('the usual year that families expect is the one that simulated people have', () => {
  const { byAge, mean } = params.coverage.typicalYear;
  const { bands } = params.care;
  const K = items.length;
  const medical = items.filter((x) => x.kind === 'service' || x.drug);
  const [people, need] = [bands.map(() => 0), bands.map(() => 0)];
  let [members, theirs, bills] = [0, 0, 0];
  const year = new YearSimulator(world, TODAY, calibration);
  for (let i = 0; i < pop.n; i++) {
    const own = medical.reduce((s, x) => s + needs.rate[i * K + x.index]! * x.medicareRate, 0);
    const band = bandOf(bands, pop.age[i]!);
    people[band]!++;
    need[band]! += own;
    if (!isPrivate(i)) continue;
    members++;
    theirs += own;
    year.run(i);
    for (const k of year.touched) {
      if (!inHealthPlans(items[k]!)) continue;
      for (let q = 0; q < PAYERS.length; q++) bills += year.pay[k * PAYERS.length + q]!;
    }
  }
  assert.ok(Math.abs(bills / members / mean - 1) < 0.08, `$${bills / members}`);
  byAge.forEach((x, b) => {
    const found = need[b]! / people[b]! / (theirs / members);
    // There are few infants and few people over 85 in a small run.
    assert.ok(Math.abs(found / x - 1) < (people[b]! < 500 ? 0.3 : 0.12), `band ${b}: ${found}`);
  });
});

test('families expect to pay more under a plan for big bills, the poor nothing', () => {
  const shares = expectedShares(params, pop, cov, plans, plan);
  const cheap = expectedShares(params, pop, cov, plans, plan, 0.5);
  const rows = INCOME_BANDS.map(() => ({ n: 0, now: 0, then: 0 }));
  for (let i = 0; i < pop.n; i++) {
    if (!isPrivate(i)) continue;
    const fpl = pop.households.fpl[pop.household[i]!]!;
    const row = rows[bandOf(INCOME_BANDS, fpl)]!;
    row.n++;
    row.now += world.patientShare[i]!;
    row.then += shares[i]!;
    if (fpl <= 1) assert.equal(shares[i], 0);
    // At half the price more of the bills stay below the line.
    assert.ok(cheap[i]! >= shares[i]! - 1e-6);
  }
  const then = rows.map((r) => r.then / r.n);
  then.forEach((x, b) => assert.ok(b === 0 || x > then[b - 1]!, then.join()));
  assert.ok(then[4]! > 2.5 * (rows[4]!.now / rows[4]!.n));
});

test('the RAND experiment comes out right when it is run on the simulated families', () => {
  const [free, quarter, most] = randExperiment(study.base) as [
    { paid: number; use: number },
    { paid: number; use: number },
    { paid: number; use: number },
  ];
  assert.deepEqual(free, { paid: 0, use: 1 });
  between(most.paid, 0.29, 0.33, 'patients who pay 95% up to a limit pay 31% in all');
  between(quarter.paid, 0.135, 0.17, 'patients who pay 25% up to a limit pay 16% in all');
  between(quarter.use, 0.79, 0.83, '81 of 100');
  between(most.use, 0.67, 0.72, '69 of 100');
});

test('the last steps are the two changes on the list', () => {
  const { steps } = sim.bigBills;
  const policy = (id: string): number => sim.policies.find((p) => p.id === id)!.change;
  const at = (id: string): number => steps.find((s) => s.id === id)!.change / 1e9;
  assert.ok(Math.abs(at(LAST_OF_PLAN) - policy(BIG_BILLS)) < 0.01);
  assert.ok(Math.abs(steps.at(-1)!.change / 1e9 - policy(BIG_MARKET)) < 0.01);
  // Every step helps.
  steps.forEach((s, k) => assert.ok(s.change < (steps[k - 1]?.change ?? 0), s.id));
});

test('the price at which nothing changes is found, also outside the prices that were tried', () => {
  const at = (...changes: number[]): number[] => {
    const prices = changes.map((change, k) => ({ hospital: 1 + k, physician: 1, change }));
    const { hospital, physician } = breakEven(prices);
    return [hospital, physician];
  };
  assert.deepEqual(at(-10, 10, 30), [1.5, 1]);
  assert.deepEqual(at(-30, -20, -10), [4, 1], 'all of them save money');
  assert.deepEqual(at(10, 20, 30), [0, 1], 'none of them does');
});

test('the settings of the plan rest on what the simulation shows', () => {
  const { outside } = sim.bigBills;
  const { bigBillsBilling } = params.levers;
  // "In the simulation the bills below the line cause 15% of all billing work."
  between(outside.plan.ofAllBilling, 0.145, 0.155, '15% of all billing work');
  between((1 - bigBillsBilling) / outside.plan.ofAllBilling, 0.42, 0.58, 'half of that');
});

test('the saving has the size that RAND found for the same plan, or less', () => {
  const [published] = sim.bigBills.facts.rand!;
  const counted = 0.7 * sim.total * 1e6; // RAND's total was 70% of national spending
  between(sim.bigBills.asRandCounts / counted / published!, 0.3, 1.1, 'a third of it or more');
});

test('the example family pays its line, a small part beyond, and never more than the most', () => {
  const { example, rule } = sim.bigBills;
  const { bills, line, most } = example;
  assert.ok(line < rule.deductible * example.income, 'only income above the poverty line counts');
  between(
    most / line,
    0.99 * (rule.most / rule.deductible),
    1.01 * (rule.most / rule.deductible),
    'the most',
  );
  const [visit, stay, year] = bills;
  assert.equal(visit!.pays, visit!.bill, 'small bills are paid in full');
  between(stay!.pays, line, line + rule.part * stay!.bill, 'the line and 5% of the rest');
  assert.equal(year!.pays, most);
  // The same average prices as in the comparison with 1999.
  const now = (id: string): number => sim.then!.shifts.find((s) => s.id === id)!.now;
  between(visit!.bill / now('visitJob'), 0.999, 1.001, 'a visit');
  between(stay!.bill / now('stayJob'), 0.999, 1.001, 'a stay');
});

test('what the page says about insurance for big bills only is true', () => {
  const { care, even, families, illness, keeps, outside, prices, steps } = sim.bigBills;
  const { everybody, plan: members } = outside;
  // "Most visits could leave insurance, but most of the money could not."
  between(members.visits, 0.5, 0.65, 'most visits are paid directly');
  between(members.money, 0.3, 0.4, 'about a third of the money');
  between(everybody.money, 0.15, 0.2, 'and less than a fifth if everybody is in the plan');
  // "The plan alone saves mostly paperwork and care that people go without."
  const added = steps.map((s, k) => (steps[k - 1]?.change ?? 0) - s.change);
  const of = (id: string): number => added[steps.findIndex((s) => s.id === id)]!;
  const own = -steps.find((s) => s.id === LAST_OF_PLAN)!.change;
  between(of('use') / own, 0.4, 0.55, 'about half is care that people go without');
  between((of('overhead') + of('claims')) / own, 0.3, 0.5, 'most of the rest is paperwork');
  assert.ok(care.insured < -0.1 && care.uninsured > 0.2, 'less care for some, more for others');
  // "Families with low and middle incomes would pay less in all, those with high ones a little more."
  const all = ({ counter, premiums, taxes }: (typeof families)[number]['now']): number =>
    counter + premiums + taxes;
  const change = families.map(({ now, then }) => all(then) / all(now) - 1);
  assert.ok(
    change.slice(0, 4).every((x) => x < -0.1),
    change.join(),
  );
  between(change[4]!, 0, 0.12, 'a little more');
  // "A lasting illness costs more, year after year."
  assert.ok(illness.ill.then > 1.5 * illness.ill.now && illness.ill.past > 0.5);
  // "Beyond the line a cheaper place saves the family next to nothing, as today."
  assert.ok(keeps.then.stays < 0.03 && keeps.then.planned < 0.25);
  // "Every repair to the market together would bring prices a little below that."
  const market = prices.find((p) => p.id === 'market')!;
  between(market.hospital / even.hospital, 0.85, 0.99, 'a little below');
  assert.ok(prices.every((p, k) => k === 0 || p.change > prices[k - 1]!.change));
  // What everybody in one plan would cost depends on the price of the big bills.
  assert.ok(prices[0]!.change < 0 && prices.at(-1)!.change > 0);
});
