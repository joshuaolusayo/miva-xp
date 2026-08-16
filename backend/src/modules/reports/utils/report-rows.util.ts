import { ReportRow } from './export-format.util';
import {
  CentreAttendanceData,
  CentreUtilisationRow,
  ExamSummaryData,
  UniqueStudentsRow,
} from '../report-data.types';

/** Pure mappers from report data objects → flat row grids for CSV/XLSX serialisation. */

export function examSummaryRows(data: ExamSummaryData): ReportRow {
  const columns = [
    'Exam Code',
    'Exam Name',
    'Centre ID',
    'Centre Name',
    'Registered',
    'Started',
    'In Progress',
    'Submitted',
    'Time Expired',
    'Absent',
  ];
  const rows = data.byCentre.map((c) => [
    data.exam.code,
    data.exam.name,
    c.centre?.centreId ?? '',
    c.centre?.name ?? 'Unassigned',
    c.registered,
    c.started,
    c.inProgress,
    c.submitted,
    c.timeExpired,
    c.absent,
  ]);
  rows.push([
    data.exam.code,
    data.exam.name,
    '',
    'TOTAL',
    data.summary.registered,
    data.summary.started,
    data.summary.inProgress,
    data.summary.submitted,
    data.summary.timeExpired,
    data.summary.absent,
  ]);
  return { columns, rows };
}

export function centreAttendanceRows(data: CentreAttendanceData): ReportRow {
  const columns = [
    'Centre ID',
    'Centre Name',
    'Exam Code',
    'Exam Name',
    'Started',
    'In Progress',
    'Submitted',
    'Time Expired',
    'Other Terminal',
  ];
  const rows = data.byExam.map((e) => [
    data.centre.centreId,
    data.centre.name,
    e.exam?.code ?? '',
    e.exam?.name ?? 'Unknown examination',
    e.started,
    e.inProgress,
    e.submitted,
    e.timeExpired,
    e.otherTerminal,
  ]);
  return { columns, rows };
}

export function centreUtilisationRows(rows: CentreUtilisationRow[]): ReportRow {
  const columns = [
    'Centre ID',
    'Centre Name',
    'State',
    'City',
    'Status',
    'Declared Capacity',
    'Max Concurrent Devices',
    'Registered Devices',
    'Peak Online Devices',
    'Average Online Devices',
    'Peak In-Exam Devices',
    'Total Sessions',
    'Unique Students',
    'Utilisation (%)',
  ];
  return {
    columns,
    rows: rows.map((r) => [
      r.centre.centreId,
      r.centre.name,
      r.centre.state,
      r.centre.city,
      r.centre.status,
      r.declaredCapacity,
      r.maxConcurrentDevices,
      r.registeredDevices,
      r.peakOnlineDevices,
      r.averageOnlineDevices,
      r.peakInExamDevices,
      r.totalSessions,
      r.uniqueStudents,
      r.utilisationPercent === null ? '' : r.utilisationPercent,
    ]),
  };
}

export function uniqueStudentsRows(rows: UniqueStudentsRow[]): ReportRow {
  return {
    columns: ['Key', 'Label', 'Unique Students'],
    rows: rows.map((r) => [r.key, r.label, r.uniqueStudents]),
  };
}
