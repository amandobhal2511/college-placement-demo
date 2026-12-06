import { accountScope, applicationScope, actorScope } from '../services/dataScope.js';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
import db from '../models/drizzle.js';
import { usersTable, applications, applicationStatusHistory, jobs, studentProfiles } from '../models/schema.js';
import { getProfile, profileCompletion } from '../services/academicService.js';
import { listJobs } from '../services/jobService.js';

export async function studentDashboard(req, res) {
  const profile = await getProfile(req.user.id);
  const counts = await db.select({ status: applications.status, count: count() }).from(applications).where(and(eq(applications.student_id, req.user.id), applicationScope(db))).groupBy(applications.status);
  const activity = await db.select({ id: applicationStatusHistory.id, application_id: applications.id, title: jobs.title, company_name: jobs.company_name, status: applicationStatusHistory.new_status, note: applicationStatusHistory.note, created_at: applicationStatusHistory.created_at }).from(applicationStatusHistory).innerJoin(applications, eq(applicationStatusHistory.application_id, applications.id)).innerJoin(jobs, eq(applications.job_id, jobs.id)).where(and(eq(applications.student_id, req.user.id), applicationScope(db), actorScope(db, applicationStatusHistory.changed_by))).orderBy(desc(applicationStatusHistory.created_at)).limit(10);
  const relevant = await listJobs({ eligible: 'true' }, req.user.id);
  res.json({ success: true, profile, completion: profileCompletion(profile), counts: Object.fromEntries(counts.map(row => [row.status, row.count])), activity, jobs: relevant.slice(0, 6) });
}

export async function adminDashboard(req, res) {
  const rows = await listJobs({}, req.user.admin_scope === 'assigned' ? req.user.id : null, true);
  const ids = new Set(rows.map(j => j.id));
  const allApplications = ids.size ? await db.select().from(applications).where(and(inArray(applications.job_id, [...ids]), applicationScope(db))) : [];
  const applicationCounts = new Map();
  for (const application of allApplications) {
    const counts = applicationCounts.get(application.job_id) || { application_count: 0, pending_applications: 0 };
    counts.application_count++;
    if (application.status === 'pending') counts.pending_applications++;
    applicationCounts.set(application.job_id, counts);
  }
  for (const job of rows) Object.assign(job, applicationCounts.get(job.id) || { application_count: 0, pending_applications: 0 });
  const candidates = allApplications;
  const students = await db.select({ profile: studentProfiles, user: { id: usersTable.id, email_verified: usersTable.email_verified } }).from(studentProfiles).innerJoin(usersTable, eq(studentProfiles.user_id, usersTable.id)).where(accountScope());
  const active = students.filter(({ user }) => user.email_verified);
  const unique = statuses => new Set(candidates.filter(a => statuses.includes(a.status)).map(a => a.student_id)).size;
  const groups = new Map();
  for (const job of rows) { const key = job.company_name.trim().toLowerCase(); if (!groups.has(key)) groups.set(key, { company_name: job.company_name, jobs: [] }); groups.get(key).jobs.push(job); }
  const offers = unique(['offer_issued', 'offer_accepted', 'offer_declined', 'joined']);
  const placements = unique(['joined']);
  res.json({ success: true, totals: { students: req.user.admin_scope === 'assigned' ? new Set(candidates.map(a => a.student_id)).size : active.length, applications: candidates.length, placements, companies: groups.size, offers, accepted: unique(['offer_accepted', 'joined']) }, companies: [...groups.values()] });
}
