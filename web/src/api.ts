import type { WrappedData, YearSummary } from './types';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    credentials: 'include',
    headers: { accept: 'application/json' },
  });

  if (!response.ok) {
    let message = response.statusText;
    let code = '';
    try {
      const body = (await response.json()) as { error?: string; message?: string };
      code = body.error ?? '';
      message = body.message ?? body.error ?? message;
    } catch {
      // Non-JSON error body, keep the status text.
    }
    throw new ApiError(response.status, code || message);
  }

  return (await response.json()) as T;
}

const CACHE_PREFIX = 'hackatime-wrapped:v1:';
const CACHE_TTL_MS = 30 * 60 * 1000;

interface WrappedCacheEntry<T> {
  savedAt: number;
  data: T;
}

function cacheKey(year: number, demo: boolean): string {
  return `${CACHE_PREFIX}${demo ? 'demo' : 'me'}:${year}`;
}

function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;

    const entry = JSON.parse(raw) as WrappedCacheEntry<T>;
    if (!entry?.savedAt || entry.data === undefined || Date.now() - entry.savedAt > CACHE_TTL_MS) {
      localStorage.removeItem(key);
      return null;
    }
    return entry.data;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T): void {
  try {
    const entry: WrappedCacheEntry<T> = { savedAt: Date.now(), data };
    localStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // Storage can be full or unavailable (private mode); caching is best effort.
  }
}

/** Forget every cached wrapped - call this when the logged-in account changes. */
export function clearWrappedCache(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(CACHE_PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors.
  }
}

export interface PendingWrapped {
  year: number;
  canNotify: boolean;
}

export interface WrappedHandlers {
  /** Ask the server to start a new collection job instead of reusing the failed one. */
  retry?: boolean;
  /** Return false to stop polling (e.g. the user switched year). */
  isActive?: () => boolean;
  onFresh?: (data: WrappedData) => void;
  onPending?: (pending: PendingWrapped | null) => void;
}

const POLL_INTERVAL_MS = 2500;
const MAX_POLLS = 120;

async function throwApiError(response: Response): Promise<never> {
  let message = response.statusText;
  let code = '';
  try {
    const body = (await response.json()) as { error?: string; message?: string };
    code = body.error ?? '';
    message = body.message ?? body.error ?? message;
  } catch {
    // Non-JSON error body, keep the status text.
  }
  throw new ApiError(response.status, code || message);
}

async function loadWrapped(
  year: number,
  demo: boolean,
  handlers: WrappedHandlers,
  key: string,
): Promise<WrappedData> {
  const query = new URLSearchParams({ year: String(year) });
  if (demo) query.set('demo', '1');

  for (let attempt = 0; attempt < MAX_POLLS; attempt += 1) {
    if (handlers.isActive && !handlers.isActive()) throw new ApiError(0, 'cancelled');

    const attemptQuery = new URLSearchParams(query);
    // Only the first request may force a fresh job; later polls just check on it.
    if (handlers.retry && attempt === 0) attemptQuery.set('retry', '1');

    const response = await fetch(`/api/wrapped?${attemptQuery}`, {
      credentials: 'include',
      headers: { accept: 'application/json' },
    });

    if (response.status === 202) {
      const body = (await response.json()) as { canNotify?: boolean };
      handlers.onPending?.({ year, canNotify: Boolean(body.canNotify) });
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      continue;
    }

    if (!response.ok) await throwApiError(response);

    const data = (await response.json()) as WrappedData;
    handlers.onPending?.(null);
    writeCache(key, data);
    return data;
  }

  throw new ApiError(504, 'still_collecting');
}

/** Which of the last years actually have activity (empty years are hidden). */
export function fetchYears(demo: boolean): Promise<YearSummary[]> {
  const key = `${CACHE_PREFIX}years:${demo ? 'demo' : 'me'}`;
  const cached = readCache<YearSummary[]>(key);

  const load = () =>
    getJson<{ years: YearSummary[] }>(`/api/years${demo ? '?demo=1' : ''}`).then((payload) => {
      writeCache(key, payload.years);
      return payload.years;
    });

  if (cached) {
    void load().catch(() => {});
    return Promise.resolve(cached);
  }
  return load();
}

export function fetchWrapped(year: number, demo: boolean, handlers: WrappedHandlers = {}): Promise<WrappedData> {
  const key = cacheKey(year, demo);
  const cached = readCache<WrappedData>(key);

  if (!cached) return loadWrapped(year, demo, handlers, key);

  // Show the cached wrapped instantly, refresh it in the background.
  void loadWrapped(year, demo, { ...handlers, onPending: undefined }, key)
    .then((fresh) => handlers.onFresh?.(fresh))
    .catch(() => {});
  return Promise.resolve(cached);
}

export async function fetchMe(): Promise<boolean> {
  try {
    const response = await getJson<{ authenticated: boolean }>('/api/me');
    return response.authenticated;
  } catch {
    return false;
  }
}

export async function logout(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
  clearWrappedCache();
}
