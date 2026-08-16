import { UserRole } from '@prisma/client';

export type PrincipalType = 'user' | 'centre' | 'student';

/**
 * Shape attached to `request.user` by JwtStrategy after token verification.
 * Three distinct principal kinds share the same JWT plumbing:
 *  - 'user'    -> platform Super Admin / Platform Admin / Centre Admin (User table)
 *  - 'centre'  -> a CBT centre authenticating itself (Centre table, spec section 9)
 *  - 'student' -> an exam candidate authenticating with matric number + password
 *                 (Student table, spec section 29 — Phase 5)
 */
export interface AuthenticatedPrincipal {
  sub: string;
  principalType: PrincipalType;
  email?: string;
  role?: UserRole;
  permissions?: string[];
  mustChangePassword?: boolean;
  /** Present only when principalType === 'user' and role === CENTRE_ADMIN. */
  scopedCentreIds?: string[];
  /** Present only when principalType === 'centre'. Equal to `sub`, kept as an alias for readability at call sites. */
  centreDbId?: string;
  /** Present only when principalType === 'centre' — the human-facing Centre ID (e.g. CBT-LAG-00027). */
  centreCode?: string;
  /** Present only when principalType === 'student' — the matric/student identifier (e.g. MIV/2023/001). */
  studentIdentifier?: string;
}
