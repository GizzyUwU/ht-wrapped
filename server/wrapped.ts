import {
  hackatime,
  type HackatimeMe,
  type Heartbeat,
  type StatsEntry,
  type SummaryDay,
} from './hackatime';

export interface RankedEntry {
  name: string;
  seconds: number;
  percent: number;
}

export interface WrappedDay {
  date: string;
  seconds: number;
}

export interface WrappedUser {
  id: string | number;
  name: string;
  emails: string[];
  slackId: string | null;
  github: string | null;
  trustLevel: string | null;
  avatarUrl: string | null;
}

export interface WrappedData {
  year: number;
  generatedAt: string;
  user: WrappedUser;
  range: { start: string; end: string };
  totalSeconds: number;
  activeDays: number;
  dailyAverageSeconds: number;
  bestDay: WrappedDay | null;
  streakDays: number;
  longestStreakDays: number;
  languages: RankedEntry[];
  projects: RankedEntry[];
  editors: RankedEntry[];
  topLanguage: RankedEntry | null;
  topProject: RankedEntry | null;
  topEditor: RankedEntry | null;
  /**
   * Where the editor breakdown came from: the full year (Hackatime was slow for
   * some months), just the last 7 days, or nowhere.
   */
  editorWindow: 'year' | 'partial' | 'recent' | 'none';
  days: WrappedDay[];
}

/**
 * Wall-clock budget for one build. The whole build runs inside a single Vercel
 * function invocation, and Vercel kills that invocation (background work
 * included) at maxDuration - 60s in vercel.json. Every upstream call is clamped
 * to what is left of this budget and optional work is skipped once it runs out,
 * so the job always finishes before the function does, even when Hackatime is
 * slow or a year of data is huge.
 */
export const BUILD_BUDGET_MS = 42_000;

class Budget {
  private readonly deadline: number;

  constructor(budgetMs: number = BUILD_BUDGET_MS) {
    this.deadline = Date.now() + budgetMs;
  }

  remaining(): number {
    return this.deadline - Date.now();
  }

  /** Per-request timeout that never outlives the budget. */
  clamp(timeoutMs: number): number {
    return Math.max(500, Math.min(timeoutMs, this.remaining()));
  }

  /** Whether there is enough budget left to bother starting a request. */
  canSpare(minMs: number): boolean {
    return this.remaining() >= minMs;
  }
}

export class InvalidYearError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidYearError';
  }
}

export function currentYear(): number {
  return new Date().getFullYear();
}

export function parseYear(raw: unknown): number {
  const current = currentYear();
  if (raw === undefined || raw === null || raw === '') return current;

  const year = Number(raw);
  if (!Number.isInteger(year) || year < 2000 || year > current) {
    throw new InvalidYearError(`Pick a year between 2000 and ${current}.`);
  }
  return year;
}

export interface YearRange {
  startDate: string;
  endDate: string;
  startIso: string;
  endIso: string;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function yearRange(year: number): YearRange {
  const now = new Date();
  const startDate = `${year}-01-01`;
  const end =
    year === now.getFullYear()
      ? new Date(Date.UTC(year, now.getMonth(), now.getDate()))
      : new Date(Date.UTC(year, 11, 31));
  const endDate = `${end.getUTCFullYear()}-${pad(end.getUTCMonth() + 1)}-${pad(end.getUTCDate())}`;

  return {
    startDate,
    endDate,
    startIso: `${startDate}T00:00:00Z`,
    endIso: `${endDate}T23:59:59Z`,
  };
}

function settledValue<T>(result: PromiseSettledResult<T>): T | null {
  return result.status === 'fulfilled' ? result.value : null;
}

function rank(entries: StatsEntry[] | undefined): RankedEntry[] {
  const cleaned = (entries ?? [])
    .filter((entry) => entry && entry.name && Number.isFinite(entry.total_seconds) && entry.total_seconds > 0)
    .sort((a, b) => b.total_seconds - a.total_seconds);

  const sum = cleaned.reduce((total, entry) => total + entry.total_seconds, 0);

  return cleaned.map((entry) => ({
    name: entry.name,
    seconds: Math.round(entry.total_seconds),
    percent: sum > 0 ? (entry.total_seconds / sum) * 100 : 0,
  }));
}

function pickName(me: HackatimeMe, displayName: string | null | undefined, username: string | null | undefined): string {
  return (
    displayName?.trim() ||
    username?.trim() ||
    me.github_username ||
    me.emails?.[0]?.split('@')[0] ||
    'Hacker'
  );
}

const DAY_MS = 86_400_000;

/** Longest run of consecutive calendar days with activity. */
export function longestStreak(days: WrappedDay[]): number {
  let best = 0;
  let run = 0;
  let previous: number | null = null;

  for (const day of days) {
    const time = Date.parse(`${day.date}T00:00:00Z`);
    run = previous !== null && time - previous === DAY_MS ? run + 1 : 1;
    if (run > best) best = run;
    previous = time;
  }

  return best;
}

export const YEAR_LOOKBACK = 5;

export interface YearSummary {
  year: number;
  /** null when Hackatime didn't answer for that year - treat as "has data". */
  totalSeconds: number | null;
}

/** Which of the last few years have activity - used to hide empty years. */
export async function availableYears(token: string): Promise<YearSummary[]> {
  const years = Array.from({ length: YEAR_LOOKBACK }, (_, index) => currentYear() - index);
  const totals = await Promise.allSettled(
    years.map((year) => {
      const range = yearRange(year);
      return hackatime.hours(token, range.startDate, range.endDate);
    }),
  );

  return years.map((year, index) => {
    const result = totals[index]!;
    return {
      year,
      totalSeconds: result.status === 'fulfilled' ? Math.round(result.value.total_seconds ?? 0) : null,
    };
  });
}

const EDITOR_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_HEARTBEAT_GAP_SECONDS = 120;
const MIN_REQUEST_MS = 1_000;
const ME_TIMEOUT_MS = 10_000;
const MAIN_TIMEOUT_MS = 15_000;
const HEARTBEAT_WINDOW_TIMEOUT_MS = 12_000;
const HEARTBEAT_CONCURRENCY = 4;

const editorCache = new Map<
  string,
  { expiresAt: number; entries: RankedEntry[]; window: WrappedData['editorWindow'] }
>();

type EditorTotals = Map<string, { name: string; seconds: number }>;

interface TimeWindow {
  start: number;
  end: number;
}

/**
 * Split a range into calendar-month windows (clipped to the range). A full year
 * of raw heartbeats is too much for one request, so the year is collected in
 * pieces that can be fetched in parallel.
 */
function monthWindows(range: YearRange): TimeWindow[] {
  const start = Date.parse(range.startIso);
  const end = Date.parse(range.endIso);
  const windows: TimeWindow[] = [];

  let cursor = start;
  while (cursor <= end) {
    const nextMonth = new Date(cursor);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1, 1);
    nextMonth.setUTCHours(0, 0, 0, 0);
    const windowEnd = Math.min(nextMonth.getTime() - 1, end);
    windows.push({ start: cursor, end: windowEnd });
    cursor = windowEnd + 1;
  }

  return windows;
}

/**
 * Gap attribution for one window of heartbeats, mirroring Hackatime's own math:
 * each gap belongs to the heartbeat that ends it, capped at 2 min. `carryIn` is
 * the last heartbeat of the previous window, so gaps that straddle a window
 * border are attributed exactly once and to the right editor. Returns the last
 * heartbeat of this window (or `carryIn` when the window is empty).
 */
function addEditorGaps(
  heartbeats: Heartbeat[],
  carryIn: Heartbeat | undefined,
  totals: EditorTotals,
): Heartbeat | undefined {
  const ordered = heartbeats
    .filter((beat) => beat && Number.isFinite(beat.time) && beat.source_type !== 'test_entry' && beat.source_type !== 2)
    .sort((a, b) => a.time - b.time);

  let previous = carryIn;
  for (const current of ordered) {
    const gap = previous ? current.time - previous.time : 0;
    const editor = current.editor?.trim();
    if (previous && gap > 0 && editor) {
      const key = editor.toLowerCase();
      const bucket = totals.get(key) ?? { name: editor, seconds: 0 };
      bucket.seconds += Math.min(gap, MAX_HEARTBEAT_GAP_SECONDS);
      totals.set(key, bucket);
    }
    previous = current;
  }

  return previous;
}

/** Run work over items with a bounded number of promises in flight. */
async function pooled<T>(items: T[], limit: number, work: (item: T, index: number) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      await work(items[index]!, index);
    }
  });
  await Promise.all(workers);
}

/**
 * Hackatime's summary endpoints only compute languages and projects, so editor
 * totals have to come from the raw heartbeat stream. The stream is fetched one
 * month at a time (in parallel) so no single upstream call can eat the whole
 * function budget; windows that fail or are skipped leave the rest untouched.
 */
async function collectEditors(
  token: string,
  apiKey: string,
  userId: string | number,
  year: number,
  range: YearRange,
  budget: Budget,
): Promise<{ entries: RankedEntry[]; window: WrappedData['editorWindow'] }> {
  const cacheKey = `${userId}:${year}`;
  const cached = editorCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return { entries: cached.entries, window: cached.window };
  if (cached) editorCache.delete(cacheKey);

  let entries: RankedEntry[] = [];
  let window: WrappedData['editorWindow'] = 'none';

  const windows = monthWindows(range);
  const fetched: Array<Heartbeat[] | undefined> = new Array(windows.length);
  let failed = 0;
  let firstError: string | null = null;

  await pooled(windows, HEARTBEAT_CONCURRENCY, async (span, index) => {
    if (!budget.canSpare(MIN_REQUEST_MS)) return;
    try {
      const response = await hackatime.heartbeats(
        token,
        new Date(span.start).toISOString(),
        new Date(span.end).toISOString(),
        budget.clamp(HEARTBEAT_WINDOW_TIMEOUT_MS),
      );
      fetched[index] = response.heartbeats ?? [];
    } catch (error) {
      failed += 1;
      firstError ??= error instanceof Error ? error.message : String(error);
    }
  });

  if (failed > 0) {
    console.warn(
      `[wrapped] could not read heartbeats for editor stats: ${failed}/${windows.length} windows failed (${firstError})`,
    );
  }

  // Merge window totals in chronological order, carrying the last heartbeat of
  // each window into the next so border gaps are attributed exactly once.
  const totals: EditorTotals = new Map();
  let carry: Heartbeat | undefined;
  let completed = 0;
  for (const beats of fetched) {
    if (!beats) continue;
    carry = addEditorGaps(beats, carry, totals);
    completed += 1;
  }

  entries = rank(
    [...totals.values()].map((entry) => ({ name: entry.name, total_seconds: entry.seconds })),
  );
  if (entries.length > 0) window = completed === windows.length ? 'year' : 'partial';

  // The only other OAuth source is the WakaTime-style last-7-days stats.
  if (entries.length === 0 && budget.canSpare(MIN_REQUEST_MS)) {
    try {
      const recent = await hackatime.statsLast7Days(apiKey, budget.clamp(HEARTBEAT_WINDOW_TIMEOUT_MS));
      entries = rank(recent.data.editors);
      if (entries.length > 0) window = 'recent';
    } catch {
      // Nothing else exposes editor data.
    }
  }

  if (entries.length > 0) {
    editorCache.set(cacheKey, { expiresAt: Date.now() + EDITOR_CACHE_TTL_MS, entries, window });
  }

  return { entries, window };
}

export async function buildWrapped(accessToken: string, year: number): Promise<WrappedData> {
  const budget = new Budget();
  const range = yearRange(year);

  // `me` is the only call we hard-fail on: if it is unauthorized, the session is dead.
  // The WakaTime-compatible endpoints want a user API key. The OAuth token can
  // mint one (or read the existing one), so use that when possible.
  const [me, apiKey] = await Promise.all([
    hackatime.me(accessToken, budget.clamp(ME_TIMEOUT_MS)),
    hackatime.apiKey(accessToken, budget.clamp(ME_TIMEOUT_MS)).catch(() => accessToken),
  ]);

  const [profileResult, statsResult, summariesResult, streakResult, hoursResult] = await Promise.allSettled([
    hackatime.profile(apiKey, budget.clamp(MAIN_TIMEOUT_MS)),
    hackatime.stats(apiKey, 'my', range.startIso, range.endIso, budget.clamp(MAIN_TIMEOUT_MS)),
    hackatime.summaries(apiKey, range.startDate, range.endDate, budget.clamp(MAIN_TIMEOUT_MS)),
    hackatime.streak(accessToken, budget.clamp(MAIN_TIMEOUT_MS)),
    hackatime.hours(accessToken, range.startDate, range.endDate, budget.clamp(MAIN_TIMEOUT_MS)),
  ]);

  let stats = settledValue(statsResult);
  if (!stats && me.slack_id && budget.canSpare(MIN_REQUEST_MS)) {
    stats = await hackatime
      .stats(apiKey, me.slack_id, range.startIso, range.endIso, budget.clamp(MAIN_TIMEOUT_MS))
      .catch(() => null);
  }

  const summaries = settledValue(summariesResult);
  const streak = settledValue(streakResult);
  const hours = settledValue(hoursResult);
  const profile = settledValue(profileResult)?.data;

  const dayTotals = new Map<string, number>();
  for (const day of summaries?.data ?? ([] as SummaryDay[])) {
    const date = day.range?.date;
    const seconds = day.grand_total?.total_seconds ?? 0;
    if (!date) continue;
    dayTotals.set(date, (dayTotals.get(date) ?? 0) + seconds);
  }

  const days: WrappedDay[] = [...dayTotals.entries()]
    .filter(([, seconds]) => seconds > 0)
    .map(([date, seconds]) => ({ date, seconds: Math.round(seconds) }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const activeDays = days.length;
  const summariesTotal = days.reduce((total, day) => total + day.seconds, 0);
  const totalSeconds = Math.round(stats?.data.total_seconds ?? hours?.total_seconds ?? summariesTotal);
  const bestDay = days.reduce<WrappedDay | null>(
    (best, day) => (!best || day.seconds > best.seconds ? day : best),
    null,
  );

  const languages = rank(stats?.data.languages);
  const projects = rank(stats?.data.projects);

  let editors = rank(stats?.data.editors);
  let editorWindow: WrappedData['editorWindow'] = editors.length > 0 ? 'year' : 'none';
  if (editors.length === 0) {
    const collected = await collectEditors(accessToken, apiKey, me.id, year, range, budget);
    editors = collected.entries;
    editorWindow = collected.window;
  }

  return {
    year,
    generatedAt: new Date().toISOString(),
    user: {
      id: me.id,
      name: pickName(me, profile?.display_name, profile?.username),
      emails: me.emails ?? [],
      slackId: me.slack_id ?? null,
      github: me.github_username ?? null,
      trustLevel: me.trust_factor?.trust_level ?? null,
      avatarUrl: (profile?.photo?.trim() || me.github_username) ? '/api/avatar' : null,
    },
    range: { start: range.startDate, end: range.endDate },
    totalSeconds,
    activeDays,
    dailyAverageSeconds: activeDays > 0 ? Math.round(totalSeconds / activeDays) : 0,
    bestDay,
    streakDays: Math.round(streak?.streak_days ?? stats?.data.streak ?? 0),
    longestStreakDays: longestStreak(days),
    languages,
    projects,
    editors,
    topLanguage: languages[0] ?? null,
    topProject: projects[0] ?? null,
    topEditor: editors[0] ?? null,
    editorWindow,
    days,
  };
}
