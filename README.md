# College Job Portal

A placement workflow built with plain HTML/CSS/JavaScript, Express, PostgreSQL/Drizzle and Redis. The deployment target is now a **portfolio demo**, not a live university recruitment service.

## Normal portfolio mode

The Vercel deployment also supports the original authentication and recruitment workflows with real SMTP email. Resume storage is simulated rather than persistent. Use fictional profile information for this portfolio; it is not official university recruitment. Mode and storage settings come from `/public/config`; no frontend redesign is required.

## Optional isolated demo

- Enter as a student or teacher without registering or providing an email address.
- Each browser receives an isolated workspace containing a fictional student, placement officer, three jobs and one sample application. Switching roles shares only that browser's workspace.
- Explore job search, academic/graduation-year eligibility, saved jobs, drafts, applications, teacher review, private notes, interviews, decisions and dashboard totals.
- Use the supplied fictional PDF. Real file uploads are rejected by the API; no personal resume is stored. The UI never pretends a real upload succeeded.
- Emails, signup, password recovery and background workers are disabled. Decisions remain visible in application history.
- Reset restores your own sample records after confirmation. Workspaces expire after 24 hours; expired records are cleaned on a later demo entry. No exact timed deletion is promised.
- The allocation cap is 30 workspaces. Entry is limited to 30 requests/IP/hour; mutations are limited to 100/workspace/24 hours. At capacity, visitors receive a clear retry message. These are application limits, not a guarantee against provider quota exhaustion.

Normal and demo accounts can coexist in the portfolio database; authenticated reads and mutations enforce their separate scopes. Demo reset removes only tagged workspace data. Do not enter personal information into demo text fields.

## Implemented workflows

Students have academic profiles, job filtering, graduation-year eligibility, saved opportunities, text drafts, immutable submission snapshots and application history. Teachers can create, preview, publish, close, cancel, complete, archive and duplicate jobs; filter/review applicants; update valid statuses individually or in bulk; export CSV; add private notes; schedule interviews using AM/PM; and record offers/joining.

Deleting a job requires confirmation showing its title/company. Cancel leaves it unchanged. A job without applications can be deleted; a job with applications returns **409** and offers a separate **Close Job** action. Rejected applications require a reasoned reopening; normal status controls cannot silently undo a final decision. Eligibility always includes configured graduation years as well as academic groups.

The UI includes responsive dashboards, loading indicators, visible feedback, empty states and styled confirmations. Reports, Companies & Emails and an in-app notification feed are not offered.

## Hosting layout

| Component | Intended host |
| --- | --- |
| Static frontend, Express API and fictional sample PDF | Vercel Hobby, one HTTPS origin |
| Demo users, profiles, jobs and application history | New Supabase PostgreSQL project |
| Rate-limit counters | Upstash Redis over TLS |
| Clean source, lockfiles and verification workflow | GitHub |

No S3, paid file storage or SMTP account is required for demo mode. Provider free-tier availability and quotas still apply. See [DEPLOYMENT.md](DEPLOYMENT.md) for configuration and connection steps. Nothing in this repository automatically purchases a plan.

## Install and build

Use Node.js 22 and pnpm 11.25.0. From the repository root:

```powershell
pnpm install --frozen-lockfile
pnpm --dir backend install --frozen-lockfile
pnpm build
```

The build generates `frontend/assets/sample-resume.pdf` and copies only frontend assets into ignored `public/`. `index.js` is the Vercel Express entry point; it starts no recurring worker. `backend/server/server.js` remains the local/long-running entry point.

For a local demo, use disposable local services. Set `DEMO_MODE=true`, `NODE_ENV=development`, `FRONTEND_URL=http://localhost:5500`, `EMAIL_DELIVERY_ENABLED=false`, `DATABASE_URL`, `REDIS_URL` and `JWT_SECRET` in a private environment file. Apply migrations, run the backend on port 8000 and run `pnpm --dir backend frontend` in another terminal. Do not import private development records into the portfolio database.

## Tests

Tests create disposable local databases, use Redis DB 15 and capture mail. They must run sequentially.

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

Optional checks: `VERIFY_BACKUP_RESTORE=1` tests a disposable backup/restore; `VERIFY_LOCAL_MIGRATION_SOURCE=1` compares the normal local schema read-only. Browser tests use installed Chrome or `BROWSER_EXECUTABLE`. Screenshots are in ignored `test-results/`.

## Existing normal mode

Set `DEMO_MODE=false` and `SIMULATE_RESUME_STORAGE=true` on Vercel for real generic-email signup/OTP, recovery, secure role-based sessions, profiles, jobs and applications. PDFs are validated then discarded; authorized previews show a labeled fictional sample. Existing Gmail SMTP sends real mail, with bounded request delivery and authenticated daily retries. Set only `DEMO_MODE=true` and redeploy to use the isolated demo. Traditional hosting can retain private PDF storage. See [deployment configuration](DEPLOYMENT.md) and [normal-mode operations](docs/REAL_MODE.md). No university-domain gate has been reintroduced.

## Repository map

- `frontend/pages`, `frontend/js`, `frontend/css`, `frontend/assets`: browser screens and assets.
- `backend/routes`, `controllers`, `middlewares`, `services`: API behavior, authorization and integrations.
- `backend/models`, `backend/drizzle`: schema and migrations.
- `backend/scripts`, `backend/tests`: operations, clean export and verification.
- `vercel.json`, `index.js`, `.github/workflows/verify.yml`: deployment and CI.

See [PRODUCT_VISION.md](PRODUCT_VISION.md) for current scope and [MVP_HANDOFF.md](MVP_HANDOFF.md) for implementation and verification details.
