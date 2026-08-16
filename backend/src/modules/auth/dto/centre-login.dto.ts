import { IsString, MinLength } from 'class-validator';

export class CentreLoginDto {
  @IsString()
  @MinLength(1)
  centreId!: string;

  @IsString()
  @MinLength(1)
  password!: string;
}
