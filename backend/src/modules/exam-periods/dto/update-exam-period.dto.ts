import { PartialType } from '@nestjs/swagger';
import { CreateExamPeriodDto } from './create-exam-period.dto';

/** Partial edit of an exam period (name / window). Membership is managed separately. */
export class UpdateExamPeriodDto extends PartialType(CreateExamPeriodDto) {}
