import { IsOptional, IsUUID } from 'class-validator';

export class DeviceSummaryQueryDto {
  @IsOptional()
  @IsUUID()
  centreId?: string;
}
