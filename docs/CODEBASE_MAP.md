# Codebase map

Use the [feature paths](#feature-to-file-map) when starting from a behavior. Use the directory headings when starting from a file. Shared helpers are intentionally global browser scripts. Test names in the tables refer to the [test inventory](#tests).

```text
frontend/
  pages/             Public, account, student and staff screens
  js/                Page bindings, API client, auth guards and shared UI
  css/               Shared and feature styles
  assets/            Public media, static showcase data and fictional PDF
backend/
  app.js, server/     Express app and traditional listener
  routes/            HTTP contracts and per-route guards
  controllers/       Requests, transactions and responses
  middlewares/       Auth, scope, input, upload, rate and error handling
  services/, utils/  Workflow rules and integrations
  models/, drizzle/  Database schema, pool, migrations and snapshots
  jobs/              Periodic traditional workers and callable maintenance
  scripts/           Setup, DB operations, development server and build
  tests/             Node integration checks and Playwright
  certs/             Public Supabase CA
docs/                This knowledge base and canonical diagrams
index.js, vercel.json
                     Vercel app entry and deploy contract
.github/workflows/   CI check definitions
```

## Frontend

### Page and script pairs

All pages are standalone HTML. Unless noted, a feature script uses the shared API client and portal helpers. Verify layout and navigation for these pages in [browser coverage](../backend/tests/browser.mjs) and [production browser coverage](../backend/tests/production-browser.mjs).

| HTML | Script | Responsibility and effects |
| --- | --- | --- |
| [index.html](../frontend/pages/index.html) | [landing.js](../frontend/js/landing.js) | Public root, showcase, recruiter filters, labelled department example, responsive navigation and logo disclosure. Reads static catalogue. |
| [signup.html](../frontend/pages/signup.html) | [signup.js](../frontend/js/signup.js) | Generic-email student registration, matching passwords, OTP page navigation and email hint. |
| [verify-email.html](../frontend/pages/verify-email.html) | [verify-email.js](../frontend/js/verify-email.js) | Six input cells, resend countdown and verification before returning to login. Preserves validated job context. |
| [login.html](../frontend/pages/login.html) | [login.js](../frontend/js/login.js) | Credential form, password toggle, role/job destination returned after validated sign-in. |
| [forgot-password.html](../frontend/pages/forgot-password.html) | [forgot-password.js](../frontend/js/forgot-password.js) | Requests recovery code and keeps an email hint. |
| [verify-reset-otp.html](../frontend/pages/verify-reset-otp.html) | [verify-reset-otp.js](../frontend/js/verify-reset-otp.js) | Reset OTP input/resend; advance after server creates reset cookie. |
| [reset-password.html](../frontend/pages/reset-password.html) | [reset-password.js](../frontend/js/reset-password.js) | Matching-password reset, then sends user to login. |
| [dashboard.html](../frontend/pages/dashboard.html) | [dashboard.js](../frontend/js/dashboard.js) | Student overview, status/activity, browse filters and saved view. |
| [profile.html](../frontend/pages/profile.html) | [profile.js](../frontend/js/profile.js) | Academic/profile editing, opt-in, logout-all and return-to-job controls. |
| [job.html](../frontend/pages/job.html) | [job.js](../frontend/js/job.js) | Student job detail, bookmark, criteria labels, eligibility reasons and apply handoff. |
| [apply.html](../frontend/pages/apply.html) | [apply.js](../frontend/js/apply.js) | Read-only profile summary, custom answers, PDF, draft, version hints and submit confirmation. |
| [applications.html](../frontend/pages/applications.html) | [applications.js](../frontend/js/applications.js) | Own applications list and status filters/links. |
| [application.html](../frontend/pages/application.html) | [application.js](../frontend/js/application.js) | Student submission, history, resume, interviews, withdraw and offer response. |
| [admin-dashboard.html](../frontend/pages/admin-dashboard.html) | [admin-dashboard.js](../frontend/js/admin-dashboard.js) | Staff company grouping, metrics, job list and delete confirmation. |
| [job-editor.html](../frontend/pages/job-editor.html) | [job-editor.js](../frontend/js/job-editor.js) | Edit/preview/publish lifecycle, academic groups, questions, clipboard and WhatsApp draft from saved data. |
| [applicants.html](../frontend/pages/applicants.html) | [applicants.js](../frontend/js/applicants.js) | Staff list, local filters/paging, bulk updates and browser CSV after audit request. |
| [review.html](../frontend/pages/review.html) | [application.js](../frontend/js/application.js) | Staff variant of details, with private notes, stage transitions, reopen, interviews and authorized resume. |

### Shared browser files and assets

| File | Responsibilities, consumers and effects |
| --- | --- |
| [api.js](../frontend/js/api.js) | `apiResponse`/`apiRequest`, auth wrapper, public config, role/job path helpers and refresh coordination. Sends credentialed Fetch, retries once, removes old token storage. |
| [auth-guard.js](../frontend/js/auth-guard.js) | `sessionReady`, role checks, authorized job continuation capture. Loaded by protected HTML and consumed by `portalPage`. |
| [guest-guard.js](../frontend/js/guest-guard.js) | Login/signup guard prevents form flash, restores account destination, retains safe job IDs in cross-links and rechecks after browser history restore. |
| [portal.js](../frontend/js/portal.js) | `portalPage`, `academicFields`, date/HTML/card/feedback helpers, dashboard views, mobile nav, sign-out and attachment download. Shared across protected views. |
| [ui.js](../frontend/js/ui.js) | `PortalUI` supplies confirm/alert, toast, progress and busy states using browser DOM. Loaded across account/portal pages. |
| [style.css](../frontend/css/style.css) | Shared base, landing/common and account visual rules used by page templates. |
| [portal.css](../frontend/css/portal.css) | Shared authenticated design, tables/cards/forms, sidebar, editor, applicant and dashboard layouts. |
| [admin.css](../frontend/css/admin.css) and [dashboard.css](../frontend/css/dashboard.css) | Staff and student dashboard styles kept alongside common portal rules. Check references and selector overlap before removal. |
| [landing.css](../frontend/css/landing.css) | Public showcase, charts, recruiter reveal and responsive styles. |
| [ui.css](../frontend/css/ui.css) | Shared loaders, notifications and dialogs. |
| [Showcase manifest](../frontend/assets/placements/showcase.json) and [placement media](../frontend/assets/placements) | Published showcase data, approved portraits and logos. The landing derives association counts and uses a separate labelled illustrative series. |
| [Images](../frontend/assets/images) and [sample PDF](../frontend/assets/sample-resume.pdf) | Branded/static media; deterministic fictional PDF also used by authorized simulated/sample download branches. The build regenerates its bytes. |

## Backend entry, routes and controllers

| File | Primary operations and dependencies | Consumers and tests |
| --- | --- | --- |
| [index.js](../index.js) | Validates production, exports Express app for Vercel. | Vercel; serverless/historical policy tests. |
| [server.js](../backend/server/server.js) | Validates and listens, loads cleanup and starts recruitment tick outside Vercel. | Local startup; historical policy tests. |
| [app.js](../backend/app.js) | Middleware order, health/config, API and static mounts, maintenance. | Both entries and integration helper; production/portal/serverless. |
| [authRoutes.js](../backend/routes/authRoutes.js) | Endpoint-specific validators, account lookup, Redis limits and logout guards. | API client; portal/security. |
| [portalRoutes.js](../backend/routes/portalRoutes.js) | Shared authentication and scope, per-route roles, upload and export audit. | Role screens; portal/historical/application forms. |
| [authControllers.js](../backend/controllers/authControllers.js) | Signup/OTP/password/recovery/refresh/logout; coordinates bcrypt, users, refresh rows and Redis/mail. | Auth router; security/portal/recruitment. |
| [profileControllers.js](../backend/controllers/profileControllers.js) | `academicReferences`, `me`, profile read/upsert and completion. | Guards/selectors/profile/apply; portal/application forms. |
| [jobControllers.js](../backend/controllers/jobControllers.js) | Lists, detail, creation, edit, state actions, delete, duplicate and preview. Locks/replaces rules and emits audited notices. | Staff editor and student discovery; portal/recruitment/browser. |
| [applicationControllers.js](../backend/controllers/applicationControllers.js) | Submission, list/detail, applicant collection, transitions and PDF download. Coordinates snapshots/files/db. | Student apply/tracking and staff review; application forms/portal/serverless. |
| [recruitmentControllers.js](../backend/controllers/recruitmentControllers.js) | Bookmarks, drafts, action/status orchestration, notes, interviews, bulk and retention. | Dashboard/apply/applicants/review; recruitment/historical/browser. |
| [dashboardControllers.js](../backend/controllers/dashboardControllers.js) | `studentDashboard` and `adminDashboard` aggregate scoped data. | Both dashboards; portal/historical/browser. |

## Middleware and utilities

| File | Responsibilities and main symbols | Consumers and tests |
| --- | --- | --- |
| [authMiddleware.js](../backend/middlewares/authMiddleware.js) | `authenticateUser`, `authorizeRole`, duplicate signup lookup. Checks JWT with live account. | Auth/portal routes; security/portal. |
| [adminScope.js](../backend/middlewares/adminScope.js) | `loadAccount`, `scopePortalRoutes`, `checkJobScope` and `managerOnly`. Enforces assignment/ownership and normal historical separation. | Protected routes and bulk/retention; historical/recruitment. |
| [rateLimiter.js](../backend/middlewares/rateLimiter.js) | `rateLimit`, per-endpoint budgets and `clearLoginFailures`; atomic Redis writes. | Auth router and login; security/redis/production. |
| [resumeUpload.js](../backend/middlewares/resumeUpload.js) | `resumeUpload` and `maxResumeBytes`; MIME/extension/size/parts and multipart errors. | Apply, config and storage; application forms/serverless. |
| [error.middleware.js](../backend/middlewares/error.middleware.js) | `errorHandler` maps integrity errors and sanitizes internal responses. | Express app; portal/redis. |
| [validateSignup.js](../backend/middlewares/validateSignup.js), [validateLogin.js](../backend/middlewares/validateLogin.js), [validateResetPassword.js](../backend/middlewares/validateResetPassword.js) | Check credential/body shape, limits, signup role or confirmation. | Auth router; recruitment/security/browser. |
| [validateEmail.js](../backend/middlewares/validateEmail.js), [verifyUserExists.js](../backend/middlewares/verifyUserExists.js) | Email/OTP validation and normal user resolution before verify/resend. | Auth router; recruitment/security/historical. |
| [email.js](../backend/utils/email.js), [validation.js](../backend/utils/validation.js) | Generic email parser and shared UUID/string/object/HTTP URL guards. | Validators/controllers/services; recruitment/portal/application forms. |
| [jwt.js](../backend/utils/jwt.js), [refreshToken.js](../backend/utils/refreshToken.js) | Access signing/verification, opaque refresh generation and hashing. | Auth/session service; portal/security. |
| [otp.js](../backend/utils/otp.js), [consumeOtp.js](../backend/utils/consumeOtp.js), [emailVerification.js](../backend/utils/emailVerification.js) | OTP generation/bcrypt hash, atomic matching consumption and verification-key TTL. | Auth controller; security/recruitment. |
| [passwordReset.js](../backend/utils/passwordReset.js) | Reset OTP and hashed, versioned single-use reset session. | Recovery controllers; portal/security. |
| [redis.js](../backend/utils/redis.js) | `createRedisAccess`, shared/request-local wrapper and failure handling. | OTP/rate/mail budget, Express; redisConnection/serverless. |
| [databaseOptions.js](../backend/utils/databaseOptions.js) | Connection options, verified TLS/CA selection for runtime and operator DB tools. | Drizzle and migration scripts; historical/migrations. |

## Services and workers

| File | Responsibilities and main symbols | Consumers and tests |
| --- | --- | --- |
| [academicService.js](../backend/services/academicService.js) | `validateAcademics`, `getProfile`, `profileCompletion`. | Profile, jobs, submit and dashboard; portal/application forms. |
| [jobService.js](../backend/services/jobService.js) | `validateJob`, `eligibilityFor`, list/enrichment and status names. | Jobs, dashboard, submission and mail announcements; portal/recruitment. |
| [questionService.js](../backend/services/questionService.js) | `validateQuestions`/`validateAnswers`, stable IDs and snapshot values. | Job/application handlers; application forms. |
| [profileSnapshotService.js](../backend/services/profileSnapshotService.js) | `profileSnapshot` copies trusted names and profile fields for summaries/submissions. | Profile/submit; application forms. |
| [dataScope.js](../backend/services/dataScope.js) | Normal account/job/actor/application/outbox SQL and direct identity checks. | Controllers/workers; historicalData. |
| [recruitmentService.js](../backend/services/recruitmentService.js) | `transitions`, `changeApplication`, `audit`, `queueEmail`, job announcements. | Workflow controllers and maintenance; recruitment/portal. |
| [refreshTokenService.js](../backend/services/refreshTokenService.js) | Create/find/compare-and-rotate/revoke hashed refresh rows. | Auth; portal/security. |
| [resumeStorageService.js](../backend/services/resumeStorageService.js) | `resumeDirectory`, key/path, `validateResume`, save/remove. | Submission, download, worker/backup; application forms/serverless/recruitment. |
| [emailService.js](../backend/services/emailService.js) | Verification/reset OTP message wrappers. | Auth; recruitment. |
| [emailPolicy.js](../backend/services/emailPolicy.js), [mailBudget.js](../backend/services/mailBudget.js) | Queued-delivery toggle and Redis shared SMTP attempt cap. | Worker, transport and serverless; recruitment/serverless. |
| [mailTransport.js](../backend/services/mailTransport.js) | `sendPortalMail`, shared escaped HTML, text, link, timeout and capture. | OTP and outbox; recruitment/serverless. |
| [serverlessTasks.js](../backend/services/serverlessTasks.js) | `requestEmailDelivery` and `scheduledMaintenance`, bounded delivery and cron auth. | Express/Vercel; serverless/historical. |
| [universityPolicy.js](../backend/services/universityPolicy.js) | `validateProduction`, startup prerequisites and retired flags. | Both entries; serverless/historical. |
| [recruitmentWorker.js](../backend/jobs/recruitmentWorker.js) | `deliverEmails`, `maintainRecruitment` and recurring start; claims, retries, deadlines, reminders and private cleanup. | Traditional startup and serverless tasks; recruitment/historical. |
| [cleanupJobs.js](../backend/jobs/cleanupJobs.js) | Starts cron on import to remove sufficiently old unverified normal accounts. | Traditional server only; scope rationale in historical tests. |

## Persistence, operator scripts and configuration

| File | Responsibilities and effects |
| --- | --- |
| [schema.js](../backend/models/schema.js), [drizzle.js](../backend/models/drizzle.js), [drizzle.config.js](../backend/drizzle.config.js) | Tables, constraints, pool/ORM exports and schema tooling configuration. Read [database guide](DATABASE.md). |
| [Drizzle artifacts](../backend/drizzle) | Six SQL migrations and paired snapshots. Do not hand-edit applied history. |
| [migrate.js](../backend/scripts/migrate.js), [migrationCompatibility.js](../backend/scripts/migrationCompatibility.js) | `runMigrations`, schema fingerprints, safe adoption of expected legacy baseline, advisory locking. Migration tests. |
| [migrate-deployment.mjs](../backend/scripts/migrate-deployment.mjs) | Explicit session-pooler migration and provider Data API restrictions. Historical-data tests. |
| [import-academics.js](../backend/scripts/import-academics.js), [provision-admin.js](../backend/scripts/provision-admin.js) | Operator-only additive catalogue and staff creation with private inputs. Portal tests. |
| [backup.js](../backend/scripts/backup.js) | Explicit offline check, private volume copy, custom pg dump and manifest. Optional restore test. |
| [serve-frontend.js](../backend/scripts/serve-frontend.js) | Local port 5500 root and static files. API runs separately. |
| [build.mjs](../backend/scripts/build.mjs), [export-source.mjs](../backend/scripts/export-source.mjs) | Build regenerates fictional PDF and checks generated public output path. Operator export allowlists clean source and runs secret heuristics. |
| [Public CA](../backend/certs/supabase-ca.crt) and [certificate notes](../backend/certs/README.md) | Bundled Supabase public verification CA, no private key. |
| [Root manifest](../package.json), [backend manifest](../backend/package.json), [workspace setting](../backend/pnpm-workspace.yaml) and [both lockfiles](../pnpm-lock.yaml) | Root Express deployment, backend runtime and scripts, workspace install policy and locked versions. Keep [backend lockfile](../backend/pnpm-lock.yaml) in sync. |
| [Environment templates](../.env.deployment.example) and [backend example](../backend/.env.example) | Public config names and examples. Actual secret values stay outside the source. |
| [Development Compose](../backend/docker-compose.yml) and [test Compose](../backend/docker-compose.test.yml) | Development data services and separate throwaway loopback verification. |
| [Vercel config](../vercel.json), [CI workflow](../.github/workflows/verify.yml) | Production build/static headers/cron contract and independent CI checks. |
| [Git excludes](../.gitignore), [Vercel excludes](../.vercelignore) | Keep local configuration/private data/generated artifacts out of version control and deploy bundles. |
| [README](../README.md), [AGENTS](../AGENTS.md), [docs](.) | Setup, contribution rules and canonical technical knowledge base. |

## Tests

| File | Scope |
| --- | --- |
| [helpers.js](../backend/tests/helpers.js) | Disposable DB, migration, Redis DB 15, captured mail, test app and PDF body fixtures. |
| [portal.test.js](../backend/tests/portal.test.js) | Profile, jobs, application ownership/duplicates, dashboard, auth/recovery and operator commands. |
| [applicationForms.test.js](../backend/tests/applicationForms.test.js) | Profile/question/form validation, snapshots, upload rollback and private download. |
| [recruitment.test.js](../backend/tests/recruitment.test.js) | Status/notes/interviews, deadlines, bulk, lifecycle, mail, retention, optional restore. |
| [historicalData.test.js](../backend/tests/historicalData.test.js) | Historical account, direct and collection scopes, outbox, retention, migration privileges and retired mode. |
| [migrations.test.js](../backend/tests/migrations.test.js) | Fresh, repeatable, verified baseline upgrade and drift, optional read-only local comparison. |
| [security.test.js](../backend/tests/security.test.js) | OTP consume concurrency, token revocation/versioning and rate budgets. |
| [redisConnection.test.js](../backend/tests/redisConnection.test.js) | Request-lifecycle isolation and outage handling. |
| [otpCountdown.test.js](../backend/tests/otpCountdown.test.js) | Browser timer fake-clock logic for verification and reset. |
| [production.test.js](../backend/tests/production.test.js) | Static CSP, auth/privacy, production cookies and proxy/IP budgets. |
| [serverless.test.js](../backend/tests/serverless.test.js) | Simulated storage, bounded outbox and cron, validation and quotas. |
| [browser.mjs](../backend/tests/browser.mjs) | Split-origin Playwright end-to-end actions using isolated data and captured mail. |
| [production-browser.mjs](../backend/tests/production-browser.mjs) | Production-mode browser, landing, mobile navigation, account forms, CSP and private-path guards. |

## Feature-to-file map

| Start with this feature | Follow these implementation and data boundaries |
| --- | --- |
| Signup, login, OTP, recovery, logout and direct destinations | [Account flows](FEATURE_FLOWS.md#registration-and-email-verification) → page script/guard → [API client](../frontend/js/api.js) → [auth router](../backend/routes/authRoutes.js) → [auth controller](../backend/controllers/authControllers.js) → Redis OTP/rate/reset and PostgreSQL users/sessions → security/browser tests. |
| Profile and academics | [Profile flow](FEATURE_FLOWS.md#student-profile-and-academic-catalogue) → profile/selectors → portal router → profile controller → academic service and catalogue tables → portal and forms tests. |
| Job creation, sharing, search, cutoff and eligibility | [Job flow](FEATURE_FLOWS.md#jobs-eligibility-and-sharing) → editor/detail/dashboard → job endpoints and service → jobs/rules and outbox → portal/recruitment/browser checks. |
| Draft, apply, resume and tracking | [Submission](FEATURE_FLOWS.md#application-submission-and-resumes) → apply/track UI → application/draft routes → validation, snapshots, storage → drafts/applications/history/outbox → application forms/serverless/browser. |
| Staff review, interview, offers, CSV | [Review flow](FEATURE_FLOWS.md#recruitment-review-and-outcomes) → applicants/review → scoped routes and controllers → transition rules/interviews/notes/audit → recruitment and historical tests. |
| Notifications and cleanup | [Event matrix](FEATURE_FLOWS.md#email-audit-and-maintenance) → mail event producers/OTP wrappers → outbox and Redis quota → worker or serverless tasks → email and retention tests. |
| Public analytics versus operational dashboards | [Landing flow](FEATURE_FLOWS.md#landing-page-and-placement-analytics) → static manifest/renderer. [Dashboards](FEATURE_FLOWS.md#student-application-tracking-and-dashboards) → dashboard controllers → role-scoped persistent records. |
| Deployment, build and database operations | [Runbook](DEPLOYMENT.md) → manifests, app entry, build, migration/backup tooling, and [operations diagrams](diagrams/OPERATIONS.md). |
