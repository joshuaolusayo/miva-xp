import {
  CentreStatus,
  DeviceStatus,
  ExamAvailabilityMode,
  ExamSessionStatus,
  ExamStatus,
  ExportFormat,
  ExportStatus,
  OperationalAlertSeverity,
  OperationalAlertType,
  QuestionType,
  ReportType,
  StudentStatus,
  UserRole,
  UserStatus,
} from '@shared/enums';

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface Centre {
  id: string;
  centreId: string;
  name: string;
  organisationName?: string | null;
  state: string;
  city: string;
  address: string;
  latitude?: string | number | null;
  longitude?: string | number | null;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  declaredCapacity: number;
  maxConcurrentDevices: number;
  status: CentreStatus;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Exam {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  instructions?: string | null;
  scheduledStartAt: string;
  scheduledEndAt: string;
  durationSeconds: number;
  maxScore?: number | null;
  passMark?: number | null;
  availabilityMode: ExamAvailabilityMode;
  status: ExamStatus;
  version: number;
  /** Exam period this exam belongs to — centre selection is per period, not per exam. */
  periodId?: string | null;
  period?: ExamPeriod | null;
  /** Per-examination platform-wide bypass: any student may write at any centre (spec 96.4). */
  bypassCentreClearance: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { examCentres: number; examSessions: number };
  /** Only present on the single-exam detail response (GET /exams/:id) — counts only the CURRENT version's questions. */
  questionCount?: number;
  examCentres?: ExamCentreAssignment[];
}

export interface ExamPeriod {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  createdAt: string;
  updatedAt: string;
  _count?: { exams: number; selections: number };
  exams?: { id: string; code: string; name: string; status: ExamStatus; scheduledStartAt: string }[];
}

export interface ExamQuestionRecord {
  id: string;
  examId: string;
  questionNumber: number;
  questionType: QuestionType;
  questionText: string;
  options?: Record<string, string> | null;
  correctAnswer: string;
  marks: number;
  version: number;
}

export interface ExamCentreAssignment {
  id: string;
  examId: string;
  centreId: string;
  enabled: boolean;
  capacity?: number | null;
  centre: { id: string; centreId: string; name: string; state: string; status: CentreStatus; maxConcurrentDevices: number };
}

export interface QuestionImportResult {
  version: number;
  imported: number;
}

export interface QuestionImportRowError {
  row: number;
  errors: string[];
}

export interface DeviceRecord {
  id: string;
  deviceIdentifier: string;
  centreId: string;
  metadata?: Record<string, unknown> | null;
  firstSeenAt: string;
  lastSeenAt: string;
  status: DeviceStatus;
  centre?: { id: string; centreId: string; name: string };
}

export interface DeviceSummary {
  total: number;
  byStatus: Record<DeviceStatus, number>;
  capacity: number | null;
}

export interface PortalUserRecord {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  permissions: string[];
  status: UserStatus;
  mustChangePassword: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId?: string | null;
  actorType?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  createdAt: string;
  actor?: { id: string; name: string; email: string } | null;
}

export interface Student {
  id: string;
  studentIdentifier: string;
  name: string;
  email?: string | null;
  status: StudentStatus;
  mustChangePassword: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

// --- Monitoring & attendance (Phase 6) ------------------------------------

export interface LiveExamRow {
  exam: { id: string; code: string; name: string; status: string; scheduledStartAt: string; scheduledEndAt: string };
  registered: number;
  started: number;
  inProgress: number;
  submitted: number;
  timeExpired: number;
  absent: number;
  activeCentres: number;
  devicesInUse: number;
  onlineDevices: number;
}

export interface AttendanceCentreRow {
  centre: { id: string; centreId: string; name: string; state: string } | null;
  registered: number;
  started: number;
  inProgress: number;
  submitted: number;
  timeExpired: number;
  otherTerminal: number;
  absent: number;
}

export interface ExamAttendance {
  exam: { id: string; code: string; name: string; status: string; scheduledStartAt: string; scheduledEndAt: string };
  registered: number;
  started: number;
  inProgress: number;
  submitted: number;
  timeExpired: number;
  otherTerminal: number;
  absent: number;
  byCentre: AttendanceCentreRow[];
}

export interface LiveSession {
  id: string;
  status: ExamSessionStatus;
  startedAt: string;
  expectedEndAt: string;
  student: { id: string; studentIdentifier: string; name: string };
  exam?: { id: string; code: string; name: string };
  centre: { id: string; centreId: string; name: string } | null;
  deviceIdentifier: string | null;
}

export interface ExamMonitoring {
  exam: { id: string; code: string; name: string; status: string; scheduledStartAt: string; scheduledEndAt: string; availabilityMode: string };
  attendance: ExamAttendance;
  devices: { onlineDevices: number; devicesInUse: number; available: number };
  liveSessions: LiveSession[];
}

export interface CentreMonitoringRow {
  centre: { id: string; centreId: string; name: string; state: string; city: string; status: string };
  capacity: number;
  online: number;
  inExam: number;
  available: number;
  writingNow: number;
}

export interface CentreMonitoring {
  centre: {
    id: string;
    centreId: string;
    name: string;
    state: string;
    city: string;
    address: string;
    contactName: string;
    contactPhone: string;
    contactEmail: string;
    declaredCapacity: number;
    maxConcurrentDevices: number;
    status: string;
  };
  devices: { online: number; inExam: number; available: number };
  liveSessions: LiveSession[];
}

export interface CentreAttendance {
  centre: { id: string; centreId: string; name: string; state: string; city: string };
  sessions: { total: number; inProgress: number; submitted: number; timeExpired: number; otherTerminal: number };
  byExam: {
    exam: { id: string; code: string; name: string; status: string } | null;
    started: number;
    inProgress: number;
    submitted: number;
    timeExpired: number;
    otherTerminal: number;
  }[];
}

export type StudentRosterStatus = ExamSessionStatus | 'ABSENT';

export interface StudentRosterRow {
  student: { id: string; studentIdentifier: string; name: string };
  centre: { id: string; centreId: string; name: string } | null;
  status: StudentRosterStatus;
  startedAt: string | null;
  expectedEndAt: string | null;
  endedAt: string | null;
  score: number | null;
  deviceIdentifier: string | null;
}

export interface ExamStudentRoster {
  exam: { id: string; code: string; name: string; status: string; scheduledStartAt: string; scheduledEndAt: string };
  counts: { total: number; writingNow: number; submitted: number; timeExpired: number; otherTerminal: number; absent: number };
  items: StudentRosterRow[];
}

export interface OperationalAlertRecord {
  id: string;
  type: OperationalAlertType;
  severity: OperationalAlertSeverity;
  centreId?: string | null;
  examId?: string | null;
  message: string;
  metadata?: Record<string, unknown> | null;
  acknowledgedAt?: string | null;
  acknowledgedBy?: string | null;
  createdAt: string;
  centre?: { id: string; centreId: string; name: string } | null;
  exam?: { id: string; code: string; name: string } | null;
}

// ── Phase 7: Reports & Exports ───────────────────────────────────────────

export interface ReportExamSummary {
  exam: {
    id: string;
    code: string;
    name: string;
    status: string;
    scheduledStartAt: string;
    scheduledEndAt: string;
    passMark: number | null;
    maxScore: number | null;
  };
  summary: {
    registered: number;
    started: number;
    inProgress: number;
    submitted: number;
    timeExpired: number;
    disconnected: number;
    abandoned: number;
    terminated: number;
    absent: number;
  };
  performance: {
    scored: number;
    averageScore: number | null;
    passMark: number | null;
    passed: number;
    failed: number | null;
    passRate: number | null;
  };
  byCentre: {
    centre: { id: string; centreId: string; name: string; state: string } | null;
    registered: number;
    started: number;
    inProgress: number;
    submitted: number;
    timeExpired: number;
    absent: number;
  }[];
}

export type ReportCentreAttendance = CentreAttendance;

export interface ReportCentreUtilisationRow {
  centre: { id: string; centreId: string; name: string; state: string; city: string; status: string };
  declaredCapacity: number;
  maxConcurrentDevices: number;
  registeredDevices: number;
  peakOnlineDevices: number;
  averageOnlineDevices: number;
  peakInExamDevices: number;
  totalSessions: number;
  uniqueStudents: number;
  utilisationPercent: number | null;
}

export interface ReportUniqueStudentsRow {
  key: string;
  label: string;
  uniqueStudents: number;
}

export interface ExportJobRecord {
  id: string;
  reportType: ReportType;
  format: ExportFormat;
  params?: Record<string, unknown> | null;
  requestedBy?: { id: string; email: string; name: string | null } | null;
  fileName: string;
  mimeType: string;
  status: ExportStatus;
  requestedAt: string;
  startedAt?: string | null;
  completedAt?: string | null;
  expiresAt?: string | null;
  sizeBytes?: number | null;
  rowCount?: number | null;
  errorMessage?: string | null;
}
