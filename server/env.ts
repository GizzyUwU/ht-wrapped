function bool(value: string | undefined, fallback = false): boolean {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

const nodeEnv = process.env.NODE_ENV ?? 'development';

export const env = {
  nodeEnv,
  isProduction: nodeEnv === 'production',
  port: Number(process.env.PORT ?? 3000),
  appUrl: (process.env.APP_URL ?? 'http://localhost:5173').replace(/\/+$/, ''),
  hackatimeBase: (process.env.HACKATIME_BASE_URL ?? 'https://hackatime.hackclub.com').replace(/\/+$/, ''),
  clientId: process.env.HACKATIME_CLIENT_ID ?? '',
  clientSecret: process.env.HACKATIME_CLIENT_SECRET ?? '',
  redirectUri: process.env.HACKATIME_REDIRECT_URI ?? 'http://localhost:3000/api/auth/callback',
  sessionSecret: process.env.SESSION_SECRET ?? '',
  cookieSecure: bool(process.env.COOKIE_SECURE, nodeEnv === 'production'),
  demoMode: bool(process.env.DEMO_MODE),

  // Persistent job storage for serverless deployments (Upstash Redis REST / Vercel KV).
  kvUrl: process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? '',
  kvToken: process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? '',

  // Slack notifications once a wrapped finishes collecting.
  slackBotToken: process.env.SLACK_BOT_TOKEN ?? '',
  slackWebhookUrl: process.env.SLACK_WEBHOOK_URL ?? '',
};

export const oauthConfigured = Boolean(env.clientId && env.clientSecret);
