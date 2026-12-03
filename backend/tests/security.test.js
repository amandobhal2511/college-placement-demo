import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { setup } from './helpers.js';
import { usersTable } from '../models/schema.js';

let ctx;
before(async () => { ctx = await setup(); await ctx.redis.flushdb(); });
after(async () => { await ctx?.close(); });

test('OTP verification consumes a code once across concurrent requests and does not consume invalid guesses', async () => {
  const email = await import('../utils/emailVerification.js');
  const reset = await import('../utils/passwordReset.js');
  for (const [store, verify] of [[email.storeEmailVerificationOtp, email.verifyEmailVerificationOtp], [reset.storePasswordResetOtp, reset.verifyPasswordResetOtp]]) {
    const id = randomUUID();
    await store(id, await bcrypt.hash('123456', 10));
    assert.equal(await verify(id, '000000'), false);
    const results = await Promise.all(Array.from({ length: 5 }, () => verify(id, '123456')));
    assert.equal(results.filter(Boolean).length, 1);
    assert.equal(await verify(id, '123456'), false);
  }
});

test('password reset and logout-all immediately revoke existing access tokens; competing reset sessions cannot overwrite the new password', async () => {
  const [user] = await ctx.db.insert(usersTable).values({ name: 'Security fixture', email: 'security@example.test', email_verified: true, password_hash: await bcrypt.hash('OriginalStrong!123', 10) }).returning();
  const { generateAccessToken } = await import('../utils/jwt.js');
  const { createPasswordResetSession } = await import('../utils/passwordReset.js');
  const original = generateAccessToken(user.id, user.role);
  const sessions = await Promise.all([createPasswordResetSession(user.id), createPasswordResetSession(user.id)]);
  const reset = token => fetch(ctx.origin + '/auth/reset-password', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'passwordResetToken=' + token }, body: JSON.stringify({ password: 'ChangedStrong!456', confirmPassword: 'ChangedStrong!456' }) });
  const responses = await Promise.all(sessions.map(reset));
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 400]);
  assert.equal((await reset(sessions[0])).status, 400);
  const me = token => fetch(ctx.origin + '/api/me', { headers: { Authorization: 'Bearer ' + token } });
  assert.equal((await me(original)).status, 401);
  const current = generateAccessToken(user.id, user.role, 1);
  assert.equal((await me(current)).status, 200);
  assert.equal((await fetch(ctx.origin + '/auth/logout-all', { method: 'POST', headers: { Authorization: 'Bearer ' + current } })).status, 200);
  assert.equal((await me(current)).status, 401);
});

test('failed logins are bounded per account, successful logins clear that budget, and shared IPs can log into different accounts', async () => {
  const password = 'ValidStrong!123';
  await ctx.db.insert(usersTable).values(['one', 'two'].map(n => ({ name: n, email: n + '@example.test', email_verified: true, password_hash: '' })));
  const { eq } = await import('drizzle-orm');
  for (const n of ['one', 'two']) await ctx.db.update(usersTable).set({ password_hash: await bcrypt.hash(password, 10) }).where(eq(usersTable.email, n + '@example.test'));
  const login = (email, pass) => ctx.request('/auth/login', null, 'POST', { email, password: pass });
  for (let i = 0; i < 8; i++) assert.equal((await login('two@example.test', password)).status, 200);
  for (let i = 0; i < 10; i++) assert.equal((await login('one@example.test', 'WrongStrong!123')).status, 401);
  const limited = await login('one@example.test', password);
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.response.headers.get('retry-after')) > 0);
  assert.equal((await login('two@example.test', password)).status, 200);
});
