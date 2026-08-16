const REQUIRED_VARS = [
  'DATABASE_URL',
  'JWT_SECRET',
  'JWT_REFRESH_SECRET',
  'MANAGEMENT_PORTAL_URL',
  'STUDENT_PORTAL_URL',
] as const;

/**
 * Fails fast on boot if a required env var is missing. Mirrors the
 * "server will not start with missing config" convention used across
 * the platform's other services — better a loud 1-line crash on deploy
 * than a silent 500 later.
 */
export function validateEnv(): void {
  const missing = REQUIRED_VARS.filter((key) => !process.env[key] || process.env[key]?.trim() === '');

  if (missing.length > 0) {
    // eslint-disable-next-line no-console
    console.error(
      `\n[FATAL] Missing required environment variable(s): ${missing.join(', ')}\n` +
        'Copy backend/.env.example to backend/.env and fill in real values.\n',
    );
    process.exit(1);
  }

  if (process.env.JWT_SECRET === process.env.JWT_REFRESH_SECRET) {
    // eslint-disable-next-line no-console
    console.error('\n[FATAL] JWT_SECRET and JWT_REFRESH_SECRET must be different values.\n');
    process.exit(1);
  }
}
