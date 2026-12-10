import { env } from './env';
import { notifyWrappedReady, slackConfigured } from './slack';
import { store } from './store';
import { buildWrapped, type WrappedData } from './wrapped';

const JOB_TTL_SECONDS = 60 * 60;
/**
 * A pending job older than this was killed with its function invocation. Builds
 * are budgeted well under the function cap (see BUILD_BUDGET_MS), so anything
 * still pending after a few minutes is dead and safe to replace.
 */
const STALE_JOB_MS = 3 * 60 * 1000;
const LATEST_PREFIX = 'htw:latest:';
const JOB_PREFIX = 'htw:job:';

export interface WrappedJob {
  id: string;
  year: number;
  tokenHash: string;
  status: 'pending' | 'done' | 'error';
  createdAt: number;
  error?: string;
  wrapped?: WrappedData;
}

export interface JobLookup {
  job: WrappedJob;
  canNotify: boolean;
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Buffer.from(digest).toString('hex').slice(0, 32);
}

function latestKey(tokenHash: string, year: number): string {
  return `${LATEST_PREFIX}${tokenHash}:${year}`;
}

function jobKey(id: string): string {
  return `${JOB_PREFIX}${id}`;
}

async function readJob(id: string | null): Promise<WrappedJob | null> {
  if (!id) return null;
  const raw = await store.get(jobKey(id));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as WrappedJob;
  } catch {
    return null;
  }
}

async function saveJob(job: WrappedJob): Promise<void> {
  await store.set(jobKey(job.id), JSON.stringify(job), JOB_TTL_SECONDS);
}

/**
 * Keep working after the response has been sent. On Vercel this uses the
 * request context's waitUntil; anywhere else the promise simply keeps running.
 */
function runInBackground(task: Promise<unknown>): void {
  const holder = globalThis as unknown as Record<
    symbol,
    { get?: () => { waitUntil?: (promise: Promise<unknown>) => void } } | undefined
  >;
  const waitUntil = holder[Symbol.for('@vercel/request-context')]?.get?.()?.waitUntil;

  if (waitUntil) {
    waitUntil(task);
    return;
  }

  void task;
}

async function runJob(job: WrappedJob, token: string): Promise<void> {
  try {
    const wrapped = await buildWrapped(token, job.year);
    await saveJob({ ...job, status: 'done', wrapped });

    await notifyWrappedReady({
      slackId: wrapped.user.slackId,
      name: wrapped.user.name,
      year: job.year,
      url: `${env.appUrl}/wrapped?year=${job.year}`,
    });
  } catch (error) {
    console.error('[wrapped] background job failed:', error);
    // Keep upstream error details out of what we hand back to the browser.
    await saveJob({
      ...job,
      status: 'error',
      error: 'Hackatime did not answer. Try again in a moment.',
    }).catch(() => {});
  }
}

/**
 * Returns the cached job for this session/year, or starts a new collection job.
 * The job itself is stored in KV so a later visit (even on another instance)
 * can pick up the finished wrapped.
 */
export async function getOrCreateWrappedJob(token: string, year: number, force = false): Promise<JobLookup> {
  const tokenHash = await hashToken(token);
  const key = latestKey(tokenHash, year);
  const existing = await readJob(await store.get(key));
  const stale = existing?.status === 'pending' && Date.now() - existing.createdAt > STALE_JOB_MS;

  if (existing && existing.status !== 'error' && !stale && !force) {
    return { job: existing, canNotify: slackConfigured() };
  }

  const job: WrappedJob = {
    id: Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString('base64url'),
    year,
    tokenHash,
    status: 'pending',
    createdAt: Date.now(),
  };

  // NX guards against two concurrent requests double-running the job and
  // double-pinging Slack. The loser adopts the winner's job instead.
  if (!force) {
    const acquired = await store.setNX(key, job.id, JOB_TTL_SECONDS);
    if (!acquired) {
      const winner = await readJob(await store.get(key));
      const winnerStale = winner?.status === 'pending' && Date.now() - winner.createdAt > STALE_JOB_MS;
      if (winner && winner.status !== 'error' && !winnerStale) {
        return { job: winner, canNotify: slackConfigured() };
      }
      await store.set(key, job.id, JOB_TTL_SECONDS);
    }
  } else {
    await store.set(key, job.id, JOB_TTL_SECONDS);
  }

  await saveJob(job);
  runInBackground(runJob(job, token));

  return { job, canNotify: slackConfigured() };
}
