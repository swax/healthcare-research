// Runs heavy jobs on separate processor cores.
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { type BigBills, compareBigBills } from './bigbills.ts';
import { compareExchange, type Exchange } from './exchange.ts';
import {
  type Growth,
  growthFrom,
  type Luck,
  type Split,
  splitsUnder,
  type Step,
  takeWays,
  TOGETHER,
  type WayId,
  WAYS,
} from './growth.ts';
import { compareLimits, type Limits } from './limits.ts';
import { type Changes, changesOf, compareOpen, type Open, withRanges } from './open.ts';
import type { Params } from './params.ts';
import { type Job, moveRepairs, runJob, type Variant } from './sensitivity.ts';
import { newStudy } from './study.ts';
import { type EarlierYear, earlierYear } from './then.ts';

interface Size {
  agents: number;
  seed: number;
}
/** What a worker is asked to do. */
interface Task {
  job?: Job;
  past?: Size;
  limits?: Size;
  bigBills?: Size;
  exchange?: Size;
  open?: Size;
  /** Only how much more or less is spent, with all assumptions as bad or as good as they can be. */
  openChanges?: Size & { to?: 'least' | 'most' };
  splits?: Size & { ids: string[] };
  ways?: Size & { ids: WayId[]; luck: Luck };
}
if (!isMainThread) {
  const task = (workerData ?? {}) as Task;
  const { job, past, limits, bigBills, exchange, open, openChanges, splits, ways } = task;
  if (job) parentPort!.postMessage(runJob(job));
  else if (past) parentPort!.postMessage(earlierYear(past));
  else if (limits) parentPort!.postMessage(compareLimits(newStudy(limits)));
  else if (bigBills) parentPort!.postMessage(compareBigBills(newStudy(bigBills)));
  else if (exchange) parentPort!.postMessage(compareExchange(newStudy(exchange)));
  else if (open) parentPort!.postMessage(compareOpen(newStudy(open)));
  else if (openChanges) {
    const { to, ...size } = openChanges;
    const edit = to && ((P: Params): void => moveRepairs(P, to));
    parentPort!.postMessage(changesOf(newStudy({ ...size, edit })));
  } else if (splits) parentPort!.postMessage(splitsUnder(splits, splits.ids));
  else if (ways) parentPort!.postMessage(takeWays(ways, ways.ids, ways.luck));
}

const start = <Answer>(task: Task): Promise<Answer> =>
  new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: task });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', (code) => {
      if (code !== 0) reject(new Error(`worker stopped with code ${code}`));
    });
  });

/**
 * All tasks share these lanes, first come, first served. So whoever asks for several should ask for
 * the longest first. The rest of the machine stays free.
 */
const LANES = Math.max(1, Math.floor((cpus().length * 3) / 4));
const waiting: (() => void)[] = [];
let busy = 0;
async function inWorker<Answer>(task: Task): Promise<Answer> {
  if (busy < LANES) busy++;
  else await new Promise<void>((go) => waiting.push(go));
  try {
    return await start<Answer>(task);
  } finally {
    // Whoever waits longest takes over the lane.
    const next = waiting.shift();
    if (next) next();
    else busy--;
  }
}

/** Simulate 1999 while the rest runs. */
export const runEarlierYear = ({ agents, seed }: Size) =>
  inWorker<EarlierYear>({ past: { agents, seed } });

/** Compare the yearly limits while the rest runs. */
export const runLimits = ({ agents, seed }: Size) => inWorker<Limits>({ limits: { agents, seed } });

/** Try insurance for big bills only while the rest runs. */
export const runBigBills = ({ agents, seed }: Size) =>
  inWorker<BigBills>({ bigBills: { agents, seed } });

/** End insurance through a job while the rest runs. */
export const runExchange = ({ agents, seed }: Size) =>
  inWorker<Exchange>({ exchange: { agents, seed } });

/** Open the market while the rest runs. Only `side` people are asked how far the answers can move. */
export async function runOpen({ agents, seed }: Size, side: number): Promise<Open> {
  const small = { agents: Math.min(agents, side), seed };
  const changes = (to?: 'least' | 'most'): Promise<Changes> =>
    inWorker({ openChanges: { ...small, to } });
  const [open, usual, ...ends] = await Promise.all([
    inWorker<Open>({ open: { agents, seed } }),
    changes(),
    changes('least'),
    changes('most'),
  ]);
  return withRanges(open, usual, ends);
}

export const runJobs = (jobs: Job[]) =>
  Promise.all(jobs.map((job) => inWorker<Variant[]>({ job })));

/**
 * Split the rise since 1999 and try the ways back. Runs that only show how far an answer can move
 * do with `side` people.
 */
export async function runGrowth(full: Size, side: number): Promise<Growth> {
  const small = { ...full, agents: Math.min(full.agents, side) };
  const all = Object.keys(WAYS) as WayId[];
  const take = (size: Size, ids: WayId[], luck: Luck): Promise<Step[][]> =>
    inWorker({ ways: { ...size, ids, luck } });
  const split = (size: Size, ids: string[]): Promise<Split[]> =>
    inWorker({ splits: { ...size, ids } });
  const [expected, [central], least, most, others] = await Promise.all([
    Promise.all(all.map((id) => take(full, [id], 'expected'))),
    split(full, ['central']),
    take(small, all, 'least'),
    take(small, all, 'most'),
    Promise.all(TOGETHER.map((ids) => split(small, ids))),
  ]);
  const taken = all.map((id, w) => [
    id,
    { expected: expected[w]![0], least: least[w], most: most[w] },
  ]);
  return growthFrom(
    central!,
    others.flat(),
    Object.fromEntries(taken) as Record<WayId, Record<Luck, Step[]>>,
  );
}
