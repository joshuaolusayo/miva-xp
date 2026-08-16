import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { ExamSessionsService } from './exam-sessions.service';

const SWEEP_INTERVAL_MS = 30_000;

/**
 * Periodic expiry of in-progress exam sessions whose server-authoritative
 * timer has elapsed (spec sections 69, 71). Mirrors RealtimeReconciliationService:
 * an in-process @Interval is fine for a single backend instance; swap for a
 * BullMQ repeatable job if the backend ever runs as more than one instance.
 * Lazy expiry also happens on read/submit, so the sweep is a backstop, not
 * the only path.
 */
@Injectable()
export class ExamSessionsExpiryService {
  private readonly logger = new Logger(ExamSessionsExpiryService.name);

  constructor(private readonly examSessionsService: ExamSessionsService) {}

  @Interval(SWEEP_INTERVAL_MS)
  async sweep(): Promise<void> {
    const count = await this.examSessionsService.expireOverdueSessions();
    if (count > 0) this.logger.log(`Expired ${count} overdue exam session(s).`);
  }
}
