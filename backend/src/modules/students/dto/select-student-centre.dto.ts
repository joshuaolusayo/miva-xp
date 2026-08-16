import { IsUUID } from 'class-validator';

/**
 * Student self-service centre selection (spec section 96.1) — a student picks
 * ONE writing centre per exam period; the choice applies to every exam in the
 * period and, once made, only an admin can change it. Only valid while the
 * period is current AND the student has not already been admin-reassigned
 * (see CentreSelectionService.studentSelect).
 */
export class SelectStudentCentreDto {
  @IsUUID()
  periodId!: string;

  @IsUUID()
  centreId!: string;
}
