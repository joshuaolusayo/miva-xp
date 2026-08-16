import { IsNotEmpty, IsString, IsUUID, MinLength } from 'class-validator';

/**
 * Admin-mediated centre reassignment (spec sections 73, 96.3) — per EXAM PERIOD.
 * `reason` is mandatory — every override must carry a recorded reason (audited
 * via the global AuditInterceptor, which derives `students.reassign`).
 */
export class AssignStudentCentreDto {
  @IsUUID()
  periodId!: string;

  @IsUUID()
  centreId!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(5, { message: 'A reason of at least 5 characters is required for a manual reassignment.' })
  reason!: string;
}
