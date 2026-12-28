// The town on the page, today and in 1999: it must stand for the whole country, everyone in it
// must behave, and the sentences beside it must be true of the numbers. These tests read the
// page's own data file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../explorer/data.js';
import '../explorer/dots.js';
import '../explorer/town.js';
import '../explorer/scene.js';
import type { Pack } from '../src/explorer.ts';

type Point = [x: number, y: number];
type Solid = [x0: number, y0: number, x1: number, y1: number, height: number];
interface Trip {
  who: number;
  arrive: number;
  leave: number;
  /** Main reason for the trip. */
  id: string;
  /** A month in the nursing home, or a visit from a home aide. */
  still?: boolean;
  comes?: boolean;
  bills: [place: number, payer: number, amount: number][];
}
interface Leg {
  kind: string;
  from: number | string;
  to: number | string;
  path: { line: Point[] };
  start: number;
  end: number;
  who?: number;
  trip?: Trip;
  amount?: number;
  regular?: boolean;
}
interface Size {
  through: number;
  parts?: number[];
}
type Sizes = Record<string, Size> & { staff: number; total: number };
interface Site {
  id: string;
  paths: string[];
}
/** The parts of the page's scripts used here. They are plain JavaScript. */
interface OpenTown {
  scale: number;
  groups: { blocks: Point[]; sign: Point }[];
  homes: { at: Point; block: Point; people: number[] }[];
  homeOf: number[];
  jobs: { who: number }[];
  sites: Site[];
  trips: Trip[];
  billsOf(trip: Trip, again?: number): Trip['bills'];
  day(d: number): Leg[];
  indoors(t: number): Record<string, { patients: number; staff: number }>;
  isQuick(trip: Trip): boolean;
  live(amounts: number[], policy: Policy | null): void;
  moving(t: number): { leg: Leg; x: number; y: number }[];
  sizes(amounts: number[]): Sizes;
}
type Policy = Pack['policies'][number];
/** What the town needs to know about a year. */
type Data = Pick<Pack, 'heads' | 'money' | 'nodes' | 'town' | 'what'>;
const {
  SIM: sim,
  Dots,
  Town,
  Scene,
} = globalThis as unknown as {
  SIM: Pack;
  Dots: { amountsUnder(sim: Data, policy?: Policy | null): number[] };
  Town: {
    CARE: string[];
    CLINIC: string;
    COIN: number;
    GROUPS: { covers: number[]; paths: string[] }[];
    OUT: string;
    PIECES: [Point, Point][];
    STREETS: number[];
    open(sim: Data): OpenTown;
  };
  Scene: { solids(site: Site, today: Size, now: Size): Solid[] };
};

const UNPAID = 8;
const add = (list: Iterable<number>): number => [...list].reduce((s, x) => s + x, 0);
const within = (path: string, paths: string[]): boolean =>
  paths.some((p) => path === p || path.startsWith(`${p}/`));
const near = (got: number, want: number, share: number, what: string): void =>
  assert.ok(Math.abs(got - want) <= share * Math.abs(want), `${what}: ${got}, expected ${want}`);

const past = sim.then!;
const sizesToday = Town.open(sim).sizes(Dots.amountsUnder(sim));

/** Everything that has to hold in a town, whatever the year. */
function check(when: string, sim: Data, policies: Policy[]): void {
  const name = (node: number): string => sim.nodes[node]![0];
  const now = Dots.amountsUnder(sim);
  const town = Town.open(sim);
  town.live(now, null);
  const { residents, year, homes } = sim.town;
  /** Money billed visit by visit. Everything else moves in small coins. */
  const byVisit = (r: number): boolean => {
    const [, , what, , copied] = sim.money[r]!;
    return copied !== 1 && ['claims', 'out of pocket'].includes(sim.what[what]!);
  };

  test(`${when}: the town has 1,000 residents, insured in the same proportions as the country`, () => {
    assert.equal(residents.length, 1000);
    assert.equal(add(homes.map((h) => h[1])), 1000);
    assert.equal(year.length, 1000);
    const everyone = add(sim.heads.map((h) => h[1]));
    for (const { covers, paths } of Town.GROUPS) {
      const country = add(sim.heads.filter(([n]) => within(name(n), paths)).map((h) => h[1]));
      const here = residents.filter((r) => covers.includes(r[3]!)).length;
      assert.ok(Math.abs(here - (1000 * country) / everyone) < 5, `${paths[0]}: ${here}`);
    }
  });

  test(`${when}: every place in town gets its share of the money for visits`, () => {
    Town.CARE.forEach((id, place) => {
      const { paths } = town.sites.find((s) => s.id === id)!;
      const country = add(
        sim.money.map(([, to], r) =>
          byVisit(r) && within(name(to), paths) ? now[r]! * town.scale : 0,
        ),
      );
      const bills = town.trips.flatMap((t) => t.bills);
      const here = add(bills.map(([p, payer, x]) => (p === place && payer !== UNPAID ? x : 0)));
      near(here, country, 0.08, id);
    });
  });

  test(`${when}: errands carry exactly what the simulation says each resident used`, () => {
    const billed = residents.map(() => 0);
    for (const t of town.trips) billed[t.who]! += add(t.bills.map((b) => b[2]));
    year.forEach((rows, who) => {
      // A row holds: kind of care, times, the patient's part, then pairs of payer and amount.
      const amount = add(rows.map((row) => add(row.filter((_, k) => k > 1 && k % 2 === 0))));
      assert.ok(
        Math.abs(billed[who]! - amount) < 0.01,
        `resident ${who}: ${billed[who]}, ${amount}`,
      );
    });
  });

  test(`${when}: small coins carry all the money that no visit is billed for`, () => {
    let coins = 0;
    for (let d = 100; d < 107; d++) coins += town.day(d).filter((l) => l.regular).length;
    const rest = add(sim.money.map((_, r) => (byVisit(r) ? 0 : now[r]! * town.scale)));
    near((coins * Town.COIN * 365) / 7, rest, 0.005, 'a year of coins');
  });

  test(`${when}: all money either goes home with the staff or leaves town`, () => {
    for (const policy of [null, ...policies]) {
      const amounts = Dots.amountsUnder(sim, policy);
      const sizes = town.sizes(amounts);
      // Under a policy some providers lose money. Reserves cover it, so more goes out than comes in.
      const losses = -add(amounts.map((x) => Math.min(0, x))) * town.scale;
      assert.ok(policy || losses === 0);
      const ends = sizes.staff + sizes[Town.OUT]!.through;
      near(ends, sizes.total + losses, 0.0001, policy?.id ?? 'today');
    }
  });

  test(`${when}: nobody is in two places at once`, () => {
    const lastSeen = new Map<number, number>();
    for (const t of [...town.trips].sort((a, b) => a.arrive - b.arrive)) {
      if (t.still || t.comes) continue;
      // Trips that no longer fit before New Year are the only ones that may touch.
      if (t.arrive < 363) assert.ok(t.arrive >= (lastSeen.get(t.who) ?? -1), `resident ${t.who}`);
      lastSeen.set(t.who, t.leave);
    }
    const holders = town.jobs.map((j) => j.who).filter((who) => who >= 0);
    assert.equal(new Set(holders).size, holders.length, 'one job each');
    for (const who of holders) assert.ok(residents[who]![0]! >= 20, `resident ${who} is a child`);
  });

  test(`${when}: everyone keeps to the streets`, () => {
    const half = 0.5;
    const onStreet = (x: number, y: number): boolean =>
      Town.PIECES.some(
        ([[x0, y0], [x1, y1]]) =>
          x >= x0 - half - 1e-6 &&
          x <= x1 + half + 1e-6 &&
          y >= y0 - half - 1e-6 &&
          y <= y1 + half + 1e-6,
      );
    for (let d = 70; d < 77; d++)
      for (const { kind, from, to, path } of town.day(d)) {
        if (from === to) continue;
        // The first and last stretch lead from a door to the street. Roads out of town end there.
        for (let k = 2; k < path.line.length - 1; k++) {
          const [p, q] = [path.line[k - 1]!, path.line[k]!];
          for (const s of [0, 0.25, 0.5, 0.75, 1]) {
            const [x, y] = [p[0] + s * (q[0] - p[0]), p[1] + s * (q[1] - p[1])];
            assert.ok(onStreet(x, y), `${kind} from ${from} to ${to} walks over ${x}, ${y}`);
          }
        }
      }
  });

  test(`${when}: every home has a plot of its own`, () => {
    const plots = new Set(town.homes.map((h) => h.at.map((x) => x.toFixed(3)).join()));
    assert.equal(plots.size, homes.length);
    for (const { blocks, sign } of town.groups)
      assert.ok(blocks.includes(sign), 'a neighborhood is named on somebody else\u2019s block');
    for (const { at, block, people } of town.homes) {
      assert.ok(people.length > 0);
      at.forEach((x, axis) => {
        const street = Town.STREETS[block[axis]!]!;
        assert.ok(x > street + 0.5 && x < street + 4.5, `a home at ${at.join()} is off its block`);
      });
    }
  });

  test(`${when}: buildings stand apart, leave the street free and show their money by volume`, () => {
    const perDollar = 2.5e-6;
    for (const policy of [null, ...policies]) {
      const sizes = town.sizes(Dots.amountsUnder(sim, policy));
      const placed: (Solid | string)[][] = [];
      for (const site of town.sites) {
        const solids = Scene.solids(site, sizesToday[site.id]!, sizes[site.id]!);
        const volume = add(solids.map(([x0, y0, x1, y1, z]) => (x1 - x0) * (y1 - y0) * z));
        near(volume, perDollar * sizes[site.id]!.through, 0.002, `${policy?.id} ${site.id}`);
        for (const s of solids) {
          // The two streets along the edges run at 2.5, half a tile to either side.
          assert.ok(s[2] <= 2 || s[3] <= 2, `${site.id} stands on the street`);
          placed.push([site.id, s]);
        }
      }
      placed.forEach(([a, p], k) =>
        placed.slice(0, k).forEach(([b, q]) => {
          const [r, s] = [p as Solid, q as Solid];
          const apart =
            r[0] >= s[2] - 1e-9 ||
            s[0] >= r[2] - 1e-9 ||
            r[1] >= s[3] - 1e-9 ||
            s[1] >= r[3] - 1e-9;
          assert.ok(apart, `${a} and ${b} overlap`);
        }),
      );
    }
  });

  test(`${when}: people on the street are neither at home nor indoors, at any hour`, () => {
    for (let t = 80; t < 82; t += 1 / 24) {
      const seen = new Set<number>();
      for (const { leg, x, y } of town.moving(t)) {
        assert.ok(Number.isFinite(x) && Number.isFinite(y));
        if (leg.trip === undefined || leg.who === undefined) continue;
        if (leg.kind !== 'patient' && leg.kind !== 'ambulance') continue;
        assert.ok(!seen.has(leg.who), `resident ${leg.who} walks twice at ${t}`);
        seen.add(leg.who);
      }
      for (const { patients, staff } of Object.values(town.indoors(t)))
        assert.ok(patients >= 0 && staff >= 0 && patients + staff + seen.size <= 1000);
    }
  });
}
check('today', sim, sim.policies);
check('1999', past, []);

test('a quick clinic stands in the town only when a policy opens it, and gets its share', () => {
  const town = Town.open(sim);
  // Two months, because the clinic sees only a few of these residents in a week.
  const days = Array.from({ length: 60 }, (_, k) => 100 + k);
  const comes = (): Leg[] => days.flatMap((d) => town.day(d)).filter((l) => l.to === Town.CLINIC);
  const now = Dots.amountsUnder(sim);
  town.live(now, null);
  assert.equal(town.sizes(now)[Town.CLINIC]!.through, 0);
  assert.equal(comes().length, 0);

  for (const id of ['quick-clinics', 'simple-at-cost']) {
    const policy = sim.policies.find((p) => p.id === id)!;
    const amounts = Dots.amountsUnder(sim, policy);
    town.live(amounts, policy);
    const { clinics } = policy.visits;
    assert.ok(clinics, id);
    const quick = town.trips.filter(town.isQuick);
    assert.ok(quick.every((t) => /^(primaryVisit|emergency)$/.test(t.id)));
    // Its bills carry a number of their own, after the five places in CARE.
    const bills = quick.flatMap((t) => town.billsOf(t)).filter(([p]) => p === Town.CARE.length);
    const here = clinics.visits * add(bills.map((b) => b[2]));
    near(here, town.sizes(amounts)[Town.CLINIC]!.through, 0.12, id);
    // An extra visit is billed by the clinic alone.
    assert.ok(quick.every((t) => town.billsOf(t, 1).every(([p]) => p === Town.CARE.length)));

    const patients = comes().filter((l) => l.kind === 'patient');
    const expected = (clinics.visits * quick.length * days.length) / 365;
    near(patients.length, expected, 0.25, `${id}, two months`);
    const inside = (hour: number): number =>
      add(days.slice(0, 7).map((d) => town.indoors(d + hour / 24)[Town.CLINIC]!.patients));
    assert.ok(add([9, 10, 11, 12, 13, 14, 15, 16].map(inside)) > 0, 'nobody is ever inside');
    assert.equal(inside(3), 0, 'it is closed at night');
  }
});

type Test = (from: string, to: string, what: string) => boolean;
/** Shares of a year's money into some places, or out of some groups, that are of one kind. */
const sharesOf = (data: Data) => {
  const amounts = Dots.amountsUnder(data);
  const name = (node: number): string => data.nodes[node]![0];
  return (side: 'from' | 'to', paths: string[], test: Test): number => {
    const rows = data.money.flatMap(([from, to, what], r) =>
      within(name(side === 'from' ? from : to), paths)
        ? [{ amount: amounts[r]!, hit: test(name(from), name(to), data.what[what]!) }]
        : [],
    );
    return add(rows.filter((x) => x.hit).map((x) => x.amount)) / add(rows.map((x) => x.amount));
  };
};
const kind =
  (wanted: string): Test =>
  (_, __, what) =>
    what === wanted;
const toMedicaid: Test = (from) => from.startsWith('payer/medicaid');
const between = (x: number, low: number, high: number, claim: string): void =>
  assert.ok(x >= low && x <= high, `"${claim}" does not hold: ${x.toFixed(3)}`);

test('what the page says about its buildings and neighborhoods is true', () => {
  const share = sharesOf(sim);
  const job = ['people/employer'];
  between(share('from', job, kind('taxes')), 0.5, 0.65, 'more than half is taxes');
  const raises = share('from', job, kind('pay replaced by premiums'));
  between(raises, 0.22, 0.31, 'another quarter is raises they never got');
  const uninsured = share('from', ['people/uninsured'], kind('taxes'));
  between(uninsured, 0.5, 1, 'most of the money shown here is taxes');
  const medicaid = share('to', ['provider/longTerm'], toMedicaid);
  between(medicaid, 0.42, 0.5, 'Medicaid pays for almost half of it');
  const generic = share('to', ['provider/drugs'], (_, to) => to === 'provider/drugs/generic');
  between(generic, 0, 0.4, 'most of the money goes to brand-name drugs');
  const surplus = share('from', ['provider/hospital'], (_, to) => to === 'end/owners');
  between(surplus, 0.045, 0.055, 'what is left over is about 5% of revenue');
  const { prices } = sim.town;
  between(prices[1]![0], 2, 2.6, 'more than twice what Medicare pays');
  between(prices[1]![1], 1.28, 1.42, 'about a third more than Medicare does');
  for (const c of [0, 1, 2, 4, 5, 6, 7])
    assert.ok(prices[3]![1] < prices[c]![1], 'Medicaid pays doctors the least');
  const { us, peers } = sim.why.gap;
  between(peers / us, 0.5, 0.6, 'similar countries spend a little over half');
});

test("what the page says about doctors' fees is true", () => {
  const policy = (id: string): Pack['policies'][number] => {
    const found = sim.policies.find((p) => p.id === id);
    assert.ok(found, `the page names a policy that does not exist: ${id}`);
    return found;
  };
  // The buttons of the tour and the rows of the section look policies up by name.
  ['cap200', 'brand-peers', 'quick-clinics', 'cover-uninsured', 'single-payer'].forEach(policy);
  const [measured, trim] = [policy('fees-measured'), policy('fees-trim')];
  between((1000 * measured.change) / sim.total, 0, 0.002, 'the bill hardly moves');
  assert.ok(measured.moved > 5 * measured.change, 'far more money changes hands');
  assert.ok(measured.group === 'fees' && trim.moved === 0, 'only one of them moves money');
  assert.ok(trim.change < 0 && policy('shop-around').change < 0, 'these two save');
  assert.ok(policy('fees-bargain').change > 0, 'private insurers pay more');
  assert.ok(policy('cap200').change < policy('shop-around').change, 'hospital prices matter more');

  const visits = ['primaryVisit', 'specialistVisit', 'mentalVisit'];
  const [today, after] = [Dots.amountsUnder(sim), Dots.amountsUnder(sim, measured)];
  const change = new Map<string, number>();
  sim.money.forEach(([, to], r) => {
    const path = sim.nodes[to]![0];
    if (path.startsWith('provider/'))
      change.set(path, (change.get(path) ?? 0) + after[r]! - today[r]!);
  });
  // In $ millions. Other care may gain a trifle where patients reach their yearly limit sooner.
  for (const [path, x] of change)
    assert.ok(visits.includes(path.split('/')[2]!) ? x > 1000 : x <= 30, `${path}: ${x}`);

  const prices = sim.fees.private.map(([, price]) => price);
  assert.ok(Math.min(...prices) > 1, 'they pay more');
  assert.equal(sim.fees.private.at(-1)![0], 'Procedure');
  assert.equal(prices.at(-1), Math.max(...prices), 'above all for procedures');
});

test('what the page says about 1999 is true', () => {
  const [then, now] = [sharesOf(past), sharesOf(sim)];
  const shift = (id: string) => past.shifts.find((s) => s.id === id)!;
  const ratio = (id: string): number => shift(id).now / shift(id).then;
  const paid = 'out of pocket';

  // The notes on buildings.
  const [hospitals, doctors] = [past.town.prices[1]!, sim.town.prices[1]!];
  between(sim.town.prices[1]![0], 2, 2.6, 'today they pay more than twice as much as Medicare');
  between(hospitals[1], 1.2, 1.3, 'private insurers paid doctors about a quarter more');
  const [hospitalGap, doctorGap] = [doctors[0] - hospitals[0], doctors[1] - hospitals[1]];
  between(doctorGap / hospitalGap, 0, 0.25, 'the gap for doctors has grown far less');
  const cost = past.checks.find((c) => c.label.startsWith('Medicare payments relative'))!;
  between(cost.model, 0.97, 1.06, 'Medicare roughly covered the cost of its patients');
  const nowCost = sim.checks.find((c) => c.label.startsWith('Medicare payments relative'));
  if (nowCost) between(nowCost.model, 0.7, 0.93, 'today it falls short');
  between(ratio('onMedicaid'), 1.85, 2.2, 'it covered half as many people');
  assert.ok(ratio('stays') < 0.85, 'stays were more common than today');
  assert.ok(ratio('stayJob') > 1.8 && ratio('stayMedicare') > 1.2, 'each one cost much less');
  between(shift('generic').then, 0.4, 0.5, 'fewer than half of prescriptions were generic');
  assert.ok(ratio('brand') > 3, 'brand-name drugs cost far less');
  between(then('to', ['provider/drugs'], kind(paid)), 0.3, 0.36, 'a third of all drug costs');
  const nursing: Test = (_, to) => to === 'provider/longTerm/nursing';
  between(then('to', ['provider/longTerm'], nursing), 0.44, 0.5, 'nursing homes took almost half');
  assert.ok(now('to', ['provider/longTerm'], nursing) < 0.35, 'most growth was elsewhere');
  const programs: Test = (_, to) => /^payer\/(medicare|medicaid)/.test(to);
  between(then('from', ['government'], programs), 0.55, 1, 'mostly to Medicare and Medicaid');
  between(then('to', ['provider/other'], kind(paid)), 0.4, 0.7, 'patients pay a large part');

  // The notes on neighborhoods.
  const job = ['people/employer'];
  between(then('from', job, kind('taxes')), 0.5, 0.6, 'more than half of what they paid was taxes');
  const raises = then('from', job, kind('pay replaced by premiums'));
  between(raises, 0.25, 0.32, 'more than a quarter was raises they never got');
  const each = (data: Data): number => {
    const amounts = Dots.amountsUnder(data);
    const from = (n: number): boolean => within(data.nodes[n]![0], job);
    const money = add(data.money.map(([node], r) => (from(node) ? amounts[r]! : 0)));
    return money / add(data.heads.filter(([node]) => from(node)).map((h) => h[1]));
  };
  between(each(sim) / each(past), 1.9, 2.2, 'the total has doubled');
  between(1 / ratio('uninsuredPeople'), 1.8, 2.2, 'about twice as many people as today');
  const medicare = ['people/medicare', 'people/medicareAdvantage'];
  between(then('from', medicare, kind(paid)), 0.3, 0.36, 'a third of what they paid');
  between(now('from', medicare, kind(paid)), 0.18, 0.22, 'today it is a fifth');

  // The tour. Its amounts are computed on the page; these are the words around them.
  const older = [past, sim].map((d) => d.town.residents.filter((r) => r[0]! >= 65).length);
  assert.ok(older[1]! > 1.25 * older[0]!, 'people were younger');
  const growth = 1 - past.perPerson.then / past.perPerson.now;
  between(-past.agesAlone / growth, 0.1, 0.25, 'a small part of the difference');
  between(past.hospital.privatePrices, 0.25, 0.5, 'hospital spending would have grown less');
  between(
    past.hospital.privatePricesLow,
    0.15,
    0.3,
    'less so by the hospital association\u2019s survey',
  );
  between(ratio('family'), 1.7, 2.2, 'insurance took a smaller bite');
  assert.ok(shift('deductible').then < 300, 'deductibles were small');
  assert.ok(shift('counter').then > shift('counter').now + 0.03, 'more was paid at the counter');
});
