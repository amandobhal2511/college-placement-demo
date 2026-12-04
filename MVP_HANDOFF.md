# Implementation handoff

Updated 4 December 2026. The deployment target is now a portfolio demo. See [README.md](README.md) and [DEPLOYMENT.md](DEPLOYMENT.md).

## Demo implementation

`DEMO_MODE=true` enables `/auth/demo` and disables ordinary signup/login/recovery endpoints. Signed HTTP-only workspace cookies support student/teacher switching without shared passwords. Each workspace has an assigned-scope teacher, a student, fictional academics, three jobs and one sample application. Student discovery and ID-based job/saved-job/draft routes are workspace scoped; existing staff job/application checks remain in place.

The API accepts JSON with `use_sample_resume: true` in demo mode, rejects multipart uploads and records `resume_kind=sample`. It serves the fixed fictional PDF after normal application authorization. Uploaded resumes and original snapshots in normal mode remain untouched. Normal and demo records coexist safely: normal discovery, admin scope checks, direct IDs, authentication and maintenance exclude demo data. Demo routes remain workspace scoped.

Demo mutations and entry have Redis limits. Allocation/reset is serialized by a PostgreSQL transaction advisory lock and capped at 30 workspaces. Access lasts 24 hours. Cleanup runs during a later entry and targets only tagged demo records; reset is limited to the signed caller workspace. No timed worker runs in demo mode. Deadlines remain enforced by queries and submission checks.

Mail queue creation is skipped in demo mode and the SMTP transport refuses to send. UI copy explicitly states that no email is sent. The sample data must not be mistaken for real recruitment.

## Authentication hardening

OTP verification uses atomic Redis compare-and-delete after the bcrypt comparison. Reset sessions are stored under hashed keys and consumed atomically. Each reset session captures the account authentication version; competing older sessions cannot overwrite a successful reset. Password reset and logout-all increment that version and revoke refresh tokens in a database transaction. Access-token checks reload account state and reject stale versions.

Redis counter increments and expiry are atomic. Login has an account failure budget plus an IP budget; successful logins clear the account budget. Other auth endpoints retain bounded attempts and 429 responses include Retry-After. Cookies remain HttpOnly, Secure in production and SameSite=Lax. Credentialed mutations require a trusted origin.

## Migrations and deployment

The additive `20261202142712_demo_workspaces` migration creates workspace records and adds user workspace/auth-version fields and application resume kind. It does not remove legacy data. Apply migrations before running updated code. The dedicated demo migration helper rejects normal accounts, enables RLS and restricts Supabase Data API roles.

Root `index.js`, `vercel.json`, two lockfiles, the explicit backend dependency-build policy, the static build and CI prepare a Vercel Express deployment. The root dependency installs the Express entry point; backend dependencies remain in their existing package. Runtime PostgreSQL pooling is limited to one connection per Vercel instance. Normal mode is supported on Vercel when SIMULATE_RESUME_STORAGE=true. Uploaded PDF bytes are validated then discarded; resume_kind=simulated authorizes only the fictional sample download. The original filesystem path remains available on traditional hosts.

The original repository history contains an environment file and dependencies. The local environment file is now untracked and remains intact. `export-demo.mjs` prepares a clean source copy without original history or private data. Never push the original history as the new public demo. Previously exposed credentials require rotation.


## Serverless operations

The production baseline includes real Gmail SMTP, EMAIL_DELIVERY_ENABLED=true, EMAIL_TEST_CAPTURE=false and a strong CRON_SECRET. Demo guards override mail delivery, so switching DEMO_MODE and redeploying suffices. OTP sends are awaited; authenticated requests drain two outbox items; the authenticated daily cron handles bounded maintenance and three retries. SMTP attempts are capped by a Redis daily budget. The 4 MB Vercel PDF cap respects its 4.5 MB payload ceiling; traditional hosting retains 5 MB.

Supabase TLS uses the bundled public CA with hostname verification. Runtime uses transaction pooling; migrate-deployment.mjs explicitly uses the session URL, applies additive migrations and restricts Data API roles while preserving records. The old demo initializer remains for empty demo-only databases.

New tests in serverless.test.js cover isolation, upload validation/discard, protected sample downloads, request-driven delivery, cron authorization, production mode validation and atomic mail quotas. See DEPLOYMENT.md for exact commands and the live verification checklist. Automated tests capture mail and mutate only disposable local databases.

## Redis lifecycle correction

The previous process-wide Redis client could stop reconnecting permanently after its bounded retry policy was exhausted. Vercel now uses lazy request-scoped connections, closed on response completion. Concurrent commands in one request share a connection; different requests do not share sockets. Static pages open no Redis connection. There is no automatic replay of ambiguous writes/OTP consumption. Outages return a sanitized 503 and Retry-After, preserving fail-closed limits. redisConnection.test.js reproduces the old failure with a local TCP proxy, then verifies server recovery, concurrent isolation and socket release.

## Verified deployment ? 4 December 2026

The existing Vercel domain https://college-placement-demo.vercel.app runs normal mode with simulated PDF storage. Runtime code commit `5e346886` passed [GitHub verification](https://github.com/amandobhal2511/college-placement-demo/actions/runs/47299232772). Local verification: 44 API tests passed, one optional local-schema comparison skipped; backup/restore passed. Normal, production-CSP and isolated-demo browser suites passed. Production dependency audits reported no known advisories.

Live tests used unique controlled Gmail aliases and temporary fictional records. Confirmed actual receipt of verification/resend OTPs, welcome and reset mail; verified signup, login/logout, secure cookies, reset and previous-session revocation. Confirmed teacher/student login, login after 40 seconds idle, profile/eligibility, posting, simulated PDF upload and authorized sample download, status tracking, receipt/status email dispatch, deletion returning 409 and separate closing. Cleanup removed only the exact test accounts, test catalogue, jobs, applications and outbox records; existing users were preserved. The final Vercel error-log check returned zero records for the queried ten-minute window. This is an observed check, not a promise of provider uptime.

Normal staff provisioning remains operator-only; no shared teacher password or public staff signup was added. Isolated demo browser/API behavior was tested locally; production remained in normal mode during this final verification. The authenticated daily schedule is configured; exact cron timing and future provider outages are not covered by a short smoke test. See DEPLOYMENT.md for remaining operator setup, environment switching, credential rotation and operational limits.
