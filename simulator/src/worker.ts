// Runs heavy jobs on separate processor cores.
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { type Job, runJob, type Variant } from './sensitivity.ts';
import { type EarlierYear, earlierYear } from './then.ts';

/** What a worker is asked to do. */
interface Task {
  job?: Job;
  past?: { agents: number; seed: number };
}
if (!isMainThread) {
  const { job, past } = (workerData ?? {}) as Task;
  if (job) parentPort!.postMessage(runJob(job));
  else if (past) parentPort!.postMessage(earlierYear(past));
}

const inWorker = <Answer>(task: Task): Promise<Answer> =>
  new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: task });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', (code) => {
      if (code !== 0) reject(new Error(`worker stopped with code ${code}`));
    });
  });

/** Simulate 1999 while the rest runs. */
export const runEarlierYear = ({ agents, seed }: NonNullable<Task['past']>) =>
  inWorker<EarlierYear>({ past: { agents, seed } });

/** Run every job, using at most half the machine. */
export async function runJobs(jobs: Job[]): Promise<Variant[][]> {
  const lanes = Math.max(1, Math.min(jobs.length, Math.floor(cpus().length / 2)));
  const out: Variant[][] = [];
  let next = 0;
  const lane = async (): Promise<void> => {
    for (let k = next++; k < jobs.length; k = next++) out[k] = await inWorker({ job: jobs[k]! });
  };
  await Promise.all(Array.from({ length: lanes }, lane));
  return out;
}
