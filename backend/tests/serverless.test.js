import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { eq } from 'drizzle-orm';
import { setup, applicationForm } from './helpers.js';
import * as s from '../models/schema.js';

let ctx, student, admin, job;
before(async () => {
  process.env.VERCEL = '1';
  process.env.SIMULATE_RESUME_STORAGE = 'true';
  process.env.CRON_SECRET = 'test-only-secret-with-at-least-32-characters';
  ctx = await setup();
  await ctx.redis.flushdb();
  [student, admin] = await ctx.db.insert(s.usersTable).values([
    { name: 'Portfolio student', email: 'student@example.test', password_hash: 'unused', email_verified: true },
    { name: 'Portfolio staff', email: 'staff@example.test', password_hash: 'unused', email_verified: true, role: 'admin', admin_scope: 'all' },
  ]).returning();
  const [department] = await ctx.db.insert(s.departments).values({ name: 'Normal Engineering' }).returning();
  const [course] = await ctx.db.insert(s.courses).values({ name: 'Normal BTech', department_id: department.id, degree_level: 'Bachelor' }).returning();
  await ctx.request('/api/profile', student, 'PUT', { department_id: department.id, course_id: course.id, graduation_year: 2027, student_roll_no: 'TEST-001', student_id: 'TEST-001' });
  const response = await ctx.request('/api/admin/jobs', admin, 'POST', { title: 'Portfolio job', company_name: 'Fixture', description: 'Test only', job_type: 'Full Time', work_mode: 'Remote', status: 'published', application_deadline: new Date(Date.now() + 86400000).toISOString(), eligibility: [] });
  assert.equal(response.status, 201);
  job = response.body.job;
});
after(async () => { await ctx?.close(); });

test('normal serverless mode validates and discards PDF bytes, preserves workflow and serves an authorized sample', async () => {
  const config = await (await fetch(ctx.origin + '/public/config')).json();
  assert.deepEqual(config, { demo: false, simulateResumeStorage: true, maxResumeBytes: 4 * 1024 * 1024 });
  const submit = form => ctx.request(`/api/jobs/${job.id}/applications`, student, 'POST', form);
  assert.equal((await ctx.request(`/api/jobs/${job.id}/applications`, student, 'POST', { use_sample_resume: true })).status, 400);
  assert.equal((await submit(applicationForm({}, null))).status, 400);
  assert.equal((await submit(applicationForm({}, Buffer.from('invalid')))).status, 400);
  assert.equal((await submit(applicationForm({}, Buffer.alloc(4 * 1024 * 1024 + 1)))).status, 413);
  const result = await submit(applicationForm());
  assert.equal(result.status, 201, JSON.stringify(result.body));
  const application = result.body.application;
  assert.equal(application.resume_kind, 'simulated');
  assert.equal(application.resume_filename, 'sample-resume.pdf');
  assert.equal(application.has_resume, true);
  const [stored] = await ctx.db.select().from(s.applications).where(eq(s.applications.id, application.id));
  assert.equal(stored.resume_storage_key, null);
  assert.ok(stored.resume_size > 0);
  assert.deepEqual(await readdir(ctx.storage), []);
  const { generateAccessToken } = await import('../utils/jwt.js');
  const download = await fetch(ctx.origin + `/api/applications/${application.id}/resume`, { headers: { Authorization: 'Bearer ' + generateAccessToken(student.id, student.role) } });
  assert.equal(download.status, 200);
  assert.equal(Buffer.from(await download.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
  assert.equal((await ctx.request(`/api/admin/jobs/${job.id}`, admin, 'DELETE')).status, 409);
  assert.equal((await ctx.request('/api/applications', student)).body.applications.length, 1);
});

test('serverless requests await bounded captured delivery; cron is authenticated', async () => {
  process.env.EMAIL_DELIVERY_ENABLED = 'true';
  await ctx.request('/api/me', student);
  const remaining = await ctx.db.select().from(s.emailOutbox).where(eq(s.emailOutbox.status, 'pending'));
  assert.equal(remaining.length, 0);
  process.env.CRON_SECRET = 'test-only-secret-with-at-least-32-characters';
  assert.equal((await fetch(ctx.origin + '/internal/maintenance')).status, 401);
  const response = await fetch(ctx.origin + '/internal/maintenance', { headers: { Authorization: 'Bearer ' + process.env.CRON_SECRET } });
  assert.equal(response.status, 200);

});

test('production validation requires normal mail configuration and rejects unsafe disk storage', async () => {
  const { validateProduction } = await import('../services/universityPolicy.js');
  const previous = { ...process.env };
  try {
    Object.assign(process.env, { NODE_ENV: 'production', EMAIL_TEST_CAPTURE: 'false', EMAIL_DELIVERY_ENABLED: 'true', FRONTEND_URL: 'https://portal.example.test', SMTP_USER: 'test@example.test', SMTP_PASS: 'test', SMTP_FROM: 'test@example.test' });
    assert.doesNotThrow(validateProduction);
    process.env.SIMULATE_RESUME_STORAGE = 'false';
    assert.throws(validateProduction, /SIMULATE/);
    process.env.SIMULATE_RESUME_STORAGE = 'true';
    process.env.EMAIL_DELIVERY_ENABLED = 'false';
    assert.throws(validateProduction, /email delivery/);
  } finally { for (const k of Object.keys(process.env)) if (!(k in previous)) delete process.env[k]; Object.assign(process.env, previous); }
});

test('mail abuse budget is shared and atomic without sending any real mail', async () => {
  const { reserveMail } = await import('../services/mailBudget.js');
  process.env.EMAIL_TEST_CAPTURE = 'false'; process.env.MAIL_DAILY_LIMIT = '2';
  try {
    const results = await Promise.allSettled(Array.from({ length: 4 }, reserveMail));
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 2);
    assert.ok(results.filter(r => r.status === 'rejected').every(r => r.reason.code === 'MAIL_BUDGET'));
  } finally { process.env.EMAIL_TEST_CAPTURE = 'true'; delete process.env.MAIL_DAILY_LIMIT; }
});
