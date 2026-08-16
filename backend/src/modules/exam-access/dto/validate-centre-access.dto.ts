import { IsString, IsUUID, MinLength } from 'class-validator';

/**
 * Centre-mediated sign-in clearance check (spec sections 96.2, 29) — the
 * centre principal proves the browser's physical location; the matric number
 * identifies the student. Full clearance is re-validated server-side again
 * when the ExamSession actually starts (ExamSessionsService), so this is a
 * "tell me why not" check, never a trust hand-off.
 */
export class ValidateCentreAccessDto {
  @IsUUID()
  examId!: string;

  @IsString()
  @MinLength(1)
  studentIdentifier!: string;
}
