import { IsEnum, IsOptional, IsString } from 'class-validator';
import { CentreStatus } from '@prisma/client';

export class CentreMonitoringListQueryDto {
  @IsOptional()
  @IsString()
  state?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsEnum(CentreStatus)
  status?: CentreStatus;
}
