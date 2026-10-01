/**
 * One-off: set EVERY existing student's password to STUDENT_DEFAULT_PASSWORD
 * (demo / local use) and clear the "must change password" flag.
 *   npx ts-node prisma/set-student-passwords.ts
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

async function main() {
  const password = process.env.STUDENT_DEFAULT_PASSWORD?.trim();
  if (!password) throw new Error('Set STUDENT_DEFAULT_PASSWORD first.');
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to run in production.');
  const prisma = new PrismaClient();
  try {
    const result = await prisma.student.updateMany({
      data: { passwordHash: await bcrypt.hash(password, 12), mustChangePassword: false },
    });
    console.log(`Updated ${result.count} student(s).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
