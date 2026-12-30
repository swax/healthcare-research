// Packs the results for the page in explorer/, which shows them as a town and as a map.
//
// The page needs every route money takes, today and under each policy, plus which patients use
// which services and where people work. Each route is stored once. A policy lists only the
// amounts it changes, which keeps the file small enough to open from disk. The earlier year is a
// country of its own, with its own list of routes and all amounts in today's dollars.
import {
  type Basics,
  CLOCK,
  JOBS,
  PACES,
  PARTS,
  PURPOSES,
  ROLES,
  ROOMS,
  WATCHED,
} from './basics.ts';
import type { BigBills } from './bigbills.ts';
import {
  clinicDay,
  type ClinicDay,
  type Clinician,
  CLINICIANS,
  type Job,
  jobCost,
  slotsPerDay,
  visitPrices,
} from './clinic.ts';
import type { ClaimsReport } from './claims.ts';
import type { Exchange } from './exchange.ts';
import type { Filing, Filings } from './filings.ts';
import type { OverTime } from './follow.ts';
import { type Flow, countPeople, type PeopleRow, providerPath } from './flows.ts';
import { type Germany, KINDS, KNEE_LINES, LINES, SPENT_ON } from './germany.ts';
import type { Growth } from './growth.ts';
import { type Insurers, PLANS } from './insurers.ts';
import { labelOf } from './labels.ts';
import type { LeverResult, Study } from './levers.ts';
import type { Limits } from './limits.ts';
import { evidence, overTime } from './load.ts';
import type { Open } from './open.ts';
import type { Params } from './params.ts';
import { type Judged, onRecord, type Raises } from './raises.ts';
import type { Refusals } from './refuse.ts';
import type { Reported } from './reported.ts';
import type { Why } from './rootcause.ts';
import type { Range } from './sensitivity.ts';
import type { StatesReport } from './states.ts';
import { INCOME_BANDS, spendAt } from './simulate.ts';
import type { EarlierYear, ThenAndNow } from './then.ts';
import { type CareChange, repriced, type Town } from './town.ts';
import type { Trace } from './trace.ts';
import { COVERAGES, PAYERS, SECTORS } from './types.ts';
import type { Check, Validation } from './validate.ts';
import { sectorWeights } from './year.ts';

const M = 1e6;

interface Source {
  title: string;
  url: string;
}
interface LaborFile {
  sectors: Record<string, Record<string, { jobs: number }>>;
}

export interface Parts {
  study: Study;
  labor: unknown;
  levers: LeverResult[];
  /** The money network under each lever, and its effect on visits, in the same order. */
  flows: Flow[][];
  care: CareChange[];
  town: Town;
  ranges: Record<string, Range>;
  why: Why;
  germany: Germany;
  hospitals: Reported;
  claims: ClaimsReport;
  states: StatesReport;
  refuse: Refusals;
  insurers: Insurers;
  limits: Limits;
  bigBills: BigBills;
  exchange: Exchange;
  open: Open;
  growth: Growth;
  basics: Basics;
  portraits: Record<string, Trace>;
  portraitLabels: readonly { id: string; label: string }[];
  validation: Validation;
  sources: unknown;
  /** The earlier year, in dollars of that year, and how it compares with today. */
  then?: { year: number; past: EarlierYear; compared: ThenAndNow };
}

/** [from, to, what, $ millions, 1 if copied from the national accounts] */
type MoneyRow = [number, number, number, number, 0 | 1];
/** [people, service, millions of visits or prescriptions, $ millions of care at Medicare prices] */
type CareRow = [number, number, number, number];
/** [kind of worker, workplace, thousands of jobs] */
type WorkRow = [number, number, number];

export interface Pack {
  year: number;
  agents: number;
  total: number;
  nodes: [path: string, short: string, long: string][];
  what: string[];
  money: MoneyRow[];
  care: CareRow[];
  work: WorkRow[];
  /** [people, thousands of people] */
  heads: [number, number][];
  policies: PackedPolicy[];
  town: Town;
  /** How doctors' fees are set: published facts, and private prices where Medicare pays 1. */
  fees: { facts: Record<string, number>; private: [label: string, price: number][] };
  clinic: ClinicPack;
  /** With published facts on whether private prices make up for other payers. */
  why: Why & { facts: Record<string, number[]> };
  /** The same care in Germany, the names of its parts, and published facts on work there. */
  germany: Germany & {
    names: Record<'kinds' | 'lines' | 'kneeLines' | 'spentOn', Record<string, string>>;
    facts: Record<string, number[]>;
  };
  /** What real hospitals report, in groups, and what insurance claims show about their prices. */
  hospitals: Pick<Reported, 'comparisons'> & { claims: ClaimsReport };
  /** What moves first, prices or costs, with published facts on the same question. */
  overTime: Pick<OverTime, 'years' | 'prices' | 'money' | 'costs' | 'timing' | 'fuller'> & {
    facts: Record<string, number[]>;
  };
  /** Published cases in which sellers agreed on prices, and what competition does to drug prices. */
  market: Record<string, number[]>;
  /** Where nobody can say no to a price, and what happened where somebody could. */
  refuse: Refusals & { facts: Record<string, number[]> };
  /** What private insurers keep, who picks them, and published facts on what they earn from. */
  insurers: Insurers & { names: typeof PLANS; facts: Record<string, number[]> };
  /** What patients pay if their yearly limit follows income, with published facts on ways to say no. */
  limits: Limits & { facts: Record<string, number[]> };
  /** Insurance for big bills only, with published facts on plans of that kind. */
  bigBills: BigBills & { facts: Record<string, number[]> };
  /** No insurance through a job, with published facts on exchanges. */
  exchange: Exchange & { facts: Record<string, number[]> };
  /** No contracts with hospitals, no state lines, no insurance through a job, with published facts. */
  open: Open & { facts: Record<string, number[]> };
  /** Why spending grew since the earlier year and what would bring it back, with published facts. */
  growth: Growth & { facts: Record<string, number[]> };
  /** What care is made of, the names of its parts, and published facts on doing it with less. */
  basics: Basics & {
    names: Record<
      'parts' | 'purposes' | 'roles' | 'jobs' | 'workdays' | 'clock' | 'paces',
      Record<string, string>
    >;
    /** Rooms and machines: name, and what their use is counted in. */
    rooms: Record<string, readonly [name: string, unit: string]>;
    facts: Record<string, number[]>;
  };
  /** States with and without a permit for new hospitals, and taxes on hospitals. */
  states: StatesReport & { facts: Record<string, number[]> };
  /** What was behind Medicaid's raises. The programs on record are listed by state. */
  raises: Pick<
    Raises,
    'medicaid' | 'medicare' | 'times' | 'beside' | 'kinds' | 'money' | 'states'
  > & {
    known: { raises: number; money: number; byState: Record<string, Judged & { money: number }> };
  };
  portraits: unknown[];
  checks: Check[];
  closure: Validation['closure'];
  sources: Record<string, Source>;
  then?: PackedYear;
}

/** All the page needs to let readers run a quick clinic, in $. */
interface ClinicPack {
  /** Quick visits that fit in a day, and how many the page starts with. */
  slots: number;
  usual: number;
  daysOpen: number;
  /** Yearly pay of whoever sees the patients. */
  pay: Record<Clinician, number>;
  /** What a day costs, by who sees the patients. */
  days: Record<Clinician, ClinicDay>;
  /** Added cost per visit. Billing falls away for patients who pay cash. */
  supplies: number;
  billing: number;
  /** What each payer pays for the visit to the doctor that a quick visit replaces. */
  prices: ReturnType<typeof visitPrices>;
  /** Cost of a kind of care with every slot taken and on a usual day. */
  jobs: [label: string, full: number, usual: number][];
  /** Published facts about simple care, and what others expect these policies to save, in %. */
  facts: Record<string, number[]>;
}

/** The earlier year. All amounts are in today's dollars. */
export interface PackedYear
  extends
    Pick<Pack, 'year' | 'total' | 'nodes' | 'what' | 'money' | 'heads' | 'town' | 'checks'>,
    Omit<ThenAndNow, 'checks'> {}

interface PackedPolicy {
  id: string;
  label: string;
  group: string;
  basis: string;
  plain: string;
  /** $ billions per year. */
  change: number;
  low: number;
  high: number;
  driver: string;
  /** $ billions that providers no longer need for the same care. */
  saved: number;
  /** Change in the care people get, why, and the same if sellers follow their pay. Shares. */
  care: number;
  careWhy: string;
  careOffered: number;
  /** $ billions that go from some kinds of care to others. */
  moved: number;
  hospitalMargin: number;
  /** Change in hospitals losing over 5% a year: expected, low, high. */
  atRisk: number[];
  /** Money rows that change, flattened: row, $ millions, row, $ millions... */
  patch: number[];
  visits: CareChange;
}

const round = (x: number, digits: number): number => Number(x.toPrecision(digits));

/** What hospitals report, for readers who look up their own. Nothing in it is estimated. */
export interface HospitalPack {
  areas: string[];
  /** Areas from this position on are rural. */
  rural: number;
  /**
   * What private plans pay the hospitals of each state, multiple of Medicare. Maryland is missing
   * because RAND leaves it out.
   */
  prices: Record<string, number>;
  /** Income of all hospitals and what they spent, $ millions. */
  all: { income: number; spending: number };
  hospitals: HospitalRow[];
}
/**
 * Beds, stays a year, days per stay, traditional Medicare's share of all days, Medicaid's share of
 * all charges. Then $ millions: income, spending and care that nobody paid for. Money is 0 where
 * the accounts cannot be used.
 */
type HospitalRow = [
  name: string,
  city: string,
  area: number,
  owner: Filing['owner'],
  kind: Filing['kind'],
  beds: number,
  stays: number,
  days: number,
  medicare: number,
  medicaid: number,
  income: number,
  spending: number,
  unpaid: number,
];

export function packHospitals({ areas, hospitals }: Filings, P: Params['markets']): HospitalPack {
  const rows = hospitals.map((f): HospitalRow => {
    const income = f.revenue > 0 ? round(f.revenue + f.otherIncome, 4) : 0;
    const spending = f.revenue > 0 ? round(f.spending, 4) : 0;
    return [
      ...([f.name, f.city, f.area, f.owner, f.kind, f.beds, f.stays, f.stayDays] as const),
      ...([f.medicareDays, f.medicaid, income, spending, round(f.unpaid, 3)] as const),
    ];
  });
  const prices = Object.entries(P.privatePriceByState).filter(([state]) => state !== 'MD');
  return {
    areas: areas.map((a) => a.name),
    rural: areas.findIndex((a) => a.rural),
    prices: Object.fromEntries(prices.map(([state, x]) => [state, x / 100])),
    all: {
      income: Math.round(rows.reduce((s, r) => s + r[10], 0)),
      spending: Math.round(rows.reduce((s, r) => s + r[11], 0)),
    },
    hospitals: rows,
  };
}

/**
 * RAND's price and owner of every hospital, in the order of `packHospitals`. RAND does not allow
 * posting them, so they go into a file of their own that never leaves this machine. The price is 0
 * where claims show none, the owner empty for a hospital on its own. Hospitals not listed get a 0.
 */
export const packClaims = ({ hospitals }: Filings): ([price: number, owner: string] | 0)[] =>
  hospitals.map(({ claim }) => (claim ? [claim.price ?? 0, claim.system ?? ''] : 0));

/** Hands out a number to each distinct string. */
class Index {
  readonly list: string[] = [];
  #at = new Map<string, number>();
  of(key: string): number {
    let k = this.#at.get(key);
    if (k === undefined) {
      this.#at.set(key, (k = this.list.length));
      this.list.push(key);
    }
    return k;
  }
}

const KIND_OF_WORK: Record<string, string> = {
  physicians: 'end/doctors',
  nurses: 'end/nurses',
  otherClinical: 'end/caregivers',
  aides: 'end/caregivers',
  admin: 'end/office',
  otherStaff: 'end/support',
};

/**
 * One row per route that money takes, with the amounts of the first list. `changes` gives the
 * rows that another list changes, flattened: row, $ millions, row, $ millions...
 */
function moneyRows(
  lists: Flow[][],
  nodes: Index,
  what: Index,
  worth = 1,
): { money: MoneyRow[]; changes: (list: number) => number[] } {
  const rows = new Index();
  const routes: Omit<Flow, 'amount'>[] = [];
  const key = (f: Flow): string => `${f.from}|${f.to}|${f.what}|${f.copied ?? ''}`;
  const amounts = lists.map((list) => {
    const out = new Map<number, number>();
    for (const f of list) {
      const r = rows.of(key(f));
      routes[r] = f;
      out.set(r, Math.round((f.amount * worth) / M));
    }
    return out;
  });
  const keep = routes.map((_, r) => amounts.some((a) => (a.get(r) ?? 0) !== 0));
  const position = new Map<number, number>();
  const money: MoneyRow[] = [];
  // Neighbours in the file are neighbours on the map, which keeps dot counts even.
  const order = routes.map((_, r) => r).filter((r) => keep[r]);
  order.sort((a, b) => (key(routes[a] as Flow) < key(routes[b] as Flow) ? -1 : 1));
  for (const r of order) {
    const f = routes[r]!;
    position.set(r, money.length);
    money.push([
      nodes.of(f.from),
      nodes.of(f.to),
      what.of(f.what),
      amounts[0]!.get(r) ?? 0,
      f.copied ? 1 : 0,
    ]);
  }
  return {
    money,
    changes: (list) =>
      order.flatMap((r) => {
        const amount = amounts[list]!.get(r) ?? 0;
        return amount === (amounts[0]!.get(r) ?? 0) ? [] : [position.get(r)!, amount];
      }),
  };
}

/** Who is covered by what: thousands of people. */
const headRows = (people: PeopleRow[], nodes: Index): Pack['heads'] =>
  people.map((r) => [
    nodes.of(`people/${COVERAGES[r.coverage]}/${r.band}`),
    Math.round(r.count / 1000),
  ]);

const DOCTOR_CARE: Record<string, string> = {
  mentalVisit: 'Mental-health visit',
  primaryVisit: 'Primary-care visit',
  specialistVisit: 'Specialist visit',
  tests: 'Scan or lab test',
  procedures: 'Procedure',
};
const feeFacts = (study: Study): Pack['fees'] => ({
  facts: Object.fromEntries(Object.entries(evidence.fees).map(([id, x]) => [id, x.v[0]!])),
  private: Object.entries(DOCTOR_CARE).map(([id, label]) => [
    label,
    study.base.world.items.find((x) => x.id === id)!.ratio,
  ]),
});

function clinicPack(study: Study): ClinicPack {
  const P = study.base.world.params;
  const { dayInUse, daysOpen, jobs, supplies, billing } = P.clinic;
  const { quickClinics, widerRoles } = evidence.levers;
  return {
    slots: slotsPerDay(P),
    usual: slotsPerDay(P) * dayInUse,
    daysOpen,
    pay: { doctor: P.clinic.payDoctor, nurse: P.clinic.payNurse, assistant: P.clinic.payAssistant },
    days: Object.fromEntries(CLINICIANS.map((who) => [who, clinicDay(P, who)])) as Record<
      Clinician,
      ClinicDay
    >,
    supplies,
    billing,
    prices: visitPrices(P),
    jobs: (Object.keys(jobs) as Job[]).map((job) => [
      jobs[job].label,
      jobCost(P, job, 1),
      jobCost(P, job, dayInUse),
    ]),
    facts: Object.fromEntries(
      Object.entries({ ...evidence.simple, quickClinics, widerRoles }).map(([id, x]) => [id, x.v]),
    ),
  };
}

const checkRows = (checks: Check[]): Check[] =>
  checks.map((c) => ({ ...c, model: round(c.model, 4), gap: round(c.gap, 2) }));

function packYear({ year, past, compared }: NonNullable<Parts['then']>): PackedYear {
  const nodes = new Index();
  const what = new Index();
  const { worth, checks, ...rest } = compared;
  const { money } = moneyRows([past.flows], nodes, what, worth);
  return {
    year,
    worth,
    total: Math.round((past.total * worth) / M),
    ...rest,
    checks: checkRows(checks),
    town: repriced(past.town, worth),
    what: what.list,
    money,
    heads: headRows(past.people, nodes),
    nodes: withParents(nodes).map((path) => [path, ...labelOf(path, year)]),
  };
}

export function pack(parts: Parts): Pack {
  const { study, levers, ranges, validation } = parts;
  const { base } = study;
  const nodes = new Index();
  const what = new Index();
  const { money, changes } = moneyRows([study.flows, ...parts.flows], nodes, what);
  const policies = levers.map(
    (l, x): PackedPolicy => ({
      id: l.id,
      label: l.label,
      group: l.group,
      basis: l.basis,
      plain: l.plain,
      // Enough digits that rounding again on the page gives the same whole billions as the report.
      change: round(l.change / 1e9, 7),
      low: round(ranges[l.id]!.low / 1e9, 7),
      high: round(ranges[l.id]!.high / 1e9, 7),
      driver: ranges[l.id]!.driver,
      saved: round(l.saved / 1e9, 7),
      care: round(l.care, 4),
      careWhy: l.careWhy,
      careOffered: round(l.careOffered, 4),
      moved: round(l.moved / 1e9, 3),
      hospitalMargin: round(l.hospitals.margin, 3),
      atRisk: [l.hospitals.atRisk, ...l.hospitals.atRiskRange],
      patch: changes(x + 1),
      visits: parts.care[x]!,
    }),
  );

  return {
    year: 2023,
    agents: base.world.pop.n,
    total: Math.round(base.accounts.total / M),
    what: what.list,
    money,
    care: careRows(study, nodes),
    work: workRows(study, parts.labor, nodes),
    heads: headRows(countPeople(base), nodes),
    policies,
    town: parts.town,
    fees: feeFacts(study),
    clinic: clinicPack(study),
    why: {
      ...parts.why,
      facts: facts(evidence.shortfall),
    },
    germany: {
      ...parts.germany,
      names: { kinds: KINDS, lines: LINES, kneeLines: KNEE_LINES, spentOn: SPENT_ON },
      facts: facts(evidence.germany),
    },
    hospitals: { comparisons: parts.hospitals.comparisons, claims: parts.claims },
    overTime: {
      years: overTime.years,
      prices: overTime.prices,
      money: overTime.money,
      costs: overTime.costs,
      timing: overTime.timing,
      fuller: overTime.fuller,
      facts: facts(evidence.overTime),
    },
    market: facts(evidence.market),
    refuse: { ...parts.refuse, facts: facts(evidence.refuse) },
    insurers: { ...parts.insurers, names: PLANS, facts: facts(evidence.insurers) },
    limits: { ...parts.limits, facts: facts(evidence.limits) },
    bigBills: { ...parts.bigBills, facts: facts(evidence.bigBills) },
    exchange: { ...parts.exchange, facts: facts(evidence.exchange) },
    open: { ...parts.open, facts: facts(evidence.open) },
    growth: { ...parts.growth, facts: facts(evidence.growth) },
    basics: {
      ...parts.basics,
      names: {
        parts: PARTS,
        purposes: PURPOSES,
        roles: ROLES,
        jobs: JOBS,
        workdays: WATCHED,
        clock: CLOCK,
        paces: PACES,
      },
      rooms: ROOMS,
      facts: facts(evidence.basics),
    },
    states: { ...parts.states, facts: facts(evidence.states) },
    raises: raisesPack(overTime.raises, base.world.params.states.programs),
    portraits: parts.portraitLabels.map(({ id, label }) => {
      const t = parts.portraits[id]!;
      const { age, sex, conditions, income, poverty, coverage, plan, total, outOfPocket } = t;
      return {
        id,
        label,
        ...{ age, sex, conditions, income, poverty, coverage, plan, total, outOfPocket },
        lines: t.lines.map((x) => [
          x.label,
          x.count,
          x.medicare === undefined ? null : Math.round(x.medicare),
          Math.round(x.paid),
          Math.round(x.by['Out of pocket'] ?? 0),
        ]),
        prices: t.samePerson.map((x) => [x.payer, Math.round(x.amount)]),
      };
    }),
    checks: checkRows(validation.checks),
    closure: validation.closure
      .filter((r) => Math.max(r.actual, r.model) >= 30)
      .map((r) => ({ ...r, model: round(r.model, 4), actual: round(r.actual, 4) })),
    // Notes about the model itself have no page of their own to link to.
    sources: Object.fromEntries(
      Object.entries(parts.sources as Record<string, Source>).filter(([, s]) =>
        s.url.startsWith('https:'),
      ),
    ),
    nodes: withParents(nodes).map((path) => [path, ...labelOf(path)]),
    ...(parts.then ? { then: packYear(parts.then) } : {}),
  };
}

function raisesPack(
  { medicaid, medicare, times, beside, kinds, money, states }: Raises,
  programs: Params['states']['programs'],
): Pack['raises'] {
  const known = onRecord(overTime.raises, programs);
  return { medicaid, medicare, times, beside, kinds, money, states, known };
}

const facts = (list: Record<string, { v: number[] }>): Record<string, number[]> =>
  Object.fromEntries(Object.entries(list).map(([id, x]) => [id, x.v]));

/** Every box in use, plus the larger boxes they sit in. Existing numbers do not change. */
function withParents(nodes: Index): string[] {
  for (const path of [...nodes.list]) {
    const steps = path.split('/');
    for (let d = 2; d < steps.length; d++) nodes.of(steps.slice(0, d).join('/'));
  }
  return nodes.list;
}

/** Who uses which service. */
function careRows(study: Study, nodes: Index): CareRow[] {
  const { world, outcome, calibration } = study.base;
  const { items } = world;
  const K = items.length;
  const S = SECTORS.length;
  const B = INCOME_BANDS.length;
  const { split } = sectorWeights(items, calibration);
  const out: CareRow[] = [];
  for (let c = 0; c < COVERAGES.length; c++)
    for (const item of items) {
      const events = outcome.events[c * K + item.index]!;
      if (events === 0) continue;
      const value = outcome.value[c * K + item.index]!;
      // Visits are not recorded by income, so they follow the money spent on the service.
      const spent = Array.from({ length: B }, (_, b) => {
        let sum = 0;
        for (let q = 0; q < PAYERS.length; q++)
          sum += outcome.spend[spendAt(world, c, b, item.index, q)]!;
        return sum;
      });
      const all = spent.reduce((s, x) => s + x, 0);
      for (let s = 0; s < S; s++) {
        const share = split[(c * K + item.index) * S + s]!;
        if (share === 0) continue;
        const to = providerPath(SECTORS[s]!, item);
        for (let b = 0; b < B; b++) {
          const part = (share * spent[b]!) / all;
          if (!(part > 0)) continue;
          out.push([
            nodes.of(`people/${COVERAGES[c]}/${b}`),
            nodes.of(to),
            round((events * part) / M, 3),
            round((value * part) / M, 3),
          ]);
        }
      }
    }
  return out;
}

/** Who works where. Employees only: doctors who own their practice are not in wage surveys. */
function workRows(study: Study, laborFile: unknown, nodes: Index): WorkRow[] {
  const { sectors } = laborFile as LaborFile;
  const out = new Map<string, number>();
  const add = (from: string, to: string, jobs: number): void => {
    if (jobs > 0) out.set(`${from}|${to}`, (out.get(`${from}|${to}`) ?? 0) + jobs);
  };
  for (const sector of SECTORS)
    for (const [group, end] of Object.entries(KIND_OF_WORK))
      add(end, providerPath(sector), sectors[sector]?.[group]?.jobs ?? 0);
  add('end/drugCompanies', 'provider/drugs', sectors.drugMakers!.total!.jobs);
  // Insurance staff, spread over private insurers by what they spend on running costs.
  const running = study.flows.filter(
    (f) =>
      f.to === 'end/insurers/running' && /^payer\/(private|medicare\/advantage)\//.test(f.from),
  );
  const total = running.reduce((s, f) => s + f.amount, 0);
  for (const f of running)
    add('end/insurers/running', f.from, (sectors.healthInsurers!.total!.jobs * f.amount) / total);
  return [...out].map(([route, jobs]) => {
    const [from, to] = route.split('|') as [string, string];
    return [nodes.of(from), nodes.of(to), round(jobs / 1000, 4)];
  });
}
