import { eq } from 'drizzle-orm';
import db from '../models/drizzle.js';
import { usersTable, jobs, applications } from '../models/schema.js';
import { fail } from '../utils/validation.js';

export async function loadAccount(req, res, next) {
  const [account] = await db.select({ id: usersTable.id, email: usersTable.email, role: usersTable.role, admin_scope: usersTable.admin_scope, email_verified: usersTable.email_verified, demo_workspace_id: usersTable.demo_workspace_id }).from(usersTable).where(eq(usersTable.id, req.user.id));
  if (!account?.email_verified) fail('Verify your email before continuing.', 401);
  if (account.role === 'admin' && !['all', 'assigned'].includes(account.admin_scope)) fail('Administrator access scope must be configured.', 403);
  req.user = account;
  next();
}
export async function checkJobScope(user, jobId, connection = db) {
  const [job] = await connection.select().from(jobs).where(eq(jobs.id, jobId));
  if (!job || (user.admin_scope === 'assigned' && job.admin_id !== user.id)) fail('Job not found or not assigned to you.', 404);
  const [owner] = await connection.select({ workspace: usersTable.demo_workspace_id }).from(usersTable).where(eq(usersTable.id, job.admin_id));
  if (!owner || owner.workspace !== (user.demo_workspace_id || null)) fail('Job not found or not assigned to you.', 404);
  return job;
}
export async function scopeAdminRoutes(req, res, next) {
  if (req.user.role !== 'admin') return next();
  const jobId = req.path.match(/^\/admin\/jobs\/([0-9a-f-]{36})(?:\/|$)/i)?.[1];
  const applicationId = req.path.match(/^\/(?:admin\/)?applications\/([0-9a-f-]{36})(?:\/|$)/i)?.[1];
  if (jobId) await checkJobScope(req.user, jobId);
  if (applicationId) {
    const [application] = await db.select().from(applications).where(eq(applications.id, applicationId));
    if (!application) fail('Application not found.', 404);
    await checkJobScope(req.user, application.job_id);
  }
  next();
}
export function managerOnly(req, res, next) {
  if (req.user.role !== 'admin' || req.user.admin_scope !== 'all') fail('Placement-office manager access is required.', 403);
  next();
}
