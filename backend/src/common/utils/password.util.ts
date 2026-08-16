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
