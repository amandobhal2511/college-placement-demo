import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { randomBytes, createHash } from 'node:crypto';
import { setup } from './helpers.js';
import { usersTable } from '../models/schema.js';

let ctx;
before(async () => {
  process.env.NODE_ENV = 'production';
  process.env.FRONTEND_URL = 'https://portal.example.test';
  process.env.TRUST_PROXY_HOPS = '1';
  ctx = await setup();
});
after(async () => { await ctx?.close(); });

test('production serves the frontend with CSP and keeps private storage and anonymous APIs protected', async () => {
  const home = await fetch(ctx.origin + '/pages/index.html');
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-security-policy'), /script-src 'self'/);
  assert.match(home.headers.get('strict-transport-security'), /max-age=/);
  const html = await home.text();
  assert.match(html, /Personal and university email addresses are welcome/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i);
  assert.doesNotMatch(html, /sl-carousel|Student Photo|Company Name|placement@college.edu/);
  for (const path of ['/js/landing.js', '/css/landing.css', '/pages/signup.html', '/pages/login.html']) assert.equal((await fetch(ctx.origin + path)).status, 200);
  assert.equal((await fetch(ctx.origin + '/private/resumes/example.pdf')).status, 404);
  assert.equal((await fetch(ctx.origin + '/api/me')).status, 401);
});

test('production cookies are secure and configured proxy clients have independent login limits', async () => {
  const password = randomBytes(24).toString('base64url');
  const email = 'pilot@example.org';
  await ctx.db.insert(usersTable).values({ name: 'Pilot tester', email, email_verified: true, password_hash: await bcrypt.hash(password, 10) });
  const login = ip => fetch(ctx.origin + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: process.env.FRONTEND_URL, 'X-Forwarded-For': ip }, body: JSON.stringify({ email, password }) });
  await ctx.redis.del('login:198.51.100.21', 'login:198.51.100.22');
  const first = await login('198.51.100.21');
  assert.equal(first.status, 200);
  assert.ok(first.headers.getSetCookie().every(cookie => cookie.includes('HttpOnly') && cookie.includes('Secure') && cookie.includes('SameSite=Lax')));
  for (let i = 0; i < 4; i++) assert.equal((await login('198.51.100.21')).status, 200);
  const key = 'limit:login-ip:' + createHash('sha256').update('198.51.100.21').digest('hex');
  await ctx.redis.set(key, '300', 'EX', 600);
  assert.equal((await login('198.51.100.21')).status, 429);
  assert.equal((await login('198.51.100.22')).status, 200);
  const { validateProduction } = await import('../services/universityPolicy.js');
  assert.throws(validateProduction, /configuration|capture/);
});
