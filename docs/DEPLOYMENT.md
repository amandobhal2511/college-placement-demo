# Deployment and operations

This runbook covers the existing normal and isolated-demo modes. University adoption remains subject to operational review; simulated resume storage is for evaluation, not real document retention.

## Local setup and operator commands

Install root/backend dependencies with the frozen-lock commands in [README.md](../README.md). From `backend/`, copy `.env.example` to ignored `.env` if absent and start local services with `docker compose up -d`. Configure URLs to match those local services before migrating. Never substitute production connections for missing local test infrastructure.

| Local setting | Purpose |
| --- | --- |
| `DATABASE_URL`, `REDIS_URL` | Local PostgreSQL and Redis connections |
| `JWT_SECRET` | Private random secret; production requires at least 32 characters |
| `FRONTEND_URL`, `PORT` | `http://localhost:5500`; API defaults to `8000` |
| `NODE_ENV`, `DEMO_MODE` | `development`; `false` for normal mode |
| `SIMULATE_RESUME_STORAGE` | `false` for private local PDFs, `true` to exercise simulation |
| `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Approved SMTP credentials/sender for actual email |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Optional custom SMTP; without a host, transport uses Gmail |
| `EMAIL_DELIVERY_ENABLED` | `true` enables queued mail, `false` pauses it; in development, omission uses SMTP configuration |
| `EMAIL_TEST_CAPTURE` | Non-production test capture only; captured OTPs do not reach an inbox |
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

Without catalogue entries, students cannot complete required profile selections. `backend/catalogue.json` is operator input excluded from Git/deployment. Shared demo catalogue entries are fictional and should not be mistaken for approved university academics.

Supply `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` and `ADMIN_SCOPE` securely in the operator environment, then run `pnpm provision:admin`. Passwords must be at least 12 characters and at most 72 bytes. Scope defaults to `assigned`; `all` is a placement manager. Provisioning refuses to overwrite an existing account. Never put staff passwords in Git or Vercel runtime settings.

Run `pnpm start` and, in another backend terminal, `pnpm frontend`. Open `http://localhost:5500/pages/index.html`; the API uses port 8000. Match `FRONTEND_URL` exactly, including hostname. Local development needs no frontend build because the fictional sample PDF is included.

There is no domain allowlist or job-mail audience override: old `STUDENT_EMAIL_DOMAINS` and `JOB_EMAIL_AUDIENCE` settings are unused. New-job email requires a verified email, complete eligible profile (including graduation year) and opportunity-email opt-in. Application-specific messages are independent of that preference.

## Vercel architecture and configuration

The existing source repository is [college-placement-demo](https://github.com/amandobhal2511/college-placement-demo); its evaluation origin is `https://college-placement-demo.vercel.app`. Reuse the intended provider projects. This cleanup does not change dashboard settings, credentials or subscriptions.

| Component | Responsibility |
| --- | --- |
| Vercel | Static `public/`, root Express `index.js`, same HTTPS origin |
| PostgreSQL / Supabase | Accounts, profiles, jobs, application snapshots and email outbox |
| Redis / Upstash | Expiring OTP/reset sessions, rate limits and shared mail budget |
| SMTP | Real verification/recovery and recruitment mail in normal mode |
| Private disk on a traditional host | Real resume storage when simulation is disabled |

Vercel normal mode does not persist uploaded PDFs. Validated bytes are discarded; authorized sample downloads are clearly labelled fictional. Mode/storage information comes from `/public/config`. Demo mode never accepts a real upload or sends mail.

Set variables server-side, using provider settings or ignored `.env.demo.local`; never expose secrets through frontend-prefixed variables. `.env.demo.example` lists safe names/placeholders.

| Variable | Normal Vercel value/purpose |
| --- | --- |
| `NODE_ENV` | `production` |
| `DEMO_MODE` | `false` |
| `SIMULATE_RESUME_STORAGE` | `true`, required on Vercel |
| `FRONTEND_URL` | Exact deployed HTTPS origin |
| `DATABASE_URL` | Supabase transaction pooler, port **6543** |
| `REDIS_URL` | Upstash TLS **rediss://** TCP URL, not a REST URL or CLI command |
| `JWT_SECRET` | Private random value, at least 32 characters |
| `CRON_SECRET` | Private random value, at least 32 characters |
| `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Approved credentials and sender; Gmail uses an App Password |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | Optional custom SMTP settings; otherwise Gmail |
| `EMAIL_DELIVERY_ENABLED`, `EMAIL_TEST_CAPTURE` | `true`, `false` respectively |
| `TRUST_PROXY_HOPS` | `1` for the existing configured Vercel proxy |
| `UNIVERSITY_NAME` | Email/display configuration; currently `Doon University` |
| `MAIL_DAILY_LIMIT` | Default `100`, allowed 1-500 shared UTC daily attempts, including OTPs |
| `REQUIRE_STUDENT_VERIFICATION` | `false`; no staff profile-approval screen exists |
| `ARCHIVE_AFTER_DAYS`, `RETENTION_REVIEW_DAYS` | `0` until approved operational policy |

Use Node 22, Express preset, repository root `.`, install/build commands from `vercel.json`, and no output-directory override. Both root/backend lockfiles and `backend/pnpm-workspace.yaml` are required. Root `index.js` does not start timers; normal serverless mode uses requests and authenticated cron instead.

`pnpm build` replaces only verified generated `public/`, copies frontend source and regenerates a deterministic fictional PDF. It never applies migrations. Dependencies, private environments, uploads, test results and backups must stay excluded from deployment uploads.

## Connections and additive migrations

Runtime PostgreSQL pooling is limited to one connection per Vercel instance. Remote TLS verifies chains and hostnames using the bundled public Supabase CA. Preserve [certificate guidance](../backend/certs/README.md); never use `rejectUnauthorized:false`. No browser Supabase credentials are needed.

Redis connections on Vercel are lazy and request-scoped, shared within one request and closed after response work. Static requests open no Redis socket. Connection/command waits are bounded. Ambiguous OTP consumption/writes are not replayed. Outages return sanitized 503/Retry-After responses and preserve fail-closed rate limiting; subsequent requests reconnect.

Set `MIGRATION_DATABASE_URL` **on the operator machine only** to the same database's Session pooler, port **5432**. Do not run migration locks through transaction pooling.

```powershell
# From root, after reviewing the intended target and private configuration
node --env-file=.env.demo.local backend/scripts/migrate-deployment.mjs
```

This helper applies additive Drizzle migrations, enables RLS and restricts Supabase `anon`/`authenticated` Data API roles because Express owns authorization. Role changes affect the public schema; use the intended dedicated portal database. Preserve all SQL/snapshots and legacy-baseline reconciliation.

`migrate-demo.mjs` is separately guarded for an empty demo-only database and refuses normal accounts/unrelated schemas. It is not a substitute for the normal helper. The existing workspace migration adds workspace/auth-version/resume-kind fields; simulation uses that existing column. Cleanup introduces no schema migration.

## Isolated demo mode

Set `DEMO_MODE=true` and redeploy; normal baseline settings may remain. Guards suppress queue creation and SMTP even when delivery is enabled. Normal signup/login/recovery are unavailable; signed HttpOnly workspace cookies allow student/teacher switching without shared passwords.

Each workspace has a fictional student, assigned-scope teacher, three jobs and a sample application. Allocation/reset is serialized with a PostgreSQL advisory lock. Access lasts 24 hours; later entry cleans expired tagged records. Reset affects only the signed caller's workspace. Cap: 30 workspaces; entry: 30/IP/hour; writes: 100/workspace/24 hours. These limits do not guarantee provider quota availability.

Applications use `resume_kind=sample` and JSON `use_sample_resume: true`; multipart uploads are rejected. Normal Vercel simulation uses `resume_kind=simulated`. Both serve only the authorized fictional sample. Traditional uploaded resumes and original snapshots retain their separate behavior.

Switching back to `DEMO_MODE=false` excludes demo private records without deleting normal accounts. Catalogue references are shared and can contain clearly named fictional demo courses. No periodic worker runs in demo mode; query/submission checks still enforce deadlines.

## Authentication and email operations

Email OTPs are hashed and compared before atomic Redis consumption. Reset sessions use hashed keys and atomic consumption; account versions prevent stale competing resets. Password reset/logout-all increment that version and revoke refresh sessions transactionally. Access checks reload account state. Refresh tokens are hashed and rotated. Cookies remain HttpOnly, Secure in production and SameSite=Lax; credentialed mutations require a trusted origin. Login limits apply per account and IP; success clears the account failure budget.

OTP/recovery sends are awaited. Successful qualifying Vercel requests, including verification, await up to **two** outbox messages. Sends have a 12-second deadline. Failed delivery leaves the business change committed and queues backoff; six failed attempts mark a message failed. Daily quota exhaustion defers queued mail without exhausting retry attempts. SMTP acceptance does not establish inbox receipt.

`GET /internal/maintenance` is scheduled at `0 4 * * *` UTC in `vercel.json`, authenticated by `Authorization: Bearer <CRON_SECRET>`. Unauthorized requests return 401; demo mode skips work. Each invocation processes bounded recruitment batches and up to **three** emails. Maintenance currently runs before delivery, so its failure prevents that invocation's mail drain.

Daily scheduling and low-traffic request-driven delivery do not provide exact-time reminders or high-volume throughput. Notification traffic shares the OTP quota. Inactive-account and private-disk cleanup are not scheduled on Vercel. These limitations need an operational decision before university use. Provider limits can change; review [cron limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) and [function limits](https://vercel.com/docs/functions/limitations) before rollout.

The application caps Vercel PDFs at **4 MB** and traditional-host PDFs at **5 MB**. It validates MIME, size, PDF format, nonempty pages and encryption. Original stored resumes are never silently converted or deleted.

## Traditional hosting and recovery

Run `backend/server/server.js` behind one HTTPS origin serving frontend/API. Configure real SMTP, `EMAIL_DELIVERY_ENABLED=true`, `EMAIL_TEST_CAPTURE=false`, private database/Redis connections, a strong JWT secret, exact proxy trust, durable private resume storage and backups. Disable simulation only where persistent private storage exists. The continuous worker handles mail/lifecycle updates outside demo/serverless mode; deadlines remain enforced immediately by the API.

For consistent backups, stop every API/worker process, set `BACKUP_OFFLINE_CONFIRMED=true`, then run `pnpm backup` from backend. `BACKUP_DIR` may override the destination and `PG_DUMP_PATH` may identify PostgreSQL client tools. Keep the database dump, resume directory and complete manifest together in encrypted, access-controlled storage. Restore into a clean database before restarting and verify records and documents.

Automatic archiving/retention review defaults to disabled. Removing documents or changing retention requires explicit authorized policy. Staff provisioning remains operator-only.

## Verification

Run the isolated API and three browser suites described in [README.md](../README.md#verification). They cover authentication, eligibility, snapshots, real/simulated/sample resumes, status transitions, delete/close behavior, mode isolation, mail capture, cron authorization and Redis outage recovery. Run suites sequentially; Redis DB 15 is reserved.

- `VERIFY_BACKUP_RESTORE=1` enables disposable backup/restore. `TEST_POSTGRES_CONTAINER` selects the isolated container if its project name differs from the documented default.
- Leave `VERIFY_LOCAL_MIGRATION_SOURCE` **unset** for isolated checks. Any nonempty value, even `0`, enables a read-only comparison against `DATABASE_URL`; use it only with explicit authorization for the intended normal local database.
- Browser scripts use Chrome or `BROWSER_EXECUTABLE`; screenshots go to ignored `test-results/`.
- CI installs frozen dependencies, builds, runs all suites sequentially and audits production dependencies. CI uses PostgreSQL 16 while local Compose uses 17; align this separately rather than silently changing infrastructure.
- Backup/restore is optional in ordinary CI. A skipped comparison is not a passed verification.

### Historical verification: 4 December 2026

The prior handoff records runtime commit `5e346886` passing [GitHub verification](https://github.com/amandobhal2511/college-placement-demo/actions/runs/47299232772): 44 API tests passed, one optional schema comparison skipped, disposable backup/restore passed, all three browser suites passed, and production dependency audits reported no known advisories at that time.

It also records controlled live normal-mode checks for OTP/resend/welcome/reset inbox receipt, login after idle, secure sessions/revocation, teacher/student workflows, eligibility, simulated PDFs, status emails, 409 deletion protection and separate closing. Exact test records were removed afterward, preserving existing users; a queried ten-minute Vercel log window contained no errors. Demo isolation was tested locally, not by changing production mode. These are historical observations, not new verification, current provider-health guarantees or proof of cron timing.

## Release and live verification

Use this clean repository. `main` is production, `development` integration; prepare reviewed changes on feature branches. Do not publish or change branches/settings during cleanup. Before an authorized release, run frozen installs, build, isolated regressions and inspect the exact diff for secrets/private data. The connected Vercel project redeploys production pushes; environment changes require redeployment.

The optional `backend/scripts/export-demo.mjs` produces an allowlisted copy under ignored `.local-test/` without history/private data. It is not needed to deploy this clean clone. Keep its allowlist aligned with repository documentation.

The old repository history contained credentials. Do not import that history or reuse exposed credentials; rotation remains a separate authorized operator task, not part of this cleanup. Never publish archives, private environments, uploads or backups.

For a separately authorized live check, use controlled addresses/fictional records:

- Check `/health` and mode/upload settings in `/public/config`.
- Verify signup, OTP/resend, login/logout and password recovery; record mailbox receipt separately from SMTP acceptance.
- Check anonymous rejection at `/api/me`, student/staff permissions and application ownership.
- Provision staff privately, publish an eligible job and apply; reject damaged/oversized files and verify authorized, labelled sample downloads in simulation.
- Verify eligibility/opt-in announcement recipients, status mail, 409 deletion protection and separate closing.
- Confirm unauthorized maintenance returns 401 and inspect authenticated scheduled runs/outbox retries.
- Test demo isolation/reset/no-mail in a controlled environment, then preserve the intended deployed mode.

Do not enter passwords, OTPs or connection values into documentation, logs or chat.
