import { Module } from '@nestjs/common';
import { StudentsController } from './students.controller';
import { StudentCentreSelectionController } from './student-centre-selection.controller';
import { StudentsService } from './students.service';
import { CentreSelectionService } from './centre-selection.service';

@Module({
  controllers: [StudentsController, StudentCentreSelectionController],
  providers: [StudentsService, CentreSelectionService],
  exports: [StudentsService, CentreSelectionService],
})
export class StudentsModule {}
