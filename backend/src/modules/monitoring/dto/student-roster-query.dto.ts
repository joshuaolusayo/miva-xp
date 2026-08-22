import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { ROSTER_STATUSES, RosterStatus } from '../attendance-roster.service';

export class StudentRosterQueryDto {
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsUUID()
  centreId?: string;

  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsEnum(ROSTER_STATUSES)
  status?: RosterStatus;
}
