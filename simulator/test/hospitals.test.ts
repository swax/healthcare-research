// The real hospitals: are their reports read well, are they set into the simulated country as
// described, and is what the page says about them true? Look-ups read the page's own data file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../explorer/hospitals.js';
import '../explorer/lookup.js';
import { type ClaimsReport, readClaims } from '../src/claims.ts';
import { type HospitalPack, packHospitals } from '../src/explorer.ts';
import { BOOKS, stateOf, workloads } from '../src/filings.ts';
import { hospitalsUnder } from '../src/hospitals.ts';
import { evidence, hasClaims, loadFilings, loadParams, nhe, raw } from '../src/load.ts';
import { buildMarkets, type MarketMap } from '../src/markets.ts';
import { TODAY } from '../src/policy.ts';
import { averagePrice, buildPrices, hospitalPrices, pricesToday } from '../src/prices.ts';
import { type Comparison, type Group, readReports } from '../src/reported.ts';
import { simulate } from '../src/simulate.ts';
import { newStudy } from '../src/study.ts';

const P = loadParams();
const M = P.markets;
const filings = loadFilings();
const { areas, hospitals } = filings;
const work = workloads(M, hospitals);
const SEEDS = [1, 2, 3];
const build = (from: typeof filings): MarketMap[] =>
  SEEDS.map((seed) => buildMarkets(M, from, P.people.population, seed));
/** With owners told from names and prices from averages by state, as on a machine without RAND's file. */
const plain = build(loadFilings({ claims: false }));
const maps = build(filings);
const reported = readReports(M, filings);

const file = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
/** What insurance claims show, as saved with the results. */
const claims = JSON.parse(file('results/claims.json')) as ClaimsReport;
const withClaims = {
  skip: hasClaims ? false : "RAND's prices by hospital are not on this machine",
};

const sum = <T>(list: readonly T[], f: (x: T) => number): number =>
  list.reduce((s, x) => s + f(x), 0);
const near = (a: number, b: number, share: number, what: string): void =>
  assert.ok(Math.abs(a - b) <= share * Math.abs(b), `${what}: ${a} is not within ${share} of ${b}`);

test('every report is complete, and together they are most of the hospital sector', () => {
  const states = new Set(Object.keys(M.privatePriceByState));
  assert.equal(new Set(hospitals.map((f) => f.id)).size, hospitals.length);
  for (const f of hospitals) {
    assert.ok(f.name && f.beds > 0 && f.stays > 0, f.id);
    assert.ok(states.has(stateOf(f)), `${f.id}: ${f.city}`);
    assert.ok(areas[f.area], `${f.id} has no area`);
    assert.ok(f.medicareStays <= 1 && f.medicaid <= 1 && f.outpatient <= 1, f.id);
    assert.ok(f.stays <= 366 * f.beds, `${f.id} has more stays than days in its beds`);
  }
  for (const [k, area] of areas.entries())
    assert.ok(
      hospitals.some((f) => f.area === k),
      `${area.name} has no hospital`,
    );
  // The national accounts add veterans' and military hospitals, which file no reports.
  const { total, va, dod } = nhe.matrix[2023].hospital;
  near(
    sum(hospitals, (f) => f.revenue),
    total - va - dod,
    0.05,
    'income from patients',
  );
});

test('all care is shared out between payers, and little is known only by guess', () => {
  hospitals.forEach((f, k) => {
    const { units, care, margin } = work[k]!;
    // What is left after public programs is split between private plans and small programs later.
    const shared = sum(
      BOOKS.filter((b) => b !== 'other'),
      (b) => care[b],
    );
    assert.ok(units > 0, f.name);
    near(shared, units, 1e-9, f.name);
    for (const b of BOOKS) assert.ok(care[b] >= 0, `${f.name}: ${b}`);
    assert.ok(margin === undefined || Math.abs(margin) <= 0.5, f.name);
  });
  const known = work.filter((w) => w.cost !== undefined && w.margin !== undefined);
  assert.ok(sum(known, (w) => w.units) > 0.8 * sum(work, (w) => w.units));
});

test('every hospital of an area belongs to one system, and shares add up', () => {
  for (const { markets, hospitals: list } of [...maps, ...plain]) {
    assert.equal(list.length, hospitals.length);
    for (const m of markets) {
      const { name } = areas[m.id]!;
      near(
        sum(m.systems, (s) => s.share),
        1,
        1e-9,
        name,
      );
      near(
        sum(m.hospitals, (h) => h.share),
        1,
        1e-9,
        name,
      );
      for (const h of m.hospitals) assert.equal(h.filing.area, m.id);
      for (const s of m.systems)
        near(
          sum(
            m.hospitals.filter((h) => h.system.id === s.id),
            (h) => h.share,
          ),
          s.share,
          1e-9,
          name,
        );
    }
  }
});

/** In each area, hospitals with the same key must be in one system. */
const together = (map: MarketMap, key: (h: MarketMap['hospitals'][number]) => string): void => {
  const seen = new Map<string, number>();
  for (const h of map.hospitals) {
    const group = `${h.market} ${key(h)}`;
    const known = seen.get(group) ?? h.system.id;
    assert.equal(h.system.id, known, `${h.filing.name} left its group`);
    seen.set(group, known);
  }
};
const dominated = ({ markets }: MarketMap): number => {
  const metros = markets.filter((m) => !m.rural);
  return metros.filter((m) => m.systems.some((s) => s.share >= 0.5)).length / metros.length;
};

test('without a list of owners, hospitals with one name negotiate together', () => {
  for (const map of plain) {
    assert.ok(!map.ownersKnown);
    together(map, (h) => String(h.filing.family));
    near(dominated(map), M.dominantSystem, 0.01, 'dominated metro areas');
  }
});

test('with the list, real owners negotiate together', withClaims, () => {
  for (const map of maps) {
    assert.ok(map.ownersKnown);
    together(map, ({ filing: { claim, id } }) => claim?.system ?? id);
    const size = Map.groupBy(map.hospitals, (h) => h.system.id);
    for (const h of map.hospitals)
      if (h.filing.claim && !h.filing.claim.system)
        assert.equal(size.get(h.system.id)!.length, 1, `${h.filing.name} stands alone`);
    // Nothing is set to hit this figure. KFF finds the same with a list of its own.
    near(dominated(map), evidence.facts.metrosDominantSystem.v[0]!, 0.05, 'dominated metro areas');
  }
});

test('private prices follow what claims show for every state', () => {
  const level = M.privatePriceByState as Record<string, number>;
  for (const map of [plain[0]!, maps[0]!]) {
    const prices = pricesToday(M, map, SEEDS[0]!);
    near(averagePrice(M, map, hospitalPrices(M, map, SEEDS[0]!)), 1, 1e-9, 'national average');
    // Only differences between states are taken from claims, so each is compared with the others.
    const states = [...Map.groupBy(map.hospitals, (h) => stateOf(h.filing))].map(
      ([state, list]) => {
        const people = (h: (typeof list)[number]): number =>
          map.markets[h.market]!.population * h.share;
        const paid = sum(list, (h) => people(h) * prices[h.id]!);
        return { state, ratio: paid / sum(list, people) / level[state]! };
      },
    );
    const middle = states.map((s) => s.ratio).sort((a, b) => a - b)[Math.floor(states.length / 2)]!;
    // Prices of single hospitals do not add up to the state's average exactly.
    for (const { state, ratio } of states)
      near(ratio, middle, map.ownersKnown ? 0.12 : 1e-9, state);
  }
});

test('a price from claims counts fully if it is trusted fully', withClaims, () => {
  const [map] = maps;
  const sure = { ...M, claims: { trust: 1, enough: 0 } };
  const prices = pricesToday(sure, map!, 1);
  const ratios = map!.hospitals.flatMap(({ id, filing: { claim } }) =>
    claim?.price === undefined ? [] : [prices[id]! / claim.price],
  );
  assert.equal(ratios.length, claims.hospitals);
  for (const r of ratios) near(r, ratios[0]!, 1e-9, 'price against claims');
});

test('splitting up large systems lowers prices, and never raises one', () => {
  for (const map of [plain[0]!, maps[0]!]) {
    const today = hospitalPrices(M, map, 1);
    const split = hospitalPrices(M, map, 1, (t) => ({ ...t, share: Math.min(t.share, 0.3) }));
    assert.ok(split.every((x, k) => x <= today[k]! + 1e-12));
    assert.ok(averagePrice(M, map, split) < 0.99);
  }
});

const fifths = claims.fifths;
const [cheapest, , middle, , dearest] = fifths;

test('what sets a hospital apart in the model is what sets it apart in claims', () => {
  const { local, cost, kept, smallRural } = claims.used;
  const B = M.bargaining;
  near(B.costSlope, cost.change, 0.1, 'price with cost');
  near(B.marginSlope, kept.change, 0.1, 'price with what is kept');
  near(B.smallRural, smallRural.change, 0.1, 'small rural hospitals');
  // Published studies find a stronger effect of market share than these prices do.
  const { lo, hi } = raw.markets.bargaining.concentrationSlope;
  assert.ok(B.concentrationSlope > local.change && lo < local.change && hi > local.change);
  // How much of the differences in claims the hospitals' own books show, group by group.
  const agree =
    Math.log(dearest!.books / cheapest!.books) / Math.log(dearest!.price / cheapest!.price);
  const { trust } = raw.markets.claims;
  assert.ok(agree > trust.v && agree < trust.hi, `${agree}`);
});

test('hospitals in the model spend extra income the way real ones do', () => {
  const F = raw.finance.hospital;
  const [books] = reported.extraSpent;
  const [nonprofit, forProfit] = claims.spent.map(({ change, give }) => ({
    low: 10 * (change - give),
    high: 10 * (change + give),
  }));
  const { v, lo, hi } = F.costFollowsRevenue;
  assert.ok(v > books!.low && v < books!.high, `nonprofit, by their books: ${v}`);
  assert.ok(v > nonprofit!.low && v < nonprofit!.high, `nonprofit, by claims: ${v}`);
  assert.ok(lo <= nonprofit!.low && hi > books!.high, 'the range covers both');
  const other = F.forProfitCostFollowsRevenue.v;
  assert.ok(other > forProfit!.low && other < forProfit!.high, `for-profit: ${other}`);
});

test('people who get insurance keep going to the same hospitals', () => {
  const { base, hospitals: before } = newStudy({ agents: 20000 });
  const { world, calibration } = base;
  const policy = { ...TODAY, coverUninsured: true };
  const prices = buildPrices(M, world.map, policy, 1.13, world.seed);
  const after = hospitalsUnder(base, before, simulate(world, policy, calibration), prices, policy);
  const part = (list: typeof before.books, test: (k: number) => boolean): number =>
    sum(
      list.filter((_, k) => test(k)),
      (b) => b.units,
    ) / sum(list, (b) => b.units);
  // The tenth of all hospitals with the most unpaid care.
  const uninsured = (k: number): number =>
    before.books[k]!.hospital.care.uninsured / before.books[k]!.hospital.units;
  const line = before.books.map((_, k) => uninsured(k)).sort((a, b) => b - a)[450]!;
  const [was, is] = [before, after].map((r) => part(r.books, (k) => uninsured(k) >= line));
  assert.ok(is! >= was!, `their share of care fell from ${was} to ${is}`);
});

const groups = (id: Comparison['id']): Group[] =>
  reported.comparisons.find((c) => c.id === id)!.groups;

test('groups of hospitals leave nobody out', () => {
  const owner = groups('owner');
  const all = owner.at(-1)!;
  assert.equal(
    sum(owner.slice(0, -1), (g) => g.hospitals),
    all.hospitals,
  );
  assert.ok(all.hospitals > 0.99 * hospitals.length);
  const general = sum(owner.slice(0, 3), (g) => g.hospitals);
  for (const id of ['medicaid', 'medicare', 'beds', 'teaching'] as const)
    assert.equal(
      sum(groups(id), (g) => g.hospitals),
      general,
      id,
    );
});

test('what the page says about real hospitals is true', () => {
  const ends = (id: Comparison['id']): [Group, Group] => [groups(id)[0]!, groups(id).at(-1)!];
  // "Hospitals with many Medicare patients keep as much as others."
  const [fewSeniors, manySeniors] = ends('medicare');
  assert.ok(manySeniors.kept >= fewSeniors.kept);
  // "Hospitals with many Medicaid patients do not."
  const [fewPoor, manyPoor] = ends('medicaid');
  assert.ok(manyPoor.kept < fewPoor.kept / 2);
  // "Those with a large share of the local beds keep more."
  const [small, large] = ends('local');
  assert.ok(large.kept > 2 * small.kept);
  // "For-profit hospitals do, and so do those that private plans pay the most."
  const [nonprofit, forProfit] = groups('owner');
  assert.ok(forProfit!.kept > 2 * nonprofit!.kept && dearest!.kept > nonprofit!.kept);
});

test('what the page says about private prices is true', () => {
  assert.equal(
    sum(fifths, (g) => g.hospitals),
    fifths.length * cheapest!.hospitals,
  );
  // "The most expensive fifth gets more than twice as much for the same care as the cheapest."
  assert.ok(dearest!.price > 2 * cheapest!.price);
  // "It keeps more of its money, but it does not treat more poor patients, and it is not rated
  // better than hospitals in the middle."
  assert.ok(dearest!.kept > cheapest!.kept + 0.05);
  assert.ok(dearest!.medicaid < cheapest!.medicaid);
  assert.ok(dearest!.good < middle!.good + 0.02);
  // "Hospitals whose owner has less than 10% of the local stays still get ... times the Medicare
  // price", which is close to the average.
  const [few] = claims.byShare;
  assert.ok(few!.hospitals > 400 && few!.price > 2.2 && few!.price < claims.byShare.at(-1)!.price);
  // "What tells the most about a price is who owns the hospital."
  const { sisters, ...others } = claims.follows;
  assert.ok(sisters > 0.6 && sisters > 2 * Math.max(...Object.values(others)));
  // "In insurance claims the difference is between nothing and ..." for each percentage point.
  const rises = claims.readings.map((r) => r.public.change / 10);
  assert.ok(Math.min(...rises) > 0 && Math.min(...rises) < 0.001);
  assert.ok(Math.max(...rises) < 0.005);
  // The Congressional Budget Office finds something in between with older claims.
  const [cbo] = evidence.shortfall.perPoint.v;
  assert.ok(cbo! > Math.min(...rises) && cbo! < Math.max(...rises));
  // "Hospitals with many Medicaid and uninsured patients are not paid more at all."
  assert.ok(claims.readings.every((r) => r.poor.change < 0));
});

test('what claims show is up to date', withClaims, () => {
  const now = JSON.stringify(readClaims(M, filings), (_, x: unknown) =>
    typeof x === 'number' && !Number.isInteger(x) ? Number(x.toPrecision(6)) : x,
  );
  assert.deepEqual(claims, JSON.parse(now));
});

test("RAND's prices by hospital stay on this machine", () => {
  const ignored = readFileSync(new URL('../../.gitignore', import.meta.url), 'utf8').split(/\r?\n/);
  assert.ok(ignored.includes('simulator/data/rand.json'));
  assert.ok(ignored.includes('simulator/explorer/rand.js'));
  // The page looks for the file itself, and only where it was built.
  assert.ok(!file('explorer/index.html').includes('rand.js'));
  // Saved results are about groups: no list in them is long enough to be one of hospitals.
  const lists = (x: unknown): unknown[][] =>
    typeof x !== 'object' || x === null
      ? []
      : [...(Array.isArray(x) ? [x as unknown[]] : []), ...Object.values(x).flatMap(lists)];
  for (const list of lists(claims)) assert.ok(list.length <= 5);
});

test('the reports leave the average private price open, as the text says', () => {
  const { middle, readings } = reported.privatePrice;
  const { hospitalMultiple } = raw.markets.bargaining;
  assert.ok(middle > hospitalMultiple.lo && middle < hospitalMultiple.hi);
  assert.ok(Math.min(...readings.map((r) => r.low)) < 1.9);
  assert.ok(Math.max(...readings.map((r) => r.high)) > 2.4);
});

/** The parts of explorer/lookup.js used here. It is plain JavaScript. */
interface Shown {
  name: string;
  city: string;
  beds: number;
  medicare: number;
  medicaid: number;
}
interface LookupApi {
  areas: { name: string; beds: number; hospitals: Shown[] }[];
  find(query: string): { area: { name: string }; hospital?: Shown }[];
  windows(h: Shown): Record<'medicare' | 'medicaid' | 'others', number>;
}
const { HOSPITALS: page, Lookup } = globalThis as unknown as {
  HOSPITALS: HospitalPack;
  Lookup: LookupApi;
};

test('the page shows every hospital as it was filed, and nothing the model made up', () => {
  assert.deepEqual(page, JSON.parse(JSON.stringify(packHospitals(filings, M))));
  assert.equal(page.hospitals.length, hospitals.length);
  assert.ok(!('MD' in page.prices));
  const shown = Lookup.areas.flatMap((a) => a.hospitals);
  assert.equal(shown.length, hospitals.length);
  assert.ok(Lookup.areas.every((a) => a.beds === sum(a.hospitals, (h) => h.beds)));
  for (const h of shown) {
    const lit = Lookup.windows(h);
    assert.ok(Math.min(...Object.values(lit)) >= 0, h.name);
    assert.equal(
      sum(Object.values(lit), (x) => x),
      Math.max(1, Math.round(h.beds / 10)),
    );
  }
});

test('people find their hospital however they spell it', () => {
  const first = (query: string): string => {
    const [hit] = Lookup.find(query);
    assert.ok(hit, `nothing found for "${query}"`);
    return hit.hospital?.name ?? hit.area.name;
  };
  assert.equal(first('tulsa'), 'Tulsa, OK');
  assert.equal(first('mayo clinic rochester'), 'Mayo Clinic Hospital Rochester');
  assert.equal(first('Massachusetts General'), 'Massachusetts General Hospital');
  assert.equal(first('st. louis'), first('Saint Louis'));
  for (const f of hospitals.filter((_, k) => k % 97 === 0)) {
    const hits = Lookup.find(`${f.name} ${f.city}`);
    assert.ok(
      hits.some((x) => x.hospital?.name === f.name),
      `${f.name}, ${f.city}`,
    );
  }
  assert.deepEqual(Lookup.find('x'), []);
  assert.deepEqual(Lookup.find('no such hospital anywhere'), []);
});
