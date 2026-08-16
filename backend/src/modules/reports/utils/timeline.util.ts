/**
 * Pure interval-overlap math for the Centre Utilisation report (spec sections
 * 34-40): peak concurrent count and time-weighted average across a window.
 * Intervals are clamped to [from, to]; an interval with a null end is treated
 * as still running (clamped to the window end).
 */
export interface Interval {
  start: Date;
  end: Date | null;
}

export interface TimelineStats {
  peak: number;
  /** Mean simultaneous count across the window (0 when the window is empty). */
  average: number;
}

export function timelineStats(intervals: Interval[], from: Date, to: Date): TimelineStats {
  const startMs = from.getTime();
  const endMs = to.getTime();
  const totalMs = endMs - startMs;
  if (totalMs <= 0) return { peak: 0, average: 0 };

  interface Event {
    t: number;
    delta: number;
  }
  const events: Event[] = [];
  for (const interval of intervals) {
    const start = Math.max(interval.start.getTime(), startMs);
    const end = interval.end ? Math.min(interval.end.getTime(), endMs) : endMs;
    if (end <= start) continue; // fully outside the window or empty
    events.push({ t: start, delta: 1 }, { t: end, delta: -1 });
  }
  events.sort((a, b) => a.t - b.t || a.delta - b.delta);

  let current = 0;
  let peak = 0;
  let weightedSum = 0;
  let prev = startMs;
  for (const event of events) {
    weightedSum += current * (event.t - prev);
    current += event.delta;
    if (current > peak) peak = current;
    prev = event.t;
  }

  return { peak, average: weightedSum / totalMs };
}
