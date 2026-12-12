# Roadmap and status

This page records work status and requirements. Feature development is outside the documentation task. No proposal below authorizes code or infrastructure changes.

## Completed in the current codebase

- Public landing and static showcase with clearly labelled illustrative department counts.
- Student signup/email OTP, login, recovery, refresh and logout; operator-only staff accounts and assignment scoping.
- Academic profiles, eligibility, job publishing and deadlines, safe direct links and WhatsApp drafts.
- Custom text questions, drafts, trusted snapshots and private local resume handling.
- Staff applicant review, current filtered CSV, status history, interview and placement outcomes, private notes, audit and email outbox.
- Same-origin deployment configuration, Vercel simulation, scheduled maintenance and isolated tests.

See [implemented feature flows](FEATURE_FLOWS.md), [API reference](API_REFERENCE.md) and [deployment limitations](DEPLOYMENT.md).

## Requested next requirements

| Area | Requested workflow and decisions still needed |
| --- | --- |
| Controlled application editing | Staff can grant editing for all applicants of one job or for a particular applicant. Need expiry/revocation, prefill, preserved original and revision history, and restrictions by recruitment stage. Confirm eligibility rechecks, deadline overrides and status effects. |
| Job modification notices | Require description of changes and edit reason, explicit Yes/No notice decision and confirmation for both, common email template using both fields, and recorded modification history. Existing reason, audit and automatic notifications are already implemented for edits with applications; the choice workflow is pending. |
| Applicant exports | Consider expanded CSV/Excel for submitted fields and custom answers. Confirm filter scope, approved fields and recruiter-specific format from real anonymized examples. |
| Security monitoring and user moderation | Consider evidence-based abuse monitoring, anonymous abuse controls, warnings, temporary suspension, restoration, audit responsibility and privacy-conscious retention. No such operator screen or suspension lifecycle exists today. |
| Internal UI/UX | Evaluate current student/staff dashboards, job editor and applicant review across mobile/desktop. Keep interaction consistency and workflow readability. |

## Proposed and infrastructure-dependent

- **Additional question types** depend on representative company forms and validation/export requirements.
- **Permanent private resume storage** needs an approved durable store or managed university private volume, release controls, backup/restore and documented deletion.
- **Recruiter sharing** needs faculty agreement on named recipients, applicants/fields, resume access, expiry, forwarding and revocation. A restricted handoff and scoped grant can precede any separate account system.
- **HOD** needs faculty confirmation of departmental visibility, verification/approval rights, audit and escalation. Department placement data entry with admin review and database-driven public analytics need scope, publication consent and privacy policy.
- **University-owned deployment** needs an approved owner for Linux/reverse proxy, HTTPS, private PostgreSQL/Redis/storage, SMTP, jobs, access and recovery. See the [on-premises proposal](DEPLOYMENT.md#proposed-university-owned-hosting).

## Operational improvement and retained compatibility

Before a live round, verify storage, SMTP capacity/timing, response size, monitoring, backup/restore, access policy and catalogue governance. Existing admin lists/client filters may require bounded server queries at larger volume. Vercel simulation, archived workspace metadata, legacy sample PDFs, retired reports/company directory and retained notifications schema are described in [Architecture](ARCHITECTURE.md#implementation-boundaries). Retained schema is no approval for deletion.

## Faculty questions

1. Who can edit applications, for which stages and periods, and what must be retained for review?
2. Which applicants, answers and documents should each recruiter receive, and who is authorized to release them?
3. Who verifies student enrolment and eligibility, and what responsibilities belong to HOD versus placement staff?
4. Which operational service, notification policy, data retention and public publication rules should be adopted?
5. What counts may be published externally, and who approves any change from the illustrative showcase?
