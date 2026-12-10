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
  editorWindow: 'year' | 'partial' | 'recent' | 'none';
  days: WrappedDay[];
}

export interface YearSummary {
  year: number;
  /** null when Hackatime didn't answer for that year - treat as "has data". */
  totalSeconds: number | null;
}
