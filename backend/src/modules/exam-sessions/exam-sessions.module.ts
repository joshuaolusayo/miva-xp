import { Module } from '@nestjs/common';
import { ExamSessionsController } from './exam-sessions.controller';
import { ExamSessionsService } from './exam-sessions.service';
import { ExamSessionsExpiryService } from './exam-sessions-expiry.service';
import { DevicesModule } from '@/modules/devices/devices.module';

@Module({
  imports: [DevicesModule],
  controllers: [ExamSessionsController],
  providers: [ExamSessionsService, ExamSessionsExpiryService],
  exports: [ExamSessionsService],
})
export class ExamSessionsModule {}
