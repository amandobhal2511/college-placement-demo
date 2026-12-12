# Deployment and operations

This runbook covers local development, traditional hosting and production on Vercel. Simulated resumes are for evaluation. Official recruitment requires a decision on durable private storage and operating policies.

## Local setup and operator commands

Install root/backend dependencies with the frozen-lock commands in [README.md](../README.md). From `backend/`, copy `.env.example` to ignored `.env` if absent and start local services with `docker compose up -d`. Configure URLs to match those local services before migrating. Never substitute production connections for missing local test infrastructure.

| Local setting | Purpose |
| --- | --- |
| `DATABASE_URL`, `REDIS_URL` | Local PostgreSQL and Redis connections |
| `JWT_SECRET` | Private random secret; production requires at least 32 characters |
| `FRONTEND_URL`, `PORT` | `http://localhost:5500`; API defaults to `8000` |
| `NODE_ENV` | `development` locally; `production` on the deployed host |
| `SIMULATE_RESUME_STORAGE` | `false` for private local PDFs, `true` to exercise simulation |
| `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Approved SMTP credentials/sender for actual email |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Optional custom SMTP; without a host, transport uses Gmail |
| `EMAIL_DELIVERY_ENABLED` | `true` enables queued mail and `false` pauses the queue. OTP and recovery mail use direct sends. |
| `EMAIL_TEST_CAPTURE` | Use `true` in development to capture mail without SMTP delivery. Production rejects `true`. |
| `RESUME_STORAGE_DIR` | Optional private path; default `backend/private/resumes/` |
| `TRUST_PROXY_HOPS` | `0` for direct local access; explicitly configure any deployed proxy chain |
| `ARCHIVE_AFTER_DAYS`, `RETENTION_REVIEW_DAYS` | `0` disables automatic archival/retention review |
| `REQUIRE_STUDENT_VERIFICATION` | Keep `false`; email verification remains mandatory |

Apply migrations, then import an operator-reviewed academic catalogue:

```powershell
# From backend/, using the configured local environment
pnpm migrate
pnpm import:academics .\catalogue.json
```

The catalogue import preserves existing records. Its JSON shape is:

```json
[
  {
    "name": "Example department",
    "courses": [
      { "name": "Example course", "degree_level": "Bachelor", "specializations": [] }
    ]
  }
]
```

Without catalogue entries, students cannot complete required profile selections. `backend/catalogue.json` is operator input excluded from Git and deployment.

Supply `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` and `ADMIN_SCOPE` securely in the operator environment, then run `pnpm provision:admin`. Passwords must be at least 12 characters and at most 72 bytes. Scope defaults to `assigned`; `all` is a placement manager. Provisioning refuses to overwrite an existing account. Never put staff passwords in Git or Vercel runtime settings.

Run `pnpm start` and, in another backend terminal, `pnpm frontend`. Open `http://localhost:5500/`. The API defaults to port 8000. The included frontend server serves the `frontend/` directory, maps root to the landing page and leaves the separate API connection to the browser and API CORS configuration. No frontend build is needed because the fictional sample PDF is included. VS Code Live Server or another generic static server may choose a different root, port or origin. Use the included launcher for a repeatable setup.

Match `FRONTEND_URL` exactly, including hostname and port. The browser derives the local API hostname from the page, so use one hostname consistently instead of alternating between `localhost` and `127.0.0.1`. If authentication fails, first verify both servers and the API's `/health`, then check the browser Network panel for the actual origin, CSP/CORS errors and status codes. Check local PostgreSQL and Redis service status separately because liveness does not probe either. A Redis 503 is retriable after the service recovers. Use captured email in development and consult its test-only output. See [developer debugging](DEVELOPER_GUIDE.md#testing-and-debugging).

Signup accepts valid email addresses from any provider. New-job email requires a verified email, complete eligible profile (including graduation year) and opportunity-email opt-in. Application-specific messages are independent of that preference.

## Vercel architecture and configuration

The existing source repository is [college-placement-demo](https://github.com/amandobhal2511/college-placement-demo); its evaluation origin is `https://college-placement-demo.vercel.app`. The configuration below is the repository contract. Before release, verify in the Vercel dashboard which commit and branch back the domain, the project preset and build settings, Production and Preview environment scope, scheduled cron, and the previous verified deployment. The repository cannot confirm the current dashboard values.

| Component | Responsibility |
| --- | --- |
| Vercel | Static `public/`, root Express `index.js`, same HTTPS origin |
| PostgreSQL / Supabase | Accounts, profiles, jobs, application snapshots and email outbox |
| Redis / Upstash | Expiring OTP/reset sessions, rate limits and shared mail budget |
| SMTP | Verification, recovery and recruitment email |
| Private disk on a traditional host | Real resume storage when simulation is disabled |

Vercel discards validated PDF uploads and provides clearly labelled fictional downloads to authorized users. Check `/public/config` for `simulateResumeStorage` and `maxResumeBytes`. It also returns the compatibility field `demo: false`.

Set runtime variables in Vercel's Production scope and use separate data and mail services for Preview. Keep operator credentials in a private local configuration. `.env.deployment.example` lists settings and placeholders.

| Variable | Normal Vercel value/purpose |
| --- | --- |
| `NODE_ENV` | `production` |
| `DEMO_MODE` (legacy only) | Remove it, or temporarily use literal `false`; every other value fails startup |
| `SIMULATE_RESUME_STORAGE` | `true`, required on Vercel |
| `FRONTEND_URL` | Exact deployed HTTPS origin |
| `DATABASE_URL` | Supabase transaction pooler, port **6543** |
| `REDIS_URL` | Upstash TLS **rediss://** TCP URL, not a REST URL or CLI command |
| `JWT_SECRET` | Private random value, at least 32 characters |
| `CRON_SECRET` | Private random value, at least 32 characters |
| `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Approved credentials and sender; Gmail uses an App Password |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Optional custom SMTP settings; otherwise Gmail |
| `EMAIL_DELIVERY_ENABLED`, `EMAIL_TEST_CAPTURE` | `true`, `false` respectively |
| `TRUST_PROXY_HOPS` | Confirm the trusted proxy hop count for the deployed chain. The template uses `1`. |
| `UNIVERSITY_NAME` | Email/display configuration; currently `Doon University` |
| `MAIL_DAILY_LIMIT` | Default `100`, allowed 1-500 shared UTC daily attempts, including OTPs |
| `REQUIRE_STUDENT_VERIFICATION` | `false`; no staff profile-approval screen exists |
| `ARCHIVE_AFTER_DAYS`, `RETENTION_REVIEW_DAYS` | `0` until approved operational policy |

Use Node 22, Express preset, repository root `.`, install/build commands from `vercel.json`, and no output-directory override. Both root/backend lockfiles and `backend/pnpm-workspace.yaml` are required. On Vercel, requests and authenticated cron handle background work.

`pnpm build` replaces only verified generated `public/`, copies frontend source and regenerates a deterministic fictional PDF. It never applies migrations. Dependencies, private environments, uploads, test results and backups must stay excluded from deployment uploads.

## Connections and additive migrations

Runtime PostgreSQL pooling is limited to one connection per Vercel instance. Remote TLS verifies chains and hostnames using the bundled public Supabase CA. Preserve [certificate guidance](../backend/certs/README.md); never use `rejectUnauthorized:false`. No browser Supabase credentials are needed.

Redis connections on Vercel are lazy and request-scoped, shared within one request and closed after response work. Static requests open no Redis socket. Connection/command waits are bounded. Ambiguous OTP consumption/writes are not replayed. Outages return sanitized 503/Retry-After responses and preserve fail-closed rate limiting; subsequent requests reconnect.

Run the migration helper only when a reviewed production migration or Data API permission repair is required. In an operator-only environment file, set `MIGRATION_DATABASE_URL` to the verified database's Session pooler on port **5432**. Use a fresh shell without inherited connection overrides.

```powershell
# From the repository root, with an approved target in this ignored operator file.
node --env-file=.env.production-operator.local backend/scripts/migrate-deployment.mjs
```

This helper applies additive Drizzle migrations, enables RLS and restricts Supabase `anon`/`authenticated` Data API roles because Express owns authorization. Role changes affect the public schema; use the intended dedicated portal database. Preserve all SQL/snapshots and legacy-baseline reconciliation.

The production audit on 6 December 2026 matched all six repository migrations and confirmed RLS and restricted Data API grants. The normal-only release requires no new migration. Preserve the workspace migration, which also introduced `auth_version` and `resume_kind`.

## Historical data

The workspace table, user tags, foreign keys, indexes and historical `resume_kind=sample` metadata remain unchanged. Tagged users cannot authenticate, refresh or recover access. Normal account/job/application filters exclude historical records and deliberately cross-linked applications from direct endpoints, lists, dashboards, previews and maintenance. Assigned staff and manager authorization still apply. Notes and history attributed to tagged actors remain hidden; normal document retention preserves quarantined notes.

Queued email is filtered before claiming: recipients must still be verified normal accounts with the same stored email address. Application/job links must resolve to accessible normal records, and application recipients must own the application. Missing, tagged, mismatched or unsupported-link messages remain untouched rather than being delivered, deleted or retried indefinitely. A later authorized operations review must resolve these retained rows. Normal welcome links and linkless messages are supported.

No workspace expiry or reset cleanup remains. Do not clear `demo_workspace_id` or delete historical records. Shared fictional academic entries can appear in selectors. Follow the catalogue safeguards below before any approved data cleanup.

`resume_kind=simulated` still validates and discards a multipart PDF; `uploaded` retains actual private storage. Historical `sample` metadata is never relabelled. The shared fictional PDF accurately explains discarded uploads. Private Supabase Storage is deferred.

## Authentication and email operations

Job sharing uses the current frontend URL. Copy and WhatsApp actions are available for published jobs with a future deadline. The WhatsApp link prefills the company, role, saved academic eligibility, IST deadline and job URL for the coordinator to send. Links copied on localhost are for local testing. For a placement group, share from the deployed portal.

A signed-out visitor to a job page carries only a validated UUID as the job query parameter through login, signup and email verification. On student sign-in, the browser builds the job URL from its own origin. Admin sign-in keeps its normal dashboard destination. The API still enforces job visibility, eligibility and deadlines.

Email OTPs are hashed and compared before atomic Redis consumption. Reset sessions use hashed keys and atomic consumption; account versions prevent stale competing resets. Password reset/logout-all increment that version and revoke refresh sessions transactionally. Access checks reload account state. Refresh tokens are hashed and rotated. Cookies remain HttpOnly, Secure in production and SameSite=Lax; credentialed mutations require a trusted origin. Login limits apply per account and IP; success clears the account failure budget.

OTP/recovery sends are awaited. Successful qualifying Vercel requests, including verification, await up to **two** outbox messages. Sends have a 12-second deadline. Failed delivery leaves the business change committed and queues backoff; six failed attempts mark a message failed. Daily quota exhaustion defers queued mail without exhausting retry attempts. SMTP acceptance does not establish inbox receipt.

`GET /internal/maintenance` is scheduled at `0 4 * * *` UTC in `vercel.json`, authenticated by `Authorization: Bearer <CRON_SECRET>`. Unauthorized requests return 401. Each invocation processes bounded recruitment batches and up to **three** emails. Maintenance currently runs before delivery, so its failure prevents that invocation's mail drain.

Daily scheduling and low-traffic request-driven delivery do not provide exact-time reminders or high-volume throughput. Notification traffic shares the OTP quota. Inactive-account and private-disk cleanup are not scheduled on Vercel. These limitations need an operational decision before university use. Provider limits can change; review [cron limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) and [function limits](https://vercel.com/docs/functions/limitations) before rollout.

The application caps Vercel PDFs at **4 MiB** and traditional-host PDFs at **5 MiB**. It validates MIME, size, PDF format, nonempty pages and encryption. Original stored resumes are never silently converted or deleted.

## Traditional hosting and recovery

Run `backend/server/server.js` behind one HTTPS origin serving frontend/API. Configure real SMTP, `EMAIL_DELIVERY_ENABLED=true`, `EMAIL_TEST_CAPTURE=false`, private database/Redis connections, a strong JWT secret, exact proxy trust, durable private resume storage and backups. Disable simulation only where persistent private storage exists. The continuous worker handles mail/lifecycle updates on traditional hosting; deadlines remain enforced immediately by the API.

For consistent backups, stop every API/worker process, set `BACKUP_OFFLINE_CONFIRMED=true`, then run `pnpm backup` from backend. `BACKUP_DIR` may override the destination and `PG_DUMP_PATH` may identify PostgreSQL client tools. Keep the database dump, resume directory and complete manifest together in encrypted, access-controlled storage. Restore into a clean database before restarting and verify records and documents.

Automatic archiving/retention review defaults to disabled. Removing documents or changing retention requires explicit authorized policy. Staff provisioning remains operator-only.

## Proposed university-owned hosting

The repository supports a traditional Node host. This layout is a candidate for university infrastructure and requires validation with university IT.

| Layer | Candidate operating arrangement |
| --- | --- |
| HTTPS and application | Run the application on a managed university Linux host. Use university DNS and terminate HTTPS at a reverse proxy such as Nginx. Serve frontend and API on one origin. Build with the locked dependencies and supervise the Node 22 process under a dedicated unprivileged service account. Configure trusted proxy hops for the actual forwarding chain. |
| Database and Redis | Restrict both to a private network or loopback. Use service credentials, verified TLS for remote hosts and separate development, test and production instances. Confirm backup, restore, monitoring and maintenance ownership. |
| Resume files | Use a durable, access-controlled private volume outside the web root. Size storage and backup together. Review retention and recovery before disabling simulation. |
| Email and background work | Configure university-approved SMTP, delivery monitoring and quotas. Use the traditional host's in-process workers and assign ownership for alerts and retries. Review scheduling and concurrency before running multiple instances. |
| Source and release | Use a private university-approved repository and least-privilege deploy access. A reviewed CI job or a controlled manual release over SSH can build and distribute the same pinned source. Keep secrets outside source and release artifacts. Identify the DB and application rollback procedures before rollout. |
| Operations | Agree on access approval, patching, monitoring, incident response and restore drills. Record recovery targets and rehearse local, staging and production verification separately. |

Reuse the existing Node entry, Express routes, static frontend, storage adapter, migration and backup commands, and scheduled workers. The new work is primarily host provisioning, private service connectivity, proxy, service supervision, and operating policy. Validate any changes to worker execution or storage integration separately. See the [traditional hosting diagram](diagrams/OPERATIONS.md#proposed-university-owned-deployment) and [adoption requirements](ROADMAP.md).

## Production catalogue and backup

The verified production import on 6 December 2026 left **25 academic units and 47 programmes**. This includes the 24 units and 46 programmes from the reviewed catalogue and the original fictional department and course. Existing normal profiles and one eligibility rule reference the fictional pair. Preserve both UUIDs and keep the entries active until those references are reviewed. Preserve historical snapshots when correcting current records.

For an approved catalogue change, inventory the target and resolve any aliases using that database's own UUIDs. Take a custom-format PostgreSQL backup of `public` and `drizzle` outside Git over verified TLS. Record its checksum. Rehearse restoration in a fresh isolated database that matches the source's PostgreSQL minor version. The December backup was verified on **17.12**. If the archive creates `public`, prepare the empty default schema only in the disposable restore target. Compare schema, migration ledger and data fingerprints before importing. Check roles and grants separately when the rehearsal skips ownership or grants.

After restore verification, supply the verified Session Pooler URL as `DATABASE_URL` in the private operator environment and run the importer from the repository root:

```powershell
pnpm --dir backend import:academics ./catalogue.json
```

The importer adds missing records by department name and programme name within its department. Existing names, degree levels and active flags are preserved. Check intended entries, original UUIDs, profile and eligibility references, snapshots and duplicate counts. A repeat import should leave catalogue rows unchanged.

## Verification

Run the isolated API and two browser suites described in [README.md](../README.md#verification). They cover authentication, eligibility, snapshots, private/simulated resumes and historical metadata, status transitions, delete/close behavior, historical-data quarantine, mail capture, cron authorization and Redis outage recovery. Run suites sequentially; Redis DB 15 is reserved.

- `VERIFY_BACKUP_RESTORE=1` enables disposable backup/restore. `TEST_POSTGRES_CONTAINER` selects the isolated container if its project name differs from the documented default.
- Leave `VERIFY_LOCAL_MIGRATION_SOURCE` **unset** for isolated checks. Any nonempty value, even `0`, enables a read-only comparison against `DATABASE_URL`; use it only with explicit authorization for the intended normal local database.
- Set `BROWSER_EXECUTABLE` when Chrome or Chromium is outside the standard Windows Chrome path. Screenshots go to ignored `test-results/`.
- CI installs frozen dependencies, builds, runs the suites sequentially and audits production dependencies. CI uses PostgreSQL 16 and disposable local Compose uses PostgreSQL 17.
- Backup/restore is optional in ordinary CI. A skipped comparison is not a passed verification.

The normal-only release verification at `0191921` recorded 49 passing automated tests, one optional local schema comparison skipped, two passing browser suites and a passing disposable restore test. On 6 December 2026, the public production health endpoint responded successfully and the configuration endpoint confirmed simulated storage with a 4 MiB limit. Use the dashboard to verify the deployment SHA, environment scopes and scheduled runs.

## Release and live verification

Use `main` for production and `development` for integration. Before an authorized release, check the exact diff, run frozen installs, build and test in isolation. Confirm Vercel tracks the expected production branch. Changes to runtime settings apply on a new deployment.

The optional `backend/scripts/export-source.mjs` produces an allowlisted copy under ignored `.local-test/` without history/private data. It is not needed to deploy this clean clone. Keep its allowlist aligned with repository documentation.

Rotate exposed credentials through a separately approved operator action. Keep private configuration, uploads and backups outside release artifacts.

For a separately authorized live check, use controlled addresses/fictional records:

- Check `/health` for process liveness and `/public/config` for upload settings. Verify service connectivity through the authorized workflow checks.
- Verify signup, OTP/resend, login/logout and password recovery; record mailbox receipt separately from SMTP acceptance.
- Check anonymous rejection at `/api/me`, student/staff permissions and application ownership.
- Provision staff privately, publish an eligible job and apply; reject damaged/oversized files and verify authorized, labelled sample downloads in simulation.
- Verify eligibility/opt-in announcement recipients, status mail, 409 deletion protection and separate closing.
- Inspect scheduled maintenance and outbox retries in logs. An authenticated manual call can change records and send email.
- Confirm retired demo entry is unavailable and tagged historical accounts/records remain inaccessible in an isolated test environment.

Do not enter passwords, OTPs or connection values into documentation, logs or chat.

## Rollback

For code rollback, select a previously verified deployment with valid credentials. Vercel Instant Rollback uses that deployment's saved configuration. If credentials have been revoked, rebuild the previous commit with the current valid settings and keep the retired `DEMO_MODE` absent or `false`. [Vercel rollback behavior](https://vercel.com/docs/instant-rollback)

Keep database recovery separate from code rollback. If catalogue data needs correction, stop further catalogue writes and compare the affected rows against the verified backup. Rehearse recovery in isolation and reconcile any later writes before changing the production database.
