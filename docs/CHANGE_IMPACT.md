# Change impact guide

Start with the existing [feature flow](FEATURE_FLOWS.md) and [API contract](API_REFERENCE.md). Trace caller → authorization → write → history and mail → reader. The work below is planning guidance. Proposed endpoints and structures are candidates, subject to separate requirements.

Use the named tests from the [test map](CODEBASE_MAP.md#tests). Update the relevant feature flow and codebase map whenever behavior or responsibilities change. In the tables, “schema” means review the [database contract](DATABASE.md) and additive migrations. Any affected [diagram](diagrams/README.md) is part of the same change.

## Identity, profiles and eligibility

| Change | Start here and follow through | Data, risks, verification and docs |
| --- | --- | --- |
| New user role or HOD panel | `roleEnum` → provisioner, login/guest/protected guards, portal routes and scopes, navigation and dashboard screens. | New enum/grant model would need a migration. Confirm department boundaries, reads/writes and approval with faculty. Regress ownership, role crossing, historical isolation and provisioning. Update API, Database, Security and auth/system diagrams. |
| Student profile field | `profile.html` and `profile.js` → `PUT /api/profile` → validation/completion and snapshot projection → apply/review/exports as warranted. | Column likely needs additive nullable migration. Preserve legacy completion and saved snapshots. Minimize personal info and test both existing/new records. Update Database, API and application flow. |
| Academic eligibility | `job-editor.js`, `job.js`, `apply.js` → job/academic services → discover, detail, submission, preview and announcement recipients. | Reuse `job_eligibility` and `jobs.details` if shape is unchanged. Preserve hierarchy, date, recheck and existing application history. Test match/no-match, deprecated references and sends. Update API, Database and recruitment diagrams. |
| Account session behavior or token lifetime | `api.js` and guards → auth routes/controller → JWT utility, refresh service, Redis reset keys and cookie option sites. | Align JWT, cookie and DB expiry, locking, versioning and logout. A duration change alone need not migrate schema. Regress concurrent refresh, redirect validation, revocation, scope and cookie flags. Update Security, API, deployment and auth diagrams. |
| Moderation, suspension or restoration | Account checks and versioning → auth, refresh, recovery, protected API and outbox checks → proposed authorized operator controls. | Likely new state/history schema. Define evidence, expiry, appeals, actor accountability and migration of existing users first. Regress recovery, revoked sessions, history and notification selection. Update Security, API, Database, Roadmap. |

## Application forms and submissions

| Change | Start here and follow through | Data, risks, verification and docs |
| --- | --- | --- |
| New custom question type | `job-editor.js` → `questionService` → apply/draft/review/export adapters → saved question and answer shapes. | JSONB change may suffice. Version or normalize shapes so old snapshots still render. Check validation, draft reopen, encoding and required limits. Update API, Database and application diagram. |
| Modify new submission | `apply.js` → multipart route/middleware → `submitApplication` → eligibility, questions, snapshots, history/outbox, files. | Maintain row locks, stable versions and one-per-job constraint. Additive migration only if required. Verify late/duplicate/stale cases and rollback. Update API and submission/resume diagrams. |
| Edit existing application, individual or all applicants for a job | Student application UI → proposed permission check/endpoint → applicant identity, job gate, state restriction, snapshot/version service and audit. | Likely revocable grant and revision records if approved. Preserve original snapshot. Test expiry, permission intersection, concurrent edits, staged file replacement and later status restrictions. Update API, Database, Security and recruitment diagram. |

## Recruitment and feedback

| Change | Start here and follow through | Data, risks, verification and docs |
| --- | --- | --- |
| Recruitment transitions | `recruitmentService.transitions`/`finalStatuses` → individual/bulk routes, reopen/withdraw/respond, interview effects and completion rules → UI/dashboard/email. | Status strings are application-domain values. Migrate existing rows only with explicit compatibility plan. Test forbidden transitions, rollback, audit/history, final counts and mail. Update Database, API and state diagram. |
| Job modification notices | `job-editor.js` → `PUT /api/admin/jobs/:id` → `updateJob`, before/after audit and `notifyApplicants`. | Current reason rule and automatic mail already exist. Proposed description, send/no-send choice and decision history may fit audited payload or require new records. Test both decisions and required fields. Update API, Feature Flows and job/email diagrams. |
| Email templates or SMTP provider | Message producers in auth/job/application/recruitment/worker code → `emailService` and `mailTransport` → `emailPolicy`, quota and SMTP configuration. | No schema change for templates/provider alone. Preserve escaping, URL scopes, retry, timeout, quota, test capture and privacy. Verify successful/failed acceptance and delayed outbox. Update Deployment, Security and email diagram. |
| CSV or Excel | `applicants.js` filters and export → audit endpoint → application snapshot projection, optional server export. | No schema change for more existing fields. Protect formula cells, old snapshots, source PII, and export permissions. Confirm formats before extending. Add export lab coverage and update API/Feature Flows/Security. |
| Recruiter access | Staff job/applicant page → proposed narrow grant and read-only list → scoped applicant projection and document authorization. | Likely grant expiry/revocation and access audit schema. No role assumption. Validate recipient, job and row scope, cohorts, PII, and downloads with revoked grants. Update API, Database, Security, roadmap and trust-boundary diagram. |
| Audit expansion | `audit` helper and workflow transactions → authorized reader/report if approved. | Existing JSONB details may suffice. Avoid storing credentials, personal answers or raw tokens. Verify event idempotence, actor attribution, scope and retention. Update Security/Database and affected workflow. |

## Infrastructure, UX and retirement

| Change | Start here and follow through | Data, risks, verification and docs |
| --- | --- | --- |
| Replace Redis | `redis.js` → all OTP/reset/rate/mail-budget consumers. | Reproduce TTL/atomic compare-delete and GETDEL, single-use semantics, failure classes, no ambiguous replay, request scope. No PG schema change. Test concurrency/outages and config. Update Architecture, Security, Deployment and system/auth diagrams. |
| Replace PostgreSQL host | `databaseOptions`, `drizzle.js`, operator connections and migrations/backup tools. | Same engine need not change schema. Test TLS, grants, ledger/restore and pool limits. Preserve transaction locks and applicant constraints. Update Deployment and data/operations docs. |
| Change PDF storage | Upload/apply, storage service, download, retention worker, backup and Vercel policy. | Potential new provider/key metadata. Preserve `sample`/`simulated` and existing uploaded files. Test caps, ACL, rollback, safe deletion and restore. Update Deployment, storage diagram, API/Database/Security. |
| Redesign internal UI | Start with HTML and feature script, `portal.js`/`ui.js` and shared styles; keep guards and data endpoints. | Usually no migration. Preserve role gating, accessible controls, feedback, URL state, keyboard and mobile interactions. Run both browser suites. Update frontend map/flows if behavior or ownership changes. |
| Make public analytics database-driven | `index.html`, `landing.js` and showcase manifest → proposed reviewed publication projection and ingestion. | Likely approved publication data model. Treat private dashboard and public views separately. Verify anonymity/permissions and cache behavior. Update API, Database, roadmap, frontend/data diagrams. |
| Move to university infrastructure | Traditional server/build, approved reverse proxy, local service adapters, operator tools and backup. | No automatic schema change. Confirm disk/SMTP/durability, TLS, trusted proxy, scheduler, migration and restore. Run production-mode browser and isolated deployment rehearsal. Update Deployment and proposed/current diagram labels. |
| Remove obsolete feature | Inventory route references, HTML/JS/CSS, service imports, stored data, migration snapshots, queued event/path checks, tests, CI and config. | Confirm no active or compatibility consumer. Deprecate API and data paths explicitly. Preserve old migrations and backups; schema removal requires separate reviewed migration. Regress affected reads/writes and current navigation. Remove stale docs, update map and diagrams. |

Before deleting a possibly obsolete component, verify calls from dynamic UI, server tasks and operator paths. Record evidence and rollback. Retained schema such as historical workspaces, notifications or companies needs a data policy and approval even when no feature screen exists.
