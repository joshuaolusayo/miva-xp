/**
 * Plain data shapes produced by ReportsService (JSON data endpoints and the
 * export pipeline share these — the export pipeline maps them to rows via
 * report-rows.util.ts).
 */
export interface ExamSummaryData {
  exam: {
    id: string;
    code: string;
    name: string;
    status: string;
    scheduledStartAt: Date;
    scheduledEndAt: Date;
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

export interface CentreAttendanceData {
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

export interface CentreUtilisationRow {
  centre: {
    id: string;
    centreId: string;
    name: string;
    state: string;
    city: string;
    status: string;
  };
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

export interface UniqueStudentsRow {
  key: string;
  label: string;
  uniqueStudents: number;
}
