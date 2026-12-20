const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function toEpoch(iso: string | undefined): number | undefined {
  if (!iso) return undefined;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? undefined : t;
}

/**
 * duration = completionTime - startTime. While running, `now` is used as the upper bound.
 * Returns undefined when the resource has not started yet.
 */
export function durationMs(start?: string, end?: string, now: number = Date.now()): number | undefined {
  const s = toEpoch(start);
  if (s === undefined) return undefined;
  const e = toEpoch(end) ?? now;
  return Math.max(0, e - s);
}

/** Compact, fixed-width-friendly duration for badges: `850ms`, `42s`, `3m 07s`, `1h 04m`, `2d 3h`. */
export function formatDuration(ms: number | undefined): string {
  if (ms === undefined) return '—';
  if (ms < SECOND) return `${Math.round(ms)}ms`;
  if (ms < MINUTE) return `${Math.floor(ms / SECOND)}s`;
  if (ms < HOUR) {
    const m = Math.floor(ms / MINUTE);
    const s = Math.floor((ms % MINUTE) / SECOND);
    return `${m}m ${String(s).padStart(2, '0')}s`;
  }
  if (ms < DAY) {
    const h = Math.floor(ms / HOUR);
    const m = Math.floor((ms % HOUR) / MINUTE);
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / HOUR);
  return `${d}d ${h}h`;
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto', style: 'short' });

export function formatRelative(iso: string | undefined, now: number = Date.now()): string {
  const t = toEpoch(iso);
  if (t === undefined) return '—';
  const diff = t - now;
  const abs = Math.abs(diff);
  if (abs < MINUTE) return rtf.format(Math.round(diff / SECOND), 'second');
  if (abs < HOUR) return rtf.format(Math.round(diff / MINUTE), 'minute');
  if (abs < DAY) return rtf.format(Math.round(diff / HOUR), 'hour');
  return rtf.format(Math.round(diff / DAY), 'day');
}

const absFmt = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'medium',
});

export function formatAbsolute(iso: string | undefined): string {
  const t = toEpoch(iso);
  return t === undefined ? '—' : absFmt.format(t);
}

export function shortSha(sha: string | undefined, len = 7): string | undefined {
  return sha ? sha.slice(0, len) : undefined;
}
