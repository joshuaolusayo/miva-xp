import { IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID, Min, MinLength } from 'class-validator';
import { ExamAvailabilityMode } from '@prisma/client';

export class CreateExamDto {
  @IsString()
  @MinLength(1)
  code!: string;

  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  instructions?: string;

  @IsDateString()
  scheduledStartAt!: string;

  @IsDateString()
  scheduledEndAt!: string;

  @IsInt()
  @Min(60)
  durationSeconds!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxScore?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  passMark?: number;

  /**
   * Which centres may host the exam. Defaults to ALL_ACTIVE_CENTRES (every
   * active CBT centre) when omitted — admins opt into restricting it to a
   * selected list, not the other way around.
   */
  @IsOptional()
  @IsEnum(ExamAvailabilityMode)
  availabilityMode?: ExamAvailabilityMode;

  /**
   * Exam period this exam belongs to (centre selection is per PERIOD, spec
   * 96). Exams without a period have no student-selection step.
   */
  @IsOptional()
  @IsUUID()
  periodId?: string;

  /** Per-exam platform-wide bypass (spec 96.4) — suspends the clearance check at sign-in. */
  @IsOptional()
  bypassCentreClearance?: boolean;
}
