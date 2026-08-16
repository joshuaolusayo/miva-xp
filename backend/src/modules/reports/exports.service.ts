import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { ExportFormat, ExportStatus, ReportType } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { ExportStorageService } from './export-storage.service';
import { ReportsService } from './reports.service';
import { mimeFor, toCsv, toXlsx, ReportRow } from './utils/export-format.util';
import { centreAttendanceRows, centreUtilisationRows, examSummaryRows, uniqueStudentsRows } from './utils/report-rows.util';

export interface CreateExportParams {
  reportType: ReportType;
  format: ExportFormat;
  params?: Record<string, unknown>;
}

const WORKER_BATCH_SIZE = 5;
const WORKER_INTERVAL_MS = 2_000;
const RETENTION_SWEEP_INTERVAL_MS = 6 * 60 * 60 * 1000;

const REPORT_TITLES: Record<ReportType, string> = {
  [ReportType.EXAMINATION_SUMMARY]: 'examination-summary',
  [ReportType.CENTRE_ATTENDANCE]: 'centre-attendance',
  [ReportType.CENTRE_UTILISATION]: 'centre-utilisation',
  [ReportType.UNIQUE_STUDENTS]: 'unique-students',
};

/** UNIQUE_STUDENTS is centre-scoped for CENTRE_ADMIN, so by=exam must stay platform-only. */
const CENTRE_ADMIN_FORBIDDEN_TYPES: ReportType[] = [ReportType.EXAMINATION_SUMMARY];

/**
 * Async export pipeline (spec sections 46-47): "Export requested." →
 * QUEUED → PROCESSING → READY/FAILED. An in-process @Interval worker claims
 * queued jobs, builds the report via ReportsService, serialises CSV/XLSX and
 * writes the file through ExportStorageService. A separate @Interval sweeps
 * expired READY files off disk (spec 51 retention).
 *
 * Note: the claim uses `updateMany where status=QUEUED` so two instances
 * running the same worker can't double-process a job; swap for BullMQ/Redis
 * if this ever runs multi-instance.
 */
@Injectable()
export class ExportsService {
  private readonly logger = new Logger(ExportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly reportsService: ReportsService,
    private readonly storage: ExportStorageService,
  ) {}

  async create(requestedByUserId: string, role: string, scopedCentreIds: string[] | undefined, dto: CreateExportParams) {
    const { reportType, format, params = {} } = dto;
    this.validateParams(reportType, params);

    const isCentreAdmin = role === 'CENTRE_ADMIN';
    if (isCentreAdmin && CENTRE_ADMIN_FORBIDDEN_TYPES.includes(reportType)) {
      throw new ForbiddenException('Centre administrators cannot export examination-level reports.');
    }
    const scopedParams = this.scopeParams(reportType, params, isCentreAdmin, scopedCentreIds);

    const fileName = `${REPORT_TITLES[reportType]}-${this.timestamp()}.${format === 'CSV' ? 'csv' : 'xlsx'}`;
    const job = await this.prisma.exportJob.create({
      data: {
        reportType,
        format,
        params: (scopedParams ?? {}) as object,
        requestedById: requestedByUserId,
        fileName,
        mimeType: mimeFor(format),
      },
    });
    this.logger.log(`Export job ${job.id} queued (${reportType}, ${format}) by ${requestedByUserId}`);
    return job;
  }

  async list(userId: string, role: string, page = 1, pageSize = 20) {
    const where = role === 'CENTRE_ADMIN' ? { requestedById: userId } : {};
    const [total, items] = await Promise.all([
      this.prisma.exportJob.count({ where }),
      this.prisma.exportJob.findMany({
        where,
        orderBy: { requestedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { requestedBy: { select: { email: true, name: true } } },
      }),
    ]);
    return { total, page, pageSize, items };
  }

  async get(userId: string, role: string, jobId: string) {
    const job = await this.prisma.exportJob.findUnique({ where: { id: jobId } });
    if (!job) throw new NotFoundException('Export job not found.');
    if (role === 'CENTRE_ADMIN' && job.requestedById !== userId) {
      throw new ForbiddenException('You can only view your own export jobs.');
    }
    return job;
  }

  async download(userId: string, role: string, jobId: string) {
    const job = await this.get(userId, role, jobId);
    if (job.status !== ExportStatus.READY) {
      throw new BadRequestException('This export is not ready yet.');
    }
    if (job.expiresAt && job.expiresAt < new Date()) {
      throw new NotFoundException('This export has expired and been cleaned up; request a new one.');
    }
    if (!job.filePath) {
      throw new NotFoundException('This export has no file on disk yet; try again shortly.');
    }
    const buffer = await this.storage.read(job.filePath);
    return { buffer, fileName: job.fileName, mimeType: job.mimeType ?? 'application/octet-stream' };
  }

  @Interval(WORKER_INTERVAL_MS)
  async processPending(): Promise<void> {
    const queued = await this.prisma.exportJob.findMany({
      where: { status: ExportStatus.QUEUED },
      orderBy: { requestedAt: 'asc' },
      take: WORKER_BATCH_SIZE,
      select: { id: true },
    });
    if (queued.length === 0) return;

    const claimed = await this.prisma.exportJob.updateMany({
      where: { id: { in: queued.map((j) => j.id) }, status: ExportStatus.QUEUED },
      data: { status: ExportStatus.PROCESSING, startedAt: new Date() },
    });
    if (claimed.count === 0) return;

    const jobs = await this.prisma.exportJob.findMany({
      where: { id: { in: queued.map((j) => j.id) } },
      orderBy: { requestedAt: 'asc' },
    });
    for (const job of jobs) {
      try {
        const row = await this.buildReport(job.reportType, (job.params ?? {}) as Record<string, unknown>);
        const buffer = job.format === ExportFormat.CSV ? Buffer.from(toCsv(row)) : await toXlsx(row);
        const saved = await this.storage.save(job.id, buffer);
        const expiresAt = new Date(Date.now() + this.retentionHours() * 60 * 60 * 1000);
        await this.prisma.exportJob.update({
          where: { id: job.id },
          data: {
            status: ExportStatus.READY,
            filePath: saved.path,
            sizeBytes: buffer.length,
            rowCount: row.rows.length,
            completedAt: new Date(),
            expiresAt,
            errorMessage: null,
          },
        });
        this.logger.log(`Export job ${job.id} ready (${saved.sizeBytes} bytes, ${row.rows.length} rows).`);
      } catch (error) {
        this.logger.error(`Export job ${job.id} failed: ${(error as Error).message}`);
        await this.prisma.exportJob.update({
          where: { id: job.id },
          data: {
            status: ExportStatus.FAILED,
            errorMessage: (error as Error).message,
            completedAt: new Date(),
          },
        });
      }
    }
  }

  @Interval(RETENTION_SWEEP_INTERVAL_MS)
  async sweepExpired(): Promise<void> {
    const expired = await this.prisma.exportJob.findMany({
      where: { expiresAt: { lt: new Date() }, status: ExportStatus.READY },
      select: { id: true, filePath: true },
    });
    for (const job of expired) {
      if (job.filePath) await this.storage.remove(job.filePath);
      await this.prisma.exportJob.delete({ where: { id: job.id } });
    }
    if (expired.length > 0) {
      this.logger.log(`Retention sweep removed ${expired.length} expired export(s).`);
    }
  }

  private async buildReport(reportType: ReportType, params: Record<string, unknown>): Promise<ReportRow> {
    const centreIds = Array.isArray(params.centreIds) ? (params.centreIds as string[]) : undefined;
    const dateOf = (key: string): Date | undefined => {
      const raw = params[key];
      return typeof raw === 'string' && raw ? new Date(raw) : undefined;
    };

    switch (reportType) {
      case ReportType.EXAMINATION_SUMMARY:
        return examSummaryRows(await this.reportsService.examSummary(String(params.examId)));
      case ReportType.CENTRE_ATTENDANCE:
        return centreAttendanceRows(
          await this.reportsService.centreAttendance(String(params.centreId), this.optionalString(params.examId)),
        );
      case ReportType.CENTRE_UTILISATION:
        return centreUtilisationRows(
          (
            await this.reportsService.centreUtilisation({
              state: this.optionalString(params.state),
              city: this.optionalString(params.city),
              from: dateOf('from'),
              to: dateOf('to'),
              centreIds,
            })
          ).items,
        );
      case ReportType.UNIQUE_STUDENTS:
        return uniqueStudentsRows(
          (
            await this.reportsService.uniqueStudents({
              by: this.optionalString(params.by) as 'exam' | 'centre' | 'state' | 'date',
              examId: this.optionalString(params.examId),
              centreId: this.optionalString(params.centreId),
              centreIds,
              from: dateOf('from'),
              to: dateOf('to'),
            })
          ).items,
        );
    }
  }

  private validateParams(reportType: ReportType, params: Record<string, unknown>): void {
    const requireUuid = (key: string) => {
      const value = params[key];
      if (typeof value !== 'string' || !value.trim()) {
        throw new BadRequestException(`Missing required parameter "${key}" for ${reportType} exports.`);
      }
    };

    if (reportType === ReportType.EXAMINATION_SUMMARY) requireUuid('examId');
    if (reportType === ReportType.CENTRE_ATTENDANCE) requireUuid('centreId');
    if (reportType === ReportType.UNIQUE_STUDENTS) {
      const by = params.by;
      if (!['exam', 'centre', 'state', 'date'].includes(String(by))) {
        throw new BadRequestException('UNIQUE_STUDENTS exports require "by" of exam | centre | state | date.');
      }
    }
    const from = params.from as string | undefined;
    const to = params.to as string | undefined;
    if (from && to && new Date(from).getTime() >= new Date(to).getTime()) {
      throw new BadRequestException('"from" must be before "to".');
    }
  }

  /** CENTRE_ADMIN exports are always forced to their own centres. */
  private scopeParams(
    reportType: ReportType,
    params: Record<string, unknown>,
    isCentreAdmin: boolean,
    scopedCentreIds: string[] | undefined,
  ): Record<string, unknown> {
    if (!isCentreAdmin) return params;
    const scoped = { ...params };
    if (reportType === ReportType.CENTRE_ATTENDANCE) {
      if (!scopedCentreIds?.includes(String(scoped.centreId))) {
        throw new ForbiddenException('You can only export reports for your own centres.');
      }
      return scoped;
    }
    // CENTRE_UTILISATION / UNIQUE_STUDENTS — ignore any DTO-provided centre
    // scoping and force the authenticated scope.
    delete scoped.centreId;
    scoped.centreIds = scopedCentreIds ?? [];
    return scoped;
  }

  private optionalString(value: unknown): string | undefined {
    return typeof value === 'string' && value ? value : undefined;
  }

  private timestamp(): string {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  }

  private retentionHours(): number {
    const raw = Number(process.env.EXPORT_RETENTION_HOURS);
    return Number.isFinite(raw) && raw > 0 ? raw : 24;
  }
}
