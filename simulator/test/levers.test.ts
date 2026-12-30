// Policies: money is conserved under every one, and the answers move in sensible directions.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { balances, type Flow } from '../src/flows.ts';
import { type LeverResult, leversOf, REPAIRED, runLever } from '../src/levers.ts';
import { rangesFrom, type Variant } from '../src/sensitivity.ts';
import { QUICK_VISIT } from '../src/care.ts';
import { INCOME_BANDS, type Outcome, simulate, spendAt } from '../src/simulate.ts';
import { newStudy } from '../src/study.ts';
import { COV, PAYERS } from '../src/types.ts';

const study = newStudy({ agents: 20000 });
const { base } = study;
const levers = leversOf(study);
const ran = new Map(levers.map((l) => [l.policy.id, runLever(study, l)]));
const result = (id: string): LeverResult => ran.get(id)!.result;
const sum = (r: Record<string, number>): number => Object.values(r).reduce((s, x) => s + x, 0);
/**
 * The same country, if patients paid no attention to prices. Patients who do use a little more or
 * less care when a price moves, which would blur what the rules on prices do by themselves.
 */
const numb = newStudy({ agents: 20000, edit: (P) => void (P.care.priceSensitivity = 0) });
const under = (id: string, { base: b } = study): Outcome =>
  simulate(b.world, levers.find((l) => l.policy.id === id)!.policy, b.calibration);

test('a policy that changes nothing changes nothing', () => {
  const idle = { ...levers[0]!, policy: { id: 'idle', label: 'Idle' } };
  const { result: r, flows } = runLever(study, idle);
  // The published table is rounded to $1 million per line, so its parts miss its total by a hair.
  assert.ok(Math.abs(r.change) < 10e6, `${r.change}`);
  assert.equal(r.care, 0);
  assert.equal(r.hospitals.atRisk, 0);
  assert.equal(flows.length, study.flows.length);
});

test('under every policy, what households save is what somebody else loses', () => {
  for (const [id, { result: r, flows }] of ran) {
    const slack = 0.5e9 + 0.002 * Math.abs(r.change);
    assert.ok(
      Math.abs(sum(r.incomes) - r.change) < slack,
      `${id}: incomes ${sum(r.incomes)}, change ${r.change}`,
    );
    // Gifts and investment income also pay for care, so households may cover slightly less.
    assert.ok(
      Math.abs(sum(r.households) - r.change) < 0.02 * Math.abs(r.change) + 1e9,
      `${id}: households ${sum(r.households)}, change ${r.change}`,
    );
    for (const b of balances(flows))
      if (b.in > 0 && b.out > 0)
        assert.ok(Math.abs(b.in - b.out) < 1 + 1e-6 * b.in, `${id}: ${b.node} does not balance`);
  }
});

test('price caps save money, a tighter cap saves more, and no price ends up above the cap', () => {
  assert.ok(result('cap200').change < 0);
  assert.ok(result('cap150').change < 1.3 * result('cap200').change);
  assert.ok(result('cap150').hospitals.margin < result('cap200').hospitals.margin);
  const { items, params } = base.world;
  const K = items.length;
  const capped = simulate(base.world, { id: 'x', label: 'x', hospitalCap: 1.5 }, base.calibration);
  const Q = capped.spend.length / capped.events.length / 5;
  for (const item of items.filter((x) => x.side === 'hospital')) {
    // Employer plans are coverage 1.
    let paid = 0;
    for (let b = 0; b < 5; b++)
      for (let q = 0; q < Q; q++) paid += capped.spend[((5 + b) * K + item.index) * Q + q]!;
    const multiple = paid / capped.value[K + item.index]!;
    assert.ok(multiple <= 1.5 + 1e-9, `${item.id} costs ${multiple} x Medicare`);
  }
  assert.ok(params.markets.bargaining.hospitalMultiple > 2);
});

test('one hospital price for every payer moves money without changing the total much', () => {
  const r = result('all-payer');
  assert.ok(Math.abs(r.percent) < 0.006, `${r.percent}`);
  assert.ok(r.households.taxes! > 100e9, 'public programs pay more');
  assert.ok(r.privatePrices.hospital < -0.2, 'private plans pay less');
});

test('people keep their luck: a drug price does not change who goes to hospital', () => {
  assert.deepEqual(under('brand-peers', numb).events, numb.base.outcome.events);
  assert.ok(result('brand-peers').change < result('brand-halfway').change);
});

test('people who pay less for a brand take it more often, and reach their deductible later', () => {
  const after = under('brand-peers');
  for (const { id, kind } of base.world.items) {
    const [then, now] = [countOf(after, id), countOf(base.outcome, id)];
    if (kind === 'brand') assert.ok(then > now && then < 1.2 * now, `${id}: ${then / now}`);
    // Everything else costs them a little more of their own money, so they use a little less.
    else assert.ok(then <= now && then >= 0.98 * now, `${id}: ${then / now}`);
  }
  // Members of Medicare have fixed charges for the rest, so nothing changes there.
  for (const id of ['inpatient', 'primaryVisit', 'procedures'])
    assert.equal(countOf(after, id, MEDICARE), countOf(base.outcome, id, MEDICARE), id);
});

/** Everything paid for some services, whoever pays, for people with certain coverage. */
function paidFor(o: Outcome, coverages: number[], services?: readonly string[]): number {
  let sum = 0;
  for (const item of base.world.items)
    if (!services || services.includes(item.id))
      for (const c of coverages)
        for (let b = 0; b < INCOME_BANDS.length; b++)
          for (let q = 0; q < PAYERS.length; q++)
            sum += o.spend[spendAt(base.world, c, b, item.index, q)]!;
  return sum;
}
const MEDICARE = [COV.medicare, COV.medicareAdvantage];
const PRIVATE = [COV.employer, COV.nongroup];
const VISITS = ['primaryVisit', 'specialistVisit', 'mentalVisit'];
const OTHERS = ['procedures', 'tests', 'therapy'];

test('measuring the work moves money between services and leaves the total alone', () => {
  const after = under('fees-measured', numb);
  const today = numb.base.outcome;
  const move = (coverages: number[], services: string[]): number =>
    paidFor(after, coverages, services) / paidFor(today, coverages, services) - 1;
  // Hospitals and doctors write off some copays of people who also have Medicaid, so the
  // money paid moves by a hair more or less than the fee.
  assert.ok(Math.abs(move([COV.medicareAdvantage], VISITS) - 0.1) < 1e-6);
  assert.ok(Math.abs(move([COV.medicare], VISITS) - 0.1) < 1e-3);
  assert.ok(move(MEDICARE, OTHERS) < -0.05);
  assert.ok(Math.abs(move(MEDICARE, [...VISITS, ...OTHERS])) < 0.02, 'the law keeps the total');
  // Private plans follow in part.
  const { feeFollow } = base.world.params.levers;
  assert.ok(Math.abs(move(PRIVATE, VISITS) - 0.1 * feeFollow) < 1e-6);
  assert.ok(Math.abs(result('fees-measured').percent) < 0.003);
  assert.deepEqual(after.events, today.events);
});

test('overpaid services cost less after a cut, and more at market prices', () => {
  assert.ok(result('fees-trim').change < -15e9);
  assert.ok(result('fees-bargain').change > 40e9);
  const free = under('fees-bargain', numb);
  const today = numb.base.outcome;
  const plans = [COV.medicareAdvantage];
  for (const { id, ratio } of base.world.items.filter((x) =>
    /^(procedures|primaryVisit)$/.test(x.id),
  )) {
    const times = paidFor(free, plans, [id]) / paidFor(today, plans, [id]);
    assert.ok(Math.abs(times - ratio) < 1e-6, `${id}: ${times} instead of ${ratio}`);
  }
  assert.equal(paidFor(free, PRIVATE), paidFor(today, PRIVATE));
});

test('care follows fees only when the model is told that doctors respond', () => {
  const { levers: L } = numb.base.world.params;
  const procedures = base.world.items.find((x) => x.id === 'procedures')!.index;
  const worth = (o: Outcome): number => {
    let sum = 0;
    for (let at = procedures; at < o.value.length; at += base.world.items.length)
      sum += o.value[at]!;
    return sum;
  };
  const today = worth(numb.base.outcome);
  assert.equal(worth(under('fees-trim', numb)), today);
  const keep = L.feeResponse;
  L.feeResponse = 1;
  try {
    const less = 1 - worth(under('fees-trim', numb)) / today;
    assert.ok(less > 0.05 && less < 0.15, `${less}`);
  } finally {
    L.feeResponse = keep;
  }
});

test('providers keep what simpler billing saves them, except for the part they pass on', () => {
  const { levers: L } = base.world.params;
  const lever = levers.find((l) => l.policy.id === 'simpler-billing')!;
  const keep = L.adminPassThrough;
  const passing = (part: number): LeverResult => {
    L.adminPassThrough = part;
    try {
      return runLever(study, lever).result;
    } finally {
      L.adminPassThrough = keep;
    }
  };
  const [none, some, all] = [0, keep, 1].map(passing) as [LeverResult, LeverResult, LeverResult];
  assert.ok(Math.abs(none.change) < 0.1e9 && all.change < -50e9, `${none.change} ${all.change}`);
  assert.ok(Math.abs(some.change / all.change - keep) < 0.01, `${some.change / all.change}`);
  // The same office work goes in every case. What payers do not get stays with doctors and owners.
  const gained = ({ incomes }: LeverResult): number => incomes.doctors! + incomes.owners!;
  assert.ok(Math.abs(none.incomes.office! / all.incomes.office! - 1) < 0.05);
  assert.ok(gained(none) > gained(some) && gained(some) > gained(all));
  assert.ok(some.hospitals.margin > study.hospitals.margin && some.hospitals.atRisk < 0);
});

test('patients who shop save private plans about 5%, as published, and hospitals feel it', () => {
  const after = under('shop-around');
  const saved = 1 - paidFor(after, PRIVATE) / paidFor(base.outcome, PRIVATE);
  assert.ok(saved > 0.04 && saved < 0.06, `${saved}`);
  assert.equal(paidFor(after, MEDICARE), paidFor(base.outcome, MEDICARE));
  assert.ok(result('shop-around').hospitals.margin < study.hospitals.margin);
});

/** Visits or services of one kind, for people with certain coverage. */
function countOf(o: Outcome, id: string, coverages?: number[]): number {
  const { items } = base.world;
  const { index } = items.find((x) => x.id === id)!;
  let sum = 0;
  for (let at = index; at < o.events.length; at += items.length)
    if (!coverages || coverages.includes(Math.floor(at / items.length))) sum += o.events[at]!;
  return sum;
}

test('quick clinics take simple visits from doctors and emergency rooms, and bring new ones', () => {
  const { quickVisits, quickPrice, quickExtra } = base.world.params.levers;
  const after = under('quick-clinics');
  const [doctors, emergency] = ['primaryVisit', 'emergency'].map(
    (id) => 1 - countOf(after, id) / countOf(base.outcome, id),
  );
  assert.ok(doctors! > quickVisits.adult && doctors! < quickVisits.child, `${doctors}`);
  // Visits are whole numbers drawn for each person, so shares are close but not exact.
  assert.ok(Math.abs(emergency! - quickVisits.emergency) < 0.01, `${emergency}`);
  assert.equal(countOf(base.outcome, QUICK_VISIT), 0, 'there are none today');
  const moved = ['primaryVisit', 'emergency'].reduce(
    (s, id) => s + countOf(base.outcome, id) - countOf(after, id),
    0,
  );
  const quick = countOf(after, QUICK_VISIT);
  assert.ok(Math.abs(moved / quick - (1 - quickExtra)) < 0.01, 'the others are extra');

  // A visit costs a third less, for everyone who has the same insurance.
  const each = (o: Outcome, id: string): number =>
    paidFor(o, [COV.employer], [id]) / countOf(o, id, [COV.employer]);
  const price = each(after, QUICK_VISIT) / each(base.outcome, 'primaryVisit');
  assert.ok(Math.abs(price - quickPrice) < 0.02, `${price}`);
  // Without the extra visits the clinics would save money.
  const { policy } = levers.find((l) => l.policy.id === 'quick-clinics')!;
  const strict = { ...policy, quickClinics: { price: quickPrice, extra: 0 } };
  const total = (o: Outcome): number => o.spend.reduce((s, x) => s + x, 0);
  assert.ok(total(simulate(base.world, strict, base.calibration)) < total(base.outcome));
  assert.ok(total(after) > total(base.outcome));
});

test('wider roles make visits cheaper and change nothing else', () => {
  const { widerRoles, widerRolesFee } = base.world.params.levers;
  const after = under('wider-roles', numb);
  const today = numb.base.outcome;
  assert.deepEqual(after.events, today.events);
  const ratio = (services: string[]): number =>
    paidFor(after, PRIVATE, services) / paidFor(today, PRIVATE, services);
  const shared = ['primaryVisit', 'specialistVisit'];
  assert.ok(Math.abs(ratio(shared) - (1 - widerRoles * (1 - widerRolesFee))) < 1e-6);
  assert.ok(Math.abs(ratio(['procedures', 'tests', 'inpatient', 'mentalVisit']) - 1) < 1e-9);
});

test('simple care at cost is a ceiling: nothing gets dearer and nobody gets less', () => {
  const after = under('simple-at-cost');
  const everyone = Object.values(COV);
  for (const { id } of base.world.items) {
    if (id === QUICK_VISIT) continue;
    const [now, was] = [after, base.outcome].map((o) => paidFor(o, everyone, [id]));
    assert.ok(now! <= was! * (1 + 1e-9), `${id} costs ${now! / was!} times as much`);
  }
  const visits = ['primaryVisit', 'emergency', QUICK_VISIT];
  const count = (o: Outcome): number => visits.reduce((s, id) => s + countOf(o, id), 0);
  assert.ok(Math.abs(count(after) / count(base.outcome) - 1) < 0.005);
  for (const id of ['quick-clinics', 'wider-roles', 'shop-around'])
    assert.ok(result('simple-at-cost').change < 1.5 * result(id).change, id);
});

test('repairs to the market save about as much together as one by one, and set no price', () => {
  const parts = [
    // Workers who choose their insurer also make it bargain as hard for them as for itself.
    ...['antitrust', 'transparency', 'workers-choose', 'shop-around', 'more-doctors'],
    ...['fees-measured', 'quick-clinics', 'wider-roles', 'simpler-billing', 'ma-parity'],
    ...['tax-cap', 'malpractice'],
  ];
  const together = result(REPAIRED).change;
  const alone = parts.reduce((s, id) => s + result(id).change, 0);
  assert.ok(together < 0 && Math.abs(together / alone - 1) < 0.15, `${together}, ${alone}`);
  for (const id of parts) assert.ok(together < result(id).change, id);
  const { policy } = levers.find((l) => l.policy.id === REPAIRED)!;
  const rules = [
    ...(['hospitalCap', 'physicianCap', 'outOfNetworkCap', 'uniformHospitalPrice'] as const),
    ...(['siteNeutral', 'brandPrice', 'singlePayer'] as const),
  ];
  for (const rule of rules) assert.equal(policy[rule], undefined, rule);
  // The most that competition could do saves more, and rules on prices save still more.
  assert.ok(result('perfect-market').change < together);
  assert.ok(result('strong').change < result('perfect-market').change);
});

test('careful insurers pay hospitals less, but only if they were careless before', () => {
  const { hospital, physician } = result('careful-insurers').privatePrices;
  assert.ok(hospital < -0.03 && hospital > -0.08, `${hospital}`);
  assert.ok(Math.abs(physician) < 1e-4, `${physician}`);
  const careful = newStudy({
    agents: 20000,
    edit: (P) => void (P.markets.bargaining.selfInsuredPenalty = 0),
  });
  const again = runLever(careful, levers.find((l) => l.policy.id === 'careful-insurers')!);
  assert.ok(Math.abs(again.result.change) < 50e6, `${again.result.change}`);
});

test('directions agree with common sense', () => {
  assert.ok(result('cover-uninsured').change > 0 && result('cover-uninsured').care > 0);
  assert.ok(result('medicaid-parity').change > 0);
  assert.ok(result('deductibles').care < 0);
  assert.ok(result('prevention').care < 0);
  assert.ok(result('strong').change < result('moderate').change);
  assert.ok(result('ma-parity').households.taxes! < 0);
  assert.ok(result('ma-parity').households.ownPremiums! > 0);
});

test('taxes cover the uninsured, and people who already buy a plan pay what they paid before', () => {
  const { result: r, flows } = ran.get('cover-uninsured')!;
  assert.ok(r.households.taxes! > 50e9, `taxes rise by ${r.households.taxes}`);
  assert.ok(r.households.outOfPocket! < -10e9, 'newly covered people pay less at the counter');
  const pays = (list: Flow[], group: string): number =>
    list
      .filter((f) => f.from.startsWith(`people/${group}/`) && f.what !== 'taxes')
      .reduce((s, f) => s + f.amount, 0);
  const own = pays(flows, 'nongroup') / pays(study.flows, 'nongroup');
  assert.ok(Math.abs(own - 1) < 0.03, `own plans cost ${own} times as much`);
  assert.ok(pays(flows, 'uninsured') < 0.7 * pays(study.flows, 'uninsured'));
});

test('premiums are paid by the people who hold the plan', () => {
  const premiums = (list: Flow[], group: string, payer = ''): number =>
    list
      .filter((f) => f.from.startsWith(`people/${group}/`) && f.what === 'premium')
      .filter((f) => f.to.endsWith(payer))
      .reduce((s, f) => s + f.amount, 0);
  // Supplements fill the gaps of traditional Medicare. Private Medicare plans replace them.
  assert.ok(
    premiums(study.flows, 'medicare', '/supplement') >
      4 * premiums(study.flows, 'medicareAdvantage', '/supplement'),
  );
  // Lower payments to private Medicare plans are felt by their members, not by everyone on Medicare.
  const { flows } = ran.get('ma-parity')!;
  const change = (group: string): number => premiums(flows, group) / premiums(study.flows, group);
  assert.ok(Math.abs(change('medicare') - 1) < 0.03, `${change('medicare')}`);
  assert.ok(change('medicareAdvantage') > 1.3, `${change('medicareAdvantage')}`);
});

test('newly covered people see doctors far more, and keep most of their emergency habits', () => {
  const { policy } = levers.find((l) => l.policy.id === 'cover-uninsured')!;
  const after = simulate(base.world, policy, base.calibration).events;
  const before = base.outcome.events;
  const { items } = base.world;
  // Nobody else's care changes, so the difference belongs to people who are uninsured today.
  const change = (...ids: string[]): number => {
    let extra = 0;
    let had = 0;
    for (const { index } of items.filter((x) => ids.includes(x.id)))
      for (let at = index; at < before.length; at += items.length) {
        extra += after[at]! - before[at]!;
        if (Math.floor(at / items.length) === COV.uninsured) had += before[at]!;
      }
    return extra / had;
  };
  assert.ok(change('primaryVisit', 'specialistVisit') > 0.4);
  assert.ok(Math.abs(change('emergency')) < 0.2, `${change('emergency')}`);
  assert.ok(change('inpatient') >= 0);
});

test('private prices are compared for the same care, so more or less care leaves them alone', () => {
  for (const id of ['deductibles', 'prevention', 'low-value', 'medicaid-parity'])
    assert.ok(Math.abs(result(id).privatePrices.hospital) < 0.004, id);
  assert.ok(Math.abs(result('cover-uninsured').privatePrices.hospital) < 0.02);
});

test('the range for hospitals at risk contains the expected number', () => {
  for (const [id, { result: r }] of ran) {
    const [low, high] = r.hospitals.atRiskRange;
    assert.ok(low <= r.hospitals.atRisk && r.hospitals.atRisk <= high, id);
  }
});

test('a range is the span of answers around the central one', () => {
  const at = (change: number): LeverResult[] => [{ ...result('cap200'), id: 'x', change }];
  const run = (
    assumption: string,
    side: Variant['side'],
    change: number,
    first = false,
  ): Variant => ({
    assumption,
    side,
    first,
    results: at(change),
  });
  // The side runs use fewer people, so only their differences count.
  const ranges = rangesFrom(at(-10), [
    run('central', 'again', -9, true),
    run('central', 'again', -9.5),
    run('price', 'low', -12),
    run('price', 'high', -7),
    run('overhead', 'low', -9.2),
    run('overhead', 'high', -8.8),
  ]);
  assert.deepEqual(ranges.x, { low: -13, high: -8, driver: 'price' });
});
