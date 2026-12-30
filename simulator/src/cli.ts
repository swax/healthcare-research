// Command line entry point. Run `npm run sim` to see the commands.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { calibrate, targetsFor } from './accounts.ts';
import { type Basics, whatCareIsMadeOf } from './basics.ts';
import { compareBigBills } from './bigbills.ts';
import { type ClaimsReport, readClaims } from './claims.ts';
import { compareExchange } from './exchange.ts';
import { pack, packClaims, packHospitals } from './explorer.ts';
import { balances, type Flow } from './flows.ts';
import { compareGermany, type Germany } from './germany.ts';
import { worksAgainst } from './growth.ts';
import { privateDollar } from './hospitals.ts';
import { whoInsurersWorkFor } from './insurers.ts';
import {
  allLevers,
  BIG_MARKET,
  LEAN_MARKET,
  type LeverResult,
  leversOf,
  ONE_PRICE,
  OPEN_MARKET,
  REPAIRED,
  SAY_NO,
  type Study,
} from './levers.ts';
import { compareLimits } from './limits.ts';
import {
  changedIn1999,
  comparing1999,
  evidence,
  hasClaims,
  labor,
  loadFilings,
  loadParams,
  nhe,
  openings,
  overTime,
  raw,
  sources,
} from './load.ts';
import { listParams } from './params.ts';
import * as print from './print.ts';
import { refusals } from './refuse.ts';
import { type Reported, readReports } from './reported.ts';
import { explainGap, priceExperiments, type Why } from './rootcause.ts';
import { type Job, type Range, rangesFrom, STRUCTURAL, type Structural } from './sensitivity.ts';
import { compareStates, type StatesReport } from './states.ts';
import { before, FULL, newStudy, THEN, YEAR } from './study.ts';
import { recordYear, thenAndNow } from './then.ts';
import { buildTown, type CareChange } from './town.ts';
import { findPortrait, type Portrait, PORTRAITS, tracer } from './trace.ts';
import { perPersonByCoverage, validate } from './validate.ts';
import {
  runBigBills,
  runEarlierYear,
  runExchange,
  runGrowth,
  runJobs,
  runLimits,
  runOpen,
} from './worker.ts';
import { buildWorld } from './world.ts';

const RESULTS = new URL('../results/', import.meta.url);

const HELP = `Usage: npm run sim -- <command> [--agents N] [--seed N]

  today       where the money comes from and who ends up with it
  validate    how well the simulated country matches the real one
  why         why the US pays more: the gap split by price and by income
  germany     the same care in Germany: what it costs, how much work is in it, and who pays what
  hospitals   what real hospitals report about their costs, profits and prices, and which moves first
  refuse      where nobody can say no to a price: patients at their limit, emergencies, sole sellers
  insurers    who private insurers work for: what they keep of each kind of plan, and what moves it
  limits      what patients pay, and keep of a saving, if their yearly limit follows income
  bigbills    insurance for big bills only: what it saves, who pays, and at which price it works
  exchange    no insurance through a job: what it costs, who pays more, and which rules it needs
  open        any hospital in any state, and no insurance through a job: what it costs, and for whom
  basics      what care is made of: minutes, things and rooms, and what the same care could do without
  states      states that require a permit for a new hospital beside the others, and Medicaid's raises
  then        ${THEN} beside today: how much care, at what price, and who paid
  growth      what made spending grow since ${THEN}, and what it would take to get back
  levers      53 policies: savings, winners, losers and uncertainty
  trace [who] one simulated person's year (${PORTRAITS.map((p) => p.id).join(', ')}, or a number)
  calibrate   recompute the correction factors for the full population
  all         everything above, saved to simulator/results/ and to the page in simulator/explorer/

One simulated person stands for 1,000 real ones by default (${FULL.toLocaleString('en-US')} people).`;

interface Options {
  agents: number;
  seed: number;
  rest: string[];
}

function parse(argv: string[]): Options {
  const out: Options = { agents: FULL, seed: 1, rest: [] };
  for (let k = 0; k < argv.length; k++) {
    const arg = argv[k]!;
    if (arg === '--agents' || arg === '--seed') {
      const value = Number(argv[++k]);
      if (!Number.isInteger(value) || value < (arg === '--agents' ? 5000 : 0))
        throw new Error(
          `${arg} needs a whole number${arg === '--agents' ? ' of at least 5000' : ''}`,
        );
      out[arg === '--agents' ? 'agents' : 'seed'] = value;
    } else out.rest.push(arg);
  }
  return out;
}

const save = (name: string, data: unknown): void => {
  mkdirSync(RESULTS, { recursive: true });
  writeFileSync(
    new URL(name, RESULTS),
    typeof data === 'string' ? data : `${JSON.stringify(data, tidy, 1)}\n`,
  );
};
/** Keep result files readable and stable: six significant digits is plenty. */
const tidy = (_: string, x: unknown): unknown =>
  typeof x === 'number' && !Number.isInteger(x) ? Number(x.toPrecision(6)) : x;

const today = (s: Study): print.Today => ({
  total: s.base.accounts.total,
  people: s.base.world.pop.n * s.base.world.pop.weight,
  nodes: balances(s.flows),
  byCoverage: perPersonByCoverage(s.base),
});

const hospitals = (): Reported => readReports(loadParams().markets, loadFilings());

/** Results that need RAND's file. Without it, what they were when it was last at hand. */
function fromClaims<T>(name: string, find: () => T): T {
  if (hasClaims) return find();
  console.log(
    `RAND's prices by hospital are not on this machine, so results/${name}.json stays as it is, averages by state are used elsewhere, and results differ a little. See simulator/scripts/derive-rand.ts.`,
  );
  return JSON.parse(readFileSync(new URL(`${name}.json`, RESULTS), 'utf8')) as T;
}
/** What insurance claims show. */
const claims = (): ClaimsReport =>
  fromClaims('claims', () => readClaims(loadParams().markets, loadFilings()));
/** States with and without a permit for new hospitals. */
const states = (): StatesReport =>
  fromClaims('states', () => compareStates(loadParams(), loadFilings(), openings));

const why = (base: Study['base']): Why => ({
  gap: explainGap(base, labor),
  prices: priceExperiments(base),
  dollar: privateDollar(base),
});

const germany = ({ base }: Study): Germany => compareGermany(base, labor, loadFilings());

const basics = (study: Study): Basics =>
  whatCareIsMadeOf(study, loadFilings(), (s) => leversOf(s).filter((l) => l.group === 'lean'));

/** Split the levers into groups of similar size, to run side by side. */
const parts = (count: number): string[][] => {
  const ids = allLevers(loadParams(), 1).map((l) => l.policy.id);
  return Array.from({ length: count }, (_, k) => ids.filter((_, x) => x % count === k));
};

/** Side runs use fewer people. Their job is to measure differences, not levels. */
const SIDE_AGENTS = 100000;

/** Every lever at full size, and how the answers move when assumptions change. */
async function runLevers(o: Options): Promise<{
  results: LeverResult[];
  flows: Flow[][];
  care: CareChange[];
  ranges: Record<string, Range>;
}> {
  const { agents, seed } = o;
  const size = Math.min(agents, SIDE_AGENTS);
  const full = parts(6).map((only): Job => ({ agents, seed, only, flows: true }));
  const jobs: Job[] = [
    ...full,
    ...parts(4).map((only): Job => ({ agents: size, seed, knobs: true, only })),
    { agents: size, seed: seed + 1 },
    { agents: size, seed: seed + 2 },
    ...(['least', 'most'] as const).map(
      (repairs): Job => ({
        agents: size,
        seed,
        repairs,
        only: [REPAIRED, SAY_NO, BIG_MARKET, LEAN_MARKET, ONE_PRICE, OPEN_MARKET],
      }),
    ),
    ...(Object.keys(STRUCTURAL) as Structural[]).flatMap((key) =>
      ([0, 1] as const).map(
        (side): Job => ({
          agents: size,
          seed,
          structural: { key, side },
          only: STRUCTURAL[key].levers,
        }),
      ),
    ),
  ];
  const done = await runJobs(jobs);
  const order = parts(1)[0]!;
  const ran = done
    .slice(0, full.length)
    .flatMap(([v]) =>
      v!.results.map((result, k) => ({ result, flows: v!.flows![k]!, care: v!.care![k]! })),
    )
    .sort((a, b) => order.indexOf(a.result.id) - order.indexOf(b.result.id));
  const results = ran.map((x) => x.result);
  return {
    results,
    flows: ran.map((x) => x.flows),
    care: ran.map((x) => x.care),
    ranges: rangesFrom(results, done.slice(full.length).flat()),
  };
}

async function main(): Promise<void> {
  const [command, ...argv] = process.argv.slice(2);
  const o = parse(argv);
  const started = Date.now();
  switch (command) {
    case 'today':
      return print.today(today(newStudy(o)));
    case 'validate': {
      const s = newStudy(o);
      return print.validation(validate(s.base, s.hospitals, s.flows, evidence));
    }
    case 'why': {
      const s = newStudy(o);
      return print.why(why(s.base));
    }
    case 'germany':
      return print.germany(germany(newStudy(o)));
    case 'hospitals':
      return print.hospitals(hospitals(), claims(), overTime);
    case 'refuse':
      return print.refuse(refusals(newStudy(o).base));
    case 'insurers':
      return print.insurers(whoInsurersWorkFor(newStudy(o).base), {
        ...evidence.facts,
        ...evidence.insurers,
      });
    case 'limits':
      return print.limits(compareLimits(newStudy(o)));
    case 'bigbills':
      return print.bigBills(compareBigBills(newStudy(o)), evidence.bigBills);
    case 'exchange':
      return print.exchange(compareExchange(newStudy(o)));
    case 'open':
      return print.open(await runOpen(o, SIDE_AGENTS), evidence.open);
    case 'basics':
      return print.basics(basics(newStudy(o)));
    case 'states':
      return print.states(states(), overTime.raises, loadParams().states.programs);
    case 'then': {
      const running = runEarlierYear(o);
      const now = recordYear(newStudy(o));
      return print.then(thenAndNow(await running, now));
    }
    case 'growth':
      return print.growth(await runGrowth(o, SIDE_AGENTS));
    case 'levers': {
      const { results, ranges } = await runLevers(o);
      return print.levers(results, ranges, evidence);
    }
    case 'trace': {
      const s = newStudy(o);
      const who = o.rest[0] ?? 'worker';
      const known = PORTRAITS.find((p) => p.id === who);
      const person = known ? findPortrait(s.base, known.id) : Number(who);
      if (!Number.isInteger(person) || person < 0 || person >= s.base.world.pop.n)
        throw new Error(`no such person: ${who}`);
      return print.trace(tracer(s.base)(person));
    }
    case 'calibrate': {
      for (const [year, file] of [
        [YEAR, 'calibration.json'],
        [THEN, 'calibration-1999.json'],
      ] as const) {
        const { agents, seed } = year === YEAR ? o : before(o);
        const factors = calibrate(
          buildWorld(loadParams(year), loadFilings(), { agents, seed }),
          targetsFor(nhe, year),
        );
        const rounded = JSON.parse(
          JSON.stringify(factors, (_, x: unknown) =>
            typeof x === 'number' ? Number(x.toFixed(5)) : x,
          ),
        ) as unknown;
        writeFileSync(
          new URL(`../data/${file}`, import.meta.url),
          `${JSON.stringify({ agents, seed, factors: rounded }, null, 2)}\n`,
        );
        console.log(`\n${year}`);
        print.calibration(factors);
      }
      return;
    }
    case 'all': {
      // The longest first, so that none is left over at the end.
      const running = Promise.all([
        runOpen(o, SIDE_AGENTS),
        runBigBills(o),
        runExchange(o),
        runLimits(o),
        runLevers(o),
        runGrowth(o, SIDE_AGENTS),
        runEarlierYear(o),
      ]);
      const s = newStudy(o);
      const own = {
        today: today(s),
        validation: validate(s.base, s.hospitals, s.flows, evidence),
        why: why(s.base),
        germany: germany(s),
        hospitals: hospitals(),
        claims: claims(),
        states: states(),
        basics: basics(s),
        refuse: refusals(s.base),
        insurers: whoInsurersWorkFor(s.base),
        portraits: Object.fromEntries(
          PORTRAITS.map((p) => [p.id, tracer(s.base)(findPortrait(s.base, p.id as Portrait))]),
        ),
      };
      const record = recordYear(s);
      const [open, bigBills, exchange, limits, ran, split, past] = await running;
      const { results: levers, flows, care, ranges } = ran;
      const growth = { ...split, against: worksAgainst(split.perPerson.now, levers) };
      const compared = thenAndNow(past, record);
      const everything = {
        ...own,
        limits,
        bigBills,
        exchange,
        open,
        growth,
        levers,
        ranges,
        then: compared,
      };
      for (const [name, data] of Object.entries(everything)) save(`${name}.json`, data);
      save(
        'REPORT.md',
        print.report({
          ...everything,
          overTime,
          programs: loadParams().states.programs,
          evidence,
          calibration: s.base.calibration,
        }),
      );
      save(
        'PARAMETERS.md',
        print.parameters(listParams(raw), sources, changedIn1999(), comparing1999()),
      );
      const page = pack({
        ...everything,
        study: s,
        labor,
        flows,
        care,
        town: buildTown(s.base, labor),
        portraitLabels: PORTRAITS,
        sources,
        then: { year: THEN, past, compared },
      });
      const forPage = (name: string, code: string): void =>
        writeFileSync(
          new URL(`../explorer/${name}`, import.meta.url),
          `// Generated by \`npm run sim -- all\`. Do not edit by hand.\n${code};\n`,
        );
      forPage('data.js', `globalThis.SIM = ${JSON.stringify(page, tidy)}`);
      const reports = JSON.stringify(packHospitals(loadFilings(), loadParams().markets));
      forPage('hospitals.js', `globalThis.HOSPITALS = ${reports.replaceAll('],[', '],\n[')}`);
      if (hasClaims)
        forPage(
          'rand.js',
          `// Not to be posted online.\nglobalThis.RAND = ${JSON.stringify(packClaims(loadFilings()))}`,
        );
      console.log(
        `Saved to simulator/results/ and simulator/explorer/ in ${Math.round((Date.now() - started) / 1000)} s.`,
      );
      return;
    }
    default:
      console.log(HELP);
      if (command !== undefined && command !== 'help') process.exitCode = 1;
  }
}

await main();
