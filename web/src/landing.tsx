import { Show, createSignal, onMount } from 'solid-js';
import { clearWrappedCache, fetchMe, logout } from './api';

const errorCopy: Record<string, string> = {
  oauth_not_configured: 'Hackatime OAuth is not configured on this server yet. The demo still works.',
  access_denied: 'You closed the Hackatime consent screen. No hard feelings.',
  invalid_state: 'That login attempt expired or looked fishy. Try again.',
  missing_code: 'Hackatime did not send an authorization code. Try again.',
  token_exchange_failed: 'We could not finish the Hackatime login. Try again in a moment.',
};

export function Landing() {
  const params = new URLSearchParams(window.location.search);
  const error = params.get('error');
  const [authenticated, setAuthenticated] = createSignal(false);
  const currentYear = new Date().getFullYear();

  onMount(async () => {
    setAuthenticated(await fetchMe());
  });

  return (
    <main class="landing">
      <header class="landing-nav">
        <a class="brand" href="/">
          <img class="brand-icon" src="/hackclub-icon.svg" alt="" width="30" height="30" /> Hackatime{' '}
          <span class="brand-sub">Wrapped</span>
        </a>
        <Show when={authenticated()}>
          <button
            type="button"
            class="ghost-button"
            onClick={async () => {
              await logout();
              window.location.href = '/';
            }}
          >
            Log out
          </button>
        </Show>
      </header>

      <section class="hero">
        <p class="eyebrow">{currentYear} · year in code</p>
        <h1>
          Your year,
          <br />
          <span class="accent-text">wrapped.</span>
        </h1>
        <p class="hero-copy">
          Every late-night commit, every "just one more fix", every project you abandoned at 80%. Hackatime kept the
          receipts. Let's make it a story.
        </p>
        <div class="hero-actions">
          <a class="primary-button" href="/api/auth/login" onClick={() => clearWrappedCache()}>
            Log in with Hackatime <span aria-hidden="true">→</span>
          </a>
          <a class="secondary-button" href="/wrapped?demo=1">
            Preview the demo
          </a>
        </div>
        <Show when={authenticated()}>
          <a class="text-link" href="/wrapped">
            You're logged in - open your wrapped →
          </a>
        </Show>
        <Show when={error}>
          {(code) => (
            <p class="error-banner" role="alert">
              {errorCopy[code()] ?? `Login failed (${code()}).`}
            </p>
          )}
        </Show>
      </section>

      <section class="landing-features">
        <article>
          <span class="feature-icon">⏱</span>
          <h2>Hours, honestly</h2>
          <p>Total time, active days, and the one day you went feral.</p>
        </article>
        <article>
          <span class="feature-icon">⌘</span>
          <h2>Your stack</h2>
          <p>Top languages, projects, and the editor you keep coming back to.</p>
        </article>
        <article>
          <span class="feature-icon">▦</span>
          <h2>A shareable card</h2>
          <p>Download the last slide as a photo and post it. Or don't. We won't judge.</p>
        </article>
      </section>

      <footer class="landing-footer">
        <p>
          Built by AI n Gizzy using <a href="https://hackatime.hackclub.com">Hackatime</a> data for statistics. Not affiliated with Spotify, obviously.
        </p>
      </footer>
    </main>
  );
}
