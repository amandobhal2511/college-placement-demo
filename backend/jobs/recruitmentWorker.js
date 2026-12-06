import { jobScope, applicationScope, emailScope } from '../services/dataScope.js';
import { and, eq, lt, lte, or, sql, inArray } from 'drizzle-orm';
import db from '../models/drizzle.js';
import { emailOutbox, jobs, applications, interviews, savedJobs } from '../models/schema.js';
import { sendPortalMail } from '../services/mailTransport.js';
import { audit, notifyApplicants, queueEmail, emailDate } from '../services/recruitmentService.js';
import { removeResume } from '../services/resumeStorageService.js';
import { emailDeliveryEnabled } from '../services/emailPolicy.js';

export async function deliverEmails({ connection = db, send = sendPortalMail, limit = 25, now = new Date() } = {}) {
  for (let i = 0; i < limit; i++) {
    const claimed = await connection.transaction(async tx => {
      const [row] = await tx.select().from(emailOutbox).where(and(emailScope(tx), or(and(eq(emailOutbox.status, 'pending'), lte(emailOutbox.available_at, now)), and(eq(emailOutbox.status, 'sending'), lt(emailOutbox.locked_at, new Date(now.getTime() - 300000)))))).orderBy(emailOutbox.created_at).limit(1).for('update', { skipLocked: true });
      if (!row) return null;
      return (await tx.update(emailOutbox).set({ status: 'sending', locked_at: now, attempts: row.attempts + 1 }).where(eq(emailOutbox.id, row.id)).returning())[0];
    });
    if (!claimed) break;
    try {
      await send({ to: claimed.recipient, subject: claimed.subject, text: claimed.body, link: claimed.link, messageId: `<${claimed.id}@placement-portal>` });
      await connection.update(emailOutbox).set({ status: 'sent', sent_at: new Date(), last_error: null, locked_at: null }).where(and(eq(emailOutbox.id, claimed.id), eq(emailOutbox.attempts, claimed.attempts)));
    } catch (error) {
      await connection.update(emailOutbox).set({ status: error.code !== 'MAIL_BUDGET' && claimed.attempts >= 6 ? 'failed' : 'pending', ...(error.code === 'MAIL_BUDGET' ? { attempts: claimed.attempts - 1 } : {}), locked_at: null, last_error: /^[A-Z0-9_]{1,40}$/.test(error.code || '') ? error.code : 'DELIVERY_FAILED', available_at: new Date(now.getTime() + (error.code === 'MAIL_BUDGET' ? 86400 : Math.min(86400, 60 * 2 ** claimed.attempts)) * 1000) }).where(and(eq(emailOutbox.id, claimed.id), eq(emailOutbox.attempts, claimed.attempts)));
    }
  }
}

export async function maintainRecruitment(connection = db, now = new Date()) {
  const batch = process.env.VERCEL ? 10 : 100;
  const removed = process.env.VERCEL ? [] : await connection.select().from(applications).where(and(applicationScope(connection), sql`${applications.documents_removed_at} IS NOT NULL AND ${applications.resume_storage_key} IS NOT NULL`)).limit(100);
  for (const row of removed) { try { await removeResume(row.resume_storage_key); await connection.update(applications).set({ resume_storage_key: null }).where(eq(applications.id, row.id)); } catch { /* Leave the key for a later retry. */ } }
  await connection.transaction(async tx => {
    const expired = await tx.select().from(jobs).where(and(jobScope(tx), eq(jobs.status, 'published'), lte(jobs.application_deadline, now))).limit(batch).for('update', { skipLocked: true });
    for (const job of expired) {
      await tx.update(jobs).set({ status: 'closed', close_reason: 'Application deadline reached', updated_at: now }).where(eq(jobs.id, job.id));
      await notifyApplicants(tx, job, 'Applications closed: ' + job.title, 'The application window has ended. Existing applications remain under consideration.', 'expired:' + job.id + ':' + job.application_deadline.toISOString());
      await audit(tx, null, 'job.deadline_closed', job.id);
    }
    const days = Number(process.env.ARCHIVE_AFTER_DAYS || 0);
    if (days > 0) {
      const completed = await tx.select().from(jobs).where(and(jobScope(tx), eq(jobs.status, 'completed'), lte(jobs.completed_at, new Date(now.getTime() - days * 86400000)))).limit(batch).for('update', { skipLocked: true });
      for (const job of completed) {
        await tx.update(jobs).set({ status: 'archived', archived_at: now, updated_at: now }).where(eq(jobs.id, job.id));
        await audit(tx, null, 'job.archived', job.id);
        await notifyApplicants(tx, job, 'Recruitment archived: ' + job.title, 'This completed recruitment round has been archived. Your application history remains available.', 'archived:' + job.id);
      }
    }
    const upcoming = await tx.select({ interview: interviews, application: applications }).from(interviews).innerJoin(applications, eq(interviews.application_id, applications.id)).where(and(applicationScope(tx), eq(interviews.status, 'scheduled'), lte(interviews.starts_at, new Date(now.getTime() + 86400000)), sql`${interviews.starts_at} > ${now}`, inArray(applications.job_id, tx.select({ id: jobs.id }).from(jobs).where(jobScope(tx))), sql`NOT EXISTS (SELECT 1 FROM ${emailOutbox} WHERE ${emailOutbox.event_key} = 'interview-reminder:' || ${interviews.id}::text || ':' || to_char(${interviews.starts_at} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || ':' || ${applications.student_id}::text)`)).limit(batch);
    for (const { interview, application } of upcoming) await queueEmail(tx, application.student_id, `interview-reminder:${interview.id}:${interview.starts_at.toISOString()}`, 'Interview reminder: ' + interview.title, `Your interview is scheduled for ${emailDate(interview.starts_at)}.\nLocation: ${interview.location}\nOpen the portal for the latest details.`, 'application.html?id=' + application.id);
    const closing = await tx.select({ job: jobs, saved: savedJobs }).from(savedJobs).innerJoin(jobs, eq(savedJobs.job_id, jobs.id)).where(and(eq(jobs.status, 'published'), sql`${jobs.application_deadline} > ${now}`, jobScope(tx), lte(jobs.application_deadline, new Date(now.getTime() + 86400000)), sql`NOT EXISTS (SELECT 1 FROM ${emailOutbox} WHERE ${emailOutbox.event_key} = 'deadline-reminder:' || ${jobs.id}::text || ':' || to_char(${jobs.application_deadline} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') || ':' || ${savedJobs.student_id}::text)`)).limit(batch);
    for (const { job, saved } of closing) await queueEmail(tx, saved.student_id, `deadline-reminder:${job.id}:${job.application_deadline.toISOString()}`, 'Saved job closes soon: ' + job.title, 'Your saved opportunity closes at ' + emailDate(job.application_deadline) + '. Apply before this deadline if you are interested.', 'job.html?id=' + job.id);
  });
}
export async function runRecruitmentTasks({ maintain = maintainRecruitment, deliver = deliverEmails, deliveryEnabled = emailDeliveryEnabled(), log = console.error } = {}) {
  // A maintenance failure must not hold up registration or application emails.
  try { await maintain(); } catch { log('Recruitment maintenance failed; it will retry. Check database migrations and connectivity.'); }
  if (deliveryEnabled) {
    try { await deliver(); } catch { log('Queued email delivery failed; it will retry. Check database connectivity.'); }
  }
}

export function startRecruitmentWorker() {
  if (!emailDeliveryEnabled()) console.warn('Queued email delivery is paused. Welcome and recruitment emails will remain queued. Configure SMTP and set EMAIL_DELIVERY_ENABLED=true to deliver them.');
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await runRecruitmentTasks(); }
    finally { running = false; }
  };
  const timer = setInterval(tick, 60000); timer.unref(); void tick(); return timer;
}
