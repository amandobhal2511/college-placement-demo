import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { eq, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setup, applicationForm } from './helpers.js';
import { demoWorkspaces, usersTable, jobs, emailOutbox } from '../models/schema.js';

let ctx;
before(async () => { process.env.DEMO_MODE = 'true'; ctx = await setup(); await ctx.redis.flushdb(); });
after(async () => { await ctx?.close(); });
const execute = promisify(execFile);
function browser() {
  const cookies = new Map();
  return async (path, method = 'GET', body) => {
    const response = await fetch(ctx.origin + path, { method, headers: { Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; '), ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: body instanceof FormData ? body : JSON.stringify(body) }) });
    for (const cookie of response.headers.getSetCookie()) { const pair = cookie.split(';')[0]; const i = pair.indexOf('='); cookies.set(pair.slice(0, i), pair.slice(i + 1)); }
    const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() : await response.arrayBuffer();
    return { status: response.status, data, response };
  };
}

test('demo migration is repeatable and restricts direct Data API access', async () => {
  const options = { env: { ...process.env, MIGRATION_DATABASE_URL: process.env.DATABASE_URL } };
  await execute(process.execPath, ['scripts/migrate-demo.mjs'], options);
  await execute(process.execPath, ['scripts/migrate-demo.mjs'], options);
  const rows = await ctx.db.$client.query("select relname, relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'");
  assert.equal(rows.rows.length, 19);
  assert.ok(rows.rows.every(r => r.relrowsecurity), 'Every application table must deny unprivileged direct access');
});

test('demo isolates visitors, switches roles, uses a sample PDF, preserves 409 protection and resets only its own records', async () => {
  const a = browser(), b = browser();
  assert.equal((await a('/auth/signup', 'POST', {})).status, 403);
  assert.equal((await a('/auth/login', 'POST', {})).status, 403);
  assert.equal((await a('/auth/demo', 'POST', { role: 'manager' })).status, 400);
  const entry = await a('/auth/demo', 'POST', { role: 'student' });
  assert.equal(entry.status, 200, JSON.stringify(entry.data));
  assert.ok(entry.response.headers.getSetCookie().every(c => c.includes('HttpOnly') && c.includes('SameSite=Lax')));
  const aJobs = (await a('/api/jobs')).data.jobs;
  assert.equal(aJobs.length, 2);
  assert.equal((await b('/auth/demo', 'POST', { role: 'teacher' })).status, 200);
  const bJobs = (await b('/api/admin/jobs')).data.jobs;
  assert.equal(bJobs.length, 3);
  const preview = await b('/api/admin/jobs/preview', 'POST', { ...bJobs[0], application_deadline: new Date(Date.now() + 86400000).toISOString() });
  assert.equal(preview.status, 200);
  assert.equal(preview.data.matching_students, 1, 'Preview must not count another workspace student');
  assert.equal((await b('/api/admin/jobs/' + aJobs[0].id, 'DELETE')).status, 404);
  assert.equal((await a('/api/jobs/' + bJobs[0].id)).status, 404);
  assert.equal((await a('/api/saved-jobs/' + bJobs[0].id, 'PUT')).status, 404);
  const target = aJobs.find(j => j.eligibilityResult.canApply);
  assert.equal((await a(`/api/jobs/${target.id}/applications`, 'POST', applicationForm())).status, 400);
  assert.equal((await a(`/api/jobs/${target.id}/applications`, 'POST', { answers: [] })).status, 400);
  const submitted = await a(`/api/jobs/${target.id}/applications`, 'POST', { use_sample_resume: true, answers: {} });
  assert.equal(submitted.status, 201, JSON.stringify(submitted.data));
  assert.equal(submitted.data.application.resume_kind, 'sample');
  assert.equal(submitted.data.application.has_resume, true);
  assert.equal((await a(`/api/jobs/${target.id}/applications`, 'POST', { use_sample_resume: true, answers: {} })).status, 409);
  const resume = await a(`/api/applications/${submitted.data.application.id}/resume`);
  assert.equal(resume.status, 200);
  assert.equal(Buffer.from(resume.data).subarray(0, 4).toString(), '%PDF');
  assert.deepEqual(await readdir(ctx.storage), []);
  assert.equal((await ctx.db.select().from(emailOutbox)).length, 0);
  const teacher = await a('/auth/demo', 'POST', { role: 'teacher' });
  assert.equal(teacher.status, 200);
  assert.equal((await a('/api/admin/jobs')).data.jobs.length, 3);
  assert.equal((await a(`/api/admin/jobs/${target.id}`, 'DELETE')).status, 409);
  assert.equal((await a(`/api/admin/jobs/${target.id}/close`, 'POST', {})).status, 200);
  const draft = (await a('/api/admin/jobs')).data.jobs.find(j => j.status === 'draft');
  assert.equal((await a('/api/admin/jobs/' + draft.id, 'DELETE')).status, 200);
  assert.equal((await a('/api/admin/jobs')).data.jobs.length, 2);
  assert.equal((await b(`/api/admin/applications/${submitted.data.application.id}`)).status, 404);
  assert.equal((await a('/auth/demo', 'POST', { role: 'student', reset: true })).status, 200);
  assert.equal((await a('/api/jobs/' + target.id)).status, 404);
  assert.equal((await a('/api/jobs')).data.jobs.length, 2);
  assert.equal((await b('/api/admin/jobs')).data.jobs.length, 3);
  assert.equal((await ctx.db.select().from(emailOutbox)).length, 0);
});

test('demo expiry rejects access and refresh, bounded writes return Retry-After, and normal accounts block demo allocation without deletion', async () => {
  const client = browser();
  const entry = await client('/auth/demo', 'POST', { role: 'student' });
  const [user] = await ctx.db.select().from(usersTable).where(eq(usersTable.id, entry.data.user.id));
  const key = 'limit:demo-write:' + createHash('sha256').update(user.demo_workspace_id).digest('hex');
  await ctx.redis.set(key, '100', 'EX', 60);
  const throttled = await client('/api/profile', 'PUT', {});
  assert.equal(throttled.status, 429);
  assert.ok(Number(throttled.response.headers.get('retry-after')) > 0);
  await ctx.db.update(demoWorkspaces).set({ expires_at: new Date(Date.now() - 1000) }).where(eq(demoWorkspaces.id, user.demo_workspace_id));
  assert.equal((await client('/api/me')).status, 401);
  assert.equal((await client('/auth/refresh', 'POST')).status, 401);
  assert.equal((await client('/auth/demo', 'POST', { role: 'student' })).status, 200);
  assert.equal((await ctx.db.select().from(usersTable).where(eq(usersTable.id, user.id))).length, 0);
  const [real] = await ctx.db.insert(usersTable).values({ name: 'Preserve existing user', email: 'real@example.test', password_hash: 'unused' }).returning();
  const [{ before }] = await ctx.db.select({ before: sql`count(*)::int` }).from(jobs);
  assert.equal((await client('/auth/demo', 'POST', { role: 'teacher', reset: true })).status, 503);
  assert.equal((await ctx.db.select().from(usersTable).where(eq(usersTable.id, real.id))).length, 1);
  const [{ after }] = await ctx.db.select({ after: sql`count(*)::int` }).from(jobs);
  assert.equal(after, before);
  await assert.rejects(execute(process.execPath, ['scripts/migrate-demo.mjs'], { env: { ...process.env, MIGRATION_DATABASE_URL: process.env.DATABASE_URL } }), /normal accounts/);
});
