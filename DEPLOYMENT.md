# Vercel deployment: normal mode and optional isolated demo

Use the existing private GitHub repository [amandobhal2511/college-placement-demo](https://github.com/amandobhal2511/college-placement-demo), Vercel Hobby project `aman-ed66/college-placement-demo`, Supabase and Upstash. Canonical origin: https://college-placement-demo.vercel.app. No S3, persistent upload disk, extra projects or paid services are required. This is a portfolio, not an official university recruitment service.

The normal-mode deployment and live authentication/application smoke tests were verified on 4 December 2026. See [verification results](MVP_HANDOFF.md#verified-deployment--4-december-2026).

## Runtime and environment

Vercel serves static files from `public/` and Express through root `index.js`. Supabase holds accounts, profiles, jobs, application snapshots and the email outbox. Upstash holds expiring OTPs/reset sessions and shared rate limits. Gmail SMTP sends real email in normal mode. Uploaded PDF bytes are never persisted when simulation is enabled; authorized downloads return the clearly labeled fictional sample.

Set these **server-side Production** variables, using private provider settings or the ignored `.env.demo.local`. Never use frontend-prefixed variables for secrets.

| Variable | Normal mode value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DEMO_MODE` | `false` |
| `SIMULATE_RESUME_STORAGE` | `true` (required on Vercel) |
| `FRONTEND_URL` | `https://college-placement-demo.vercel.app` |
| `DATABASE_URL` | Existing Supabase transaction pooler URL, port **6543** |
| `REDIS_URL` | Existing Upstash **rediss://** connection URL |
| `JWT_SECRET` | Existing strong private secret, at least 32 characters |
| `CRON_SECRET` | Private random secret, at least 32 characters; authenticates the scheduled endpoint |
| `SMTP_USER`, `SMTP_PASS` | Existing Gmail account and Google App Password |
| `SMTP_FROM` | Authorized sender, normally the same address as `SMTP_USER` |
| `EMAIL_DELIVERY_ENABLED` | `true` |
| `EMAIL_TEST_CAPTURE` | `false` |
| `TRUST_PROXY_HOPS` | `1` for the configured Vercel proxy |
| `UNIVERSITY_NAME` | `Doon University` |
| `MAIL_DAILY_LIMIT` | `100` (optional default; shared UTC daily attempt limit, range 1-500) |
| `REQUIRE_STUDENT_VERIFICATION` | `false`; email OTP verification is still mandatory |
| `ARCHIVE_AFTER_DAYS`, `RETENTION_REVIEW_DAYS` | `0`; no automatic archival or personal-data cleanup |

For demo mode, change **only `DEMO_MODE=true` and redeploy**. All the normal baseline settings can remain: demo guards prevent both OTP and outbox email even with delivery enabled. Demo signup/recovery and multipart uploads are disabled; signed 24-hour workspaces provide separate student/teacher identities and sample records. Switching back to normal mode makes demo accounts/jobs inaccessible, without deleting normal accounts. Shared academic reference records may include clearly named fictional demo courses; private profiles, jobs and applications remain scoped.

Do not copy the local development database or its users into Supabase. Normal signup accepts valid email addresses from any provider. Staff cannot self-register. Use the existing operator-only `provision:admin` command with locally supplied `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD`, and appropriate `ADMIN_SCOPE`; never put staff passwords in Vercel or Git. The portfolio database starts with no normal staff/jobs until an operator provisions them. Demo mode supplies fictional records automatically.

## Connections and additive migrations

Runtime uses one PostgreSQL connection per Vercel instance. Remote connections require verified TLS; the bundled **public** Supabase CA verifies both chain and hostname. Do not use `rejectUnauthorized:false`. Redis uses a TLS URL and bounded connect/command timeouts. On Vercel, each request lazily opens one connection, shares it across that request, and closes it after the awaited response work. Static requests open no Redis socket. This avoids reusing frozen/ended sockets. Ambiguous writes and OTP consumption are never replayed; an actual outage returns 503 with Retry-After rather than bypassing rate limits. A subsequent request reconnects without a redeploy. No browser Supabase credentials are needed.

Set `MIGRATION_DATABASE_URL` **locally only** to the existing project's Session pooler URL, port **5432**. It must refer to the same database as runtime. Never run migration locks through transaction pooling.

```powershell
# From repository root; private values already configured locally
node --env-file=.env.demo.local backend/scripts/migrate-deployment.mjs
```

The helper applies existing additive Drizzle migrations, enables RLS and restricts Supabase Data API roles. It preserves normal and demo records. This release adds no new SQL migration; `resume_kind=simulated` uses the existing column. Keep `migrate-demo.mjs` only for initializing an empty demo-only database: its normal-account refusal remains deliberate. Builds never migrate databases automatically.

## Emails and scheduled work

OTP and password-reset email sends are awaited directly. On Vercel, successful authenticated API responses and email verification also await up to **two** queued messages before completing. A Gmail send has a 12-second deadline. Delivery failures leave the business change committed and queue retries with backoff; six failed delivery attempts mark a message failed. The shared daily quota includes OTPs and queued attempts; quota exhaustion defers the queue without exhausting retry attempts. SMTP acceptance is not a guarantee of inbox placement: users should check Spam.

`vercel.json` schedules `GET /internal/maintenance` once daily at `0 4 * * *` UTC. Vercel sends `Authorization: Bearer <CRON_SECRET>`; requests without it return 401. It is a no-op in demo mode. It processes bounded recruitment batches and up to three queued emails. No long-running timers start on Vercel; traditional `backend/server/server.js` retains its worker outside demo/serverless mode.

Hobby cron has daily, approximate scheduling. At low traffic, bulk announcements/retries can be delayed; reminders are best effort, not exact-time notifications. Deadlines always prevent late applications immediately. Inactive-account cleanup and private-disk cleanup are not scheduled on Vercel. This configuration is appropriate for a small portfolio, not high-volume recruitment. See [Vercel cron limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing).

Vercel limits the whole request to 4.5 MB, so uploads there are capped at **4 MB** to leave room for form fields. Traditional hosts retain the existing **5 MB** cap. PDF format, nonempty pages, encryption, MIME and size checks apply in both simulated and actual-storage modes. Original stored resumes are never silently converted or deleted. See [function limits](https://vercel.com/docs/functions/limitations).

## Validate and publish existing clean source

Use Node 22 and pnpm 11.25.0. From the root:

```powershell
pnpm install --frozen-lockfile
pnpm --dir backend install --frozen-lockfile
pnpm build
cd backend
docker compose -p college-portal-test -f docker-compose.test.yml up -d --wait
$env:TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55432/postgres'
$env:TEST_REDIS_URL='redis://127.0.0.1:56379/15'
pnpm test
pnpm test:e2e
pnpm test:production
pnpm test:demo
```

Run suites sequentially. They create disposable databases, use Redis DB 15 and captured mail. Do not point tests at Supabase or real mail. The new serverless regression suite covers simulated PDFs, mode isolation, authenticated cron, request-driven mail and the shared email quota. Normal browser tests additionally preserve real-storage behavior on a traditional host.

The original local history contained `backend/.env` and dependencies. Its `.env` has been untracked while preserving the local file. **Do not push that original history.** Continue using the already-created clean checkout/repository; no new repository or force push is needed. After reviewing/syncing source there:

```powershell
# Run inside the existing clean college-placement-demo checkout
# Confirm origin is amandobhal2511/college-placement-demo first
git remote -v
git status --short
git add backend frontend docs .github .gitignore .vercelignore .env.demo.example README.md PRODUCT_VISION.md MVP_HANDOFF.md AGENTS.md DEPLOYMENT.md index.js vercel.json package.json pnpm-lock.yaml
git diff --cached --stat
git commit -m "Support normal authentication and simulated resumes on Vercel"
git push origin main
```

The GitHub-connected Vercel project redeploys on push. Environment changes require a new deployment. Alternatively, from that linked clean checkout, `pnpm dlx vercel@68.2.0 --prod --yes --scope aman-ed66`. Reuse the existing project/domain. Node 22, Express preset, root directory `.`, install/build commands from `vercel.json`; no output-directory override.

Previously tracked credentials remain in old Git history even after untracking. Rotate the **old Gmail App Password, old JWT secret and any database password from that file**; update private local/provider settings afterward. Do not reuse exposed values for new environments. The separate portfolio JWT is not the old local JWT. ZIP archives, local environments, private uploads and backups are ignored and excluded from deployment.

## Live verification checklist

- `/health` returns 200 and `/public/config` reflects the deployed mode and upload cap.
- Normal mode: register with an address you control, receive a real OTP, verify, log in/out, resend, and complete forgot/reset password. Never share the OTP or password in chat.
- Confirm `/api/me` and staff APIs reject anonymous access; students cannot create jobs or see another application.
- With an operator-provisioned teacher, publish a job. Complete a matching student profile and apply with a PDF; reject damaged/oversized files. Application history persists; sample downloads are labeled; no uploaded bytes exist on disk.
- Confirm application/status emails reach the intended recipient; new-job mail respects opt-in and eligibility including graduation year.
- Unauthenticated `/internal/maintenance` returns 401. Check authenticated scheduled runs and outbox retries in server-side operations.
- Temporarily use demo mode in a controlled deployment: distinct browsers have distinct workspaces; switching teacher/student preserves one workspace; reset affects only it; no SMTP or real uploads occur.
- Restore the intended mode and redeploy. Existing normal records survive demo visits and resets.

Do not describe a test as passed unless it was actually run; record live mailbox confirmation separately from SMTP authentication/acceptance.
