import { evaluateClearance, isSelectionWindowOpen } from './centre-selection.util';

describe('isSelectionWindowOpen', () => {
  const startsAt = new Date('2026-07-01T00:00:00Z');
  const endsAt = new Date('2026-09-01T00:00:00Z');
  const period = { startsAt, endsAt };

  it('is open while now is inside the period window [startsAt, endsAt)', () => {
    expect(isSelectionWindowOpen(period, new Date('2026-07-01T00:00:00Z'))).toBe(true);
    expect(isSelectionWindowOpen(period, new Date('2026-08-15T12:00:00Z'))).toBe(true);
  });

  it('is closed before the period starts', () => {
    expect(isSelectionWindowOpen(period, new Date('2026-06-30T23:59:59Z'))).toBe(false);
  });

  it('is closed once the period ends', () => {
    expect(isSelectionWindowOpen(period, new Date('2026-09-01T00:00:00Z'))).toBe(false);
    expect(isSelectionWindowOpen(period, new Date('2026-09-02T00:00:00Z'))).toBe(false);
  });
});

describe('evaluateClearance', () => {
  const exam = { status: 'LIVE', availabilityMode: 'SELECTED_CENTRES', bypassCentreClearance: false };

  it('clears a matching selection at the physical centre', () => {
    expect(
      evaluateClearance({
        exam,
        studentActive: true,
        examOfferedAtCentre: true,
        hasCompletedSession: false,
        selection: { centreId: 'centre-1' },
        centreId: 'centre-1',
      }),
    ).toEqual({ code: 'CLEARED' });
  });

  it('rejects an inactive student before anything else', () => {
    expect(
      evaluateClearance({
        exam,
        studentActive: false,
        examOfferedAtCentre: true,
        hasCompletedSession: false,
        selection: { centreId: 'centre-1' },
        centreId: 'centre-1',
      }).code,
    ).toBe('STUDENT_NOT_ACTIVE');
  });

  it('rejects a repeat attempt (already completed) even with a perfect selection', () => {
    expect(
      evaluateClearance({
        exam,
        studentActive: true,
        examOfferedAtCentre: true,
        hasCompletedSession: true,
        selection: { centreId: 'centre-1' },
        centreId: 'centre-1',
      }).code,
    ).toBe('ALREADY_COMPLETED');
  });

  it('rejects a non-live/scheduled exam', () => {
    expect(
      evaluateClearance({
        exam: { ...exam, status: 'PAUSED' },
        studentActive: true,
        examOfferedAtCentre: true,
        hasCompletedSession: false,
        selection: { centreId: 'centre-1' },
        centreId: 'centre-1',
      }).code,
    ).toBe('EXAM_NOT_SCHEDULED');
  });

  it('rejects when the exam is not offered at the authenticating centre', () => {
    expect(
      evaluateClearance({
        exam,
        studentActive: true,
        examOfferedAtCentre: false,
        hasCompletedSession: false,
        selection: { centreId: 'centre-1' },
        centreId: 'centre-1',
      }).code,
    ).toBe('EXAM_NOT_AT_CENTRE');
  });

  it('reports SELECTION_MISSING when the student never selected a centre', () => {
    expect(
      evaluateClearance({
        exam,
        studentActive: true,
        examOfferedAtCentre: true,
        hasCompletedSession: false,
        selection: null,
        centreId: 'centre-1',
      }).code,
    ).toBe('SELECTION_MISSING');
  });

  it('reports SELECTION_MISMATCH with the expected centre when they differ', () => {
    expect(
      evaluateClearance({
        exam,
        studentActive: true,
        examOfferedAtCentre: true,
        hasCompletedSession: false,
        selection: { centreId: 'centre-2' },
        centreId: 'centre-1',
      }),
    ).toEqual({ code: 'SELECTION_MISMATCH', expectedCentreId: 'centre-2' });
  });

  it('suspends the whole clearance check when the platform-wide bypass is on', () => {
    expect(
      evaluateClearance({
        exam: { ...exam, bypassCentreClearance: true },
        studentActive: true,
        examOfferedAtCentre: true,
        hasCompletedSession: false,
        selection: null, // no selection at all
        centreId: 'centre-1',
      }).code,
    ).toBe('CLEARED');
  });
});
