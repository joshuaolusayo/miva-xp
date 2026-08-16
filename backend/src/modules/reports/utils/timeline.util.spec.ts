import { timelineStats } from './timeline.util';

describe('timelineStats', () => {
  const from = new Date('2026-01-01T00:00:00Z');
  const to = new Date('2026-01-01T01:00:00Z'); // 60 minutes

  it('returns zero for an empty window or empty intervals', () => {
    expect(timelineStats([], from, to)).toEqual({ peak: 0, average: 0 });
    expect(timelineStats([{ start: to, end: null }], from, to)).toEqual({ peak: 0, average: 0 });
  });

  it('computes peak and time-weighted average for staggered intervals', () => {
    // device A: 00:00-00:30, device B: 00:15-01:00, device C: 00:45-01:00
    const stats = timelineStats(
      [
        { start: new Date('2026-01-01T00:00:00Z'), end: new Date('2026-01-01T00:30:00Z') },
        { start: new Date('2026-01-01T00:15:00Z'), end: new Date('2026-01-01T01:00:00Z') },
        { start: new Date('2026-01-01T00:45:00Z'), end: null },
      ],
      from,
      to,
    );
    // counts over the hour: 15min*1 + 15min*2 + 15min*1 + 15min*2 = 90 device-minutes / 60 = 1.5
    expect(stats.peak).toBe(2);
    expect(stats.average).toBeCloseTo(1.5, 5);
  });

  it('clamps intervals that spill outside the window', () => {
    const stats = timelineStats(
      [
        { start: new Date('2025-12-31T23:00:00Z'), end: new Date('2026-01-01T00:30:00Z') }, // overlaps first half
        { start: new Date('2026-01-01T00:30:00Z'), end: new Date('2026-01-02T00:00:00Z') }, // overlaps second half
      ],
      from,
      to,
    );
    expect(stats.peak).toBe(1);
    expect(stats.average).toBeCloseTo(1, 5);
  });

  it('handles an interval that spans the entire window', () => {
    const stats = timelineStats([{ start: from, end: to }], from, to);
    expect(stats.peak).toBe(1);
    expect(stats.average).toBeCloseTo(1, 5);
  });

  it('does not count an interval that ended before the window', () => {
    const stats = timelineStats([{ start: new Date('2025-12-01T00:00:00Z'), end: new Date('2025-12-01T01:00:00Z') }], from, to);
    expect(stats.peak).toBe(0);
    expect(stats.average).toBe(0);
  });

  it('returns zeros for an inverted window', () => {
    expect(timelineStats([{ start: from, end: null }], to, from)).toEqual({ peak: 0, average: 0 });
  });
});
