// The moving-dots map: it must show the same money as the model, and nothing may overlap.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../explorer/dots.js';
import { whatCareIsMadeOf } from '../src/basics.ts';
import type { BigBills } from '../src/bigbills.ts';
import type { Exchange } from '../src/exchange.ts';
import type { Open } from '../src/open.ts';
import type { ClaimsReport } from '../src/claims.ts';
import { pack, type Pack } from '../src/explorer.ts';
import { balances } from '../src/flows.ts';
import type { Germany } from '../src/germany.ts';
import type { Growth } from '../src/growth.ts';
import { whoInsurersWorkFor } from '../src/insurers.ts';
import { leversOf, runLever } from '../src/levers.ts';
import { evidence, loadFilings, loadParams, sources } from '../src/load.ts';
import { privateDollar } from '../src/hospitals.ts';
import { refusals } from '../src/refuse.ts';
import { readReports } from '../src/reported.ts';
import { explainGap, priceExperiments } from '../src/rootcause.ts';
import type { StatesReport } from '../src/states.ts';
import { newStudy } from '../src/study.ts';
import { earlierYear, recordYear, thenAndNow } from '../src/then.ts';
import { buildTown, careUnder } from '../src/town.ts';
import { tracer } from '../src/trace.ts';
import { validate } from '../src/validate.ts';

interface Link {
  from: string;
  to: string;
  amount: number;
}
interface Network {
  links: Map<string, Link>;
  through: Map<string, number>;
}
interface Box {
  id: string;
  col: number;
  x: number;
  y: number;
  w: number;
  h: number;
  fill: number;
  amount: number;
}
interface Plan {
  boxes: Map<string, Box>;
  height: number;
}
interface Dot {
  layer: string;
  stops: number[];
  rows: number[];
  route: string[];
  exit: number[];
  enter: number[];
}
/** The parts of explorer/dots.js used here. It is plain JavaScript, so its shape is stated once. */
interface DotsApi {
  amountsUnder(sim: Pack, policy?: Pack['policies'][number]): number[];
  network(sim: Pack, amounts: number[], open: Set<string>): Network;
  sizes(sim: Pack, amounts: number[]): Map<string, number>;
  layout(o: object): Plan;
  ports(links: Map<string, Link>, boxes: Map<string, Box>): unknown;
  moneyDots(sim: Pack, amounts: number[], size: number): Dot[];
  patientDots(sim: Pack, size: number): Dot[];
  workDots(sim: Pack, size: number): Dot[];
  trace(dots: Dot[], sim: Pack, open: Set<string>, ports: unknown): void;
  position(dot: Dot, time: number, plan: Plan): { x: number; y: number } | null;
  follow(
    sim: Pack,
    amounts: number[],
    id: string,
  ): { payers: [string, number][]; receivers: [string, number][] };
}
const { Dots } = globalThis as unknown as { Dots: DotsApi };

const study = newStudy({ agents: 20000 });
const wanted = ['cap200', 'quick-clinics', 'single-payer', 'cover-uninsured'];
const levers = leversOf(study).filter((l) => wanted.includes(l.policy.id));
const ran = levers.map((l) => runLever(study, l));
const past = earlierYear({ agents: 20000, seed: 1 });
const sim = pack({
  study,
  labor: study.labor,
  levers: ran.map((x) => x.result),
  flows: ran.map((x) => x.flows),
  care: levers.map((l) => careUnder(study.base, l.policy)),
  town: buildTown(study.base, study.labor),
  ranges: Object.fromEntries(wanted.map((id) => [id, { low: 0, high: 0, driver: 'none' }])),
  why: {
    gap: explainGap(study.base, study.labor, 5),
    prices: priceExperiments(study.base),
    dollar: privateDollar(study.base),
  },
  germany: {} as Germany,
  hospitals: readReports(loadParams().markets, loadFilings()),
  claims: {} as ClaimsReport,
  states: {} as StatesReport,
  refuse: refusals(study.base),
  insurers: whoInsurersWorkFor(study.base),
  limits: { designs: [], levels: [] },
  bigBills: {} as BigBills,
  exchange: {} as Exchange,
  open: {} as Open,
  growth: {} as Growth,
  basics: whatCareIsMadeOf(study, loadFilings(), () => []),
  portraits: { someone: tracer(study.base)(77) },
  portraitLabels: [{ id: 'someone', label: 'Someone' }],
  validation: validate(study.base, study.hospitals, study.flows, evidence),
  sources,
  then: { year: 1999, past, compared: thenAndNow(past, recordYear(study)) },
});
const OPEN = new Set([
  'provider/hospital',
  'payer/private',
  'payer/private/united',
  'payer/medicare',
  'payer/medicare/advantage',
  'people/employer',
  'end/insurers',
]);
const scenes = [undefined, ...sim.policies].flatMap((policy) =>
  [new Set<string>(), OPEN].map((open) => ({ policy, open })),
);
const add = (list: Iterable<number>): number => [...list].reduce((s, x) => s + x, 0);
const today = Dots.amountsUnder(sim);
const draw = (amounts: number[], open: Set<string>): { now: Network; plan: Plan } => {
  const now = Dots.network(sim, amounts, open);
  const plan = Dots.layout({
    now,
    today: Dots.network(sim, today, open),
    sizeToday: Dots.sizes(sim, today),
    width: 1180,
    perMillion: 460 / sim.total,
    careLane: true,
  });
  return { now, plan };
};

test('the page holds the same money as the model, today and under each policy', () => {
  [undefined, ...sim.policies].forEach((policy, k) => {
    const flows = policy ? ran[k - 1]!.flows : study.flows;
    if (policy) {
      const { change } = ran[k - 1]!.result;
      assert.equal(
        Math.round(policy.change),
        Math.round(change / 1e9),
        `${policy.id}: rounded twice`,
      );
    }
    const { through } = Dots.network(sim, Dots.amountsUnder(sim, policy), new Set());
    // Losses are negative amounts. The map cannot draw them, so they are left out on both sides.
    for (const b of balances(flows.filter((f) => f.amount > 0))) {
      const model = (b.node.startsWith('people/') || b.node === 'elsewhere' ? b.out : b.in) / 1e6;
      const shown = through.get(b.node) ?? 0;
      // Each route is rounded to $1 million.
      assert.ok(
        Math.abs(shown - model) < 100 + 0.001 * model,
        `${policy?.id ?? 'today'}, ${b.node}: ${shown} shown, ${model} in the model`,
      );
    }
  });
});

test("the earlier year is packed whole, in today's dollars", () => {
  const { then } = sim;
  assert.ok(then);
  assert.ok(Math.abs(then.total - (past.total * then.worth) / 1e6) < 1);
  const received = new Map<string, number>();
  for (const [, to, , amount] of then.money) {
    const place = then.nodes[to]![0].split('/').slice(0, 2).join('/');
    received.set(place, (received.get(place) ?? 0) + amount);
  }
  for (const b of balances(past.flows).filter((n) => /^(provider|end)\//.test(n.node))) {
    const model = (b.in * then.worth) / 1e6;
    const shown = received.get(b.node) ?? 0;
    assert.ok(
      Math.abs(shown - model) < 100 + 0.001 * model,
      `${b.node}: ${shown} shown, ${model} in the model`,
    );
  }
  assert.ok(then.nodes.every(([path, short, long]) => path && short && long));
  assert.ok(!then.nodes.some(([, , long]) => /Advantage|CVS|Elevance/.test(long)));
  assert.equal(
    add(then.heads.map((h) => h[1])),
    past.people.reduce((s, r) => s + Math.round(r.count / 1000), 0),
  );
});

test('every column of the map carries the whole amount', () => {
  for (const { policy, open } of scenes) {
    const { plan } = draw(Dots.amountsUnder(sim, policy), open);
    const columns = [0, 0, 0, 0, 0];
    for (const b of plan.boxes.values()) columns[b.col]! += b.amount;
    const total = columns[0]!;
    // Losses under a policy are covered from reserves, so the last column can hold a bit more.
    columns.forEach((x, c) =>
      assert.ok(
        Math.abs(x - total) < (c === 4 && policy ? 0.01 : 0.0005) * total,
        `${policy?.id ?? 'today'}, column ${c}: ${x} of ${total}`,
      ),
    );
  }
});

test('boxes never overlap, however they are split', () => {
  for (const { policy, open } of scenes) {
    const { plan } = draw(Dots.amountsUnder(sim, policy), open);
    const list = [...plan.boxes.values()].sort((a, b) => a.col - b.col || a.y - b.y);
    list.forEach((b, k) => {
      const above = list[k - 1];
      if (above?.col === b.col)
        assert.ok(b.y >= above.y + above.h - 0.01, `${above.id} covers ${b.id}`);
      assert.ok(b.fill <= b.h + 0.01, b.id);
    });
  }
});

test('money dots go from a household to a final receiver, in the right proportions', () => {
  const size = 2000;
  const { now, plan } = draw(today, new Set());
  const dots = Dots.moneyDots(sim, today, size);
  Dots.trace(dots, sim, new Set(), Dots.ports(now.links, plan.boxes));
  assert.ok(Math.abs(dots.length * size - sim.total) < 2 * size);
  const reached = new Map<string, number>();
  for (const d of dots) {
    assert.match(d.route[0]!, /^(people\/|elsewhere)/);
    const last = d.route.at(-1)!;
    assert.match(last, /^end\//);
    reached.set(last, (reached.get(last) ?? 0) + size);
  }
  // Rounding happens in every box on the way, so allow a handful of dots.
  for (const [id, amount] of reached)
    assert.ok(Math.abs(amount - now.through.get(id)!) < 8 * size, id);
});

test('dots of every kind stay on the map', () => {
  const kinds = {
    money: Dots.moneyDots(sim, today, 5000),
    patients: Dots.patientDots(sim, 25),
    work: Dots.workDots(sim, 25),
  };
  for (const [kind, dots] of Object.entries(kinds)) {
    assert.ok(dots.length > 100, `${kind}: ${dots.length} dots`);
    const { plan } = draw(today, OPEN);
    const links = new Map<string, Link>();
    // Patients and work have no money of their own: draw their links as wide as one dot each.
    Dots.trace(dots, sim, OPEN, { get: () => ({ a0: 0, a1: 9, b0: 0, b1: 9 }) });
    assert.equal(links.size, 0);
    let seen = 0;
    for (const d of dots)
      for (let time = 0; time < 1; time += 0.13) {
        const p = Dots.position(d, time, plan);
        if (!p) continue; // arrived early, waiting out of sight
        seen += 1;
        assert.ok(
          p.x >= -0.01 && p.x <= 1180.01 && p.y >= 0 && p.y <= plan.height,
          `${kind} at ${p.x}, ${p.y}`,
        );
      }
    assert.ok(seen > dots.length, kind);
  }
});

test('following money through a box finds all of it at both ends', () => {
  for (const id of ['provider/hospital', 'payer/private', 'payer/medicare/advantage']) {
    const amount = Dots.sizes(sim, today).get(id)!;
    const { payers, receivers } = Dots.follow(sim, today, id);
    for (const list of [payers, receivers])
      assert.ok(Math.abs(add(list.map((x) => x[1])) - amount) < 0.005 * amount, id);
    assert.ok(payers.every(([x]) => x.startsWith('people/') || x === 'elsewhere'));
    assert.ok(receivers.every(([x]) => x.startsWith('end/')));
  }
});
