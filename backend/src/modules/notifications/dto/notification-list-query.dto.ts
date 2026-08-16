import { Transform } from 'class-transformer';
import { IsBooleanString, IsInt, IsOptional, Max, Min } from 'class-validator';

export class NotificationListQueryDto {
  @IsOptional()
  @IsBooleanString()
  unread?: string;

  @IsOptional()
  @Transform(({ value }) => (value === undefined ? 1 : Number(value)))
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Transform(({ value }) => (value === undefined ? 25 : Number(value)))
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
