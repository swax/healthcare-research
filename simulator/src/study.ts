// Loads the parameters, builds a simulated country and opens it for questions. Every command
// and test starts here.
import { type Calibration } from './year.ts';
import { targetsFor } from './accounts.ts';
import { openStudy, type Study } from './levers.ts';
import { laborIn, loadFilings, loadParams, nhe, savedCalibration, type Year } from './load.ts';
import type { Params } from './params.ts';
import { buildWorld } from './world.ts';

/** Today is 2023, the last year with complete data. */
export const YEAR = 2023;
/** The year to compare it with. */
export const THEN = 1999;
/** One simulated person per 1,000 residents. */
export const FULL = 338000;
const FULL_THEN = 279000;

/** Settings for 1999 that give a simulated person the same weight as today. */
export const before = <T extends { agents: number }>(o: T): T & { year: Year } => ({
  ...o,
  agents: Math.round((o.agents * FULL_THEN) / FULL),
  year: THEN,
});

export interface StudyOptions {
  year?: Year;
  agents?: number;
  seed?: number;
  /** Change parameters before anything is built. */
  edit?: (P: Params) => void;
}

export function newStudy({
  year = YEAR,
  agents = year === YEAR ? FULL : FULL_THEN,
  seed = 1,
  edit,
}: StudyOptions = {}): Study {
  const P = loadParams(year);
  edit?.(P);
  const world = buildWorld(P, loadFilings(), { agents, seed });
  // Saved factors only fit the exact run they came from.
  const saved = savedCalibration(year);
  const fits = !edit && saved.agents === agents && saved.seed === seed;
  return openStudy(
    world,
    targetsFor(nhe, year),
    laborIn(year),
    fits ? (saved.factors as Calibration) : undefined,
  );
}

/** Read private doctor prices as higher or lower than assumed. The money stays the same. */
export function scalePhysicianMultiple(P: Params, times: number): void {
  const services = P.care.services as unknown as Record<string, { side: string; ratio: number }>;
  for (const s of Object.values(services)) if (s.side === 'physician') s.ratio *= times;
}

/** Set one hospital-price reading for every hospital service. The money stays the same. */
export function setHospitalMultiple(P: Params, multiple: number): void {
  const times = multiple / P.markets.bargaining.hospitalMultiple;
  const services = P.care.services as unknown as Record<string, { side: string; ratio: number }>;
  for (const s of Object.values(services)) if (s.side === 'hospital') s.ratio *= times;
  P.care.birth.ratio *= times;
  P.care.newborn.ratio *= times;
  P.markets.bargaining.hospitalMultiple = multiple;
}
