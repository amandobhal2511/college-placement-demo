# Deploy the free portfolio demo

Target: Vercel Hobby + a new Supabase PostgreSQL project + Upstash Redis + a clean GitHub repository. Use free plans only. There is no real resume storage or email delivery in this configuration.

## Current setup

The clean private repository is [amandobhal2511/college-placement-demo](https://github.com/amandobhal2511/college-placement-demo), and its GitHub verification workflow passed. The Vercel Hobby project `aman-ed66/college-placement-demo` is created and linked to the clean local checkout. Its intended origin is `https://college-placement-demo.vercel.app`; it is **not deployed yet**. Demo settings and the JWT secret are configured. Only the dedicated Supabase/Upstash connections, migration and live deployment checks remain.

The original local project's `.env.demo.local` already contains the generated JWT and intended origin. Supply the three database connection values there. Do not recreate the existing GitHub or Vercel projects.

## 1. Protect existing data and source

The original local Git history contains a tracked `backend/.env` and dependency files. Do **not** publish that history again. Rotate any credentials that were previously pushed. `.gitignore` alone does not remove secrets from existing history.

After tests, create a fresh source export:

```powershell
node backend/scripts/export-demo.mjs
```

The printed directory contains source, migrations, lockfiles and CI, without the original `.git`, `.env`, dependencies, private files, catalogue or test artifacts. Use a new **private** GitHub repository, suggested name `college-placement-demo`. Do not force-push or overwrite the existing repository. Review the export before uploading.

## 2. Supply private connection settings

Copy `.env.demo.example` to `.env.demo.local` at the project root if the local file does not already exist. Keep it private; never paste secrets into an issue or commit them.

| Variable | Where it comes from |
| --- | --- |
| `DATABASE_URL` | Supabase project > Connect > Transaction pooler, port 6543. Include TLS parameters. |
| `MIGRATION_DATABASE_URL` | Same new project > Connect > Session pooler, port 5432. Used locally only. |
| `REDIS_URL` | Upstash Redis database connection URL beginning `rediss://`; not the REST URL. |
| `JWT_SECRET` | Locally generated random value, at least 32 characters. |
| `FRONTEND_URL` | Exact canonical Vercel HTTPS origin, for example `https://your-project.vercel.app`. |

Use a new empty Supabase project for this demo. Do not reuse the existing portal database. The migration script refuses databases containing normal accounts. The application uses server-side PostgreSQL connections, not Supabase browser Auth or Storage. Keep Supabase Data API access disabled; the migration helper also enables RLS and revokes access for `anon`/`authenticated` roles where they exist.

Supabase recommends transaction pooling for serverless workloads. Migrations use session pooling because they acquire a session advisory lock. Use the actual host shown in the dashboard. Require TLS; use server certificate verification where supported by your project. Never disable certificate checks merely to suppress a connection error. [Supabase connection documentation](https://supabase.com/docs/guides/database/connecting-to-postgres)

## 3. Initialize the demo schema

From the original repository root, with the private file configured:

```powershell
node --env-file=.env.demo.local backend/scripts/migrate-demo.mjs
```

Do not run migrations automatically during Vercel builds. No staff provisioning or real academic import is needed: demo records are allocated on first entry.

## 4. Import the clean GitHub repository into Vercel

Choose Hobby. Use repository root `.` and the Express framework preset. `vercel.json` supplies install/build commands; leave the output-directory override unset. Node.js 22 is specified in the root package.

Add these **server-side** environment variables in Vercel:

```text
DEMO_MODE=true
NODE_ENV=production
FRONTEND_URL=<exact canonical HTTPS origin>
DATABASE_URL=<Supabase transaction pooler URL>
REDIS_URL=<Upstash TLS URL>
JWT_SECRET=<private generated secret>
TRUST_PROXY_HOPS=1
EMAIL_DELIVERY_ENABLED=false
EMAIL_TEST_CAPTURE=false
REQUIRE_STUDENT_VERIFICATION=false
ARCHIVE_AFTER_DAYS=0
RETENTION_REVIEW_DAYS=0
```

Do not add `MIGRATION_DATABASE_URL`, SMTP credentials, production student data or storage credentials to Vercel. Use a fixed origin for this deployment; previews need their own matching origin and isolated database settings. Do not connect a demo preview to a real database.

The Express entry point exports the app without `listen()` or recurring timers. Vercel serves static assets from the generated `public/` directory; its Express runtime does not use `express.static()` for CDN assets. [Vercel Express documentation](https://vercel.com/docs/frameworks/backend/express)

## 5. Verify the hosted app

- `/health` returns 200 (process liveness only); `/public/config` returns `demo: true`.
- Open `/pages/login.html`; enter both roles and switch within one workspace.
- A separate private browser window gets different jobs/users and cannot access the first workspace's records.
- Apply using the sample PDF; verify teacher review, status history and the sample download.
- Verify Cancel, successful deletion without applicants and 409 with applicants. Closing must preserve history.
- Verify reset, mobile navigation, HTTPS cookies, same-origin requests and security headers.
- Check Vercel runtime logs and provider quotas. Do not enable automatic paid upgrades.

Local tests do not prove hosted connection settings, provider account access or live HTTPS behavior. Record the deployed URL and smoke-test result after deployment.

## Demo limits and maintenance

Thirty simultaneous workspaces, each lasting 24 hours; 30 demo-entry requests/IP/hour and 100 writes/workspace/day. A full demo refuses new workspaces until expiration or a reset frees space. No oldest real resume is deleted: only one fictional PDF is used.

Access expires immediately at the deadline. Database cleanup runs on the next demo entry, not on a scheduled timer. Free providers may pause or rate-limit service; this deployment has no uptime guarantee. Do not enter personal information into profile, note or application text fields.

For normal SMTP/real-upload operation, use a different deployment and [normal-mode runbook](docs/REAL_MODE.md). Setting `DEMO_MODE=false` on this Vercel deployment is rejected at startup.
