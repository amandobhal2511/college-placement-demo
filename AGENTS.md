# AGENTS.md

## Project overview

College Job Portal is a static browser frontend backed by an Express API. The backend uses PostgreSQL through Drizzle ORM and Redis for OTPs, reset sessions, and rate-limit counters. Email is sent with Nodemailer.

Implemented APIs cover authentication, profiles and academics, jobs and eligibility, applications and private resumes, saved jobs and drafts, interviews and outcomes, background email delivery, audit records and dashboard totals. Dedicated reports and Companies & Emails screens/APIs have been removed. Student and staff dashboards use persisted API data. Current pilot signup accepts email addresses from any provider and requires OTP verification; do not reintroduce a university-domain gate. The notifications table is legacy schema, not an implemented in-app feed.

See README.md, PRODUCT_VISION.md and MVP_HANDOFF.md for the current feature and operational documentation.

## Technology and structure

- `frontend/pages/` — static HTML screens.
- `frontend/js/` — browser behavior and API client.
- `frontend/css/`, `frontend/assets/` — styles and static assets.
- `backend/server/` — server entry point.
- `backend/app.js` — Express app, CORS, parsers, routes, and error handler.
- `backend/routes/`, `backend/controllers/`, `backend/middlewares/` — API routing, request handling, validation, authentication, and rate limiting.
- `backend/models/` — Drizzle schema and database connection.
- `backend/drizzle/` — SQL migrations and snapshots.
- `backend/services/` — email and refresh-token services.
- `backend/utils/` — JWT, Redis, OTP, and password-reset helpers.
- `backend/jobs/` — scheduled cleanup jobs.
- `backend/docker-compose.yml` — local PostgreSQL and Redis services.

The frontend is plain HTML, CSS, and JavaScript. The backend is JavaScript ES modules on Express 5 with Drizzle ORM, PostgreSQL, Redis, JWT, bcrypt, and Nodemailer.

## Database conventions

- Define PostgreSQL tables and constraints in `backend/models/schema.js`.
- Keep generated SQL migrations in `backend/drizzle/`; do not treat schema edits as applied migrations.
- Table and column names generally use `snake_case`; JavaScript variables and functions use `camelCase`.
- Use UUID primary keys, explicit foreign keys, and database constraints for uniqueness and required relationships.
- Preserve existing delete behavior (`cascade`, `restrict`, or `set null`) when changing relationships.
- Schema tables for jobs and student features do not imply that corresponding API endpoints exist.

## Authentication and security

- Signup accepts valid email addresses from any provider and creates an unverified `user`; email verification uses a six-digit OTP stored hashed in Redis. Normalize emails before lookup/storage. Only operator provisioning creates staff accounts.
- Passwords are hashed with bcrypt. Login requires a verified email and issues a short-lived JWT access token and a rotating refresh token whose hash is stored in PostgreSQL.
- Protected API handlers must use `authenticateUser`; role-restricted handlers must also use `authorizeRole`. Preserve `loadAccount`, staff job/application scope checks and manager-only operations. Frontend guards are not authorization.
- Password reset uses a hashed OTP and a short-lived Redis reset session, then revokes refresh tokens after a successful password change.
- Keep secrets and credentials out of source, documentation, logs, and responses. Read configuration from environment variables; never commit `.env` values.
- Validate and normalize user input at the server boundary. Preserve rate limits on authentication and OTP endpoints.
- For production, serve over HTTPS and set authentication cookies `Secure`, `HttpOnly`, and with an appropriate `SameSite` policy. Restrict credentialed CORS to trusted origins.
- Avoid exposing access or reset tokens to browser JavaScript or persistent browser storage. Treat XSS and CSRF protections as part of authentication design.
- Do not rely on local storage, client-side role checks, or hidden pages to protect data or actions.

## Coding conventions

- Use ES module `import`/`export` syntax in the backend.
- Keep route declarations, controllers, middleware, persistence, and service integrations in their existing folders.
- Follow the established separation: routes compose middleware and controllers; controllers coordinate requests; services and utilities handle reusable operations.
- Match existing JavaScript naming conventions and keep database identifiers consistent with the schema.
- Do not add API behavior to mock-backed pages without implementing and protecting the corresponding backend endpoints.

## Setup and commands

Run commands from the indicated directory:

- Install backend dependencies: `cd backend; pnpm install`
- Start local PostgreSQL and Redis: `cd backend; docker compose up -d`
- Apply migrations: `cd backend; pnpm migrate`
- Start the backend: `cd backend; pnpm start`
- Start the included frontend server: `cd backend; pnpm frontend`
- Import academics: `cd backend; pnpm import:academics <catalogue.json>`
- Provision staff using environment-supplied credentials: `cd backend; pnpm provision:admin`
- Serve `frontend/` with the included server or another static server on port 5500. Use the origin configured in `FRONTEND_URL`; without that setting, localhost and 127.0.0.1 on port 5500 are trusted. The local frontend targets API port 8000 on its own hostname; production uses the same origin as the frontend.

Configure the required database, JWT, Redis, and SMTP environment variables locally. Do not put their values in this file.

Run `pnpm test`, `pnpm test:e2e` and `pnpm test:production` from `backend/`. Use the isolated Docker services and TEST_DATABASE_URL/TEST_REDIS_URL settings documented in README.md; tests must never mutate normal user data or send real mail. Run suites sequentially because Redis DB 15 is reserved for their use. The full optional checks use VERIFY_BACKUP_RESTORE=1 and a read-only VERIFY_LOCAL_MIGRATION_SOURCE=1 comparison.

Preserve original application/profile/job snapshots, terminal status rules and 409 deletion protection. Keep automatic archiving and retention periods disabled unless explicitly configured. No participation checkbox is required to apply. New-job email preference does not control application-specific messages. Production serves the frontend and API on one HTTPS origin; trusted proxy hops require explicit configuration.


## Portfolio demo deployment

The current public deployment target is a free portfolio demo on Vercel with a separate Supabase database and Upstash Redis. `DEMO_MODE=true` disables signup/recovery, real uploads, all email delivery and periodic workers. Signed workspace cookies allow student/teacher switching in an isolated 24-hour workspace. Do not replace this with shared unrestricted demo credentials.

Demo applications use `resume_kind=sample` and the fictional PDF. Normal mode and existing private resumes are preserved. Workspace reset/cleanup may target only tagged demo records; normal and demo accounts coexist in the portfolio database, with scope checks on authentication, queries and maintenance. No university-domain gate is allowed in normal mode.

Run `pnpm build` at the root and `pnpm test:demo` from `backend/` in addition to existing suites. `backend/scripts/migrate-demo.mjs` requires an explicitly configured dedicated migration URL and restricts Supabase Data API access. Never run it on the normal user database.

The original Git history contains a tracked environment file and dependency files. Publish only the clean source export produced by `backend/scripts/export-demo.mjs`, using the existing clean private college-placement-demo repository. Do not copy original history or force-push the existing repository. Connection values belong in ignored `.env.demo.local` or provider settings.

Normal mode is supported on Vercel only with SIMULATE_RESUME_STORAGE=true. Preserve actual SMTP/OTP, secure sessions, request-driven outbox delivery, authenticated daily cron and the shared mail quota. Uploaded PDFs are validated then discarded; simulated downloads must be clearly labeled fictional. Use migrate-deployment.mjs with explicit session-pooler MIGRATION_DATABASE_URL for additive upgrades in either mode. Never disable TLS certificate verification. No frontend redesign is part of this deployment work.
