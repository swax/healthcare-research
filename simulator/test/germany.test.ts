// The comparison with Germany: do both countries' parts add up to published totals, do prices that
// were put together here agree with prices somebody else found, and do the prices abroad behind the
// gap (params/peers.json) follow from it?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LaborData } from '../src/basics.ts';
import { visitPrices } from '../src/clinic.ts';
import { compareGermany, KINDS } from '../src/germany.ts';
import { labor, loadFilings, loadParams } from '../src/load.ts';
import { summarise } from '../src/rootcause.ts';
import { newStudy } from '../src/study.ts';

const P = loadParams();
const G = P.germany;
const { base } = newStudy({ agents: 20000 });
const g = compareGermany(base, labor as unknown as LaborData, loadFilings());
const sum = (list: number[]): number => list.reduce((s, x) => s + x, 0);
const near = (x: number, other: number, give: number, what: string): void =>
  assert.ok(Math.abs(x / other - 1) <= give, `${what}: ${x} against ${other}`);

test('spending by kind of care adds up to what is published for each country', () => {
  const { kinds, total } = g.perPerson;
  for (const side of [0, 1] as const)
    near(sum(Object.values(kinds).map((x) => x[side])), total[side], 1e-9, 'the parts');
  near(total[0], P.peers.usPerPerson, 1e-6, 'US');
  // The published number leaves out what German states pay for hospital buildings.
  const states = (G.buildings * G.hospitals.stays) / G.people / G.euro.living;
  near(total[1] - states, G.perPerson, 0.01, 'Germany');
});

test('a German price put together from the lists is what others found', () => {
  // The price of a new knee in an international survey is in dollars at the exchange rate.
  const knee = g.stays.list.find((x) => x.name === 'New knee')!;
  const euros = knee.germany * G.euro.living - G.buildings;
  const survey = P.basics.services.knee.abroad.Germany;
  near(euros / G.euro.exchange, survey, 0.03, 'a new knee');
  // The average stay is not used for the prices of single stays.
  near(g.stays.whole[1] / g.stays.whole[0], g.stays.middle, 0.05, 'the average stay');
});

test('what Medicare pays for a visit is the same in two of its lists', () => {
  const visit = g.inOffice.list.find((x) => x.name === 'Visit')!;
  near(visit.us, visitPrices(P).medicare, 0.02, 'a visit');
});

test('every service has a price in both countries, and doctors count on both sides', () => {
  const list = [...g.stays.list, ...g.withoutNight.list, ...g.inOffice.list];
  assert.ok(list.length > 60);
  assert.equal(new Set(g.stays.list.map((x) => x.name)).size, g.stays.list.length);
  for (const x of list) {
    const ratio = x.germany / x.us;
    assert.ok(ratio > 0.1 && ratio < 1.6, `${x.name}: ${ratio}`);
    assert.ok(x.count > 0, x.name);
  }
  for (const x of g.stays.list) assert.ok(x.mildest <= x.germany + 1e-9, x.name);
  for (const x of g.withoutNight.list) assert.ok(x.cheapest <= x.germany + 1e-9, x.name);
  assert.ok(g.stays.covered > 0.4, `only ${g.stays.covered} of the stays`);
});

test('the prices abroad behind the gap follow from the comparison', () => {
  const V = P.peers;
  const { operation, scan, clinic } = g.withoutNight.kinds;
  assert.ok(Math.abs(V.publicStayPrice - g.stays.middle) < 0.02);
  assert.ok(Math.abs(V.physicianPrice - g.inOffice.all) < 0.02);
  assert.ok(V.publicOperationPrice > operation[1] && V.publicOperationPrice < operation[0]);
  // Germany pays the least for simple care, so the eleven countries lie above it.
  const { clinic: visits, scans, emergency } = g.elsewhere;
  assert.ok(V.publicTestPrice > Math.max(scan[0], clinic[0]));
  assert.ok(V.publicTestPrice < Math.min(visits.Netherlands!, scans.Netherlands!));
  const known = Object.values(emergency);
  assert.ok(Math.abs(V.publicEmergencyPrice - sum(known) / known.length) < 0.02);
  for (const x of known) assert.ok(x < 0.9 && x >= emergency.Germany!);
});

test('the lines of a stay add up to what it costs', () => {
  const { lines, total } = g.stay;
  for (const side of [0, 1] as const) {
    near(sum(Object.values(lines).map((x) => x[side])), total[side], 1e-9, 'the lines');
    for (const [name, x] of Object.entries(lines)) assert.ok(x[side] > 0, name);
  }
  near(total[1], (G.costPerStay[2023] + G.buildings) / G.euro.living, 1e-9, 'Germany');
  const { stayCost, stays } = G.usReports;
  const bills = total[0] - stayCost / stays;
  assert.ok(bills > 0 && bills < 0.15 * total[0], `doctors bill ${bills}`);
  near(g.knee.total[0], P.basics.services.knee.medicare, 1e-6, 'a new knee');
});

test('hours of work agree with a second count', () => {
  const { work } = g;
  // Jobs from the wage survey against the workers that hospitals report, at 40 paid hours a week.
  near(work.day[0], (work.forTen[0] / 10) * (2080 / 365), 0.03, 'US');
  near(work.day[1], (work.forTen[1] / 10) * (G.paidHours / 365), 1e-6, 'Germany');
  assert.ok(work.people > 0.5 && work.people < 1);
});

test('the way from American to German spending ends in Germany', () => {
  for (const [kind, s] of Object.entries(g.steps)) {
    near(s.us - s.aboveMedicare - s.aboveGermany, s.atGermanPrices, 1e-9, kind);
    near(s.atGermanPrices * s.amount, s.germany, 1e-9, kind);
    assert.ok(s.aboveMedicare > 0 && s.aboveGermany > 0, kind);
  }
});

test('what the page says of spending in both countries', () => {
  // The page lists what Germans spend less on, and names the two kinds that hardly differ in a sentence.
  const less = Object.entries(g.perPerson.kinds).map(
    ([id, [us, there]]) => [id, us - there] as const,
  );
  for (const [id, x] of less)
    if (id === 'longTerm' || id === 'professionals') assert.ok(Math.abs(x) < 100, id);
    else assert.ok(x > 100, id);
});

test('the simpler the care, the bigger the difference', () => {
  const at = (kind: keyof typeof KINDS): number => g.withoutNight.kinds[kind][0];
  for (const simple of ['scan', 'clinic', 'treatment', 'emergency'] as const) {
    assert.ok(at(simple) < 0.7 * at('operation'), simple);
    assert.ok(at(simple) < 0.7 * g.stays.middle, simple);
  }
});

test('every hospital service has one price abroad, and births count as stays', () => {
  const { care } = summarise(base, labor);
  const hospital = care.filter((x) => x.side === 'hospital');
  for (const x of hospital) assert.ok(x.setting, `${x.kind} has none`);
  for (const x of care.filter((y) => y.side !== 'hospital')) assert.equal(x.setting, undefined);
  assert.ok(hospital.some((x) => x.kind === 'emergency' && x.setting === 'stay'));
});
