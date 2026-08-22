import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DeviceStatus, DeviceSessionStatus, ExamSessionStatus, LocationType, Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { DevicesService } from '@/modules/devices/devices.service';
import {
  CLEARANCE_MESSAGES,
  evaluateClearance,
  isSelectionWindowOpen,
} from '@/modules/students/utils/centre-selection.util';
import { computeScore } from './utils/scoring.util';
import { StartExamSessionDto } from './dto/start-exam-session.dto';

const WRITABLE_EXAM_STATUSES = ['LIVE'];

/**
 * The authoritative exam-taking lifecycle (spec sections 69-72): server-side
 * timing, transactional start with a real row lock, idempotent submission
 * and scoring. The client only submits answers — every decision that matters
 * (is the student cleared, is the exam live, has time expired) is re-made
 * here, inside a transaction, never trusted from the browser.
 */
@Injectable()
export class ExamSessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly devicesService: DevicesService,
    private readonly events: EventEmitter2,
  ) {}

  async start(studentId: string, dto: StartExamSessionDto) {
    const { examId, centreId, deviceIdentifier } = dto;

    const { session, capacityInfo } = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // Serialize concurrent starts at the same student/centre so two tabs
      // can't both slip through the one-attempt + capacity checks (spec 71).
      await tx.$queryRaw`SELECT id FROM students WHERE id = ${studentId} FOR UPDATE`;
      if (centreId) {
        await tx.$queryRaw`SELECT id FROM centres WHERE id = ${centreId} FOR UPDATE`;
      }

      const student = await tx.student.findUnique({ where: { id: studentId } });
      if (!student || student.status !== 'ACTIVE') {
        throw new ForbiddenException('This student account is not active.');
      }

      const exam = await tx.exam.findUnique({ where: { id: examId } });
      if (!exam) throw new NotFoundException('Examination not found.');
      if (!WRITABLE_EXAM_STATUSES.includes(exam.status)) {
        throw new ForbiddenException('This examination is not currently available for writing.');
      }

      const existing = await tx.examSession.findUnique({ where: { examId_studentId: { examId, studentId } } });
      if (existing) {
        throw new ConflictException('You have already started (or completed) this examination.');
      }

      // The selection/preference is per the exam's PERIOD — one choice covers every exam in the period.
      const period = exam.periodId
        ? await tx.examPeriod.findUnique({ where: { id: exam.periodId }, select: { id: true, startsAt: true, endsAt: true } })
        : null;
      const selection = period
        ? await tx.studentCentreSelection.findUnique({ where: { studentId_periodId: { studentId, periodId: period.id } } })
        : null;

      let capacityInfo: { capacity: number; active: number } | null = null;
      let deviceSessionId: string | null = null;
      let locationType: LocationType;

      if (centreId) {
        // CBT-centre path — re-run the full sign-in clearance (spec 96.2); the
        // validate endpoint is advisory UX, this is the authoritative gate.
        // Day-of selection (96.1) applies here too, so a candidate can pick
        // their centre at sign-in.
        const examOfferedAtCentre = await this.isOfferedAtCentre(tx, exam, centreId);

        let decision = evaluateClearance({
          exam,
          studentActive: student.status === 'ACTIVE',
          examOfferedAtCentre,
          hasCompletedSession: false,
          selection,
          centreId,
        });
        if (decision.code === 'SELECTION_MISSING' && period && isSelectionWindowOpen(period)) {
          await tx.studentCentreSelection.upsert({
            where: { studentId_periodId: { studentId, periodId: period.id } },
            update: { centreId },
            create: { studentId, periodId: period.id, centreId },
          });
          decision = { code: 'CLEARED' };
        }
        if (decision.code !== 'CLEARED') {
          throw new ForbiddenException(CLEARANCE_MESSAGES[decision.code]);
        }

        capacityInfo = await this.assertCapacity(tx, exam, centreId);
        deviceSessionId = await this.bindDevice(tx, centreId, deviceIdentifier);
        locationType = 'CBT_CENTRE';
      } else {
        // Remote path — only for students who declared "write from home" for
        // this period (StudentHomePreference) or exams with the admin-level
        // bypass toggle. No centre lock, capacity or device binding: the
        // browser location is the student's own device.
        const homePreference = period
          ? await tx.studentHomePreference.findUnique({
              where: { studentId_periodId: { studentId, periodId: period.id } },
            })
          : null;
        if (!exam.bypassCentreClearance && !homePreference) {
          throw new ForbiddenException(
            'You have not chosen where to write this examination. Sign in and choose a centre or declare that you will write from home.',
          );
        }
        locationType = 'REMOTE';
      }

      const now = new Date();
      const expectedEndAt = new Date(
        Math.min(now.getTime() + exam.durationSeconds * 1000, exam.scheduledEndAt.getTime()),
      );

      const session = await tx.examSession.create({
        data: {
          examId,
          studentId,
          centreId: centreId ?? null,
          deviceSessionId,
          locationType,
          startedAt: now,
          expectedEndAt,
          status: ExamSessionStatus.IN_PROGRESS,
        },
        include: { exam: { select: { id: true, code: true, name: true, durationSeconds: true } } },
      });

      return { session, capacityInfo };
    });

    // Emit AFTER the transaction commits — a capacity-reached alert must never
    // fire for a start that rolled back.
    this.events.emit('monitoring.state-changed', { examId, centreId: centreId ?? undefined });
    if (capacityInfo && capacityInfo.active + 1 >= capacityInfo.capacity) {
      this.events.emit('monitoring.capacity-reached', {
        centreId,
        examId,
        capacity: capacityInfo.capacity,
        active: capacityInfo.active + 1,
      });
    }

    return session;
  }

  /** Current state + the full question paper (answers without correctAnswer). Lazy-expires an overrun session. */
  async findById(studentId: string, sessionId: string) {
    const session = await this.prisma.examSession.findUnique({
      where: { id: sessionId },
      include: {
        exam: {
          include: { examQuestions: { where: { version: 1 }, orderBy: { questionNumber: 'asc' } } },
        },
        answers: true,
      },
    });
    if (!session || session.studentId !== studentId) throw new NotFoundException('Exam session not found.');

    if (session.status === ExamSessionStatus.IN_PROGRESS && session.expectedEndAt < new Date()) {
      await this.expireSession(session.id);
      session.status = ExamSessionStatus.TIME_EXPIRED;
      session.endedAt = new Date();
    } else if (session.status === ExamSessionStatus.IN_PROGRESS) {
      // Resume path (spec section 71 "reload mid-exam resumes"): re-assert
      // the device binding every time a live session's paper is fetched.
      await this.reassertDeviceInExamination(session);
    }

    const questions = session.exam.examQuestions.map((q) => ({
      id: q.id,
      questionNumber: q.questionNumber,
      questionType: q.questionType,
      questionText: q.questionText,
      options: q.options,
      marks: q.marks,
    }));
    const answered = session.answers.map((a) => ({ questionId: a.questionId, answer: a.answer }));

    return {
      id: session.id,
      exam: { id: session.exam.id, code: session.exam.code, name: session.exam.name, instructions: session.exam.instructions },
      status: session.status,
      startedAt: session.startedAt,
      expectedEndAt: session.expectedEndAt,
      remainingSeconds: session.status === ExamSessionStatus.IN_PROGRESS ? Math.max(0, Math.round((session.expectedEndAt.getTime() - Date.now()) / 1000)) : 0,
      score: session.score,
      questions,
      answered,
    };
  }

  async listByStudent(studentId: string) {
    return this.prisma.examSession.findMany({
      where: { studentId },
      include: { exam: { select: { id: true, code: true, name: true, passMark: true } } },
      orderBy: { startedAt: 'desc' },
    });
  }

  /** Idempotent submission (spec section 71-adjacent): re-submitting returns the stored result. */
  async submit(studentId: string, sessionId: string) {
    const session = await this.prisma.examSession.findUnique({
      where: { id: sessionId },
      include: { exam: { include: { examQuestions: { where: { version: 1 } } } }, answers: true },
    });
    if (!session || session.studentId !== studentId) throw new NotFoundException('Exam session not found.');

    const now = new Date();
    if (session.status === ExamSessionStatus.IN_PROGRESS) {
      const status = now > session.expectedEndAt ? ExamSessionStatus.TIME_EXPIRED : ExamSessionStatus.SUBMITTED;
      const { score } = computeScore(session.exam.examQuestions, session.answers);
      await this.prisma.examSession.update({
        where: { id: sessionId },
        data: { status, endedAt: now, score },
      });
      session.status = status;
      session.endedAt = now;
      session.score = score;
    }

    // Terminal either way — free the device for the next candidate. Idempotent:
    // re-submitting a finished session finds nothing left IN_EXAMINATION.
    if (session.deviceSessionId) await this.devicesService.releaseFromExamination(session.deviceSessionId);
    this.events.emit('monitoring.state-changed', { examId: session.examId, centreId: session.centreId ?? undefined });

    return this.buildSubmitResult(session);
  }

  /** Internal — used by the expiry sweep (ExamSessionsExpiryService) and lazy expiry. */
  async expireSession(sessionId: string): Promise<void> {
    const session = await this.prisma.examSession.findUnique({
      where: { id: sessionId },
      include: { exam: { include: { examQuestions: { where: { version: 1 } } } }, answers: true },
    });
    if (!session || session.status !== ExamSessionStatus.IN_PROGRESS) return;

    const { score } = computeScore(session.exam.examQuestions, session.answers);
    await this.prisma.examSession.update({
      where: { id: sessionId },
      data: { status: ExamSessionStatus.TIME_EXPIRED, endedAt: new Date(), score },
    });

    if (session.deviceSessionId) await this.devicesService.releaseFromExamination(session.deviceSessionId);
    this.events.emit('monitoring.state-changed', { examId: session.examId, centreId: session.centreId ?? undefined });
  }

  /** Resolves and marks an in-progress exam session as TIME_EXPIRED (used by the interval sweep). */
  async expireOverdueSessions(): Promise<number> {
    const overdue = await this.prisma.examSession.findMany({
      where: { status: ExamSessionStatus.IN_PROGRESS, expectedEndAt: { lt: new Date() } },
      select: { id: true },
    });
    for (const { id } of overdue) await this.expireSession(id);
    return overdue.length;
  }

  private async buildSubmitResult(session: {
    id: string;
    status: ExamSessionStatus;
    score: number | null;
    endedAt: Date | null;
    expectedEndAt: Date;
    exam: {
      code: string;
      name: string;
      passMark: number | null;
      examQuestions: { marks: number }[];
    };
    answers: { id: string }[];
  }) {
    const totalMarks = session.exam.examQuestions.reduce((sum, q) => sum + q.marks, 0);
    const passMark = session.exam.passMark ?? null;
    return {
      id: session.id,
      exam: { code: session.exam.code, name: session.exam.name },
      status: session.status,
      endedAt: session.endedAt,
      expectedEndAt: session.expectedEndAt,
      score: session.score,
      totalMarks,
      answered: session.answers.length,
      passed: passMark !== null && session.score !== null ? session.score >= passMark : null,
    };
  }

  private async bindDevice(
    tx: Prisma.TransactionClient,
    centreId: string,
    deviceIdentifier?: string,
  ): Promise<string | null> {
    if (!deviceIdentifier) return null;

    const device = await tx.device.findUnique({ where: { deviceIdentifier } });
    if (!device || device.centreId !== centreId) {
      throw new ForbiddenException('This device is not registered at this centre.');
    }
    if (device.status === DeviceStatus.BLOCKED) {
      throw new ForbiddenException('This device has been blocked by a platform administrator.');
    }
    if (device.status === DeviceStatus.IN_EXAMINATION) {
      // Auto-release clears IN_EXAMINATION at submit/expiry, so a device still
      // marked IN_EXAMINATION is genuinely mid-exam (or orphaned only until the
      // expiry sweep catches it) — binding a second candidate onto it would let
      // two students share one seat silently.
      throw new ConflictException('This device is already in use for an examination.');
    }

    const deviceSession = await tx.deviceSession.findFirst({
      where: { deviceId: device.id, status: DeviceSessionStatus.ONLINE },
      orderBy: { lastHeartbeatAt: 'desc' },
    });

    await tx.device.update({ where: { id: device.id }, data: { status: DeviceStatus.IN_EXAMINATION } });
    if (deviceSession) {
      await tx.deviceSession.update({
        where: { id: deviceSession.id },
        data: { status: DeviceSessionStatus.IN_EXAMINATION },
      });
      return deviceSession.id;
    }
    return null;
  }

  private async assertCapacity(
    tx: Prisma.TransactionClient,
    exam: { id: string },
    centreId: string,
  ): Promise<{ capacity: number; active: number } | null> {
    const link = await tx.examCentre.findUnique({ where: { examId_centreId: { examId: exam.id, centreId } } });
    const centre = await tx.centre.findUnique({ where: { id: centreId } });
    const capacity = link?.capacity ?? centre?.maxConcurrentDevices ?? null;
    if (capacity === null) return null;

    const active = await tx.examSession.count({
      where: {
        examId: exam.id,
        centreId,
        status: ExamSessionStatus.IN_PROGRESS,
        expectedEndAt: { gt: new Date() },
      },
    });
    if (active >= capacity) {
      throw new ConflictException(`This centre has reached its capacity for this examination (${capacity}).`);
    }
    return { capacity, active };
  }

  private async isOfferedAtCentre(
    tx: Prisma.TransactionClient,
    exam: { id: string; availabilityMode: string },
    centreId: string,
  ): Promise<boolean> {
    if (exam.availabilityMode === 'ALL_ACTIVE_CENTRES') {
      const centre = await tx.centre.findUnique({ where: { id: centreId } });
      return centre?.status === 'ACTIVE';
    }
    const link = await tx.examCentre.findUnique({ where: { examId_centreId: { examId: exam.id, centreId } } });
    return Boolean(link?.enabled);
  }

  /**
   * Resume-path presence repair (spec section 71): the seat was flipped out
   * of IN_EXAMINATION while nobody was connected — kiosk crash, backend
   * restart losing the socket registry, a stale sweep — so re-assert the
   * binding every time a live session's paper is fetched. Without this the
   * laptop sits in monitoring as merely ONLINE ("In Exam" = 0) for the rest
   * of an exam its candidate is demonstrably writing. Unbound sessions
   * (remote writes, or rows created before device binding existed) have no
   * seat to restore and are skipped.
   */
  private async reassertDeviceInExamination(session: {
    deviceSessionId: string | null;
    examId: string;
    centreId: string | null;
  }): Promise<void> {
    if (!session.deviceSessionId) return;

    const deviceSession = await this.prisma.deviceSession.findUnique({
      where: { id: session.deviceSessionId },
      select: { deviceId: true, centreId: true },
    });
    if (!deviceSession) return;

    const [deviceResult, sessionResult] = await this.prisma.$transaction([
      this.prisma.device.updateMany({
        where: { id: deviceSession.deviceId, status: { not: DeviceStatus.BLOCKED } },
        data: { status: DeviceStatus.IN_EXAMINATION },
      }),
      this.prisma.deviceSession.updateMany({
        where: { id: session.deviceSessionId, status: { not: DeviceSessionStatus.BLOCKED } },
        data: { status: DeviceSessionStatus.IN_EXAMINATION },
      }),
    ]);

    if ((deviceResult.count ?? 0) + (sessionResult.count ?? 0) > 0) {
      this.events.emit('monitoring.state-changed', {
        examId: session.examId,
        centreId: session.centreId ?? undefined,
      });
    }
  }
}
