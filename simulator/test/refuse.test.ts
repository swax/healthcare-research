// Who can say no to a price: are the reasons found as described, and is what the page says about them
// true? The page's claims are read from its own data file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../explorer/data.js';
import { SHOPPABLE } from '../src/care.ts';
import type { Pack } from '../src/explorer.ts';
import type { MarketMap } from '../src/markets.ts';
import { TODAY } from '../src/policy.ts';
import { REASONS, type Refusals, refusals, roomElsewhere } from '../src/refuse.ts';
import { newStudy } from '../src/study.ts';
import { PAY, PAYERS } from '../src/types.ts';
import { groupOf, owedOn, YearSimulator } from '../src/year.ts';

const { SIM: sim } = globalThis as unknown as { SIM: Pack };
const { base } = newStudy({ agents: 20000 });
const { params } = base.world;
const usual = params.markets.refuse;
const found = refusals(base);
/** The same people and bills, with another idea of what stands in the way. */
function assume(refuse: Partial<typeof usual>): Refusals {
  const markets = { ...params.markets, refuse: { ...usual, ...refuse } };
  return refusals({ ...base, world: { ...base.world, params: { ...params, markets } } });
}
const between = (x: number, low: number, high: number, claim: string): void =>
  assert.ok(x >= low && x <= high, `"${claim}" does not hold: ${x}`);

test('a patient pays fixed charges, the deductible and then a percentage', () => {
  const bill = { copays: 100, pool: 5000, deductible: 2000, limit: 3000, coinsurance: 0.2 };
  assert.equal(owedOn(bill), 100 + 2000 + 0.2 * 3000);
  assert.equal(owedOn({ ...bill, pool: 500 }), 600);
});

test('the bill kept for each patient is what the patient paid, and what a saving leaves them', () => {
  const { items, pop } = base.world;
  const year = new YearSimulator(base.world, TODAY, base.calibration);
  const elsewhere = new Set(['nursing', 'community', 'homeAide', 'simple']);
  let [checked, atLimit] = [0, 0];
  for (let i = 0; i < pop.n; i++) {
    if (groupOf(year.coverageOf(i)) !== 'private') continue;
    year.run(i);
    const { bill } = year;
    const care = year.touched.filter((k) => !elsewhere.has(items[k]!.kind));
    const paid = care.reduce((s, k) => s + year.pay[k * PAYERS.length + PAY.oop]!, 0);
    const owed = Math.min(bill.limit, owedOn(bill));
    assert.ok(Math.abs(paid - owed) < 0.01 + 1e-6 * owed, `person ${i}: ${paid}, not ${owed}`);
    checked++;
    // Even with every planned service a fifth cheaper, some would still be far past the limit.
    const past = owedOn({ ...bill, pool: 0.8 * bill.pool }) > bill.limit;
    if (past) atLimit++;
    for (const k of care) {
      if (!SHOPPABLE.has(items[k]!.id)) continue;
      const keeps = year.patientKeeps(k, 0.2);
      assert.ok(keeps >= 0 && keeps <= 1 + 1e-9, `person ${i} keeps ${keeps}`);
      if (past) assert.ok(keeps < 1e-9, `person ${i} is at the limit and keeps ${keeps}`);
    }
  }
  assert.ok(checked > 8000 && atLimit > 100, `${checked}, ${atLimit}`);
});

test('each reason comes and goes with what it rests on', () => {
  const free = assume({ limitReach: 1e9, emergencyStays: 0, largeShare: 1 });
  // Only those whose family had used up its limit before are still at it.
  between(free.atLimit.part, 0, 0.01, 'hardly anyone reaches a limit that high');
  assert.ok(free.reasons.limit.part < 0.05 * found.reasons.limit.part);
  // Rural hospitals and emergency rooms remain, whatever the rest says.
  assert.ok(free.reasons.owner.part > 0 && free.reasons.owner.part < found.reasons.owner.part);
  assert.ok(free.reasons.emergency.part > 0);
  assert.ok(free.reasons.emergency.part < found.reasons.emergency.part);
  assert.equal(free.reasons.maker.part, found.reasons.maker.part);

  const stuck = assume({ limitReach: 0 });
  assert.equal(stuck.atLimit.part, 1);
  assert.ok(Math.abs(stuck.reasons.limit.part - 1) < 1e-9 && Math.abs(stuck.any.part - 1) < 1e-9);
  assert.ok(stuck.keeps.planned.part < 1e-9 && stuck.keeps.stays.part < 1e-9);
  // Then nobody can say no exactly where the insurer cannot.
  const { maker, owner } = stuck.reasons;
  assert.ok(stuck.nobody.part <= maker.part + owner.part + 1e-9);
  assert.ok(stuck.nobody.part >= Math.max(maker.part, owner.part) - 1e-9);
});

test('the parts fit together, and each lies inside its range', () => {
  const { any, atLimit, keeps, nobody, reasons } = found;
  const parts = REASONS.map((r) => reasons[r].part);
  assert.ok(any.part >= Math.max(...parts) && any.part <= parts.reduce((s, x) => s + x, 0));
  assert.ok(nobody.part <= reasons.limit.part + reasons.emergency.part);
  assert.ok(nobody.part <= reasons.maker.part + reasons.owner.part);
  for (const x of [any, atLimit, nobody, ...Object.values(keeps), ...Object.values(reasons)])
    assert.ok(x.low <= x.part && x.part <= x.high, JSON.stringify(x));
  // Whoever is at the limit keeps next to nothing, so the others keep more than the average.
  assert.ok(keeps.below.part > keeps.planned.part);
});

test('an owner can be replaced only if beds nearby are free', () => {
  // Patients in beds: 100 with the first owner, who has 150 beds, and 50 with the second, who has 200.
  const hospital = (system: object, stays: number, beds: number): object => ({
    system,
    filing: { stays, stayDays: 5, beds },
  });
  const [first, second] = [{}, {}];
  const town = {
    rural: false,
    systems: [first, second],
    hospitals: [hospital(first, 7300, 150), hospital(second, 3650, 200)],
  };
  const map = { markets: [town, { ...town, rural: true }] } as unknown as MarketMap;
  // Free beds up to 85%: 120 at the second, enough for all 100. Only 27.5 at the first.
  const room = roomElsewhere(map, usual);
  assert.ok(Math.abs(room.all - 50 / 150) < 1e-9, `${room.all}`);
  assert.equal(room.half, 0);
  assert.equal(room.oneInsurer, 0);
});

test('what the page says about saying no is true', () => {
  const { any, atLimit, facts, keeps, nobody, people, reasons } = sim.refuse;
  between(people / 1e6, 170, 180, '175 million people with private insurance');
  between(atLimit.part, 0.055, 0.065, 'about 6 in 100 reach the limit');
  between(reasons.limit.part, 0.45, 0.55, 'half of the money is spent on them');
  // The page lists the reasons by size.
  const { limit, owner, maker, emergency } = reasons;
  assert.ok(limit.part > owner.part && owner.part > maker.part && maker.part > emergency.part);
  assert.ok(any.low > 0.5, 'something stands in the way for more than half of the money');
  between(nobody.part, 0.2, 0.26, '$23 of each $100');
  between(keeps.planned.part, 0.05, 0.07, 'about $6 of each $100 saved');
  between(keeps.below.part, 0.1, 0.12, '$11 for patients below their limit');
  assert.ok(keeps.stays.high < 0.01, 'less than $1 for a hospital stay');
  // Of a cheaper leg scan the patient would keep $28 of each $100, more than in the model.
  const [patient, insurer, lookedUp, doctor] = facts.scanShopping!;
  between(patient! / (patient! + insurer!), 0.275, 0.285, '$28 of each $100 saved');
  assert.ok(lookedUp! < 0.01 && doctor! > 0.5, 'few look up a price, and the doctor matters most');
  // Whoever had the power to say no paid less, often by a quarter to a half. Whoever had not paid more.
  const saved = [
    facts.veteransDrugs![0]!,
    facts.nextFifteen![0]!,
    1 - 1 / facts.sameInsurer![0]!,
    facts.narrowSaved![1]!,
    facts.oregonCap![0]!,
  ];
  for (const x of saved) between(x, 0.24, 0.55, 'a quarter to a half lower');
  assert.ok(facts.awards!.every((x) => x > 3));
  // 8% threaten in public to part, 28% of these do.
  const [threatened, parted, all] = facts.contractsEnded!;
  assert.ok(Math.abs(threatened! * parted! - all!) < 0.005);
});
