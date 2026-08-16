import { IsOptional, IsString, IsUUID } from 'class-validator';

/**
 * Starts a student's ExamSession. Two supported paths:
 *  - CBT centre (`centreId` present): the centre principal's centre, where the
 *    student is physically authenticating. The server re-runs the full
 *    sign-in clearance check (spec section 96.2) against it inside a
 *    transaction, binding the device for monitoring.
 *  - Remote (`centreId` omitted): the student declared "write from home" for
 *    the exam's PERIOD (StudentHomePreference) or the exam has
 *    bypassCentreClearance — no centre lock, capacity or device binding; the
 *    session records locationType REMOTE.
 * `deviceIdentifier` optionally binds the session to the portal's device
 * connection for attendance/monitoring — exam state itself never depends on
 * it (spec 69).
 */
export class StartExamSessionDto {
  @IsUUID()
  examId!: string;

  @IsOptional()
  @IsUUID()
  centreId?: string;

  @IsOptional()
  @IsString()
  deviceIdentifier?: string;
}
