// No insurance through a job: does everybody get a plan, does money stay money when employers step
// out, do premiums and help follow their rules, and is what the page says about it true? The page's
// claims are read from its own data file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../explorer/data.js';
import { keptOf } from '../src/exchange.ts';
import type { Pack } from '../src/explorer.ts';
import type { Flow } from '../src/flows.ts';
import { EXCHANGE, leversOf, runLever } from '../src/levers.ts';
import type { Policy } from '../src/policy.ts';
import { TODAY } from '../src/policy.ts';
import {
  buyOnExchange,
  helpMoney,
  premiumsIn,
  premiumsToday,
  pricesByAge,
  spareWithRaise,
} from '../src/premiums.ts';
import { newStudy } from '../src/study.ts';
import { COV, PAY, PAYERS } from '../src/types.ts';
import { YearSimulator } from '../src/year.ts';

const { SIM: sim } = globalThis as unknown as { SIM: Pack };
const study = newStudy({ agents: 20000 });
const { world, calibration } = study.base;
const { cov, params, pop } = world;
const lever = (id: string): Policy => leversOf(study).find((l) => l.policy.id === id)!.policy;
const run = (policy: Policy): ReturnType<typeof runLever> =>
  runLever(study, { policy, group: 'coverage', basis: 'model', plain: '' });
const exchange = lever(EXCHANGE);
const full = run(exchange);
const before = premiumsToday(world, premiumsIn(study.flows));
const buy = (rule: 'age' | 'same', help: 'need' | 'equal') =>
  buyOnExchange(world, exchange, before, premiumsIn(full.flows).own, { rule, help });

const between = (x: number, low: number, high: number, claim: string): void =>
  assert.ok(x >= low && x <= high, `"${claim}" does not hold: ${x}`);
const near = (x: number, wanted: number, part: number, what: string): void =>
  assert.ok(Math.abs(x / wanted - 1) < part, `${what}: ${x}, not ${wanted}`);
const total = (flows: Flow[], test: (f: Flow) => boolean): number =>
  flows.filter(test).reduce((s, f) => s + f.amount, 0);
const sum = (list: ArrayLike<number>): number => Array.from(list).reduce((s, x) => s + x, 0);

test('nobody is insured through a job any more, and nobody is without insurance', () => {
  // What is left of employers' premiums is for teeth, glasses and what supplements Medicare.
  const { employers, own } = premiumsIn(full.flows);
  assert.equal(employers, 0);
  assert.ok(own > premiumsIn(study.flows).employers);
  const theirs = (list: Flow[]): Flow[] =>
    list.filter((f) => f.from === 'employers' && f.to.startsWith('payer/private/'));
  assert.ok(theirs(full.flows).every((f) => f.to.endsWith('/supplement')));
  const year = new YearSimulator(world, exchange, calibration);
  for (let i = 0; i < pop.n; i++) assert.notEqual(year.coverageOf(i), COV.uninsured);
});

test('nothing changes for the members of public programs', () => {
  const [now, then] = [TODAY, exchange].map((p) => new YearSimulator(world, p, calibration)) as [
    YearSimulator,
    YearSimulator,
  ];
  const paid = (year: YearSimulator, payer: number): number =>
    year.touched.reduce((s, k) => s + year.pay[k * PAYERS.length + payer]!, 0);
  let members = 0;
  for (let i = 0; i < pop.n; i++) {
    if ([COV.employer, COV.nongroup, COV.uninsured].includes(cov.main[i]!)) continue;
    members++;
    now.run(i);
    then.run(i);
    for (const payer of [PAY.medicare, PAY.medicaid])
      assert.ok(Math.abs(paid(now, payer) - paid(then, payer)) < 0.01, `person ${i}`);
  }
  assert.ok(members > 1000);
});

test('the government spends what it does today: the tax on the raises pays for the help', () => {
  const from = (list: Flow[], what: string): number =>
    total(list, (f) => f.from === 'government/federal' && f.what === what);
  const help = from(full.flows, 'premium credits') - from(study.flows, 'premium credits');
  const taxes = (list: Flow[]): number =>
    total(list, (f) => f.from.startsWith('people/') && f.what === 'taxes');
  near(taxes(full.flows) - taxes(study.flows), help, 0.001, 'taxes');
  near(help, pop.weight * sum(before.taxBreak), 0.001, 'help');
  // The Treasury's total of 2022, carried to 2023.
  const { since, total: all } = params.finance.financing.taxBreak;
  near(help, all * 1e6 * since, 0.001, 'the tax break');
});

test('what people pay in all changes by what the country spends, and by nothing else', () => {
  const all = (list: Flow[]): number =>
    total(list, (f) => f.from.startsWith('people/') || f.from === 'elsewhere');
  const more = all(full.flows) - all(study.flows);
  assert.ok(Math.abs(more - full.result.change) < 2e9, `${more}, ${full.result.change}`);
});

test('premiums follow age as on today’s exchanges, or are the same for all adults', () => {
  const byAge = (...ages: number[]): number[] => pricesByAge(params.coverage, 'age', ages);
  assert.deepEqual([...byAge(21), ...byAge(64)], [1, 3]);
  // The oldest three children count, and a son or daughter of 22 counts as an adult.
  const [parent, adult, , second, third, fourth] = byAge(45, 22, 17, 15, 9, 3);
  assert.ok(parent! > adult! && adult === 1 && second! > 0 && third! > 0);
  assert.equal(fourth, 0);
  assert.deepEqual(pricesByAge(params.coverage, 'same', [64, 25, 17, 3]), [1, 1, 0, 0]);
});

test('help goes to whoever pays much for the income, and uses up the money there is', () => {
  const money = helpMoney(world, before);
  for (const rule of ['age', 'same'] as const) {
    const { helped, limit, price } = buy(rule, 'need');
    near(pop.weight * sum(helped), money, 0.001, `${rule}: help`);
    near(pop.weight * sum(price), premiumsIn(full.flows).own, 0.001, `${rule}: premiums`);
    let some = 0;
    helped.forEach((x, h) => {
      const most = limit * spareWithRaise(world, before, h);
      assert.ok(price[h]! - x <= most + 0.01, `family ${h} pays more than the limit`);
      if (x > 0) some++;
      else assert.ok(price[h]! <= most + 0.01);
    });
    assert.ok(some > 1000);
  }
  const { helped, limit, price } = buy('age', 'equal');
  near(pop.weight * sum(helped), money, 0.001, 'the same for all');
  helped.forEach((x, h) => {
    const each = Math.min(price[h]!, limit * before.buyers[h]!.length);
    assert.ok(Math.abs(x - each) < 0.01, `family ${h}`);
  });
});

test('its plans pay what plans pay that workers pick, and cost as much to run', () => {
  const choose = run(lever('workers-choose'));
  for (const side of ['hospital', 'physician'] as const) {
    // On an exchange all plans pay the same, so those that people buy today pay a little more.
    const [x, wanted] = [full, choose].map((r) => r.result.privatePrices[side]) as [number, number];
    between(x / wanted, 0.85, 1, side);
  }
  // Without the duty to buy, the two changes are the same thing for the country.
  const bought = run({ ...exchange, coverUninsured: undefined });
  between(bought.result.change / choose.result.change, 0.9, 1.1, 'the same saving');
});

test('if everybody joined, the price for a hospital without a contract would decide', () => {
  const joined = { ...exchange, exchange: { ...exchange.exchange!, programs: true } };
  const market = run(joined);
  const limited = run({ ...joined, outOfNetworkCap: 1, physicianCap: 1 });
  assert.ok(market.result.change > 5e11 && limited.result.change < 0);
  // Taxes pay for it, because the programs keep paying for their members.
  assert.ok(market.result.households.taxes! > 5e11);
});

test('the steps are the change on the list, and what could come on top', () => {
  const { more, programs, steps } = sim.exchange;
  const listed = sim.policies.find((p) => p.id === EXCHANGE)!;
  const [insured, everybody] = steps;
  assert.ok(Math.abs(everybody!.change / 1e9 - listed.change) < 0.01);
  assert.ok(Math.abs(everybody!.care - listed.care) < 0.0002);
  // The first step saves what letting workers pick their insurer does.
  const choose = sim.policies.find((p) => p.id === 'workers-choose')!;
  between(insured!.change / 1e9 / choose.change, 0.97, 1.03, 'the same as workers choosing');
  // Everything on top saves money, and all of it the most.
  const all = more.find((x) => x.id === 'all')!;
  for (const x of more) assert.ok(x.change < everybody!.change && x.change >= all.change, x.id);
  const { change } = sim.exchange.federal;
  assert.ok(change.least < more.find((x) => x.id === 'federal')!.change);
  assert.ok(change.most > more.find((x) => x.id === 'federal')!.change);
  // Running costs change nothing about care.
  const [federal, running] = ['federal', 'running'].map((id) => more.find((x) => x.id === id)!);
  assert.equal(running!.care, everybody!.care);
  assert.equal(federal!.care, everybody!.care);
  assert.ok(running!.change < federal!.change && federal!.change < everybody!.change);
  const [market, usual, medicare] = programs;
  assert.ok(market!.change > usual!.change && usual!.change > 0 && medicare!.change < 0);
});

test('what insurers keep on the exchange adds up, whatever it is for', () => {
  const { kept, more, premiums, steps } = sim.exchange;
  const { runningAbroad, workersChooseLoad } = params.levers;
  const all = (key: 'here' | 'abroad' | 'cost' | 'gap'): number =>
    kept.reduce((s, x) => s + x[key], 0);
  // The parts were counted in 2024, and the loads are rounded.
  near(all('here'), workersChooseLoad, 0.02, 'kept here');
  near(all('abroad'), runningAbroad, 0.1, 'kept in Switzerland');
  near(all('cost'), workersChooseLoad * premiums.exchange, 0.02, 'kept on the exchange');
  const change = (id: string): number => [...steps, ...more].find((x) => x.id === id)!.change;
  near(all('gap'), change('everybody') - change('running'), 1e-6, 'the gap with Switzerland');
  // It is the money that goes from plans on the exchange to insurers.
  const flows = total(
    full.flows,
    (f) => f.from.endsWith('/nongroup') && f.to.startsWith('end/insurers/'),
  );
  const parts = keptOf(params, full.flows, 0);
  near(sum(parts.map((x) => x.cost)), flows, 1e-9, 'in the flows');
  near(flows, workersChooseLoad * premiumsIn(full.flows).own, 0.02, 'as much as assumed');
  // Listed by size.
  kept.forEach((x, k) => assert.ok(k === 0 || x.here <= kept[k - 1]!.here, x.id));
});

test('premiums on the exchange are close to those that real ones charge', () => {
  const { facts, forty } = sim.exchange;
  between(forty.silver / facts.benchmark![0]!, 0.9, 1.1, 'a 40-year-old pays about the same');
  assert.ok(forty.likeEmployers > forty.silver, 'a plan that pays more of the bills costs more');
});

test('the examples add up', () => {
  for (const { byEmployer, change, help, price, tax } of sim.exchange.examples) {
    near(change, price - help + tax - byEmployer, 0.001, 'change');
    assert.ok(help >= 0 && tax < byEmployer / 2);
  }
});

test('what the page says about an exchange is true', () => {
  const { allWorkers, hospitalPrice, kinds, none, own, programs, raise, why, workers } =
    sim.exchange;
  // "Families with a plan from work would pay about as much as today on average."
  const today = allWorkers.byEmployer + allWorkers.own + allWorkers.counter[0];
  between(allWorkers.change.need / today, -0.03, 0.03, 'about as much as today');
  // "Most of those above four times the poverty line would pay more, because of the tax break."
  workers.forEach((g, b) => {
    assert.equal(g.more > 0.5, b >= 3, `group ${b}: ${g.more}`);
    assert.equal(g.change.need > 0, b >= 3, `group ${b}`);
    assert.ok(b === 0 || g.taxBreak > workers[b - 1]!.taxBreak);
  });
  // With one price for all adults both would pay more, and families with children less.
  const kind = (id: string) => kinds.find((k) => k.id === id)!.change;
  assert.ok(kind('older').age > 0 && kind('young').age < 0);
  assert.ok(kind('older').same > 0 && kind('young').same > 0 && kind('children').same < 0);
  // "Of the families without insurance most would pay more, even with help."
  for (const g of [...none, ...own]) assert.ok(g.more > 0.5 && g.change.need > 0);
  // "Insurers would pay hospitals less. But such plans cost more to run."
  assert.ok(hospitalPrice[1] < 0.9 * hospitalPrice[0]);
  assert.ok(sim.insurers.choice.running > 0);
  // "A plan needs more for an adult with a lasting illness."
  assert.ok(why.ill.cost > 2 * why.others.cost);
  between(why.healthiest.rise, 0.08, 0.15, 'the healthiest tenth matters');
  // "More hospitals would lose over 5% a year."
  assert.ok(programs.at(-1)!.atRisk > 100);
  // "Only a little of that gap is for running the plans."
  const { facts, federal, fees, kept, steps } = sim.exchange;
  const run = kept.find((x) => x.id === 'run')!;
  const gap = kept.reduce((s, x) => s + x.here - x.abroad, 0);
  between((run.here - run.abroad) / gap, 0, 0.2, 'most of the gap is not paperwork');
  // Taxes and fees are about half of what the exchange adds to the country’s bill.
  between((fees[1] - fees[0]) / steps.at(-1)!.change, 0.4, 0.6, 'taxes and fees are half of it');
  // "Fewer people there are without insurance." And insurers keep half as much for federal workers.
  const [, lowest, highest, country] = facts.noCommissions!;
  assert.ok(lowest! < highest! && highest! < country!);
  near(federal.kept.usual, facts.federalKept![2]!, 0.001, 'kept for federal workers');
  assert.ok(federal.kept.usual < 0.55 * params.levers.workersChooseLoad);
  // The raise is what employers pay themselves, which is most of the premium.
  between(raise / allWorkers.byEmployer, 0.7, 0.8, 'most of the premium');
});
