import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { setup, applicationForm, validPdf } from './helpers.js';
import * as s from '../models/schema.js';

let ctx, student, other, admin, department, course, job, application;
const fields = { graduation_year: 2027, student_roll_no: ' 001-CS ', student_id: ' 0007-A ', github_url: 'https://github.com/test-student' };
const jobInput = extra => ({ title: 'Form engineer', company_name: 'Form company', description: 'Description', job_type: 'Full time', work_mode: 'Remote', status: 'published', eligibility: [], application_deadline: new Date(Date.now() + 7 * 86400000).toISOString(), ...extra });
before(async () => {
  ctx = await setup();
  [student, other, admin] = await ctx.db.insert(s.usersTable).values([
    { name: 'Form Student', email: 'forms@example.test', password_hash: 'unused', email_verified: true },
    { name: 'Other', email: 'other@example.test', password_hash: 'unused', email_verified: true },
    { name: 'Admin', email: 'admin@example.test', password_hash: 'unused', role: 'admin', email_verified: true },
  ]).returning();
  [department] = await ctx.db.insert(s.departments).values({ name: 'Engineering' }).returning();
  [course] = await ctx.db.insert(s.courses).values({ department_id: department.id, name: 'Computing', degree_level: 'Bachelor' }).returning();
  await ctx.db.insert(s.studentProfiles).values({ user_id: student.id, department_id: department.id, course_id: course.id });
});
after(async () => { if (ctx) await ctx.close(); });
const profileBody = extra => ({ ...fields, department_id: department.id, course_id: course.id, ...extra });
const apply = (body, file = validPdf, filename = 'resume.pdf', type = 'application/pdf', user = student, id = job.id) => ctx.request(`/api/jobs/${id}/applications`, user, 'POST', applicationForm(body, file, filename, type));

test('profile: legacy completion, required identifiers/year and optional clearable GitHub', async () => {
  const incomplete = (await ctx.request('/api/profile', student)).body;
  assert.deepEqual(incomplete.completion.missing, ['graduation_year', 'student_roll_no', 'student_id']);
  for (const key of ['graduation_year', 'student_roll_no', 'student_id']) assert.equal((await ctx.request('/api/profile', student, 'PUT', profileBody({ [key]: '' }))).status, 400);
  assert.equal((await ctx.request('/api/profile', student, 'PUT', profileBody({ graduation_year: [2027] }))).status, 400);
  assert.equal((await ctx.request('/api/profile', student, 'PUT', profileBody({ github_url: 'https://www.github.com/test-student' }))).status, 200);
  for (const github_url of ['http://github.com/user', 'https://github.com.evil.example/user', 'https://evil.example/github.com', 'https://user:secret@github.com/user', 'javascript:alert(1)']) assert.equal((await ctx.request('/api/profile', student, 'PUT', profileBody({ github_url }))).status, 400);
  let response = await ctx.request('/api/profile', student, 'PUT', profileBody({ github_url: '' }));
  assert.equal(response.status, 200); assert.equal(response.body.profile.github_url, null);
  response = await ctx.request('/api/profile', student, 'PUT', profileBody());
  assert.equal(response.body.profile.student_roll_no, '001-CS'); assert.equal(response.body.profile.student_id, '0007-A');
  const summary = (await ctx.request('/api/profile', student)).body.summary;
  assert.equal(summary.name, 'Form Student'); assert.equal(summary.department, 'Engineering');
  assert.equal(summary.github_url, fields.github_url);
});

test('questions: validated types/IDs, stable edits and unauthorized configuration', async () => {
  assert.equal((await ctx.request('/api/admin/jobs', admin, 'POST', jobInput({ application_questions: [{ label: 'Invalid', type: 'file', required: true }] }))).status, 400);
  assert.equal((await ctx.request('/api/admin/jobs', student, 'POST', jobInput({}))).status, 403);
  const result = await ctx.request('/api/admin/jobs', admin, 'POST', jobInput({ application_questions: [{ label: 'Main skill', type: 'short_text', required: true }, { label: 'Project details', type: 'long_text', required: false }] }));
  assert.equal(result.status, 201); job = result.body.job;
  assert.equal(new Set(job.application_questions.map(q => q.id)).size, 2);
  const updated = await ctx.request(`/api/admin/jobs/${job.id}`, admin, 'PUT', jobInput({ application_questions: job.application_questions.map(q => ({ ...q, label: q.label + '?' })) }));
  assert.equal(updated.status, 200); assert.deepEqual(updated.body.job.application_questions.map(q => q.id), job.application_questions.map(q => q.id));
  job = updated.body.job;
  assert.equal((await ctx.request(`/api/admin/jobs/${job.id}`, admin, 'PUT', jobInput({ application_questions: [{ ...job.application_questions[0], id: randomUUID() }] }))).status, 400);
});

test('uploads: missing, empty, false PDF, oversized, extra files and invalid answers leave no records/files', async () => {
  assert.equal((await apply({}, null)).status, 400);
  assert.equal((await apply({}, Buffer.alloc(0))).status, 400);
  assert.equal((await apply({}, Buffer.from('not a PDF'))).status, 400);
  assert.equal((await apply({}, Buffer.from('%PDF-1.7\nnot actually a PDF\n%%EOF'))).status, 400);
  assert.equal((await apply({}, validPdf, 'resume.txt', 'text/plain')).status, 400);
  assert.equal((await apply({}, Buffer.alloc(5 * 1024 * 1024 + 1))).status, 413);
  const two = applicationForm(); two.append('resume', new Blob([validPdf], { type: 'application/pdf' }), 'second.pdf');
  assert.equal((await ctx.request(`/api/jobs/${job.id}/applications`, student, 'POST', two)).status, 400);
  assert.equal((await apply({ answers: {} })).status, 400);
  assert.equal((await apply({ answers: { [randomUUID()]: 'unknown' } })).status, 400);
  assert.equal((await apply({ answers: { [job.application_questions[0].id]: 'a'.repeat(501) } })).status, 400);
  assert.equal((await ctx.db.select().from(s.applications)).length, 0);
  assert.deepEqual(await readdir(ctx.storage), []);
});

test('submission: completeness, stale forms, storage/database rollback, retry and trusted snapshots', async () => {
  const answers = { [job.application_questions[0].id]: 'JavaScript' };
  assert.equal((await apply({ answers }, validPdf, 'resume.pdf', 'application/pdf', other)).status, 409);
  assert.equal((await apply({ answers, profile_version: 'stale' })).status, 409);
  assert.equal((await apply({ answers, form_version: 'stale' })).status, 409);
  const blocker = path.join(ctx.storage, 'blocker'); await writeFile(blocker, 'not a directory');
  process.env.RESUME_STORAGE_DIR = blocker;
  try { assert.equal((await apply({ answers })).status, 503); }
  finally { process.env.RESUME_STORAGE_DIR = ctx.storage; await unlink(blocker); }
  await ctx.db.execute(sql`CREATE FUNCTION reject_upload_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'rollback upload'; END $$`);
  await ctx.db.execute(sql`CREATE TRIGGER reject_upload_history BEFORE INSERT ON application_status_history FOR EACH ROW EXECUTE FUNCTION reject_upload_history()`);
  try { assert.equal((await apply({ answers })).status, 500); }
  finally { await ctx.db.execute(sql`DROP TRIGGER reject_upload_history ON application_status_history`); await ctx.db.execute(sql`DROP FUNCTION reject_upload_history()`); }
  assert.equal((await ctx.db.select().from(s.applications)).length, 0); assert.deepEqual(await readdir(ctx.storage), []);
  const result = await apply({ answers, cover_letter: '', student_id: other.id, profile_snapshot: { name: 'Forged' }, name: 'Forged', graduation_year: '1900' });
  assert.equal(result.status, 201); application = result.body.application;
  assert.equal(application.student_id, student.id); assert.equal(application.cover_letter, null);
  assert.equal(application.profile_snapshot.name, 'Form Student'); assert.equal(application.profile_snapshot.student_roll_no, '001-CS');
  assert.equal(application.profile_snapshot.graduation_year, 2027); assert.equal(application.resume_storage_key, undefined);
  assert.equal(application.question_answers[0].answer, 'JavaScript'); assert.equal(application.question_answers[1].answer, null);
  assert.equal(application.has_resume, true); assert.equal((await readdir(ctx.storage)).length, 1);
  assert.equal((await apply({ answers })).status, 409); assert.equal((await readdir(ctx.storage)).length, 1);
});

test('snapshots remain immutable after profile/question edits; legacy applications stay readable', async () => {
  await ctx.request('/api/profile', student, 'PUT', profileBody({ student_roll_no: 'CHANGED', github_url: '' }));
  await ctx.request(`/api/admin/jobs/${job.id}`, admin, 'PUT', jobInput({ application_questions: [], change_reason: 'Updated questions for the next applicants' }));
  const details = (await ctx.request(`/api/admin/applications/${application.id}`, admin)).body;
  assert.equal(details.application.profile_snapshot.student_roll_no, '001-CS');
  assert.equal(details.application.profile_snapshot.github_url, fields.github_url);
  assert.equal(details.application.question_answers[0].label, 'Main skill?');
  assert.equal(details.application.question_answers[0].answer, 'JavaScript');
  const [legacy] = await ctx.db.insert(s.applications).values({ job_id: job.id, student_id: other.id }).returning();
  const historical = (await ctx.request(`/api/applications/${legacy.id}`, other)).body;
  assert.equal(historical.application.profile_snapshot, null); assert.equal(historical.application.has_resume, false);
  assert.equal((await ctx.request(`/api/admin/applications/${legacy.id}/status`, admin, 'PUT', { status: 'shortlisted' })).status, 200);
});

test('resume download: owner/admin only, attachment headers, exact content and no public storage path', async () => {
  const { generateAccessToken } = await import('../utils/jwt.js');
  const download = user => fetch(`${ctx.origin}/api/applications/${application.id}/resume`, { headers: user ? { Authorization: `Bearer ${generateAccessToken(user.id, user.role)}` } : {} });
  assert.equal((await download()).status, 401); assert.equal((await download(other)).status, 404);
  for (const user of [student, admin]) {
    const response = await download(user);
    assert.equal(response.status, 200); assert.match(response.headers.get('content-disposition'), /^attachment;/);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), validPdf);
  }
  const key = (await readdir(ctx.storage))[0];
  assert.equal((await fetch(`${ctx.origin}/private/resumes/${key}`)).status, 404);
});
