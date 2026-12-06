import { accountScope, applicationScope } from '../services/dataScope.js';
import { and, eq, inArray } from 'drizzle-orm';
import db from '../models/drizzle.js';
import { jobs, jobEligibility, applications, studentProfiles, usersTable } from '../models/schema.js';
import { attachJobDetails, listJobs, validateJob } from '../services/jobService.js';
import { fail, uuid } from '../utils/validation.js';
import { string, object } from '../utils/validation.js';
import { announceJob, audit, notifyApplicants, finalStatuses, changeApplication } from '../services/recruitmentService.js';
import { eligibilityFor } from '../services/jobService.js';

export async function discoverJobs(req, res) {
  res.json({ success: true, jobs: await listJobs(req.query, req.user.id) });
}
export async function adminJobs(req, res) {
  res.json({ success: true, jobs: await listJobs(req.query, req.user.admin_scope === 'assigned' ? req.user.id : null, true) });
}
export async function jobDetail(req, res) {
  const admin = req.user.role === 'admin';
  const [job] = await db.select().from(jobs).where(and(eq(jobs.id, uuid(req.params.id)), ...(admin ? [] : [inArray(jobs.status, ['published', 'closed', 'completed', 'cancelled', 'archived'])])));
  if (!job) fail('Job not found.', 404);
  res.json({ success: true, job: (await attachJobDetails([job], admin ? null : req.user.id))[0] });
}
export async function createJob(req, res) {
  const job = await db.transaction(async tx => {
    const { values, criteria } = await validateJob(req.body, tx);
    if (values.status === 'published' && !values.application_deadline) fail('Set an application deadline before publishing.');
    if (!['draft', 'published', 'closed'].includes(values.status)) fail('Create a draft before completing or archiving a job.');

    const [created] = await tx.insert(jobs).values({ ...values, admin_id: req.user.id }).returning();
    if (criteria.length) await tx.insert(jobEligibility).values(criteria.map(row => ({ ...row, job_id: created.id })));
    await audit(tx, req.user.id, 'job.created', created.id);
    if (created.status === 'published') await announceJob(tx, created);
    return (await attachJobDetails([created], null, tx))[0];
  });
  res.status(201).json({ success: true, job });
}
export async function updateJob(req, res) {
  const id = uuid(req.params.id);
  const job = await db.transaction(async tx => {
    const [existing] = await tx.select().from(jobs).where(eq(jobs.id, id)).for('update');
    if (!existing) fail('Job not found.', 404);
    const { values, criteria } = await validateJob(req.body, tx, existing);

    if (values.status !== existing.status) fail('Use the dedicated job action to change its status.');
    if (['archived', 'completed', 'cancelled'].includes(existing.status)) fail('Duplicate this job to start a new recruitment round.', 409);
    const [applied] = await tx.select({ id: applications.id }).from(applications).where(eq(applications.job_id, id)).limit(1);
    const reason = string(req.body.change_reason, 'Reason for changing an applied job', 2000, Boolean(applied));
    const [updated] = await tx.update(jobs).set({ ...values, updated_at: new Date() }).where(eq(jobs.id, id)).returning();
    await tx.delete(jobEligibility).where(eq(jobEligibility.job_id, id));
    if (criteria.length) await tx.insert(jobEligibility).values(criteria.map(row => ({ ...row, job_id: id })));
    await audit(tx, req.user.id, 'job.updated', id, { reason, before: existing, after: updated });
    if (applied) await notifyApplicants(tx, updated, 'Job details updated: ' + updated.title, 'The placement office updated this opportunity. Reason: ' + reason + '\nYour original submission remains unchanged. Review the updated posting in the portal.');
    return (await attachJobDetails([updated], null, tx))[0];
  });
  res.json({ success: true, job });
}
export async function changeJobStatus(req, res) {
  const id = uuid(req.params.id);
  const action = req.params.action;
  const status = { publish: 'published', close: 'closed', cancel: 'cancelled', complete: 'completed', archive: 'archived' }[action];
  if (!status) fail('Unknown job action.', 404);
  const job = await db.transaction(async tx => {
    const [existing] = await tx.select().from(jobs).where(eq(jobs.id, id)).for('update');
    if (!existing) fail('Job not found.', 404);
    if (existing.status === status) return (await attachJobDetails([existing], null, tx))[0];
    const allowed = { draft: ['published'], published: ['closed', 'cancelled'], closed: ['published', 'cancelled', 'completed'], cancelled: ['archived'], completed: ['archived'] };
    if (!(allowed[existing.status] || []).includes(status)) fail('This job action is not available in its current state.', 409);
    if (status === 'closed' && existing.status === 'draft') fail('Publish a draft before closing it.');
    if (status === 'published' && existing.application_deadline && existing.application_deadline <= new Date()) fail('Set a future deadline before publishing.');
    if (status === 'published' && !existing.application_deadline) fail('Set an application deadline before publishing.');
    const reason = string(req.body?.reason, 'Reason', 2000, status === 'cancelled');
    const candidates = await tx.select().from(applications).where(and(eq(applications.job_id, id), applicationScope(tx))).for('update');
    if (status === 'completed' && candidates.some(a => !finalStatuses.includes(a.status))) fail('Record final outcomes for all applications before completing recruitment.', 409);
    if (status === 'cancelled') for (const candidate of candidates.filter(a => !finalStatuses.includes(a.status))) await changeApplication(tx, candidate, 'cancelled', req.user.id, reason);
    const [updated] = await tx.update(jobs).set({ status, close_reason: ['closed', 'cancelled'].includes(status) ? reason || 'Closed by placement office' : existing.close_reason, ...(['completed', 'cancelled'].includes(status) ? { completed_at: new Date() } : {}), ...(status === 'archived' ? { archived_at: new Date() } : {}), updated_at: new Date() }).where(eq(jobs.id, id)).returning();
    await audit(tx, req.user.id, 'job.' + action, id, { reason, from: existing.status, to: status });
    if (status === 'published') await announceJob(tx, updated);
    else await notifyApplicants(tx, updated, 'Recruitment update: ' + updated.title, `This opportunity is now ${status}. ${reason || ''}${status === 'closed' ? ' Existing applications remain under consideration.' : ''}`);
    return (await attachJobDetails([updated], null, tx))[0];
  });
  res.json({ success: true, job });
}
export async function deleteJob(req, res) {
  const id = uuid(req.params.id);
  await db.transaction(async tx => {
    const [job] = await tx.select().from(jobs).where(eq(jobs.id, id)).for('update');
    if (!job) fail('Job not found.', 404);
    const [application] = await tx.select({ id: applications.id }).from(applications).where(eq(applications.job_id, id)).limit(1);
    if (application) fail('This job has applications. Close it to preserve applicant records and history.', 409);
    await audit(tx, req.user.id, 'job.deleted', id, { title: job.title, company_name: job.company_name });
    await tx.delete(jobs).where(eq(jobs.id, id));
  });
  res.json({ success: true, message: 'Job deleted.' });
}

export async function duplicateJob(req, res) {
  const result = await db.transaction(async tx => {
    const [source] = await tx.select().from(jobs).where(eq(jobs.id, uuid(req.params.id))).for('update');
    if (!source) fail('Job not found.', 404);
    const { id, created_at, updated_at, completed_at, archived_at, close_reason, ...copy } = source;
    const [job] = await tx.insert(jobs).values({ ...copy, admin_id: req.user.id, status: 'draft', application_deadline: null, title: source.title + ' (new round)' }).returning();
    const criteria = await tx.select().from(jobEligibility).where(eq(jobEligibility.job_id, source.id));
    if (criteria.length) await tx.insert(jobEligibility).values(criteria.map(({ id, job_id, ...row }) => ({ ...row, job_id: job.id })));
    await audit(tx, req.user.id, 'job.duplicated', job.id, { source: source.id });
    return job;
  });
  res.status(201).json({ success: true, job: result });
}
export async function previewJob(req, res) {
  const body = { ...object(req.body), status: 'draft' };
  // Preview validates question content without changing or trusting persisted IDs.
  if (Array.isArray(body.application_questions)) body.application_questions = body.application_questions.map(q => ({ ...object(q), id: undefined }));
  const { values, criteria } = await validateJob(body);
  const profiles = await db.select({ profile: studentProfiles, email: usersTable.email }).from(studentProfiles).innerJoin(usersTable, eq(studentProfiles.user_id, usersTable.id)).where(and(eq(usersTable.role, 'user'), eq(usersTable.email_verified, true), accountScope()));
  const preview = { ...values, status: 'published' };
  res.json({ success: true, job: values, matching_students: profiles.filter(({ profile, email }) => eligibilityFor(preview, criteria, profile).canApply).length });
}
