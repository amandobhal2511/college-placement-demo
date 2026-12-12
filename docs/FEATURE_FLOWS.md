# Feature flows

Read each section in order: entry and purpose, server and data path, failure and permissions, then change points and tests. The [API reference](API_REFERENCE.md) owns the detailed request shapes. [Codebase map](CODEBASE_MAP.md#feature-to-file-map) lists the entry files per feature.

## Landing page and placement analytics

- **Entry.** `/` and `/pages/index.html` serve the same public landing. The page provides signup/login, placement showcase, recruiter logo reveal, and student/staff instructions. Anchors remain on the public page.
- **How it works.** [Landing JS](../frontend/js/landing.js) reads [showcase JSON](../frontend/assets/placements/showcase.json) once. It deduplicates student records, computes company associations, renders filtered portraits and an illustrative department chart, and handles menu/recruiter disclosure. Images and styles are static. It does not query application or placement tables.
- **Rules and failures.** The department figures are illustrative; dashboard placement figures are separate. A failed showcase request leaves main navigation and account actions usable. Asset approval and privacy apply even when no database is involved.
- **Change and tests.** Update JSON, media and renderer together. For database-driven figures see [change impact](CHANGE_IMPACT.md). The [production browser suite](../backend/tests/production-browser.mjs) covers root delivery, showcase sections, interactions, CSP and restricted file paths.

## Registration and email verification

- **Entry.** [Signup](../frontend/js/signup.js) → [verification page](../frontend/js/verify-email.js) → login. Signup stores an email hint so OTP submission and resend can target the new account.
- **How it works.** `POST /auth/signup` validates input, creates a `users` row with bcrypt hash and generates a six-digit bcrypt-hashed OTP in Redis. The controller attempts direct SMTP. `POST /auth/resendOTP` replaces the hash. `POST /auth/verify-email` atomically consumes the matching unexpired OTP, commits verification and a welcome outbox row, and continues to login.
- **Rules and failures.** Public signup is student-only and accepts generic email. Mailbox verification does not verify student records. Redis/IP/user limits prevent unbounded attempts. Invalid/used codes fail. An account can survive a failed send; the verification screen offers resend and a countdown.
- **Change and tests.** [Auth controllers](../backend/controllers/authControllers.js), [OTP and rate controls](SECURITY.md), and [auth diagrams](diagrams/AUTHENTICATION.md#signup-and-email-verification). [Security tests](../backend/tests/security.test.js), [countdown tests](../backend/tests/otpCountdown.test.js), and [browser signup/OTP](../backend/tests/browser.mjs).

## Login, restoration, refresh and logout

- **Entry.** [Login](../frontend/js/login.js), [guest guard](../frontend/js/guest-guard.js) on login/signup, and [protected guard](../frontend/js/auth-guard.js) on role pages. Logout controls are in [portal helpers](../frontend/js/portal.js); global logout is on [profile](../frontend/js/profile.js).
- **How it works.** `POST /auth/login` validates verified normal account, compares bcrypt hash, clears account failure budget and sets access and refresh cookies. `GET /api/me` determines identity and role. The API client retries one eligible 401 after `POST /auth/refresh`, which rotates the hashed row in `refresh_tokens`. Cross-tab Web Locks serialize competing refresh attempts where supported.
- **Rules and failures.** Guest forms wait for the session check. A valid account gets its role destination. Protected pages send confirmed 401s to login; other errors show connection feedback. Single-device logout revokes current refresh and clears cookies. Global logout increments version and deletes all refresh rows. The landing stays public.
- **Change and tests.** Coordinate browser retry, controllers, cookies and scope. [Auth sequences](diagrams/AUTHENTICATION.md) · [Portal sessions tests](../backend/tests/portal.test.js) · [Production cookies](../backend/tests/production.test.js) · [Browser role routing](../backend/tests/browser.mjs).

## Password recovery

- **Entry.** [Forgot password](../frontend/js/forgot-password.js), [verify reset OTP](../frontend/js/verify-reset-otp.js), [reset password](../frontend/js/reset-password.js).
- **How it works.** `/auth/forgot-password` sends a direct code for verified normal users and returns a generic success for missing/unverified accounts. `/auth/verify-reset-otp` consumes the code and sets an HttpOnly reset cookie. [Reset utility](../backend/utils/passwordReset.js) stores a hashed opaque key with user/version for ten minutes. `/auth/reset-password` consumes it and updates the locked account, version and refresh rows transactionally.
- **Rules and failures.** Separate email/IP budgets, six-digit code and matching bounded passwords. Missing, expired, reused or stale sessions fail. A user can restart recovery; no automatic sign-in follows recovery.
- **Change and tests.** Preserve single use and competition checks. See [recovery diagram](diagrams/AUTHENTICATION.md#recovery-and-revocation), [security tests](../backend/tests/security.test.js), and [portal reset checks](../backend/tests/portal.test.js).

## Student profile and academic catalogue

- **Entry.** [Profile editor](../frontend/js/profile.js) and [academic selectors](../frontend/js/portal.js). Staff see the same reference hierarchy while entering job criteria.
- **How it works.** `GET /api/academics` returns active parent/child choices, `GET /api/profile` returns stored data, summary and completion, `PUT /api/profile` upserts own `student_profiles`. [Academic service](../backend/services/academicService.js) validates membership and derives completion. [Importer](../backend/scripts/import-academics.js) adds an operator-supplied hierarchy without rewriting existing rows.
- **Rules and failures.** Department, course, graduation year, student ID and roll number are required for completion. Optional specialization must match. GitHub is restricted to HTTPS on the accepted host. Identity changes reset verification fields. No staff verification UI exists; enabling the gate requires approved process. Historical shared catalogue entries can appear due to retained references.
- **Change and tests.** Check [schema](DATABASE.md), immutable [profile snapshots](../backend/services/profileSnapshotService.js), [profile/application tests](../backend/tests/applicationForms.test.js) and [operator import tests](../backend/tests/portal.test.js).

## Jobs, eligibility and sharing

- **Entry.** Staff use [job editor](../frontend/js/job-editor.js) via the admin dashboard. Students use [dashboard discovery](../frontend/js/dashboard.js) and [job details](../frontend/js/job.js).
- **How it works.** Admin job endpoints preview, create draft, edit, duplicate and transition. [Job service](../backend/services/jobService.js) validates fields, title/company filters, type/mode/location and eligible-only results. Student listing excludes expired results. Eligibility requires a complete profile, no earlier application, a published job before cutoff, matching graduation years if set, and at least one academic group if configured. Across groups the match is OR; inside each group it is AND. Optional staff verification is configuration-dependent.
- **Rules and failures.** A future deadline is required to publish. Saved changes after any application require a reason and send existing applicants an update. Status actions close, cancel, complete or archive. Completion requires final outcomes. Delete guards existing applications with 409. Duplicate makes a draft with no applicant records or deadline. [Job controllers](../backend/controllers/jobControllers.js)
- **Sharing.** The browser builds an absolute job URL from its current origin. Published jobs still accepting applications can copy it or prefill a WhatsApp draft with saved company, role, academic group labels, graduation-year rules, IST deadline and link. Missing catalogue labels fall back to the job page. No applicant data is included. A signed-out student carries a validated job UUID across login/signup/verification, then opens that job. Admin navigation follows role. Closed postings remain readable subject to scope; deadline and eligibility remain server checks. No WhatsApp Business API.
- **Change and tests.** [Job states](diagrams/RECRUITMENT.md#job-states) · [Portal job tests](../backend/tests/portal.test.js) · [Browser sharing, eligibility and deletion](../backend/tests/browser.mjs).

## Saved jobs, custom questions and drafts

- **Entry.** [Dashboard](../frontend/js/dashboard.js), [job detail](../frontend/js/job.js), [job editor](../frontend/js/job-editor.js) and [apply form](../frontend/js/apply.js).
- **How it works.** Saved-job endpoints idempotently write one `saved_jobs` row per student/job. The job editor declares at most 20 required/optional short- or long-text questions. Existing question IDs carry across edits; the [question service](../backend/services/questionService.js) checks type, IDs and answer shape. Draft APIs upsert UUID-keyed answers and cover letter per student/job into `application_drafts`. The apply form restores known questions.
- **Rules and failures.** Scope excludes draft jobs and historical records from student operations. Draft validation is structural; definitive answers are checked against latest questions on submit. A draft stores no PDF. Saving a job can lead to a deadline reminder if eligible worker criteria are met. Profile changes do not rewrite earlier application snapshots.
- **Change and tests.** Keep new question types aligned across editor, draft, validation and review. [Application-form tests](../backend/tests/applicationForms.test.js) · [Saved jobs and drafts](../backend/tests/recruitment.test.js).

## Application submission and resumes

- **Entry.** The job page opens [apply.html](../frontend/pages/apply.html). [Apply JS](../frontend/js/apply.js) displays a read-only saved profile, questions, draft, required PDF and optional cover letter. It sends form and profile version hints.
- **How it works.** `POST /api/jobs/:id/applications` uses bounded memory multipart parsing and PDF validation. [Submission controller](../backend/controllers/applicationControllers.js) locks job, checks duplicate/eligibility/cutoff and supplied versions, creates trusted snapshots, persists private PDF when enabled, inserts application/history, clears draft and queues receipt. Success opens application detail. Unique student/job prevents duplicate even under competing requests. Disk writes are compensated on rollback.
- **Download.** `GET /api/applications/:id/resume` allows the owner or scoped staff. It sends a no-store PDF attachment and audits staff downloads. Traditional mode uses a private key and volume. Simulation validates and discards bytes; `simulated`/legacy `sample` downloads use a public fictional fixture. Drafts and database dumps do not themselves contain uploaded PDF bytes. [Private storage service](../backend/services/resumeStorageService.js)
- **Rules and failures.** 4 MiB on Vercel and 5 MiB otherwise, one nonempty unencrypted PDF with parser checks. Invalid, stale, duplicate, closed, scoped-out or ineligible submissions fail. Missing or removed files return a safe error. Students cannot edit finalized submitted form answers. See [resume diagram](diagrams/DATA.md#resume-storage).
- **Change and tests.** Keep multipart handling, transaction, snapshots, public projections, rollback and private downloads aligned. [Application-form tests](../backend/tests/applicationForms.test.js) · [Serverless simulation](../backend/tests/serverless.test.js).

## Student application tracking and dashboards

- **Entry.** [Dashboard](../frontend/js/dashboard.js), [applications list](../frontend/js/applications.js), [application detail](../frontend/js/application.js). Staff overview is [admin dashboard](../frontend/js/admin-dashboard.js).
- **How it works.** Student dashboard reads own status counts, recent history and eligible jobs. Application detail shows submitted profile/answers, status history and interview details. Students can withdraw at permitted stages or respond to issued offers through `POST /api/applications/:id/:action`. Staff dashboard groups scoped postings by company name and reports applicant counts, offers, accepted and joined outcomes. The two dashboards query [dashboard controllers](../backend/controllers/dashboardControllers.js).
- **Rules and failures.** Student reads are owner scoped and exclude historical actors. Withdrawal preserves history and the duplicate constraint. Offer response must match current stage. Removed documents leave outcome/history and an explanatory display.
- **Change and tests.** Do not source public landing analytics from these privileged responses. [Tracking and dashboard tests](../backend/tests/portal.test.js) · [Browser tests](../backend/tests/browser.mjs).

## Recruitment review and outcomes

- **Entry.** [Applicants](../frontend/js/applicants.js) loads the scoped job list. The shared [application review script](../frontend/js/application.js) selects staff routes on the [review screen](../frontend/pages/review.html).
- **How it works.** Staff filter applicant results in the browser by name/email, status, graduation year and department. Detail displays submitted values, interviews and private notes. [Recruitment controllers](../backend/controllers/recruitmentControllers.js) upsert interviews, add notes and perform atomic bulk change for 1–100 applicants. [Status service](../backend/services/recruitmentService.js) writes history, audit and mail and cancels scheduled interviews for terminal outcomes.
- **Rules and failures.** Transitions include shortlist, interview, selection, offer and joined outcomes. Staff can take permitted status actions; student offer responses are separately constrained. Rejected applicants can be reopened only through explicit reasoned action in a published/closed round. The shared interface shows allowed statuses. Stale or disallowed bulk members abort the batch. Notes remain staff-only. Interview inputs use IST labels and timezone-qualified API timestamps.
- **Change and tests.** [State diagram](diagrams/RECRUITMENT.md#application-states) · [Recruitment tests](../backend/tests/recruitment.test.js) · [UI review tests](../backend/tests/browser.mjs).

## Applicant CSV export

- **Entry and flow.** **Export filtered CSV** on the staff applicants page calls scoped `POST /api/admin/jobs/:id/export-audit`. Then [applicants.js](../frontend/js/applicants.js) constructs a UTF-8 BOM CSV from the filtered list and creates a browser download. The columns are name, email, department, graduation year, status and applied time.
- **Rules and failures.** Quoted/escaped cells have leading formula-like characters prefixed. The audit represents intent, with a job ID. There is no server-generated export, Excel template, resume attachment, or recruiter access. Files downloaded by staff require their own data handling and retention controls.
- **Change and tests.** See [export impact](CHANGE_IMPACT.md#recruitment-and-feedback). Add scoped export tests for selected fields, spreadsheet safety and filtering when changing this contract. Existing applicant access coverage is in [browser](../backend/tests/browser.mjs) and [historical scope tests](../backend/tests/historicalData.test.js).

## Email, audit and maintenance

Mail transport builds text and escaped HTML with optional portal link from configured identity/origin. [Email wrappers](../backend/services/emailService.js) supply OTP content. [Domain mail](../backend/services/recruitmentService.js), controllers and the worker assemble recruitment event content.

| Event | Delivery path and conditions |
| --- | --- |
| Signup OTP and resend | Direct awaited send. Signup can persist account with `email_sent: false`. Resend replaces previous hash. |
| Forgot password OTP | Direct awaited send for verified normal account. Reset-verification and successful password reset themselves do not enqueue confirmation mail. |
| Verified email | Queued welcome in same transaction. |
| Published job | Queued announcement to verified normal students with opt-in and matching eligibility. Applies on publish and validated direct published creation. |
| Edits after applications exist | Queued update to existing scoped applicants with entered reason. An edit without applicants produces no job-update email. |
| Job close, cancel, complete, archive | Queued job notice to scoped applicants. Cancellation can also generate status changes for unresolved applications. Worker deadline closure and configured archive queue notices. |
| Application submitted | Queued receipt with tracking link. |
| Status change, bulk transition, reopen, withdraw, offer response | Queued student status notice when actual status changes; same-status operation does not emit a new change event. |
| Interview create/update | Queued interview notice. A move into interview can also generate a status email. |
| Scheduled interview and saved-job cutoff | Worker scans the next 24 hours and queues deduplicated reminders where applicable. Saving itself does not send immediate email. |
| Login/logout, draft, view, private note, CSV, copy/share | No dedicated email event. A qualifying Vercel response may deliver older pending outbox rows. |

[Worker](../backend/jobs/recruitmentWorker.js) rechecks account/link scope, claims due or stale items with row locking and skip-locked, and tracks attempts, locks and state. SMTP failures retry with capped backoff up to six ordinary attempts. Exhausted daily budget defers delivery without spending another ordinary attempt. Traditional startup ticks every minute and schedules unverified cleanup; Vercel uses qualifying successful JSON responses and authenticated daily cron, with bounded work. Test capture uses JSON transport and sends no real mail. Lower traffic can delay reminders/delivery.

Business audit, status history and retirement controls are documented in [Security](SECURITY.md#audit-and-monitoring) and [Database](DATABASE.md). The manager-only retention action requires a configured period, eligible finished round and reason, then revokes access and attempts physical unlink. No operator retention workflow is inferred from the existence of an endpoint. [Email/maintenance tests](../backend/tests/recruitment.test.js) · [Serverless tests](../backend/tests/serverless.test.js) · [Operational settings](DEPLOYMENT.md#authentication-and-email-operations).
