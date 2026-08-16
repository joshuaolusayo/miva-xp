import { PartialType, OmitType } from '@nestjs/swagger';
import { CreateExamDto } from './create-exam.dto';

/** Exam code is immutable once created. Only editable while status === DRAFT (see ExamsService). */
export class UpdateExamDto extends PartialType(OmitType(CreateExamDto, ['code'] as const)) {}
