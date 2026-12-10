import { existsSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { Elysia } from 'elysia';
import { getAvatar } from './avatar';
import { parseCookies, serializeCookie } from './cookies';
import { demoWrapped } from './demo';
import { env, oauthConfigured } from './env';
import { authorizeUrl, exchangeCode, hackatime, HackatimeError } from './hackatime';
import { getOrCreateWrappedJob } from './jobs';
import { seal, unseal } from './session';
import { storeIsPersistent } from './store';
import { availableYears, currentYear, InvalidYearError, parseYear, YEAR_LOOKBACK } from './wrapped';

const SESSION_COOKIE = 'htw_session';
const STATE_COOKIE = 'htw_oauth_state';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

function redirect(location: string, cookieHeaders: string[] = []): Response {
  const headers = new Headers({ location });
  for (const cookie of cookieHeaders) headers.append('set-cookie', cookie);
  withSecurityHeaders(headers);
  return new Response(null, { status: 302, headers });
}

function readCookies(request: Request): Record<string, string> {
  return parseCookies(request.headers.get('cookie'));
}

function sessionCookie(value: string, maxAge = SESSION_TTL_SECONDS): string {
  return serializeCookie(SESSION_COOKIE, value, { maxAge, secure: env.cookieSecure });
}

function stateCookie(value: string, maxAge = 600): string {
  return serializeCookie(STATE_COOKIE, value, { maxAge, secure: env.cookieSecure });
}

/** Constant-time comparison for the OAuth state (defense in depth). */
async function statesMatch(stored: string | undefined, received: string | undefined): Promise<boolean> {
  if (!stored || !received) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(stored)),
    crypto.subtle.digest('SHA-256', encoder.encode(received)),
  ]);
  const va = new Uint8Array(a);
  const vb = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < va.length; i += 1) diff |= va[i]! ^ vb[i]!;
  return diff === 0;
}

const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

function withSecurityHeaders(headers: Headers): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
}

function htmlResponse(file: Bun.BunFile): Response {
  const headers = new Headers({
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-cache',
  });
  withSecurityHeaders(headers);
  return new Response(file, { headers });
}

const app = new Elysia()
  .get('/api/health', () => ({ ok: true, demoMode: env.demoMode }))

  .get('/api/auth/login', () => {
    if (!oauthConfigured) {
      return redirect(env.demoMode ? `${env.appUrl}/wrapped?demo=1` : `${env.appUrl}/?error=oauth_not_configured`);
    }

    const state = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url');
    return redirect(authorizeUrl(state), [stateCookie(state)]);
  })

  .get('/api/auth/callback', async ({ query, request }) => {
    const params = query as Record<string, string | undefined>;
    const storedState = readCookies(request)[STATE_COOKIE];
    const clearState = stateCookie('', 0);

    if (params.error) {
      return redirect(`${env.appUrl}/?error=${encodeURIComponent(params.error)}`, [clearState]);
    }
    if (!params.code) {
      return redirect(`${env.appUrl}/?error=missing_code`, [clearState]);
    }
    if (!storedState || !(await statesMatch(storedState, params.state))) {
      return redirect(`${env.appUrl}/?error=invalid_state`, [clearState]);
    }

    try {
      const token = await exchangeCode(params.code);
      return redirect(`${env.appUrl}/wrapped`, [clearState, sessionCookie(await seal(token.access_token))]);
    } catch (error) {
      console.error('[wrapped] token exchange failed:', error);
      return redirect(`${env.appUrl}/?error=token_exchange_failed`, [clearState]);
    }
  })

  .post('/api/auth/logout', () => {
    const headers = new Headers({
      'content-type': 'application/json',
      'set-cookie': sessionCookie('', 0),
    });
    withSecurityHeaders(headers);
    return new Response(JSON.stringify({ ok: true }), { headers });
  })

  .get('/api/me', async ({ request, set }) => {
    const token = await unseal(readCookies(request)[SESSION_COOKIE]);
    if (!token) {
      set.status = 401;
      return { authenticated: false };
    }

    try {
      const me = await hackatime.me(token);
      return {
        authenticated: true,
        user: {
          id: me.id,
          name: me.github_username ?? me.emails?.[0]?.split('@')[0] ?? 'Hacker',
          github: me.github_username,
          emails: me.emails,
        },
      };
    } catch {
      set.status = 401;
      return { authenticated: false };
    }
  })

  .get('/api/avatar', async ({ request }) => {
    const token = await unseal(readCookies(request)[SESSION_COOKIE]);
    if (!token) return new Response('Not found', { status: 404 });

    const avatar = await getAvatar(token).catch((error) => {
      console.warn('[wrapped] could not load avatar:', error instanceof Error ? error.message : error);
      return null;
    });
    if (!avatar) return new Response('Not found', { status: 404 });

    const body = new Uint8Array(avatar.bytes.byteLength);
    body.set(avatar.bytes);

    return new Response(body.buffer, {
      headers: {
        'content-type': avatar.contentType,
        'cache-control': 'private, max-age=3600',
        'x-content-type-options': 'nosniff',
      },
    });
  })

  .get('/api/years', async ({ query, request, set }) => {
    const params = query as Record<string, string | undefined>;

    if (params.demo === '1') {
      return {
        years: Array.from({ length: YEAR_LOOKBACK }, (_, index) => currentYear() - index).map((year) => ({
          year,
          totalSeconds: demoWrapped(year).totalSeconds,
        })),
      };
    }

    const token = await unseal(readCookies(request)[SESSION_COOKIE]);
    if (!token) {
      set.status = 401;
      return { error: 'not_authenticated' };
    }

    try {
      return { years: await availableYears(token) };
    } catch (error) {
      if (error instanceof HackatimeError && error.status === 401) {
        set.status = 401;
        return { error: 'session_expired' };
      }
      console.error('[wrapped] could not list years:', error);
      set.status = 502;
      return { error: 'hackatime_unavailable', message: 'Hackatime did not answer. Try again in a moment.' };
    }
  })

  .get('/api/wrapped', async ({ query, request, set }) => {
    const params = query as Record<string, string | undefined>;

    let year: number;
    try {
      year = parseYear(params.year);
    } catch (error) {
      set.status = 400;
      return {
        error: 'invalid_year',
        message: error instanceof InvalidYearError ? error.message : 'Invalid year.',
      };
    }

    if (params.demo === '1') return demoWrapped(year);

    const token = await unseal(readCookies(request)[SESSION_COOKIE]);
    if (!token) {
      set.status = 401;
      return { error: 'not_authenticated' };
    }

    try {
      const { job, canNotify } = await getOrCreateWrappedJob(token, year, params.retry === '1');

      if (job.status === 'done' && job.wrapped) return job.wrapped;

      if (job.status === 'error') {
        set.status = 502;
        return { error: 'hackatime_unavailable', message: job.error ?? 'Hackatime did not answer. Try again in a moment.' };
      }

      set.status = 202;
      return { status: 'pending', year, canNotify };
    } catch (error) {
      if (error instanceof HackatimeError && error.status === 401) {
        set.status = 401;
        return { error: 'session_expired' };
      }
      console.error('[wrapped] could not build wrapped:', error);
      set.status = 502;
      return { error: 'hackatime_unavailable', message: 'Hackatime did not answer. Try again in a moment.' };
    }
  })

  .onError(({ code, error, set }) => {
    if (code === 'NOT_FOUND') {
      set.status = 404;
      return { error: 'not_found' };
    }
    console.error('[wrapped] unhandled error:', error);
    set.status = 500;
    return { error: 'internal_error' };
  })

  .onAfterHandle(({ set }) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) set.headers[name] = value;
  });

// Locally this lives next to the server source; on Vercel the frontend is
// served as static output and this stays unregistered inside the function.
const distDir = [
  typeof import.meta.dir === 'string' ? resolve(import.meta.dir, '../web/dist') : '',
  resolve(process.cwd(), 'web/dist'),
  resolve(process.cwd(), 'dist'),
]
  .filter(Boolean)
  .find((dir) => existsSync(dir));

if (distDir) {
  app.get('/*', async ({ request }) => {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) {
      const headers = new Headers({ 'content-type': 'application/json' });
      withSecurityHeaders(headers);
      return new Response(JSON.stringify({ error: 'not_found' }), { status: 404, headers });
    }

    let decoded: string;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      return new Response('Not found', { status: 404 });
    }

    const relative = pathname === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
    const filePath = resolve(distDir, relative);
    if (!filePath.startsWith(distDir + sep)) {
      return new Response('Not found', { status: 404 });
    }

    const file = Bun.file(filePath);
    if (await file.exists()) {
      // Hashed build assets can be cached forever; everything else revalidates.
      if (pathname.startsWith('/assets/')) {
        const headers = new Headers({
          'content-type': file.type || 'application/octet-stream',
          'cache-control': 'public, max-age=31536000, immutable',
        });
        withSecurityHeaders(headers);
        return new Response(file, { headers });
      }
      const headers = new Headers({ 'cache-control': 'public, max-age=300' });
      withSecurityHeaders(headers);
      return new Response(file, { headers });
    }

    // Unknown API routes and missing assets should 404, not fall back to the SPA.
    if (pathname.startsWith('/assets/') || /\.[a-z0-9]+$/i.test(pathname)) {
      return new Response('Not found', { status: 404 });
    }

    return htmlResponse(Bun.file(resolve(distDir, 'index.html')));
  });
} else {
  app.get('/', () =>
    new Response(`Hackatime Wrapped API is running. Frontend dev server: ${env.appUrl}\n`, {
      headers: { 'content-type': 'text/plain' },
    }),
  );
}

// Vercel's Elysia preset imports the app and serves it itself - listeners are
// not supported there. Locally (and on any long-running host) we listen.
if (!process.env.VERCEL) {
  app.listen(env.port);
  console.log(`[wrapped] API listening on http://localhost:${env.port}`);
  console.log(`[wrapped] frontend: ${env.appUrl}`);
}

if (!oauthConfigured) {
  console.warn('[wrapped] Hackatime OAuth is not configured - set HACKATIME_CLIENT_ID and HACKATIME_CLIENT_SECRET.');
}
if (!storeIsPersistent) {
  console.warn('[wrapped] No Redis configured (set REDIS_URL) - background jobs only work on a single long-running instance.');
}

export default app;
