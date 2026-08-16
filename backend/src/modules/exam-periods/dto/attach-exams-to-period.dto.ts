import { ArrayNotEmpty, IsArray, IsUUID } from 'class-validator';

/** Attach examinations to an exam period (idempotent set). */
export class AttachExamsToPeriodDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('4', { each: true })
  examIds!: string[];
}
