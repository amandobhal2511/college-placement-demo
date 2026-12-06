import { applicationScope, jobScope, requireNormalAccount } from '../services/dataScope.js';
import { and, eq } from 'drizzle-orm';
import db from '../models/drizzle.js';
import { usersTable, jobs, applications } from '../models/schema.js';
import { fail } from '../utils/validation.js';

export async function loadAccount(req, res, next) {
  const [account] = await db.select({ id: usersTable.id, email: usersTable.email, role: usersTable.role, admin_scope: usersTable.admin_scope, email_verified: usersTable.email_verified, demo_workspace_id: usersTable.demo_workspace_id }).from(usersTable).where(eq(usersTable.id, req.user.id));
  requireNormalAccount(account);
  if (!account?.email_verified) fail('Verify your email before continuing.', 401);
  if (account.role === 'admin' && !['all', 'assigned'].includes(account.admin_scope)) fail('Administrator access scope must be configured.', 403);
  req.user = account;
  next();
}
export async function checkJobScope(user, jobId, connection = db) {
  const [job] = await connection.select().from(jobs).where(and(eq(jobs.id, jobId), jobScope(connection)));
  if (!job || (user.admin_scope === 'assigned' && job.admin_id !== user.id)) fail('Job not found or not assigned to you.', 404);
  return job;
}
// Direct IDs need the same historical-data filtering as collection queries.
export async function scopePortalRoutes(req, res, next) {
  const admin = req.user.role === 'admin';
  let path;
  try { path = decodeURIComponent(req.path); } catch { fail('Invalid request path.'); }
  if (!admin && path.startsWith('/admin/')) return next();
  const jobId = path.match(/^\/(?:admin\/jobs|jobs|saved-jobs)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i)?.[1];
  const applicationId = path.match(/^\/(?:admin\/)?applications\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i)?.[1];
  if (jobId) {
    if (admin) await checkJobScope(req.user, jobId);
    else {
      const [job] = await db.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.id, jobId), jobScope(db)));
      if (!job) fail('Job not found.', 404);
    }
  }
  if (applicationId) {
    const [application] = await db.select().from(applications).where(and(eq(applications.id, applicationId), applicationScope(db), ...(admin ? [] : [eq(applications.student_id, req.user.id)])));
    if (!application) fail('Application not found.', 404);
    if (admin) await checkJobScope(req.user, application.job_id);
  }
  next();
}
export function managerOnly(req, res, next) {
  if (req.user.role !== 'admin' || req.user.admin_scope !== 'all') fail('Placement-office manager access is required.', 403);
  next();
}
