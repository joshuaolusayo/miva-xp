# MIVA CBT Platform

Examination & CBT Centre Management Platform for MIVA University — a centralised
system for onboarding CBT centres, scheduling examinations, monitoring devices
and student sessions in real time, and replacing manual attendance
spreadsheets with an auditable source of truth.

Full requirements live in `docs/FEATURE_SPECIFICATION.md` and `docs/PRD.md`.
Build status and the phased roadmap live in `docs/FEATURES.md`.

## Architecture

```
xp/
├── backend/              NestJS 10 REST API (TypeScript, Prisma ORM, PostgreSQL)
├── management-portal/    Next.js 15 Examination Management Portal (admin-facing)
├── student-portal/       Next.js 15 Student Exam Portal
├── shared/                Shared TypeScript types, enums, and constants
├── docs/                  Spec, PRD, FEATURES.md, ADRs
└── docker-compose.yml
```

| Service            | Framework  | Port | Notes                                   |
|---------------------|------------|------|------------------------------------------|
| Backend API         | NestJS 10  | 4001 | `/api/v1`, Swagger at `/api/docs` (dev) |
| Management Portal   | Next.js 15 | 4000 | Admin / Platform / Centre Admin UI      |
| Student Portal      | Next.js 15 | 4002 | Student-facing exam UI                  |
| PostgreSQL          | —          | 5435 | via docker-compose                      |
| Redis                | —          | 6380 | via docker-compose (wired from Phase 3) |

## Quick start

```bash
# 1. Start infrastructure
docker-compose up -d              # PostgreSQL (5435) + Redis (6380)

# 2. Configure
cp backend/.env.example backend/.env
cp management-portal/.env.example management-portal/.env.local
cp student-portal/.env.example student-portal/.env.local
# edit backend/.env with real secrets before running anything beyond local dev

# 3. Install + set up the database
yarn install
cd backend && yarn prisma generate && yarn prisma migrate dev && yarn prisma:seed && cd ..

# 4. Run everything
yarn dev:all
# Backend :4001 | Management Portal :4000 | Student Portal :4002
```

The seed script (`backend/prisma/seed.ts`) creates the first Super Admin
account from `SEED_SUPER_ADMIN_*` env vars and prints the temporary password
once — you'll be forced to change it on first login.

## Documentation

- `docs/FEATURE_SPECIFICATION.md` — full technical feature specification
- `docs/PRD.md` — product requirements document
- `docs/FEATURES.md` — phased build status (what's live vs. planned)
- `AGENTS.md` — developer/agent guide: conventions, patterns, pitfalls

## License

Proprietary — built for MIVA University.
