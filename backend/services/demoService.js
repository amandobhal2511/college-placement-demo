import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import db from '../models/drizzle.js';
import { demoWorkspaces, usersTable, departments, courses, studentProfiles, jobs, applications, applicationStatusHistory, auditEvents, emailOutbox } from '../models/schema.js';
import { profileSnapshot } from './profileSnapshotService.js';
import { generateAccessToken } from '../utils/jwt.js';
import { createRefreshToken, revokeRefreshToken } from './refreshTokenService.js';
import { fail } from '../utils/validation.js';

export const isDemo = () => process.env.DEMO_MODE === 'true';
export const demoLifetimeMs = 24 * 60 * 60 * 1000;
const cookieOptions = () => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' });

function workspaceCookie(req) {
  try {
    const token = jwt.verify(req.cookies.demoWorkspace, process.env.JWT_SECRET, { algorithms: ['HS256'], audience: 'portal-demo-workspace' });
    return token.sub;
  } catch { return null; }
}

// Only explicitly tagged demo records can be removed. Normal users are never a cleanup target.
async function removeWorkspace(tx, id) {
  const people = await tx.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.demo_workspace_id, id));
  const ids = people.map(p => p.id);
  if (ids.length) {
    const ownedJobs = await tx.select({ id: jobs.id }).from(jobs).where(inArray(jobs.admin_id, ids));
    if (ownedJobs.length) await tx.delete(applications).where(inArray(applications.job_id, ownedJobs.map(j => j.id)));
    await tx.delete(applications).where(inArray(applications.student_id, ids));
    await tx.delete(jobs).where(inArray(jobs.admin_id, ids));
    await tx.delete(auditEvents).where(inArray(auditEvents.actor_id, ids));
    await tx.delete(emailOutbox).where(inArray(emailOutbox.recipient_id, ids));
  }
  await tx.delete(demoWorkspaces).where(eq(demoWorkspaces.id, id));
}

async function seedWorkspace(tx) {
  const [workspace] = await tx.insert(demoWorkspaces).values({ expires_at: new Date(Date.now() + demoLifetimeMs) }).returning();
  const [department] = await tx.insert(departments).values({ name: 'Demo Computer Science', description: 'Fictional academic catalogue for the portfolio demo.' }).onConflictDoUpdate({ target: departments.name, set: { is_active: true } }).returning();
  const [course] = await tx.insert(courses).values({ department_id: department.id, name: 'Demo B.Tech Computer Science', degree_level: 'Undergraduate', duration_years: 4 }).onConflictDoUpdate({ target: [courses.department_id, courses.name], set: { is_active: true } }).returning();
  const people = await tx.insert(usersTable).values([
    { name: 'Demo Placement Officer', role: 'admin', admin_scope: 'assigned' },
    { name: 'Demo Student', role: 'user' },
  ].map(p => ({ ...p, email: `${p.role}.${workspace.id}@example.invalid`, password_hash: 'demo-login-only:' + randomUUID(), email_verified: true, demo_workspace_id: workspace.id }))).returning();
  const teacher = people.find(p => p.role === 'admin');
  const student = people.find(p => p.role === 'user');
  const year = new Date().getUTCFullYear() + 1;
  await tx.insert(studentProfiles).values({ user_id: student.id, department_id: department.id, course_id: course.id, graduation_year: year, student_roll_no: 'DEMO-001', student_id: 'SAMPLE-001', job_email_opt_in: false });
  const createdJobs = await tx.insert(jobs).values([
    { title: 'Graduate Software Developer', company_name: 'SampleWorks (fictional)', salary_min: '600000' },
    { title: 'Frontend Engineering Intern', company_name: 'Example Labs (fictional)', job_type: 'Internship', salary_min: '18000' },
    { title: 'Product Design Trainee', company_name: 'Demo Studio (fictional)', status: 'draft', salary_min: '450000' },
  ].map(j => ({ admin_id: teacher.id, description: 'Fictional opportunity for exploring the placement workflow. No real recruitment takes place. Use sample information only.', job_type: 'Full Time', work_mode: 'Remote', location: 'Demo / Remote', status: 'published', application_deadline: new Date(Date.now() + 7 * demoLifetimeMs), application_questions: [], details: { graduation_years: [year], currency: 'INR', salary_period: j.job_type === 'Internship' ? 'stipend_month' : 'year' }, ...j }))).returning();
  const snapshot = await profileSnapshot(student.id, tx);
  const { admin_id, ...jobSnapshot } = createdJobs[0];
  const [application] = await tx.insert(applications).values({ student_id: student.id, job_id: createdJobs[0].id, profile_snapshot: snapshot, job_snapshot: { ...jobSnapshot, eligibility: [] }, question_answers: [], resume_kind: 'sample', resume_filename: 'sample-resume.pdf', status: 'pending' }).returning();
  await tx.insert(applicationStatusHistory).values({ application_id: application.id, changed_by: student.id, new_status: 'pending', note: 'Sample application created for this demo. No email was sent.' });
  return workspace;
}

export async function enterDemo(req, res) {
  if (!isDemo()) fail('Demo access is not enabled.', 404);
  const role = req.body?.role === 'teacher' ? 'admin' : req.body?.role === 'student' ? 'user' : null;
  if (!role) fail('Choose the student or teacher demo.');
  const reset = req.body?.reset === true;
  const workspace = await db.transaction(async tx => {
    // Serializes allocation and reset, including the free-tier capacity check.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('portal-demo-allocation'))`);
    const [realAccount] = await tx.select({ id: usersTable.id }).from(usersTable).where(isNull(usersTable.demo_workspace_id)).limit(1);
    if (realAccount) fail('Demo requires a separate database without real accounts. Existing data has not been changed.', 503);
    const expired = await tx.select().from(demoWorkspaces).where(lt(demoWorkspaces.expires_at, new Date()));
    for (const row of expired) await removeWorkspace(tx, row.id);
    const id = workspaceCookie(req);
    const [existing] = id ? await tx.select().from(demoWorkspaces).where(eq(demoWorkspaces.id, id)) : [];
    if (existing && !reset) return existing;
    if (existing) await removeWorkspace(tx, existing.id);
    const [{ total }] = await tx.select({ total: sql`count(*)::int` }).from(demoWorkspaces);
    if (total >= 30) fail('The demo is at capacity. Please try again after a workspace expires (within 24 hours).', 429);
    return seedWorkspace(tx);
  });
  const [account] = await db.select().from(usersTable).where(and(eq(usersTable.demo_workspace_id, workspace.id), eq(usersTable.role, role)));
  const remaining = Math.max(0, new Date(workspace.expires_at).getTime() - Date.now());
  const token = jwt.sign({}, process.env.JWT_SECRET, { algorithm: 'HS256', subject: workspace.id, audience: 'portal-demo-workspace', expiresIn: Math.floor(remaining / 1000) });
  res.cookie('demoWorkspace', token, { ...cookieOptions(), maxAge: remaining });
  if (req.cookies.refreshToken) await revokeRefreshToken(req.cookies.refreshToken);
  res.cookie('accessToken', generateAccessToken(account.id, account.role, account.auth_version), { ...cookieOptions(), maxAge: 15 * 60 * 1000 });
  res.cookie('refreshToken', await createRefreshToken(account.id), { ...cookieOptions(), maxAge: remaining });
  res.json({ success: true, user: { id: account.id, name: account.name, role: account.role }, expires_at: workspace.expires_at });
}

export async function checkDemoAccount(account) {
  if (!isDemo()) {
    if (account?.demo_workspace_id) fail('Demo accounts require demo mode.', 401);
    return;
  }
  if (!account?.demo_workspace_id) fail('Use the demo entrance to continue.', 401);
  const [workspace] = await db.select().from(demoWorkspaces).where(eq(demoWorkspaces.id, account.demo_workspace_id));
  if (!workspace || new Date(workspace.expires_at) <= new Date()) fail('Your demo has expired. Start a new demo from the sign-in page.', 401);
}

export async function scopeDemoRoutes(req, res, next) {
  if (!isDemo()) return next();
  const id = req.path.match(/^\/(?:jobs|saved-jobs)\/([0-9a-f-]{36})(?:\/|$)/i)?.[1];
  if (id) {
    const [job] = await db.select({ workspace: usersTable.demo_workspace_id }).from(jobs).innerJoin(usersTable, eq(jobs.admin_id, usersTable.id)).where(eq(jobs.id, id));
    if (job?.workspace !== req.user.demo_workspace_id) fail('Job not found in this demo.', 404);
  }
  next();
}
