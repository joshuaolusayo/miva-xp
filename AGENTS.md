# AGENTS.md — MIVA CBT Platform Developer Guide

> **Purpose:** Single source of truth for anyone (human or AI agent) working on this codebase.
> Read this before making changes. See `docs/FEATURES.md` for what's actually built vs. planned,
> and `docs/FEATURE_SPECIFICATION.md` / `docs/PRD.md` for the full requirements.

---

## 1. Architecture Overview

```
xp/
├── backend/              NestJS 10 REST API (TypeScript, Prisma ORM, PostgreSQL)
├── management-portal/    Next.js 15 Examination Management Portal (React 19, Tailwind v4)
├── student-portal/       Next.js 15 Student Exam Portal (React 19, Tailwind v4)
├── shared/                Shared TypeScript enums/types/constants (no React deps — kept pure)
├── docs/                  Spec, PRD, FEATURES.md (build status), ADRs
└── docker-compose.yml
```

| Service            | Framework  | Port | Notes                              |
|---------------------|------------|------|--------------------------------------|
| Backend API         | NestJS 10  | 4001 | prefix `/api/v1`, Swagger at `/api/docs` in dev |
| Management Portal   | Next.js 15 | 4000 | proxies `/api/v1/*` to the backend via `next.config.ts` rewrites |
| Student Portal      | Next.js 15 | 4002 | same proxy pattern |
| PostgreSQL          | —          | 5435 | docker-compose, local dev only |
| Redis                | —          | 6380 | docker-compose; wired into the backend since Phase 8 (Redis-backed throttler storage + Socket.IO pub/sub). Degrades gracefully when down |
| MailHog              | —          | 1025/8025 | docker-compose (dev only) — SMTP capture for `EMAIL_PROVIDER=smtp` local testing; UI/API at :8025 |

### Backend Module Architecture (Phase 1)

```
backend/src/
├── common/             Guards, decorators, filters, pipes, interceptors, utils
│   ├── config/         env-validation.ts (startup checks — fails fast on missing env)
│   ├── filters/        GlobalExceptionFilter (Prisma + HTTP error handling)
│   ├── guards/         JwtAuthGuard (global default), RolesGuard, PermissionsGuard,
│   │                   RedisFaultTolerantThrottlerGuard (global rate limiter)
│   ├── interceptors/   AuditInterceptor (global), MustChangePasswordInterceptor (global)
│   ├── decorators/     @Public(), @Roles(), @RequiresPermissions(), @CurrentUser()
│   └── utils/           duration parsing, temp password generation, state→centre-code mapping
├── modules/            auth, users, centres, exams, students, exam-sessions, answers, exam-access,
│                       devices, monitoring, reports, exports, notifications, maps, audit-logs, realtime
├── health/              GET /health, /health/liveness, /health/readiness
└── prisma/              Global PrismaService (connects eagerly at boot)
```

Every module listed in `docs/FEATURES.md` as built lives under `modules/` — the
abbreviated Phase 1 map above is not exhaustive. See `docs/FEATURES.md` for what
exists vs. planned; don't add a module without updating that file in the same change.

### Request Pipeline

```
Request
  → Helmet (security headers)
  → CORS (origin allowlist: MANAGEMENT_PORTAL_URL, STUDENT_PORTAL_URL)
  → ThrottlerGuard (global rate limit — 300 req/min default; backed by
     RedisThrottlerStorage when REDIS_URL is set, in-memory otherwise.
     RedisFaultTolerantThrottlerGuard — registered in app.module.ts — falls
     through to allowing requests while Redis is down, so a dead Redis never
     500s the API; it logs a warn and enforcement resumes on recovery)
  → cookie-parser
  → EmptyStringToNullPipe (strips empty strings so optional DTO fields validate cleanly)
  → ValidationPipe (whitelist, forbidNonWhitelisted, transform)
  → JwtAuthGuard (global default — every route requires a valid access token unless @Public())
  → RolesGuard / PermissionsGuard (per-route, via @UseGuards())
  → MustChangePasswordInterceptor (global — blocks API use while a temp password is active)
  → Controller handler
  → AuditInterceptor (global — logs every mutating request to audit_log, fire-and-forget)
  → GlobalExceptionFilter (catches everything, returns structured JSON)
```

### Two distinct auth "principals"

`AuthenticatedPrincipal.principalType` is either `'user'` (Super Admin / Platform Admin /
Centre Admin — the `User` table) or `'centre'` (a CBT centre authenticating itself with its
Centre ID + password — spec section 9). **Only the `'user'` principal is implemented in
Phase 1.** The `'centre'` principal type is modeled in the type but has no login endpoint yet
— that's Phase 2. Don't assume every authenticated request is a `User`.

---

## 2. Setup & Running

```bash
# 1. Start infrastructure
docker-compose up -d              # PostgreSQL (5435) + Redis (6380) + MailHog (1025/8025)

# 2. Configure
cp backend/.env.example backend/.env
cp management-portal/.env.example management-portal/.env.local
cp student-portal/.env.example student-portal/.env.local

# 3. Install + set up the database
yarn install
cd backend && yarn prisma generate && yarn prisma migrate dev && yarn prisma:seed && cd ..

# 4. Run everything
yarn dev:all
# Backend :4001 | Management Portal :4000 | Student Portal :4002
```

### Critical Environment Variables (`backend/.env`)

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` | Yes | Must be different values — the server refuses to boot otherwise |
| `MANAGEMENT_PORTAL_URL` / `STUDENT_PORTAL_URL` | Yes | CORS allowlist |
| `SEED_SUPER_ADMIN_*` | No (has defaults) | Used only by `prisma/seed.ts` |

The server **will not start** if a required variable is missing — see `common/config/env-validation.ts`.

---

## 3. Code Conventions

### NestJS Patterns
- **Module structure:** each feature module has `<name>.module.ts`, `<name>.controller.ts`,
  `<name>.service.ts`, `dto/`. Keep controllers thin — business logic lives in the service.
- **DTOs:** `class-validator` decorators, PascalCase file names (`create-centre.dto.ts` file,
  `CreateCentreDto` class). `ValidationPipe` has `forbidNonWhitelisted: true` — any field not
  declared on the DTO is rejected with a 400, not silently dropped.
- **Auth:** JWT access token (15m) + httpOnly refresh cookie (30d, rotated on every refresh,
  hashed at rest via SHA-256 for lookup — never store raw tokens). Cookie path is scoped to
  `/api/v1/auth` — if you add a proxy/rewrite in a frontend, make sure cookies still reach it.
- **Guards:** `RolesGuard` for role-based checks (`SUPER_ADMIN` always passes), `PermissionsGuard`
  for fine-grained PLATFORM_ADMIN slugs. `JwtAuthGuard` is global — mark public routes with
  `@Public()` rather than trying to remove the guard per-route.
- **Error handling:** throw `HttpException` subclasses. `GlobalExceptionFilter` normalises
  everything (including Prisma errors) into `{ error: { code, message, details? } }`. `details`
  is dev-only — never leaks in production.

### Prisma Patterns
- Every model is accessed via the **typed** Prisma client (`this.prisma.centre.findMany(...)`)
  — this codebase does **not** use the `(this.prisma as any).model` escape hatch from the
  reference ShiftDove codebase. There's no legacy-migration-drift problem here yet; keep it
  that way by always running `prisma generate` after touching `schema.prisma` (see below).
- snake_case DB columns/tables via `@map`/`@@map`; UUID primary keys throughout.
- After **any** `schema.prisma` change:
  ```bash
  cd backend && npx prisma migrate dev --name <description> && npx prisma generate
  ```
  Skipping `prisma generate` is the #1 cause of "works until you touch the schema" 500s.

### Naming Conventions
- Files: `kebab-case.service.ts`, `kebab-case.controller.ts`, `kebab-case.module.ts`
- DTOs: `PascalCase.dto.ts`
- API routes: `kebab-case` under `/api/v1/`
- Migrations: `YYYYMMDDHHMMSS_descriptive_name` (Prisma generates this)

### Frontend Forms (react-hook-form + zod)
Both frontends use `react-hook-form` + `zod` via `zodResolver` from `@hookform/resolvers/zod`
(Zod v3). **Never** use raw `useState` for form state — see any `app/(portal)/**/new/page.tsx`
in `management-portal` for the pattern.

```typescript
const schema = z.object({ email: z.string().email() });
const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(schema) });
```

### Frontend Data Freshness (React Query)
Every `useMutation` in `src/hooks/*` calls `qc.invalidateQueries()` in `onSuccess` — never call
`api.post/patch/delete` directly from a component event handler. See `src/hooks/use-centres.ts`
for the pattern to copy when adding a new resource.

### API Client Pattern
Both frontends' `lib/api-client.ts` is a same-origin fetch wrapper (proxied to the backend via
`next.config.ts` `rewrites()`, **not** `NEXT_PUBLIC_API_URL` pointing cross-origin) so the
httpOnly refresh cookie stays first-party. It auto-retries once on a 401 via `/auth/refresh`.
The access token itself lives only in the `ApiClient` instance's memory — never in
`localStorage`. `localStorage` holds only non-sensitive user display info, used to paint the UI
before `hydrate()` confirms the session server-side on page load.

### Testing Patterns
```bash
cd backend
yarn test              # Unit tests (mocked Prisma, no DB needed)
yarn test:cov          # Coverage report
```
- Test files: `*.spec.ts` alongside source files
- Use `@nestjs/testing` `Test.createTestingModule()`, mock `PrismaService` — never hit a real DB
  in a unit test
- Every new service should ship with at least one spec file covering its core business rules
  (not just CRUD plumbing) — see `auth.service.spec.ts` (lockout logic) and
  `centres.service.spec.ts` (Centre ID generation, capacity validation) as the bar to match
- **Mocking `$transaction`:** several services call it in both the array form
  (`prisma.$transaction([...])`) and the interactive-callback form
  (`prisma.$transaction(async (tx) => {...})`), sometimes in the same file. Mock it once, in a
  way that supports both:
  ```typescript
  $transaction: jest.fn((arg) => (typeof arg === 'function' ? arg(prismaMock) : Promise.all(arg)))
  ```
  Reuse this exact mock rather than writing a narrower one per test file — it's what every
  existing spec that touches `$transaction` already does.

### File Size Discipline
Keep files focused — this is a standing project requirement, not a suggestion. If a file (backend
service/controller or frontend page/component) is growing past roughly 200 lines, or is doing two
clearly separable jobs, split it **before** adding more to it rather than after:
- **Backend:** pull pure, non-DI logic (parsing/validation, ID generation, token issuance, etc.)
  into a plain-function `utils/*.util.ts` file next to the module rather than a new injectable —
  it's lower-risk (no `*.module.ts` provider wiring, no test-setup changes) and just as testable.
  Re-export any types/functions the module's consumers already import from it (e.g.
  `export type { RowError }` in `exam-questions.service.ts` after its CSV logic moved out) so
  nothing else has to change its imports.
- **Frontend:** pull a self-contained section of a page (a card, a panel, a dialog) into its own
  component under `components/<domain>/`. A component that owns its own data fetching (e.g.
  `ConnectedDevicesCard` calling its own hooks by `centreId` prop) is preferable to threading
  query results down through props from the page.
- Either way, verify nothing broke: `npx tsc --noEmit` (backend and whichever frontend you
  touched) and `yarn test` for anything with a `.spec.ts` file affected by the move.

---

## 4. Key Patterns Reference

### Adding a New Module
1. `backend/src/modules/<name>/` with `module.ts`, `controller.ts`, `service.ts`, `dto/`
2. Add the Prisma model to `schema.prisma` if needed, then `prisma migrate dev` + `prisma generate`
3. Register in `app.module.ts` imports array
4. Add a Swagger tag in `main.ts` (dev-only Swagger doc)
5. Write `*.spec.ts` covering the module's actual business rules
6. **Update `docs/FEATURES.md`** — move the item from "not started" into the relevant phase
   with a ✅, and note any simplification you made

### Auth Flow
```
POST /auth/login → validate credentials → check lockout/status
  → bcrypt.compare → issue access token (15m) + refresh token (30d, httpOnly cookie, rotated)

POST /auth/refresh → read cookie → hash + look up RefreshToken row → validate not expired/revoked
  → revoke old, issue new pair (rotation)

GET protected route → JwtStrategy loads the User fresh from DB on every request (not just from
  the JWT payload) so a suspension/role change takes effect immediately, not after token expiry
```

### Global Exception Response Format
```json
{
  "error": {
    "code": "BAD_REQUEST",
    "message": "A human-readable message",
    "details": { "validationErrors": ["field must be an email"] }
  }
}
```
`details` is omitted in production.

### Audit Logging
`AuditInterceptor` is global and derives `entityType`/`action` automatically from the
controller/handler names (`CentresController.suspend` → `centres.suspend`) — **new modules are
audited automatically with zero boilerplate.** Only add an explicit audit call in a service if
you need a friendlier action label or need to log something that isn't a simple mutating HTTP
request (e.g. a background job).

---

## 5. Common Pitfalls & How to Avoid Them

### Pitfall 1: Prisma Client Stale
**Symptoms:** TS errors or 500s referencing a model/field that "should" exist.
**Cause:** `schema.prisma` changed but `prisma generate` wasn't run.
**Fix:** `cd backend && npx prisma generate`

### Pitfall 2: Missing Migration
**Symptoms:** 500 errors referencing columns that don't exist in the actual DB.
**Fix:** `cd backend && npx prisma migrate dev --name <description>`

### Pitfall 3: ValidationPipe Stripping Fields
**Symptoms:** 400 "property X should not exist".
**Cause:** Frontend sends a field the DTO doesn't declare (`forbidNonWhitelisted: true`).
**Fix:** Add the field to the DTO with `@IsOptional()` if it's genuinely optional.

### Pitfall 4: CORS / Cookie Errors
**Symptoms:** Browser blocks requests, or the refresh cookie never gets set.
**Cause:** `MANAGEMENT_PORTAL_URL` / `STUDENT_PORTAL_URL` don't match the frontend's actual
origin, or a frontend is calling the backend cross-origin instead of through its own
`next.config.ts` rewrite (which keeps cookies first-party).

### Pitfall 5: Editing a Live Examination
**Symptoms:** `PATCH /exams/:id` returns 400 "can no longer be edited directly".
**Cause:** This is intentional (spec section 72) — exams are only editable in `DRAFT`. Use the
lifecycle actions (`/publish`, `/pause`, `/close`, etc.) instead, or create a new exam.

---

## 6. AI Agent Instructions

### Before making changes
1. Read this file and `docs/FEATURES.md` (what's actually built vs. planned)
2. Read the specific module's existing files before adding to them
3. Check `docs/FEATURE_SPECIFICATION.md` for the relevant section number — most services/
   comments in this codebase cite spec sections directly; keep that habit

### While making changes
1. Follow existing conventions (naming, error handling, DTO validation)
2. Prefer typed Prisma access — this codebase has no `as any` escape hatch to fall back on
3. Add `class-validator` decorators to every new DTO field
4. Never commit secrets
5. Use NestJS `Logger`, not `console.log`
6. Frontend forms: `react-hook-form` + `zod` via `zodResolver` — never raw `useState`
7. Frontend mutations: always invalidate the relevant React Query key in `onSuccess`
8. Keep files small (see "File Size Discipline" above) — split as you go, don't let a page or
   service grow past ~200 lines before pulling pieces out

### After schema changes
1. `cd backend && npx prisma migrate dev --name <description>`
2. `npx prisma generate`
3. Update `docs/FEATURES.md` if this changes what's built vs. planned

### Before committing
1. `cd backend && npx tsc --noEmit`
2. `cd backend && yarn test`
3. `cd management-portal && npx tsc --noEmit` / `cd student-portal && npx tsc --noEmit`
4. Verify no secrets in `git diff`
5. Update `docs/FEATURES.md` if you shipped or started a new phase item
