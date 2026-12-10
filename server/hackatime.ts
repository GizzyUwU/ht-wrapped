import { env } from './env';

export class HackatimeError extends Error {
  constructor(
    public readonly status: number,
    public readonly path: string,
    message: string,
  ) {
    super(message);
    this.name = 'HackatimeError';
  }
}

async function request<T>(path: string, token: string, timeoutMs = 20_000): Promise<T> {
  const response = await fetch(`${env.hackatimeBase}${path}`, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/json',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new HackatimeError(response.status, path, body.slice(0, 300) || response.statusText);
  }

  return (await response.json()) as T;
}

export interface HackatimeMe {
  id: number;
  emails: string[];
  slack_id: string | null;
  github_username: string | null;
  trust_factor: { trust_level: string; trust_value: number } | null;
}

export interface HackatimeProfile {
  data: {
    id: string;
    username: string | null;
    display_name: string;
    full_name: string;
    photo: string;
    timezone: string;
    plan: string;
  };
}

export interface StatsEntry {
  name: string;
  total_seconds: number;
  percent?: number;
}

export interface StatsResponse {
  data: {
    total_seconds?: number;
    daily_average?: number;
    languages?: StatsEntry[];
    projects?: StatsEntry[];
    editors?: StatsEntry[];
    streak?: number;
  };
  trust_factor?: { trust_level: string; trust_value: number };
}

export interface SummaryDay {
  grand_total: { total_seconds: number };
  projects?: StatsEntry[];
  range: { date: string; text?: string; timezone?: string };
}

export interface SummariesResponse {
  data: SummaryDay[];
  cumulative_total?: { seconds: number };
  start: string;
  end: string;
}

export interface Heartbeat {
  id?: number;
  time: number;
  editor: string | null;
  language?: string | null;
  project?: string | null;
  operating_system?: string | null;
  machine?: string | null;
  category?: string | null;
  source_type?: string | number | null;
}

export interface HeartbeatsResponse {
  start_time: string;
  end_time: string;
  total_seconds: number;
  heartbeats: Heartbeat[];
}

export interface Last7DaysStatsResponse {
  data: {
    total_seconds?: number;
    editors?: StatsEntry[];
    languages?: StatsEntry[];
    projects?: StatsEntry[];
    operating_systems?: StatsEntry[];
    machines?: StatsEntry[];
  };
}

export const hackatime = {
  me: (token: string, timeoutMs?: number) => request<HackatimeMe>('/api/v1/authenticated/me', token, timeoutMs),

  apiKey: (token: string, timeoutMs?: number) =>
    request<{ token: string }>('/api/v1/authenticated/api_keys', token, timeoutMs).then((response) => response.token),

  streak: (token: string, timeoutMs?: number) =>
    request<{ streak_days: number }>('/api/v1/authenticated/streak', token, timeoutMs),

  hours: (token: string, startDate: string, endDate: string, timeoutMs?: number) =>
    request<{ total_seconds: number }>(
      `/api/v1/authenticated/hours?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`,
      token,
      timeoutMs,
    ),

  profile: (token: string, timeoutMs?: number) =>
    request<HackatimeProfile>('/api/hackatime/v1/users/current', token, timeoutMs),

  stats: (token: string, username: string, start: string, end: string, timeoutMs?: number) => {
    const query = new URLSearchParams({
      start_date: start,
      end_date: end,
      features: 'languages,projects,editors',
    });
    return request<StatsResponse>(`/api/v1/users/${encodeURIComponent(username)}/stats?${query}`, token, timeoutMs);
  },

  summaries: (token: string, start: string, end: string, timeoutMs?: number) =>
    request<SummariesResponse>(
      `/api/hackatime/v1/users/current/summaries?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`,
      token,
      timeoutMs,
    ),

  /** Raw heartbeats - the only OAuth endpoint that exposes editor data over a range. */
  heartbeats: (token: string, startTime: string, endTime: string, timeoutMs?: number) =>
    request<HeartbeatsResponse>(
      `/api/v1/my/heartbeats?start_time=${encodeURIComponent(startTime)}&end_time=${encodeURIComponent(endTime)}`,
      token,
      timeoutMs,
    ),

  statsLast7Days: (token: string, timeoutMs?: number) =>
    request<Last7DaysStatsResponse>('/api/hackatime/v1/users/current/stats/last_7_days', token, timeoutMs),
};

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope: string;
  created_at: number;
}

export async function exchangeCode(code: string): Promise<TokenResponse> {
  const response = await fetch(`${env.hackatimeBase}/oauth/token`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json',
    },
    body: new URLSearchParams({
      client_id: env.clientId,
      client_secret: env.clientSecret,
      code,
      redirect_uri: env.redirectUri,
      grant_type: 'authorization_code',
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Token exchange failed (${response.status}): ${body.slice(0, 300)}`);
  }

  return (await response.json()) as TokenResponse;
}

export function authorizeUrl(state: string): string {
  const query = new URLSearchParams({
    client_id: env.clientId,
    redirect_uri: env.redirectUri,
    response_type: 'code',
    scope: 'profile read',
    state,
  });
  return `${env.hackatimeBase}/oauth/authorize?${query}`;
}
