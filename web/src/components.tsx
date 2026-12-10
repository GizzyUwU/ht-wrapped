import { For, Show, createMemo, createSignal } from 'solid-js';
import { colorAt, formatDuration, hashHue, initials } from './format';
import type { RankedEntry, WrappedDay } from './types';

export function Avatar(props: { name: string; size?: number; src?: string | null }) {
  const [broken, setBroken] = createSignal(false);
  const color = () => colorAt(hashHue(props.name));
  const size = () => props.size ?? 64;
  const showImage = () => Boolean(props.src) && !broken();

  return (
    <span
      class="avatar"
      aria-hidden="true"
      style={{
        width: `${size()}px`,
        height: `${size()}px`,
        'font-size': `${size() * 0.34}px`,
        'background-color': color(),
      }}
    >
      <Show when={showImage()} fallback={initials(props.name)}>
        <img class="avatar-image" src={props.src!} alt="" onError={() => setBroken(true)} />
      </Show>
    </span>
  );
}

export function Heatmap(props: { days: WrappedDay[]; year: number; compact?: boolean }) {
  const cells = createMemo(() => {
    const secondsByDate = new Map(props.days.map((day) => [day.date, day.seconds]));
    const max = Math.max(1, ...props.days.map((day) => day.seconds));
    const first = new Date(Date.UTC(props.year, 0, 1));
    const now = new Date();
    const end =
      props.year === now.getFullYear()
        ? new Date(Date.UTC(props.year, now.getMonth(), now.getDate()))
        : new Date(Date.UTC(props.year, 11, 31));

    const result: Array<{ date: string; level: number; seconds: number } | null> = [];
    for (let i = 0; i < first.getUTCDay(); i += 1) result.push(null);

    for (const cursor = new Date(first); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
      const date = cursor.toISOString().slice(0, 10);
      const seconds = secondsByDate.get(date) ?? 0;
      const level = seconds === 0 ? 0 : Math.min(4, Math.ceil((seconds / max) * 4));
      result.push({ date, level, seconds });
    }

    return result;
  });

  return (
    <div
      classList={{ heatmap: true, compact: props.compact }}
      role="img"
      aria-label={`Coding activity for ${props.year}`}
    >
      <For each={cells()}>
        {(cell) =>
          cell ? (
            <span
              class="heatmap-cell"
              data-level={cell.level}
              title={`${cell.date}: ${cell.seconds > 0 ? formatDuration(cell.seconds) : 'no coding'}`}
            />
          ) : (
            <span class="heatmap-cell empty" />
          )
        }
      </For>
    </div>
  );
}

export function BarList(props: { entries: RankedEntry[]; limit?: number }) {
  const visible = () => props.entries.slice(0, props.limit ?? 6);
  const max = () => Math.max(1, ...visible().map((entry) => entry.percent));

  return (
    <ol class="bar-list">
      <For each={visible()}>
        {(entry, index) => (
          <li class="bar-item">
            <div class="bar-head">
              <span class="bar-name">
                <span class="bar-index">{String(index() + 1).padStart(2, '0')}</span>
                {entry.name}
              </span>
              <span class="bar-value">
                {formatDuration(entry.seconds)} · {entry.percent >= 1 ? `${Math.round(entry.percent)}%` : '<1%'}
              </span>
            </div>
            <div class="bar-track">
              <div
                class="bar-fill"
                style={{
                  width: `${Math.max(3, (entry.percent / max()) * 100)}%`,
                  'background-color': colorAt(index()),
                }}
              />
            </div>
          </li>
        )}
      </For>
    </ol>
  );
}

export function Stat(props: { value: string; label: string }) {
  return (
    <div class="stat">
      <span class="stat-value">{props.value}</span>
      <span class="stat-label">{props.label}</span>
    </div>
  );
}
