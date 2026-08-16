import {
  centreAttendanceRows,
  centreUtilisationRows,
  examSummaryRows,
  uniqueStudentsRows,
} from './report-rows.util';

describe('report-rows util', () => {
  const exam = {
    exam: {
      id: 'exam-1',
      code: 'MOCK-1',
      name: 'Mock Exam',
      status: 'CLOSED',
      scheduledStartAt: new Date('2026-01-01T09:00:00Z'),
      scheduledEndAt: new Date('2026-01-01T11:00:00Z'),
      passMark: 50,
      maxScore: 100,
    },
    summary: { registered: 10, started: 8, inProgress: 0, submitted: 5, timeExpired: 1, disconnected: 1, abandoned: 1, terminated: 0, absent: 2 },
    performance: { scored: 6, averageScore: 60, passMark: 50, passed: 4, failed: 2, passRate: 67 },
    byCentre: [
      {
        centre: { id: 'c1', centreId: 'CBT-LAG-00001', name: 'Lagos Hub', state: 'Lagos' },
        registered: 10,
        started: 8,
        inProgress: 0,
        submitted: 5,
        timeExpired: 1,
        absent: 2,
      },
    ],
  };

  it('examSummaryRows appends a TOTAL row with summary-level counts', () => {
    const { columns, rows } = examSummaryRows(exam as never);
    expect(columns).toContain('Exam Code');
    const total = rows[rows.length - 1];
    expect(total[3]).toBe('TOTAL');
    expect(total[4]).toBe(10);
    expect(total[8]).toBe(1);
  });

  it('centreAttendanceRows maps one row per exam', () => {
    const { columns, rows } = centreAttendanceRows({
      centre: { id: 'c1', centreId: 'CBT-LAG-00001', name: 'Lagos Hub', state: 'Lagos', city: 'Ikeja' },
      sessions: { total: 8, inProgress: 0, submitted: 5, timeExpired: 1, otherTerminal: 2 },
      byExam: [
        {
          exam: { id: 'e1', code: 'MOCK-1', name: 'Mock Exam', status: 'CLOSED' },
          started: 8,
          inProgress: 0,
          submitted: 5,
          timeExpired: 1,
          otherTerminal: 2,
        },
      ],
    });
    expect(columns[0]).toBe('Centre ID');
    expect(rows[0][0]).toBe('CBT-LAG-00001');
    expect(rows[0][4]).toBe(8);
  });

  it('centreUtilisationRows flattens utilisation fields', () => {
    const { columns, rows } = centreUtilisationRows([
      {
        centre: { id: 'c1', centreId: 'CBT-LAG-00001', name: 'Lagos Hub', state: 'Lagos', city: 'Ikeja', status: 'ACTIVE' },
        declaredCapacity: 50,
        maxConcurrentDevices: 60,
        registeredDevices: 48,
        peakOnlineDevices: 25,
        averageOnlineDevices: 10.5,
        peakInExamDevices: 25,
        totalSessions: 30,
        uniqueStudents: 22,
        utilisationPercent: 50,
      },
    ]);
    expect(columns).toContain('Declared Capacity');
    expect(rows[0][5]).toBe(50);
    expect(rows[0][13]).toBe(50);
  });

  it('centreUtilisationRows blanks a null utilisation percentage', () => {
    const noCapacity = centreUtilisationRows([
      {
        centre: { id: 'c1', centreId: 'CBT-LAG-00001', name: 'Lagos Hub', state: 'Lagos', city: 'Ikeja', status: 'ACTIVE' },
        declaredCapacity: 0,
        maxConcurrentDevices: 60,
        registeredDevices: 48,
        peakOnlineDevices: 25,
        averageOnlineDevices: 10.5,
        peakInExamDevices: 25,
        totalSessions: 30,
        uniqueStudents: 22,
        utilisationPercent: null,
      },
    ]);
    expect(noCapacity.rows[0][13]).toBe('');
  });

  it('uniqueStudentsRows emits key/label/count columns', () => {
    const { columns, rows } = uniqueStudentsRows([
      { key: 'LAG', label: 'Lagos', uniqueStudents: 12 },
    ]);
    expect(columns).toEqual(['Key', 'Label', 'Unique Students']);
    expect(rows[0]).toEqual(['LAG', 'Lagos', 12]);
  });
});
