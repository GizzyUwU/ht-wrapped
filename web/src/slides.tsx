import { For, Show, createSignal, type Component } from 'solid-js';
import { Avatar, BarList, Heatmap, Stat } from './components';
import { downloadNodeAsPng } from './download';
import { daysInYear, formatDate, formatDays, formatDuration, formatNumber, persona } from './format';
import {
  bestDayQuip,
  coverQuip,
  editorQuip,
  hoursQuip,
  languageQuip,
  projectQuip,
  streakQuip,
} from './quip';
import type { WrappedData } from './types';

export interface SlideProps {
  data: WrappedData;
  onReplay?: () => void;
}

function CoverSlide(props: SlideProps) {
  return (
    <article class="slide cover-slide">
      <p class="eyebrow">Hackatime Wrapped</p>
      <h1 class="cover-year">{props.data.year}</h1>
      <div class="cover-user">
        <Avatar name={props.data.user.name} size={64} src={props.data.user.avatarUrl} />
        <div>
          <p class="cover-name">{props.data.user.name}</p>
          <p class="muted">{props.data.user.github ? `@${props.data.user.github}` : 'a year in code'}</p>
        </div>
      </div>
      <p class="cover-copy">{coverQuip(props.data)}</p>
      <p class="slide-hint">press →</p>
    </article>
  );
}

function HoursSlide(props: SlideProps) {
  const parts = () => {
    const total = props.data.totalSeconds;
    return {
      hours: Math.floor(total / 3600),
      minutes: Math.round((total % 3600) / 60),
    };
  };

  return (
    <article class="slide">
      <p class="eyebrow">Time well spent</p>
      <Show
        when={parts().hours > 0}
        fallback={
          <h2 class="giant">
            {formatNumber(parts().minutes)}
            <span class="giant-unit">minutes</span>
          </h2>
        }
      >
        <h2 class="giant">
          {formatNumber(parts().hours)}
          <span class="giant-unit">hours</span>
        </h2>
        <p class="subgiant">and {parts().minutes} minutes. Every one of them counts.</p>
      </Show>
      <p class="lead">
        That's <strong>{formatDays(props.data.totalSeconds)} days</strong> of your life{hoursQuip(props.data)}
      </p>
      <Heatmap days={props.data.days} year={props.data.year} />
      <div class="stat-row">
        <Stat value={formatNumber(props.data.activeDays)} label="active days" />
        <Stat value={formatDuration(props.data.dailyAverageSeconds)} label="per active day" />
        <Stat value={String(props.data.projects.length)} label="projects touched" />
      </div>
    </article>
  );
}

function BestDaySlide(props: SlideProps) {
  return (
    <article class="slide">
      <p class="eyebrow">Peak performance</p>
      <Show
        when={props.data.bestDay}
        fallback={<h2 class="big">No single day stood out. Consistency beats chaos.</h2>}
      >
        {(day) => (
          <>
            <h2 class="big accent-text">{formatDuration(day().seconds)}</h2>
            <p class="lead">
              on <strong>{formatDate(day().date)}</strong>. {bestDayQuip(props.data)}
            </p>
          </>
        )}
      </Show>
      <div class="stat-row">
        <Stat value={formatNumber(props.data.activeDays)} label="days you showed up" />
        <Stat value={formatDuration(props.data.dailyAverageSeconds)} label="average active day" />
        <Stat
          value={`${Math.round((props.data.activeDays / daysInYear(props.data.year)) * 100)}%`}
          label="of the year"
        />
      </div>
    </article>
  );
}

function ProjectsSlide(props: SlideProps) {
  const count = () => props.data.projects.length;

  return (
    <article class="slide">
      <p class="eyebrow">Where the time went</p>
      <Show when={count() > 0} fallback={<h2 class="big">No projects tracked. Mysterious.</h2>}>
        <h2 class="big">
          You had <span class="accent-text">{count()}</span> project{count() === 1 ? '' : 's'} going.
        </h2>
      </Show>
      <Show when={props.data.topProject}>
        <p class="lead">{projectQuip(props.data)}</p>
      </Show>
      <Show
        when={count() > 0}
        fallback={<p class="lead">Once Hackatime sees a project, it will show up here.</p>}
      >
        <BarList entries={props.data.projects} limit={6} />
      </Show>
    </article>
  );
}

function LanguagesSlide(props: SlideProps) {
  return (
    <article class="slide">
      <p class="eyebrow">Your native tongues</p>
      <Show
        when={props.data.topLanguage}
        fallback={<h2 class="big">No language data. Were you coding in binary?</h2>}
      >
        {(language) => (
          <h2 class="big">
            Mostly <span class="accent-text">{language().name}</span>.
          </h2>
        )}
      </Show>
      <Show when={props.data.languages.length > 0}>
        <p class="lead">{languageQuip(props.data)}</p>
      </Show>
      <Show when={props.data.languages.length > 0} fallback={<p class="lead">Nothing to rank yet.</p>}>
        <BarList entries={props.data.languages} limit={7} />
      </Show>
      <p class="footnote">Allegedly. We just count the heartbeats.</p>
    </article>
  );
}

function EditorSlide(props: SlideProps) {
  return (
    <article class="slide">
      <p class="eyebrow">Your weapon of choice</p>
      <Show
        when={props.data.topEditor}
        fallback={<h2 class="big">No editor data this time. Your editors are keeping a low profile.</h2>}
      >
        {(editor) => (
          <>
            <h2 class="big">
              <span class="accent-text">{editor().name}</span>, mostly.
            </h2>
            <p class="lead">
              {formatDuration(editor().seconds)} in {editor().name}. {editorQuip(props.data)}
            </p>
          </>
        )}
      </Show>
      <Show when={props.data.editors.length > 0}>
        <BarList entries={props.data.editors} limit={6} />
      </Show>
      <Show when={props.data.editors.length > 6}>
        <p class="footnote">
          Top 6 of {props.data.editors.length} editors. The rest are between you and your dotfiles.
        </p>
      </Show>
      <Show when={props.data.editorWindow === 'recent'}>
        <p class="footnote">Hackatime only exposes recent editor data over OAuth, so this breakdown is the last 7 days.</p>
      </Show>
      <Show when={props.data.editorWindow === 'partial'}>
        <p class="footnote">
          Hackatime was slow to hand over some months of editor data, so this breakdown covers the parts we could
          collect.
        </p>
      </Show>
    </article>
  );
}

function StreakSlide(props: SlideProps) {
  const activePercent = () =>
    Math.min(100, (props.data.activeDays / daysInYear(props.data.year)) * 100);
  const isCurrentYear = () => props.data.year === new Date().getFullYear();

  return (
    <article class="slide">
      <p class="eyebrow">Momentum</p>
      <div class="streak-row">
        <div class="ring">
          <svg class="ring-svg" viewBox="0 0 120 120" aria-hidden="true">
            <circle class="ring-track" cx="60" cy="60" r="52" />
            <circle
              class="ring-fill"
              cx="60"
              cy="60"
              r="52"
              pathLength={100}
              style={{ 'stroke-dasharray': `${activePercent()} 100` }}
            />
          </svg>
          <div class="ring-inner">
            <span>{Math.round(activePercent())}%</span>
            <small>days active</small>
          </div>
        </div>
        <div class="streak-copy">
          <div class="duo">
            <Show when={isCurrentYear()}>
              <div class="duo-item">
                <p class="duo-value">
                  {formatNumber(props.data.streakDays)}
                  <span class="duo-unit">days</span>
                </p>
                <p class="duo-label">current streak</p>
              </div>
            </Show>
            <div class="duo-item">
              <p class="duo-value">
                {formatNumber(props.data.longestStreakDays)}
                <span class="duo-unit">days</span>
              </p>
              <p class="duo-label">longest streak in {props.data.year}</p>
            </div>
          </div>
          <p class="lead">{streakQuip(props.data)}</p>
        </div>
      </div>
      <div class="stat-row">
        <Stat value={formatNumber(props.data.activeDays)} label="active days this year" />
        <Stat value={formatDuration(props.data.bestDay?.seconds ?? 0)} label="best single day" />
      </div>
    </article>
  );
}

function PersonaSlide(props: SlideProps) {
  const diagnosis = () => persona(props.data);

  return (
    <article class="slide">
      <p class="eyebrow">The diagnosis</p>
      <p class="persona-badge">{diagnosis().badge}</p>
      <h2 class="persona-title">{diagnosis().title}</h2>
      <p class="lead">{diagnosis().blurb}</p>
      <div class="badge-row">
        <span class="pill">{formatDuration(props.data.totalSeconds)} coded</span>
        <span class="pill">{props.data.languages.length} languages</span>
        <span class="pill">{props.data.projects.length} projects</span>
        <span class="pill">{formatNumber(props.data.activeDays)} active days</span>
      </div>
    </article>
  );
}

function shareCells(data: WrappedData): Array<{ label: string; value: string; sub?: string }> {
  return [
    { label: 'Top language', value: data.topLanguage?.name ?? '–' },
    { label: 'Top project', value: data.topProject?.name ?? '–' },
    { label: 'Active days', value: formatNumber(data.activeDays) },
    { label: 'Current streak', value: `${formatNumber(data.streakDays)} days` },
    { label: 'Longest streak', value: `${formatNumber(data.longestStreakDays)} days` },
    {
      label: 'Best day',
      value: formatDuration(data.bestDay?.seconds ?? 0),
      sub: data.bestDay ? formatDate(data.bestDay.date) : undefined,
    },
  ];
}

function ShareSlide(props: SlideProps) {
  let card: HTMLDivElement | undefined;
  const [state, setState] = createSignal<'idle' | 'working' | 'done' | 'error'>('idle');

  async function download() {
    if (!card) return;
    setState('working');
    try {
      await downloadNodeAsPng(card, `hackatime-wrapped-${props.data.year}.png`);
      setState('done');
    } catch (error) {
      console.error('[wrapped] could not render share card:', error);
      setState('error');
    }
  }

  return (
    <article class="slide share-slide">
      <p class="eyebrow">That's a wrap</p>

      <div class="share-card" ref={card}>
        <p class="share-card-eyebrow">Hackatime Wrapped</p>
        <p class="share-card-year">{props.data.year}</p>
        <div class="share-card-user">
          <Avatar name={props.data.user.name} size={40} src={props.data.user.avatarUrl} />
          <div>
            <p class="share-card-name">{props.data.user.name}</p>
            <p class="share-card-handle">{props.data.user.github ? `@${props.data.user.github}` : 'a year in code'}</p>
          </div>
        </div>
        <p class="share-card-total">{formatDuration(props.data.totalSeconds)}</p>
        <p class="share-card-caption">of coding in {props.data.year}</p>
        <div class="share-card-grid">
          <For each={shareCells(props.data)}>
            {(cell) => (
              <div>
                <span>{cell.label}</span>
                <strong>{cell.value}</strong>
                <Show when={cell.sub}>
                  <small>{cell.sub}</small>
                </Show>
              </div>
            )}
          </For>
        </div>
        <Heatmap days={props.data.days} year={props.data.year} compact />
        <p class="share-card-footer">Hackatime Wrapped - https://ht-wrapped.vercel.app</p>
      </div>
{/*·*/}
      <div class="share-actions">
        <button type="button" class="primary-button" onClick={download} disabled={state() === 'working'}>
          {state() === 'working' ? 'Rendering…' : state() === 'done' ? 'Download again' : 'Download the photo'}
        </button>
        <button type="button" class="secondary-button" onClick={() => props.onReplay?.()}>
          Replay
        </button>
      </div>

      <Show when={state() === 'error'}>
        <p class="error-banner">Could not render the image. Try another browser?</p>
      </Show>
    </article>
  );
}

export const slides: Array<Component<SlideProps>> = [
  CoverSlide,
  HoursSlide,
  BestDaySlide,
  ProjectsSlide,
  LanguagesSlide,
  EditorSlide,
  StreakSlide,
  PersonaSlide,
  ShareSlide,
];
