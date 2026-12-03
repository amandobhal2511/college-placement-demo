# Implementation handoff

Updated 3 December 2026. The deployment target is now a portfolio demo. See [README.md](README.md) and [DEPLOYMENT.md](DEPLOYMENT.md).

## Demo implementation

`DEMO_MODE=true` enables `/auth/demo` and disables ordinary signup/login/recovery endpoints. Signed HTTP-only workspace cookies support student/teacher switching without shared passwords. Each workspace has an assigned-scope teacher, a student, fictional academics, three jobs and one sample application. Student discovery and ID-based job/saved-job/draft routes are workspace scoped; existing staff job/application checks remain in place.

The API accepts JSON with `use_sample_resume: true` in demo mode, rejects multipart uploads and records `resume_kind=sample`. It serves the fixed fictional PDF after normal application authorization. Uploaded resumes and original snapshots in normal mode remain untouched. Demo allocation refuses a database containing normal accounts.

Demo mutations and entry have Redis limits. Allocation/reset is serialized by a PostgreSQL transaction advisory lock and capped at 30 workspaces. Access lasts 24 hours. Cleanup runs during a later entry and targets only tagged demo records; reset is limited to the signed caller workspace. No timed worker runs in demo mode. Deadlines remain enforced by queries and submission checks.

Mail queue creation is skipped in demo mode and the SMTP transport refuses to send. UI copy explicitly states that no email is sent. The sample data must not be mistaken for real recruitment.

## Authentication hardening

OTP verification uses atomic Redis compare-and-delete after the bcrypt comparison. Reset sessions are stored under hashed keys and consumed atomically. Each reset session captures the account authentication version; competing older sessions cannot overwrite a successful reset. Password reset and logout-all increment that version and revoke refresh tokens in a database transaction. Access-token checks reload account state and reject stale versions.

Redis counter increments and expiry are atomic. Login has an account failure budget plus an IP budget; successful logins clear the account budget. Other auth endpoints retain bounded attempts and 429 responses include Retry-After. Cookies remain HttpOnly, Secure in production and SameSite=Lax. Credentialed mutations require a trusted origin.

## Migrations and deployment

The additive `20261202142712_demo_workspaces` migration creates workspace records and adds user workspace/auth-version fields and application resume kind. It does not remove legacy data. Apply migrations before running updated code. The dedicated demo migration helper rejects normal accounts, enables RLS and restricts Supabase Data API roles.

Root `index.js`, `vercel.json`, two lockfiles, the explicit backend dependency-build policy, the static build and CI prepare a Vercel Express deployment. The root dependency installs the Express entry point; backend dependencies remain in their existing package. Runtime PostgreSQL pooling is limited to one connection per Vercel instance. Real mode is refused on Vercel because its documents and worker need separate durable infrastructure.

The original repository tracks an environment file and dependencies. `export-demo.mjs` prepares a clean source copy without original history or private data. Never push the original history as the new public demo. Previously exposed credentials require rotation.

## Verification

The final API run passed 38 tests with zero failures; one optional normal-database comparison was skipped in that run. The disposable backup/restore passed. The read-only normal-schema comparison had passed in the preceding 2 December run. New tests cover workspace isolation, sample-only uploads, role switching, reset/expiry, protected deletion, no-email/no-file behavior, OTP concurrency, session revocation and login budgets.

The demo Chrome suite passed student/teacher entry, sample submission/download, review, Cancel/delete/409, reset and mobile layout. The full normal-mode browser suite and production-CSP browser suite also passed. Production dependency audit reports zero advisories after compatible dependency updates.

All test mutations use disposable local databases, reserved Redis DB 15, temporary private storage and captured mail. The sanitized source is published in the private [college-placement-demo repository](https://github.com/amandobhal2511/college-placement-demo). [GitHub verification](https://github.com/amandobhal2511/college-placement-demo/actions/runs/47143903286) passed on a fresh Linux runner, including all browser suites and both dependency audits. The separate Vercel Hobby project is linked and configured for Express/Node 22 with the demo flags and generated JWT secret. No cloud schema migration or hosted deployment has occurred: Supabase and Upstash connection values are still required. A local Vercel bundle attempt hit Windows symlink permissions; its cloud build and live smoke test remain unverified.

## Preserved behavior

Generic-email normal signup still works; no university-domain gate or participation requirement was reintroduced. Graduation years remain part of application eligibility and normal-mode email targeting. Confirmed deletion and 409 application protection, terminal-status rules, reasoned reopening, immutable submissions, private notes, interviews, offers, archive/retention defaults and dashboard UX remain implemented. Reports and company/email-management screens remain removed.
