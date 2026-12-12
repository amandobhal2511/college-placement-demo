# API reference

The [application](../backend/app.js) mounts [auth routes](../backend/routes/authRoutes.js) at the root and [portal routes](../backend/routes/portalRoutes.js) at `/api`. See [request order](diagrams/SYSTEM.md#backend-request-lifecycle), [security](SECURITY.md) and [feature flows](FEATURE_FLOWS.md). HTML and static asset routes are outside this API inventory.

## Shared contract

- Body fields below use `application/json` unless multipart is stated. No body is required for GET or actions with no listed fields. Resource identifiers are UUIDs. Job list filters are optional unless stated.
- **Session** means a verified normal account. The server prefers the HttpOnly access cookie and falls back to the token from the Authorization header. API clients should send a Bearer header. The browser uses cookies. **Student** is `user` and accesses their own profile, drafts and applications. **Staff** is `admin` and needs job scope. **Manager** is staff with `admin_scope=all`. Normal/historical scope checks apply before handlers.
- Successful JSON includes `success: true` and the fields shown. Errors usually include `success: false` and `message`, with some auth middleware returning only `message` or `error`. Common statuses are malformed input `400`, missing or invalid session `401`, forbidden role/origin `403`, missing or inaccessible record `404`, business/data conflict `409`, oversize upload `413`, rate limit `429`, internal error `500`, and Redis unavailable `503`.
- Auth limits use 600-second windows and Redis. Limits and middleware order are in [Security](SECURITY.md#rate-limits-and-redis-failure). Portal routes have no general route-level rate limiter. Origin checks and production cache/security headers still apply.

## Public and internal

| Method and route | Access, input and output | Implementation and effects |
| --- | --- | --- |
| `GET /health` | Public. `200 { success }`. | Responds without probing data services. [App](../backend/app.js) |
| `GET /public/config` | Public. `200 { demo, simulateResumeStorage, maxResumeBytes }`. `demo` is always false. | Reads configuration, no DB lookup. [App](../backend/app.js) |
| `GET /internal/maintenance` | Internal bearer secret. `401` if missing/invalid, otherwise `200 { success }` on success. | Runs bounded maintenance and, if enabled, bounded outbox delivery. Reads/writes jobs, applications, interviews, saved jobs, mail and audit records. [Serverless tasks](../backend/services/serverlessTasks.js) · [Tests](../backend/tests/serverless.test.js) |

## Authentication

Auth handlers live in [authControllers.js](../backend/controllers/authControllers.js). Validated email uses generic provider syntax and lower-case normalization. Passwords are at least eight characters and at most 72 UTF-8 bytes. OTPs are six-digit strings. See the [auth diagrams](diagrams/AUTHENTICATION.md) and [security tests](../backend/tests/security.test.js).

| POST route | Access and JSON body | Success, limits and effects |
| --- | --- | --- |
| `/auth/signup` | Public. `name, email, password`. Optional role may only be `user`. | `201 { user, email_sent, message }`, where `user` is an array of returned public account fields. Inserts an unverified user, stores a Redis verification hash and attempts SMTP. Failed send can leave the account created with `email_sent: false`. `409` duplicate. Signup and shared auth IP buckets. |
| `/auth/verify-email` | Public with `email, otp`. Validates and resolves normal account before the user-keyed limiter. | `200 { message }`. Atomically consumes OTP in Redis, verifies the DB account and queues welcome mail. `400` bad/expired code, `404` missing user. Shared auth IP and verify per user. |
| `/auth/resendOTP` | Public with `email` and a normal account lookup. | `200 { message }`. Replaces the Redis hash and awaits SMTP. `404` missing user. Shared auth IP and resend per user. |
| `/auth/login` | Public with `email, password`. | `200 { user, message }` and access/refresh cookies. bcrypt compares hash, success clears account attempt key and inserts hashed refresh row. `401` invalid credentials, `403` unverified normal account. Login IP and account buckets. |
| `/auth/refresh` | Refresh cookie. | `200 { message }` and rotated cookies. Finds valid hashed row, checks normal verified account and rotates with a compare-and-update. `401` invalid, expired, revoked or lost rotation. Refresh IP bucket. |
| `/auth/forgot-password` | Public with `email`. | `200 { message }` generic for missing/unverified accounts. For verified normal users stores reset OTP hash and awaits SMTP. Shared auth IP and email bucket. |
| `/auth/verify-reset-otp` | Public with `email, otp`. | `200 { message }` and ten-minute reset cookie. Consumes reset OTP, stores a hashed reset session with account version. `400` invalid/expired. Shared auth IP and email bucket. |
| `/auth/reset-password` | Reset cookie plus `password, confirmPassword`. | `200 { message }`, clears reset cookie. Consumes session, locks/checks version, hashes new password, increments version and deletes refresh tokens. `400` missing/invalid session or invalid body. Reset IP bucket. |
| `/auth/logout` | Access session. | `200 { message }`. Revokes the refresh cookie's token row when present and clears both auth cookies. |
| `/auth/logout-all` | Access session. | `200 { message }`. Increments account version and deletes all account refresh tokens in a transaction. Clears cookies. |

## Account, academics and dashboards

| Method and route | Access and input | Success and effects |
| --- | --- | --- |
| `GET /api/me` | Session. | `{ user }` with id/name/email/role/admin scope. Browser role authority. [Profile controller](../backend/controllers/profileControllers.js) |
| `GET /api/academics` | Session. Optional `department_id` and `course_id`. Course requires its department. | `{ departments, courses, specializations }` contains active references, with child lists populated according to filter. [Profile controller](../backend/controllers/profileControllers.js) |
| `GET /api/profile` | Student. | `{ profile, summary, completion }`. Stored profile may be absent. [Profile controller](../backend/controllers/profileControllers.js) |
| `PUT /api/profile` | Student. Department/course UUIDs, optional specialization, graduation year, student ID and roll number; optional phone, GitHub, LinkedIn, portfolio and boolean `job_email_opt_in`. | `{ message, profile, completion }`. Upserts profile. Validates active hierarchy, identifiers, year and URLs. Identity changes reset staff verification fields. [Profile controller](../backend/controllers/profileControllers.js) |
| `GET /api/dashboard` | Student. | `{ profile, completion, counts, activity, jobs }`. At most ten recent history entries and six eligible jobs. [Dashboard controller](../backend/controllers/dashboardControllers.js) |
| `GET /api/admin/dashboard` | Staff. | `{ totals, companies }`. Aggregates scope-aware jobs/applications, students, offers, accepted and joined placements. Groups by normalized company name. [Dashboard controller](../backend/controllers/dashboardControllers.js) |

See [portal tests](../backend/tests/portal.test.js) and [application-form tests](../backend/tests/applicationForms.test.js).

## Jobs and bookmarks

For job writes supply `title, company_name, description, job_type, work_mode`, optional location, expected salary, `details`, eligibility groups, `application_questions`, and deadline as a timezone-qualified timestamp. Graduation years live in `details.graduation_years`. A published job needs a future deadline. Job type and work mode are required strings. Each question has a label up to 300 characters, type `short_text` or `long_text`, and a boolean `required`. Include its UUID when editing an existing question and omit it when adding one. Maximum 20 questions and 50 eligibility rows. See [job service](../backend/services/jobService.js), [question service](../backend/services/questionService.js) and [job controllers](../backend/controllers/jobControllers.js).

| Method and route | Access and input | Success and effects |
| --- | --- | --- |
| `GET /api/jobs` | Student. `q, job_type, work_mode, location, status, eligible`. | `{ jobs }`. Normal published opportunities before deadline. `eligible=true` narrows to actionable matches. |
| `GET /api/jobs/:id` | Student. | `{ job }`, including effective status, eligibility and eligibility result. Drafts and quarantined jobs unavailable. Closed jobs may be viewed. |
| `GET /api/admin/jobs` | Staff. Same text, type, mode, location and status filters. Omit the student-only `eligible` filter. | `{ jobs }` scoped to assignment or manager. |
| `GET /api/admin/jobs/:id` | Staff with job scope. | `{ job }` including draft, questions and rules. |
| `POST /api/admin/jobs/preview` | Staff. Job input. Validates with draft rules, ignoring submitted question IDs. | `{ job, matching_students }`. Validates and counts; read-only preview. |
| `POST /api/admin/jobs` | Staff. Job input. Defaults to draft; create also accepts validated published or closed status. | `201 { job }`. Inserts posting/rules, audits and queues notices when initially published. |
| `PUT /api/admin/jobs/:id` | Scoped staff. Job input with unchanged persisted status; `change_reason` required after an application exists. | `{ job }`. Locks job, updates rules, records before/after audit and queues update mail when applicants exist. Snapshots remain readable. |
| `POST /api/admin/jobs/:id/duplicate` | Scoped staff. | `201 { job }`. Creates draft with no deadline or applicants, copied question definitions and eligibility. |
| `POST /api/admin/jobs/:id/:action` | Scoped staff. `publish, close, cancel, complete, archive`. Optional `reason` except cancellation requires it. | `{ job }`. Validates lifecycle, deadline/final outcomes, audits and queues notices. Cancellation closes unresolved applications. Unknown action `404`. |
| `DELETE /api/admin/jobs/:id` | Scoped staff. | `{ message }`. Audits and deletes only with no applications. `409` otherwise. |
| `GET /api/saved-jobs` | Student. | `{ jobs }` joined to that user's saved rows. |
| `PUT /api/saved-jobs/:id` | Student. Existing visible non-draft job. | `{ success }`. Idempotent insert. |
| `DELETE /api/saved-jobs/:id` | Student. Existing visible non-draft job. | `{ success }`. Deletes that student's saved row. |

Sharing is generated by the browser, without an API endpoint. See [job editor](../frontend/js/job-editor.js), [saved jobs controller](../backend/controllers/recruitmentControllers.js) and [job tests](../backend/tests/portal.test.js).

## Applications, resumes and recruitment

| Method and route | Access and input | Success and effects |
| --- | --- | --- |
| `GET /api/jobs/:id/draft` | Student. Existing non-draft job. | `{ draft }` or null for own draft. |
| `PUT /api/jobs/:id/draft` | Student. `answers` keyed by UUID, up to 20 strings (up to 5000 each), optional `cover_letter`. | `{ message }`. Upserts private draft. Full job-question checks occur on submission. |
| `POST /api/jobs/:id/applications` | Student. Multipart `resume` (one PDF), optional `answers` JSON, `cover_letter`, `profile_version` and `form_version`. | `201 { message, application }`. Validates PDF and question answers (500 characters for short text, 5000 for long text), rechecks eligibility/deadline/duplicates, stores snapshots and initial history, clears draft, queues receipt. `409` duplicate, ineligible or supplied stale version. `413` size. |
| `GET /api/applications` | Student. | `{ applications }` with own application/job pairs. |
| `GET /api/applications/:id` | Student owner. | `{ application, job, history, interviews }`. |
| `GET /api/applications/:id/resume` | Student owner or scoped staff. | PDF attachment, no-store. Uploaded file or fictional sample as applicable. `404` missing/removed; staff download audited. |
| `POST /api/applications/:id/:action` | Student owner. `withdraw` or `respond`. Respond body `status` = `offer_accepted` or `offer_declined`. | `{ application }`. Transaction changes status/history and queues notices. `409` disallowed stage. |
| `GET /api/admin/jobs/:id/applications` | Scoped staff. | `{ job, applicants }` with application/student and allowed-status metadata. Filtering/paging is client-side. |
| `GET /api/admin/applications/:id` | Scoped staff. | `{ application, job, history, interviews, notes, student, allowed_statuses }`. |
| `PUT /api/admin/applications/:id/status` | Scoped staff. `status` and optional student-visible `note` up to 2000. | `{ application }`. Checks lifecycle, writes history/audit and queues status mail on change. |
| `POST /api/admin/applications/:id/reopen` | Scoped staff. `reason` required, up to 2000. | `{ application }`. Rejected → under review for published/closed jobs, with audit/history/mail. |
| `POST /api/admin/applications/:id/notes` | Scoped staff. `note` required, up to 5000. | `{ success }`. Inserts private note and audit event. |
| `POST /api/admin/applications/:id/interviews` | Scoped staff. `title, starts_at, location`, optional `duration_minutes` (5–480, default 30), `status`, existing interview `id`. | `{ interview }`. Checks stage and scheduled time; creates/updates interview and queues notice. A scheduled interview moves application to interview status. |
| `POST /api/admin/jobs/:id/bulk-status` | Scoped staff. `ids` of 1–100 distinct applications, `status` and optional `note`. | `{ success }`. Locks scoped members and validates every transition before changing any. |
| `POST /api/admin/jobs/:id/export-audit` | Scoped staff. | `{ success }`. Logs export intent. Browser generates the filtered CSV. |
| `POST /api/admin/jobs/:id/remove-documents` | Manager with job scope. `reason` required. | `{ removed, message }`. Requires configured retention interval and eligible finished job. Revokes access, clears submitted documents and notes, then attempts cleanup. `409` too soon or disabled. |

[Application controllers](../backend/controllers/applicationControllers.js) · [Recruitment controllers](../backend/controllers/recruitmentControllers.js) · [Status service](../backend/services/recruitmentService.js) · [Application-form tests](../backend/tests/applicationForms.test.js) · [Recruitment tests](../backend/tests/recruitment.test.js)

## Fictional examples

From a local shell, request health and inspect the unauthenticated job detail response.

```powershell
curl.exe -i http://localhost:8000/health
curl.exe -i http://localhost:8000/api/jobs/00000000-0000-4000-8000-000000000001
```

Health returns `200 {"success":true}`. With no session the job request returns `401 {"success":false,"message":"You are not Authenticated"}`. The UUID is fictional. Use a disposable job and signed-in student for the successful case.
