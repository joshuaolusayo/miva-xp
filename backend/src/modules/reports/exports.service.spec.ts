import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ExportFormat, ExportStatus, ReportType, UserRole } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { ExportsService } from './exports.service';
import { ReportsService } from './reports.service';
import { ExportStorageService } from './export-storage.service';

const attendanceData = {
  centre: { id: 'c1', centreId: 'CBT-LAG-00001', name: 'Lagos Hub', state: 'Lagos', city: 'Ikeja' },
  sessions: { total: 1, inProgress: 0, submitted: 0, timeExpired: 0, otherTerminal: 0 },
  byExam: [
    {
      exam: { id: 'e1', code: 'MOCK-1', name: 'Mock Exam', status: 'CLOSED' },
      started: 1,
      inProgress: 0,
      submitted: 0,
      timeExpired: 0,
      otherTerminal: 0,
    },
  ],
};

describe('ExportsService', () => {
  let service: ExportsService;
  let prisma: {
    exportJob: { create: jest.Mock; findMany: jest.Mock; findUnique: jest.Mock; updateMany: jest.Mock; update: jest.Mock; delete: jest.Mock; count: jest.Mock };
  };
  let reports: {
    examSummary: jest.Mock;
    centreAttendance: jest.Mock;
    centreUtilisation: jest.Mock;
    uniqueStudents: jest.Mock;
  };
  let storage: { save: jest.Mock; read: jest.Mock; remove: jest.Mock };

  const jobFixture = (overrides: Partial<Record<string, unknown>> = {}) => ({
    id: 'job-1',
    reportType: ReportType.CENTRE_ATTENDANCE,
    format: ExportFormat.CSV,
    params: { centreId: 'c1' },
    requestedById: 'u1',
    fileName: 'centre-attendance.csv',
    mimeType: 'text/csv; charset=utf-8',
    status: ExportStatus.QUEUED,
    requestedAt: new Date('2026-01-01T00:00:00Z'),
    startedAt: null,
    completedAt: null,
    expiresAt: null,
    filePath: null,
    sizeBytes: null,
    rowCount: null,
    errorMessage: null,
    ...overrides,
  });

  beforeEach(async () => {
    prisma = {
      exportJob: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        updateMany: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
    };
    reports = {
      examSummary: jest.fn().mockResolvedValue({
        exam: { id: 'e1', code: 'MOCK-1', name: 'Mock Exam', status: 'CLOSED', scheduledStartAt: new Date(), scheduledEndAt: new Date(), passMark: 50, maxScore: 100 },
        summary: { registered: 1, started: 1, inProgress: 0, submitted: 0, timeExpired: 0, disconnected: 0, abandoned: 0, terminated: 0, absent: 0 },
        performance: { scored: 0, averageScore: null, passMark: 50, passed: 0, failed: 0, passRate: null },
        byCentre: [
          {
            centre: { id: 'c1', centreId: 'CBT-LAG-00001', name: 'Lagos Hub', state: 'Lagos' },
            registered: 1, started: 1, inProgress: 0, submitted: 0, timeExpired: 0, absent: 0,
          },
        ],
      }),
      centreAttendance: jest.fn().mockResolvedValue(attendanceData),
      centreUtilisation: jest.fn().mockResolvedValue({ items: [], total: 0 }),
      uniqueStudents: jest.fn().mockResolvedValue({ by: 'centre', items: [] }),
    };
    storage = {
      save: jest.fn().mockResolvedValue({ path: '/tmp/exports/job-1.bin', sizeBytes: 10 }),
      read: jest.fn().mockResolvedValue(Buffer.from('data')),
      remove: jest.fn().mockResolvedValue(undefined),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ExportsService,
        { provide: PrismaService, useValue: prisma },
        { provide: ReportsService, useValue: reports },
        { provide: ExportStorageService, useValue: storage },
      ],
    }).compile();

    service = moduleRef.get(ExportsService);
  });

  describe('create', () => {
    it('queues a job with a timestamped file name', async () => {
      prisma.exportJob.create.mockResolvedValue(jobFixture());
      const result = await service.create('u1', UserRole.PLATFORM_ADMIN, undefined, {
        reportType: ReportType.CENTRE_ATTENDANCE,
        format: ExportFormat.XLSX,
        params: { centreId: 'c1' },
      });
      expect(result).toBeDefined();
      const data = prisma.exportJob.create.mock.calls[0][0].data;
      expect(data.reportType).toBe(ReportType.CENTRE_ATTENDANCE);
      expect(data.params).toEqual({ centreId: 'c1' });
      expect(data.fileName).toMatch(/^centre-attendance-\d{8}-\d{6}\.xlsx$/);
      expect(data.mimeType).toContain('spreadsheetml');
    });

    it('rejects exports missing a required parameter', async () => {
      await expect(
        service.create('u1', UserRole.PLATFORM_ADMIN, undefined, {
          reportType: ReportType.EXAMINATION_SUMMARY,
          format: ExportFormat.CSV,
          params: {},
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects an invalid by value for UNIQUE_STUDENTS', async () => {
      await expect(
        service.create('u1', UserRole.PLATFORM_ADMIN, undefined, {
          reportType: ReportType.UNIQUE_STUDENTS,
          format: ExportFormat.CSV,
          params: { by: 'bogus' },
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('forbids CENTRE_ADMIN from exporting examination-level reports', async () => {
      await expect(
        service.create('u1', UserRole.CENTRE_ADMIN, ['c1'], {
          reportType: ReportType.EXAMINATION_SUMMARY,
          format: ExportFormat.CSV,
          params: { examId: 'e1' },
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('forces CENTRE_ADMIN exports to their own centres', async () => {
      prisma.exportJob.create.mockResolvedValue(jobFixture());
      await service.create('u1', UserRole.CENTRE_ADMIN, ['c1', 'c2'], {
        reportType: ReportType.CENTRE_UTILISATION,
        format: ExportFormat.CSV,
        params: { centreId: 'c9' }, // hostile — must be ignored
      });
      const data = prisma.exportJob.create.mock.calls[0][0].data;
      expect(data.params.centreIds).toEqual(['c1', 'c2']);
      expect(data.params.centreId).toBeUndefined();
    });

    it('rejects a CENTRE_ADMIN attempting to export a centre outside their scope', async () => {
      await expect(
        service.create('u1', UserRole.CENTRE_ADMIN, ['c1'], {
          reportType: ReportType.CENTRE_ATTENDANCE,
          format: ExportFormat.CSV,
          params: { centreId: 'c9' },
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('processPending', () => {
    it('does nothing when the queue is empty', async () => {
      prisma.exportJob.findMany.mockResolvedValue([]);
      await service.processPending();
      expect(prisma.exportJob.updateMany).not.toHaveBeenCalled();
    });

    it('claims queued jobs and turns them into READY files', async () => {
      prisma.exportJob.findMany
        .mockResolvedValueOnce([{ id: 'job-1' }])
        .mockResolvedValueOnce([jobFixture()]);
      prisma.exportJob.updateMany.mockResolvedValue({ count: 1 });
      prisma.exportJob.update.mockResolvedValue({});

      await service.processPending();

      expect(prisma.exportJob.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: ExportStatus.PROCESSING, startedAt: expect.any(Date) } }),
      );
      expect(storage.save).toHaveBeenCalledWith('job-1', expect.any(Buffer));
      const update = prisma.exportJob.update.mock.calls[0][0].data;
      expect(update.status).toBe(ExportStatus.READY);
      expect(update.filePath).toBe('/tmp/exports/job-1.bin');
      expect(update.sizeBytes).toBeGreaterThan(0);
      expect(update.rowCount).toBe(1);
      expect(update.expiresAt).toBeInstanceOf(Date);
    });

    it('marks jobs FAILED with the error message when generation throws', async () => {
      prisma.exportJob.findMany
        .mockResolvedValueOnce([{ id: 'job-1' }])
        .mockResolvedValueOnce([jobFixture()]);
      prisma.exportJob.updateMany.mockResolvedValue({ count: 1 });
      reports.centreAttendance.mockRejectedValue(new Error('boom'));
      prisma.exportJob.update.mockResolvedValue({});

      await service.processPending();

      expect(storage.save).not.toHaveBeenCalled();
      const update = prisma.exportJob.update.mock.calls[0][0].data;
      expect(update.status).toBe(ExportStatus.FAILED);
      expect(update.errorMessage).toBe('boom');
    });
  });

  describe('sweepExpired', () => {
    it('removes the file and the row for expired READY exports', async () => {
      prisma.exportJob.findMany.mockResolvedValue([
        { id: 'job-1', filePath: '/tmp/exports/job-1.bin' },
      ]);
      prisma.exportJob.delete.mockResolvedValue({});
      await service.sweepExpired();
      expect(storage.remove).toHaveBeenCalledWith('/tmp/exports/job-1.bin');
      expect(prisma.exportJob.delete).toHaveBeenCalledWith({ where: { id: 'job-1' } });
    });
  });

  describe('download', () => {
    it('streams a READY export', async () => {
      prisma.exportJob.findUnique.mockResolvedValue(
        jobFixture({ status: ExportStatus.READY, filePath: '/tmp/exports/job-1.bin' }),
      );
      const result = await service.download('u1', UserRole.PLATFORM_ADMIN, 'job-1');
      expect(result.buffer.toString()).toBe('data');
      expect(result.fileName).toBe('centre-attendance.csv');
    });

    it('refuses downloads before the export is ready', async () => {
      prisma.exportJob.findUnique.mockResolvedValue(jobFixture({ status: ExportStatus.PROCESSING }));
      await expect(service.download('u1', UserRole.PLATFORM_ADMIN, 'job-1')).rejects.toThrow(BadRequestException);
    });

    it('refuses downloads of an expired export', async () => {
      prisma.exportJob.findUnique.mockResolvedValue(
        jobFixture({ status: ExportStatus.READY, filePath: '/tmp/exports/job-1.bin', expiresAt: new Date('2020-01-01T00:00:00Z') }),
      );
      await expect(service.download('u1', UserRole.PLATFORM_ADMIN, 'job-1')).rejects.toThrow(NotFoundException);
    });

    it('hides other users jobs from a CENTRE_ADMIN', async () => {
      prisma.exportJob.findUnique.mockResolvedValue(jobFixture({ requestedById: 'someone-else' }));
      await expect(service.download('u1', UserRole.CENTRE_ADMIN, 'job-1')).rejects.toThrow(ForbiddenException);
    });

    it('throws when the job does not exist', async () => {
      prisma.exportJob.findUnique.mockResolvedValue(null);
      await expect(service.get('u1', UserRole.PLATFORM_ADMIN, 'job-1')).rejects.toThrow(NotFoundException);
    });
  });
});
