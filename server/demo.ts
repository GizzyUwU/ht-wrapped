import { currentYear, longestStreak, yearRange, type RankedEntry, type WrappedData, type WrappedDay } from './wrapped';

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rankEntries(raw: Array<{ name: string; share: number }>, total: number): RankedEntry[] {
  const sum = raw.reduce((acc, entry) => acc + entry.share, 0);
  return raw.map((entry) => ({
    name: entry.name,
    seconds: Math.round(total * entry.share),
    percent: sum > 0 ? (entry.share / sum) * 100 : 0,
  }));
}

function demoDays(year: number): WrappedDay[] {
  const random = mulberry32(year * 7919 + 13);
  const now = new Date();
  const end =
    year === currentYear()
      ? new Date(Date.UTC(year, now.getMonth(), now.getDate()))
      : new Date(Date.UTC(year, 11, 31));

  const days: WrappedDay[] = [];
  for (let cursor = new Date(Date.UTC(year, 0, 1)); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const date = cursor.toISOString().slice(0, 10);
    const weekend = [0, 6].includes(cursor.getUTCDay());
    if (random() < (weekend ? 0.44 : 0.24)) continue;

    const spike = random() > 0.94 ? 4.2 : 1;
    const hours = Math.min(11.5, (1.6 + random() * 2.8) * spike);
    days.push({ date, seconds: Math.round(hours * 3600) });
  }
  return days;
}

/** A deterministic fake wrapped, handy for previewing the UI without OAuth. */
export function demoWrapped(year: number): WrappedData {
  const days = demoDays(year);
  const totalSeconds = days.reduce((total, day) => total + day.seconds, 0);
  const bestDay = days.reduce<WrappedDay | null>(
    (best, day) => (!best || day.seconds > best.seconds ? day : best),
    null,
  );

  const languages = rankEntries(
    [
      { name: 'TypeScript', share: 0.36 },
      { name: 'Rust', share: 0.2 },
      { name: 'Python', share: 0.13 },
      { name: 'CSS', share: 0.09 },
      { name: 'Lua', share: 0.07 },
      { name: 'Shell', share: 0.06 },
      { name: 'SQL', share: 0.05 },
      { name: 'Other', share: 0.04 },
    ],
    totalSeconds,
  );

  const projects = rankEntries(
    [
      { name: 'orbit', share: 0.32 },
      { name: 'hackatime-wrapped', share: 0.21 },
      { name: 'pocket-css', share: 0.14 },
      { name: 'rusty-notes', share: 0.11 },
      { name: 'scraper-9000', share: 0.08 },
      { name: 'sandbox', share: 0.07 },
      { name: 'misc', share: 0.07 },
    ],
    totalSeconds,
  );

  const editors = rankEntries(
    [
      { name: 'VS Code', share: 0.61 },
      { name: 'Neovim', share: 0.31 },
      { name: 'Zed', share: 0.08 },
    ],
    totalSeconds,
  );

  return {
    year,
    generatedAt: new Date().toISOString(),
    user: {
      id: 'demo',
      name: 'Ada Lovelace',
      emails: ['ada@example.com'],
      slackId: 'U0DEMO123',
      github: 'ada',
      trustLevel: 'green',
      avatarUrl: null,
    },
    range: { start: `${year}-01-01`, end: yearRange(year).endDate },
    totalSeconds,
    activeDays: days.length,
    dailyAverageSeconds: days.length > 0 ? Math.round(totalSeconds / days.length) : 0,
    bestDay,
    streakDays: 19,
    longestStreakDays: longestStreak(days),
    languages,
    projects,
    editors,
    topLanguage: languages[0] ?? null,
    topProject: projects[0] ?? null,
    topEditor: editors[0] ?? null,
    editorWindow: 'year',
    days,
  };
}
