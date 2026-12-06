import { applicationScope, jobScope, actorScope } from '../services/dataScope.js';
import { and, eq, inArray } from 'drizzle-orm';
import db from '../models/drizzle.js';
import * as s from '../models/schema.js';
import { fail, string, uuid, object } from '../utils/validation.js';
import { audit, queueEmail, changeApplication, requireTransition, finalStatuses } from '../services/recruitmentService.js';
import { checkJobScope } from '../middlewares/adminScope.js';
import { publicApplication } from './applicationControllers.js';
import { removeResume } from '../services/resumeStorageService.js';

export async function savedJobs(req, res) {
  if (req.method === 'GET') {
    const rows = await db.select({ job: s.jobs }).from(s.savedJobs).innerJoin(s.jobs, eq(s.savedJobs.job_id, s.jobs.id)).where(and(eq(s.savedJobs.student_id, req.user.id), jobScope(db)));
    return res.json({ success: true, jobs: rows.map(({ job: { admin_id, ...job } }) => job) });
  }
  const id = uuid(req.params.id);
  const [job] = await db.select().from(s.jobs).where(eq(s.jobs.id, id));
  if (!job || job.status === 'draft') fail('Job not found.', 404);
  if (req.method === 'DELETE') await db.delete(s.savedJobs).where(and(eq(s.savedJobs.student_id, req.user.id), eq(s.savedJobs.job_id, id)));
  else await db.insert(s.savedJobs).values({ student_id: req.user.id, job_id: id }).onConflictDoNothing();
  res.json({ success: true });
}
export async function draft(req, res) {
  const jobId = uuid(req.params.id);
  const where = and(eq(s.applicationDrafts.student_id, req.user.id), eq(s.applicationDrafts.job_id, jobId));
  const [job] = await db.select().from(s.jobs).where(eq(s.jobs.id, jobId));
  if (!job || job.status === 'draft') fail('Job not found.', 404);
  if (req.method === 'GET') return res.json({ success: true, draft: (await db.select().from(s.applicationDrafts).where(where))[0] || null });
  const body = object(req.body);
  const answers = object(body.answers || {});
  if (Object.keys(answers).length > 20) fail('Too many answers.');
  for (const [id, answer] of Object.entries(answers)) { uuid(id); string(answer, 'Answer', 5000); }
  const values = { answers, cover_letter: string(body.cover_letter, 'Cover letter', 10000), updated_at: new Date() };
  await db.insert(s.applicationDrafts).values({ ...values, student_id: req.user.id, job_id: jobId }).onConflictDoUpdate({ target: [s.applicationDrafts.student_id, s.applicationDrafts.job_id], set: values });
  res.json({ success: true, message: 'Draft saved. Select your resume again when you return.' });
}
export async function applicationAction(req, res) {
  const id = uuid(req.params.id);
  const action = req.params.action;
  const result = await db.transaction(async tx => {
    const [application] = await tx.select().from(s.applications).where(eq(s.applications.id, id)).for('update');
    if (!application || (req.user.role !== 'admin' && application.student_id !== req.user.id)) fail('Application not found.', 404);
    const [job] = await tx.select().from(s.jobs).where(eq(s.jobs.id, application.job_id));
    if (action === 'withdraw') {
      if (finalStatuses.includes(application.status) || application.status === 'offer_accepted') fail('This application cannot be withdrawn at this stage. Contact the placement office.', 409);
      return changeApplication(tx, application, 'withdrawn', req.user.id, 'Student withdrew the application. Reapplication to this round is not available.');
    }
    if (action === 'respond') {
      if (application.status !== 'offer_issued' || !['offer_accepted', 'offer_declined'].includes(req.body.status)) fail('There is no pending offer to respond to.', 409);
      return changeApplication(tx, application, req.body.status, req.user.id, 'Student responded to the offer.');
    }
    if (action === 'reopen') {
      if (req.user.role !== 'admin') fail('Administrator access required.', 403);
      if (application.status !== 'rejected') fail('Only rejected applications can be reopened for correction.', 409);
      if (!['published', 'closed'].includes(job.status)) fail('This recruitment round has ended.', 409);
      const reason = string(req.body.reason, 'Reason for reopening', 2000, true);
      await audit(tx, req.user.id, 'application.reopened', id, { reason });
      return changeApplication(tx, application, 'under_review', req.user.id, 'Application reopened for review. Reason: ' + reason);
    }
    fail('Unknown action.', 404);
  });
  res.json({ success: true, application: publicApplication(result) });
}
export async function addNote(req, res) {
  const id = uuid(req.params.id);
  await db.transaction(async tx => {
    await tx.insert(s.internalNotes).values({ application_id: id, author_id: req.user.id, note: string(req.body.note, 'Private note', 5000, true) });
    await audit(tx, req.user.id, 'application.internal_note', id);
  });
  res.json({ success: true });
}
export async function saveInterview(req, res) {
  const applicationId = uuid(req.params.id);
  const result = await db.transaction(async tx => {
    const [application] = await tx.select().from(s.applications).where(eq(s.applications.id, applicationId)).for('update');
    if (!application) fail('Application not found.', 404);
    if (!['shortlisted', 'interview', 'under_review', 'pending'].includes(application.status)) fail('Interviews cannot be scheduled for this application status.', 409);
    const body = object(req.body);
    const start = new Date(body.starts_at);
    if (typeof body.starts_at !== 'string' || !/T.*(Z|[+-]\d{2}:\d{2})$/.test(body.starts_at) || !Number.isFinite(start.getTime())) fail('A date and time with a timezone is required.');
    const status = body.status || 'scheduled';
    if (!['scheduled', 'attended', 'no_show', 'cancelled'].includes(status)) fail('Invalid interview status.');
    if (status === 'scheduled' && start <= new Date()) fail('Choose a future interview time.');
    const duration = Number(body.duration_minutes || 30);
    if (!Number.isInteger(duration) || duration < 5 || duration > 480) fail('Interview duration must be 5–480 minutes.');
    const values = { title: string(body.title, 'Interview round', 200, true), starts_at: start, duration_minutes: duration, location: string(body.location, 'Venue or meeting link', 1000, true), status, updated_at: new Date() };
    let interview;
    if (body.id) [interview] = await tx.update(s.interviews).set(values).where(and(eq(s.interviews.id, uuid(body.id)), eq(s.interviews.application_id, applicationId))).returning();
    else [interview] = await tx.insert(s.interviews).values({ ...values, application_id: applicationId }).returning();
    if (!interview) fail('Interview not found.', 404);
    if (status === 'scheduled') await changeApplication(tx, application, 'interview', req.user.id, 'Interview scheduled: ' + values.title);
    await queueEmail(tx, application.student_id, 'interview:' + interview.id + ':' + interview.updated_at.toISOString(), 'Interview update: ' + values.title, `${values.title}: ${status}.\n${start.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'short', hour12: true })} IST\nDuration: ${duration} minutes\nLocation: ${values.location}`, 'application.html?id=' + applicationId);
    await audit(tx, req.user.id, 'interview.updated', applicationId, { interview_id: interview.id, status });
    return interview;
  });
  res.json({ success: true, interview: result });
}
export async function bulkStatus(req, res) {
  const ids = req.body.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 100 || new Set(ids).size !== ids.length) fail('Select 1–100 distinct applications.');
  ids.forEach(id => uuid(id));
  await db.transaction(async tx => {
    const job = await checkJobScope(req.user, uuid(req.params.id), tx);
    const rows = await tx.select().from(s.applications).where(and(eq(s.applications.job_id, job.id), inArray(s.applications.id, ids), applicationScope(tx))).orderBy(s.applications.id).for('update');
    if (rows.length !== ids.length) fail('Some selected applications are not in this job.', 409);
    for (const row of rows) requireTransition(row.status, req.body.status);
    for (const row of rows) await changeApplication(tx, row, req.body.status, req.user.id, string(req.body.note, 'Student-visible note', 2000));
  });
  res.json({ success: true });
}
export async function removeDocuments(req, res) {
  const days = Number(process.env.RETENTION_REVIEW_DAYS || 0);
  if (!days) fail('The university has not configured a retention review period.', 409);
  const reason = string(req.body.reason, 'Retention decision reason', 2000, true);
  const keys = await db.transaction(async tx => {
    const job = await checkJobScope(req.user, uuid(req.params.id), tx);
    if (!['completed', 'archived'].includes(job.status) || !job.completed_at || job.completed_at > new Date(Date.now() - days * 86400000)) fail('This job is not due for a retention review.', 409);
    const rows = await tx.select().from(s.applications).where(and(eq(s.applications.job_id, job.id), applicationScope(tx))).for('update');
    // Revoke document access atomically first. Retain private keys for retryable physical cleanup.
    await tx.update(s.applications).set({ resume_filename: null, resume_size: null, resume_url: null, profile_snapshot: null, question_answers: null, cover_letter: null, documents_removed_at: new Date() }).where(and(eq(s.applications.job_id, job.id), applicationScope(tx)));
    if (rows.length) await tx.delete(s.internalNotes).where(and(inArray(s.internalNotes.application_id, rows.map(a => a.id)), actorScope(tx, s.internalNotes.author_id)));
    await audit(tx, req.user.id, 'retention.documents_removed', job.id, { reason, count: rows.length });
    return rows;
  });
  for (const row of keys) if (row.resume_storage_key) {
    try { await removeResume(row.resume_storage_key); await db.update(s.applications).set({ resume_storage_key: null }).where(eq(s.applications.id, row.id)); } catch { /* Worker retries; access is already revoked. */ }
  }
  res.json({ success: true, removed: keys.length, message: 'Application document access removed. Physical cleanup retries automatically. Student-linked outcome records remain for placement history.' });
}
