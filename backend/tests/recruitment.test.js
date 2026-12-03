import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { eq, sql } from 'drizzle-orm';
import { setup, applicationForm } from './helpers.js';
import * as s from '../models/schema.js';
let ctx, admin, teacher, student, other, department, course, job, application;
const future = () => new Date(Date.now() + 3 * 86400000).toISOString();
const jobInput = (extra = {}) => ({ title: 'Graduate Engineer', company_name: 'University Partner', description: 'A campus opportunity', job_type: 'Full time', work_mode: 'Hybrid', application_deadline: future(), eligibility: [], details: { currency: 'INR', salary_period: 'year', graduation_years: [2027] }, ...extra });
before(async () => {
  ctx = await setup();
  [admin, teacher, student, other] = await ctx.db.insert(s.usersTable).values([
    { name: 'Manager', email: 'manager@doonuniversity.ac.in', password_hash: 'unused', role: 'admin', admin_scope: 'all', email_verified: true },
    { name: 'Teacher', email: 'teacher@doonuniversity.ac.in', password_hash: 'unused', role: 'admin', admin_scope: 'assigned', email_verified: true },
    { name: 'Student', email: 'student.feedback@gmail.com', password_hash: 'unused', email_verified: true },
    { name: 'Other batch', email: '25ce92@doonuniversity.ac.in', password_hash: 'unused', email_verified: true },
  ]).returning();
  [department] = await ctx.db.insert(s.departments).values({ name: 'Technology' }).returning();
  [course] = await ctx.db.insert(s.courses).values({ name: 'Computing', degree_level: 'Bachelor', department_id: department.id }).returning();
  // Old accounts may have opted out before the participation control was removed.
  for (const [user, year] of [[student, 2027], [other, 2028]]) await ctx.db.insert(s.studentProfiles).values({ user_id: user.id, department_id: department.id, course_id: course.id, student_roll_no: user.name, student_id: user.id, graduation_year: year, placement_participating: false });
});
after(async () => { await ctx?.close(); });

test('queued delivery follows SMTP configuration and respects an explicit pause', async () => {
  const { emailDeliveryEnabled } = await import('../services/emailPolicy.js');
  assert.equal(emailDeliveryEnabled({ SMTP_USER: 'configured', SMTP_PASS: 'configured' }), true);
  assert.equal(emailDeliveryEnabled({ SMTP_USER: 'configured', SMTP_PASS: 'configured', EMAIL_DELIVERY_ENABLED: 'false' }), false);
  assert.equal(emailDeliveryEnabled({}), false);
  const { runRecruitmentTasks } = await import('../jobs/recruitmentWorker.js');
  let delivered = 0; const logs = [];
  await runRecruitmentTasks({ maintain: async () => { throw new Error('maintenance unavailable'); }, deliver: async () => { delivered++; }, deliveryEnabled: true, log: text => logs.push(text) });
  assert.equal(delivered, 1); assert.equal(logs.length, 1);
  await runRecruitmentTasks({ maintain: async () => {}, deliver: async () => { delivered++; }, deliveryEnabled: false });
  assert.equal(delivered, 1);
});

test('generic email validation and publication emails target matching verified students from any provider', async () => {
  const { validEmail } = await import('../utils/email.js');
  for (const email of ['24ce91@doonuniversity.ac.in', 'student+pilot@gmail.com', 'tester@outlook.com', ' Test.User@Example.org ']) assert.equal(validEmail(email), true, email);
  for (const email of ['missing-at', 'a@@gmail.com', 'a@gmail', 'a@-gmail.com', 'a..b@gmail.com', 'a@domain..com', 'a b@gmail.com', 'a@domain.com\nBcc: victim@example.test', null, {}]) assert.equal(validEmail(email), false);
  assert.equal((await ctx.request('/auth/signup', null, 'POST', { name: 'Invalid', email: 'invalid-email', password: 'UnsharedTestPassword123' })).status, 400);
  const preview = await ctx.request('/api/admin/jobs/preview', admin, 'POST', jobInput());
  assert.equal(preview.body.matching_students, 1);
  job = (await ctx.request('/api/admin/jobs', admin, 'POST', jobInput())).body.job;
  assert.equal((await ctx.request(`/api/admin/jobs/${job.id}/publish`, admin, 'POST')).status, 200);
  assert.equal((await ctx.request('/api/jobs?eligible=true', student)).body.jobs.some(row => row.id === job.id), true);
  assert.equal((await ctx.request('/api/jobs?eligible=true', other)).body.jobs.some(row => row.id === job.id), false);
  const wrongYear = await ctx.request(`/api/jobs/${job.id}/applications`, other, 'POST', applicationForm());
  assert.equal(wrongYear.status, 409); assert.match(wrongYear.body.message, /graduation batch/);
  const emails = await ctx.db.select().from(s.emailOutbox);
  assert.equal(emails.length, 1); assert.equal(emails[0].recipient_id, student.id);
  assert.equal((await ctx.request(`/api/admin/jobs/${job.id}/publish`, admin, 'POST')).status, 200);
  assert.equal((await ctx.db.select().from(s.emailOutbox)).length, 1);
  assert.equal((await ctx.request(`/api/admin/jobs/${job.id}`, teacher)).status, 404);
  assert.equal((await ctx.request('/api/admin/dashboard', teacher)).body.companies.length, 0);
  assert.equal((await ctx.request('/api/admin/operations', teacher)).status, 404);
});

test('saved jobs, private drafts, submission receipts and original posting snapshots', async () => {
  const path = `/api/jobs/${job.id}`;
  assert.equal((await ctx.request('/api/saved-jobs/' + job.id, student, 'PUT')).status, 200);
  assert.equal((await ctx.request('/api/saved-jobs', student)).body.jobs.length, 1);
  assert.equal((await ctx.request('/api/saved-jobs', other)).body.jobs.length, 0);
  assert.equal((await ctx.request(path + '/draft', student, 'PUT', { answers: {}, cover_letter: 'My draft' })).status, 200);
  assert.equal((await ctx.request(path + '/draft', other)).body.draft, null);
  application = (await ctx.request(path + '/applications', student, 'POST', applicationForm())).body.application;
  assert.ok(application?.id, 'Legacy participation=false must not prevent applying');
  const dashboard = (await ctx.request('/api/admin/dashboard', admin)).body;
  const dashboardJob = dashboard.companies.flatMap(company => company.jobs).find(row => row.id === job.id);
  assert.equal(dashboardJob.application_count, 1);
  assert.equal(dashboardJob.pending_applications, 1);
  assert.equal(application.job_snapshot.title, job.title);
  assert.equal((await ctx.request(path + '/draft', student)).body.draft, null);
  const latest = (await ctx.request('/api/admin/jobs/' + job.id, admin)).body.job;
  assert.equal((await ctx.request('/api/admin/jobs/' + job.id, admin, 'PUT', { ...latest, title: 'Updated posting' })).status, 400);
  assert.equal((await ctx.request('/api/admin/jobs/' + job.id, admin, 'PUT', { ...latest, title: 'Updated posting', change_reason: 'Clarifying role title' })).status, 200);
  assert.equal((await ctx.request('/api/applications/' + application.id, student)).body.application.job_snapshot.title, job.title);
  assert.ok((await ctx.db.select().from(s.emailOutbox)).some(e => e.event_key.startsWith('submitted:' + application.id)));
  assert.equal((await ctx.request('/api/admin/applications/' + application.id, teacher)).status, 404);
});

test('rejection is terminal; explicit reopening requires reason and atomically records history/email', async () => {
  const path = '/api/admin/applications/' + application.id;
  assert.equal((await ctx.request(path + '/status', admin, 'PUT', { status: 'rejected', note: 'Requirements not met.' })).status, 200);
  const before = (await ctx.request(path, admin)).body;
  assert.deepEqual(before.allowed_statuses, []);
  assert.equal((await ctx.request(path + '/status', admin, 'PUT', { status: 'interview' })).status, 409);
  assert.equal((await ctx.request('/api/admin/jobs/' + job.id + '/bulk-status', admin, 'POST', { ids: [application.id], status: 'interview' })).status, 409);
  assert.equal((await ctx.request(path + '/reopen', admin, 'POST', {})).status, 400);
  assert.equal((await ctx.request(path + '/reopen', student, 'POST', { reason: 'Bypass' })).status, 403);
  assert.equal((await ctx.request(path + '/reopen', admin, 'POST', { reason: 'Correcting an accidental rejection.' })).status, 200);
  const after = (await ctx.request(path, admin)).body;
  assert.equal(after.application.status, 'under_review'); assert.equal(after.history.length, before.history.length + 1);
  assert.match(after.history.at(-1).note, /Correcting/);
  const pending = await ctx.db.select().from(s.emailOutbox);
  await ctx.db.execute(sql`CREATE FUNCTION reject_recruitment_email() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test'; END $$`);
  await ctx.db.execute(sql`CREATE TRIGGER reject_recruitment_email BEFORE INSERT ON email_outbox FOR EACH ROW EXECUTE FUNCTION reject_recruitment_email()`);
  try {
    assert.equal((await ctx.request(path + '/status', admin, 'PUT', { status: 'shortlisted' })).status, 500);
    assert.equal((await ctx.request(path, admin)).body.application.status, 'under_review');
    assert.equal((await ctx.db.select().from(s.emailOutbox)).length, pending.length);
  } finally { await ctx.db.execute(sql`DROP TRIGGER reject_recruitment_email ON email_outbox`); await ctx.db.execute(sql`DROP FUNCTION reject_recruitment_email()`); }
});

test('private notes stay private; interview times and final outcomes drive placement counts', async () => {
  const path = '/api/admin/applications/' + application.id;
  assert.equal((await ctx.request(path + '/notes', admin, 'POST', { note: 'Private committee discussion.' })).status, 200);
  assert.equal(Object.hasOwn((await ctx.request('/api/applications/' + application.id, student)).body, 'notes'), false);
  const interview = await ctx.request(path + '/interviews', admin, 'POST', { title: 'Technical interview', starts_at: future(), location: 'Placement office', duration_minutes: 45 });
  assert.equal(interview.status, 200); assert.equal((await ctx.request(path, admin)).body.application.status, 'interview');
  assert.equal((await ctx.request('/api/applications/' + application.id, student)).body.interviews.length, 1);
  for (const status of ['selected', 'offer_issued']) assert.equal((await ctx.request(path + '/status', admin, 'PUT', { status })).status, 200);
  assert.equal((await ctx.request('/api/admin/dashboard', admin)).body.totals.placements, 0);
  assert.equal((await ctx.request('/api/applications/' + application.id + '/respond', other, 'POST', { status: 'offer_accepted' })).status, 404);
  assert.equal((await ctx.request('/api/applications/' + application.id + '/respond', student, 'POST', { status: 'offer_accepted' })).status, 200);
  assert.equal((await ctx.request(path + '/status', admin, 'PUT', { status: 'joined' })).status, 200);
  const report = (await ctx.request('/api/admin/dashboard?graduation_year=2027', admin)).body;
  assert.equal(report.totals.placements, 1); assert.equal(report.totals.offers, 1); assert.equal(Object.hasOwn(report, 'metrics'), false); assert.equal(Object.hasOwn(report, 'report'), false);
});

test('close, completion, archive, duplication and cancellation preserve history', async () => {
  const path = '/api/admin/jobs/' + job.id;
  assert.equal((await ctx.request(path, admin, 'DELETE')).status, 409);
  assert.equal((await ctx.request(path + '/complete', admin, 'POST')).status, 409);
  assert.equal((await ctx.request(path + '/close', admin, 'POST')).status, 200);
  assert.equal((await ctx.request(path + '/complete', admin, 'POST')).status, 200);
  assert.equal((await ctx.request(path + '/archive', admin, 'POST')).status, 200);
  assert.equal((await ctx.request('/api/applications/' + application.id, student)).status, 200);
  const duplicate = (await ctx.request(path + '/duplicate', admin, 'POST')).body.job;
  assert.equal(duplicate.status, 'draft'); assert.equal(duplicate.application_deadline, null);
  assert.equal((await ctx.request('/api/admin/jobs/' + duplicate.id + '/applications', admin)).body.applicants.length, 0);
  assert.equal((await ctx.request('/api/admin/jobs/' + duplicate.id + '/publish', admin, 'POST')).status, 400);
  assert.equal((await ctx.request('/api/admin/jobs/' + duplicate.id, admin, 'DELETE')).status, 200);
  assert.equal((await ctx.request(path + '/remove-documents', admin, 'POST', { reason: 'Unconfigured cleanup' })).status, 409);
});

test('worker retries email failures without losing events, prevents concurrent claims, and closes expired jobs', async () => {
  const { deliverEmails, maintainRecruitment } = await import('../jobs/recruitmentWorker.js');
  await deliverEmails({ limit: 1, send: async () => { throw Object.assign(new Error('SMTP temporary failure'), { code: 'ECONNECTION' }); } });
  const failed = (await ctx.db.select().from(s.emailOutbox)).find(e => e.attempts === 1);
  assert.equal(failed.status, 'pending'); assert.equal(failed.last_error, 'ECONNECTION');
  await ctx.db.update(s.emailOutbox).set({ available_at: new Date(0) }).where(eq(s.emailOutbox.id, failed.id));
  const sent = [];
  const send = async mail => { sent.push(mail.messageId); };
  await Promise.all([deliverEmails({ limit: 100, send }), deliverEmails({ limit: 100, send })]);
  assert.equal(new Set(sent).size, sent.length);
  assert.equal((await ctx.db.select().from(s.emailOutbox)).every(e => e.status === 'sent'), true);
  const { sendPortalMail } = await import('../services/mailTransport.js');
  const capture = await sendPortalMail({ to: student.email, subject: 'Escaping check', text: '<script>bad</script>', link: 'job.html?id=' + job.id });
  assert.match(JSON.parse(capture.message).html, /&lt;script&gt;/);
  const expired = (await ctx.request('/api/admin/jobs', admin, 'POST', jobInput({ status: 'published' }))).body.job;
  await ctx.db.update(s.jobs).set({ application_deadline: new Date(0) }).where(eq(s.jobs.id, expired.id));
  await maintainRecruitment();
  assert.equal((await ctx.request('/api/admin/jobs/' + expired.id, admin)).body.job.status, 'closed');
});

test('withdrawal, cancellation, atomic bulk validation and retention controls', async () => {
  const created = (await ctx.request('/api/admin/jobs', admin, 'POST', jobInput({ status: 'published', details: {} }))).body.job;
  const first = (await ctx.request(`/api/jobs/${created.id}/applications`, student, 'POST', applicationForm())).body.application;
  const second = (await ctx.request(`/api/jobs/${created.id}/applications`, other, 'POST', applicationForm())).body.application;
  assert.equal((await ctx.request('/api/applications/' + second.id + '/withdraw', other, 'POST')).status, 200);
  assert.equal((await ctx.request(`/api/jobs/${created.id}/applications`, other, 'POST', applicationForm())).status, 409);
  assert.equal((await ctx.request('/api/admin/jobs/' + created.id + '/bulk-status', admin, 'POST', { ids: [first.id, second.id], status: 'shortlisted' })).status, 409);
  assert.equal((await ctx.request('/api/applications/' + first.id, student)).body.application.status, 'pending');
  assert.equal((await ctx.request('/api/admin/jobs/' + created.id + '/cancel', admin, 'POST', {})).status, 400);
  assert.equal((await ctx.request('/api/admin/jobs/' + created.id + '/cancel', admin, 'POST', { reason: 'Recruiter cancelled this hiring round.' })).status, 200);
  assert.equal((await ctx.request('/api/applications/' + first.id, student)).body.application.status, 'cancelled');
  assert.equal((await ctx.request('/api/applications/' + second.id, other)).body.application.status, 'withdrawn');
  process.env.RETENTION_REVIEW_DAYS = '365';
  try {
    assert.equal((await ctx.request('/api/admin/jobs/' + job.id + '/remove-documents', admin, 'POST', { reason: 'Too soon' })).status, 409);
    await ctx.db.update(s.jobs).set({ completed_at: new Date(Date.now() - 366 * 86400000) }).where(eq(s.jobs.id, job.id));
    assert.equal((await ctx.request('/api/admin/jobs/' + job.id + '/remove-documents', teacher, 'POST', { reason: 'Not a manager' })).status, 404);
    const history = (await ctx.request('/api/applications/' + application.id, student)).body.history;
    assert.equal((await ctx.request('/api/admin/jobs/' + job.id + '/remove-documents', admin, 'POST', { reason: 'Approved document retention review.' })).status, 200);
    const result = (await ctx.request('/api/applications/' + application.id, student)).body;
    assert.equal(result.application.has_resume, false); assert.equal(result.application.profile_snapshot, null);
    assert.deepEqual(result.history, history); assert.equal(result.application.status, 'joined');
    const report = await ctx.request('/api/admin/dashboard?graduation_year=2027&department=Technology', admin);
    assert.equal(report.body.totals.placements, 1, 'Document cleanup must preserve cohort outcome reports');
    assert.equal((await ctx.request('/api/applications/' + application.id + '/resume', student)).status, 404);
  } finally { delete process.env.RETENTION_REVIEW_DAYS; }
});

test('disposable database backup restores applications, email queue and private resume references', { skip: process.env.VERIFY_BACKUP_RESTORE !== '1' }, async () => {
  const { execFileSync } = await import('node:child_process');
  const { randomUUID } = await import('node:crypto');
  const { readFile, mkdtemp, cp, rm } = await import('node:fs/promises');
  const path = await import('node:path');
  const { default: pg } = await import('pg');
  const source = new URL(process.env.DATABASE_URL).pathname.slice(1);
  const restored = 'portal_test_restore_' + randomUUID().replaceAll('-', '');
  if (!/^portal_test_[a-f0-9]+$/.test(source) || !/^portal_test_restore_[a-f0-9]+$/.test(restored)) throw new Error('Disposable database guard failed.');
  const container = process.env.TEST_POSTGRES_CONTAINER || 'college-portal-test-postgres-test-1';
  const control = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL }); await control.connect();
  const snapshot = await mkdtemp(path.join(path.dirname(ctx.storage), 'restore-'));
  try {
    const dump = execFileSync('docker', ['exec', container, 'pg_dump', '-U', 'postgres', '-Fc', source], { maxBuffer: 32 * 1024 * 1024, windowsHide: true });
    await cp(ctx.storage, path.join(snapshot, 'resumes'), { recursive: true });
    await control.query(`CREATE DATABASE "${restored}"`);
    execFileSync('docker', ['exec', '-i', container, 'pg_restore', '-U', 'postgres', '--dbname=' + restored, '--exit-on-error'], { input: dump, windowsHide: true });
    const url = new URL(process.env.TEST_DATABASE_URL); url.pathname = '/' + restored;
    const client = new pg.Client({ connectionString: url.toString() }); await client.connect();
    try {
      assert.equal(Number((await client.query('SELECT count(*) FROM applications')).rows[0].count), (await ctx.db.select().from(s.applications)).length);
      assert.equal(Number((await client.query('SELECT count(*) FROM email_outbox')).rows[0].count), (await ctx.db.select().from(s.emailOutbox)).length);
      const { resumePath } = await import('../services/resumeStorageService.js');
      for (const row of (await client.query('SELECT resume_storage_key FROM applications WHERE resume_storage_key IS NOT NULL')).rows) {
        const original = resumePath(row.resume_storage_key);
        assert.deepEqual(await readFile(path.join(snapshot, 'resumes', path.basename(original))), await readFile(original));
      }
    } finally { await client.end(); }
  } finally {
    await control.query(`DROP DATABASE IF EXISTS "${restored}" WITH (FORCE)`); await control.end();
    const parent = path.resolve(path.dirname(ctx.storage));
    if (!path.resolve(snapshot).startsWith(parent + path.sep)) throw new Error('Unsafe restore cleanup.');
    await rm(snapshot, { recursive: true, force: true });
  }
});


test('email opt-out stops new-job emails without preventing eligible applications', async () => {
  const profile = (await ctx.request('/api/profile', student)).body.profile;
  assert.equal((await ctx.request('/api/profile', student, 'PUT', { ...profile, job_email_opt_in: false })).status, 200);
  assert.equal((await ctx.request('/api/profile', student)).body.profile.job_email_opt_in, false);
  const newJob = (await ctx.request('/api/admin/jobs', admin, 'POST', jobInput())).body.job;
  await ctx.request(`/api/admin/jobs/${newJob.id}/publish`, admin, 'POST');
  const messages = await ctx.db.select().from(s.emailOutbox);
  assert.equal(messages.filter(row => row.event_key.startsWith('published:' + newJob.id) && row.recipient_id === student.id).length, 0);
  assert.equal((await ctx.request(`/api/jobs/${newJob.id}/applications`, student, 'POST', applicationForm())).status, 201);
});

test('verification queues one welcome email, delivers captured mail and retries without undoing registration', async () => {
  const { storeEmailVerificationOtp } = await import('../utils/emailVerification.js');
  const { hashOTP } = await import('../utils/otp.js');
  const { deliverEmails, runRecruitmentTasks } = await import('../jobs/recruitmentWorker.js');
  const { sendPortalMail } = await import('../services/mailTransport.js');
  const email = 'pilot.welcome+test@gmail.com';
  const signedUp = await ctx.request('/auth/signup', null, 'POST', { name: 'Welcome mail student', email: '  PILOT.WELCOME+TEST@GMAIL.COM  ', password: 'DisposableWelcomeTest123!' });
  assert.equal(signedUp.status, 201); assert.equal(signedUp.body.email_sent, true);
  const user = signedUp.body.user[0];
  assert.equal(user.email, email);
  assert.equal((await ctx.request('/auth/login', null, 'POST', { email, password: 'DisposableWelcomeTest123!' })).status, 403, 'Email verification remains required');
  assert.equal((await ctx.request('/auth/signup', null, 'POST', { name: 'Duplicate', email: email.toUpperCase(), password: 'DisposableWelcomeTest123!' })).status, 409);

  await storeEmailVerificationOtp(user.id, await hashOTP('654321'));
  assert.equal((await ctx.request('/auth/verify-email', null, 'POST', { email, otp: '654321' })).status, 200);
  const findWelcome = async () => (await ctx.db.select().from(s.emailOutbox)).filter(row => row.event_key.startsWith('welcome:' + user.id));
  assert.equal((await findWelcome()).length, 1); assert.equal((await findWelcome())[0].status, 'pending');
  assert.equal((await ctx.request('/auth/login', null, 'POST', { email, password: 'DisposableWelcomeTest123!' })).status, 200);
  assert.equal((await ctx.request('/api/me', { id: user.id, role: 'user' })).status, 200);

  await runRecruitmentTasks({ maintain: async () => {}, deliveryEnabled: true, deliver: () => deliverEmails({ limit: 100, send: async mail => {
    if (mail.to === email) throw Object.assign(new Error('temporary'), { code: 'ECONNECTION' });
  } }) });
  const pending = (await findWelcome())[0];
  assert.equal(pending.status, 'pending'); assert.equal(pending.last_error, 'ECONNECTION');
  assert.equal((await ctx.db.select().from(s.usersTable).where(eq(s.usersTable.id, user.id)))[0].email_verified, true);
  await ctx.db.update(s.emailOutbox).set({ available_at: new Date(0) }).where(eq(s.emailOutbox.id, pending.id));
  const captured = [];
  const send = async mail => { captured.push(JSON.parse((await sendPortalMail(mail)).message)); };
  await runRecruitmentTasks({ maintain: async () => {}, deliveryEnabled: true, deliver: () => deliverEmails({ limit: 100, send }) });
  assert.equal((await findWelcome())[0].status, 'sent');
  const welcome = captured.find(mail => mail.subject === 'Welcome to Doon University Placement Portal');
  assert.ok(welcome); assert.match(welcome.text, /Your email is verified/);
  await storeEmailVerificationOtp(user.id, await hashOTP('654321'));
  await ctx.request('/auth/verify-email', null, 'POST', { email, otp: '654321' });
  assert.equal((await findWelcome()).length, 1);
  const before = captured.length; await deliverEmails({ limit: 100, send }); assert.equal(captured.length, before);
});


test('malformed authentication payloads return validation errors rather than server errors', async () => {
  for (const route of ['/auth/signup', '/auth/login', '/auth/verify-email', '/auth/resendOTP', '/auth/forgot-password', '/auth/verify-reset-otp', '/auth/reset-password']) {
    for (const body of [undefined, {}, { email: {}, password: {}, confirmPassword: {}, otp: {} }]) {
      assert.equal((await ctx.request(route, null, 'POST', body)).status, 400, route);
    }
  }
  assert.equal((await ctx.request('/auth/verify-reset-otp', null, 'POST', { email: 'student.feedback@gmail.com', otp: {} })).status, 400);
  assert.equal((await ctx.request('/auth/reset-password', null, 'POST', { password: 'x'.repeat(73), confirmPassword: 'x'.repeat(73) })).status, 400);
});


test('single expected salary and fixed deadlines are validated and persisted; retired tools are unavailable', async () => {
  for (const expected_salary of [-1, '100.123', {}, 'NaN']) assert.equal((await ctx.request('/api/admin/jobs', admin, 'POST', jobInput({ expected_salary }))).status, 400);
  const saved = await ctx.request('/api/admin/jobs', admin, 'POST', jobInput({ expected_salary: '450000.50', details: { salary_period: 'year', currency: 'INR', internship_duration: 'Permanent' } }));
  assert.equal(saved.status, 201); assert.equal(saved.body.job.expected_salary, '450000.50'); assert.equal(saved.body.job.salary_max, null);
  assert.equal((await ctx.request('/api/admin/jobs/' + saved.body.job.id + '/publish', admin, 'POST')).status, 200);
  const visible = (await ctx.request('/api/jobs/' + saved.body.job.id, student)).body.job;
  assert.equal(visible.expected_salary, '450000.50'); assert.equal(visible.details.internship_duration, 'Permanent');
  assert.equal((await ctx.request('/api/admin/jobs', admin, 'POST', jobInput({ status: 'published', application_deadline: null }))).status, 400);
  assert.equal((await ctx.request('/api/admin/jobs', admin, 'POST', jobInput({ application_deadline: null, details: { rolling: true } }))).status, 400);
  for (const endpoint of ['/api/admin/operations', '/api/companies']) assert.equal((await ctx.request(endpoint, admin)).status, 404);
});
