# Hackatime Wrapped

Your year in code, wrapped. A Hackatime year-in-review: log in with Hackatime, get a slideshow of your hours, projects, languages, editor, streak and a final share card you can download as a PNG.

Built with **SolidJS** (frontend), **ElysiaJS** (backend) and **Bun**. No database - the Hackatime access token lives in an encrypted, httpOnly session cookie, so Drizzle isn't needed.

## What you get

- OAuth login with Hackatime (`profile read` scopes)
- Year switcher (current year by default, previous years supported)
- Slides for total hours, best day, projects, languages, editor, streaks (current + longest) and a "persona"
- A year picker that hides years with no coding activity
- A final share card that renders to a high-res PNG and downloads
- Background collection: you can close the tab and get a Slack ping when it's ready
- A demo mode so you can preview the whole thing without credentials

## Quick start

```bash
bun install
cp .env.example .env
```

Create an OAuth app at <https://hackatime.hackclub.com/oauth/applications>:

- **Name**: Hackatime Wrapped (or whatever you like)
- **Redirect URIs**: `http://localhost:3000/api/auth/callback` (and your production callback later)
- **Scopes**: `profile read`
- **Confidential**: checked (this is a server-side app with a secret)

Then fill in `.env`:

```env
HACKATIME_CLIENT_ID=...
HACKATIME_CLIENT_SECRET=...
HACKATIME_REDIRECT_URI=http://localhost:3000/api/auth/callback
APP_URL=http://localhost:5173
SESSION_SECRET=$(openssl rand -hex 32)
```

Run it:

```bash
bun run dev
```

- Frontend: <http://localhost:5173>
- API: <http://localhost:3000>

Want to look around without OAuth? Open <http://localhost:5173/wrapped?demo=1>.

## Scripts

| Command | What it does |
| --- | --- |
| `bun run dev` | API + Vite dev server together |
| `bun run dev:server` | API only (hot reload) |
| `bun run dev:web` | Frontend only |
| `bun run build` | Build the frontend to `web/dist` |
| `bun run start` | Serve the API and the built frontend |
| `bun run typecheck` | TypeScript for server and web |
| `bun run check` | Typecheck + build |

## Production

```bash
bun run build
NODE_ENV=production bun run start
```

Set `APP_URL` to the public origin (for redirects after login) and `HACKATIME_REDIRECT_URI` to the matching public callback URL. Cookies are `Secure` in production; set `COOKIE_SECURE=false` if you are testing production mode over plain HTTP.

## Deploying on Vercel

**The project is a static frontend + one API function**, so Vercel's framework presets (Elysia, SolidStart, Vite) don't apply cleanly - `vercel.json` pins `"framework": null` ("Other") and wires everything explicitly. This is Vercel's documented pattern for a web-standard function serving a whole API:

- `api/index.ts` - a single Vercel Function with the web-standard `fetch` export that hands every request to the Elysia app (Elysia routes by URL, so all `/api/*` routes work unchanged)
- `rewrites` - `/api/*` goes to the function (the request keeps its original path), everything else serves the built frontend with an SPA fallback
- `outputDirectory: "web/dist"` - the frontend runs on Vercel's CDN, no function cold start for slides
- `bunVersion: "1.4.x"` - the API function runs on the Bun runtime
- `functions: { "api/index.ts": { maxDuration: 60 } }` - room for the year-of-heartbeats collection
- `headers` - the same security headers the API sets locally

```bash
vercel
```

If the import UI asks for a framework, pick anything (Vite is fine) - the `vercel.json` in this repo overrides the project's framework, build command and output directory on every deployment.

Set these environment variables in the Vercel project:

```
HACKATIME_CLIENT_ID=...
HACKATIME_CLIENT_SECRET=...
HACKATIME_REDIRECT_URI=https://your-domain.com/api/auth/callback
APP_URL=https://your-domain.com
SESSION_SECRET=...
REDIS_URL=...            # Redis connection string (Vercel's Redis integration injects this)
SLACK_BOT_TOKEN=...        # optional, for DMs
```

Register the production callback URL on your Hackatime OAuth app too. The `vercel.json` entry sets a 60s function limit - raise `maxDuration` on paid plans if your heartbeat history is huge. **Redis is required on Vercel**: without `REDIS_URL`, a job started by one function instance is invisible to the next poll. Add the [Redis integration](https://vercel.com/marketplace/redis) (free tier is plenty) and it injects the connection string for you.

## Slack notifications

When a wrapped finishes collecting in the background, the server can ping you:

- **`SLACK_BOT_TOKEN`** - DMs the user by their Hackatime Slack ID (the bot needs `chat:write` and `im:write`).
- **`SLACK_WEBHOOK_URL`** - if no bot token, posts to an incoming webhook channel instead (mentioning the Slack ID when known).

Without either, everything still works - the page just says to come back later instead of promising a DM.

## How the data works

1. `GET /api/auth/login` sends you to Hackatime's `/oauth/authorize` with a CSRF `state`.
2. `/api/auth/callback` exchanges the code at `/oauth/token` and seals the access token into a cookie.
3. `GET /api/wrapped?year=YYYY` returns a finished wrapped from the job store, or starts a background collection job and returns `202` while it runs. The frontend polls until it is done.
4. The background job calls Hackatime's API with that token:
   - `/api/v1/authenticated/me` for the profile
   - `/api/v1/authenticated/api_keys` to get a user API key for the WakaTime-compatible endpoints
   - `/api/v1/users/my/stats` for total time, languages and projects
   - `/api/v1/my/heartbeats` for the editor breakdown (Hackatime's summary endpoints don't compute editors), with the 7-day stats endpoint as a fallback
   - `/api/hackatime/v1/users/current/summaries` for the day-by-day heatmap
   - `/api/v1/authenticated/streak` for the current streak (the longest streak is computed from the daily data) and `/api/v1/authenticated/hours` as extra/fallback data
5. `GET /api/years` probes the last few years with one lightweight `hours` call each, so empty years can be hidden from the picker.
6. The frontend renders the slides and the last slide exports your recap card with `html-to-image`.

API docs: <https://hackatime.hackclub.com/api-docs> · OAuth docs: <https://hackatime.hackclub.com/docs/oauth/oauth-apps>

## Project layout

```
api/index.ts      Vercel Function entrypoint (web-standard fetch -> Elysia)
vercel.json       Vercel config: static frontend + API function
server/           Elysia API
  index.ts        routes, OAuth, static serving
  hackatime.ts    Hackatime API client
  wrapped.ts      aggregation into wrapped data
  jobs.ts         background collection jobs + Redis records
  store.ts        in-memory / Redis abstraction
  slack.ts        "wrapped is ready" notifications
  avatar.ts       profile picture proxy
  demo.ts         deterministic demo wrapped
  session.ts      AES-GCM cookie sealing
  cookies.ts      tiny cookie helpers
web/              SolidJS + Vite frontend
  src/landing.tsx login / landing page
  src/wrapped.tsx deck shell, navigation, year picker, polling
  src/slides.tsx  the actual wrapped slides
  src/components.tsx heatmap, bars, avatar, stats
  src/download.ts PNG export
  src/styles.css  all the vibes
```

## Notes

- The UI uses Hack Club's dark brand theme and flat brand colours (red as the hero) - no gradients - but Space Grotesk + Inter instead of Phantom Sans.
- Wrapped responses are cached in `localStorage` for 30 minutes and refreshed in the background; the cache is cleared on login and logout.
- Access tokens are long-lived; there is no refresh flow.
- The share card is rendered client-side, so it only contains data the browser already has.
- Built with [Hackatime](https://hackatime.hackclub.com). Not affiliated with Spotify, obviously.
