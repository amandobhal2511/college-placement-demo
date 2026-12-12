# Developer guide

The portal connects students and placement staff. Learn enough HTML/CSS and JavaScript to follow a page, Express middleware to follow an HTTP request, and PostgreSQL transactions to understand why changes are grouped. [Architecture](ARCHITECTURE.md) explains how the specific tools fit this project.

## Reading order

1. Start with the [system overview](diagrams/SYSTEM.md#system-overview) and [master architecture](ARCHITECTURE.md). Compare local split origins with the same-origin production design.
2. Read [app.js](../backend/app.js) and its [traditional](../backend/server/server.js) and [Vercel](../index.js) entries. Then read the [API reference](API_REFERENCE.md) and locate auth and portal routes.
3. Pick a [feature flow](FEATURE_FLOWS.md) and follow the referenced middleware, controller and service. Locate the relevant tables in [Database](DATABASE.md).
4. Open the HTML and matching JS from the [codebase map](CODEBASE_MAP.md). Read the guard and shared browser helper that loads it.
5. Find the [related tests](CODEBASE_MAP.md#tests), then read [Change Impact](CHANGE_IMPACT.md) and [Security](SECURITY.md) before editing permissions, data or operators' workflows.
6. Read [Deployment](DEPLOYMENT.md) for environment and service ownership, and [Roadmap](ROADMAP.md) for pending requirements.

## Set up and run

Follow the [local setup runbook](DEPLOYMENT.md#local-setup-and-operator-commands). Use Node 22, pnpm 11.25.0 and Docker or approved equivalent local services. Install both packages with frozen lockfiles. Set up only local ignored backend config and captured mail, then migrate, import an approved catalogue and provision a disposable staff identity if the exercise needs one.

From the repository root, run `pnpm --dir backend start` and in another terminal `pnpm --dir backend frontend`. Open `http://localhost:5500/`, using the origin matched by `FRONTEND_URL`. Root and `/pages/index.html` serve the same landing. The backend defaults to 8000. See [development serving](DEPLOYMENT.md) for troubleshooting and why the dedicated frontend launcher is preferred.

## Trace real features

### Sign in from a shared job

1. Inspect [job.html](../frontend/pages/job.html) and its guard scripts. The protected guard calls `/api/me` through the credentialed [API client](../frontend/js/api.js) and may try refresh once.
2. On 401, a valid job UUID follows the visitor to login. Login posts to `/auth/login`. The [auth controller](../backend/controllers/authControllers.js) validates the account and issues cookies backed by `users` and `refresh_tokens`.
3. The client reconstructs job detail for a student. [Job controller](../backend/controllers/jobControllers.js) and [scope middleware](../backend/middlewares/adminScope.js) apply visibility and job rules. Review the [auth diagram](diagrams/AUTHENTICATION.md#protected-guest-and-shared-job-routing) and browser test.

### Save an application

1. The [apply script](../frontend/js/apply.js) reads profile and job data, restores draft answers, and builds `FormData`.
2. Follow `POST /api/jobs/:id/applications` in [portal routes](../backend/routes/portalRoutes.js). See owner/role checks, multipart middleware, then `submitApplication`.
3. Locate `jobs`, `job_eligibility`, `applications`, draft, history and mail in [Database](DATABASE.md). Follow the lock, eligibility recheck, snapshot construction, receipt and file compensation.
4. Read [application-form tests](../backend/tests/applicationForms.test.js) for wrong or stale data, irreversible snapshots, and upload rollback.

### Schedule an interview and deliver mail

1. In [review JS](../frontend/js/application.js), find the staff form submitting timezone-qualified values.
2. The [recruitment controller](../backend/controllers/recruitmentControllers.js) verifies stage and scoped record, writes interview, changes status where needed, and enqueues mail and audit.
3. [Worker](../backend/jobs/recruitmentWorker.js) claims an eligible outbox row and reserves a quota unit via [transport](../backend/services/mailTransport.js). Browser success means the record committed; it does not guarantee inbox receipt. [Mail event matrix](FEATURE_FLOWS.md#email-audit-and-maintenance)

## Make a change safely

- **Endpoint.** Locate the existing router and shared middleware. Validate input and authorization at the boundary; add narrowly scoped service/query logic. Use a transaction for dependent writes. Keep API contracts and error semantics consistent, add focused negative/positive tests, then update relevant docs.
- **Existing feature.** Trace every consumer and writer before changing data. Include scheduled work, direct IDs, historical scope, query filters, mails and browser state. Use [Change Impact](CHANGE_IMPACT.md) to detect secondary effects.
- **Page.** Follow the appropriate public, guest or protected pattern. Match role/script order, keyboard/mobile conventions and existing shared components. Test root and direct page links on split and same origin.
- **Schema.** Review existing migration history, constraints and shape. Use additive migrations after inspecting prior records. Exercise fresh and upgrade paths against disposable services. A schema edit alone does not migrate a database. [Database operations](DATABASE.md#connections-migrations-and-recovery)
- **Git and docs.** Check branch and working tree before editing. Use the selected branch, keep diff narrow, and preserve unrelated changes. Review diagrams and each affected reference in the same changeset as code. [Maintenance rules](../AGENTS.md#documentation-maintenance)

## Testing and debugging

[README verification](../README.md#verification) owns the disposable Compose and environment bootstrap. Start there in a clean shell. Point test variables to loopback disposable PostgreSQL and Redis DB 15, set an intentionally missing dotenv path, and run suites sequentially. The helpers create and drop uniquely named test databases and use capture rather than sending real emails. Never aim the suite at institutional data.

```powershell
# From the repository root after the isolated test bootstrap
pnpm build
pnpm --dir backend test
pnpm --dir backend test:e2e
pnpm --dir backend test:production
# Focused examples from inside backend with the same isolated configuration
node --test tests/otpCountdown.test.js
node --test --test-concurrency=1 tests/applicationForms.test.js
```

| Layer | How to use it |
| --- | --- |
| Unit and API integration | Node's test runner. `otpCountdown.test.js` uses a mock browser clock. The remaining API tests use real disposable data services and test helpers. Search `test(` in the [inventory](CODEBASE_MAP.md#tests). |
| Browser | Playwright drives real browser actions. End-to-end uses separate frontend/API ports. Production browser covers same-origin Express HTML, headers and public/guard paths, while `pnpm build` verifies generated public assets. CI runs all and pins the browser executable. |
| Optional checks | `VERIFY_BACKUP_RESTORE=1` enables disposable restore. Leave `VERIFY_LOCAL_MIGRATION_SOURCE` unset unless an explicit comparison against the intended local database is authorized. A skipped assertion is neither a failure nor verified. |
| Frontend debugging | Browser Console shows script/CSP issues. Network reveals correct origin/port, status, cache/cookie policy, and if an initial 401 led to refresh. Check page script order and role. Capture screenshots locally without real personal data. |
| API and database | Compare with [API reference](API_REFERENCE.md), then controller and test. Health is a liveness response. Check local host, TLS and migration ledger independently if persistent reads fail. Keep DSNs and query PII private. |
| Redis and email | Check loopback service/DB selection for tests. 429 is a rate limit, 503 from Redis is fail-closed. Review outbox pending/failed counts, attempt categories, quota, cron and delivery enablement. Never share OTPs or message contents. |
| Deployment | Confirm commit, Vercel preset/build and current env scope in authorized dashboard. Validate the built path and health separately from SMTP, Redis, or DB. See [production verification and rollback](DEPLOYMENT.md#release-and-live-verification). |

For visual documentation use the [diagram index](diagrams/README.md). Check rendering and links when changing Mermaid. Report the tests actually executed and any unverified environments.
