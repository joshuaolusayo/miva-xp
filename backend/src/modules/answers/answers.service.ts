import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ExamSessionStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { PutAnswersDto } from './dto/put-answers.dto';

/**
 * Answer capture during an exam (spec section 75). Writes are rejected once
 * the server-side timer has elapsed, so a submitted/expired session can't be
 * amended after the fact — the client must submit before time runs out.
 */
@Injectable()
export class AnswersService {
  constructor(private readonly prisma: PrismaService) {}

  async upsertAnswers(studentId: string, sessionId: string, dto: PutAnswersDto) {
    const session = await this.prisma.examSession.findUnique({ where: { id: sessionId } });
    if (!session || session.studentId !== studentId) throw new NotFoundException('Exam session not found.');

    if (session.status !== ExamSessionStatus.IN_PROGRESS || session.expectedEndAt < new Date()) {
      throw new ConflictException('This examination has already ended — answers can no longer be changed.');
    }

    const validQuestionIds = new Set(
      (await this.prisma.examQuestion.findMany({
        where: { examId: session.examId },
        select: { id: true },
      })).map((q) => q.id),
    );

    const upserts = dto.answers
      .filter((row) => validQuestionIds.has(row.questionId))
      .map((row) =>
        this.prisma.examAnswer.upsert({
          where: { examSessionId_questionId: { examSessionId: sessionId, questionId: row.questionId } },
          update: { answer: row.answer ?? null, answeredAt: new Date() },
          create: { examSessionId: sessionId, questionId: row.questionId, answer: row.answer ?? null },
        }),
      );

    await this.prisma.$transaction(upserts);
    return { saved: upserts.length };
  }
}
