import { randomInt } from 'crypto';

const AMBIGUOUS = new Set(['0', 'O', 'o', '1', 'l', 'I']);
const CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';

/** Generates a temporary password for new User/Centre accounts (spec sections 9, 55). */
export function generateTemporaryPassword(length = 12): string {
  let out = '';
  while (out.length < length) {
    const char = CHARSET[randomInt(CHARSET.length)];
    if (!AMBIGUOUS.has(char)) out += char;
  }
  return out;
}

/**
 * Credentials for a newly created / reset student account.
 *
 * When STUDENT_DEFAULT_PASSWORD is set (demo / local environments only — leave
 * it UNSET in production) every student gets that shared password and is NOT
 * forced to change it: the student portal has no change-password screen, so a
 * "must change on first sign-in" flag could never be satisfied. Otherwise a
 * random temporary password is generated and the flag is set.
 */
export function studentInitialCredentials(): { password: string; mustChangePassword: boolean } {
  const shared = process.env.STUDENT_DEFAULT_PASSWORD?.trim();
  if (shared) return { password: shared, mustChangePassword: false };
  return { password: generateTemporaryPassword(), mustChangePassword: true };
}
