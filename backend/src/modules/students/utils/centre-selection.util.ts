/**
 * Pure decision logic for the student centre-selection window and the
 * sign-in clearance check (spec section 96). Kept free of NestJS/Prisma
 * so it is trivially unit-testable — services feed it row data and consume
 * the resulting codes. See centre-selection.util.spec.ts for the rules.
 */

export interface SelectionPeriod {
  startsAt: Date;
  endsAt: Date;
}

/** Whether a student may currently self-select their centre for a period (now ∈ [startsAt, endsAt)). */
export function isSelectionWindowOpen(period: SelectionPeriod, now: Date = new Date()): boolean {
  return now >= period.startsAt && now < period.endsAt;
}

export type ClearanceDecision =
  | { code: 'CLEARED' }
  | { code: 'STUDENT_NOT_ACTIVE' }
  | { code: 'ALREADY_COMPLETED' }
  | { code: 'EXAM_NOT_SCHEDULED' }
  | { code: 'EXAM_NOT_AT_CENTRE' }
  | { code: 'SELECTION_MISSING' }
  | { code: 'SELECTION_MISMATCH'; expectedCentreId: string };

export interface ClearanceInput {
  exam: {
    status: string;
    availabilityMode: string;
    bypassCentreClearance: boolean;
  };
  studentActive: boolean;
  /** Exam is offered at the authenticating centre (enabled ExamCentre row, or any active centre under ALL_ACTIVE_CENTRES). */
  examOfferedAtCentre: boolean;
  /** A completed/expired ExamSession already exists for this student × exam (one attempt per exam). */
  hasCompletedSession: boolean;
  /** The student's recorded selection for the exam's PERIOD, if any. */
  selection: { centreId: string } | null;
  /** The centre the student is physically authenticating at. */
  centreId: string;
}

export function evaluateClearance(input: ClearanceInput): ClearanceDecision {
  if (!input.studentActive) return { code: 'STUDENT_NOT_ACTIVE' };
  if (input.hasCompletedSession) return { code: 'ALREADY_COMPLETED' };

  const examAvailable = input.exam.status === 'SCHEDULED' || input.exam.status === 'LIVE';
  if (!examAvailable) return { code: 'EXAM_NOT_SCHEDULED' };
  if (!input.examOfferedAtCentre) return { code: 'EXAM_NOT_AT_CENTRE' };

  // Section 96.4 — platform admin toggle: suspends the clearance check entirely.
  if (input.exam.bypassCentreClearance) return { code: 'CLEARED' };

  // Section 96.2 — the selected/assigned centre must match the physical one.
  if (!input.selection) return { code: 'SELECTION_MISSING' };
  if (input.selection.centreId !== input.centreId) {
    return { code: 'SELECTION_MISMATCH', expectedCentreId: input.selection.centreId };
  }

  return { code: 'CLEARED' };
}

/** Human-facing messages for each clearance code — kept here so the API response stays consistent. */
export const CLEARANCE_MESSAGES: Record<ClearanceDecision['code'], string> = {
  CLEARED: 'Cleared to write.',
  STUDENT_NOT_ACTIVE: 'This student account is not active.',
  ALREADY_COMPLETED: 'This student has already completed this examination.',
  EXAM_NOT_SCHEDULED: 'This examination is not currently scheduled for writing.',
  EXAM_NOT_AT_CENTRE: 'This examination is not offered at this centre.',
  SELECTION_MISSING: 'This student has not selected a writing centre for this period.',
  SELECTION_MISMATCH: 'This student is cleared to write at a different centre.',
};
