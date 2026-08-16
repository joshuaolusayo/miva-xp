# Multi-stage build for the MIVA CBT backend (used by docker-compose.prod.yml
# and Render). The backend is a yarn-workspace member and compiles `@shared/*`
# from source via tsconfig path aliases, so the build context is the repo
# root and both `backend/` and `shared/` are copied in.

FROM node:20-alpine AS build
WORKDIR /app

# Workspace manifests first — Yarn resolves the workspace graph before sources.
COPY package.json yarn.lock ./
COPY backend/package.json backend/package.json
COPY shared/package.json shared/package.json
COPY management-portal/package.json management-portal/package.json
COPY student-portal/package.json student-portal/package.json
RUN yarn install --frozen-lockfile --ignore-scripts

# Sources
COPY shared shared
COPY backend backend

# Prisma client is generated for the container platform, then compiled to dist.
RUN yarn workspace @miva-cbt/backend prisma:generate && yarn workspace @miva-cbt/backend build

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

# Compiled output + the full installed dependency tree (includes the generated
# Prisma client/engine, which must match the runtime platform, and the prisma
# CLI itself — needed below). The prisma/ dir ships too so `prisma migrate
# deploy` has the migration files to apply.
COPY --from=build /app/backend/dist ./dist
COPY --from=build /app/backend/package.json ./package.json
COPY --from=build /app/backend/prisma ./prisma
COPY --from=build /app/node_modules ./node_modules

EXPOSE 4001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://localhost:4001/api/v1/health/liveness || exit 1

# Run pending migrations against DATABASE_URL BEFORE the app starts taking
# traffic, every single deploy — not a separately-configured Render
# "Pre-Deploy Command" that's easy to forget/misconfigure (that's exactly
# what caused `relation "device_sessions"/"export_jobs" does not exist` in
# production: the schema had migrations on disk that were never applied to
# Neon). If `migrate deploy` fails, `&&` stops here and the container never
# starts serving — Render's health check then fails and the bad deploy never
# goes live, keeping whatever was previously running in place.
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy --schema=./prisma/schema.prisma && node dist/main.js"]
