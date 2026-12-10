import type { WrappedData } from './types';

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.round((safe % 3600) / 60);
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

export function formatDays(seconds: number): string {
  const days = seconds / 86400;
  return days >= 100 ? formatNumber(days) : days.toFixed(1);
}

export function formatDate(iso: string): string {
  const date = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

export function hashHue(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) % 360;
  }
  return hash;
}

export function daysInYear(year: number): number {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365;
}

export const PALETTE = ['#ec3750', '#338eda', '#a633d6', '#ff8c37', '#33d6a6', '#5bc0de', '#f1c40f'];

export function colorAt(index: number): string {
  return PALETTE[index % PALETTE.length]!;
}

export interface Persona {
  title: string;
  badge: string;
  blurb: string;
}

export function persona(data: WrappedData): Persona {
  const averageHours = data.dailyAverageSeconds / 3600;
  const topLanguage = data.topLanguage?.name;
  const topProject = data.topProject?.name;

  if (data.languages.length >= 6) {
    return {
      title: 'The Polyglot',
      badge: `${data.languages.length} languages`,
      blurb: `You refuse to commit to one language. ${topLanguage ?? 'Something new'} leads the pack, but the pack is huge.`,
    };
  }

  if (averageHours >= 4) {
    return {
      title: 'The Deep Worker',
      badge: `${averageHours.toFixed(1)}h per active day`,
      blurb: `When you sit down, you stay down. ${formatDuration(data.totalSeconds)} of pure focus this year.`,
    };
  }

  if (data.streakDays >= 30) {
    return {
      title: 'The Unstoppable',
      badge: `${data.streakDays}-day streak`,
      blurb: 'Consistency is your superpower. The streak speaks for itself.',
    };
  }

  if (data.activeDays >= 250) {
    return {
      title: 'The Grinder',
      badge: `${formatNumber(data.activeDays)} active days`,
      blurb: 'You showed up almost every single day. Respect.',
    };
  }

  if (data.totalSeconds >= 100 * 3600) {
    return {
      title: 'The Shipper',
      badge: `${formatDuration(data.totalSeconds)} coded`,
      blurb: `${topProject ?? 'Your projects'} got a lot of love this year. Keep shipping.`,
    };
  }

  return {
    title: 'The Explorer',
    badge: 'Just getting started',
    blurb: 'Every legend starts somewhere. This is your origin story.',
  };
}
