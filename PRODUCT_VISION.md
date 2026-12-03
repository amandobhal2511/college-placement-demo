# Product vision: placement workflow demo

The current goal is a publicly accessible portfolio demonstration of a college placement portal. It demonstrates implemented workflows without collecting real resumes or sending emails. It is not presented as official university recruitment.

## Visitor flow

1. Choose student or teacher on the demo entrance. A private, temporary workspace is created with fictional records.
2. As a student, explore an existing academic profile, eligible jobs, saved opportunities and a sample application. Graduation-year and academic criteria determine eligibility.
3. Submit another application using the provided fictional PDF. A real PDF cannot be uploaded in demo mode.
4. Switch to teacher within the same workspace. Create jobs, review the sample student, update valid decisions, add private notes and schedule interviews.
5. Switch back to student to see the outcome and history. No email is sent.
6. Reset only this workspace after confirmation, or let its 24-hour access expire. Expired data is cleaned during a subsequent demo entry.

## Recruitment rules

Jobs move through draft, published, closed, cancelled, completed and archived stages. Publication requires a future deadline. Deadlines immediately block new applications, even without a background worker. Closing keeps applications available for review. Completing a round requires final outcomes. Duplicating creates a new draft without applicants.

Deletion is confirmed with title and company; Cancel does nothing. Deleting a job with applications returns 409 and offers closing instead. Original job/profile/answer snapshots remain unchanged after later edits. Rejected applicants can only return to review through an explicit reopening with a reason. Withdrawal preserves history and does not allow a second application to the same round.

## Usability and scope

The student dashboard groups relevant jobs, search, saved jobs and application activity. The teacher dashboard highlights pending reviews and drafts. The editor separates job basics, recruitment details, eligibility and questions. Applicant review separates decisions, interviews, notes and history. Forms have loading states, validation and visible success/error feedback; date/time fields use AM/PM and display IST to students.

There is no reports screen, company directory, email-management screen or in-app notification feed. Dashboard counts, CSV export and application history remain implemented.

## Existing normal mode

The normal application still implements generic-email signup/verification, password recovery, operator-provisioned staff, SMTP/outbox email and protected real PDF documents. Those features remain tested but are disabled in the public demo. Real university use is outside the current deployment scope and requires durable storage, operational mail/worker infrastructure and a separate rollout review.
