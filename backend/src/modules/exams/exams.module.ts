import { Module } from '@nestjs/common';
import { ExamsController } from './exams.controller';
import { ExamsService } from './exams.service';
import { ExamQuestionsController } from './exam-questions.controller';
import { ExamQuestionsService } from './exam-questions.service';
import { ExamCentresController } from './exam-centres.controller';
import { ExamCentresService } from './exam-centres.service';

@Module({
  controllers: [ExamsController, ExamQuestionsController, ExamCentresController],
  providers: [ExamsService, ExamQuestionsService, ExamCentresService],
  exports: [ExamsService, ExamQuestionsService, ExamCentresService],
})
export class ExamsModule {}
