# College Placement Portal

A placement workflow application with a static browser frontend and an Express API. Students maintain profiles, find eligible opportunities and track applications; placement staff manage jobs and recruitment decisions.

The project is being evaluated for potential university adoption. It has **not** been officially adopted or approved. The current Vercel configuration supports demonstration and evaluation with simulated resume storage; official use requires the operational decisions below.

## Developer knowledge base

| Start with | What it covers |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) and [diagram index](docs/diagrams/README.md) | System boundaries, request flows, security, deployment and technology dependencies |
| [Developer guide](docs/DEVELOPER_GUIDE.md) and [codebase map](docs/CODEBASE_MAP.md) | Setup, testing, debugging, and where to find and trace a feature |
| [Feature flows](docs/FEATURE_FLOWS.md) and [API reference](docs/API_REFERENCE.md) | How student, staff and background actions work and what endpoints return |
| [Database](docs/DATABASE.md) and [security](docs/SECURITY.md) | Table relationships, history, permissions, authentication and data handling |
| [Deployment](docs/DEPLOYMENT.md) | Local services, current Vercel configuration, backups, releases and future university hosting |
| [Change impact](docs/CHANGE_IMPACT.md) and [roadmap](docs/ROADMAP.md) | What to review when changing a feature and which university requirements are pending |
| [Project instructions](AGENTS.md#documentation-maintenance) | Development constraints and the documentation maintenance checklist |

## Implemented functionality

- Generic-email registration, six-digit email OTP verification, login, password recovery, rotating refresh sessions, logout and logout-all. Staff accounts are provisioned by an operator.
- Academic profiles with roll number, student ID and graduation year; optional links and new-opportunity email preferences.
- Job search and eligibility using academic groups and eligible graduation years; saved jobs and application drafts.
- Job creation, preview, publication, closing, cancellation, completion, archiving and duplication.
- Staff can copy an open job's link or share it through WhatsApp. The portal carries the destination through login, signup and email verification so students return to the job after sign-in.
- Validated PDF applications, configurable application questions, immutable submission snapshots and application history.
- Staff applicant filtering/review, CSV export, private notes, interviews with AM/PM entry and IST display, offers and joining outcomes.
- Email verification/recovery and queued welcome, application, recruitment and reminder messages.
- Responsive student/staff dashboards, loading indicators, form feedback and confirmation dialogs.

Job deletion requires confirmation with the title and company. Cancel leaves the job unchanged. Jobs with applications return **409**. Use **Close Job** to stop new applications and preserve history. Rejected applications require an explicit reasoned reopening. Withdrawal preserves history and does not allow a second application to the same round. Publishing requires a future deadline; deadlines immediately block late submissions. Duplicating creates a draft without applicants, and completing recruitment requires final outcomes.

There is no Reports screen, Companies & Emails screen or in-app notification feed. Dashboard counts, CSV exports and application history remain available.

## Hosting and resume storage

The application has one normal product mode. Registration, verified accounts and staff authorization apply on every host.

| Hosting | Authentication and email | Resumes |
| --- | --- | --- |
| Traditional/local | Signup/OTP, recovery, staff provisioning and queued email | Private persistent PDFs unless simulation is explicitly enabled |
| Vercel | Same authentication; bounded request-driven email and authenticated daily maintenance | Validated PDFs are discarded; authorized downloads are clearly labelled fictional |

`SIMULATE_RESUME_STORAGE` is independent of hosting configuration and must remain `true` on Vercel. Private Supabase Storage is deferred.

Historical workspace records remain isolated from sign-in and recruitment workflows. Shared fictional catalogue entries can still appear in selectors because existing records reference them.

`DEMO_MODE` is retired: absent or literal `false` is accepted; `true`, empty and other values fail startup clearly. `/public/config` temporarily retains `demo: false` for compatibility alongside `simulateResumeStorage` and `maxResumeBytes`.

## Technology and architecture

Plain HTML, CSS and JavaScript; Node.js 22, Express 5, PostgreSQL through Drizzle's `node-postgres` integration, Redis, JWT, bcrypt and Nodemailer. pnpm 11.25.0 is the package manager.

```text
frontend/{pages,js,css,assets}       Browser screens and assets
backend/{routes,controllers,middlewares}
                                   API routing, validation and authorization
backend/{services,utils,jobs}       Workflows, integrations and maintenance
backend/{models,drizzle}            Schema and additive migration history
backend/{scripts,tests,certs,server} Operations, verification, TLS and local entry
docs/DEPLOYMENT.md                  Setup, hosting, migrations and operations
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

Configure the ignored `backend/.env` for **local** PostgreSQL and Redis, a private JWT secret and `FRONTEND_URL=http://localhost:5500`. Use `EMAIL_TEST_CAPTURE=true` in development to prevent real email delivery. See the [local setup and operator instructions](docs/DEPLOYMENT.md#local-setup-and-operator-commands) for catalogue import and staff provisioning.

```powershell
# From backend/, after local configuration
pnpm migrate
pnpm start
```

In another terminal, run `pnpm --dir backend frontend` from the root and open `http://localhost:5500/`. The API uses port 8000. Match the hostname configured in `FRONTEND_URL`. No frontend build is needed locally.

Local and production landing pages use the same static showcase in `frontend/assets/placements/showcase.json`. The department figures are illustrative. Keep original materials and artwork awaiting publication clearance outside `frontend/`.

## Build and deployment

```powershell
# From the repository root
pnpm build
```

The build regenerates the fictional sample PDF with fixed metadata and replaces only the verified generated `public/` directory before copying frontend assets. The sample PDF remains tracked because local simulated downloads use it without a build. A symlink or junction at `public/` is rejected.

Vercel serves frontend and API on one HTTPS origin. PostgreSQL, Redis and SMTP remain server-side integrations. Root `index.js` starts no recurring worker; `backend/server/server.js` is the local/traditional-host entry. See [deployment and operations](docs/DEPLOYMENT.md) before changing hosting configuration or publishing.

## Verification

Run these commands from the repository root in a fresh PowerShell session without production connection or SMTP settings. The suites use disposable loopback PostgreSQL and Redis, reserve Redis DB 15 and capture mail where exercised. Run them sequentially.

```powershell
cd backend
docker compose --env-file .env.example -p college-portal-test -f docker-compose.test.yml up -d --wait
$env:DOTENV_CONFIG_PATH = Join-Path (Get-Location) '../.local-test/no-env-for-tests'
# This intentionally nonexistent path prevents loading your normal .env.
Remove-Item Env:VERIFY_LOCAL_MIGRATION_SOURCE,Env:DEMO_MODE,Env:VERCEL -ErrorAction SilentlyContinue
$env:SIMULATE_RESUME_STORAGE='false'
$env:TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55432/postgres'
$env:TEST_REDIS_URL='redis://127.0.0.1:56379/15'
pnpm test
pnpm test:e2e
pnpm test:production
# When finished, remove only the disposable test services.
docker compose --env-file .env.example -p college-portal-test -f docker-compose.test.yml down
```

The production browser suite defaults to Chrome at its standard Windows path. Set `BROWSER_EXECUTABLE` to an installed Chrome or Chromium executable when using a different path or OS. Screenshots are ignored under `test-results/`. Optional backup/restore and schema-comparison checks, CI differences and historical results are in the [verification section](docs/DEPLOYMENT.md#verification).

## Adoption decisions still pending

Current demonstration support is not operational approval for official recruitment. Before university use, agree on durable resume storage, email capacity and delivery monitoring, worker scheduling, backup/recovery ownership, retention and access policies, academic catalogue governance and deployment capacity.

Email verification is currently sufficient; keep staff-record verification disabled because no approval screen exists. Historical fictional reference courses may appear in the shared catalogue. Automatic archive and retention-review periods default to disabled. Vercel simulation does not retain real resumes, and low-traffic email delivery/reminders are best effort.

Institutional identity integration, staff record-approval workflows or other university-specific enhancements require separate requirements and approval; they are not implemented or promised by this cleanup.

For contribution and security rules, see [AGENTS.md](AGENTS.md).
