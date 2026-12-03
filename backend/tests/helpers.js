import 'dotenv/config';
import pg from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { runMigrations } from '../scripts/migrate.js';
import { PDFDocument } from 'pdf-lib';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pdf = await PDFDocument.create();
pdf.addPage().drawText('Disposable resume fixture');
export const validPdf = Buffer.from(await pdf.save());
export function applicationForm(fields = {}, file = validPdf, filename = 'resume.pdf', type = 'application/pdf') {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, typeof value === 'string' ? value : JSON.stringify(value));
  if (file !== null) form.set('resume', new Blob([file], { type }), filename);
  return form;
}

export async function setup({ port = 0 } = {}) {
  process.env.EMAIL_TEST_CAPTURE = 'true';
  process.env.EMAIL_DELIVERY_ENABLED = 'false';
  process.env.REQUIRE_STUDENT_VERIFICATION = 'false';
  // Always create a disposable database, never migrate or truncate the supplied database.
  const base = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!base) throw new Error('Set TEST_DATABASE_URL to a local PostgreSQL server with CREATE DATABASE permission.');
  const url = new URL(base);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('Integration tests require local PostgreSQL.');
  const redisUrl = new URL(process.env.TEST_REDIS_URL || 'redis://127.0.0.1:6379/15');
  if (!['localhost', '127.0.0.1', '[::1]'].includes(redisUrl.hostname) || redisUrl.pathname !== '/15') throw new Error('Tests require local Redis DB 15 reserved for test data.');
  const name = `portal_test_${randomUUID().replaceAll('-', '')}`;
  const control = new pg.Client({ connectionString: base, connectionTimeoutMillis: 3000 });
  await control.connect();
  await control.query(`CREATE DATABASE "${name}"`);
  url.pathname = `/${name}`;
  process.env.DATABASE_URL = url.toString();
  process.env.JWT_SECRET = randomBytes(48).toString('hex');
  // Redis DB 15 is reserved for this disposable integration run.
  process.env.REDIS_URL = redisUrl.toString();
  const testRoot = fileURLToPath(new URL('../../.local-test/', import.meta.url));
  await mkdir(testRoot, { recursive: true });
  const storage = await mkdtemp(path.join(testRoot, 'resumes-'));
  process.env.RESUME_STORAGE_DIR = storage;
  async function removeStorage() {
    if (!path.resolve(storage).startsWith(path.resolve(testRoot) + path.sep)) throw new Error('Unsafe test cleanup path.');
    await rm(storage, { recursive: true, force: true });
  }
  let db, redis, server;
  async function closeDatabasePool() {
    if (!db || db.$client.ending) return;
    const pool = db.$client;
    let remaining = pool.totalCount;
    // pg-pool.end() can resolve before socket close/remove events complete.
    // Wait for those events before dropping this disposable database.
    let removed;
    const closed = remaining ? new Promise(resolve => {
      removed = () => { if (--remaining === 0) resolve(); };
      pool.on('remove', removed);
    }) : Promise.resolve();
    try { await Promise.all([pool.end(), closed]); }
    finally { if (removed) pool.off('remove', removed); }
  }
  try {
    await runMigrations(process.env.DATABASE_URL);
    await runMigrations(process.env.DATABASE_URL);
    db = (await import('../models/drizzle.js')).default;
    const activeDatabase = await db.$client.query('select current_database() as name');
    if (activeDatabase.rows[0].name !== name) throw new Error('Test database isolation failed: a database client was imported before test setup.');
    redis = (await import('../utils/redis.js')).default;
    await redis.ping();
    const { default: app } = await import('../app.js');
    server = app.listen(port);
    await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const { generateAccessToken } = await import('../utils/jwt.js');
    async function request(path, user, method = 'GET', body) {
      const response = await fetch(origin + path, { method, headers: { ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(user ? { Authorization: `Bearer ${generateAccessToken(user.id, user.role)}` } : {}) }, ...(body !== undefined ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}) });
      return { status: response.status, body: await response.json(), response };
    }
    return { db, redis, request, origin, storage, async close() {
      await new Promise(resolve => server.close(resolve));
      redis.disconnect();
      await closeDatabasePool();
      await control.query(`DROP DATABASE "${name}"`);
      await control.end();
      await removeStorage();
    } };
  } catch (error) {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    redis?.disconnect();
    await closeDatabasePool();
    await control.query(`DROP DATABASE "${name}"`);
    await control.end();
    await removeStorage();
    throw error;
  }
}
