# Platform Walkthrough & End-to-End Testing Guide

A plain-language tour of what's actually built, how it fits together, and a
step-by-step script for testing it yourself from a cold start. This is a
one-time reading aid for you, not a project convention doc — `AGENTS.md`,
`docs/FEATURES.md`, `docs/FEATURE_SPECIFICATION.md`, and `docs/PRD.md` remain
the real sources of truth.

---

## 1. The big picture

Three applications share one PostgreSQL database:

- **Backend** (NestJS, port `4001`) — the API. Everything goes through here;
  nothing is decided on the frontend.
- **Management Portal** (Next.js, port `4000`) — where Platform Admins and
  Centre Admins work: onboarding centres, building exams, watching devices,
  reviewing the audit log.
- **Student Portal** (Next.js, port `4002`) — where a student sits down at a
  CBT centre. A student can log in as an individual (`MIV/2023/001` +
  password), see which exams they're cleared for, pick one, and take it with a
  server-authoritative timer and idempotent submission (Phase 5). The centre
  kiosk flow (device connect + live presence, Phase 3) is also here.

Everything is driven by real data — there's no mock/demo mode. The seed
script populates a realistic starting slate so you're not testing against an
empty database.

---

## 2. What's built, and how each piece works

### Accounts & login

There are three kinds of principals, and they don't share a login screen:

- **Platform/Super Admin** — logs into the Management Portal with an email +
  password. Sees everything.
- **Centre Admin** — also logs into the Management Portal with an email +
  password, but only ever sees the centre(s) they're scoped to (enforced
  server-side, not just hidden in the UI).
- **A CBT Centre itself** — logs into the *Student Portal* using its
  Centre ID (e.g. `CBT-LAG-00001`) + a shared password. This isn't a person
  logging in — it's the centre's kiosk/device authenticating so students at
  that physical location can proceed.

Passwords are bcrypt-hashed, JWT access tokens last 15 minutes, refresh
tokens live in an httpOnly cookie and rotate on use, and there's an account
lockout after 5 failed attempts (15 minutes). A "must change password on
first login" flag exists for admin accounts (not centres — a centre's
password is deliberately admin-rotated only, since it's a shared kiosk
credential, not a personal one).

### Centre management

A "centre" is a physical CBT location. Admins create them (auto-generated ID
like `CBT-LAG-00001`), set a declared capacity and a max concurrent device
count, enter or geocode an address (there's a live Leaflet/OpenStreetMap
map), and move them through Pending → Active → Suspended/reactivated. Every
suspend requires a typed reason. Credentials can be reset from the centre's
detail page, which immediately kills any of that centre's active sessions.

### Device management (this is the part that's genuinely "live")

Each physical machine at a centre gets a persistent random device ID (stored
in the browser, not tied to hardware/IP). When a device opens the Student
Portal and the centre logs in, that device opens a WebSocket connection to
the backend, which enforces the centre's device-capacity limit with a real
database row lock (so two devices can't both grab the "last" slot in a
race). The device sends a heartbeat every 20 seconds; if 45 seconds pass with
no heartbeat, a background sweep marks it offline automatically. Admins can
force-block a device (kills its session and disconnects its socket
immediately) and unblock it later (it has to reconnect and re-pass the
capacity check — it doesn't just come back online on its own).

You'll see this live in two places in the Management Portal: the dashboard's
"Devices online" tile, and the Centre detail page's "Connected devices"
panel — both update in real time via the WebSocket without a page refresh.

### Examination management

Admins create an exam (name, code, schedule, duration, pass mark), then:

- **Upload questions via CSV** — a strict template (see section 3.6 below),
  validated row-by-row before anything is written (one bad row rejects the
  whole file, with a specific error per row). Re-uploading bumps a version
  number rather than overwriting — old versions are kept so a
  previously-recorded answer never points at a question that no longer
  exists.
- **Assign centres** — either "all active centres" or a hand-picked list,
  with an optional per-centre capacity override.
- **Move through its lifecycle** — Draft → Scheduled → Live → (Paused ⇄
  Live) → Closed → Archived. Once an exam leaves Draft/Scheduled, its
  questions and centre assignments lock.

All of this is on the Examination detail page in the Management Portal.

### Audit log

Every mutating admin action (create, update, suspend, credential reset, CSV
upload, lifecycle transition, etc.) is automatically recorded — who, what,
when, from where, previous/new values — with no code path that has to
remember to log it manually. Viewable under Administration → Audit Log.

### Attendance, monitoring & reports (Phases 6 & 7 — all built)

Three sidebar sections that used to be "coming soon" placeholders are now real:

- **Attendance** (`/attendance`) — derived from exam sessions, no separate
  attendance table. View by exam (registered vs started vs absent) or by centre.
- **Examinations → Live monitoring** (`/examinations/monitoring`, with a
  per-exam drill-down) — live exam dashboards, per-centre device status, live
  student sessions, and an operational alert feed (capacity reached, mass
  disconnection, low availability) with acknowledge. Views poll every 15 s and
  also refresh on socket events.
- **Reports** (`/reports`) — exam summaries, centre attendance and utilisation,
  unique-student counts, and asynchronous CSV/XLSX exports that download when
  the in-process worker finishes.

---

## 3. How to test it, start to finish

### 3.1 Prerequisites

- Node.js 20+, Yarn
- Docker (for Postgres — or point `DATABASE_URL` at any Postgres 16 instance
  you already have)

### 3.2 One-time setup

```bash
# from the repo root
yarn install

# start Postgres (and Redis, provisioned for later phases but unused today)
yarn docker:up

# copy env files
cp backend/.env.example backend/.env
cp management-portal/.env.example management-portal/.env   # if present
cp student-portal/.env.example student-portal/.env         # if present

# create the schema and generate the Prisma client
yarn db:migrate
yarn db:generate

# seed realistic demo data (safe to re-run any time — it skips what already exists)
yarn db:seed
```

The seed step prints every account it creates. For reference, here's what
you'll have afterward:

| Role | Login | Identifier | Password |
|---|---|---|---|
| Super Admin | Management Portal | `superadmin@miva.university` | `ChangeMe123!` (forces a password change on first login) |
| Platform Admin | Management Portal | `admin@miva.university` | `DemoPass123!` |
| Centre Admin (scoped to Lagos only) | Management Portal | `centreadmin@miva.university` | `DemoPass123!` |
| Any of the 5 seeded centres | Student Portal → "CBT Centre" | Centre ID, e.g. `CBT-LAG-00001` | `DemoPass123!` |

The five seeded centres, deliberately in different states so you can see
every status:

| Centre ID | City | Status | Notes |
|---|---|---|---|
| `CBT-LAG-00001` | Ikeja, Lagos | Active | Has 2 seed devices (1 offline, 1 blocked) |
| `CBT-ABJ-00001` | Garki, Abuja | Active | Has 1 seed device (offline) |
| `CBT-OYO-00001` | Ibadan, Oyo | Active | No devices — good for testing a fresh device connect |
| `CBT-KAN-00001` | Kano | Pending | No coordinates yet — use this to test the "Auto-resolve coordinates" geocode action |
| `CBT-RIV-00001` | Port Harcourt, Rivers | Suspended | Good for testing the reactivate flow |

And six seeded exams walking through every lifecycle state — `GST101-2026A`
(Draft), `MTH102-2026A` (Scheduled, assigned to Lagos+Abuja), `CSC201-2026A`
(Live, open to all active centres), `PHY101-2026A` (Paused, good for testing
Resume), `ECO101-2025B` (Closed), `GST102-2025A` (Archived). All except the
Draft one already have the 5 sample questions loaded.

### 3.3 Start everything

```bash
yarn dev:all
```

This runs the backend on `http://localhost:4001`, the Management Portal on
`http://localhost:4000`, and the Student Portal on `http://localhost:4002`,
all at once.

### 3.4 Test the Management Portal (admin side)

1. Go to `http://localhost:4000`, log in as `admin@miva.university` /
   `DemoPass123!`.
2. **Dashboard** — confirm the KPI tiles show real counts (5 centres, 6
   exams, declared capacity total, etc.) rather than placeholder dashes.
3. **Centres** — open the list, filter by status, open `CBT-KAN-00001`
   (Pending, no coordinates) and click the geocode action to resolve its
   address to a pin. Open the map view and confirm all 5 centres render,
   color-coded by status.
4. **Suspend/reactivate** — suspend `CBT-OYO-00001` (you'll be required to
   type a reason), confirm it moves to Suspended, then reactivate it.
5. **Centre credentials** — on any centre's detail page, reset its
   credentials and confirm you get a new temporary password back.
6. **Examinations** — open `MTH102-2026A` (Scheduled). Look at its question
   list, its assigned centres (Lagos + Abuja), try toggling a centre's
   enabled state or capacity override, and save.
7. **CSV upload** — on `GST101-2026A` (Draft, no questions yet), download
   the CSV template, edit a row or two, and upload it. Then try uploading a
   deliberately broken file (blank `question_text`, or a `correct_answer`
   that doesn't match any option) and confirm you get a specific per-row
   error back instead of a silent failure.
8. **Lifecycle** — on `GST101-2026A`, walk it Draft → Scheduled → Live →
   Pause → Resume → Close → Archive, confirming the button set changes
   appropriately at each stage (e.g. you can no longer edit questions once
   it's live).
9. **Users & Roles** — create a new Platform Admin or Centre Admin from
   here, and confirm a Centre Admin login only ever sees their own centre.
10. **Audit Log** — after doing the above, open the audit log and confirm
    every one of those actions shows up with who/when/what-changed.
11. **Log out and back in as `centreadmin@miva.university`** — confirm the
    Centres list only shows `CBT-LAG-00001`, and that navigating directly to
    another centre's URL is blocked (403), not just hidden from the list.

### 3.5 Test the Student Portal (centre/device side)

This covers the centre-kiosk and live-device-presence pieces (Phase 3); the
student-taking-an-exam side is in section 3.8 below.

1. Go to `http://localhost:4002`.
2. Choose "CBT Centre" (not "Remote/Personal Laptop" — that path also
   exists as a UI shell but has no backend behind it yet either).
3. Log in with `CBT-OYO-00001` / `DemoPass123!` (pick this one since it has
   no seed devices yet, so you're not fighting the capacity cap).
4. Watch the connection status change from "Connecting…" to "Connected" —
   this is a real WebSocket handshake against the backend, not a fake
   spinner.
5. **Cross-check in the other portal**: open a second browser tab on the
   Management Portal's `CBT-OYO-00001` detail page while the student tab is
   open — you should see the device show up in "Connected devices" within
   a couple of seconds, with no manual refresh.
6. **Test capacity enforcement**: open several more Student Portal
   tabs/incognito windows and log each into the same centre until you hit
   its `maxConcurrentDevices` — the next one past the limit should be
   rejected with a clear message.
7. **Test block**: from the Management Portal, block one of the connected
   devices and confirm its Student Portal tab is kicked to a disconnected
   state immediately (via the socket event), not just on next reload.
8. **Test a bad centre login**: try an unknown Centre ID or wrong password
   and confirm you get a clean error, not a stuck screen.

### 3.6 CSV template reference

If you want to build your own test file instead of the downloaded template,
the exact columns are:

```
question_number,question_type,question_text,option_a,option_b,option_c,option_d,correct_answer,marks
```

- `question_type` must be one of `SINGLE_CHOICE`, `MULTIPLE_CHOICE`,
  `TRUE_FALSE`, `SHORT_ANSWER`.
- Choice questions need at least two non-empty options; `correct_answer` is
  a letter (`B`) for single-choice, or letters separated by `,`/`|`/`;` for
  multiple-choice (e.g. `A,C`).
- True/false: `correct_answer` is `TRUE`/`FALSE` (or `T`/`F`).
- Short answer: `correct_answer` is free text, compared later — there's no
  fuzzy grading built in yet.
- `marks` must be a positive whole number, `question_number` must be
  positive and unique within the file.

### 3.7 Things you *will* be able to test (Phases 5–8)

Everything below is built and verified end-to-end — see section 3.8 for a
scripted student-exam walkthrough, and `docs/FEATURES.md` for the full phase
breakdown (all 8 phases are built):

- Student login as an individual (`MIV/2023/001`), availability gate, session
  start with capacity + sign-in-clearance enforcement, server-authoritative
  timer, automatic expiry, and idempotent submission.
- Student centre-selection window, exam-day sign-in clearance at the centre,
  admin reassignment, and the platform/per-exam bypass toggle (spec section 96).
- Attendance (derived from sessions), live monitoring dashboards + alert feed,
  and reports/exports — all live against real data.

### 3.8 Test the student exam flow (Phases 5–8)

A seed student is mid-exam so you can see a live session immediately:

1. Go to `http://localhost:4002/exams/73be716f-cf6a-4a3a-9a59-58693f93bf41`
   (exam CSC201-2026A) or start from `http://localhost:4002` and log in as
   `MIV/2023/001` / `DemoPass123!` — the demo session for this student is
   `IN_PROGRESS` with a running server-side countdown.
2. In the Management Portal, open **Examinations → Live monitoring** and
   drill into CSC201-2026A — you should see the student's live session; **Live
   monitoring**'s alert feed and **Attendance** both derive from the same
   session rows.
3. Open **Reports** and generate an exam summary for CSC201-2026A, then an
   export — the CSV/XLSX downloads from the background worker.
4. From the Management Portal's student management screen, try the centre-
   selection window controls and the bypass toggle (spec section 96) — the
   sign-in clearance check at `POST /exam-access/centre/validate` reflects them
   immediately.

If the demo session shows `TIME_EXPIRED` or the exam window is in the past,
it has simply aged out — see `docs/HANDOFF.md` section 4 for the one-time SQL
to rewind it.

---

## 4. What remains

**Nothing from the phased roadmap** — Phases 5–8 are all built and verified
(see section 3.8 for how to test them):

- **Phase 5 — Student Exam Flow:** `StudentsModule`, student
  centre-selection/sign-in-clearance/reassignment/bypass (spec section 96),
  availability endpoints, `ExamSessionsModule` (transactional start, timer,
  expiry, idempotent submission), `AnswersModule`, and the Student Portal's
  exam screens wired to real endpoints. **Built.**
- **Phase 6 — Attendance & Monitoring:** attendance derived from `ExamSession`,
  live exam/centre/session monitoring, operational alert feed with
  acknowledge. **Built.**
- **Phase 7 — Reports:** exam summaries, centre attendance/utilisation,
  unique-student counts, async CSV/XLSX exports. **Built.**
- **Phase 8 — Hardening:** Redis-backed rate limiting + Socket.IO (fault
  tolerant to a Redis outage), notifications (in-app + real SMTP via MailHog),
  security review, load/concurrency testing, backup/restore, production
  Dockerfile + compose. **Built.**

The authoritative build-status tracker is `docs/FEATURES.md` — read it (and
`AGENTS.md`) before writing any code, and keep them updated in the same change
that ships anything new.

### Bugs

None outstanding — the last platform-wide audit fixed the real issues
(permission enforcement gaps, a blocked device that could reconnect,
exam-centre assignment losing overrides, unsafe concurrent CSV imports, several
stuck frontend loading states, and others). A fresh full re-verification pass
(both frontends `next build`, backend `tsc` + all 175 unit tests, live smoke)
turned up nothing new.
