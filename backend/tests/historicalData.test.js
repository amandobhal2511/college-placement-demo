import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { eq, inArray } from 'drizzle-orm';
import bcrypt from 'bcrypt';
import { setup } from './helpers.js';
import * as s from '../models/schema.js';

const execute = promisify(execFile);
let ctx, student, manager, assigned, legacyStudent, legacyAdmin, job, legacyJob, normalApp, crossApps, workspace, profile, password;
before(async () => {
  ctx = await setup();
  await ctx.redis.flushdb();
  [workspace] = await ctx.db.insert(s.demoWorkspaces).values({ expires_at: new Date(0) }).returning();
  password = 'Isolated-fixture-password-123!';
  const password_hash = await bcrypt.hash(password, 10);
  [student, manager, assigned, legacyStudent, legacyAdmin] = await ctx.db.insert(s.usersTable).values([
    { name: 'Normal student', email: 'normal@example.test' },
    { name: 'Manager', email: 'manager@example.test', role: 'admin', admin_scope: 'all' },
    { name: 'Assigned teacher', email: 'assigned@example.test', role: 'admin', admin_scope: 'assigned' },
    { name: 'Historical student', email: 'historical-student@example.test', demo_workspace_id: workspace.id },
    { name: 'Historical teacher', email: 'historical-teacher@example.test', role: 'admin', demo_workspace_id: workspace.id },
  ].map(user => ({ ...user, email_verified: true, password_hash }))).returning();
  const [department] = await ctx.db.insert(s.departments).values({ name: 'Shared historical catalogue' }).returning();
  const [course] = await ctx.db.insert(s.courses).values({ name: 'Shared course', department_id: department.id, degree_level: 'Bachelor' }).returning();
  profile = { department_id: department.id, course_id: course.id, graduation_year: new Date().getUTCFullYear() + 1, student_roll_no: 'FIXTURE', student_id: 'FIXTURE' };
  await ctx.db.insert(s.studentProfiles).values([student, legacyStudent].map(u => ({ ...profile, user_id: u.id })));
  [job, legacyJob] = await ctx.db.insert(s.jobs).values([manager, legacyAdmin].map(u => ({ admin_id: u.id, title: 'Scope fixture', company_name: 'Fixture', description: 'Isolated test', job_type: 'Full Time', work_mode: 'Remote', status: 'published', application_deadline: new Date(Date.now() + 86400000), details: { graduation_years: [profile.graduation_year] } }))).returning();
  [normalApp, ...crossApps] = await ctx.db.insert(s.applications).values([
    { student_id: student.id, job_id: job.id },
    { student_id: student.id, job_id: legacyJob.id },
    { student_id: legacyStudent.id, job_id: job.id },
    { student_id: legacyStudent.id, job_id: legacyJob.id },
  ].map(a => ({ ...a, resume_kind: 'sample', resume_filename: 'sample-resume.pdf' }))).returning();
  // Historical sample metadata is intentionally preserved, never relabelled.
  await ctx.db.insert(s.applicationStatusHistory).values([normalApp, ...crossApps].map(a => ({ application_id: a.id, changed_by: a.student_id, new_status: 'pending', note: 'Historical fixture' })));
  await ctx.db.insert(s.applicationStatusHistory).values({ application_id: normalApp.id, changed_by: legacyAdmin.id, new_status: 'pending', note: 'Quarantined historical actor' });
  await ctx.db.insert(s.internalNotes).values({ application_id: normalApp.id, author_id: legacyAdmin.id, note: 'Quarantined historical actor' });
  await ctx.db.insert(s.internalNotes).values(crossApps.map(a => ({ application_id: a.id, author_id: legacyAdmin.id, note: 'Quarantined note' })));
  await ctx.db.insert(s.interviews).values(crossApps.map(a => ({ application_id: a.id, title: 'Quarantined interview', starts_at: new Date(Date.now() + 3600000), location: 'Fixture' })));
  await ctx.db.insert(s.savedJobs).values([{ student_id: student.id, job_id: job.id }, { student_id: student.id, job_id: legacyJob.id }, { student_id: legacyStudent.id, job_id: job.id }]);
  await ctx.db.insert(s.applicationDrafts).values({ student_id: student.id, job_id: legacyJob.id, answers: {}, cover_letter: 'Quarantined draft' });
});
after(async () => { await ctx?.close(); });

test('historical accounts cannot use login, access, refresh or recovery; normal sessions survive rejection', async () => {
  const { createRefreshToken, findRefreshToken } = await import('../services/refreshTokenService.js');
  const normalToken = await createRefreshToken(student.id);
  for (const account of [legacyStudent, legacyAdmin]) {
    assert.equal((await ctx.request('/api/me', account)).status, 401);
    assert.equal((await ctx.request('/auth/login', null, 'POST', { email: account.email, password })).status, 401);
    assert.equal((await ctx.request('/auth/resendOTP', null, 'POST', { email: account.email })).status, 404);
    assert.equal((await ctx.request('/auth/verify-email', null, 'POST', { email: account.email, otp: '123456' })).status, 404);
    assert.equal((await ctx.request('/auth/forgot-password', null, 'POST', { email: account.email })).status, 200);
    assert.equal(await ctx.redis.get('password-reset:' + account.id), null);
    assert.equal((await ctx.request('/auth/verify-reset-otp', null, 'POST', { email: account.email, otp: '123456' })).status, 400);
    const token = await createRefreshToken(account.id);
    const before = await findRefreshToken(token);
    const response = await fetch(ctx.origin + '/auth/refresh', { method: 'POST', headers: { Cookie: 'refreshToken=' + token } });
    assert.equal(response.status, 401);
    assert.deepEqual(await findRefreshToken(token), before);
  }
  assert.ok(await findRefreshToken(normalToken));
  const refresh = await fetch(ctx.origin + '/auth/refresh', { method: 'POST', headers: { Cookie: 'refreshToken=' + normalToken } });
  assert.equal(refresh.status, 200);
  assert.equal(await findRefreshToken(normalToken), null);
  assert.equal((await ctx.request('/api/me', student)).status, 200);
  const { createPasswordResetSession } = await import('../utils/passwordReset.js');
  const token = await createPasswordResetSession(legacyStudent.id);
  const reset = await fetch(ctx.origin + '/auth/reset-password', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'passwordResetToken=' + token }, body: JSON.stringify({ password: 'New-fixture-password-123!' }) });
  assert.equal(reset.status, 400);
  const [preserved] = await ctx.db.select().from(s.usersTable).where(eq(s.usersTable.id, legacyStudent.id));
  assert.equal(preserved.password_hash, legacyStudent.password_hash);
});

test('collections, dashboards and eligibility previews exclude historical and cross-linked records', async () => {
  assert.deepEqual((await ctx.request('/api/jobs', student)).body.jobs.map(j => j.id), [job.id]);
  assert.deepEqual((await ctx.request('/api/admin/jobs', manager)).body.jobs.map(j => j.id), [job.id]);
  assert.equal((await ctx.request('/api/admin/jobs', assigned)).body.jobs.length, 0);
  assert.deepEqual((await ctx.request('/api/saved-jobs', student)).body.jobs.map(j => j.id), [job.id]);
  assert.deepEqual((await ctx.request('/api/applications', student)).body.applications.map(a => a.application.id), [normalApp.id]);
  assert.deepEqual((await ctx.request(`/api/admin/jobs/${job.id}/applications`, manager)).body.applicants.map(a => a.application.id), [normalApp.id]);
  const dashboard = (await ctx.request('/api/dashboard', student)).body;
  assert.equal(dashboard.counts.pending, 1);
  const detail = await ctx.request('/api/admin/applications/' + normalApp.id, manager);
  assert.equal(detail.status, 200); assert.equal(detail.body.history.length, 1); assert.equal(detail.body.notes.length, 0);
  assert.deepEqual(dashboard.activity.map(a => a.application_id), [normalApp.id]);
  const staff = (await ctx.request('/api/admin/dashboard', manager)).body;
  assert.equal(staff.totals.applications, 1); assert.equal(staff.totals.students, 1);
  const preview = await ctx.request('/api/admin/jobs/preview', manager, 'POST', { ...job, eligibility: [] });
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.matching_students, 1);
});

test('direct job, draft, saved-job and cross-linked application operations remain inaccessible', async () => {
  for (const [path, actor, method, body] of [
    [`/api/jobs/${legacyJob.id}`, student], [`/api/admin/jobs/${legacyJob.id}`, manager],
    [`/api/admin/jobs/${job.id}`, assigned], [`/api/jobs/${legacyJob.id}/draft`, student],
    [`/api/jobs/${legacyJob.id}/draft`, student, 'PUT', { answers: {} }],
    [`/api/saved-jobs/${legacyJob.id}`, student, 'PUT'], [`/api/saved-jobs/${legacyJob.id}`, student, 'DELETE'],
    [`/api/jobs/${legacyJob.id}/applications`, student, 'POST', { use_sample_resume: true }],
  ]) assert.equal((await ctx.request(path, actor, method, body)).status, 404, path);
  for (const app of crossApps) {
    for (const actor of [student, manager, assigned]) {
      const prefix = actor.role === 'admin' ? '/api/admin/applications/' : '/api/applications/';
      assert.equal((await ctx.request(prefix + app.id, actor)).status, 404);
      assert.equal((await ctx.request(`/api/applications/${app.id}/resume`, actor)).status, 404);
    }
    for (const [suffix, method, body] of [
      ['status', 'PUT', { status: 'under_review' }], ['notes', 'POST', { note: 'Must not write' }],
      ['interviews', 'POST', { title: 'Must not schedule', starts_at: new Date(Date.now() + 86400000).toISOString(), location: 'Room' }],
      ['reopen', 'POST', { reason: 'Must not reopen' }],
    ]) assert.equal((await ctx.request(`/api/admin/applications/${app.id}/${suffix}`, manager, method, body)).status, 404);
    assert.equal((await ctx.request(`/api/applications/${app.id}/withdraw`, student, 'POST')).status, 404);
  }
  // Express decodes route params; encoded UUIDs must not bypass pre-route guards.
  const encoded = id => '%' + id.charCodeAt(0).toString(16) + id.slice(1);
  assert.equal((await ctx.request('/api/jobs/' + encoded(legacyJob.id), student)).status, 404);
  assert.equal((await ctx.request('/api/admin/jobs/' + encoded(legacyJob.id), manager)).status, 404);
  assert.equal((await ctx.request('/api/applications/' + encoded(crossApps[0].id), student)).status, 404);
  assert.equal((await ctx.request('/api/admin/applications/' + encoded(crossApps[1].id), manager)).status, 404);
  assert.equal((await ctx.request('/api/jobs/' + encoded(job.id), student)).status, 200);
  const bulk = await ctx.request(`/api/admin/jobs/${job.id}/bulk-status`, manager, 'POST', { ids: [normalApp.id, crossApps[1].id], status: 'under_review' });
  assert.equal(bulk.status, 409);
  const [unchanged] = await ctx.db.select().from(s.applications).where(eq(s.applications.id, normalApp.id));
  assert.equal(unchanged.status, 'pending');
  assert.equal((await fetch(ctx.origin + '/auth/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'teacher', reset: true }) })).status, 404);
  assert.deepEqual(await ctx.db.select().from(s.demoWorkspaces), [workspace]);
  assert.equal((await ctx.request(`/api/jobs/${job.id}/applications`, student, 'POST', { use_sample_resume: true })).status, 400);
});

test('queued historical recipients and cross-linked events remain untouched while valid mail delivers', async () => {
  const { queueEmail } = await import('../services/recruitmentService.js');
  await queueEmail(ctx.db, legacyStudent.id, 'blocked', 'Blocked', 'Blocked', 'login.html');
  assert.equal((await ctx.db.select().from(s.emailOutbox)).length, 0);
  const events = await ctx.db.insert(s.emailOutbox).values([
    { recipient_id: legacyStudent.id, recipient: legacyStudent.email, link: 'login.html' },
    { recipient_id: null, recipient: legacyStudent.email, link: 'login.html' },
    { recipient_id: student.id, recipient: student.email, link: 'job.html?id=' + legacyJob.id },
    { recipient_id: student.id, recipient: student.email, link: 'application.html?id=' + crossApps[0].id },
    { recipient_id: student.id, recipient: student.email, link: 'application.html?id=' + crossApps[1].id },
    { recipient_id: student.id, recipient: legacyStudent.email, link: 'login.html' },
    { recipient_id: student.id, recipient: student.email, link: 'login.html' },
  ].map((e, i) => ({ ...e, event_key: 'fixture-' + i, subject: 'Fixture', body: 'Fixture', available_at: new Date(0), created_at: new Date(i * 1000), ...(i === 0 ? { status: 'sending', locked_at: new Date(0) } : {}) }))).returning();
  const { deliverEmails } = await import('../jobs/recruitmentWorker.js');
  const sent = [];
  await deliverEmails({ limit: 1, send: async mail => sent.push(mail) });
  assert.equal(sent.length, 1); assert.equal(sent[0].to, student.email);
  const untouched = await ctx.db.select().from(s.emailOutbox).where(inArray(s.emailOutbox.id, events.slice(0, -1).map(e => e.id))).orderBy(s.emailOutbox.created_at);
  assert.deepEqual(untouched, events.slice(0, -1));
});

test('maintenance, cancellation and document retention preserve quarantined records', async () => {
  const { maintainRecruitment } = await import('../jobs/recruitmentWorker.js');
  await ctx.db.update(s.jobs).set({ application_deadline: new Date(0) }).where(eq(s.jobs.id, legacyJob.id));
  const notesBefore = await ctx.db.select().from(s.internalNotes).orderBy(s.internalNotes.id);
  const before = await ctx.db.select().from(s.applications).where(inArray(s.applications.id, crossApps.map(a => a.id))).orderBy(s.applications.id);
  await maintainRecruitment();
  const [preserved] = await ctx.db.select().from(s.jobs).where(eq(s.jobs.id, legacyJob.id));
  assert.equal(preserved.status, 'published');
  assert.equal((await ctx.request(`/api/admin/jobs/${job.id}/cancel`, manager, 'POST', { reason: 'Fixture cancellation' })).status, 200);
  await ctx.db.update(s.jobs).set({ status: 'completed', completed_at: new Date(0) }).where(eq(s.jobs.id, job.id));
  process.env.RETENTION_REVIEW_DAYS = '1';
  try { assert.equal((await ctx.request(`/api/admin/jobs/${job.id}/remove-documents`, manager, 'POST', { reason: 'Fixture retention review' })).status, 200); }
  finally { delete process.env.RETENTION_REVIEW_DAYS; }
  assert.deepEqual(await ctx.db.select().from(s.applications).where(inArray(s.applications.id, crossApps.map(a => a.id))).orderBy(s.applications.id), before);
  assert.deepEqual(await ctx.db.select().from(s.internalNotes).orderBy(s.internalNotes.id), notesBefore);
  assert.equal((await ctx.request(`/api/admin/jobs/${job.id}`, manager, 'DELETE')).status, 409);
  assert.deepEqual(await ctx.db.select().from(s.demoWorkspaces), [workspace]);
});

test('deployment migration retains repeatability and denies unprivileged Data API access', async () => {
  // Roles and grants exist only on the isolated disposable test server/database.
  for (const role of ['anon', 'authenticated']) {
    await ctx.db.$client.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${role}') THEN CREATE ROLE "${role}" NOLOGIN; END IF; END $$`);
    await ctx.db.$client.query(`GRANT SELECT ON ALL TABLES IN SCHEMA public TO "${role}"`);
    await ctx.db.$client.query(`GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO "${role}"`);
  }
  const options = { env: { ...process.env, MIGRATION_DATABASE_URL: process.env.DATABASE_URL }, windowsHide: true };
  await execute(process.execPath, ['scripts/migrate-deployment.mjs'], options);
  await execute(process.execPath, ['scripts/migrate-deployment.mjs'], options);
  const tables = await ctx.db.$client.query("select relname, relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'");
  assert.equal(tables.rows.length, 19);
  assert.ok(tables.rows.every(row => row.relrowsecurity));
  for (const role of ['anon', 'authenticated']) {
    const privileges = await ctx.db.$client.query("select bool_or(has_table_privilege($1, c.oid, 'SELECT')) as readable from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'", [role]);
    assert.equal(privileges.rows[0].readable, false);
    const sequences = await ctx.db.$client.query("select coalesce(bool_or(has_sequence_privilege($1, c.oid, 'USAGE')), false) as usable from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='S'", [role]);
    assert.equal(sequences.rows[0].usable, false);
  }
  assert.deepEqual(await ctx.db.select().from(s.demoWorkspaces), [workspace]);
});

test('retired mode configuration accepts only absent or false and both entry points reject enabled mode', async () => {
  const { validateProduction } = await import('../services/universityPolicy.js');
  const previous = { ...process.env };
  try {
    process.env.NODE_ENV = 'development'; delete process.env.DEMO_MODE;
    assert.doesNotThrow(validateProduction);
    process.env.DEMO_MODE = 'false'; assert.doesNotThrow(validateProduction);
    for (const value of ['true', 'TRUE', '0', '', ' false ']) {
      process.env.DEMO_MODE = value; assert.throws(validateProduction, /DEMO_MODE is retired/);
    }
    for (const entry of ['../index.js', 'server/server.js']) {
      await assert.rejects(execute(process.execPath, [entry], { env: { ...process.env, DEMO_MODE: 'true' }, windowsHide: true }), /DEMO_MODE is retired/);
    }
  } finally { for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key]; Object.assign(process.env, previous); }
});
