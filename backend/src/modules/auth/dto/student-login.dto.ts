import { IsString, MinLength } from 'class-validator';

/**
 * Student-as-principal login (spec section 29 — Phase 5). `studentIdentifier`
 * is the matric-style identifier (e.g. MIV/2023/001), normalised to
 * uppercase for lookup in AuthService.loginStudent.
 */
export class StudentLoginDto {
  @IsString()
  @MinLength(1)
  studentIdentifier!: string;

  @IsString()
  @MinLength(1)
  password!: string;
}
