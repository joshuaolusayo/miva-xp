import { Module } from '@nestjs/common';
import { StudentsModule } from '@/modules/students/students.module';
import { CentreExamAccessController, StudentExamAccessController } from './exam-access.controller';
import { ExamAccessService } from './exam-access.service';

@Module({
  imports: [StudentsModule],
  controllers: [CentreExamAccessController, StudentExamAccessController],
  providers: [ExamAccessService],
  exports: [ExamAccessService],
})
export class ExamAccessModule {}
