import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsEmail, IsOptional, IsString, Matches, MinLength, ValidateNested } from 'class-validator';

const STUDENT_IDENTIFIER_PATTERN = /^[A-Za-z0-9/._-]+$/;

class ImportStudentRow {
  @IsString()
  @MinLength(1)
  @Matches(STUDENT_IDENTIFIER_PATTERN, {
    message: 'studentIdentifier may only contain letters, digits, / . _ and -',
  })
  studentIdentifier!: string;

  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsEmail()
  email?: string;
}

/** Bulk student upload (spec section 55-adjacent). JSON array — MVP, no CSV file upload. */
export class ImportStudentsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ImportStudentRow)
  students!: ImportStudentRow[];
}
