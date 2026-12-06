# College Placement Portal

A placement workflow application with a static browser frontend and an Express API. Students maintain profiles, find eligible opportunities and track applications; placement staff manage jobs and recruitment decisions.

The project is being evaluated for potential university adoption. It has **not** been officially adopted or approved. The current Vercel configuration supports demonstration and evaluation with simulated resume storage; official use requires the operational decisions below.

## Implemented functionality

- Generic-email registration, six-digit email OTP verification, login, password recovery, rotating refresh sessions, logout and logout-all. Staff accounts are provisioned by an operator.
- Academic profiles with roll number, student ID and graduation year; optional links and new-opportunity email preferences.
- Job search and eligibility using academic groups and eligible graduation years; saved jobs and application drafts.
- Job creation, preview, publication, closing, cancellation, completion, archiving and duplication.
- Validated PDF applications, configurable application questions, immutable submission snapshots and application history.
- Staff applicant filtering/review, CSV export, private notes, interviews with AM/PM entry and IST display, offers and joining outcomes.
- Normal-mode email verification/recovery and queued welcome, application, recruitment and reminder messages.
- Responsive student/staff dashboards, loading indicators, form feedback and confirmation dialogs.

Job deletion requires confirmation with the title and company. Cancel leaves the job unchanged. Jobs with applications return **409** and must be closed separately to preserve history. Rejected applications require an explicit reasoned reopening. Withdrawal preserves history and does not allow a second application to the same round. Publishing requires a future deadline; deadlines immediately block late submissions. Duplicating creates a draft without applicants, and completing recruitment requires final outcomes.

There is no Reports screen, Companies & Emails screen or in-app notification feed. Dashboard counts, CSV exports and application history remain available.

## Supported modes

| Mode | Authentication and email | Resumes |
| --- | --- | --- |
| Normal, traditional host | Real signup/OTP, recovery, staff provisioning and queued email | Private persistent PDFs, unless simulation is explicitly enabled |
| Normal, Vercel | Same authentication; bounded request-driven email and authenticated daily maintenance | PDF validation followed by discarding uploaded bytes; clearly labelled fictional downloads |
| Isolated demo | Signed temporary student/teacher workspace; signup/recovery and real email disabled | Supplied fictional PDF only; real uploads rejected |

Demo workspaces contain a fictional student, teacher, three jobs and a sample application. Role switching shares only that browser's workspace. Reset affects only its tagged records; access expires after 24 hours and cleanup occurs on a later demo entry. The allocation cap is 30 workspaces, with entry and mutation rate limits. Normal and demo private records are separately scoped; academic reference data is shared. Do not enter personal information into demo fields.

## Technology and architecture

Plain HTML, CSS and JavaScript; Node.js 22, Express 5, PostgreSQL through Drizzle's `node-postgres` integration, Redis, JWT, bcrypt and Nodemailer. pnpm 11.25.0 is the package manager.

```text
frontend/{pages,js,css,assets}       Browser screens and assets
backend/{routes,controllers,middlewares}
                                   API routing, validation and authorization
backend/{services,utils,jobs}       Workflows, integrations and maintenance
backend/{models,drizzle}            Schema and additive migration history
backend/{scripts,tests,certs,server} Operations, verification, TLS and local entry
docs/DEPLOYMENT.md                  Setup, modes, migrations and operations
index.js, vercel.json               Vercel entry and deployment contract
.github/workflows/verify.yml        CI verification
```

Both root and backend manifests/lockfiles are required. The root package supplies the Express deployment entry; backend dependencies supply the API and build tools.

## Local setup

Install Node 22, pnpm 11.25.0 and Docker Desktop, then run from the repository root:

```powershell
pnpm install --frozen-lockfile
pnpm --dir backend install --frozen-lockfile
cd backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d
```

Configure the ignored `backend/.env` for **local** PostgreSQL/Redis, a private JWT secret and the intended email mode. Use `FRONTEND_URL=http://localhost:5500`; normal mode needs an approved SMTP account for actual inbox delivery. See the [local setup and operator instructions](docs/DEPLOYMENT.md#local-setup-and-operator-commands) for configuration, academic catalogue and staff provisioning steps.

```powershell
# From backend/, after local configuration
pnpm migrate
pnpm start
```

In another terminal, run `pnpm --dir backend frontend` from the root and open `http://localhost:5500/pages/index.html`. The API uses port 8000. Match the hostname configured in `FRONTEND_URL`. No frontend build is needed locally.

## Build and deployment

```powershell
# From the repository root
pnpm build
```

The build regenerates the fictional sample PDF with fixed metadata and replaces only the verified generated `public/` directory before copying frontend assets. The sample PDF remains tracked because local/demo downloads use it without a build. A symlink or junction at `public/` is rejected.

Vercel serves frontend and API on one HTTPS origin. PostgreSQL, Redis and SMTP remain server-side integrations. Root `index.js` starts no recurring worker; `backend/server/server.js` is the local/traditional-host entry. See [deployment and operations](docs/DEPLOYMENT.md) before changing modes or publishing.

## Verification

Use the separate disposable services below, never a normal or hosted database. Tests create temporary databases, reserve Redis DB 15 and capture mail; run suites sequentially.

```powershell
cd backend
docker compose -p college-portal-test -f docker-compose.test.yml up -d --wait
$env:TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55432/postgres'
$env:TEST_REDIS_URL='redis://127.0.0.1:56379/15'
pnpm test
pnpm test:e2e
pnpm test:production
pnpm test:demo
```

Browser tests use installed Chrome or `BROWSER_EXECUTABLE`. Screenshots are ignored under `test-results/`. Optional backup/restore and schema-comparison checks, CI differences and historical results are in the [verification section](docs/DEPLOYMENT.md#verification).

## Adoption decisions still pending

Current demonstration support is not operational approval for official recruitment. Before university use, agree on durable resume storage, email capacity and delivery monitoring, worker scheduling, backup/recovery ownership, retention and access policies, academic catalogue governance and deployment capacity.

Email verification is currently sufficient; keep staff-record verification disabled because no approval screen exists. Demo reference courses may appear in the shared catalogue. Automatic archive and retention-review periods default to disabled. Vercel simulation does not retain real resumes, and low-traffic email delivery/reminders are best effort.

Institutional identity integration, staff record-approval workflows or other university-specific enhancements require separate requirements and approval; they are not implemented or promised by this cleanup.

For contribution and security rules, see [AGENTS.md](AGENTS.md).
