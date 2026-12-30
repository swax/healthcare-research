// Reads the parameter and target files. This is the only module that touches them; everything else
// receives plain objects, so the model itself can also run in a browser.
import { existsSync, readFileSync } from 'node:fs';
import people from '../params/people.json' with { type: 'json' };
import coverage from '../params/coverage.json' with { type: 'json' };
import care from '../params/care.json' with { type: 'json' };
import markets from '../params/markets.json' with { type: 'json' };
import finance from '../params/finance.json' with { type: 'json' };
import peers from '../params/peers.json' with { type: 'json' };
import levers from '../params/levers.json' with { type: 'json' };
import clinic from '../params/clinic.json' with { type: 'json' };
import states from '../params/states.json' with { type: 'json' };
import basics from '../params/basics.json' with { type: 'json' };
import germany from '../params/germany.json' with { type: 'json' };
import year1999 from '../params/1999.json' with { type: 'json' };
import evidence from '../params/evidence.json' with { type: 'json' };
import sources from '../params/sources.json' with { type: 'json' };
import nhe from '../data/nhe.json' with { type: 'json' };
import labor from '../data/labor.json' with { type: 'json' };
import hospitals from '../data/hospitals.json' with { type: 'json' };
import followed from '../data/over-time.json' with { type: 'json' };
import openings from '../data/openings.json' with { type: 'json' };
import recipes from '../data/recipes.json' with { type: 'json' };
import calibrationNow from '../data/calibration.json' with { type: 'json' };
import calibrationThen from '../data/calibration-1999.json' with { type: 'json' };
import type { Claim, Filing, Filings } from './filings.ts';
import type { OverTime, Round } from './follow.ts';
import type { Raises } from './raises.ts';
import { listParams, overlay, type Params, type ParamRow, unwrap } from './params.ts';

/** The two years that can be simulated. */
export type Year = 1999 | 2023;

/** Parameter files exactly as written, with sources and confidence labels. */
export const raw = {
  people,
  coverage,
  care,
  markets,
  finance,
  peers,
  levers,
  clinic,
  states,
  basics,
  germany,
};
/** What was different in 1999, and how to compare it with today. */
export { year1999 };

/** `recipes` is what Medicare's own lists count for a service: minutes, supplies and machines. */
export { evidence, sources, nhe, labor, openings, recipes };

/**
 * What happened to hospitals from 2015 to 2024 after extra money or extra costs, what was behind the
 * extra money, and how much care each round of RAND's claims covers: hospitals with a price, then
 * $ millions paid and what Medicare would have paid. Saved by `npm run sim:derive:over-time`.
 */
export const overTime = followed as unknown as OverTime & {
  raises: Raises;
  claims: Record<Round, { hospitals: number; paid: number; medicare: number }>;
};

/** Plain values, ready for the model. A fresh copy each time, so callers may edit it. */
export function loadParams(year: Year = 2023): Params {
  return unwrap(structuredClone(year === 1999 ? overlay(raw, year1999.changes) : raw));
}

/** The inputs that were different in 1999, as they were then. */
export function changedIn1999(): ParamRow[] {
  const changed = new Set(listParams(year1999.changes).map((r) => r.path));
  return listParams(overlay(raw, year1999.changes)).filter((r) => changed.has(r.path));
}

/** What is needed to compare 1999 with today, and is no input to either year. */
export const comparing1999 = (): ParamRow[] =>
  listParams({ ...year1999, _about: undefined, changes: undefined });

type Cell = string | number | null;
/** Rows of a table as objects. Empty cells are left out. */
const named = (columns: string[][], rows: Cell[][]): Record<string, Cell>[] =>
  rows.map((row) =>
    Object.fromEntries(columns.map(([name], k) => [name!, row[k]!]).filter(([, x]) => x !== null)),
  );

/**
 * Prices and owners by hospital from RAND, if `npm run sim:derive:rand` has put them on this
 * machine. RAND does not allow passing them on, so they are not in the repository.
 */
function readClaims(): Map<string, Claim> {
  const file = new URL('../data/rand.json', import.meta.url);
  if (!existsSync(file)) return new Map();
  const { columns, systems, hospitals } = JSON.parse(readFileSync(file, 'utf8')) as {
    columns: string[][];
    systems: string[];
    hospitals: Cell[][];
  };
  return new Map(
    named(columns, hospitals).map(({ id, system, ...rest }) => [
      id as string,
      { ...rest, system: systems[system as number] } as Claim,
    ]),
  );
}
const claims = readClaims();
/** Whether real prices and owners are known, hospital by hospital. */
export const hasClaims = claims.size > 0;

/**
 * The real hospitals and the areas they serve, from their reports for 2023, with what RAND found in
 * insurance claims. `{ claims: false }` leaves that out.
 */
export function loadFilings(use: { claims: boolean } = { claims: true }): Filings {
  const rows = named(hospitals.columns, hospitals.hospitals) as unknown as Filing[];
  if (use.claims)
    for (const f of rows) {
      const claim = claims.get(f.id);
      if (claim) f.claim = claim;
    }
  return {
    areas: hospitals.areas.map(([code, name]) => ({
      code: code!,
      name: name!,
      rural: code!.includes(' '),
    })),
    hospitals: rows,
  };
}

/** Correction factors saved by `npm run sim -- calibrate`. */
export const savedCalibration = (year: Year): typeof calibrationNow =>
  year === 1999 ? (calibrationThen as unknown as typeof calibrationNow) : calibrationNow;

type Jobs = Record<string, Record<string, { jobs: number; wages: number }>>;
/** Health jobs and pay. For 1999, today's survey scaled back by sector and by kind of worker. */
export function laborIn(year: Year): {
  sectors: Jobs;
  places?: Jobs;
  pay?: Record<string, number>;
} {
  const sectors = labor.sectors as Jobs;
  if (year !== 1999) return { sectors, places: labor.places as Jobs, pay: labor.pay };
  const jobs = year1999.jobs.v as Record<string, number>;
  const pay = year1999.pay.v as Record<string, number>;
  const back = Object.entries(sectors).map(([sector, kinds]) => [
    sector,
    Object.fromEntries(
      Object.entries(kinds).map(([kind, x]) => [
        kind,
        { jobs: x.jobs * jobs[sector]!, wages: x.wages * jobs[sector]! * pay[kind]! },
      ]),
    ),
  ]);
  return { sectors: Object.fromEntries(back) as Jobs };
}
