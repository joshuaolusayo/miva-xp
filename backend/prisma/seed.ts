import { PrismaClient, UserRole, UserStatus, CentreStatus, DeviceStatus, ExamStatus, ExamAvailabilityMode, QuestionType, StudentStatus, StudentCentreSelectionSource, ExamSessionStatus, LocationType } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// Kept as plain literals rather than importing from @shared/permissions or
// @/common/utils — this script runs directly via `ts-node prisma/seed.ts`
// (see package.json's `prisma.seed`), which does not have the project's
// "@/*" / "@shared/*" tsconfig path aliases registered, so those imports
// would fail to resolve at runtime. Keep in sync with
// shared/src/permissions.ts by hand if that list changes.
const ALL_PERMISSION_SLUGS = [
  'centre.create',
  'centre.update',
  'centre.suspend',
  'centre.view',
  'exam.create',
  'exam.update',
  'exam.publish',
  'exam.assign_centre',
  'students.manage',
  'attendance.view',
  'attendance.export',
  'monitoring.view',
  'audit.view',
];

const SEED_PASSWORD = 'DemoPass123!';

async function hash(password: string) {
  return bcrypt.hash(password, 12);
}

/** Unchanged from the platform's original bootstrap seed — first-run account, gated by SEED_SUPER_ADMIN_* env vars. */
async function seedSuperAdmin() {
  const email = (process.env.SEED_SUPER_ADMIN_EMAIL ?? 'superadmin@miva.university').toLowerCase().trim();
  const name = process.env.SEED_SUPER_ADMIN_NAME ?? 'MIVA Platform Super Admin';
  const password = process.env.SEED_SUPER_ADMIN_PASSWORD ?? 'ChangeMe123!';

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`[seed] Super admin already exists (${email}) — skipping.`);
    return;
  }

  await prisma.user.create({
    data: {
      name,
      email,
      passwordHash: await hash(password),
      role: UserRole.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      mustChangePassword: true,
    },
  });

  console.log(`[seed] Created Super Admin account:`);
  console.log(`[seed]   email:    ${email}`);
  console.log(`[seed]   password: ${password}  (must be changed on first login)`);
}

/** A Platform Admin with every permission slug granted, so the permission-gated routes are all exercisable while testing. */
async function seedPlatformAdmin() {
  const email = 'admin@miva.university';
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`[seed] Platform admin already exists (${email}) — skipping.`);
    return;
  }

  await prisma.user.create({
    data: {
      name: 'Adaeze Okonkwo',
      email,
      passwordHash: await hash(SEED_PASSWORD),
      role: UserRole.PLATFORM_ADMIN,
      permissions: ALL_PERMISSION_SLUGS,
      status: UserStatus.ACTIVE,
      mustChangePassword: false,
    },
  });

  console.log(`[seed] Created Platform Admin account: ${email} / ${SEED_PASSWORD}`);
}

interface CentreSeedInput {
  centreId: string;
  name: string;
  organisationName: string;
  state: string;
  city: string;
  address: string;
  latitude?: number;
  longitude?: number;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  declaredCapacity: number;
  maxConcurrentDevices: number;
  status: CentreStatus;
}

const CENTRE_SEEDS: CentreSeedInput[] = [
  {
    centreId: 'CBT-LAG-00001',
    name: 'MIVA Digital Learning Hub — Lagos',
    organisationName: 'MIVA University',
    state: 'Lagos',
    city: 'Ikeja',
    address: '15 Adeniyi Jones Avenue, Ikeja',
    latitude: 6.6018,
    longitude: 3.3515,
    contactName: 'Ngozi Chukwu',
    contactPhone: '+2348012345001',
    contactEmail: 'lagos.hub@miva.edu.ng',
    declaredCapacity: 120,
    maxConcurrentDevices: 100,
    status: CentreStatus.ACTIVE,
  },
  {
    centreId: 'CBT-ABJ-00001',
    name: 'MIVA Digital Learning Hub — Abuja',
    organisationName: 'MIVA University',
    state: 'FCT',
    city: 'Garki',
    address: 'Plot 442 Constitution Avenue, Garki',
    latitude: 9.0579,
    longitude: 7.4951,
    contactName: 'Emeka Obi',
    contactPhone: '+2348012345002',
    contactEmail: 'abuja.hub@miva.edu.ng',
    declaredCapacity: 80,
    maxConcurrentDevices: 60,
    status: CentreStatus.ACTIVE,
  },
  {
    centreId: 'CBT-OYO-00001',
    name: 'MIVA Digital Learning Hub — Ibadan',
    organisationName: 'MIVA University',
    state: 'Oyo',
    city: 'Ibadan',
    address: '5 Ring Road, Ibadan',
    latitude: 7.3775,
    longitude: 3.947,
    contactName: 'Bisi Adewale',
    contactPhone: '+2348012345003',
    contactEmail: 'ibadan.hub@miva.edu.ng',
    declaredCapacity: 100,
    maxConcurrentDevices: 80,
    status: CentreStatus.ACTIVE,
  },
  {
    centreId: 'CBT-KAN-00001',
    name: 'MIVA Digital Learning Hub — Kano',
    organisationName: 'MIVA University',
    state: 'Kano',
    city: 'Kano Municipal',
    address: '23 Ibrahim Taiwo Road, Kano',
    contactName: 'Aisha Bello',
    contactPhone: '+2348012345004',
    contactEmail: 'kano.hub@miva.edu.ng',
    declaredCapacity: 60,
    maxConcurrentDevices: 50,
    // No lat/lng yet — exercises the "Auto-resolve coordinates" action in the UI.
    status: CentreStatus.PENDING,
  },
  {
    centreId: 'CBT-RIV-00001',
    name: 'MIVA Digital Learning Hub — Port Harcourt',
    organisationName: 'MIVA University',
    state: 'Rivers',
    city: 'Port Harcourt',
    address: '10 Aba Road, Port Harcourt',
    latitude: 4.8156,
    longitude: 7.0498,
    contactName: 'Tamuno Wonu',
    contactPhone: '+2348012345005',
    contactEmail: 'ph.hub@miva.edu.ng',
    declaredCapacity: 90,
    maxConcurrentDevices: 70,
    // Suspended — exercises the reactivate flow / suspended-badge states in the UI.
    status: CentreStatus.SUSPENDED,
  },
];

async function seedCentres(): Promise<Record<string, string>> {
  const idsByCode: Record<string, string> = {};
  const passwordHash = await hash(SEED_PASSWORD);

  for (const seed of CENTRE_SEEDS) {
    const existing = await prisma.centre.findUnique({ where: { centreId: seed.centreId } });
    if (existing) {
      console.log(`[seed] Centre ${seed.centreId} already exists — skipping.`);
      idsByCode[seed.centreId] = existing.id;
      continue;
    }

    const centre = await prisma.centre.create({
      data: {
        centreId: seed.centreId,
        name: seed.name,
        organisationName: seed.organisationName,
        state: seed.state,
        city: seed.city,
        address: seed.address,
        latitude: seed.latitude,
        longitude: seed.longitude,
        contactName: seed.contactName,
        contactPhone: seed.contactPhone,
        contactEmail: seed.contactEmail,
        declaredCapacity: seed.declaredCapacity,
        maxConcurrentDevices: seed.maxConcurrentDevices,
        status: seed.status,
        passwordHash,
        mustChangePassword: false,
      },
    });
    idsByCode[seed.centreId] = centre.id;
    console.log(`[seed] Created centre ${seed.centreId} (${seed.name}) — login password: ${SEED_PASSWORD}`);
  }

  return idsByCode;
}

/** A handful of Device rows per active centre so the "Connected devices" panel isn't empty on first load. Deliberately no ONLINE rows — that status is only meaningful for a real live socket, and the platform's own stale-device sweep would flip a fake one back to OFFLINE within ~45s anyway. */
async function seedDevices(centreIdsByCode: Record<string, string>) {
  const targets: { code: string; devices: { suffix: string; status: DeviceStatus }[] }[] = [
    {
      code: 'CBT-LAG-00001',
      devices: [
        { suffix: 'kiosk-01', status: DeviceStatus.OFFLINE },
        { suffix: 'kiosk-02', status: DeviceStatus.BLOCKED },
      ],
    },
    {
      code: 'CBT-ABJ-00001',
      devices: [{ suffix: 'kiosk-01', status: DeviceStatus.OFFLINE }],
    },
  ];

  for (const target of targets) {
    const centreId = centreIdsByCode[target.code];
    if (!centreId) continue;

    for (const d of target.devices) {
      const deviceIdentifier = `seed-${target.code.toLowerCase()}-${d.suffix}`;
      const existing = await prisma.device.findUnique({ where: { deviceIdentifier } });
      if (existing) continue;

      await prisma.device.create({
        data: {
          deviceIdentifier,
          centreId,
          status: d.status,
          lastSeenAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        },
      });
    }
  }
  console.log('[seed] Seeded demo devices.');
}

/** A CENTRE_ADMIN user scoped to the Lagos centre via the CentreUser join table (see AuthPrincipalResolver.resolve). */
async function seedCentreAdmin(centreIdsByCode: Record<string, string>) {
  const email = 'centreadmin@miva.university';
  const lagosId = centreIdsByCode['CBT-LAG-00001'];
  if (!lagosId) {
    console.log('[seed] Lagos centre missing — skipping centre admin seed.');
    return;
  }

  let user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    user = await prisma.user.create({
      data: {
        name: 'Funmi Lawal',
        email,
        passwordHash: await hash(SEED_PASSWORD),
        role: UserRole.CENTRE_ADMIN,
        status: UserStatus.ACTIVE,
        mustChangePassword: false,
      },
    });
    console.log(`[seed] Created Centre Admin account: ${email} / ${SEED_PASSWORD} (scoped to CBT-LAG-00001)`);
  } else {
    console.log(`[seed] Centre admin already exists (${email}) — skipping.`);
  }

  await prisma.centreUser.upsert({
    where: { centreId_userId: { centreId: lagosId, userId: user.id } },
    update: {},
    create: { centreId: lagosId, userId: user.id, role: 'centre_admin' },
  });
}

interface QuestionSeedInput {
  questionNumber: number;
  questionType: QuestionType;
  questionText: string;
  options: Record<string, string> | null;
  correctAnswer: string;
  marks: number;
}

const SAMPLE_QUESTIONS: QuestionSeedInput[] = [
  {
    questionNumber: 1,
    questionType: QuestionType.SINGLE_CHOICE,
    questionText: 'What is the capital of Nigeria?',
    options: { A: 'Lagos', B: 'Abuja', C: 'Kano', D: 'Ibadan' },
    correctAnswer: 'B',
    marks: 10,
  },
  {
    questionNumber: 2,
    questionType: QuestionType.MULTIPLE_CHOICE,
    questionText: 'Which of the following are Nigerian states?',
    options: { A: 'Lagos', B: 'Accra', C: 'Kano', D: 'Nairobi' },
    correctAnswer: 'A,C',
    marks: 15,
  },
  {
    questionNumber: 3,
    questionType: QuestionType.TRUE_FALSE,
    questionText: 'Lagos is the current capital of Nigeria.',
    options: null,
    correctAnswer: 'FALSE',
    marks: 5,
  },
  {
    questionNumber: 4,
    questionType: QuestionType.SHORT_ANSWER,
    questionText: 'Name the river that shares its name with the country.',
    options: null,
    correctAnswer: 'Niger',
    marks: 10,
  },
  {
    questionNumber: 5,
    questionType: QuestionType.SINGLE_CHOICE,
    questionText: 'Which of these is a primary function of an operating system?',
    options: { A: 'Resource management', B: 'Web hosting', C: 'Video editing', D: 'Email delivery' },
    correctAnswer: 'A',
    marks: 10,
  },
];

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

interface ExamPeriodSeedInput {
  name: string;
  startsAt: Date;
  endsAt: Date;
}

/**
 * Two demo periods: one already-closed period covering the historical
 * CLOSED/ARCHIVED exams, and one CURRENT period (now falls inside its
 * [startsAt, endsAt) window) covering the upcoming/live exams. Centre
 * selection (spec section 96) is only actionable for a student while their
 * exam's period is current, so the seeds below that exercise the
 * selection/home-preference flows all attach to '2026 Semester A'.
 */
function buildExamPeriodSeeds(now: number): ExamPeriodSeedInput[] {
  return [
    {
      name: '2025 Semester B',
      startsAt: new Date(now - 60 * DAY_MS),
      endsAt: new Date(now - 10 * DAY_MS),
    },
    {
      name: '2026 Semester A',
      startsAt: new Date(now - 5 * DAY_MS),
      endsAt: new Date(now + 40 * DAY_MS),
    },
  ];
}

async function seedExamPeriods(): Promise<Record<string, string>> {
  const seeds = buildExamPeriodSeeds(Date.now());
  const idsByName: Record<string, string> = {};

  for (const seed of seeds) {
    const existing = await prisma.examPeriod.findFirst({ where: { name: seed.name } });
    if (existing) {
      console.log(`[seed] Exam period "${seed.name}" already exists — skipping.`);
      idsByName[seed.name] = existing.id;
      continue;
    }

    const period = await prisma.examPeriod.create({
      data: { name: seed.name, startsAt: seed.startsAt, endsAt: seed.endsAt },
    });
    idsByName[seed.name] = period.id;
    console.log(`[seed] Created exam period "${seed.name}".`);
  }

  return idsByName;
}

interface ExamSeedInput {
  code: string;
  name: string;
  description: string;
  status: ExamStatus;
  availabilityMode: ExamAvailabilityMode;
  scheduledStartAt: Date;
  scheduledEndAt: Date;
  durationSeconds: number;
  maxScore: number;
  passMark: number;
  withQuestions: boolean;
  assignedCentreCodes: string[];
  /// Which demo ExamPeriod (by name, see buildExamPeriodSeeds) this exam
  /// belongs to — sets Exam.periodId, which is what opts an exam into
  /// period-based centre selection (spec section 96). Omitted entirely for
  /// exams that don't need to exercise that flow in the demo (e.g. the
  /// bypass-clearance LIVE exam below).
  periodName?: string;
  bypassCentreClearance?: boolean;
}

function buildExamSeeds(now: number): ExamSeedInput[] {
  // Testing convenience: every exam's window closes at the end of Dec 31
  // (current year) so nothing expires mid-demo.
  const year = new Date(now).getFullYear();
  const examEnd = new Date(year, 11, 31, 23, 59, 59);

  return [
    {
      code: 'GST101-2026A',
      name: 'Use of English I',
      description: 'First-semester communication skills examination.',
      status: ExamStatus.DRAFT,
      availabilityMode: ExamAvailabilityMode.SELECTED_CENTRES,
      scheduledStartAt: new Date(now + 21 * DAY_MS),
      scheduledEndAt: examEnd,
      durationSeconds: 5400,
      maxScore: 50,
      passMark: 25,
      withQuestions: false,
      assignedCentreCodes: [],
      // Upcoming, same cycle as MTH102 — attaches to the current period so
      // it's covered by the same period-wide centre selection.
      periodName: '2026 Semester A',
    },
    {
      code: 'MTH102-2026A',
      name: 'General Mathematics II',
      description: 'Covers calculus, matrices, and probability fundamentals.',
      status: ExamStatus.SCHEDULED,
      availabilityMode: ExamAvailabilityMode.SELECTED_CENTRES,
      scheduledStartAt: new Date(now + 3 * DAY_MS),
      scheduledEndAt: examEnd,
      durationSeconds: 5400,
      maxScore: 50,
      passMark: 25,
      withQuestions: true,
      assignedCentreCodes: ['CBT-LAG-00001', 'CBT-ABJ-00001'],
      // Current period — so the student portal's period-wide centre-selection
      // step (spec section 96) has something live to exercise.
      periodName: '2026 Semester A',
    },
    {
      code: 'CSC201-2026A',
      name: 'Data Structures & Algorithms',
      description: 'Core computer science examination, open to every active centre.',
      status: ExamStatus.LIVE,
      availabilityMode: ExamAvailabilityMode.ALL_ACTIVE_CENTRES,
      scheduledStartAt: new Date(now - 1 * HOUR_MS),
      scheduledEndAt: examEnd,
      durationSeconds: 7200,
      maxScore: 100,
      passMark: 50,
      withQuestions: true,
      assignedCentreCodes: [],
      // Phase 5: per-exam bypass on — exercises the 96.4 "any student, any
      // centre" path so the LIVE exam is writable in the demo without the
      // student having to pre-select a centre.
      bypassCentreClearance: true,
    },
    {
      code: 'PHY101-2026A',
      name: 'General Physics I',
      description: 'Paused mid-window — exercises the Resume action.',
      status: ExamStatus.PAUSED,
      availabilityMode: ExamAvailabilityMode.SELECTED_CENTRES,
      scheduledStartAt: new Date(now - 30 * 60 * 1000),
      scheduledEndAt: examEnd,
      durationSeconds: 5400,
      maxScore: 60,
      passMark: 30,
      withQuestions: true,
      assignedCentreCodes: ['CBT-LAG-00001', 'CBT-OYO-00001', 'CBT-ABJ-00001'],
      periodName: '2026 Semester A',
    },
    {
      code: 'ECO101-2025B',
      name: 'Principles of Economics',
      description: 'Previous-semester examination, now closed.',
      status: ExamStatus.CLOSED,
      availabilityMode: ExamAvailabilityMode.SELECTED_CENTRES,
      scheduledStartAt: new Date(now - 4 * DAY_MS),
      scheduledEndAt: examEnd,
      durationSeconds: 5400,
      maxScore: 50,
      passMark: 25,
      withQuestions: true,
      assignedCentreCodes: ['CBT-LAG-00001'],
      periodName: '2025 Semester B',
    },
    {
      code: 'GST102-2025A',
      name: 'Nigerian Peoples & Culture',
      description: 'Archived — exercises the fully end-of-lifecycle state.',
      status: ExamStatus.ARCHIVED,
      availabilityMode: ExamAvailabilityMode.SELECTED_CENTRES,
      scheduledStartAt: new Date(now - 30 * DAY_MS),
      scheduledEndAt: examEnd,
      durationSeconds: 5400,
      maxScore: 50,
      passMark: 25,
      withQuestions: true,
      assignedCentreCodes: ['CBT-ABJ-00001', 'CBT-RIV-00001'],
      periodName: '2025 Semester B',
    },
  ];
}

async function seedExams(centreIdsByCode: Record<string, string>, periodIdsByName: Record<string, string>) {
  const seeds = buildExamSeeds(Date.now());

  for (const seed of seeds) {
    const existing = await prisma.exam.findUnique({ where: { code: seed.code } });
    if (existing) {
      // Keep existing rows but re-apply the Dec 31 testing end date so a
      // plain re-seed fixes stale windows without wiping anything.
      if (existing.scheduledEndAt.getTime() !== seed.scheduledEndAt.getTime()) {
        await prisma.exam.update({
          where: { id: existing.id },
          data: { scheduledEndAt: seed.scheduledEndAt },
        });
        console.log(`[seed] Exam ${seed.code} exists — updated scheduledEndAt to Dec 31.`);
      } else {
        console.log(`[seed] Exam ${seed.code} already exists — skipping.`);
      }
      continue;
    }

    const exam = await prisma.exam.create({
      data: {
        code: seed.code,
        name: seed.name,
        description: seed.description,
        instructions: 'Read each question carefully. Do not refresh the browser during the examination.',
        scheduledStartAt: seed.scheduledStartAt,
        scheduledEndAt: seed.scheduledEndAt,
        durationSeconds: seed.durationSeconds,
        maxScore: seed.maxScore,
        passMark: seed.passMark,
        availabilityMode: seed.availabilityMode,
        status: seed.status,
        periodId: seed.periodName ? periodIdsByName[seed.periodName] : undefined,
        bypassCentreClearance: seed.bypassCentreClearance ?? false,
      },
    });

    if (seed.withQuestions) {
      await prisma.examQuestion.createMany({
        data: SAMPLE_QUESTIONS.map((q) => ({
          examId: exam.id,
          version: 1,
          questionNumber: q.questionNumber,
          questionType: q.questionType,
          questionText: q.questionText,
          options: q.options ?? undefined,
          correctAnswer: q.correctAnswer,
          marks: q.marks,
        })),
      });
    }

    if (seed.assignedCentreCodes.length > 0) {
      const centreDbIds = seed.assignedCentreCodes.map((code) => centreIdsByCode[code]).filter((id): id is string => Boolean(id));
      await prisma.examCentre.createMany({
        data: centreDbIds.map((centreId) => ({ examId: exam.id, centreId, enabled: true })),
      });
    }

    console.log(`[seed] Created exam ${seed.code} (${seed.status}).`);
  }
}

/** Demo students (Phase 5) — matric-style identifiers, all sharing SEED_PASSWORD. */
async function seedStudents(): Promise<Record<string, string>> {
  const passwordHash = await hash(SEED_PASSWORD);
  const seeds = [
    { studentIdentifier: 'MIV/2023/001', name: 'Chinedu Eze', email: 'chinedu.eze@miva.edu.ng' },
    { studentIdentifier: 'MIV/2023/002', name: 'Amina Yusuf', email: 'amina.yusuf@miva.edu.ng' },
    { studentIdentifier: 'MIV/2023/003', name: 'Oluwaseun Adeyemi', email: 'oluwaseun.adeyemi@miva.edu.ng' },
    { studentIdentifier: 'MIV/2023/004', name: 'Fatima Bello', email: 'fatima.bello@miva.edu.ng' },
    { studentIdentifier: 'MIV/2023/005', name: 'Emeka Obi', email: 'emeka.obi@miva.edu.ng' },
    { studentIdentifier: 'MIV/2023/006', name: 'Blessing Okonkwo', email: 'blessing.okonkwo@miva.edu.ng' },
    { studentIdentifier: 'MIV/2023/007', name: 'Ibrahim Musa', email: 'ibrahim.musa@miva.edu.ng' },
    { studentIdentifier: 'MIV/2023/008', name: 'Ngozi Okafor', email: 'ngozi.okafor@miva.edu.ng' },
    { studentIdentifier: 'MIV/2023/009', name: 'Tunde Bakare', email: 'tunde.bakare@miva.edu.ng' },
    { studentIdentifier: 'MIV/2023/010', name: 'Halima Sani', email: 'halima.sani@miva.edu.ng' },
    { studentIdentifier: 'MIV/2024/001', name: 'Chiamaka Nwosu', email: 'chiamaka.nwosu@miva.edu.ng' },
    { studentIdentifier: 'MIV/2024/002', name: 'Yusuf Danjuma', email: 'yusuf.danjuma@miva.edu.ng' },
  ];

  const idsByIdentifier: Record<string, string> = {};
  for (const seed of seeds) {
    const existing = await prisma.student.findUnique({ where: { studentIdentifier: seed.studentIdentifier } });
    if (existing) {
      idsByIdentifier[seed.studentIdentifier] = existing.id;
      continue;
    }
    const student = await prisma.student.create({
      data: {
        studentIdentifier: seed.studentIdentifier,
        name: seed.name,
        email: seed.email,
        passwordHash,
        status: StudentStatus.ACTIVE,
        mustChangePassword: false,
      },
    });
    idsByIdentifier[seed.studentIdentifier] = student.id;
    console.log(`[seed] Created student ${seed.studentIdentifier} (${seed.name}) — login password: ${SEED_PASSWORD}`);
  }
  return idsByIdentifier;
}

/**
 * Per-period centre selections (spec section 96) for the demo students. A
 * student picks ONE centre per exam period — that choice applies to every
 * exam within it (StudentCentreSelection is keyed by (studentId, periodId),
 * not by exam) — so these all attach to the current '2026 Semester A' period.
 */
async function seedStudentSelections(
  studentIdsByIdentifier: Record<string, string>,
  centreIdsByCode: Record<string, string>,
  periodIdsByName: Record<string, string>,
) {
  const selections = [
    { student: 'MIV/2023/001', period: '2026 Semester A', centre: 'CBT-LAG-00001', source: StudentCentreSelectionSource.SELF_SELECTED },
    { student: 'MIV/2023/002', period: '2026 Semester A', centre: 'CBT-ABJ-00001', source: StudentCentreSelectionSource.SELF_SELECTED },
    { student: 'MIV/2023/003', period: '2026 Semester A', centre: 'CBT-LAG-00001', source: StudentCentreSelectionSource.ADMIN_REASSIGNED, reason: 'Lives near Lagos hub; overrides prior Oyo choice.' },
    { student: 'MIV/2023/004', period: '2026 Semester A', centre: 'CBT-KAN-00001', source: StudentCentreSelectionSource.SELF_SELECTED },
    { student: 'MIV/2023/005', period: '2026 Semester A', centre: 'CBT-OYO-00001', source: StudentCentreSelectionSource.SELF_SELECTED },
    { student: 'MIV/2023/006', period: '2026 Semester A', centre: 'CBT-RIV-00001', source: StudentCentreSelectionSource.SELF_SELECTED },
    { student: 'MIV/2023/007', period: '2026 Semester A', centre: 'CBT-ABJ-00001', source: StudentCentreSelectionSource.SELF_SELECTED },
    { student: 'MIV/2023/008', period: '2026 Semester A', centre: 'CBT-RIV-00001', source: StudentCentreSelectionSource.ADMIN_REASSIGNED, reason: 'Rivers centre at capacity; moved to nearest available seat.' },
    { student: 'MIV/2023/009', period: '2026 Semester A', centre: 'CBT-LAG-00001', source: StudentCentreSelectionSource.SELF_SELECTED },
    { student: 'MIV/2023/010', period: '2026 Semester A', centre: 'CBT-KAN-00001', source: StudentCentreSelectionSource.SELF_SELECTED },
    { student: 'MIV/2024/001', period: '2026 Semester A', centre: 'CBT-OYO-00001', source: StudentCentreSelectionSource.SELF_SELECTED },
    { student: 'MIV/2024/002', period: '2026 Semester A', centre: 'CBT-ABJ-00001', source: StudentCentreSelectionSource.ADMIN_REASSIGNED, reason: 'Kaduna centre decommissioned; reassigned to Abuja.' },
  ];

  for (const s of selections) {
    const studentId = studentIdsByIdentifier[s.student];
    const periodId = periodIdsByName[s.period];
    const centreId = centreIdsByCode[s.centre];
    if (!studentId || !periodId || !centreId) continue;

    await prisma.studentCentreSelection.upsert({
      where: { studentId_periodId: { studentId, periodId } },
      update: {},
      create: {
        studentId,
        periodId,
        centreId,
        source: s.source,
        ...(s.reason ? { reassignedReason: s.reason, reassignedAt: new Date() } : {}),
      },
    });
  }
  console.log('[seed] Seeded demo student centre selections.');
}

/** A completed ExamSession against the CLOSED previous-semester exam so the "past result" surfaces in the portal. */
async function seedStudentSessions(
  studentIdsByIdentifier: Record<string, string>,
  centreIdsByCode: Record<string, string>,
  examIdsByCode: Record<string, string>,
) {
  const studentId = studentIdsByIdentifier['MIV/2023/001'];
  const examId = examIdsByCode['ECO101-2025B'];
  const centreId = centreIdsByCode['CBT-LAG-00001'];
  if (!studentId || !examId || !centreId) return;

  const existing = await prisma.examSession.findUnique({
    where: { examId_studentId: { examId, studentId } },
  });
  if (existing) return;

  const startedAt = new Date(Date.now() - 4 * DAY_MS);
  await prisma.examSession.create({
    data: {
      examId,
      studentId,
      centreId,
      locationType: LocationType.CBT_CENTRE,
      startedAt,
      expectedEndAt: new Date(startedAt.getTime() + 5400 * 1000),
      endedAt: new Date(startedAt.getTime() + 3600 * 1000),
      status: ExamSessionStatus.SUBMITTED,
      score: 32,
    },
  });
  console.log('[seed] Seeded a completed demo exam session (MIV/2023/001 × ECO101-2025B).');
}

// Demo data (Platform Admin, Centre Admin, centres, devices, exams,
// students, sample sessions — everything below the real Super Admin) all
// shares one publicly-known password (SEED_PASSWORD). That's fine for local
// dev/staging, but seeding it straight into a real production database by
// accident (e.g. a naive "run migrations + seed" release step) would plant
// live accounts with a known password. Local dev keeps working exactly as
// before with zero config; a production deploy must opt in explicitly.
const SHOULD_SEED_DEMO_DATA = process.env.NODE_ENV !== 'production' || process.env.SEED_DEMO_DATA === 'true';

async function main() {
  // Make it impossible to mistake which database this run is pointed at —
  // an inline DATABASE_URL override that loses to .env has bitten us before.
  const dbUrl = process.env.DATABASE_URL ?? '';
  let dbTarget = 'unknown (DATABASE_URL not set)';
  try {
    const parsed = new URL(dbUrl);
    dbTarget = `${parsed.hostname}${parsed.pathname}`;
  } catch {
    /* non-URL connection string — show nothing sensitive */
  }
  console.log(`[seed] Target database: ${dbTarget}`);

  await seedSuperAdmin();

  if (!SHOULD_SEED_DEMO_DATA) {
    console.log(
      '[seed] NODE_ENV=production and SEED_DEMO_DATA is not "true" — skipping demo Platform Admin/Centre Admin/' +
        'centres/devices/exams/students. Set SEED_DEMO_DATA=true to seed them anyway (e.g. for a staging deploy).',
    );
    console.log('[seed] Done. Only the Super Admin above was created/verified.');
    return;
  }

  await seedPlatformAdmin();
  const periodIdsByName = await seedExamPeriods();
  const centreIdsByCode = await seedCentres();
  await seedCentreAdmin(centreIdsByCode);
  await seedDevices(centreIdsByCode);
  await seedExams(centreIdsByCode, periodIdsByName);

  const studentIdsByIdentifier = await seedStudents();
  const examIdsByCode = await prisma.exam.findMany({ select: { code: true, id: true } }).then((rows) =>
    Object.fromEntries(rows.map((row) => [row.code, row.id])),
  );
  await seedStudentSelections(studentIdsByIdentifier, centreIdsByCode, periodIdsByName);
  await seedStudentSessions(studentIdsByIdentifier, centreIdsByCode, examIdsByCode);

  console.log('[seed] Done. Sign-in reference (all seeded demo accounts share one password unless noted):');
  console.log(`[seed]   Platform Admin — admin@miva.university / ${SEED_PASSWORD}`);
  console.log(`[seed]   Centre Admin   — centreadmin@miva.university / ${SEED_PASSWORD}`);
  console.log(`[seed]   Any seeded centre login — its Centre ID (e.g. CBT-LAG-00001) / ${SEED_PASSWORD}`);
  console.log(`[seed]   Any seeded student login — its matric number (e.g. MIV/2023/001) / ${SEED_PASSWORD}`);
}

main()
  .catch((err) => {
    console.error('[seed] Failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
