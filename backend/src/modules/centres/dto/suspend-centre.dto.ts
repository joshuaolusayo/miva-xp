import { IsString, MinLength } from 'class-validator';

/** Manual overrides always require a reason for the audit trail (spec section 73). */
export class SuspendCentreDto {
  @IsString()
  @MinLength(3)
  reason!: string;
}
