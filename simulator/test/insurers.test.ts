// Who insurers work for: does what they keep add up, is each kind of plan charged with its own
// costs, and is what the page says about them true? The page's claims are read from its own data.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../explorer/data.js';
import { accountsUnder } from '../src/accounts.ts';
import type { Pack } from '../src/explorer.ts';
import type { Flow } from '../src/flows.ts';
import { planLedgers, PLANS, whoInsurersWorkFor } from '../src/insurers.ts';
import { leversOf, runLever } from '../src/levers.ts';
import { nhe } from '../src/load.ts';
import { chosenPrice } from '../src/prices.ts';
import { FUNDING, simulate } from '../src/simulate.ts';
import { newStudy } from '../src/study.ts';
import { COV } from '../src/types.ts';

const { SIM: sim } = globalThis as unknown as { SIM: Pack };
const study = newStudy({ agents: 20000 });
const { base } = study;
const { accounts, world } = base;
const found = whoInsurersWorkFor(base);
const lever = (id: string): ReturnType<typeof leversOf>[number] =>
  leversOf(study).find((l) => l.policy.id === id)!;
const close = (x: number, y: number, what: string, part = 1e-6): void =>
  assert.ok(Math.abs(x - y) <= part * Math.abs(y), `${what}: ${x}, not ${y}`);

/** Money that reaches one kind of private plan, and money that leaves it. */
function through(flows: Flow[], kind: string): { premiums: number; care: number; kept: number } {
  const is = (path: string): boolean =>
    path.startsWith('payer/private/') && path.endsWith(`/${kind}`);
  const add = (test: (f: Flow) => boolean): number =>
    flows.filter(test).reduce((s, f) => s + f.amount, 0);
  return {
    premiums: add((f) => is(f.to)),
    care: add((f) => is(f.from) && f.to.startsWith('provider/')),
    kept: add((f) => is(f.from) && !f.to.startsWith('provider/')),
  };
}

test('what insurers keep of each kind of plan adds up to the national accounts', () => {
  const { plans } = found;
  const own = FUNDING.reduce((s, kind) => s + plans[kind].kept, 0);
  close(own, accounts.overhead.private, 'private plans');
  close(accounts.overhead.private, nhe.matrix['2023'].netCost.phi * 1e6, 'national accounts', 1e-3);
  // Medicare's drug plans are the only thing left.
  const rest = found.kept - own - plans.advantage.kept - plans.medicaid.kept;
  assert.ok(rest > 0 && rest < 0.03 * found.kept, `${rest}`);
  let members = 0;
  for (let i = 0; i < world.pop.n; i++)
    if (world.cov.main[i] === COV.employer || world.cov.main[i] === COV.nongroup)
      members += world.pop.weight;
  close(
    plans.selfInsured.members! + plans.insured.members! + plans.nongroup.members!,
    members,
    'members',
  );
  assert.deepEqual(Object.keys(plans).sort(), Object.keys(PLANS).sort());
});

test('each kind of plan carries its own running costs', () => {
  for (const kind of FUNDING) {
    const { care, kept, premiums } = through(study.flows, kind);
    close(kept, found.plans[kind].kept, `${kind} keeps`, 1e-3);
    close(premiums, care + kept, `${kind} takes in what it pays out`, 1e-3);
  }
});

test('whoever has a plan of their own does not pay for the plans that workers pick', () => {
  const { flows, result } = runLever(study, lever('workers-choose'));
  const [now, then] = [study.flows, flows].map((f) => through(f, 'nongroup'));
  close(then!.kept, now!.kept, 'what insurers keep of plans of their own', 0.01);
  assert.ok(through(flows, 'selfInsured').premiums < 1, 'no employer pays the bills itself');
  // Employers' plans pay less for care and cost more to run.
  const work = (f: Flow[], what: 'care' | 'kept'): number =>
    through(f, 'selfInsured')[what] + through(f, 'insured')[what];
  assert.ok(work(flows, 'care') < 0.9 * work(study.flows, 'care'));
  assert.ok(work(flows, 'kept') > 1.1 * work(study.flows, 'kept'));
  assert.ok(result.change < 0 && Math.abs(result.care) < 0.005);
});

test('plans that workers pick only save money because they pay less', () => {
  const same = newStudy({
    agents: 20000,
    edit: (P) => {
      P.markets.ownPlanPrices = { doctors: 1, stays: 1, withoutNight: 1 };
      P.markets.bargaining.selfInsuredPenalty = 0;
    },
  });
  const again = runLever(same, leversOf(same).find((l) => l.policy.id === 'workers-choose')!);
  assert.ok(again.result.change > 10e9, `${again.result.change}`);
});

test('what workers save on care and pay to run their plans adds up to the change', () => {
  const { care, running, worst } = found.choice;
  const { change } = runLever(study, lever('workers-choose')).result;
  close(care + running, change, 'both together');
  assert.ok(care < 0 && running > 0 && worst > care + running);
  // "If prices fell as little and the plans cost as much as studies allow, nothing would be saved."
  const { choice, history } = sim.insurers;
  assert.ok(choice.care + choice.running < -40e9 && choice.worst > 0, `${choice.worst}`);
  // "On average they kept as much of each $100 before the law of 2010 as since."
  const kept = (when: (year: number) => boolean): number => {
    const shares = history.filter((h) => when(h.year)).map((h) => h.share);
    return shares.reduce((s, x) => s + x, 0) / shares.length;
  };
  close(
    kept((y) => y > 2010),
    kept((y) => y <= 2010),
    'before and since',
    0.03,
  );
});

test('prices in plans that people pick are lower for doctors, stays and care without a night', () => {
  const { ownPlanPrices } = world.params.markets;
  const price = (id: string, part?: number): number =>
    chosenPrice(world.params.markets, world.items.find((x) => x.id === id)!, part);
  assert.equal(price('inpatient'), ownPlanPrices.stays);
  assert.equal(price('birth'), ownPlanPrices.stays);
  assert.equal(price('emergency'), ownPlanPrices.withoutNight);
  assert.equal(price('primaryVisit'), ownPlanPrices.doctors);
  close(price('inpatient', 0.5), (1 + ownPlanPrices.stays) / 2, 'half way');
  assert.equal(price('inpatient', 0), 1);
});

test('what insurers keep follows the bills of all of them, and one alone has to win members', () => {
  const [more, less] = found.moves;
  assert.ok(more!.kept > 0 && less!.kept < 0 && more!.spending > more!.kept);
  close(-less!.spending, more!.spending, 'the way down is as long as the way up', 0.03);
  const outcome = simulate(
    world,
    { id: 'more', label: 'More', openContracts: { hospital: 1.1, physician: 1.1 } },
    base.calibration,
  );
  const then = accountsUnder(base, outcome, outcome.policy);
  close(then.overhead.private - accounts.overhead.private, more!.kept, 'the same as in accounts');
  for (const kind of ['insured', 'nongroup'] as const) {
    const { premium, members } = found.alone[kind];
    assert.ok(premium < 0 && premium > found.alone.prices, 'not all bills are for hospitals');
    close((1 + members) * (1 + premium), 1, 'keeps as much as before');
  }
});

test('the ledger does not change the study it reads', () => {
  const before = JSON.stringify(planLedgers(base));
  whoInsurersWorkFor(base);
  assert.equal(JSON.stringify(planLedgers(base)), before);
  assert.ok(sim.insurers.history.length === 65);
});
