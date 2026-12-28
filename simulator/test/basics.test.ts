// What care is made of: do the parts of a price add up to it, do recipes built from pay and minutes
// come out where hospitals with a stopwatch did, and is what the page says about it true? The page's
// claims are read from its own data file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../explorer/data.js';
import '../explorer/dots.js';
import '../explorer/basics.js';
import {
  allAtOnce,
  type Basics as Parts,
  booksOf,
  careIn,
  CLOCK,
  hospitalDay,
  type LaborData,
  listAgainstClock,
  perMinute,
  type PurposeRow,
  purposes,
  type Role,
  savingOf,
  scannerPaces,
  SERVICES,
  type ServiceId,
  takeApart,
  waysToSave,
} from '../src/basics.ts';
import type { Pack } from '../src/explorer.ts';
import { evidence, labor, loadFilings, loadParams, recipes } from '../src/load.ts';
import { allLevers, leversOf, runLever } from '../src/levers.ts';
import { newStudy } from '../src/study.ts';
import { SECTORS } from '../src/types.ts';

/** The parts of explorer/basics.js used here. It is plain JavaScript. */
interface Page {
  care(service: Parts['services'][number]): number;
  dollar(rows: Parts['purposes']): { name: string; sum: number; parts: [string, number][] }[];
  madeOf(saving: Parts['savings'][number]): number[];
  places(
    parts: Parts,
    lean?: boolean,
  ): Record<'patient' | 'records' | 'ward' | 'office' | 'support', number>;
}
const { SIM: sim, Basics: page } = globalThis as unknown as { SIM: Pack; Basics: Page };

const P = loadParams();
const jobs = labor as unknown as LaborData;
const service = (id: ServiceId): ReturnType<typeof takeApart> => takeApart(P, jobs.pay, id);
const sum = (list: number[]): number => list.reduce((s, x) => s + x, 0);
const facts = evidence.basics;
const near = (x: number, measured: number, give: number, what: string): void =>
  assert.ok(Math.abs(x / measured - 1) <= give, `${what}: ${x.toFixed(2)}, measured ${measured}`);

test('the parts of every price add up to it, and none of them is negative', () => {
  for (const id of SERVICES) {
    const s = service(id);
    assert.ok(Math.abs(sum(Object.values(s.parts)) - s.price) < 1e-6 * s.price, id);
    for (const [part, x] of Object.entries(s.parts)) assert.ok(x >= 0, `${id}: ${part} ${x}`);
    assert.ok(careIn(s) < s.price, `${id}: the care itself costs more than its price`);
    // What makers charge is never less than what making it costs them.
    for (const [what, paid, made] of s.things) assert.ok(made <= paid, `${id}: ${what}`);
  }
});

/** $ for everything somebody does, or only for part of the minutes. */
const paidTo = (
  s: ReturnType<typeof takeApart>,
  who: (role: Role) => boolean,
  part: 'all' | 'hands' = 'all',
): number =>
  sum(
    s.people
      .filter(([role]) => who(role))
      .map(([, hands, around, each]) => (hands + (part === 'all' ? around : 0)) * each),
  );

test('recipes come out close to what others measured by the minute', () => {
  const knee = service('knee');
  const inSurgery: Role[] = [
    'physicianAssistant',
    'nurseAnesthetist',
    'surgicalTechnologist',
    'nurse',
  ];
  const minutes = P.basics.services.knee.people.nurse;
  const pay = (role: Role): number => perMinute(P, jobs.pay, role);
  const during = sum(inSurgery.map((role) => minutes * pay(role)));
  // Neither the surgeon nor the surgeon's own office is part of the measurement.
  const all = paidTo(knee, (role) => role !== 'orthopedist' && role !== 'medicalAssistant');
  const [staff, after] = facts.kneeStaff.v as [number, number];
  near(during, staff, 0.15, 'staff while a knee is replaced');
  near(all - during, after, 0.25, 'staff after the operation');
  // The study counts all of the technologist's appointment, but only the reading of the radiologist.
  const xray = service('xray');
  const picture =
    paidTo(xray, (role) => role === 'imagingTechnologist') +
    paidTo(xray, (role) => role === 'radiologist', 'hands') +
    xray.parts.room;
  near(picture, facts.xrayCost.v[0]!, 0.25, 'X-ray');
  const mri = service('mri');
  const scan = careIn(mri) + mri.parts.around + mri.parts.sellers;
  const [cost, machine] = facts.mriCost.v as [number, number];
  near(scan, cost, 0.15, 'MRI scan');
  near(mri.parts.room / scan, machine, 0.2, 'the machine in the cost of an MRI scan');
  // A center needs more people than those who stand beside the patient.
  const [session, forStaff] = facts.dialysisCost.v as [number, number];
  assert.ok(service('dialysis').parts.hands < session * forStaff);
});

test('minutes that are cut or split follow from Medicare\u2019s lists', () => {
  const { listTime, services } = P.basics;
  const [mri, xray] = [recipes.services.mri, recipes.services.xray];
  near(services.mri.people.radiologist, mri.hands.radiologist / listTime.scans, 0.01, 'reading');
  near(services.mri.around.radiologist, mri.around.radiologist / listTime.scans, 0.01, 'around it');
  const { people, around } = services.xray;
  const cut = people.radiologist / xray.hands.radiologist;
  near(around.radiologist, xray.around.radiologist * cut, 0.1, 'around reading an X-ray');
  const { imagingTechnologist: listed } = xray.hands;
  near(
    people.imagingTechnologist / (people.imagingTechnologist + around.imagingTechnologist),
    listed / (listed + xray.around.imagingTechnologist),
    0.01,
    'the technologist with the patient',
  );
  // What nobody has timed is there, and what somebody has timed is not counted a second time.
  const minutes = (id: ServiceId, role: Role): number =>
    service(id).people.find(([r]) => r === role)![1];
  assert.equal(minutes('visit', 'familyDoctor'), services.visit.people.familyDoctor);
  assert.equal(minutes('visit', 'medicalAssistant'), recipes.services.visit.hands.medicalAssistant);
  const { hands, later } = recipes.services.knee;
  near(
    minutes('knee', 'orthopedist'),
    hands.orthopedist + P.basics.laterVisits * later.hands.orthopedist,
    1e-9,
    'the surgeon and the visits that take place',
  );
});

test('Medicare\u2019s list is longer than the clock, except for the simplest things', () => {
  const clock = listAgainstClock(P);
  assert.deepEqual(Object.keys(clock).sort(), Object.keys(CLOCK).sort());
  for (const [id, x] of Object.entries(clock)) assert.ok(x > 0.9 && x < 5, `${id}: ${x}`);
  // By the lists alone a service takes more, wherever they cover all of it.
  const listed = SERVICES.map(service).filter((s) => s.listed !== undefined);
  assert.deepEqual(
    listed.map((s) => s.id),
    ['visit', 'xray', 'mri'],
  );
  for (const s of listed) assert.ok(s.listed! > careIn(s) + s.parts.around + s.parts.sellers, s.id);
});

test('a scanner costs the same whether it runs or not', () => {
  const paces = scannerPaces();
  const yearly = paces.map((x) => x.scans * x.each);
  for (const x of yearly) near(x, yearly[0]!, 1e-3, 'cost of a scanner in a year');
  // It is about the price of the machine over its life, with upkeep and interest.
  const { price, years } = recipes.scanner;
  assert.ok(yearly[0]! > price / years && yearly[0]! < (2 * price) / years);
});

test('the care itself is never the larger part of what private plans pay', () => {
  const share = (id: ServiceId): number => careIn(service(id)) / service(id).price;
  // Except where a test is bought from a lab that has to compete for it.
  for (const id of SERVICES) if (id !== 'bloodTest') assert.ok(share(id) < 0.5, id);
  assert.ok(share('bloodTest') > 0.5);
  assert.ok(share('semaglutide') < 0.01);
});

const study = newStudy({ agents: 20000 });
const { base } = study;
const { params } = base.world;

test('all health spending is for something, and nothing is counted twice', () => {
  const rows = purposes(study);
  assert.ok(Math.abs(sum(rows.map((r) => r.amount)) / base.accounts.total - 1) < 1e-3);
  for (const r of rows) assert.ok(r.low <= r.amount && r.amount <= r.high && r.low >= 0, r.id);
  const of = (id: PurposeRow['id']): number =>
    rows.find((r) => r.id === id)!.amount / base.accounts.total;
  const care = of('hands') + of('things') + of('room');
  assert.ok(care > 0.2 && care < 0.35, `the care itself: ${care}`);
});

test('a day in a hospital takes more nursing than the ward alone', () => {
  const day = hospitalDay(P, jobs, loadFilings());
  const paid = (kind: string): number => day.hours.find((h) => h.kind === kind)!.paid;
  assert.ok(paid('nurses') > P.basics.ward.nurse / 60);
  // The jobs of the parts are the jobs of the whole.
  const { total, ...parts } = jobs.places.generalHospitals!;
  assert.ok(Math.abs(sum(Object.values(parts).map((x) => x.jobs)) / total!.jobs - 1) < 0.005);
  for (const h of day.hours) assert.ok(h.withPatient < h.paid);
});

test('nobody saves more than there is, and several ways at once save less than their sum', () => {
  const books = booksOf(study);
  const { all, notes, ...ways } = waysToSave(params, books);
  const size = (way: typeof all, sector: (typeof SECTORS)[number]): number =>
    sum(Object.values(way[sector] ?? {}));
  for (const sector of SECTORS) {
    for (const way of [all, notes, ...Object.values(ways)])
      for (const [end, x] of Object.entries(way[sector] ?? {}))
        assert.ok(
          x >= 0 && x <= books.shares[sector][end as keyof typeof books.shares.hospital],
          `${sector}: ${end}`,
        );
    const added = sum(Object.values(ways).map((way) => size(way, sector)));
    assert.ok(size(all, sector) <= added + 1e-12, sector);
    assert.ok(size(all, sector) >= Math.max(...Object.values(ways).map((w) => size(w, sector))));
  }
  // The same change twice takes its share of what the first one left.
  const twice = allAtOnce(books.shares, ways.buying, ways.buying).hospital!.suppliers!;
  const cut = params.levers.betterBuying;
  assert.ok(Math.abs(twice / books.shares.hospital.suppliers - (1 - (1 - cut) ** 2)) < 1e-9);
});

test('payers see only part of what providers save, and more of it where providers compete', () => {
  const levers = leversOf(study);
  const run = (id: string): ReturnType<typeof runLever>['result'] =>
    runLever(study, levers.find((l) => l.policy.id === id)!).result;
  const lean = run('lean');
  const part = -lean.change / lean.saved;
  const passed = params.levers.adminPassThrough;
  assert.ok(part > 0.75 * passed && part < 1.05 * passed, `${part}`);
  const [repaired, both] = [run('working-market'), run('lean-market')];
  assert.ok(repaired.change - both.change > 2 * -lean.change);
  // Work that goes away is income that somebody no longer gets.
  const saving = savingOf(study, levers.find((l) => l.policy.id === 'lean')!);
  assert.ok(Math.abs(sum(Object.values(saving.from)) - saving.saved) < 1);
  // Without today's books there is nothing to save from.
  const blind = allLevers(params, 1).find((l) => l.policy.id === 'lean')!;
  assert.equal(savingOf(study, blind).saved, 0);
});

const between = (x: number, low: number, high: number, claim: string): void =>
  assert.ok(x >= low && x <= high, `"${claim}" does not hold: ${x}`);

test('what the page says about single services is true', () => {
  const { facts, services } = sim.basics;
  type Service = (typeof services)[number];
  const byId = Object.fromEntries(services.map((s) => [s.id, s])) as Record<ServiceId, Service>;
  const { bloodTest, birth, cataract, dialysis, knee, mri, semaglutide, visit, xray } = byId;
  /** In how many countries private insurers told what they pay. */
  const countries = (id: 'birth' | 'cataract' | 'knee'): number =>
    Object.keys(P.basics.services[id].abroad!).length;
  // Every service has a button, and every button a service.
  const html = readFileSync(new URL('../explorer/index.html', import.meta.url), 'utf8');
  const picks = html.slice(html.indexOf('id="made-pick"'), html.indexOf('id="made-tool"'));
  const buttons = [...picks.matchAll(/data-v="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(buttons.sort(), services.map((s) => s.id).sort());

  for (const s of services) near(sum(Object.values(s.parts)), s.price, 0.001, s.id);
  const [, inRoom, outside] = visit.people.find(([role]) => role === 'familyDoctor')!;
  between(outside / inRoom, 0.85, 1.15, 'for about as long again');
  assert.ok(visit.parts.rest < 0.02 * visit.medicare!, 'nothing is left for billing');
  near(visit.price - visit.parts.beyond, visit.medicare!, 0.02, 'what Medicare pays covers it');
  assert.ok(xray.things.length === 1 && xray.things[0]![1] < 1, 'only a gown is used up');
  assert.ok(xray.parts.room < 0.05 * xray.price, 'the machine costs little');
  assert.ok(page.care(mri) > mri.medicare!, 'Medicare does not even cover the care itself');
  between(page.care(bloodTest) / bloodTest.price, 0.6, 1, 'the price stays close to the care');
  const [now, before, france] = facts.scansPerScanner as [number, number, number];
  between(france / before, 2.5, 3.5, 'about three times as many scans');
  between(france / now, 2.5, 3.5, 'about three times as many scans');
  between(cataract.price / cataract.abroad!, 0.99, 1.01, 'the same as the middle price abroad');
  assert.equal(countries('cataract'), 7);
  between(knee.price / knee.medicare!, 1.75, 2, 'almost twice what Medicare pays');
  between(knee.abroad! / knee.price, 0.3, 0.5, 'less than half');
  assert.equal(countries('knee'), 8);
  between(birth.abroad! / birth.price, 0.25, 1 / 3, 'less than a third');
  assert.equal(countries('birth'), 6);
  const minutes = birth.people
    .map(([role, hands, around]) => [hands + around, role] as const)
    .sort((a, b) => b[0] - a[0]);
  assert.ok(minutes[0]![1] === 'nurse' && minutes[0]![0] > 3 * minutes[1]![0]);
  between(dialysis.price / dialysis.medicare!, 3.5, 4.5, 'about four times');
  assert.ok(semaglutide.parts.things < 5 && mri.parts.room > mri.parts.hands);
});

test('what the page says about Medicare\u2019s list is true', () => {
  const { clock, facts, laterVisits, paces } = sim.basics;
  // "Above all for reading pictures."
  const pictures = [clock.heartTests, clock.xray, clock.scans, clock.mammograms];
  assert.ok(Math.min(...pictures) > Math.max(clock.operations, clock.visit, clock.cataract));
  between(clock.xray, 2.8, 3.3, 'three times as long to read the picture');
  assert.ok(1 / clock.scans < 0.5, 'less than half of what the list counts');
  assert.equal(Math.round(100 * laterVisits), 39);
  assert.equal(Math.round(100 * facts.smallProcedures![1]!), 4);
  const { visitsSurgeons, visitsPrimary } = sim.fees.facts;
  between(visitsSurgeons!, 0.18, 0.22, 'about a fifth less');
  between(visitsPrimary!, 0.025, 0.035, 'about 3% more');
  const each = Object.fromEntries(paces.map((x) => [x.id, x.each]));
  between(each.us2020! / each.france!, 3, 3.6, 'about three times as many scans');
});

test('what the page says about the working day and the health dollar is true', () => {
  const { day, facts, purposes: rows, savings, workdays } = sim.basics;
  const dollar = page.dollar(rows);
  assert.equal(sum(dollar.map((g) => g.sum)), 100);
  for (const g of dollar) assert.equal(sum(g.parts.map(([, x]) => x)), g.sum, g.name);
  assert.equal(dollar.flatMap((g) => g.parts).length, rows.length, 'every purpose has its dots');
  const [care, paper] = dollar.map((g) => g.sum) as [number, number];
  between(care, 23, 28, 'about a quarter of the bill');
  between(paper / care, 0.8, 1, 'paper takes almost as much');

  const [today, lean] = [page.places(sim.basics), page.places(sim.basics, true)];
  const hours = sum(Object.values(today));
  near(hours, sum(day.hours.map((h) => h.paid)), 1e-3, 'hours of a day');
  for (const x of Object.values(today)) assert.ok(x > 0);
  assert.equal(lean.patient, today.patient);
  assert.ok(lean.records < today.records && lean.office < today.office);
  assert.ok(lean.patient < sum(Object.values(lean)) / 2, 'most of the day goes to something else');
  const office = workdays.find((w) => w.id === 'officeDoctors')!;
  between(office.onRecords, 0.45, 0.5, 'almost half of the working day');
  const [hospital] = facts.hospitalOutput as [number];
  assert.ok(hospital < 0.002, 'an hour of hospital work brings hardly more');
  between(sum(facts.businessOutput!) / facts.businessOutput!.length, 0.018, 0.025, 'about 2%');

  // "Only 65 of 100 beds are in use."
  const { hospitals } = loadFilings();
  const used = sum(hospitals.map((f) => f.stays * f.stayDays));
  between(used / (365 * sum(hospitals.map((f) => f.beds))), 0.62, 0.68, '65 of 100 beds');
  // "They spend 20% of their costs on administration, against 25% here."
  near(P.levers.leanOffices, 1 - 20 / 25, 0.1, 'offices as lean as in the Netherlands');

  // Dots of what could go: work, things and what is bought make up the saving.
  for (const s of savings) near(sum(page.madeOf(s)), s.saved / 1e9, 1e-3, s.id);
  const providers = Object.entries(jobs.sectors).filter(([id]) => !/Makers|Insurers/.test(id));
  const all = sum(providers.map(([, s]) => s.total!.jobs));
  const together = savings.find((s) => s.id === 'lean')!;
  between(all / together.jobs, 7.5, 8.5, 'one job in eight');
  const alone = savings.filter((s) => !['lean', 'ai-notes', 'simpler-billing'].includes(s.id));
  assert.equal(alone.length, 5, 'all five at once');
  between(together.saved / sum(alone.map((s) => s.saved)), 0.9, 1, 'a little less than their sum');
});

test('what the page says about who would gain is true', () => {
  const of = (id: string): Pack['policies'][number] => sim.policies.find((p) => p.id === id)!;
  const [lean, repaired, both] = [of('lean'), of('working-market'), of('lean-market')];
  // "Most of the saving stays with hospitals and doctors."
  assert.ok(-lean.change < 0.5 * lean.saved);
  // "More comes through where sellers have to compete."
  assert.ok(repaired.change - both.change > 2 * -lean.change);
  // The share that gets through is the one measured where private Medicare plans compete the most.
  assert.equal(P.levers.marketPassThrough, sim.basics.facts.whoGains![1]);
});
