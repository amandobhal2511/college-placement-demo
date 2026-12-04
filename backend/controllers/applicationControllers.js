import { and, desc, eq } from 'drizzle-orm';
import db from '../models/drizzle.js';
import { applications, applicationStatusHistory, jobs, jobEligibility, usersTable, applicationDrafts, internalNotes, interviews } from '../models/schema.js';
import { getProfile } from '../services/academicService.js';
import { applicationStatuses, eligibilityFor } from '../services/jobService.js';
import { fail, object, string, uuid } from '../utils/validation.js';
import { profileSnapshot } from '../services/profileSnapshotService.js';
import { validateAnswers } from '../services/questionService.js';
import { validateResume, saveResume, removeResume, newResumeKey, resumePath } from '../services/resumeStorageService.js';
import { transitions, requireTransition, changeApplication, queueEmail, audit } from '../services/recruitmentService.js';
import { fileURLToPath } from 'node:url';

export function publicApplication(application) {
  const { resume_storage_key, resume_url, ...visible } = application;
  return { ...visible, has_resume: (Boolean(resume_storage_key) || ['sample', 'simulated'].includes(application.resume_kind)) && !application.documents_removed_at };
}

export async function submitApplication(req, res) {
  const jobId = uuid(req.params.id);
  const body = object(req.body ?? {});
  const coverLetter = string(body.cover_letter, 'cover_letter', 10000);
  const demo = process.env.DEMO_MODE === 'true';
  if (demo && (body.use_sample_resume !== true || req.file)) fail('Use the sample resume in this demo. Real uploads are disabled.');
  const metadata = demo ? { filename: 'sample-resume.pdf', size: null } : await validateResume(req.file);
  const simulated = !demo && process.env.SIMULATE_RESUME_STORAGE === 'true';
  if (simulated) { metadata.filename = 'sample-resume.pdf'; req.file.buffer.fill(0); delete req.file.buffer; }
  const key = demo || simulated ? null : newResumeKey();
  let fileWritten = false;
  let application;
  try { application = await db.transaction(async tx => {
    // Serialize apply with close, edits, deletion and other submissions for this job.
    const [job] = await tx.select().from(jobs).where(eq(jobs.id, jobId)).for('update');
    if (!job || job.status === 'draft') fail('Job not found.', 404);
    const [existing] = await tx.select({ id: applications.id }).from(applications).where(and(eq(applications.job_id, jobId), eq(applications.student_id, req.user.id)));
    if (existing) fail('You have already applied to this job.', 409);
    const profile = await getProfile(req.user.id, tx);
    const criteria = await tx.select().from(jobEligibility).where(eq(jobEligibility.job_id, jobId));
    const result = eligibilityFor(job, criteria, profile);
    if (!result.canApply) fail(result.reasons.join(' '), 409);
    if (body.profile_version && body.profile_version !== profile.updated_at.toISOString()) fail('Your saved profile changed. Reload this form to review it before submitting.', 409);
    if (body.form_version && body.form_version !== job.updated_at.toISOString()) fail('This job form changed. Reload the form before submitting.', 409);
    const answers = validateAnswers(body.answers, job.application_questions);
    const snapshot = await profileSnapshot(req.user.id, tx, profile);
    if (key) { await saveResume(req.file.buffer, key); fileWritten = true; }
    const { admin_id, ...jobSnapshot } = job;
    const [created] = await tx.insert(applications).values({ student_id: req.user.id, job_id: jobId, cover_letter: coverLetter, profile_snapshot: snapshot, reporting_year: snapshot.graduation_year, reporting_department: snapshot.department, question_answers: answers, job_snapshot: { ...jobSnapshot, eligibility: criteria.map(({ id, job_id, ...row }) => row) }, resume_storage_key: key, resume_kind: demo ? 'sample' : simulated ? 'simulated' : 'uploaded', resume_filename: metadata.filename, resume_size: metadata.size }).returning();
    await tx.insert(applicationStatusHistory).values({ application_id: created.id, changed_by: req.user.id, old_status: null, new_status: 'pending', note: 'Application submitted.' });
    await tx.delete(applicationDrafts).where(and(eq(applicationDrafts.student_id, req.user.id), eq(applicationDrafts.job_id, jobId)));
    await queueEmail(tx, req.user.id, 'submitted:' + created.id, 'Application received: ' + job.title, `Your application for ${job.title} at ${job.company_name} was submitted successfully. You can follow its progress in the portal.`, 'application.html?id=' + created.id);
    return created;
  }); } catch (error) {
    if (fileWritten) await removeResume(key);
    throw error;
  }
  res.status(201).json({ success: true, message: 'Application submitted.', application: publicApplication(application) });
}

export async function listApplications(req, res) {
  const rows = await db.select({ application: applications, job: { id: jobs.id, title: jobs.title, company_name: jobs.company_name, location: jobs.location, status: jobs.status } }).from(applications).innerJoin(jobs, eq(applications.job_id, jobs.id)).where(eq(applications.student_id, req.user.id)).orderBy(desc(applications.updated_at));
  res.json({ success: true, applications: rows.map(row => ({ ...row, application: publicApplication(row.application) })) });
}

export async function applicationDetail(req, res) {
  const admin = req.user.role === 'admin';
  const [row] = await db.select({ application: applications, job: { id: jobs.id, title: jobs.title, company_name: jobs.company_name } }).from(applications).innerJoin(jobs, eq(applications.job_id, jobs.id)).where(and(eq(applications.id, uuid(req.params.id)), ...(admin ? [] : [eq(applications.student_id, req.user.id)])));
  if (!row) fail('Application not found.', 404);
  const history = await db.select({ id: applicationStatusHistory.id, old_status: applicationStatusHistory.old_status, new_status: applicationStatusHistory.new_status, note: applicationStatusHistory.note, created_at: applicationStatusHistory.created_at }).from(applicationStatusHistory).where(eq(applicationStatusHistory.application_id, row.application.id)).orderBy(applicationStatusHistory.created_at, applicationStatusHistory.id);
  let student;
  if (admin) {
    [student] = await db.select({ id: usersTable.id, name: usersTable.name, email: usersTable.email }).from(usersTable).where(eq(usersTable.id, row.application.student_id));
  }
  const schedule = await db.select().from(interviews).where(eq(interviews.application_id, row.application.id)).orderBy(interviews.starts_at);
  const notes = admin ? await db.select().from(internalNotes).where(eq(internalNotes.application_id, row.application.id)).orderBy(desc(internalNotes.created_at)) : undefined;
  res.json({ success: true, ...row, application: publicApplication(row.application), history, interviews: schedule, ...(admin ? { notes, allowed_statuses: transitions[row.application.status] || [] } : {}), ...(student ? { student } : {}) });
}

export async function jobApplicants(req, res) {
  const id = uuid(req.params.id);
  const [job] = await db.select({ id: jobs.id, title: jobs.title, company_name: jobs.company_name }).from(jobs).where(eq(jobs.id, id));
  if (!job) fail('Job not found.', 404);
  const rows = await db.select({ application: applications, student: { id: usersTable.id, name: usersTable.name, email: usersTable.email } }).from(applications).innerJoin(usersTable, eq(applications.student_id, usersTable.id)).where(eq(applications.job_id, id)).orderBy(desc(applications.applied_at));
  res.json({ success: true, job, applicants: rows.map(row => ({ ...row, allowed_statuses: transitions[row.application.status] || [], application: publicApplication(row.application) })) });
}

export async function updateApplicationStatus(req, res) {
  const id = uuid(req.params.id);
  const body = object(req.body);
  if (!applicationStatuses.includes(body.status)) fail('Invalid application status.');
  const note = string(body.note, 'note', 2000);
  const application = await db.transaction(async tx => {
    const [current] = await tx.select().from(applications).where(eq(applications.id, id)).for('update');
    if (!current) fail('Application not found.', 404);
    requireTransition(current.status, body.status);
    return changeApplication(tx, current, body.status, req.user.id, note);
  });
  res.json({ success: true, application: publicApplication(application) });
}

export async function downloadResume(req, res, next) {
  const [application] = await db.select().from(applications).where(and(eq(applications.id, uuid(req.params.id)), ...(req.user.role === 'admin' ? [] : [eq(applications.student_id, req.user.id)])));
  if (!application || (!application.resume_storage_key && !['sample', 'simulated'].includes(application.resume_kind)) || application.documents_removed_at) fail('Resume not found.', 404);
  if (req.user.role === 'admin') await audit(db, req.user.id, 'resume.downloaded', application.id);
  res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Type': 'application/pdf' });
  const filePath = ['sample', 'simulated'].includes(application.resume_kind) ? fileURLToPath(new URL('../../frontend/assets/sample-resume.pdf', import.meta.url)) : resumePath(application.resume_storage_key);
  res.download(filePath, application.resume_filename, { dotfiles: 'allow' }, error => {
    if (!error) return;
    if (res.headersSent) return next(error);
    if (error.code === 'ENOENT') return next(Object.assign(new Error('Resume file is unavailable. Contact the placement office.'), { status: 404 }));
    next(error);
  });
}
