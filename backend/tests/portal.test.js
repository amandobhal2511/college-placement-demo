import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setup, applicationForm } from './helpers.js';
import * as s from '../models/schema.js';
import { eq, sql } from 'drizzle-orm';
import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { readdir } from 'node:fs/promises';
let ctx, student, other, admin, department, department2, course, course2, specialization;
const requiredProfile = { graduation_year: 2027, student_roll_no: '001-CS', student_id: '0001-A' };
before(async () => {
  ctx = await setup();
  [student, other, admin] = await ctx.db.insert(s.usersTable).values([
    { name: 'Student', email: 'student@example.test', password_hash: 'unused', email_verified: true },
    { name: 'Other', email: 'other@example.test', password_hash: 'unused', email_verified: true },
    { name: 'Admin', email: 'admin@example.test', password_hash: 'unused', role: 'admin', email_verified: true },
  ]).returning();
  [department, department2] = await ctx.db.insert(s.departments).values([{ name: 'Engineering' }, { name: 'Business' }]).returning();
  [course, course2] = await ctx.db.insert(s.courses).values([{ name: 'Computer Science', department_id: department.id, degree_level: 'Bachelor' }, { name: 'Business', department_id: department2.id, degree_level: 'Bachelor' }]).returning();
  [specialization] = await ctx.db.insert(s.specializations).values({ name: 'AI', course_id: course.id }).returning();
});
after(async () => { if (ctx) await ctx.close(); });

test('profiles: authentication, roles, ownership, academic consistency and persistence', async () => {
  const { request } = ctx;
  assert.equal((await request('/api/profile')).status, 401);
  assert.equal((await request('/api/profile', admin)).status, 403);
  const scoped = await request(`/api/academics?department_id=${department.id}&course_id=${course.id}`, student);
  assert.equal(scoped.body.courses.length, 1);
  assert.equal(scoped.body.specializations[0].id, specialization.id);
  assert.equal((await request('/api/profile', student, 'PUT', { department_id: department.id, course_id: course2.id })).status, 400);
  assert.equal((await request('/api/profile', student, 'PUT', { department_id: department2.id, course_id: course2.id, specialization_id: specialization.id })).status, 400);
  assert.equal((await request('/api/profile', student, 'PUT', { ...requiredProfile, department_id: department.id, course_id: course.id, user_id: other.id })).status, 200);
  assert.equal((await request('/api/profile', student)).body.profile.course_id, course.id);
  assert.equal((await request('/api/profile', other)).body.profile, null);
  assert.equal((await request('/api/profile', student, 'PUT', { department_id: department.id, course_id: course.id, portfolio_url: 'javascript:alert(1)' })).status, 400);
});

const jobInput = (extra = {}) => ({ title: 'Software Engineer', company_name: 'Campus Tech', description: 'Build useful software.', job_type: 'Full time', work_mode: 'Hybrid', application_deadline: new Date(Date.now() + 86400000).toISOString(), eligibility: [], ...extra });
test('jobs: atomic edits, visibility, lifecycle, filters and academic eligibility', async () => {
  const { eligibilityFor } = await import('../services/jobService.js');
  const { request, db } = ctx;
  assert.equal((await request('/api/admin/jobs', student, 'POST', jobInput())).status, 403);
  assert.equal((await request('/api/admin/jobs', admin, 'POST', jobInput({ application_deadline: 'tomorrow' }))).status, 400);
  const created = await request('/api/admin/jobs', admin, 'POST', jobInput({ eligibility: [{ department_id: department.id }] }));
  assert.equal(created.status, 201);
  const id = created.body.job.id;
  assert.equal((await request(`/api/jobs/${id}`, student)).status, 404);
  assert.equal((await request('/api/jobs', student)).body.jobs.length, 0);
  assert.equal((await request(`/api/admin/jobs/${id}`, admin, 'PUT', jobInput({ title: 'Should roll back', eligibility: [{ department_id: department.id, course_id: course2.id }] }))).status, 400);
  assert.equal((await request(`/api/admin/jobs/${id}`, admin)).body.job.title, 'Software Engineer');
  assert.equal((await request(`/api/admin/jobs/${id}/publish`, admin, 'POST')).status, 200);
  const detail = (await request(`/api/jobs/${id}`, student)).body.job;
  assert.equal(detail.eligibilityResult.canApply, true);
  assert.equal((await request('/api/jobs?q=Campus&work_mode=Hybrid&eligible=true', student)).body.jobs.length, 1);
  assert.equal((await request('/api/jobs?q=unknown', student)).body.jobs.length, 0);
  assert.equal((await request(`/api/admin/jobs/${id}`, admin, 'PUT', jobInput())).status, 400);
  const profile = { ...requiredProfile, department_id: department.id, course_id: course.id };
  assert.equal(eligibilityFor(detail, [], profile).canApply, true);
  assert.equal(eligibilityFor(detail, [{ course_id: course2.id }, { department_id: department.id }], profile).canApply, true);
  assert.equal(eligibilityFor(detail, [{ department_id: department.id, course_id: course2.id }], profile).canApply, false);
  assert.equal(eligibilityFor(detail, [{ course_id: course.id }], profile).canApply, true);
  await request(`/api/admin/jobs/${id}/close`, admin, 'POST');
  assert.equal((await request(`/api/jobs/${id}`, student)).body.job.eligibilityResult.canApply, false);
  await db.update(s.jobs).set({ application_deadline: new Date(0) }).where(eq(s.jobs.id, id));
  assert.equal((await request(`/api/admin/jobs/${id}/publish`, admin, 'POST')).status, 400);
  const deleted = await request(`/api/admin/jobs/${id}`, admin, 'DELETE');
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body, { success: true, message: 'Job deleted.' });
  assert.equal((await request(`/api/admin/jobs/${id}`, admin)).status, 404);
});

test('applications: eligibility, concurrent duplicates, ownership, history and protected deletion', async () => {
  const { request, db } = ctx;
  const make = async extra => (await request('/api/admin/jobs', admin, 'POST', jobInput(extra))).body.job;
  const job = await make({ status: 'published', eligibility: [{ course_id: course.id }] });
  assert.equal((await request(`/api/jobs/${job.id}/applications`, admin, 'POST', applicationForm({}))).status, 403);
  assert.equal((await request(`/api/jobs/${job.id}/applications`, other, 'POST', applicationForm({}))).status, 409);
  await request('/api/profile', other, 'PUT', { ...requiredProfile, department_id: department2.id, course_id: course2.id });
  assert.equal((await request(`/api/jobs/${job.id}/applications`, other, 'POST', applicationForm({}))).status, 409);
  const draft = await make({});
  assert.equal((await request(`/api/jobs/${draft.id}/applications`, student, 'POST', applicationForm({}))).status, 404);
  const closed = await make({ status: 'closed' });
  assert.equal((await request(`/api/jobs/${closed.id}/applications`, student, 'POST', applicationForm({}))).status, 409);
  const expired = await make({ status: 'published' });
  await db.update(s.jobs).set({ application_deadline: new Date(0) }).where(eq(s.jobs.id, expired.id));
  assert.equal((await request(`/api/jobs/${expired.id}/applications`, student, 'POST', applicationForm({}))).status, 409);
  const results = await Promise.all([request(`/api/jobs/${job.id}/applications`, student, 'POST', applicationForm({ student_id: other.id })), request(`/api/jobs/${job.id}/applications`, student, 'POST', applicationForm({}))]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  assert.equal((await readdir(ctx.storage)).length, 1, 'Concurrent duplicate must not leave a second resume');
  const application = results.find(r => r.status === 201).body.application;
  assert.equal(application.student_id, student.id);
  await assert.rejects(db.insert(s.applications).values({ student_id: student.id, job_id: job.id }), error => (error.cause?.code ?? error.code) === '23505');
  assert.equal((await request(`/api/applications/${application.id}`, other)).status, 404);
  assert.equal((await request('/api/applications', other)).body.applications.length, 0);
  assert.equal((await request(`/api/admin/jobs/${job.id}/applications`, student)).status, 403);
  assert.equal((await request(`/api/admin/jobs/${job.id}/applications`, admin)).body.applicants.length, 1);
  assert.equal((await request(`/api/admin/applications/${application.id}/status`, student, 'PUT', { status: 'selected' })).status, 403);
  assert.equal((await request(`/api/admin/applications/${application.id}/status`, admin, 'PUT', { status: 'invalid' })).status, 400);
  await request(`/api/admin/applications/${application.id}/status`, admin, 'PUT', { status: 'selected', note: 'Offer confirmed.' });
  await request(`/api/admin/applications/${application.id}/status`, admin, 'PUT', { status: 'selected' });
  const detail = (await request(`/api/applications/${application.id}`, student)).body;
  assert.equal(detail.application.status, 'selected');
  assert.equal(detail.history.length, 2);
  assert.equal(detail.history[1].old_status, 'pending');
  const history = await db.select().from(s.applicationStatusHistory).where(eq(s.applicationStatusHistory.application_id, application.id));
  assert.equal(history.find(h => h.new_status === 'selected').changed_by, admin.id);
  const blocked = await request(`/api/admin/jobs/${job.id}`, admin, 'DELETE');
  assert.equal(blocked.status, 409);
  assert.deepEqual(blocked.body, { success: false, message: 'This job has applications. Close it to preserve applicant records and history.' });
  assert.equal((await request(`/api/admin/jobs/${job.id}`, admin)).body.job.status, 'published');
  assert.equal((await request(`/api/applications/${application.id}`, student)).body.history.length, 2);
  await request(`/api/admin/jobs/${job.id}/close`, admin, 'POST');
  assert.equal((await request(`/api/jobs/${job.id}`, student)).body.job.eligibilityResult.canApply, false);
  // A second selection for the same student must not inflate placement totals.
  const second = await make({ company_name: ' campus TECH ', status: 'published' });
  const secondApp = (await request(`/api/jobs/${second.id}/applications`, student, 'POST', applicationForm({}))).body.application;
  await request(`/api/admin/applications/${secondApp.id}/status`, admin, 'PUT', { status: 'selected' });
});

test('dashboards: accurate counts and student-scoped persisted activity', async () => {
  const { request } = ctx;
  const adminData = await request('/api/admin/dashboard', admin);
  assert.deepEqual(adminData.body.totals, { students: 2, applications: 2, placements: 0, companies: 1, offers: 0, accepted: 0 });
  assert.equal(adminData.body.companies.length, 1);
  const mine = (await request('/api/dashboard', student)).body;
  assert.equal(mine.counts.selected, 2);
  assert.equal(mine.activity.length, 4);
  assert.equal(mine.completion.complete, true);
  assert.equal((await request('/api/dashboard', other)).body.activity.length, 0);
  assert.equal((await request('/api/admin/dashboard', student)).status, 403);
});

test('status and history roll back together when the history write fails', async () => {
  const { db, request } = ctx;
  const [application] = await db.select().from(s.applications);
  const before = await db.select().from(s.applicationStatusHistory).where(eq(s.applicationStatusHistory.application_id, application.id));
  await db.execute(sql`CREATE FUNCTION reject_test_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test history failure'; END $$`);
  await db.execute(sql`CREATE TRIGGER reject_test_history BEFORE INSERT ON application_status_history FOR EACH ROW EXECUTE FUNCTION reject_test_history()`);
  try {
    assert.equal((await request(`/api/admin/applications/${application.id}/status`, admin, 'PUT', { status: 'rejected' })).status, 500);
    const [unchanged] = await db.select().from(s.applications).where(eq(s.applications.id, application.id));
    assert.equal(unchanged.status, application.status);
    assert.equal((await db.select().from(s.applicationStatusHistory).where(eq(s.applicationStatusHistory.application_id, application.id))).length, before.length);
  } finally {
    await db.execute(sql`DROP TRIGGER reject_test_history ON application_status_history`);
    await db.execute(sql`DROP FUNCTION reject_test_history()`);
  }
});

test('sessions: real login, cookie protection, refresh rotation, logout and untrusted origins', async () => {
  const { db, origin, redis } = ctx;
  const password = randomBytes(24).toString('base64url');
  assert.equal((await ctx.request('/auth/signup', null, 'POST', { name: 'Untrusted', email: 'untrusted@example.test', password, role: 'admin' })).status, 400);
  await db.update(s.usersTable).set({ password_hash: await bcrypt.hash(password, 10) }).where(eq(s.usersTable.id, student.id));
  await redis.del('login:127.0.0.1');
  const login = await fetch(origin + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: student.email, password }) });
  assert.equal(login.status, 200);
  const json = await login.json();
  assert.equal(Object.hasOwn(json, 'accessToken'), false, 'Login must not expose an access token in JSON');
  const cookies = login.headers.getSetCookie();
  assert.equal(cookies.every(cookie => cookie.includes('HttpOnly') && cookie.includes('SameSite=Lax')), true);
  const cookie = cookies.map(c => c.split(';')[0]).join('; ');
  assert.equal((await fetch(origin + '/api/me', { headers: { Cookie: cookie } })).status, 200);
  const refreshed = await fetch(origin + '/auth/refresh', { method: 'POST', headers: { Cookie: cookie } });
  assert.equal(refreshed.status, 200);
  assert.equal((await fetch(origin + '/auth/refresh', { method: 'POST', headers: { Cookie: cookie } })).status, 401);
  const newCookie = refreshed.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  assert.equal((await fetch(origin + '/api/profile', { method: 'PUT', headers: { Cookie: newCookie, Origin: 'https://untrusted.example', 'Content-Type': 'application/json' }, body: '{}' })).status, 403);
  assert.equal((await fetch(origin + '/auth/logout', { method: 'POST', headers: { Cookie: newCookie } })).status, 200);
  assert.equal((await fetch(origin + '/auth/refresh', { method: 'POST', headers: { Cookie: newCookie } })).status, 401);
});

test('password reset uses its HTTP-only cookie and revokes refresh sessions', async () => {
  const { storePasswordResetOtp } = await import('../utils/passwordReset.js');
  const { generateOTP, hashOTP } = await import('../utils/otp.js');
  const { createRefreshToken, findRefreshToken } = await import('../services/refreshTokenService.js');
  const otp = generateOTP();
  await storePasswordResetOtp(student.id, await hashOTP(otp));
  const refresh = await createRefreshToken(student.id);
  const response = await fetch(ctx.origin + '/auth/verify-reset-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: student.email, otp }) });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(Object.hasOwn(data, 'resetToken'), false);
  const cookie = response.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const password = randomBytes(24).toString('base64url');
  const reset = await fetch(ctx.origin + '/auth/reset-password', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ password, confirmPassword: password }) });
  assert.equal(reset.status, 200);
  assert.equal(await findRefreshToken(refresh), null);
  const [user] = await ctx.db.select().from(s.usersTable).where(eq(s.usersTable.id, student.id));
  assert.equal(await bcrypt.compare(password, user.password_hash), true);
  const reused = await fetch(ctx.origin + '/auth/reset-password', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ password, confirmPassword: password }) });
  assert.equal(reused.status, 400);
});

test('operator commands provision admins and import a catalogue without overwriting existing records', async () => {
  const password = randomBytes(24).toString('base64url');
  const script = fileURLToPath(new URL('../scripts/provision-admin.js', import.meta.url));
  const env = { ...process.env, ADMIN_NAME: 'Provisioned Admin', ADMIN_EMAIL: 'provisioned@example.test', ADMIN_PASSWORD: password };
  await promisify(execFile)(process.execPath, [script], { env });
  const [admin] = await ctx.db.select().from(s.usersTable).where(eq(s.usersTable.email, env.ADMIN_EMAIL));
  assert.equal(admin.role, 'admin');
  assert.equal(admin.email_verified, true);
  assert.equal(await bcrypt.compare(password, admin.password_hash), true);
  await assert.rejects(promisify(execFile)(process.execPath, [script], { env }));
  const { importAcademics } = await import('../scripts/import-academics.js');
  const input = [{ name: 'Science', courses: [{ name: 'Physics', degree_level: 'Bachelor', specializations: ['Optics'] }] }];
  await importAcademics(input);
  await importAcademics(input);
  assert.equal((await ctx.db.select().from(s.departments).where(eq(s.departments.name, 'Science'))).length, 1);
  assert.equal((await ctx.db.select().from(s.courses).where(eq(s.courses.name, 'Physics'))).length, 1);
});
