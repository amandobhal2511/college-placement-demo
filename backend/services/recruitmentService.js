import { applicationScope, jobScope } from './dataScope.js';
import { eligibilityFor } from './jobService.js';
import { and, eq, isNull } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { applications, applicationStatusHistory, auditEvents, emailOutbox, usersTable, studentProfiles, jobEligibility, interviews, jobs } from '../models/schema.js';
import { fail } from '../utils/validation.js';

export const finalStatuses = ['rejected', 'withdrawn', 'offer_declined', 'joined', 'cancelled'];
export const emailDate = value => value ? new Date(value).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'short', hour12: true }) + ' IST (UTC+05:30)' : 'Deadline not specified';
export const transitions = {
  pending: ['under_review', 'shortlisted', 'interview', 'selected', 'rejected'],
  under_review: ['shortlisted', 'interview', 'selected', 'rejected'],
  shortlisted: ['interview', 'selected', 'rejected'],
  interview: ['selected', 'rejected'],
  selected: ['offer_issued', 'rejected'],
  offer_issued: ['offer_accepted', 'offer_declined'],
  offer_accepted: ['joined', 'offer_declined'],
};
export function requireTransition(from, to) {
  if (from !== to && !(transitions[from] || []).includes(to)) fail('This status change is not allowed. Final decisions require a separate reopening with a reason.', 409);
}
export async function audit(tx, actor, action, entity, details = {}) {
  await tx.insert(auditEvents).values({ actor_id: actor || null, action, entity_id: entity, details });
}
export async function queueEmail(tx, userId, eventKey, subject, body, link) {
  const [user] = await tx.select().from(usersTable).where(eq(usersTable.id, userId));
  if (!user?.email_verified || user.demo_workspace_id) return;
  await tx.insert(emailOutbox).values({ recipient_id: user.id, recipient: user.email, event_key: eventKey + ':' + user.id, subject, body, link }).onConflictDoNothing();
}
export async function notifyApplicants(tx, job, subject, body, eventKey = randomUUID()) {
  const rows = await tx.select({ student: applications.student_id, id: applications.id }).from(applications).where(and(eq(applications.job_id, job.id), applicationScope(tx)));
  for (const row of rows) await queueEmail(tx, row.student, eventKey, subject, `${job.title} at ${job.company_name}\n\n${body}`, 'application.html?id=' + row.id);
}
export async function announceJob(tx, job) {
  const [visible] = await tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.id, job.id), jobScope(tx)));
  if (!visible) return;
  const criteria = await tx.select().from(jobEligibility).where(eq(jobEligibility.job_id, job.id));
  const rows = await tx.select().from(studentProfiles).innerJoin(usersTable, eq(studentProfiles.user_id, usersTable.id)).where(and(isNull(usersTable.demo_workspace_id), eq(usersTable.role, 'user'), eq(usersTable.email_verified, true), eq(studentProfiles.job_email_opt_in, true)));
  for (const { student_profiles: p, users: user } of rows) {
    if (!eligibilityFor(job, criteria, p).canApply) continue;
    await queueEmail(tx, user.id, `published:${job.id}:${job.updated_at.toISOString()}`, 'New opportunity: ' + job.title, `${job.company_name} has published ${job.title}.\nApplication deadline: ${emailDate(job.application_deadline)}\nReview eligibility, compensation and application questions in the portal.`, 'job.html?id=' + job.id);
  }
}
export async function changeApplication(tx, current, status, actor, note) {
  if (current.status === status) return current;
  const [updated] = await tx.update(applications).set({ status, updated_at: new Date() }).where(eq(applications.id, current.id)).returning();
  if (finalStatuses.includes(status)) await tx.update(interviews).set({ status: 'cancelled', updated_at: new Date() }).where(and(eq(interviews.application_id, current.id), eq(interviews.status, 'scheduled')));
  const [history] = await tx.insert(applicationStatusHistory).values({ application_id: current.id, changed_by: actor, old_status: current.status, new_status: status, note }).returning();
  await queueEmail(tx, current.student_id, 'status:' + history.id, 'Your application status has changed', `Your application is now ${status.replaceAll('_', ' ')}.${note ? '\n\n' + note : ''}`, 'application.html?id=' + current.id);
  await audit(tx, actor, 'application.status', current.id, { from: current.status, to: status });
  return updated;
}
