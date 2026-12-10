import { formatDuration } from './format';
import type { WrappedData } from './types';

interface Candidate {
  when: boolean;
  line: string;
}

/** First matching line wins; conditions are listed most extreme first. */
function pick(candidates: Candidate[], fallback: string): string {
  return candidates.find((candidate) => candidate.when)?.line ?? fallback;
}

export function coverQuip(data: WrappedData): string {
  const hours = data.totalSeconds / 3600;

  return pick(
    [
      { when: hours >= 500, line: 'A heroic amount of code happened this year and it\'s time to relive it.' },
      { when: hours >= 100, line: 'A very respectable pile of code and it\'s time to relive it.' },
      { when: hours > 0, line: 'Every commit counts and it\'s time to relive them.' },
    ],
    "Ready? Let's look back at everything you shipped this year.",
  );
}

/** Tail of "That's N days of your life…". */
export function hoursQuip(data: WrappedData): string {
  const days = data.totalSeconds / 86_400;

  return pick(
    [
      { when: days >= 60, line: '. More than two months of it, straight. Seriously.' },
      { when: days >= 30, line: '. A whole month of it. Well spent.' },
      { when: days >= 7, line: '. More than a week of pure keyboard.' },
    ],
    " typing away. You don't like grass, do you?",
  );
}

export function bestDayQuip(data: WrappedData): string {
  const best = data.bestDay?.seconds ?? 0;
  const average = data.dailyAverageSeconds || 1;
  const ratio = best / average;
  const date = data.bestDay ? new Date(`${data.bestDay.date}T12:00:00`) : null;
  const weekend = date ? [0, 6].includes(date.getDay()) : false;
  const daysAgo = date ? Math.round((Date.now() - date.getTime()) / 86_400_000) : Number.POSITIVE_INFINITY;

  return pick(
    [
      { when: best >= 16 * 3600, line: "A sixteen-hour day, did you fraud? You can tell me but it's not a safe space." },
      { when: best >= 12 * 3600, line: 'A twelve-hour banger, ever heard of grass?' },
      { when: ratio >= 3, line: `That's ${ratio.toFixed(1)}x your average day. You probably got hyperfixated on a bug or new feature, didn't you.` },
      { when: best >= 8 * 3600, line: 'Basically a double shift, please now shower.' },
      { when: weekend, line: 'On a weekend, no less.' },
      { when: daysAgo <= 7, line: 'And it happened this week, fire bro.' },
    ],
    'Your most productive day, probably powered by one hyperfixation.',
  );
}

export function projectQuip(data: WrappedData): string {
  const top = data.topProject;
  const count = data.projects.length;
  const share = top && data.totalSeconds > 0 ? top.seconds / data.totalSeconds : 0;

  return pick(
    [
      { when: !top, line: 'Nothing to rank yet.' },
      { when: share >= 0.6, line: `Full focus on ${top?.name ?? 'that one project'} I see.` },
      { when: count === 1, line: `Just one project this year and it was ${top?.name ?? 'it'}.` },
      { when: count >= 10, line: `${count} projects in rotation, quite a commitment issue you got there.` },
      { when: count >= 5, line: `${count} projects fought for attention and ${top?.name ?? 'One'} came out on top.` },
      { when: share >= 0.35, line: `Top of the pile was ${top?.name ?? 'it'} with ${formatDuration(top?.seconds ?? 0)}.` },
    ],
    `${top?.name ?? 'It'} leads a very respectable pack.`,
  );
}

/** The heading already names the top language, so the quip adds flavour. */
export function languageQuip(data: WrappedData): string {
  const top = data.topLanguage;
  const second = data.languages[1];
  const count = data.languages.length;
  const nearTie = Boolean(top && second && Math.abs(top.percent - second.percent) <= 5);

  return pick(
    [
      { when: (top?.percent ?? 0) >= 70, line: 'One language to rule them all.' },
      { when: nearTie, line: `${top?.name} and ${second?.name} ran neck and neck all year.` },
      { when: count >= 6, line: 'The polyglot allegations are true.' },
      { when: count === 1, line: 'Pure, undiluted love for that one language.' },
    ],
    'A healthy amount of everything else keeps it interesting.',
  );
}

export function editorQuip(data: WrappedData): string {
  const top = data.topEditor;
  const count = data.editors.length;

  return pick(
    [
      { when: (top?.percent ?? 0) >= 70, line: 'Got some loyalty I see. I respect that.' },
      { when: count >= 5, line: `${count} editors this year, variety is the spice.` },
      { when: count === 1, line: 'One editor to rule them all.' },
      { when: (top?.percent ?? 0) >= 40, line: 'There were still a few side pieces along the way.' },
    ],
    'Your editor is stalking you.',
  );
}

export function streakQuip(data: WrappedData): string {
  const current = data.streakDays;
  const longest = data.longestStreakDays;

  if (data.year !== new Date().getFullYear()) {
    return pick(
      [
        { when: longest >= 60, line: "A two-month unbroken run. At this point you just don't interactive with the world do you?" },
        { when: longest >= 30, line: 'A month-long run at its peak; grass was optional this year.' },
        { when: longest >= 7, line: 'Week-long runs, over and over.' },
        { when: longest <= 1, line: "Short sprints, we don't judge." },
      ],
      'A year of showing upm, that kind of consistency compounds.',
    );
  }

  return pick(
    [
      { when: current > longest, line: 'Your current streak outgrew your longest!' },
      { when: current >= 30, line: 'A month and counting; grass is overrated anyway.' },
      { when: current >= 7, line: "Over a week and counting. Don’t touch grass, it ruins the graph." },
      { when: current >= 2, line: 'A few solid days in a row, nice.' },
      { when: current === 0 && longest >= 7, line: 'The streak is resting and so are you. Atleast you got that longest streak still going for you.' },
      { when: current === 0, line: 'Anything but being locked in I see.' },
    ],
    'Current streak, as of right now. Your longest run is the one to beat.',
  );
}
