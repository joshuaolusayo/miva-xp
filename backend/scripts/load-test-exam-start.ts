/**
 * Load / concurrency test for the exam-start capacity gate (spec sections 70-71,
 * 79). Builds a scratch fixture directly in the DB (exam + centre + students),
 * then fires CONCURRENCY parallel `POST /exam-sessions` starts at CAPACITY and
 * asserts the transactional gate holds — exactly CAPACITY succeed, everything
 * past it gets a 409, and the DB never holds more than CAPACITY active rows.
 *
 * Fixture is created via Prisma (setup is not under test); only the start path
 * goes through the real HTTP API. Cleaned up automatically unless --keep.
 *
 * Usage:
 *   BASE_URL=http://localhost:4001/api/v1 ts-node scripts/load-test-exam-start.ts
 *   CAPACITY=50 CONCURRENCY=120 ts-node scripts/load-test-exam-start.ts --keep
 *
 * Env: BASE_URL (default http://localhost:4001/api/v1), CONCURRENCY (default 80),
 *      CAPACITY (default 50), POOL (parallel socket count, default 20).
 */
import { PrismaClient, ExamStatus, ExamAvailabilityMode, StudentStatus, CentreStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import * as fs from 'fs';
import * as path from 'path';

const STUDENT_PASSWORD = 'DemoPass123!';

// ── env ───────────────────────────────────────────────────────────────────
function loadEnv(): void {
  if (process.env.DATABASE_URL) return;
  try {
    const envPath = path.resolve(__dirname, '..', '.env');
    const lines = fs.readFileSync(envPath, 'utf8').split('\n');
    for (const line of lines) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match && process.env[match[1]] === undefined) {
        process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
      }
    }
  } catch {
    // No .env file — rely on the ambient environment.
  }
}

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:4001/api/v1';
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 80);
const CAPACITY = Number(process.env.CAPACITY ?? 50);
const POOL = Number(process.env.POOL ?? 20);
const KEEP = process.argv.includes('--keep');

// ── helpers ───────────────────────────────────────────────────────────────
async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (true) {
      const i = next;
      next += 1;
      if (i >= items.length) return;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function api<T>(pathname: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const res = await fetch(`${BASE_URL}${pathname}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const text = await res.text();
  let body: T;
  try {
    body = JSON.parse(text) as T;
  } catch {
    body = text as unknown as T;
  }
  return { status: res.status, body };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

// ── run ───────────────────────────────────────────────────────────────────
async function main(): Promise<void> {
  loadEnv();
  const prisma = new PrismaClient();

  const stamp = Date.now();
  const code = `LOADTEST-${stamp}`;
  const centre = await prisma.centre.create({
    data: {
      centreId: `LOADT-${stamp}`,
      name: 'Load Test Centre',
      state: 'Lagos',
      city: 'Ikeja',
      address: '1 Load Test Way',
      contactName: 'Load Test',
      contactPhone: '+2340000000000',
      contactEmail: 'loadtest@example.com',
      declaredCapacity: CAPACITY,
      maxConcurrentDevices: CAPACITY,
      status: CentreStatus.ACTIVE,
      passwordHash: await bcrypt.hash('change-me', 12),
      mustChangePassword: false,
    },
  });

  const exam = await prisma.exam.create({
    data: {
      code,
      name: 'Load Test Examination',
      scheduledStartAt: new Date(Date.now() - 10 * 60 * 1000),
      scheduledEndAt: new Date(Date.now() + 4 * 60 * 60 * 1000),
      durationSeconds: 600,
      availabilityMode: ExamAvailabilityMode.SELECTED_CENTRES,
      status: ExamStatus.SCHEDULED,
      bypassCentreClearance: false,
    },
  });

  await prisma.examCentre.create({
    data: { examId: exam.id, centreId: centre.id, enabled: true, capacity: CAPACITY },
  });

  const passwordHash = await bcrypt.hash(STUDENT_PASSWORD, 12);
  const students = await Promise.all(
    Array.from({ length: CONCURRENCY }, (_, i) =>
      prisma.student.create({
        data: {
          studentIdentifier: `${code}-${String(i).padStart(4, '0')}`,
          name: `Load Test Student ${i}`,
          email: `loadtest-${i}@example.com`,
          passwordHash,
          status: StudentStatus.ACTIVE,
          mustChangePassword: false,
        },
      }),
    ),
  );

  // Selection is per exam PERIOD — give the fixture a period, attach the exam,
  // and pre-select this centre for every student so clearance passes.
  const period = await prisma.examPeriod.create({
    data: {
      name: `Load Test Period ${stamp}`,
      startsAt: new Date(Date.now() - 1 * 60 * 60 * 1000),
      endsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });
  await prisma.exam.update({ where: { id: exam.id }, data: { periodId: period.id } });

  await prisma.studentCentreSelection.createMany({
    data: students.map((s) => ({ studentId: s.id, periodId: period.id, centreId: centre.id })),
  });

  console.log(`[load-test] fixture ready: ${CONCURRENCY} students, capacity ${CAPACITY}, exam ${code}`);

  async function cleanup(): Promise<void> {
    try {
      await prisma.$transaction([
        // ExamSession.exam deliberately has NO onDelete cascade (spec 72 —
        // student sessions must never be silently deleted), so remove the
        // sessions explicitly before dropping the exam.
        prisma.examSession.deleteMany({ where: { examId: exam.id } }),
        prisma.exam.delete({ where: { id: exam.id } }),
        prisma.student.deleteMany({ where: { id: { in: students.map((s) => s.id) } } }),
        prisma.examPeriod.delete({ where: { id: period.id } }),
        prisma.centre.delete({ where: { id: centre.id } }),
      ]);
      console.log('[load-test] fixture cleaned up.');
    } catch (err) {
      console.error('[load-test] cleanup failed:', err instanceof Error ? err.message : err);
    } finally {
      await prisma.$disconnect();
    }
  }

  if (KEEP) {
    process.on('SIGINT', () => {
      void cleanup();
      process.exit(130);
    });
  }

  try {
    console.log('[load-test] logging in students...');
    const logins = await mapPool(students, POOL, async (student) => {
      const { status, body } = await api<{ accessToken: string }>('/auth/student-login', {
        method: 'POST',
        body: JSON.stringify({ studentIdentifier: student.studentIdentifier, password: STUDENT_PASSWORD }),
      });
      if (status !== 200) throw new Error(`student-login failed (${status}) for ${student.studentIdentifier}`);
      return body.accessToken;
    });

    console.log(`[load-test] firing ${CONCURRENCY} concurrent starts (pool ${POOL})...`);
    const startWall = Date.now();
    const latencies: number[] = [];
    const results = await mapPool(logins, POOL, async (token) => {
      const started = Date.now();
      const { status } = await api('/exam-sessions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ examId: exam.id, centreId: centre.id }),
      });
      latencies.push(Date.now() - started);
      return status;
    });
    const elapsedMs = Date.now() - startWall;

    const accepted = results.filter((s) => s === 201 || s === 200).length;
    const rejectedCapacity = results.filter((s) => s === 409).length;
    const other = results.filter((s) => s !== 201 && s !== 200 && s !== 409);

    const active = await prisma.examSession.count({
      where: { examId: exam.id, status: 'IN_PROGRESS', expectedEndAt: { gt: new Date() } },
    });

    const sortedLatencies = [...latencies].sort((a, b) => a - b);
    console.log(`\n── load-test results ──────────────────────────────`);
    console.log(`accepted:       ${accepted} (expected ${CAPACITY})`);
    console.log(`rejected 409:   ${rejectedCapacity} (expected ${CONCURRENCY - CAPACITY})`);
    console.log(`other statuses: ${other.join(', ') || 'none'}`);
    console.log(`active rows in DB: ${active} (expected ${CAPACITY})`);
    console.log(`total time:     ${elapsedMs} ms (${(CONCURRENCY / (elapsedMs / 1000)).toFixed(1)} starts/s)`);
    console.log(`start latency:  p50=${percentile(sortedLatencies, 50)}ms p95=${percentile(sortedLatencies, 95)}ms max=${sortedLatencies[sortedLatencies.length - 1]}ms`);

    const oversubscribed = active > CAPACITY;
    const capacityHeld = accepted === CAPACITY && rejectedCapacity === CONCURRENCY - CAPACITY;
    const pass = capacityHeld && !oversubscribed && other.length === 0;

    console.log(`\nRESULT: ${pass ? 'PASS' : 'FAIL'}${oversubscribed ? ' — oversubscription detected!' : ''}`);
    process.exitCode = pass ? 0 : 1;
  } finally {
    if (!KEEP) await cleanup();
  }
}

main().catch((err) => {
  console.error('[load-test] fatal:', err instanceof Error ? err.message : err);
  process.exit(1);
});
