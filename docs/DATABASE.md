# Database

[Schema definitions](../backend/models/schema.js) describe 19 application tables. [Committed SQL and snapshots](../backend/drizzle) describe how a database reaches that schema. The [ER diagrams](diagrams/DATA.md) show cardinalities, keys and delete rules. This is source documentation. Actual schemas, ledger state, grants and row counts are operator verification.

## Conventions

The database uses UUID keys with random defaults unless noted. `student_profiles.user_id` is a shared primary key and foreign key. Required timestamps default to now where declared. A timestamp without time zone and a timestamp with time zone are different database types. The time-qualified deadline/interview/expiry and application history fields have explicit types in the schema. Read the column definition before converting date values. UUID foreign keys do not imply role or academic hierarchy validation.

In the table below, **cascade** deletes the dependent row, **restrict** prevents deleting a referenced parent, and **set null** keeps the child while clearing the link. Primary keys and unique constraints create indexes. Additional named workload indexes are listed separately.

| Table | Fields/defaults and key constraints | Relationships, readers/writers and retention |
| --- | --- | --- |
| `users` | UUID PK, unique normalized varchar email, bcrypt hash, role enum defaults `user`, scope defaults `all`, auth version 0, email verified false, timestamps. | Optional historical workspace FK cascade. Signup creates a student; operator script provisions staff with assigned default. Auth, scope, profiles and history use this table. Traditional cleanup only targets old unverified normal accounts. Restrict FKs can prevent deletion. |
| `refresh_tokens` | UUID PK, user/session UUIDs, unique SHA-256 token hash (64), expiry and creation timestamps with time zone. Session ID has a random default and persists across rotation. | User FK cascade. Auth creates and rotates rows, logs out a token, and revokes all rows on password reset/logout-all. Expiry blocks use; there is no separate expired-row sweeper in the inspected code. |
| `departments` | UUID PK, unique name, optional description, active true, timestamps. | Referenced by courses, profiles and eligibility with restrict. Importer adds reference rows. Academics hides inactive references. |
| `courses` | UUID PK, department, name, degree level, optional duration years, active true, timestamps. Unique department/name. | Department FK restrict. Profiles/specializations/eligibility restrict parent deletion. |
| `specializations` | UUID PK, course, name, optional description, active true, timestamps. Unique course/name. | Course FK restrict. Optional profile/eligibility references restrict deletion. |
| `student_profiles` | User UUID PK/FK, academic UUIDs, nullable contact/links, identifiers/year, verification metadata, legacy resume/participation fields. Verification pending, participation and job email opt-in true. | User cascade; academic FKs restrict; optional verifier user set null. Profile controller upserts, completion and eligibility read it, application snapshot copies values. Login mailbox verification and staff record verification differ. |
| `companies` | UUID PK, unique name, optional website/description/contact and verified timestamp, creation/update timestamps. | Jobs can reference it with restrict. Retained directory data. Normal job writes set `company_id` null and use text company name. |
| `jobs` | UUID PK, required admin/title/company/description/type/mode, optional company ID/location, numeric salary columns, timezone deadline, status draft, details JSONB {}, questions JSONB [], close/completion/archive metadata. | Admin and optional company FKs restrict. Eligibility/saved/drafts cascade on deletion. Applications restrict. Controllers validate lifecycle; mail/maintenance/dashboard depend on status/deadline and ownership. |
| `job_eligibility` | UUID PK, required job, optional department/course/specialization, check requires at least one criterion. | Job cascade; academic FKs restrict. Within-row requirements are AND, rows are OR, graduation-year filter is separate. Job write replaces the set transactionally. |
| `applications` | UUID PK, student/job IDs unique together. Status pending, applied and updated timestamps. JSONB `profile_snapshot`, `question_answers`, `job_snapshot`; optional cover letter, reporting values and deletion mark. Private key unique when present, filename/size and `resume_kind` uploaded; legacy URL retained. | Student/job FKs restrict. Controllers insert and update lifecycle. Snapshots preserve original submitted data until approved removal. Interview, notes and status rows depend on application ID. |
| `saved_jobs` | UUID PK, unique student/job pair and timezone creation time. | Both parents cascade. Student upserts/deletes, deadline worker reads saved rows for reminders. |
| `application_drafts` | UUID PK, unique student/job pair, answers JSONB {}, cover letter and updated timestamp. | Both parents cascade. Student upserts, submission deletes own matching draft. Resume is not serialized here. |
| `application_status_history` | UUID PK, required app and actor, nullable old status, required new status, optional note, timezone creation timestamp. | Application cascade; actor restrict. Written with submissions and transitions. History remains after document removal; access filters historical actors. |
| `internal_notes` | UUID PK, required app and note text, optional author, timezone creation time. | Application cascade; author set null. Staff only; retention clears eligible notes without touching quarantined actors. |
| `interviews` | UUID PK, application, title, timezone start, venue/link, duration 30, status scheduled, update time. | Application cascade. Staff schedule/update; terminal transitions cancel scheduled rounds. Reminders use intervals and deduplication keys. |
| `audit_events` | UUID PK, optional actor UUID, action, optional entity UUID, details JSONB {}, timezone creation time. Entity UUID has no FK. | Actor set null. Staff/workers insert workflow records. Audit entries can outlive referenced records. No audit UI or explicit purge policy. |
| `email_outbox` | UUID PK, unique event key, optional recipient user, recipient/subject/body/link, pending status, attempts 0, availability, lock, sent, error and creation fields. | Recipient set null. Controllers/workers queue and update. Scope rechecks user, stored mailbox and known link targets before claim; out-of-scope rows stay untouched. No configured generic outbox deletion. |
| `notifications` | UUID PK, user, title/message/type, optional job/app links, unread flag and creation timestamp. | User cascade; job/app set null. Schema retained. No active feed or portal route consumes it. |
| `demo_workspaces` | UUID PK, required timezone expiry and creation default. | Legacy users may reference via cascade. Normal users have no tag. No new workspaces or expiry/reset worker. Keep archived references until separate audit and approval. |

Non-unique workload indexes from [the index migration](../backend/drizzle/20261122090537_recruitment_indexes/migration.sql) are `applications_job_status_idx`, `email_outbox_delivery_idx`, `interviews_status_time_idx` and `jobs_admin_status_idx`. The corresponding ordered keys are job/status, status/available time, status/start time and admin/status.

## Statuses and SQL contracts

The only role enum here is PostgreSQL `role` with `admin` and `user`. Scope strings `assigned` and `all` are checked at request time. Job and application statuses are varchar fields constrained by workflow code. See [job and application state diagrams](diagrams/RECRUITMENT.md). Interviews use `scheduled`, `attended`, `no_show`, `cancelled`. Mail uses `pending`, `sending`, `sent`, `failed`. Resume metadata distinguishes `uploaded`, `simulated` and historical `sample`. These are domain values, not independent PostgreSQL enums.

Persisted status may lag the deadline worker. Server-side eligibility computes cutoff against time directly. A profile rule can refer only to a department, so adding courses to that department can widen the match. Full hierarchy and active-reference validation live in [academicService.js](../backend/services/academicService.js).

## Connections, migrations and recovery

[Connection setup](../backend/models/drizzle.js) loads config, creates a bounded pg pool (max one in Vercel, ten otherwise), and wraps it with Drizzle. [TLS options](../backend/utils/databaseOptions.js) preserve loopback dev connections and enforce non-loopback verification, including the checked-in public CA for Supabase hosts.

| Migration | Change |
| --- | --- |
| [Baseline](../backend/drizzle/20261017064137_bright_toad_men/migration.sql) | Accounts, sessions, academic catalogue, profile, jobs/rules, applications, saved jobs, notifications and status history. |
| [Application forms](../backend/drizzle/20261120055625_application_forms/migration.sql) | Custom questions, submitted profile and answers, resume keys/meta and student identifiers/GitHub. |
| [Recruitment lifecycle](../backend/drizzle/20261122083623_recruitment_lifecycle/migration.sql) | Posting snapshot and lifecycle/retention support, drafts, interviews, private notes, audit and outbox. |
| [Recruitment indexes](../backend/drizzle/20261122090537_recruitment_indexes/migration.sql) | Adds the four query indexes above. |
| [Retained reporting](../backend/drizzle/20261126132201_retained_reporting/migration.sql) | Retains graduation year and department beside application records. |
| [Historical workspace tags](../backend/drizzle/20261202142712_demo_workspaces/migration.sql) | Adds workspace table/tag, auth version and resume kind. Current normal-only code preserves them. |

[Migration runner](../backend/scripts/migrate.js) uses an advisory lock and Drizzle ledger. [Legacy reconciliation](../backend/scripts/migrationCompatibility.js) fingerprints a trusted baseline before recording a missing baseline entry. Drift fails instead of guessing. The [deployment wrapper](../backend/scripts/migrate-deployment.mjs) requires a session-mode migration connection and restricts Data API table/sequence privileges for unprivileged roles. Review the [deployment runbook](DEPLOYMENT.md#connections-and-additive-migrations) for backup, privileges and release approval.

Transactions and row locks coordinate job edits/closure/application submission, stage changes and outbox claims. Application submission checks one-per-round before insert and relies on the unique constraint under concurrency. It writes profile/answer/posting snapshots using server-trusted values, history and mail in one transaction. Disk writes are coordinated with compensating cleanup. Filesystem writes are outside PostgreSQL's atomic guarantee. See [resume and application flows](FEATURE_FLOWS.md#application-submission-and-resumes).

[Academic import](../backend/scripts/import-academics.js) is additive by department name and nested course/specialization names. Preserve UUIDs and references; source JSON is private operator input. [Offline backup](../backend/scripts/backup.js) exports a custom database dump, private resumes and manifest. Rehearse restore into a disposable database. Preserve historical snapshots and apply retention separately from job closure. See [recovery](DEPLOYMENT.md#traditional-hosting-and-recovery) and [migration tests](../backend/tests/migrations.test.js).
