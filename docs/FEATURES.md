# FEATURES.md — Build Status & Roadmap

Tracks what's actually live in this repo against the phased implementation
order from `docs/FEATURE_SPECIFICATION.md` section 93 / `docs/PRD.md` section
50. Update this file in the same change that ships a feature — it's the
fastest way for anyone (human or agent) to see what's real vs. planned
without reading every controller.

**Scope decision (confirmed with the product owner):** this is a **greenfield
build** — there is no existing MIVA examination engine to integrate with
(spec section 75 / PRD section 48 do not apply). This platform owns the full
exam lifecycle: questions, sessions, answers, and scoring.

---
## Phase 1 — Foundation ✅ (this build)

| Item | Status | Notes |
|---|---|---|
| Monorepo scaffold (yarn workspaces, docker-compose, docs) | ✅ | `backend/`, `management-portal/`, `student-portal/`, `shared/` |
| Database schema | ✅ | `backend/prisma/schema.prisma` — User, Centre, CentreUser, Device, DeviceSession, Exam, ExamCentre, ExamQuestion, Student, ExamSession, ExamAnswer, AuditLog, RefreshToken |
| Authentication | ✅ | JWT access token (15m) + httpOnly refresh cookie (30d, rotated), bcrypt hashing, account lockout after 5 failed attempts (15 min), forced password change on temporary credentials |
| Users / Roles / Permissions | ✅ (basic) | `UserRole` enum (SUPER_ADMIN / PLATFORM_ADMIN / CENTRE_ADMIN) + a `permissions: string[]` slug list on `User` for PLATFORM_ADMIN, checked via `RolesGuard` / `PermissionsGuard`. **Simplified from a full Role↔Permission join-table graph** — revisit only if per-org custom role composition is actually needed. |
| Centre model | ✅ (CRUD, no auth yet) | Create/list/get/update/suspend/activate, auto-generated `CBT-{STATE}-{00001}` Centre ID (see "Known simplifications" below). Centre **login** (spec section 9/21) is Phase 2. |
| Examination model | ✅ (CRUD + lifecycle, no questions/centre-assignment yet) | Create/list/get/update (DRAFT only, per spec section 72 immutability), explicit lifecycle transitions (publish/pause/resume/close/archive) |
| Student integration | ⏳ | `Student` table exists in schema; no CRUD/auth endpoints yet — lands with Phase 5 |
| Audit infrastructure | ✅ | `AuditLogsModule` + global `AuditInterceptor` — every mutating admin request is logged automatically (actor, action, entity, IP, timestamp); read-only `GET /audit-logs` |
| Management Portal shell | ✅ | Login, forced change-password, dashboard (real centre/exam counts), Centres (list/create/suspend/activate), Examinations (list/create/publish/close), Users & Roles, Audit Log. Sidebar reflects the full spec section 64 IA — unbuilt sections show a "coming soon" placeholder rather than a dead link. |
| Student Portal shell | ✅ | Two entry surfaces: **Student login** (personal dashboard — pending "where will you write?" task choosing a CBT centre or writing from home, then an "Open the exam portal" button) and **Exam portal** (day-of writing — student-or-CBT branch, remote start for home-declared students, CBT sign-in with auto-logout back to the centre list after the exam) |
| Brand/design system | ✅ | Primary `#082339`, secondary/accent `#bd9e7f`, Manrope. Layout pattern (collapsible sidebar + top nav, card-based dashboard) modeled on the ShiftDove console app per the user's request. |
| Backend unit tests | ✅ (partial) | `AuthService`, `CentresService` — mocked Prisma, no DB required. Extend per-module as each phase lands. |

### Known simplifications / explicit TODOs from Phase 1

- **Centre ID generation** uses a `count(prefix) + 1` scheme wrapped in a
  create-and-retry-on-collision loop (max 5 attempts). Fine at CBT-centre
  onboarding volumes (admin-driven, low concurrency) — **do not** reuse this
  pattern for anything exam-session-related, where spec section 71 requires
  real DB-level locking.
- **CENTRE_ADMIN scoping** is not yet enforced in `CentresController` —
  `AuthenticatedPrincipal.scopedCentreIds` is populated by `JwtStrategy` but
  no route uses it yet. Lands with Phase 2 (Centre Authentication) — see
  the `NOTE (Phase 2 TODO)` comment in `centres.controller.ts`.
- **Frontend form validation** uses `zodResolver` from `@hookform/resolvers/zod`
  with Zod v3, not the `standardSchemaResolver` + Zod v4 pairing referenced
  in the ShiftDove AGENTS.md — functionally equivalent, chosen for stability.
  Keep this consistent across both frontends going forward.
- Dashboard "Devices online" / live metrics intentionally render `—` rather
  than a fabricated `0` — these numbers don't exist until Phase 3.

---
## Phase 2 — Centre Management ✅ (this build)

| Item | Status | Notes |
|---|---|---|
| Centre authentication | ✅ | `POST /auth/centre-login` — Centre ID + password → its own JWT principal type (`principalType: 'centre'`), same rotating-refresh-cookie plumbing as user login. Wired into the Student Portal's "CBT Centre" entry flow (`app/centre-auth`). **Deliberately no self-service password change** for this principal — see `AuthService.loginCentre`'s doc comment; credential rotation is admin-initiated only. |
| `MustChangePasswordInterceptor` scoping | ✅ | Fixed to only gate `principalType === 'user'` — without this, every centre would have been permanently locked out (its `mustChangePassword` defaults `true` and there's no self-service reset). |
| Centre credential reset | ✅ | `POST /centres/:id/reset-credentials` (Platform/Super Admin) — new temp password, forces `mustChangePassword`, revokes every active centre session in one transaction. Surfaced in the Management Portal's Centre detail screen. |
| `CENTRE_ADMIN` scoping | ✅ | `CentresController.findOne` now checks `scopedCentreIds` for `CENTRE_ADMIN` users and 403s outside their own centre(s). |
| Geocoding / `MapsModule` | ✅ (abstracted, manual by default) | `GeocodingService` behind a swappable `GeocodingProvider` interface (spec section 6). Default `manual` provider is a no-op (admin enters lat/long by hand); set `GEOCODING_PROVIDER=nominatim` for free OSM-based address lookups. `POST /centres/:id/geocode` resolves from the stored address or 422s. |
| Centre detail / edit screen | ✅ | `management-portal/app/(portal)/centres/[id]` — edit form (shared `CentreFormFields` with the onboarding form), credentials panel, auto-geocode action, suspend/reactivate. |
| Centre map | ✅ | `management-portal/app/(portal)/centres/map` — Leaflet + OpenStreetMap tiles (no API key), status-coloured pins, sidebar list of centres still missing coordinates. MVP scale: one page of up to 100 centres (backend's `pageSize` cap) — add real pagination/clustering once centre counts exceed that. |

### Known simplifications / explicit TODOs from Phase 2

- Centre login intentionally does **not** enforce `mustChangePassword` the
  way user login does — see `AuthService.loginCentre`'s doc comment for the
  security reasoning (a student-facing screen must not be able to rotate a
  centre's shared credential).
- The Nominatim provider is free but rate-limited (~1 req/s) and meant for
  admin-driven, low-volume onboarding — do not batch-geocode many centres
  back-to-back against it. Swap in Mapbox/Google behind the same
  `GeocodingProvider` interface for higher volume.
- Centre map fetches a single page (cap 100) rather than paginating —
  fine at current expected centre counts, revisit if that changes.

## Phase 3 — Device Management ✅ (this build)

| Item | Status | Notes |
|---|---|---|
| `AuthPrincipalResolver` extraction | ✅ | Shared "decode JWT payload → load fresh `AuthenticatedPrincipal` from DB" logic, used by both `JwtStrategy` (HTTP) and `RealtimeGateway` (WebSocket handshake) so the two auth entry points can't drift apart. `JwtStrategy` is now a thin delegate. |
| `assertCentreAccess` shared util | ✅ | `common/utils/centre-scope.util.ts` — extracted from `CentresController`'s private method so `DevicesController` enforces the same `CENTRE_ADMIN` scoping rule identically rather than re-implementing it. |
| `DevicesModule` (REST) | ✅ | `GET /devices`, `GET /devices/summary`, `POST /devices/:id/block`, `POST /devices/:id/unblock` — `CENTRE_ADMIN` users are auto-scoped to their `scopedCentreIds` when no explicit `centreId` filter is given. |
| Device connection capacity enforcement | ✅ | Real DB-level row lock (`SELECT ... FOR UPDATE` inside a Prisma interactive transaction) against `Centre.maxConcurrentDevices` — spec section 71 requires real locking here (unlike Centre ID generation, concurrent connects right at capacity are the normal case, not an edge case). A reconnecting device's own prior row is excluded from its own capacity count. |
| Device identity | ✅ | Client-generated, persistent `crypto.randomUUID()` stored in `localStorage` — explicitly **not** derived from IP or hardware fingerprint (spec's privacy-conscious device identity requirement). |
| `RealtimeModule` (Socket.IO gateway) | ✅ | Single gateway, one namespace, JWT-authenticated at handshake for **both** principal types: device connections (`principalType: 'centre'`, requires `deviceIdentifier` in handshake auth, joins `centre:{centreId}`) and admin observers (`principalType: 'user'`, joins `admin:monitoring` for SUPER_ADMIN/PLATFORM_ADMIN or `centre:{id}` per `scopedCentreIds` for CENTRE_ADMIN). |
| Heartbeats + stale reconciliation | ✅ (scaled down — see below) | Devices emit `device:heartbeat` every 20s; a `45s`-stale session is swept OFFLINE by an in-process `@Interval(15000)` sweep (`RealtimeReconciliationService`), covering dropped connections the socket layer never saw a clean disconnect for. |
| Forced device block/unblock | ✅ | Admin can force-block a misbehaving device — closes its active session, disconnects its live socket immediately via an `EventEmitter2` event (`device.blocked`) the gateway listens for. Unblock sets it back to `OFFLINE` only — never auto-`ONLINE` — the device must honestly reconnect and re-pass the capacity check. |
| Management Portal — live device data | ✅ | Dashboard "Devices online" stat now reflects real counts; Centre detail page has a "Connected devices" panel (live status badges, block/unblock) fed by `useDeviceSummary`/`useDevices`; a global `useRealtimeDevices()` hook (mounted in the portal layout) invalidates the device query cache on `centre:device-summary` WS events so the UI updates without a manual refresh. |
| Student Portal — live device presence | ✅ | New `useDeviceConnection()` hook opens the WebSocket immediately after centre login and sends periodic heartbeats; the `/exams` page (still a Phase 5 UI stub otherwise) now shows this device's real connection status end-to-end, ahead of the actual exam-taking flow. |
| Backend unit tests | ✅ | `devices.service.spec.ts` — capacity rejection, own-`deviceIdentifier` exclusion, connect/heartbeat/disconnect, stale reconciliation, block/unblock. |

### Known simplifications / explicit TODOs from Phase 3

- **Stale-device reconciliation runs as an in-process `@nestjs/schedule`
  interval, not a BullMQ job** — a deliberate scale-down from the original
  roadmap plan. `DevicesService.reconcileStaleDevices()` is written as a
  standalone method with no dependency on the interval trigger, specifically
  so it can be dropped straight into a BullMQ repeatable job with the same
  signature if this ever runs on more than one backend instance.
- **The Socket.IO Redis adapter (Phase 8) has replaced the earlier
  single-instance assumption** — `RedisIoAdapter` fans gateway events out via
  Redis pub/sub when `REDIS_URL` is set, and falls back to the in-memory
  adapter when it isn't. The same `REDIS_URL` also backs the shared throttler
  storage. The export-worker claim (Phase 7) stays in-process.
- **REST remains the sole source of truth for frontend data.** The WebSocket
  is used purely as an "something changed, invalidate the cache" signal
  (`useRealtimeDevices()` calls `queryClient.invalidateQueries(['devices'])`)
  — not a parallel realtime state store — to avoid two sources of truth
  drifting apart.
- **Frontend WebSocket connections go directly to the backend origin**
  (`NEXT_PUBLIC_BACKEND_URL`), bypassing the same-origin Next.js rewrite
  proxy used for REST — httpOnly-cookie auth doesn't apply to a WS
  handshake, so the access token is passed explicitly in
  `socket.handshake.auth.token` from in-memory client state instead.
- **The WS connection authenticates once at connect time** and is not
  proactively re-authenticated as the in-memory access token rotates later.
  Acceptable for a read-only monitoring/presence feed at MVP scale — revisit
  if a long-lived admin session needs to survive a token rotation without a
  page reload.

## Phase 4 — Examination Management (continued) ✅ (this build)

| Item | Status | Notes |
|---|---|---|
| `Exam.schedule()` action | ✅ | `POST /exams/:id/schedule` (DRAFT → SCHEDULED) — closed a gap where `SCHEDULED` existed in the lifecycle's allowed-transitions table but no endpoint could ever reach it. `publish` already covers both DRAFT → LIVE and SCHEDULED → LIVE. |
| `Exam.reopen()` action | ✅ | `POST /exams/:id/reopen` (CLOSED → LIVE) + "Reopen" button on the detail page — lets a closed exam be brought back to live for test replays / late returns. |
| CSV question upload | ✅ | `POST /exams/:examId/questions/upload` (multipart, field `file`, in-memory multer storage, 2MB cap) — parses with `csv-parse`, validates every row before writing anything (all-or-nothing; a single bad row rejects the whole file with a per-row error list), only permitted while the exam is Draft/Scheduled. |
| Versioned question sets | ✅ | First import writes at `Exam.version` (no bump). Re-uploading bumps `Exam.version` and writes a fresh set of `ExamQuestion` rows at the new version — the previous version's rows are kept, not deleted, since existing `ExamAnswer` rows reference specific question IDs directly (not a version number), so re-importing can never corrupt an in-progress or historical session. |
| Row validation rules | ✅ | `question_number` positive + unique in-file; `question_type` one of the four `QuestionType` values; `question_text`/`marks` required; `SINGLE_CHOICE`/`MULTIPLE_CHOICE` need ≥2 non-empty `option_a`..`option_d` and a `correct_answer` referencing only provided option letters (comma/pipe/semicolon-separated for multi-select, deduplicated); `TRUE_FALSE` needs `TRUE`/`FALSE` (or `T`/`F`); `SHORT_ANSWER` needs non-empty free text. |
| CSV template download | ✅ | `GET /exams/:examId/questions/template` — served over the same authenticated Bearer-token path as everything else (fetched as a blob and downloaded client-side, rather than a public unauthenticated link, to avoid punching a guard-bypass hole for one endpoint). |
| `ExamCentresModule` (assignment) | ✅ | `GET/PUT /exams/:examId/centres` (full-replace multi-select), `PATCH /exams/:examId/centres/:centreId` (per-centre `enabled`/`capacity` override). Only meaningful in `SELECTED_CENTRES` availability mode; `ALL_ACTIVE_CENTRES` implicitly authorises every active centre with no rows needed. Capacity override is validated against the centre's own `maxConcurrentDevices`. Locked once the exam leaves Draft/Scheduled, same as question upload. |
| Management Portal — examination detail page | ✅ | `examinations/[id]` — full lifecycle controls (schedule/publish/pause/resume/close/archive), live question list + CSV upload with inline per-row error rendering, expandable question rows (reveal options + correct answer), schedule-window editing while Draft/Scheduled, availability-mode toggle, and a centre multi-select assignment panel with per-centre enable/disable. Exam list and create-exam screens now link/redirect here. |
| Exams available at all active centres by default | ✅ | `Exam.availabilityMode` now defaults to `ALL_ACTIVE_CENTRES` on creation — every active CBT centre can host unless the admin explicitly opts into `SELECTED_CENTRES` and picks a restricted list (spec section 14). The create-exam form surfaces the choice with "all active centres" preselected. Existing `SELECTED_CENTRES` exams with zero assigned centres were backfilled to `ALL_ACTIVE_CENTRES` (migration `20260816120000_exams_default_all_active_centres_backfill`) — an empty selection was never an explicit restriction. |
| Backend unit tests | ✅ | `exam-questions.service.spec.ts` (immutability gate, all-or-nothing validation, duplicate `question_number` detection, version bump vs. first-import, multi-answer parsing), `exam-centres.service.spec.ts` (lifecycle gate, availability-mode gate, inactive/missing centre rejection, capacity-override ceiling, transactional replace). |

### Known simplifications / explicit TODOs from Phase 4

- **CSV import is synchronous, in-request** — not a background job. A few
  thousand rows parses in milliseconds, so the added complexity of a queue +
  polling UI isn't worth it yet; revisit only if imports start regularly
  approaching the 2MB file cap.
- ~~A full "save assignment" replace, not an incremental diff...~~ **Fixed in
  the platform-wide bug-fix pass below** — `ExamCentresService.assign()` now
  diffs against the existing rows and only deletes/creates what actually
  changed, so a centre that stays selected across a re-assign keeps its
  `enabled`/`capacity` override intact.
- ~~**Exam edit (name/schedule/duration/etc.) still only happens at creation
  time**~~ — a general **edit-exam** dialog was added to the detail page
  (`components/exams/edit-exam-dialog.tsx`) and the backend now permits full
  `PATCH /exams/:id` while the exam is DRAFT **or SCHEDULED** (only `code`
  stays immutable; the window invariant is re-checked). The dialog edits the
  schedule window, duration, scoring, the exam's period (`periodId`), and
  the centre-selection/clearance settings. Once LIVE/PAUSED, the only
  editable fields are `bypassCentreClearance` and the exam's `periodId` —
  both are metadata that only decide whose centre selection gates sign-in
  (never exam content), so they can be adjusted mid-exam without pausing it;
  everything else is locked from LIVE onward, per section 72.
- **Exam periods are a first-class, period-first admin surface** (built after
  the initial per-period rework): a standalone **Exam periods** page
  (`/exam-periods`) lets admins create/edit a period's window, attach
  examinations to it (`POST /exam-periods/:id/exams`), remove examinations
  from it (`DELETE /exam-periods/:id/exams/:examId`), or delete the period
  (`DELETE /exam-periods/:id`) — attached exams are detached, never deleted.
  Deleting a period is explicitly destructive: every student's centre
  selection for it is PURGED (FK cascade), so the management UI requires a
  typed-name confirmation and the response reports how many exams detached
  and selections were removed.
  `GET /exam-periods/:id` returns a period with its member exams for the
  membership UI. The exam form's period dropdown remains as a convenience;
  the period page is the source of truth. Attaching an exam that belongs to
  another period MOVES it; removing one stops it having a selection step
  (clearance for it then only checks the centre hosts it).
- **Two small shared-infrastructure fixes surfaced while building this**,
  applied under the standing "fix as you find it" allowance: the backend
  `tsconfig.json`'s `types` allowlist was missing `multer` (so
  `Express.Multer.File` didn't typecheck at all); `GlobalExceptionFilter`
  only surfaced `details` for class-validator's array-of-strings error
  shape, silently dropping any other custom exception payload fields (like
  the CSV importer's `rowErrors`) — it now passes through any extra fields
  generically; `AuditInterceptor.resolveEntityId` only checked for a plain
  `id` route param, so nested routes like `exams/:examId/questions/upload`
  always audit-logged a `null` entity ID — it now falls back to the first
  `*Id`-suffixed param.

## Platform-wide bug-fix pass ✅ (this build)

A full audit across the backend and both frontends, requested independently
of the phase roadmap above ("go through the entire platform, fix any bugs").
Grouped by area; anything not listed here that looked suspicious was
investigated and found to already behave correctly.

**Backend**

- **Permission enforcement was defined but never wired up.** `shared/src/permissions.ts`
  (`PERMISSION_GROUPS`) and `PermissionsGuard`/`@RequiresPermissions()` existed
  from Phase 1 but no controller actually used them — any authenticated
  PLATFORM_ADMIN could hit every Centres/Exams/ExamCentres/AuditLogs route
  regardless of their granted permission slugs. Now applied to every
  mutating (and the audit-log read) route. `PermissionsGuard` bypasses
  entirely for non-PLATFORM_ADMIN principals (SUPER_ADMIN and CENTRE_ADMIN),
  matching its original documented scope — CENTRE_ADMIN accounts never hold
  `permissions` slugs, so gating routes they can also reach would have
  always denied them.
- **A blocked device could immediately reconnect and undo the block.**
  `DevicesService.connect()` didn't check for an existing `BLOCKED` device
  row before creating a fresh session — it now rejects the connect attempt
  outright. The same method also rejected a `deviceIdentifier` being
  reassigned to a different centre than the one it was first seen at
  (`deviceIdentifier` is globally unique but client-supplied, so this closes
  a device-identity "theft" path), and now proactively closes any dangling
  active `DeviceSession` for a device before opening a new one — which also
  fixes a case where the stale-device reconciliation sweep could flip a
  brand-new session back to OFFLINE because an old, abandoned session for
  the same device was still marked active.
- **`DevicesService.disconnect()` could silently un-block a device.** Now
  guarded with a `status: { not: BLOCKED }` filter on both the `Device` and
  `DeviceSession` updates, and `RealtimeGateway.handleConnection()` cleans
  up the device/session state if the socket disconnects in the brief window
  between `connect()` resolving and the handshake actually completing.
- **`ExamCentresService.assign()` did a blind delete-all-and-recreate** on
  every save, discarding any `enabled`/`capacity` override for a centre that
  stayed selected across a re-assign. Rewritten as a proper diff (only the
  removed/added centre IDs are touched).
- **CSV question import wasn't safe under concurrent uploads to the same
  exam** — two simultaneous imports could both read the same base version
  and write at the same target version, interleaving into a corrupted
  question set. Now row-locks the exam (`SELECT ... FOR UPDATE` inside a
  Prisma interactive transaction) for the duration of the version-bump
  decision + write.
- **`UsersService.update()` didn't clear `permissions` when a user's role
  changed away from PLATFORM_ADMIN**, leaving stale permission slugs on an
  account that should no longer have any (they're supposed to be
  meaningless outside PLATFORM_ADMIN, but leaving them set was still a
  latent trap for future code that might read them unconditionally).
- **`AuditInterceptor` recorded request bodies verbatim**, including
  password/token fields on routes like credential reset — it now redacts a
  fixed set of credential-shaped keys before writing to the audit log.
- Added `GET /centres/capacity-summary` (a real DB aggregate) — the
  dashboard's "Declared capacity" KPI was silently undercounting once there
  were more centres than fit on a single paginated response, because it was
  summing only the currently-loaded page.

**Management Portal**

- **A permanently-failed token refresh didn't redirect to `/login`** — the
  API client would keep retrying/failing silently. `api-client.ts` now
  exposes a small `setUnauthorizedHandler` hook that `auth-store.ts` uses to
  clear the session, which the existing portal-layout redirect effect then
  picks up.
- **The sidebar's expand/collapse group state didn't react to client-side
  navigation** — navigating straight to a child route (e.g. from a
  dashboard link) left its parent nav group visually collapsed. Fixed with
  a `pathname`-keyed effect.
- **Suspending a centre now requires (and collects) a reason**, matching
  the backend's `SuspendCentreDto` — both the centre list and centre detail
  pages use a small shared `SuspendReasonDialog` component rather than
  firing the mutation with no body.
- **Unsaved edits on the Centre detail form, and unsaved centre-assignment
  checkbox changes on the Examination detail page, could be silently
  discarded** by a background refetch (react-query's window-focus refetch,
  or the query invalidation that follows an unrelated mutation like
  suspend/activate) — both now sync their local form/selection state from
  the server once per record instead of on every new object reference.
- **A failed centre/examination detail fetch left the page stuck on
  "Loading…" forever**, with no way to recover short of a manual URL
  reload. Both detail pages now show a retry/back-to-list state on error.
- **The examinations list's "Resume" button for a paused exam actually
  called the `publish` action**, not `resume` — harmless functionally
  (both transition to LIVE and the transition is allowed either way) but
  wrong in the audit trail. Also added the missing `isPending` guard on the
  Publish/Resume/Close buttons so a slow request can't be double-submitted
  by a second click.

**Student Portal**

- **`useDeviceConnection()` never listened for `connect_error`**, so an
  unreachable backend or a rejected handshake left the UI on "Connecting…"
  indefinitely. It also collapsed straight to `idle` on every `disconnect`
  event, including the ones socket.io automatically retries in the
  background — now it only reports `idle` for a terminal disconnect and
  `connecting` while an automatic reconnect is in flight, plus a new
  `reconnect_failed` handler for when retries are exhausted.
- `STATUS_COPY` in `app/exams/page.tsx` was typed as a loose
  `Record<string, ...>` instead of `Record<DeviceConnectionStatus, ...>` —
  harmless today since every status the hook can emit happened to be
  covered, but a silent crash risk the moment that enum grows.

**File-size pass** (standing project convention — keep files focused): split
`examinations/[id]/page.tsx` (372 lines) into the page plus
`components/exams/questions-panel.tsx` and
`components/exams/centre-assignment-panel.tsx`; split `centres/[id]/page.tsx`
(298 lines) into the page plus `components/centres/connected-devices-card.tsx`
and the new `components/centres/suspend-reason-dialog.tsx`.

**Seed data** — `backend/prisma/seed.ts` now seeds a full testable slate, not
just the bootstrap Super Admin: a Platform Admin with every permission slug
granted, a Centre Admin scoped to one centre, five centres across
PENDING/ACTIVE/SUSPENDED states with realistic Nigerian addresses (one
deliberately left without coordinates to exercise geocoding), a couple of
demo `Device` rows, and six examinations covering every lifecycle status
(DRAFT/SCHEDULED/LIVE/PAUSED/CLOSED/ARCHIVED) with sample questions and
centre assignments where applicable. Re-running it is safe — every step
checks for an existing row first. `Student`/`ExamSession` records are
intentionally out of scope — there are no endpoints for them yet (Phase 5).
Run with `yarn workspace backend prisma:seed` (or `npx prisma db seed` from
`backend/`) after migrating.

## Phase 5 — Student Exam Flow ✅ built (see "Design decisions" below for simplifications)
- `StudentsModule`: student CRUD/import, eligibility rules
- `POST /exam-access/centre/validate`, `GET /exam-access/available` (backend-only
  availability — spec section 28/95)
- `ExamSessionsModule`: transactional session start (spec sections 70-71),
  duplicate-attempt prevention, server-authoritative timer, automatic expiry
  job, idempotent submission
- `AnswersModule`: answer capture during a session
- Wire the Student Portal's centre-auth and exam-selection screens to real
  endpoints (currently UI shells only)
- **Student centre selection & sign-in clearance** (spec section 96 addendum,
  PRD section 59 — captured, not yet designed in schema/API terms):
  - Admin-controlled centre-selection window: student picks a state, then a
    registered centre within it, as their intended writing centre; admin
    sets a closing date after which the student can no longer self-change
    it.
  - Exam-day sign-in clearance: a student may only sign in and write at the
    centre matching their selection — rejected elsewhere with a clear
    reason (extends the existing "student's centre is authorised if
    applicable" check referenced in spec section 29, not yet enforced since
    student auth itself doesn't exist yet).
  - Exception path: student emails the Platform Admin, or a CBT Centre
    Admin escalates on the student's behalf (out-of-band — no in-app
    ticketing to build); resolved by a Platform Admin reassigning the
    student's centre at any time via the existing "reassign a student"
    manual-override pattern (spec section 73) — reassignment immediately
    clears the student at the new centre.
  - Platform-wide (or per-examination — TBD) bypass toggle: when on, any
    student can write at any centre, suspending the clearance check
    entirely; off by default.
  - **RESOLVED during the Phase 5 build (per-period selection):** the
    "per-examination vs. platform-wide vs. profile-level home centre" open
    question above was answered with a third option — **per exam period**.
    A student picks ONE writing centre per `ExamPeriod`, that choice applies
    to every exam in the period, and only an admin reassignment (audited
    reason) can change it; each new period reopens the choice. Implemented
    via the `ExamPeriod` entity + `StudentCentreSelection` (unique per
    student × period) — see the Phase 5 design decisions below.

### Phase 5 design decisions (resolved while building)
- **Principal type:** `AuthenticatedPrincipal.principalType` is now
  `'user' | 'centre' | 'student'`. Student auth is a third principal type,
  not a `User` role: `POST /auth/student-login` + a dedicated
  `miva_cbt_student_refresh_token` cookie. `POST /auth/refresh` rotates each
  present cookie independently and writes every rotated token back to the
  SAME cookie it came from (so a student and centre session coexist in the
  same browser cookie jar and a stale student cookie can never revoke a live
  centre session); the response is combined — `{ accessToken, user? }` /
  `{ accessToken, centre? }` plus `{ studentAccessToken, student? }` — and
  the student portal's single `SessionHydrator` call restores each principal
  from its slot. Guards: new `@RequirePrincipalType()` decorator +
  `PrincipalTypeGuard`, global `JwtAuthGuard` still applies.
- **Student identity:** the `Student` table is keyed by
  `studentIdentifier` (e.g. `MIV/2023/001`), normalised to uppercase on
  write and lookup. No profile-level "home centre" — centre selection is
  **per-student × per-exam-period** via a `StudentCentreSelection` table
  (unique on `studentId` × `periodId`).
- **Write-from-home (Phase 5):** the student app now exposes two surfaces —
  a personal **Student login** dashboard (`/student`; pending tasks) and an
  **Exam portal** (`/exam-portal`; the day-of writing surface for students
  and CBT centres). The "where will you write?" pending task is a
  per-period location decision with exactly two outcomes, enforced to be
  mutually exclusive server-side: a `StudentCentreSelection` (CENTRE) or a
  `StudentHomePreference` row (HOME). Home-declared students start exams
  **remotely**: `StartExamSessionDto.centreId` is optional, the
  authoritative `start()` accepts a missing centre only for home-declared
  (or `bypassCentreClearance`) students and records `locationType REMOTE`
  with no centre lock/capacity/device binding. At a CBT centre the
  operator's sign-in flow hands the exam off with `?mode=cbt`, and the
  result screen auto-signs the student out (`POST /auth/student-logout`
  revokes only the student refresh cookie) back to the centre list so the
  next candidate can start.
- **Exam-portal day-of UX:** the portal shows a persistent role-switcher bar
  whenever a student and/or CBT centre is signed in, so "sign in as a CBT
  centre" (→ `/centre-auth`) is always reachable even while a student session
  is live. A student's exam card start button is driven by their **per-period
  preference**, never by `bypassCentreClearance`: CENTRE → "Authenticate at a
  centre" (centre mode at their selected centre, or `/centre-auth` to log the
  centre in); HOME → "Start at home" (remote session); UNDECIDED + bypass →
  "Start exam" (remote, admin-approved); UNDECIDED + window open → "Choose
  where to write". `bypassCentreClearance` only relaxes clearance — it never
  turns a centre-goer into a home-writer.
- **Centre selection is per PERIOD, not per examination:** an admin-defined
  `ExamPeriod` (name + `startsAt`/`endsAt`) groups a set of exams; each
  `Exam` belongs to at most one period via `periodId`. A student selects one
  centre while the period is current (`now ∈ [startsAt, endsAt)`) and only
  if they have NOT already made one — a first selection (self-made or
  admin-assigned) is **immutable by the student**; the only path to a
  different centre is an admin reassignment (`ADMIN_REASSIGNED` rows also
  lock out self-service). The selection satisfies clearance for EVERY exam in
  that period; a new period opens a fresh selection. Selections only require
  the centre to be `ACTIVE` — per-exam availability is still enforced
  separately at clearance (`EXAM_NOT_AT_CENTRE`). `bypassCentreClearance`
  remains a per-exam override. The old per-exam `centreSelectionEnabled` /
  `centreSelectionClosesAt` fields and the `StudentExamCentre` table were
  dropped in migration `20260816140000_exam_period_centre_selection` (which
  backfilled a default "2026 First Semester" period spanning existing exams
  and migrated existing selections).
- **Day-of selection (spec 96.1):** a candidate who arrives at a centre
  without a selection and whose exam's period is still current is
  auto-assigned to that centre (SELF_SELECTED) at both the validate and
  the transactional session-start gates — they are not bounced back to
  the portal. If the period has ended (or the exam has no period) and no
  selection exists, they are
  rejected with `SELECTION_MISSING` and must use the admin reassignment
  path (spec 73).
- **Clearance codes** (`evaluateClearance`, pure util):
  `CLEARED`, `STUDENT_NOT_ACTIVE`, `ALREADY_COMPLETED`,
  `EXAM_NOT_SCHEDULED`, `EXAM_NOT_AT_CENTRE`, `SELECTION_MISSING`,
  `SELECTION_MISMATCH` (with `expectedCentreId` in the response). A
  bypass flag short-circuits the selection checks. `EXAM_NOT_AT_CENTRE`
  takes precedence over `SELECTION_MISMATCH` when the centre doesn't even
  host the exam.
- **Session start** re-runs the full clearance inside the transaction
  under `SELECT ... FOR UPDATE` row locks on student + centre; capacity
  uses `ExamCentre.capacity ?? Centre.maxConcurrentDevices`; device
  binding marks the device + its live device session `IN_EXAMINATION`;
  `expectedEndAt = min(now + duration, scheduledEndAt)` so a late start
  can never overrun the scheduled window. One session per exam per
  student enforced by the `examId_studentId` unique constraint.
- **Published-only gate:** an exam is writable **only while `LIVE`** —
  `SCHEDULED` means "ready but not yet opened", so `start()` rejects it
  with FORBIDDEN until the admin `publish`s it (DRAFT → SCHEDULED →
  LIVE → PAUSED/CLOSED lifecycle). The student portal reflects this by
  showing "Not yet open" instead of a start button for non-LIVE exams.
- **Scoring** (`scoring.util.ts`, pure util): exact-match on normalised
  answers (trim + lowercase + collapse whitespace); null answers count as
  unanswered. No partial credit for short answers — documented
  simplification.
- **Submission:** idempotent — re-submitting returns the stored result.
  Expiry is both lazy (read/submit path) and a `@Interval(30s)` sweep
  marking overdue `IN_PROGRESS` sessions `TIME_EXPIRED` with a score.
- **Device release after an exam:** closed in Phase 6 — the device binding is
  recorded at start and `DevicesService.releaseFromExamination` frees the
  device back to `ONLINE` on submit/expiry (idempotent, guarded `updateMany`),
  closing the standing "device availability updates after submission" DoD item.
- **Student portal:** `ApiClient` now holds two access-token slots
  (centre + student) with an explicit active scope, so the portal can
  hold both principals at once — centre proof of location plus student
  proof of identity. `/exams` composes centre-facing and student-facing
  views; exam-taking lives at `/exams/[examId]` with debounced autosave
  and a server-authoritative countdown.
- **Exam-taking UI redesign (post-Phase-8 polish):** the runner is now a
  navy-gradient "exam cockpit" (`ExamCockpit`) — live autosave status,
  countdown pill that turns amber at 5 min and pulsing red under a minute,
  and an answered/total progress bar — above a two-panel layout: a sticky
  `QuestionPalette` (numbered grid colour-coded answered/flagged/current)
  beside a `QuestionCard` renderer (option buttons, TRUE/FALSE split,
  text answers, flag-for-review). A `ReviewScreen` checkpoint lists every
  question and forces explicit confirmation before submit (spec 72).
  `ExamResult` is an animated SVG score ring over a navy hero with pass/fail
  state. Components: `exam-cockpit.tsx`, `question-palette.tsx`,
  `question-card.tsx`, `review-screen.tsx`, `exam-runner.tsx`,
  `exam-result.tsx`. Same design tokens as the Management Portal
  (navy `#082339` + tan `#bd9e7f`, Manrope, radial-gradient heroes).

## Phase 6 — Attendance & Monitoring ✅ built (see "Phase 6 design decisions" below)
- `MonitoringModule` (read-only; spec sections 38-43, 50): live examination
  dashboards, per-centre drill-down, live student sessions, operational alert
  feed — all under `/api/v1/monitoring/*`
- `AttendanceService` — attendance is **derived** from `ExamSession` (spec
  section 23/32, no independent attendance table). Registered per exam =
  distinct students in `student_exam_centres` UNION `exam_sessions` (raw SQL
  unions); started/absent/status buckets derived from session status.
  Endpoints: `GET /monitoring/exams/:examId/attendance`,
  `GET /monitoring/centres/:centreId/attendance`
- `MonitoringAlertsService` — operational alerting (spec section 50) driven by
  the EventEmitter2 bus (no module imports → no dependency cycles):
  `CAPACITY_REACHED` (fires the moment a centre hits per-exam capacity,
  emitted post-commit so a rolled-back start never alerts),
  `MASS_DISCONNECTION` (device sweep, default threshold 5),
  `LOW_AVAILABILITY` (free devices below threshold, default 1),
  `UNEXPECTED_DEVICE_COUNT` (registered devices > declared capacity),
  `EXAMINATION_INCIDENT` (enum reserved for future manual incidents).
  Alerts are debounced per `(type, centre, exam)` scope with a configurable
  cooldown (`MONITORING_ALERT_COOLDOWN_MS`, default 600s) and support
  admin acknowledgement (`POST /monitoring/alerts/:id/acknowledge`).
  Thresholds/cooldown are env-tunable
  (`MONITORING_MASS_DISCONNECT_THRESHOLD`, `MONITORING_LOW_AVAILABILITY_THRESHOLD`)
- New `OperationalAlert` Prisma model + `OperationalAlertType` /
  `OperationalAlertSeverity` enums (migration `20260814125305_add_operational_alerts`)
- Device **auto-release** (the Phase 5 gap): a device marked `IN_EXAMINATION`
  at session start is freed back to `ONLINE` on submit / lazy-expiry via
  `DevicesService.releaseFromExamination` — device availability now updates
  the moment a session ends (DoD item below now checked)
- Realtime: `RealtimeGateway` broadcasts `monitoring:alert` to the
  `admin:monitoring` room and the affected `centre:{id}` room
- RBAC: exam-level views (live exam dashboards, exam attendance) are
  SUPER_ADMIN/PLATFORM_ADMIN only; centre-level views admit CENTRE_ADMIN
  scoped to their own centres via `scopedCentreIds` + `assertCentreAccess`
- Management Portal: `/examinations/monitoring` (live exam table → per-exam
  drill-down at `/examinations/monitoring/[examId]`, operational alert feed
  with acknowledge, centre device-status table that also shows how many
  students are **writing now** per centre — `GET /monitoring/centres`
  reports `writingNow` from `IN_PROGRESS` sessions alongside online/in-exam
  device counts), `/attendance` (by-exam and
  by-centre derived attendance views, plus a **per-student roster** —
  `AttendanceRosterService` + `GET /monitoring/exams/:examId/students`
  returns one row per registered candidate (writing / submitted /
  time-expired / other-terminal / absent) with centre, device, start/end
  times; rendered under the by-exam attendance view with status chips and a
  centre filter). Live views poll every 15s and also
  refetch on socket events (`use-realtime-monitoring.ts`)
- Device presence socket lives in a root-layout `DeviceConnectionProvider`
  (student portal) so the connection — and therefore the laptop's ONLINE /
  IN_EXAMINATION status in monitoring — persists across the whole exam flow
  (centre list → exam runner → result → next candidate) instead of dropping
  offline when the candidate navigates into `/exams/[examId]`
- **Kiosk dual-principal auth** — a CBT kiosk holds TWO sessions at once
  (centre proves where, candidate proves who), so `POST /auth/refresh` now
  rotates BOTH chains when both cookies are present and returns the combined
  payload (`accessToken`/`centre` + `studentAccessToken`/`student`) that
  SessionHydrator already expected — previously every page reload mid-exam
  wiped the centre session client-side and dropped the laptop from live
  monitoring. `?scope=centre` refreshes ONLY the centre chain, and the device
  socket authenticates exclusively through it (`ensureFreshCentreToken()`),
  so reconnects mid-exam can never come back holding the candidate's JWT.
  RealtimeGateway additionally rejects student principals loudly instead of
  silently admitting them as no-op observer sockets (which is what masked
  the "Online / In Exam = 0 while writing" failure mode)
- **Mid-exam seat persistence** — reconnecting a device whose socket blipped
  mid-exam (page reload, tab crash, network drop, backend restart) now
  detects the live exam session bound to its prior DeviceSession row and
  reuses that exact row, keeping the seat IN_EXAMINATION instead of
  downgrading it to a fresh ONLINE session (which orphaned the binding and
  dropped the laptop from monitoring's In Exam count); resuming a bound
  session additionally re-asserts the IN_EXAMINATION status server-side on
  every paper fetch (`exam-sessions.service` resume path), covering the
  stale-sweep/backend-restart cases where nothing else would restore it.
  The resume scan deliberately covers recent DeviceSession rows of ANY
  status (not just active ones): a socket blip fires disconnect() first —
  closing the bound row mid-exam — so the reconnect's only surviving
  evidence is the ExamSession.deviceSessionId pointer; the bound row is
  revived (IN_EXAMINATION, heartbeat refreshed) rather than replaced
- **Polymorphic audit actor** — `audit_logs.actor_id` no longer carries a
  users-only foreign key (the actor may be a user, centre, student or
  system); candidate-driven writes like `answers.upsert` previously failed
  every time with an `audit_logs_actor_id_fkey` violation. The list endpoint
  resolves display labels across the user/student/centre tables instead of
  relying on a Prisma relation

### Phase 6 design decisions (resolved while building)
- **No separate attendance table** — attendance is derived from `ExamSession`
  rows, which are written transactionally at session start (spec sections
  3.7/32). "Registered" is defined as selections UNION sessions so a candidate
  who started via the bypass path still counts as started, and absent is
  `max(0, registered − started)`. Registration is **per exam-period**: the
  UNION queries `student_centre_selections` filtered by the exam's
  `periodId` (the legacy `StudentExamCentre` table was dropped in favour of
  per-period selection). The per-centre breakdown additionally buckets
  centreless (`locationType REMOTE`) sessions into a **Remote (home write)**
  row so home-writers never disappear from the attendance view.
- **The live table shows reality, not lifecycle** — `GET /monitoring/exams`
  lists `LIVE`/`PAUSED` exams **plus any exam with an active
  (`IN_PROGRESS`) session**, so a student mid-exam is always visible to
  operators even if the exam's status hasn't caught up.
- **Realtime push, not just polling** — `ExamSessionsService` emits
  `monitoring.state-changed` after every session start, submit and
  expire; `RealtimeGateway` broadcasts `monitoring:state-changed` to the
  `admin:monitoring` room (and the affected centre room for centre
  admins). `use-realtime-monitoring.ts` listens for it and immediately
  invalidates the exams, centres and sessions query keys — the admin
  page reflects the new state without waiting for the next 15s poll.
  Device state changes (ONLINE ↔ IN_EXAMINATION) already push via the
  existing `device.summary-changed` → `centre:device-summary` path.
- **Alerts are a read model, not the source of truth** — the underlying
  Device/ExamSession rows remain authoritative; `OperationalAlert` rows only
  make incidents visible to operators. Debouncing per scope keeps the feed
  incident-focused rather than a log of every firing.
- **Event bus, not module imports** — DevicesService/ExamSessionsService emit
  plain events; MonitoringAlertsService listens via `@OnEvent`. This avoids a
  Monitoring→Devices→Monitoring dependency cycle and keeps the alerting
  service independently testable.
- **EXAMINATION_INCIDENT is reserved** — no automated producer yet (a future
  "terminate session" admin action or flagged submission will emit it).

## Phase 7 — Reports & Exports ✅ built
- `ReportsModule` (single module, two controllers): report-data endpoints
  (`GET /reports/exam-summary`, `/reports/centre-attendance`,
  `/reports/centre-utilisation`, `/reports/unique-students`) and the async
  export pipeline (`POST /reports/exports` → 202 QUEUED job, polled via
  `GET /reports/exports`, downloaded via `GET /reports/exports/:id/download`)
- Centre Attendance / Examination Summary / Centre Utilisation reports —
  attendance-heavy views reuse `AttendanceService` (single source of truth for
  derived attendance); utilisation computes peak/average concurrent devices
  and peak in-exam devices via interval-overlap (pure `timeline.util.ts`),
  plus declared-capacity utilisation %
- Unique-student reporting by examination / centre / state / date — raw SQL
  `COUNT(DISTINCT student_id)`, never attendance-row counts (spec 34-40)
- Exports are CSV (RFC 4180, deterministic) or XLSX (`exceljs`), generated by
  an **in-process `@Interval` worker** claiming `export_jobs` rows
  (QUEUED→PROCESSING→READY/FAILED) — a deliberate simplification over the
  BullMQ/Redis design (Redis is wired in Phase 8 but the worker remains
  in-process; the `updateMany where status=QUEUED` claim already makes it safe
  for a future multi-instance swap to BullMQ). Files land in `backend/storage/exports`
  (`EXPORT_STORAGE_DIR`) behind `ExportStorageService` (swap for S3 later);
  retention sweep deletes expired READY files after `EXPORT_RETENTION_HOURS`
  (default 24h)
- RBAC: platform-only for examination-level views; CENTRE_ADMIN scoped to
  their own centres (server-forced, hostile params rejected). Data endpoints
  gate on `attendance.view`, export creation on `attendance.export` (no new
  permission slugs). Export POSTs auto-audited (`exports.create`)

## Phase 8 — Hardening ✅ built
- **Redis wiring** (spec 59/80-83): `ioredis` added; `RedisModule` (global)
  provides `REDIS_CLIENT` (null when `REDIS_URL` unset — dev/tests keep working
  without Redis). Rate limiter upgraded from in-memory to a
  `RedisThrottlerStorage` (semantics mirror the default in-memory storage —
  hits counter + block marker — so multi-instance deployments share one limit;
  spec 52). Socket.IO uses `RedisIoAdapter` (pub/sub) when `REDIS_URL` is set,
  otherwise the plain in-memory adapter. `RedisThrottlerStorage` ships a spec
  with a fake Redis (4 tests). The Phase 7 export worker stays in-process
  (`updateMany where status=QUEUED` claim) — Redis is now available for the
  future BullMQ swap, but the single-claim guarantee already holds multi-instance.
  **Live-verified:** with `REDIS_URL` set in `backend/.env`, hammering past the
  limit writes `throttler:*` keys to Redis and 429s (limit enforced cross-instance),
  and Redis outage is handled gracefully — the `RedisFaultTolerantThrottlerGuard`
  (registered instead of the stock guard) plus `enableOfflineQueue:false` /
  `maxRetriesPerRequest:1` on the throttler client make requests fall through in
  ~1ms with a loud warn while Redis is down, and enforcement resumes the moment
  Redis is back (verified: stop → 200s in 1ms + warn; start → keys + 429s again)
- **`NotificationsModule`** (spec 49/88): `Notification` model + enums
  (migration `20260814141243_add_notifications`). Event-driven — rides the
  `monitoring.alert` bus: each alert fans out one IN_APP row per recipient
  (platform admins always; centre admins for centre-scoped alerts, deduped),
  then `notification.created` → RealtimeGateway routes to the recipient's own
  sockets (per-user `userId` added to socket data). Email/SMS dispatch is a
  provider abstraction (`EMAIL_PROVIDER=mock|smtp`, `SMS_PROVIDER=mock`), gated
  by `NOTIFICATIONS_EMAIL_ALERT_SEVERITY` (default CRITICAL) — mock by default
  (in-app only), `smtp` (nodemailer) is the real path, SMS/twilio documented as
  a future provider. Endpoints: `GET /notifications`, `GET /notifications/unread-count`,
  `POST /notifications/:id/read` (all strictly own-rows only), `POST /notifications/test`
  (platform admins; exercises the provider plumbing). 10 service tests
- **Security review pass** (spec 52-54): audit confirmed session revocation is
  immediate (principal re-fetched from DB per request/WS handshake), refresh
  tokens are opaque + hashed + rotated, cookies are httpOnly/secure/SameSite=Lax/
  path-scoped, all raw SQL is parameterised, audit logs are read-only. Fixes:
  HS256 pinned on sign + verify (JwtModule, `token-issuer.util` ×3, passport
  strategy, WS gateway) with a regression test asserting the token header alg
- **Load/concurrency test harness** (spec 79): `backend/scripts/load-test-exam-start.ts`
  builds a scratch exam+centre+students fixture via Prisma, then fires
  `CONCURRENCY` parallel `POST /exam-sessions` starts at a fixed `CAPACITY` and
  asserts the transactional gate holds (exactly CAPACITY succeed, the rest 409,
  DB never holds more than CAPACITY active rows). Verified live: 80/50 → 50
  accepted / 30 rejected / 50 active rows (no oversubscription), ~250 starts/s,
  p95 ≈ 100ms. Auto-cleanup honours spec 72 (no cascade on exam sessions).
  DoD item "Load/concurrency testing passes" checked
- **Backup + production readiness** (spec 80-83): `scripts/backup-db.sh`
  (pg_dump → gzip with retention, works against dockerised or remote Postgres;
  dumps use `--clean --if-exists` so a restore can be played straight over the
  live DB), `scripts/restore-db.sh`, `scripts/verify-backup.sh` (restores into a
  scratch DB and sanity-checks row counts — verified live). **Live-verified:**
  backup → delete rows from the live DB → restore over it → rows back and the
  API keeps serving; a from-scratch restore into an empty DB produces zero
  errors. `backend/Dockerfile` (multi-stage workspace build + liveness
  healthcheck; the runtime image now ships `prisma/` so `prisma migrate deploy`
  runs in the container) and `docker-compose.prod.yml` (postgres + redis +
  backend, healthchecks + depends_on conditions) — **live-verified as a full
  bring-up**: `up -d --build` (isolated project) → all healthy → `prisma migrate
  deploy` applies cleanly → seeded admin logs in. Run it isolated with
  `docker-compose -p <name> -f docker-compose.prod.yml` so the dev containers
  aren't touched. `backend/.env.production.example` documents the full
  production variable set

## Local test setup (how to run & verify everything today)

- **Infra:** `docker compose up -d` brings up postgres (:5435), redis (:6380)
  and **MailHog** (SMTP :1025, UI/API :8025) with healthchecks. MailHog lets you
  see real emails without a mail provider.
- **Backend env:** `REDIS_URL="redis://localhost:6380"` and
  `EMAIL_PROVIDER=smtp` + `SMTP_HOST=localhost`/`SMTP_PORT=1025`/`SMTP_FROM`
  are enabled in `backend/.env`, so local runs exercise the real Redis throttler
  and real SMTP delivery. `POST /api/v1/notifications/test` (platform admin)
  sends a message you can inspect at `http://localhost:8025`.
- **Run:** `yarn dev:all` — backend :4001, management portal :4000, student
  portal :4002. Dev credentials are seeded (`DemoPass123!` for the three admins,
  the Lagos centre, students MIV/2023/001-004). A live demo exam session exists:
  exam CSC201-2026A, student `MIV/2023/001`, at `http://localhost:4002/exams/73be716f-cf6a-4a3a-9a59-58693f93bf41`.
- **Smoke test:** `scripts/local-smoke.sh` checks infra containers, Redis ping,
  MailHog, backend env + health endpoints, and both frontends. Passes when the
  whole stack is up.
- **Backup/restore:** `backend/scripts/backup-db.sh`, `restore-db.sh
  <backup.sql.gz> --yes`, `verify-backup.sh <backup.sql.gz>` — all tested live.
- **Production stack:** `docker-compose -p xp-prod -f docker-compose.prod.yml
  up -d --build` then `exec backend npx prisma migrate deploy` (the image ships
  prisma/). Secrets come from the repo-root `.env`.

---
## Definition of Done tracker (spec section 92)

Only Phase 1 items are checked here — this list is the full DoD, kept in one
place so progress is visible at a glance as later phases land.

- [x] A centre can be created
- [x] A unique centre ID is generated
- [x] Centre credentials work securely (hashing, login endpoint, admin-initiated reset + session revocation all live)
- [x] Centre location is stored and displayed (manual entry + optional Nominatim geocoding + map)
- [x] Centre capacity can be configured
- [x] CBT devices can authenticate (device connects over an authenticated WebSocket handshake tied to the centre's JWT)
- [x] Connected devices appear in real time (Socket.IO room-scoped presence + REST summary, cache-invalidated live)
- [x] Disconnected devices eventually become offline (15s in-process reconciliation sweep for stale heartbeats)
- [x] Centre capacity is accurately calculated (live, real DB row lock at connect time)
- [x] Examinations can be created
- [x] Questions can be uploaded and validated (CSV import, per-row validation, all-or-nothing, versioned)
- [x] Examinations can be scheduled (start/end fields + lifecycle, including the dedicated DRAFT→SCHEDULED action)
- [x] Examinations can be assigned to selected/all centres (multi-select assignment + per-centre capacity override)
- [x] Students can select remote/CBT mode (UI shell)
- [x] CBT students can authenticate their centre (Centre ID + password → centre principal, wired end-to-end)
- [x] Only authorised centres can access an examination — assigned-centre enforcement (availability) + the full per-**exam-period** centre-selection/sign-in-clearance/reassignment/bypass flow (spec section 96) enforced server-side, with Management Portal exam-period admin UI + the student portal's per-period selection screen (Phase 5)
- [x] Students can choose their writing mode — the student app is now two surfaces: a personal **Student login** dashboard (pending task "where will you write?" → choose a CBT centre via `/select-centre` or declare **write from home** via `POST /students/me/preference` → `StudentHomePreference` row; mutually exclusive with a centre selection, window-gated, immutable once made) and an **Exam portal** (`/exam-portal`, asks student-or-CBT; a student's available exams reflect their per-period `preference: CENTRE | HOME | UNDECIDED`)
- [x] Remote ("write from home") examination sessions — `StartExamSessionDto.centreId` is now optional; without it the authoritative start runs only for students with a home declaration (or an exam-level bypass), skipping the centre lock/capacity/device binding and recording `locationType: REMOTE` (`centreId null`), re-scored exactly like a centre session
- [x] CBT hand-off after an exam — when a centre operator signs a student in, the exam URL carries `?mode=cbt`; the result screen shows the score then auto-signs the student out (`POST /auth/student-logout` revokes only the student refresh cookie, leaving the centre session live) and returns to the centre exam list so the next candidate can start (spec 71/72)
- [x] Exam periods exist and are admin-managed — `ExamPeriod` windows are created/edited from the management portal's standalone Exam periods page, every exam optionally belongs to a period (`POST /exam-periods`, `GET /exam-periods/:id`, `PATCH /exam-periods/:id`, attach/remove via `POST /exam-periods/:id/exams` + `DELETE /exam-periods/:id/exams/:examId`, delete detaches not deletes), and centre selection is recorded once per student × period (`StudentCentreSelection`) instead of per exam; `periodId` stays editable even on LIVE exams
- [x] Students can authenticate (student principal + `POST /auth/student-login`, lockout, temp-password reset path)
- [x] Duplicate attempts are prevented (`examId_studentId` unique constraint + transactional check)
- [x] Examination sessions are created (transactional start, real row lock, capacity + clearance gates)
- [x] Attendance is automatically recorded (derived from `ExamSession`; session rows themselves are written at start)
- [x] Start/end times recorded (`startedAt`/`endedAt`/`expectedEndAt`)
- [x] Timeout handled automatically (lazy expiry on read/submit + 30s `@Interval` sweep → `TIME_EXPIRED`)
- [x] Submission is reliable and idempotent (re-submit returns stored result; answers upserted until terminal state)
- [x] Device availability updates after submission — device is marked `IN_EXAMINATION` at session start and auto-released to `ONLINE` on submit/expiry (`DevicesService.releaseFromExamination`), plus the `bindDevice` guard rejects a device already mid-exam
- [x] Management dashboards update without refresh (device counts + Phase 6 monitoring views are socket-invalidated; live views poll every 15s as fallback)
- [x] Centre-level / examination-level reporting works — Phase 7
- [x] Unique student counts work — Phase 7
- [x] CSV/XLSX exports work — Phase 7
- [x] Audit logs are generated (for everything built so far)
- [x] RBAC is enforced (for everything built so far)
- [x] Automated tests cover critical workflows — Phases 1–6 (121 backend tests incl. monitoring/attendance/alerts debounce + capacity-reached emission; 13 suites, tsc-clean) plus Phase 7 (35 reports/export tests: timeline stats, CSV/XLSX serialisation, report row mapping, aggregation + RBAC/scoping, worker claim→READY/FAILED, retention, download gates) plus Phase 8 (+19: Redis throttler storage, notification recipient/severity/dispatch/ownership rules, HS256 pinning, RedisFaultTolerantThrottlerGuard degraded-mode + exception re-throw — 175 total / 22 suites, tsc-clean) plus the per-period centre-selection rework (+6: `exam-periods.service`, period-gated `centre-selection.util`, rewritten `exam-access`/`exam-sessions` specs — 181 total, tsc-clean) plus the standalone exam-period management (+10: update/attach/remove/delete/findOne rules — 191 total / 23 suites, tsc-clean) plus a `centre-selection.service` spec (+10: window gating, admin-owned lock, self-selection immutability, inactive-centre rejection — 201 total / 24 suites, tsc-clean) plus the write-from-home rework (+9: remote-start authorization/gating in `exam-sessions`, home-declaration rules + mode resolution in `centre-selection.service` — 210 total / 24 suites, tsc-clean) plus the per-period attendance/monitoring fix (+1: remote-row bucketing in `attendance.service` — 211 total / 24 suites, tsc-clean) plus the published-only start gate + reality-based live monitoring (+2: SCHEDULED-start rejection in `exam-sessions`, active-writer surfacing in `monitoring.service` — 213 total / 24 suites, tsc-clean) plus realtime socket push for monitoring state changes (+3: `monitoring.state-changed` events on session start/submit/expire in `exam-sessions.service`, gateway broadcast, frontend query invalidation) plus the per-student attendance roster (+3: absent derivation from period selections, status-priority ordering, centre/status filtering in `attendance-roster.service` — 225 total / 26 suites, tsc-clean) plus the kiosk dual-principal refresh fix (+4: scope=centre cookie isolation, combined dual-chain rotation, partial-failure survival, all-dead rejection in `auth.controller`) and mid-exam seat persistence (+4: reconnect preserves the bound session + IN_EXAMINATION, fresh-connect regression guard in `devices.service`; resume re-assertion and unbound-session skip in `exam-sessions.service` — 233 total / 26 suites, tsc-clean)
- [x] Load/concurrency testing passes — Phase 8 (`scripts/load-test-exam-start.ts`, verified live: 80 concurrent starts against capacity 50 → exactly 50 accepted / 30 rejected / 50 active DB rows, ~250 starts/s, p95 ≈ 100ms)
