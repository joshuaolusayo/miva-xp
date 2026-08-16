# Deployment Guide — Vercel + Render + Neon

This is the concrete, step-by-step path to get the MIVA CBT platform live using:

- **Neon** — managed Postgres (replaces the local `docker-compose` Postgres)
- **Render** — the NestJS backend (replaces the local `docker-compose` backend container; already has a production `Dockerfile` ready to go)
- **Vercel** — the two Next.js frontends, Management Portal and Student Portal (one Vercel project each)

Read this once end to end before touching any dashboard — the pieces depend on each other (the backend needs the frontends' final URLs for CORS, the frontends need the backend's final URL), so there's an unavoidable "come back and fill this in" step in the middle.

---

## 0. Before every push: run the pre-deploy check

```bash
yarn predeploy         # backend build + migration status + env var check (fast)
yarn predeploy:full    # + backend tests + both frontend builds (slower, run before a real deploy)
```

This runs `scripts/pre-deploy.sh`, which exists specifically because of two real outages this caught after the fact: a `next build` that failed on an ESLint rule (`@typescript-eslint/no-empty-object-type`) that never shows up in `yarn dev`, and a backend that boots successfully but 500s on every request because migrations were never applied to the target database (`relation "device_sessions" does not exist`). Both are now checked automatically before you push, not discovered after Render/Vercel already deployed.

There are also git hooks wired in: `.git/hooks/pre-commit` runs a fast type-check/build limited to whichever app(s) you actually touched, and `.git/hooks/pre-push` force-builds everything as a last safety net. Skip either in an emergency with `--no-verify`.

Push the repo to GitHub first if you haven't:

```bash
cd ~/Documents/Codes/miva/xp
git add -A
git commit -m "Your message"
git push -u origin main
```

(If this is truly the first push and you haven't run `git init` yet: `git init && git add -A && git commit -m "Initial commit"`, then add your GitHub remote and push.)

The `.gitignore` has already been checked — `.env`/`.env.local` files, `node_modules`, build output (`.next`, `dist`), and local-only artifacts (`backend/storage`, `backend/backups`, `prisma/dev.db`) are all excluded. Nothing secret gets pushed. The `.env.example` / `.env.production.example` files (no real secrets, just placeholders) are intentionally **not** ignored, so anyone cloning the repo can see what needs configuring.

---

## 1. Neon (Postgres)

1. Create a project at neon.tech. Note the region — pick one close to where you'll deploy the Render backend (region mismatch just adds latency, nothing breaks).
2. Neon gives you two connection strings: a **pooled** one (via PgBouncer, port usually with `-pooler` in the hostname) and a **direct** one. Use the **direct** connection string for `DATABASE_URL` — this app runs a normal long-lived Node process (not serverless functions), so it doesn't need PgBouncer, and a couple of the raw-SQL queries in the Reports module and the row-locking transactions (`SELECT ... FOR UPDATE`) are safer against the direct connection. Neon's connection strings already include `?sslmode=require`; keep that.
3. That's it for setup — migrations run automatically from inside the backend container on every deploy (see step 2).

---

## 2. Render (backend)

The repo ships `backend/Dockerfile` (multi-stage, builds `shared/` + `backend/`, includes a healthcheck) and a `render.yaml` Blueprint at the repo root that declares the service for you — this is the recommended path, since it avoids hunting for the right "Docker" setting in the dashboard's create-service form (that setting only appears in the very first screen when creating a brand-new service, and can't be changed afterward from Settings).

**Create the service via Blueprint (recommended):**
1. Render Dashboard → **New** → **Blueprint** → connect this GitHub repo.
2. Render reads `render.yaml` and proposes the `miva-cbt-backend` web service automatically — Dockerfile path, build context, and health check path are already set correctly, nothing to pick from a dropdown.
3. Fill in every `sync: false` value in the dashboard when prompted (see the table below) — those are deliberately left out of `render.yaml` since that file is committed to git.

**Alternative: create it manually.** If you already created the service by hand before `render.yaml` existed: find the **Language**/**Runtime** dropdown on the *original create-service screen* (not Settings — Render locks the runtime at creation and Settings won't show a Docker option for a service created as Node). If it's already wrong, delete that service and re-create it, this time either picking **Docker** manually (Dockerfile Path: `backend/Dockerfile`, Root Directory: leave empty, build context: repo root) or — simpler — using the Blueprint path above instead.

4. **Instance Type**: the free tier works for testing but spins down on idle (cold starts of 30s+, and the 15s device-reconciliation sweep / 30s exam-session-expiry sweep obviously don't run while it's asleep) — use at least the Starter paid tier (already the `render.yaml` default) for anything real.

**Environment variables** (Render dashboard → Environment — or fill in in the Blueprint's setup screen):

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon direct connection string from step 1 |
| `NODE_ENV` | `production` |
| `PORT` | Render sets this automatically — you can omit it; the app reads `process.env.PORT` |
| `MANAGEMENT_PORTAL_URL` | your Vercel management-portal URL (fill in after step 4 — see note below) |
| `STUDENT_PORTAL_URL` | your Vercel student-portal URL (same) |
| `JWT_SECRET` | `openssl rand -base64 48` |
| `JWT_REFRESH_SECRET` | a **different** `openssl rand -base64 48` — the app refuses to boot if these two match |
| `JWT_EXPIRES_IN` | `15m` |
| `JWT_REFRESH_EXPIRES_IN` | `30d` |
| `THROTTLE_TTL_MS` | `60000` |
| `THROTTLE_LIMIT` | `300` |
| `REDIS_URL` | see step 3 — optional but recommended |
| `EMAIL_PROVIDER` | `mock` to start (see step 5 for real email) |
| `SMS_PROVIDER` | `mock` (no real SMS provider is implemented yet — Twilio is a documented stub) |
| `NOTIFICATIONS_EMAIL_ALERT_SEVERITY` | `CRITICAL` |
| `GEOCODING_PROVIDER` | `manual` (default, no network calls) or `nominatim` |

The **chicken-and-egg** part: Render needs the two frontend URLs for CORS, but Vercel needs the Render URL for its own env vars. Do it in this order: deploy the backend first with `MANAGEMENT_PORTAL_URL`/`STUDENT_PORTAL_URL` set to placeholder values (or leave them blank — the backend still boots, CORS just won't allow the frontends yet), get Render's assigned URL (`https://your-service.onrender.com`), set that as `BACKEND_URL`/`NEXT_PUBLIC_BACKEND_URL` in both Vercel projects, get Vercel's assigned URLs back, then come back to Render and fill in the real `MANAGEMENT_PORTAL_URL`/`STUDENT_PORTAL_URL` (this redeploys automatically). Once you attach custom domains to either side, update the corresponding env var again.

**Migrations run automatically — no separate step.** `backend/Dockerfile`'s `CMD` runs `prisma migrate deploy` and only starts the app if that succeeds:

```
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy --schema=./prisma/schema.prisma && node dist/main.js"]
```

This was the actual cause of the first production error you hit (`relation "device_sessions" does not exist`, `relation "export_jobs" does not exist`) — migrations existed on disk and were committed, but nothing had ever applied them to the Neon database, because that used to depend entirely on manually configuring a Render "Pre-Deploy Command" that was never set. Baking it into the container start command means it runs on every single deploy, unconditionally, and — because of the `&&` — a migration failure now stops the deploy from ever taking traffic (Render's health check then fails and the previous working version stays live) instead of the app booting into a half-broken state.

You can still additionally set a **Pre-Deploy Command** (Settings → Pre-Deploy Command) to `npx prisma migrate deploy --schema=backend/prisma/schema.prisma` if you want migrations to run *before* the new container even starts rather than as part of its boot — it's redundant with the Dockerfile now (running `migrate deploy` twice against an up-to-date database is a safe no-op), but harmless as defense-in-depth.

**Seed data — do NOT run the demo seed in production as-is.** `backend/prisma/seed.ts` creates a full demo dataset (Platform Admin, Centre Admin, five centres, students, exams) that all share one publicly-known password (`DemoPass123!`). That's exactly what you want for local dev/testing, and exactly what you don't want landing in a real database. The seed script checks `NODE_ENV`:
- With `NODE_ENV=production` (as set above) and no extra flag, running `yarn prisma:seed` only creates/verifies the real Super Admin (from `SEED_SUPER_ADMIN_NAME`/`SEED_SUPER_ADMIN_EMAIL`/`SEED_SUPER_ADMIN_PASSWORD` — set these three explicitly in Render's env vars to real values, don't leave the `ChangeMe123!` default) and skips all the demo data.
- If you want the demo dataset seeded anyway (e.g. a staging environment for stakeholder review), set `SEED_DEMO_DATA=true` explicitly.

Run the seed once after the first successful deploy, via Render's Shell tab: `npx prisma db seed`.

**A real limitation to know about: exported reports (Reports & Exports / Phase 7) are stored on local disk** (`EXPORT_STORAGE_DIR`, defaults to `backend/storage/exports`), not S3 — that's documented in the code as a placeholder for real object storage that was never built. On Render, that means: (a) generated CSV/XLSX exports do **not** survive a redeploy or restart (Render's filesystem is ephemeral by default), and (b) if you ever scale to more than one instance, an export generated on instance A won't be downloadable from instance B. For an MVP with low export volume this is usually fine (the retention window is 24h anyway — `EXPORT_RETENTION_HOURS` — so most exports are meant to be short-lived), but if this becomes a real workflow, either attach a Render persistent disk mounted at that path, or implement the S3 swap the code already leaves room for (`ExportStorageService` is a single class — nothing outside it touches the filesystem, so this is a contained change).

---

## 3. Redis / Key Value (optional, recommended)

Render renamed its Redis offering to **Key Value** (new instances run Valkey, a Redis-compatible fork — no code changes needed, it still speaks the Redis protocol). Not required for a single Render instance — everything (rate limiting, Socket.IO) degrades gracefully to in-memory when `REDIS_URL` is unset. It becomes important the moment you either (a) run more than one backend instance, or (b) want rate-limit counters to survive a restart.

- Render Dashboard → **New** → **Key Value**. Same region as the backend service. The **Free** tier works (no persistence — data resets on restart, which is fine for rate-limit counters and Socket.IO state).
- After creation, open its **Connect** menu and copy the **internal** URL (not the external/TLS one — internal is same-region, faster, and doesn't need `rediss://`) into `REDIS_URL` on the backend.

Either way, just setting `REDIS_URL` is enough — the backend's `RedisModule` factory picks it up automatically at boot, no code changes needed.

---

## 4. Vercel (both frontends)

This is a yarn-workspaces monorepo, so each frontend is its own Vercel **project** pointed at the same GitHub repo with a different **Root Directory**.

**Management Portal:**
1. New Project → import the repo.
2. Root Directory: `management-portal`.
3. Framework Preset: Next.js (auto-detected).
4. Vercel auto-detects the yarn workspace root via the top-level `yarn.lock` — no extra config needed for it to resolve `@shared/*` from the `shared/` workspace package.
5. Environment variables:
   - `BACKEND_URL` = your Render backend URL (server-side, used by `next.config.ts`'s `rewrites()` so the browser only ever talks to the Vercel domain — this is what keeps the httpOnly refresh cookie first-party even though the real API lives on a different domain)
   - `NEXT_PUBLIC_BACKEND_URL` = the same Render URL (browser-side, used only for the direct Socket.IO connection — WebSockets aren't proxied through the rewrite)
6. Deploy. Note the resulting `https://<something>.vercel.app` URL (or attach a custom domain) — this is what goes into Render's `MANAGEMENT_PORTAL_URL`.

**Student Portal:** repeat exactly the same steps with Root Directory `student-portal`, and its URL becomes Render's `STUDENT_PORTAL_URL`.

**Note on preview deployments:** Vercel gives every branch/PR its own random preview URL. The backend's CORS list (`MANAGEMENT_PORTAL_URL`/`STUDENT_PORTAL_URL`) only allows the two fixed production URLs, so REST calls through the rewrite still work fine on a preview (Vercel's own server does the proxying, not the browser, so CORS doesn't apply there), but the **direct Socket.IO connection** from a preview deployment will be rejected by the backend's CORS check — live device/monitoring features won't work on preview URLs, only on the real production domain. That's expected, not a bug; loosening CORS to allow arbitrary `*.vercel.app` origins just to fix preview testing isn't worth the security tradeoff for this app.

---

## 5. Real email (optional)

`EMAIL_PROVIDER=mock` (the default) means CRITICAL-severity alert emails just get logged to the console — nothing is actually sent, in-app notifications still work fully either way. To send real email, pick any SMTP provider (Resend, Postmark, SES, even a Gmail app-password for testing) and set on the Render backend:

```
EMAIL_PROVIDER=smtp
SMTP_HOST=<provider host>
SMTP_PORT=587
SMTP_USER=<provider user>
SMTP_PASS=<provider password/API key>
SMTP_FROM="MIVA CBT <no-reply@yourdomain.com>"
```

SMS has no real provider implemented (`SMS_PROVIDER=twilio` is a documented no-op stub) — leave it as `mock`.

---

## 6. Post-deploy smoke test

1. `GET https://your-backend.onrender.com/api/v1/health/liveness` → `{"status":"ok"}`.
2. Log into the Management Portal with the real Super Admin credentials you set in Render's env vars → forced password change screen should appear (first login).
3. Create a centre, create an exam, confirm the audit log picks both up.
4. Open the Student Portal, confirm the entry flow loads (this alone confirms the rewrite proxy + CORS are wired correctly end to end).
5. If you seeded demo data on a staging deploy (`SEED_DEMO_DATA=true`), sign in as `admin@miva.university` / `DemoPass123!` and walk through a full exam session — this exercises the WebSocket device connection too, which is the one thing that only works against the real production/staging domain (not preview URLs, per the CORS note above).

---

## Summary of what's genuinely required vs. optional

| Piece | Required? |
|---|---|
| Neon Postgres | Required |
| Render backend | Required |
| Vercel × 2 (Management + Student Portal) | Required |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` (real random values) | Required — app won't boot without them |
| Real `SEED_SUPER_ADMIN_*` values | Required — don't ship the `ChangeMe123!` default |
| `render.yaml` Blueprint | Optional — avoids the dashboard's Docker-runtime dropdown, recommended |
| `yarn predeploy` / `yarn predeploy:full` before every push | Optional but strongly recommended — this is what would have caught both prior deploy failures before they shipped |
| Redis / Key Value | Optional (recommended once you scale past one instance) |
| SMTP (real email) | Optional (in-app notifications work without it) |
| S3/object storage for exports | Not implemented yet — local disk is what exists today; fine at low volume, flagged above as ephemeral on Render |
