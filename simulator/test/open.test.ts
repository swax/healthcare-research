// No contracts between insurers and hospitals, and no insurance through a job: do hospitals get what
// the rules say, do patients owe what they should, and is what the page says about it true? The
// page's claims are read from its own data file, and its example has to agree with the simulation.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../explorer/data.js';
import '../explorer/dots.js';
import './no-browser.ts';
import '../explorer/ui.js';
import '../explorer/doors.js';
import type { Pack } from '../src/explorer.ts';
import { leversOf, ONE_PRICE, OPEN_MARKET, runLever } from '../src/levers.ts';
import { type OpenDoors, type Policy, TODAY } from '../src/policy.ts';
import {
  hospitalCare,
  hospitalIndex,
  openExtra,
  openPrice,
  plannedPart,
  pricesFor,
  urgentPart,
  usualPrices,
} from '../src/prices.ts';
import { newStudy } from '../src/study.ts';
import { COV, PAY, PAYERS } from '../src/types.ts';
import { YearSimulator } from '../src/year.ts';

type Way = Record<'price' | 'urgent' | 'go', number[]>;
/** The parts of explorer/doors.js used here. It is plain JavaScript. */
interface Page {
  AMBULANCES: number[];
  AMOUNT: number;
  WAYS: Record<'insurer' | 'nobody' | 'you' | 'rule' | 'same', Way>;
  numbers(open: Pack['open']): Record<string, string>;
  total(way: Way): number;
}
const { SIM: sim, Doors: page } = globalThis as unknown as { SIM: Pack; Doors: Page };
const { facts, families, free, hospitals, kept, more, onePrice, stay, steps, travel, why } =
  sim.open;

const study = newStudy({ agents: 20000 });
const { calibration, world } = study.base;
const { cov, params, pop } = world;
const { levers: L } = params;
const market = leversOf(study).find((l) => l.policy.id === OPEN_MARKET)!.policy;
const doors = (openDoors: OpenDoors): Policy => ({ id: 'doors', label: 'doors', openDoors });
const run = (policy: Policy): ReturnType<typeof runLever> =>
  runLever(study, { policy, group: 'market', basis: 'assumed', plain: '' });
const rule = doors(market.openDoors!);
const usual = usualPrices(params.markets, world.map, world.seed);

const between = (x: number, low: number, high: number, claim: string): void =>
  assert.ok(x >= low && x <= high, `"${claim}" does not hold: ${x}`);
const near = (x: number, wanted: number, part: number, what: string): void =>
  assert.ok(Math.abs(x / wanted - 1) < part, `${what}: ${x}, not ${wanted}`);
const found = (id: string): Pack['open']['steps'][number] => {
  const x = [...steps, ...more, ...onePrice.versions].find((e) => e.id === id);
  assert.ok(x, `there is no step ${id}`);
  return x as Pack['open']['steps'][number];
};
const listed = (id: string): Pack['policies'][number] => sim.policies.find((p) => p.id === id)!;

test('without contracts a hospital asks the same of every insurer', () => {
  const [now, open] = [TODAY, rule].map((p) => pricesFor(world, p)) as [
    ReturnType<typeof pricesFor>,
    ReturnType<typeof pricesFor>,
  ];
  let different = 0;
  for (const { id } of world.map.hospitals)
    for (let insurer = 0; insurer < now.insurers; insurer++)
      for (const self of [false, true]) {
        const at = hospitalIndex(now, id, insurer, self);
        assert.equal(open.hospital[at], now.byHospital[id], `hospital ${id}`);
        if (Math.abs(now.hospital[at]! / now.byHospital[id]! - 1) > 0.01) different++;
      }
  assert.ok(different > 1000, 'insurers do get prices of their own today');
});

test('after an emergency nobody pays more than the usual price in the state', () => {
  const at = (emergencyRise?: number) =>
    pricesFor(world, doors({ planned: 1, urgent: 1, other: 1, emergencyRise }));
  const [none, held, all] = [at(), at(0), at(1)];
  let above = 0;
  for (const { id } of world.map.hospitals) {
    const [own, most] = [none.byHospital[id]!, usual[id]!];
    assert.equal(none.urgent[id], own);
    near(held.urgent[id]!, Math.min(own, most), 1e-9, `hospital ${id}, if cheap ones stay`);
    near(all.urgent[id]!, most, 1e-9, `hospital ${id}, if cheap ones go up to it`);
    if (own > most) above++;
  }
  between(above / world.map.hospitals.length, 0.2, 0.7, 'the limit matters to many hospitals');
});

test('patients owe what a hospital adds in an emergency, and their plan does not', () => {
  const { markets } = params;
  const place = { normal: 1.2, urgent: 0.9 };
  const base = { planned: 0.8, urgent: L.noContract, other: 1 };
  for (const item of world.items.filter((x) => x.side === 'hospital')) {
    const [planned, urgent] = [plannedPart(markets, item.id), urgentPart(markets, item.id)];
    assert.ok(planned >= 0 && urgent >= 0 && planned + urgent <= 1, item.id);
    const plan = openPrice(markets, { ...base, patientOwes: true }, item, place);
    const extra = openExtra(markets, { ...base, patientOwes: true }, item, place);
    // The two together are what the plan would pay if it paid every bill.
    near(plan + extra, openPrice(markets, base, item, place), 1e-9, item.id);
    near(plan, openPrice(markets, { ...base, urgent: 1 }, item, place), 1e-9, item.id);
    assert.ok(Math.abs(extra - urgent * 0.9 * (L.noContract - 1)) < 1e-9, item.id);
    assert.equal(openExtra(markets, base, item, place), 0);
  }
});

test('open doors change next to nothing by themselves, and nothing in public programs', () => {
  const same = run(doors({ planned: 1, urgent: 1, other: 1 })).result;
  assert.ok(Math.abs(same.change) < 5e9, `${same.change}`);
  assert.ok(Math.abs(same.care) < 0.001);
  const [now, then] = [TODAY, rule].map((p) => new YearSimulator(world, p, calibration)) as [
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

test('a rule for emergencies moves bills from patients to nobody', () => {
  const without = run(doors({ ...market.openDoors!, urgent: L.noContract, patientOwes: true }));
  const withRule = run(rule);
  const counter = (r: typeof withRule): number => r.result.households.outOfPocket!;
  assert.ok(
    counter(without) > counter(withRule) + 5e9,
    `${counter(without)}, ${counter(withRule)}`,
  );
  // Patients who fear such a bill use a little less care.
  assert.ok(without.result.care < withRule.result.care);
});

test('the steps are in order, and the last is the change on the list', () => {
  const change = (id: string): number => found(id).change;
  const open = found('everybody');
  assert.ok(Math.abs(open.change / 1e9 - listed(OPEN_MARKET).change) < 0.01);
  assert.ok(Math.abs(open.care - listed(OPEN_MARKET).care) < 0.0002);
  assert.ok(change('bills') > 0 && change('amount') < 0);
  assert.ok(change('rule') < change('amount') && change('jobs') < change('rule'));
  // To insure everybody costs money. So do bills that nobody questions, on top of that.
  assert.ok(change('everybody') > change('jobs'));
  assert.ok(change('anyBill') > change('bills') && change('noRule') > change('everybody'));
  assert.ok(change('repairs') < change('everybody'));
  assert.ok(change('programs') > 5e11);
  // Running costs change nothing about care.
  assert.ok(change('running') > change('everybody'));
  assert.equal(found('running').care, open.care);
  for (const { change: x, high, id, low } of [...steps, ...more, ...onePrice.versions])
    assert.ok(low <= x && x <= high, id);
  assert.ok(found('bills').low > 0 && found('anyBill').low > 0, 'dear in any case');
});

test('the three hospitals on the page point the same way as the simulation', () => {
  const { AMBULANCES, AMOUNT, WAYS } = page;
  const today = page.total(WAYS.insurer);
  const [nobody, you, law] = [WAYS.nobody, WAYS.you, WAYS.rule].map(page.total) as [
    number,
    number,
    number,
  ];
  for (const way of Object.values(WAYS))
    assert.equal(way.go.reduce((s, n) => s + n, 0) + AMBULANCES.reduce((s, n) => s + n, 0), 10);
  assert.ok(nobody > today && today > you && you > law);
  // They ask for as much more, or less, as the simulation assumes.
  WAYS.nobody.price.forEach((x, h) =>
    near(x / WAYS.insurer.price[h]!, L.noContract, 0.02, `hospital ${h}`),
  );
  const planned = ({ go, price }: Way): number => price.reduce((s, x, h) => s + go[h]! * x, 0);
  near(planned(WAYS.you) / planned(WAYS.insurer), L.shoppedPrice, 0.03, 'care that can be planned');
  assert.deepEqual(WAYS.rule.urgent, [AMOUNT, AMOUNT, AMOUNT]);
  // With one price for all it is the same after an emergency. The ten stays cost more than if
  // hospitals could ask patients who compare for less, and a little less than today.
  assert.deepEqual(WAYS.same.urgent, WAYS.same.price);
  const same = page.total(WAYS.same);
  assert.ok(you < same && same < today, `${same}`);
  const [alone, one] = onePrice.paid.planned;
  near(planned(WAYS.you) / planned(WAYS.insurer), alone, 0.03, 'planned care by itself');
  near(planned(WAYS.same) / planned(WAYS.insurer), one, 0.03, 'planned care with one price');
  // The famous one gives in, but less, and the cheapest asks for more than today.
  const [now, apart, all] = [WAYS.insurer, WAYS.you, WAYS.same].map((w) => w.price) as number[][];
  assert.ok(apart![0]! < all![0]! && all![0]! < now![0]! && all![2]! > now![2]!);
});

test('one price for all is the change on the list, and lies where it should', () => {
  const change = (id: string): number => found(id).change;
  const one = found('onePrice');
  assert.ok(Math.abs(one.change / 1e9 - listed(ONE_PRICE).change) < 0.01);
  assert.ok(Math.abs(one.care - listed(ONE_PRICE).care) < 0.0002);
  // It saves less than a limit, and even less than no rule at all. Rivals and limits help a little.
  assert.ok(change('rule') < change('amount') && change('amount') < one.change && one.change < 0);
  assert.ok(change('limitAlone') < change('rivals') && change('rivals') < one.change);
  assert.ok(change('oneForAll') > change('everybody'));
  // Patients cost the hospital 31% of the usual price, and a fifth of its money comes from people who
  // cannot leave. The example in FINDINGS.md: keep 54, or a quarter more.
  const { finance, markets } = params;
  const cost =
    (markets.bargaining.variableCostShare * (1 - finance.hospital.medicareMargin)) /
    markets.bargaining.hospitalMultiple;
  near(cost, 0.31, 0.02, 'what one more patient costs');
  const { stays, visits } = hospitalCare(world);
  const urgent = stays.urgent + visits.urgent;
  near(urgent, 0.21, 0.03, 'money for emergencies');
  const simple = cost + (L.shoppedPrice - cost) / (1 - urgent);
  near(onePrice.paid.planned[1], simple, 0.01, 'the example and the simulation');
});

test('what the page says about one price for all is true', () => {
  const { areas, hospitals: groups, limits, paid } = onePrice;
  // "An emergency would cost about as much as today, not a third more."
  near(paid.urgent[1], 1, 0.03, 'after an emergency');
  near(paid.urgent[0], L.noContract, 1e-9, 'if hospitals could ask what they like');
  // "So care that can be planned would get 1% cheaper, not 15%."
  between(1 - paid.planned[1], 0.005, 0.015, '1% cheaper');
  near(paid.planned[0], L.shoppedPrice, 1e-9, 'by itself');
  // "An owner of every hospital in the area could still ask for almost a third more."
  const rise = areas.map(({ one, today }) => one / today - 1);
  between(rise[0]!, 0.25, 0.33, 'almost a third more');
  // The more owners there are, the lower the price. Everybody lives in one of the areas.
  areas.forEach((a, k) => assert.ok(k === 0 || a.one < areas[k - 1]!.one, a.owners));
  assert.ok(rise[2]! > 0 && rise[3]! < 0 && rise[4]! < 0);
  near(
    areas.reduce((s, a) => s + a.people, 0),
    1,
    1e-4,
    'all patients',
  );
  assert.equal(
    areas.reduce((s, a) => s + a.hospitals, 0),
    world.map.hospitals.length,
  );
  between(areas[3]!.people + areas[4]!.people, 0.62, 0.72, 'two thirds of patients');
  // Cheap hospitals gain and expensive ones lose.
  assert.ok(groups[0]!.income > 0.05 && groups.at(-1)!.income < -0.05);
  // If hospitals can get twice as much after an emergency, little changes. At four times it does.
  const [most, twice, , four] = limits.map((x) => x.all) as [number, number, number, number];
  assert.ok(twice - most < 0.05 && four > 1.2, `${twice}, ${four}`);
});

test('what the page says about an open market is true', () => {
  const { hospitalPrice, reach } = sim.open;
  const everybody = found('everybody');
  // "Nobody says no any more, so hospitals and doctors ask for a third more."
  between(hospitalPrice[1] / hospitalPrice[0], 1.3, 1.36, 'a third more');
  // "Here lower prices and cheaper plans pay for most of it."
  assert.ok(everybody.change < 0.5e9 * listed('cover-uninsured').change);
  // "So a law against networks would cost money."
  assert.ok(found('contracts').change < everybody.change - 5e10);
  // "Even if patients then traveled … that would save at most …"
  assert.ok(travel.saved < 0.005 * sim.total * 1e6 && travel.price < 1, `${travel.saved}`);
  // "Families that earn less than twice the poverty line would pay less, and those above six times more."
  const [poor, near2, , , top] = families.workers;
  assert.ok(poor!.change.need < 0 && near2!.change.need < 0 && top!.change.need > 0);
  // "The cheapest fifth of hospitals would take in more, and the most expensive fifth less."
  hospitals.forEach((g, k) => assert.ok(k === 0 || g.income < hospitals[k - 1]!.income));
  assert.ok(hospitals[0]!.income > 0.01 && hospitals.at(-1)!.income < -0.03);
  // "Insurers would keep less."
  assert.ok(kept[1] < 0.9 * kept[0]);
  // "Without that limit a stay could leave you with a bill of about … on top."
  near(stay.owed, stay.price * (L.noContract - 1), 1e-5, 'on top');
  // "The three rules of an exchange would have to stay": the healthy may not stay out, for one.
  between(why.healthiest.rise, 0.08, 0.15, 'the healthiest tenth matters');
  // "Some … million people would live in families whose plans cost more than a fifth."
  assert.ok(free.fifth < free.tenth && free.tenth < free.people);
  between(free.fifth / free.people, 0.15, 0.35, 'a fifth to a third of the buyers');
  free.ages.forEach(({ ill, well }, k) => {
    assert.ok(ill.cost > 1.5 * well.cost);
    assert.ok(k === 0 || well.cost > free.ages[k - 1]!.well.cost);
  });
  // More of the money goes to care that can be planned than to emergencies.
  near(
    Object.values(reach.parts).reduce((s, x) => s + x, 0),
    1,
    1e-4,
    'all of the money',
  );
  assert.ok(reach.parts.planned > 3 * reach.parts.urgent);
  // Every number that the text names is there, and none is an error.
  for (const [name, text] of Object.entries(page.numbers(sim.open)))
    assert.match(text, /\d/, `${name}: ${text}`);
  assert.equal(facts.refused![1], 45);
});
