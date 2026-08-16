import { IsBoolean, IsInt, IsOptional, Min, ValidateIf } from 'class-validator';

export class UpdateExamCentreDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  /** Exam-specific device cap override at this centre. Pass `null` to clear it back to "use the centre's own limit". */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  capacity?: number | null;
}
