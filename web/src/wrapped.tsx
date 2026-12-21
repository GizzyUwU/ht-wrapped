import { For, Show, createEffect, createMemo, createResource, createSignal, onCleanup, onMount } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import { ApiError, clearWrappedCache, fetchWrapped, fetchYears, type PendingWrapped } from './api';
import { slides } from './slides';
import type { WrappedData } from './types';

function errorMessage(error: ApiError): string {
  switch (error.message) {
    case 'not_authenticated':
      return 'Log in with Hackatime and we will build your wrapped.';
    case 'session_expired':
      return 'Your Hackatime session expired. Log in again and we will pick up where you left off.';
    case 'hackatime_unavailable':
      return 'Hackatime is not answering right now. Give it a minute and retry.';
    case 'invalid_year':
      return 'That year is not available yet.';
    case 'still_collecting':
      return 'This is taking longer than expected. Give it a minute and try again.';
    default:
      return error.message || 'Something went wrong.';
  }
}

export function WrappedView() {
  const params = new URLSearchParams(window.location.search);
  const demo = params.get('demo') === '1';
  const currentYear = new Date().getFullYear();
  const initialYear = Number(params.get('year')) || currentYear;

  const initialSlide = Math.min(
    slides.length - 1,
    Math.max(0, (Number(params.get('slide')) || 1) - 1),
  );

  const [year, setYear] = createSignal(initialYear);
  const [index, setIndex] = createSignal(initialSlide);
  const [pending, setPending] = createSignal<PendingWrapped | null>(null);
  const [data, { refetch, mutate }] = createResource<WrappedData, number>(year, (value, info) =>
    fetchWrapped(value, demo, {
      retry: info.refetching === true,
      isActive: () => year() === value,
      onFresh: (fresh) => {
        if (year() === value) mutate(fresh);
      },
      onPending: (job) => {
        if (year() === value) setPending(job);
      },
    }),
  );

  // /wrapped is a static route, so an unauthenticated visitor can land here
  // directly. A 401 means there is no usable session: send them back home.
  createEffect(() => {
    const error = data.error;
    if (error instanceof ApiError && error.status === 401) {
      window.location.replace('/');
    }
  });

  const total = slides.length;
  const canPrev = () => index() > 0;
  const canNext = () => index() < total - 1;

  const [yearSummaries] = createResource(() => fetchYears(demo));

  const years = createMemo(() => {
    const fallback = Array.from({ length: 5 }, (_, i) => currentYear - i);
    const summaries = yearSummaries();

    // Hide years without any coding activity; keep the selected year visible.
    const visible = summaries
      ? summaries.filter((summary) => summary.totalSeconds === null || summary.totalSeconds > 0).map((summary) => summary.year)
      : fallback;

    return visible.includes(year()) ? visible : [year(), ...visible];
  });

  function goTo(next: number) {
    const clamped = Math.min(total - 1, Math.max(0, next));
    setIndex(clamped);
    const url = new URL(window.location.href);
    if (clamped === 0) url.searchParams.delete('slide');
    else url.searchParams.set('slide', String(clamped + 1));
    window.history.replaceState(null, '', url);
  }

  function go(delta: number) {
    goTo(index() + delta);
  }

  function chooseYear(next: number) {
    setPending(null);
    setYear(next);
    goTo(0);
    const url = new URL(window.location.href);
    url.searchParams.set('year', String(next));
    window.history.replaceState(null, '', url);
  }

  onMount(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      const typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
      const interactive = typing || tag === 'BUTTON' || tag === 'A';

      if (!typing && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
        event.preventDefault();
        go(event.key === 'ArrowRight' ? 1 : -1);
        return;
      }

      if (!interactive && (event.key === ' ' || event.key === 'Enter')) {
        event.preventDefault();
        go(1);
      }
    };
    window.addEventListener('keydown', onKey);
    onCleanup(() => window.removeEventListener('keydown', onKey));
  });

  return (
    <main class="wrapped">
      <header class="wrapped-topbar">
        <a class="brand" href="/">
          <img class="brand-icon" src="/hackclub-icon.svg" alt="" width="30" height="30" /> Hackatime{' '}
          <span class="brand-sub">Wrapped</span>
        </a>
        <div class="wrapped-year" role="group" aria-label="Choose a year">
          <For each={years()}>
            {(value) => (
              <button
                type="button"
                classList={{ chip: true, active: year() === value }}
                onClick={() => chooseYear(value)}
              >
                {value}
              </button>
            )}
          </For>
        </div>
        <Show when={demo}>
          <span class="demo-pill">demo data</span>
        </Show>
      </header>

      <Show when={demo && data()}>
        <p class="demo-banner">
          You're looking at demo data.{' '}
          <a href="/api/auth/login" onClick={() => clearWrappedCache()}>
            Log in
          </a>{' '}
          for your own wrapped.
        </p>
      </Show>

      <Show when={data.loading}>
        <section class="wrapped-loading">
          <div class="spinner" />
          <p class="pending-title">{pending() ? 'Still collecting your year…' : 'Summoning your year…'}</p>
          <Show when={pending()}>
            {(job) => (
              <>
                <p class="pending-note">
                  You can close this tab
                  {job().canNotify ? " - we'll send you a Slack DM when it's ready" : ' and come back later'}.
                </p>
                <p class="footnote">Lots of heartbeats take a minute. This page keeps checking for you.</p>
              </>
            )}
          </Show>
        </section>
      </Show>

      <Show when={data.error && !(data.error instanceof ApiError && data.error.status === 401)}>
        {(error) => {
          const apiError = () => error() as ApiError;
          return (
            <section class="wrapped-error">
              <h1>Well, this is awkward.</h1>
              <p>{errorMessage(apiError())}</p>
              <div class="hero-actions">
                <button type="button" class="primary-button" onClick={() => refetch(true)}>
                  Try again
                </button>
                <a class="secondary-button" href="/">
                  Back home
                </a>
              </div>
            </section>
          );
        }}
      </Show>

      <Show when={!data.loading}>
        <Show when={data()}>
          <>
            <section class="deck" aria-live="polite">
              <div class="deck-progress">
                <div class="deck-progress-bar" style={{ width: `${((index() + 1) / total) * 100}%` }} />
              </div>
              <div class="slide-stage">
                <Dynamic component={slides[index()]} data={data()!} onReplay={() => goTo(0)} />
              </div>
            </section>

            <nav class="deck-nav" aria-label="Wrapped slides">
              <button
                type="button"
                class="nav-button"
                onClick={() => go(-1)}
                disabled={!canPrev()}
                aria-label="Previous slide"
              >
                ←
              </button>
              <div class="dots">
                <For each={slides}>
                  {(_, i) => (
                    <button
                      type="button"
                      classList={{ dot: true, active: i() === index() }}
                      onClick={() => goTo(i())}
                      aria-label={`Go to slide ${i() + 1}`}
                    />
                  )}
                </For>
              </div>
              <button
                type="button"
                class="nav-button"
                onClick={() => go(1)}
                disabled={!canNext()}
                aria-label="Next slide"
              >
                →
              </button>
            </nav>

            <p class="deck-hint">use ← → or click around</p>
          </>
        </Show>
      </Show>
    </main>
  );
}
