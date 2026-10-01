/** Response types for the Phase 5 exam flow endpoints. Kept aligned with the
 *  backend services that produce them — see backend/src/modules/exam-* */

export type ExamStatus = 'SCHEDULED' | 'LIVE' | 'COMPLETED' | 'CLOSED' | 'DRAFT' | 'PAUSED';

export interface CentreExamLink {
  examId: string;
  capacity: number | null;
  exam: {
    id: string;
    code: string;
    name: string;
    instructions?: string | null;
    status: ExamStatus;
    scheduledStartAt: string;
    scheduledEndAt: string;
    durationSeconds: number;
    availabilityMode: 'ALL_ACTIVE_CENTRES' | 'SELECTED_CENTRES';
    _count?: { examQuestions: number };
  };
}

export interface ValidateCentreAccessResult {
  cleared: boolean;
  code: string;
  message: string;
  expectedCentreId?: string;
  expectedCentre?: { id: string; centreId: string; name: string; city: string; state: string } | null;
  student: { id: string; studentIdentifier: string; name: string };
  exam: { id: string; code: string; name: string };
}

export type WritingMode = 'CENTRE' | 'HOME' | 'UNDECIDED';

/** GET /students/me/selections/:periodId — the student's "where am I writing?" state for one period. */
export interface PeriodWritingStatus {
  periodId: string;
  mode: WritingMode;
  windowOpen: boolean;
  homePreference: { id: string; note: string | null; createdAt: string } | null;
  selection: {
    id: string;
    centreId: string;
    source: 'SELF_SELECTED' | 'ADMIN_REASSIGNED';
    centre: { id: string; centreId: string; name: string; city: string; state: string };
  } | null;
}

export interface AvailableExam {
  id: string;
  code: string;
  name: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  durationSeconds: number;
  instructions?: string | null;
  status: ExamStatus;
  questionCount: number;
  periodId: string | null;
  period: ExamPeriod | null;
  selectionWindowOpen: boolean;
  bypassCentreClearance: boolean;
  /** Where this student will write for the exam's PERIOD (a centre selection wins over a home declaration). */
  preference: WritingMode;
  selection: {
    centreId: string;
    source: 'SELF_SELECTED' | 'ADMIN_REASSIGNED';
    centre: { id: string; name: string; city: string; state: string };
  } | null;
}

export interface ExamPeriod {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  _count?: { exams: number; selections: number };
}

export interface StudentCentreSelection {
  id: string;
  periodId: string;
  centreId: string;
  source: 'SELF_SELECTED' | 'ADMIN_REASSIGNED';
  period: { id: string; name: string; startsAt: string; endsAt: string };
  centre: { id: string; centreId: string; name: string; city: string; state: string };
}

export interface StudentCentreOption {
  id: string;
  centreId: string;
  name: string;
  city: string;
  state: string;
  declaredCapacity: number;
}

export interface ExamQuestion {
  id: string;
  questionNumber: number;
  questionType: 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'ESSAY';
  questionText: string;
  options?: Record<string, string> | null;
  marks: number;
}

export interface ExamSessionDetail {
  id: string;
  exam: { id: string; code: string; name: string; instructions?: string | null };
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'TIME_EXPIRED';
  startedAt: string;
  expectedEndAt: string;
  remainingSeconds: number;
  score: number | null;
  questions: ExamQuestion[];
  answered: { questionId: string; answer?: string | null }[];
}

export interface ExamSessionSummary {
  id: string;
  status: string;
  startedAt: string;
  score: number | null;
  exam: { id: string; code: string; name: string; passMark: number | null };
}

export interface SubmitResult {
  id: string;
  exam: { code: string; name: string };
  status: 'SUBMITTED' | 'TIME_EXPIRED';
  endedAt: string | null;
  expectedEndAt: string;
  score: number | null;
  totalMarks: number;
  answered: number;
  passed: boolean | null;
}
