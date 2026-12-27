// The quick clinic: the page adds it up the way the model does, and what the page says about
// simple care is true of the numbers. These tests read the page's own data file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../explorer/data.js';
import '../explorer/dots.js';
import '../explorer/clinic.js';
import {
  type Clinician,
  CLINICIANS,
  jobCost,
  slotsPerDay,
  totalOf,
  visitCost,
  visitPrices,
} from '../src/clinic.ts';
import type { Pack } from '../src/explorer.ts';
import { loadParams } from '../src/load.ts';

type Cost = Record<'clinician' | 'helper' | 'shop' | 'billing', number>;
interface Chosen {
  who: Clinician;
  patients: number;
  insured: boolean;
}
/** The parts of explorer/clinic.js used here. It is plain JavaScript. */
interface ClinicApi {
  enough(clinic: Pack['clinic'], cost: number): string[];
  total(cost: Cost): number;
  visit(clinic: Pack['clinic'], chosen: Chosen): Cost;
}
const {
  SIM: sim,
  Clinic,
  Dots,
} = globalThis as unknown as {
  SIM: Pack;
  Clinic: ClinicApi;
  Dots: { amountsUnder(sim: Pack, policy?: Pack['policies'][number]): number[] };
};
const P = loadParams();
const { clinic } = sim;
const cost = (chosen: Chosen): number => Clinic.total(Clinic.visit(clinic, chosen));
const policy = (id: string): Pack['policies'][number] => {
  const found = sim.policies.find((p) => p.id === id);
  assert.ok(found, `the page names a policy that does not exist: ${id}`);
  return found;
};
const between = (x: number, low: number, high: number, claim: string): void =>
  assert.ok(x >= low && x <= high, `"${claim}" does not hold: ${x}`);

test('readers run the same clinic as the model', () => {
  for (const who of CLINICIANS)
    for (const insured of [true, false])
      for (let patients = 8; patients <= clinic.slots; patients++) {
        const model = totalOf(
          visitCost(P, { who, inUse: patients / slotsPerDay(P), billed: insured }),
        );
        const page = cost({ who, patients, insured });
        assert.ok(Math.abs(page - model) < 0.01, `${who}, ${patients}: ${page}, not ${model}`);
      }
  for (const [payer, price] of Object.entries(visitPrices(P)))
    assert.ok(Math.abs(clinic.prices[payer as keyof typeof clinic.prices] - price) < 0.01, payer);
});

test('a visit costs less in a busy clinic, with cheaper staff and without billing', () => {
  const usual: Chosen = { who: 'nurse', patients: clinic.usual, insured: true };
  for (let patients = 9; patients <= clinic.slots; patients++)
    assert.ok(cost({ ...usual, patients }) < cost({ ...usual, patients: patients - 1 }));
  const [doctor, nurse, assistant] = CLINICIANS.map((who) => cost({ ...usual, who }));
  assert.ok(doctor! > nurse! && nurse! > assistant!);
  assert.ok(Math.abs(cost(usual) - cost({ ...usual, insured: false }) - P.clinic.billing) < 1e-9);
  // Longer visits cost more, and blood tests and sterile kits come on top.
  assert.ok(jobCost(P, 'checkup', 1) > 2 * jobCost(P, 'quick', 1));
  // The picture has 26 dots of $10 across, and the slider starts at 8 patients.
  for (const who of CLINICIANS) assert.ok(cost({ who, patients: 8, insured: true }) <= 260, who);
});

test('what the page says about simple care is true', () => {
  const { facts } = clinic;
  const L = P.levers;
  const [typical, needed] = facts.patientsAnHour!.map((x) => Math.round((x * clinic.slots) / 4));
  const start = { who: 'nurse', insured: true } as const;

  // The clinic.
  assert.equal(P.clinic.jobs.quick.minutes, 15, 'a quarter of an hour');
  assert.deepEqual(
    Clinic.enough(clinic, cost({ ...start, patients: clinic.usual })),
    ['medicare', 'private'],
    'the page opens with a clinic that Medicaid does not pay enough',
  );
  assert.deepEqual(Clinic.enough(clinic, cost({ ...start, patients: typical! })), []);
  assert.ok(Clinic.enough(clinic, cost({ ...start, patients: needed! })).length >= 2);
  assert.equal(Clinic.enough(clinic, cost({ ...start, patients: clinic.slots })).length, 3);

  // Two places. The first is always the cheaper one.
  for (const id of ['bladder', 'bloodTest', 'wrist', 'xray', 'legScan', 'illness'])
    facts[id]!.forEach((x, k, list) => assert.ok(k === 0 || x > list[k - 1]!, id));

  // Reasons.
  between(typical! / needed!, 0.45, 0.6, 'about half as busy as it had to be');
  between(facts.clinicExtra![0]!, 0.51, 1, 'most visits to quick clinics are extra');
  between(
    1 - facts.clinicsLeft![0]! / facts.clinicsLeft![1]!,
    0.05,
    1,
    'fewer clinics than before',
  );
  const [before, after] = facts.gallbladderCount!;
  const spent = (after! / before!) * (1 + facts.gallbladder![0]!) - 1;
  between(spent, facts.gallbladder![1]! - 0.1, facts.gallbladder![1]! + 0.1, 'the total rose');
  assert.ok(facts.bloodCount![0]! < 0 && facts.bloodCount![1]! > 0, 'labs fell, hospitals rose');

  // What it could save.
  between(1 - L.quickPrice, 0.3, 0.36, 'each visit is a third cheaper');
  assert.ok(L.quickExtra > 0.5, 'more than half of the visits are extra');
  const [quick, roles, all] = ['quick-clinics', 'wider-roles', 'simple-at-cost'].map(policy);
  assert.ok(quick!.change > 0 && quick!.low < 0, 'the total does not fall');
  assert.equal(L.widerRoles, 0.25, 'a quarter of doctors\u2019 visits');
  assert.equal(L.widerRolesFee, 0.85, '85% of a doctor\u2019s fee');
  assert.ok(roles!.change < 0 && policy('shop-around').change < 0, 'these two save');
  assert.ok(
    all!.change < roles!.change && all!.change < quick!.change,
    'the most there is to save',
  );

  const [today, then] = [Dots.amountsUnder(sim), Dots.amountsUnder(sim, all)];
  const change = (test: RegExp): number =>
    sim.money.reduce(
      (s, [, to], r) => s + (test.test(sim.nodes[to]![0]) ? then[r]! - today[r]! : 0),
      0,
    );
  const visits = change(/^provider\/(clinics|.*\/(primaryVisit|specialistVisit|emergency)$)/);
  between(
    visits / change(/^provider\//),
    0.05,
    0.15,
    'nine tenths of it comes from other services',
  );

  // Above the town.
  const opened = Dots.amountsUnder(sim, quick);
  const clinics = sim.money.reduce(
    (s, [, to], r) => s + (sim.nodes[to]![0].startsWith('provider/clinics') ? opened[r]! : 0),
    0,
  );
  assert.ok(clinics / 1000 > quick!.moved, 'the clinics take in more than others lose');
});
