import 'dotenv/config';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { runMigrations } from '../scripts/migrate.js';
import { schemaSignature, canonicalBaseline, legacyBaseline } from '../scripts/migrationCompatibility.js';

const baseline = readMigrationFiles({ migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) }).find(m => m.name === canonicalBaseline);
async function disposable(work) {
  const base = process.env.TEST_DATABASE_URL;
  if (!base || !['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw new Error('Set a local TEST_DATABASE_URL for migration tests.');
  const control = new pg.Client({ connectionString: base });
  await control.connect();
  const name = 'portal_test_' + randomUUID().replaceAll('-', '');
  await control.query(`CREATE DATABASE "${name}"`);
  const url = new URL(base); url.pathname = '/' + name;
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try { await work(client, url.toString()); }
  finally { await client.end(); await control.query(`DROP DATABASE "${name}" WITH (FORCE)`); await control.end(); }
}
async function installLegacy(client) {
  for (const stmt of baseline.sql) await client.query(stmt);
  await client.query('CREATE SCHEMA drizzle');
  await client.query('CREATE TABLE drizzle.__drizzle_migrations (id serial PRIMARY KEY,hash text NOT NULL,created_at bigint,name text,applied_at timestamptz DEFAULT now())');
  await client.query('INSERT INTO drizzle.__drizzle_migrations(hash,created_at,name) VALUES ($1,$2,$3)', ['900fea0aa8c88ffd7fdeb7e6280468f9c0515df3a145d01bd20e5f17302e5e5c', '1792143038000', legacyBaseline]);
}

test('migrations: fresh setup and repeatability', async () => disposable(async (client, url) => {
  await runMigrations(url); await runMigrations(url);
  const ledger = (await client.query('SELECT name FROM drizzle.__drizzle_migrations ORDER BY id')).rows;
  assert.equal(ledger.length, 6);
  assert.equal(ledger[0].name, canonicalBaseline);
  assert.equal((await client.query("SELECT column_name FROM information_schema.columns WHERE table_name='applications' AND column_name='profile_snapshot'")).rowCount, 1);
}));

test('migrations: verified legacy baseline upgrades without losing profiles, applications or history', async () => disposable(async (client, url) => {
  await installLegacy(client);
  const user = (await client.query("INSERT INTO users(name,email,password_hash) VALUES ('Legacy student','legacy@example.test','unused') RETURNING id")).rows[0].id;
  const admin = (await client.query("INSERT INTO users(name,email,password_hash,role) VALUES ('Legacy admin','legacy-admin@example.test','unused','admin') RETURNING id")).rows[0].id;
  const department = (await client.query("INSERT INTO departments(name) VALUES ('Legacy department') RETURNING id")).rows[0].id;
  const course = (await client.query("INSERT INTO courses(name,degree_level,department_id) VALUES ('Legacy course','Bachelor',$1) RETURNING id", [department])).rows[0].id;
  await client.query('INSERT INTO student_profiles(user_id,department_id,course_id) VALUES ($1,$2,$3)', [user, department, course]);
  const job = (await client.query("INSERT INTO jobs(admin_id,title,company_name,description,job_type,work_mode) VALUES ($1,'Legacy job','Legacy company','Description','Full time','Remote') RETURNING id", [admin])).rows[0].id;
  const application = (await client.query('INSERT INTO applications(student_id,job_id) VALUES ($1,$2) RETURNING id', [user, job])).rows[0].id;
  await client.query("INSERT INTO application_status_history(application_id,changed_by,new_status) VALUES ($1,$2,'pending')", [application, user]);
  await runMigrations(url); await runMigrations(url);
  const ledger = (await client.query('SELECT name FROM drizzle.__drizzle_migrations ORDER BY id')).rows;
  assert.deepEqual(ledger.map(row => row.name), [legacyBaseline, canonicalBaseline, '20261120055625_application_forms', '20261122083623_recruitment_lifecycle', '20261122090537_recruitment_indexes', '20261126132201_retained_reporting', '20261202142712_demo_workspaces']);
  const row = (await client.query('SELECT * FROM applications WHERE id=$1', [application])).rows[0];
  assert.equal(row.profile_snapshot, null); assert.equal(row.question_answers, null); assert.equal(row.resume_storage_key, null);
  assert.equal((await client.query('SELECT * FROM application_status_history WHERE application_id=$1', [application])).rowCount, 1);
  const profile = (await client.query('SELECT * FROM student_profiles WHERE user_id=$1', [user])).rows[0];
  assert.equal(profile.student_roll_no, null); assert.equal(profile.graduation_year, null);
}));

test('migrations: schema drift refuses reconciliation and preserves the original ledger', async () => disposable(async (client, url) => {
  await installLegacy(client);
  await client.query('ALTER TABLE applications DROP CONSTRAINT applications_student_job_unique');
  await assert.rejects(runMigrations(url), /schema differs/);
  assert.equal((await client.query('SELECT * FROM drizzle.__drizzle_migrations')).rowCount, 1);
  assert.equal((await client.query("SELECT column_name FROM information_schema.columns WHERE table_name='applications' AND column_name='profile_snapshot'")).rowCount, 0);
}));

// Opt in to a read-only comparison of the normal database. Its rows/ledger are never changed.
test('migrations: actual local schema matches the disposable upgrade fixture', { skip: !process.env.VERIFY_LOCAL_MIGRATION_SOURCE }, async () => disposable(async (client, url) => {
  await installLegacy(client);
  const source = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 3000 });
  try {
    await source.connect(); await source.query('BEGIN READ ONLY');
    const actual = await schemaSignature(source);
    const ledger = (await source.query('SELECT name,hash FROM drizzle.__drizzle_migrations ORDER BY id')).rows;
    assert.equal([legacyBaseline, canonicalBaseline].includes(ledger[0].name), true);
    // Reconstruct precisely the recorded version, not the newest repo schema.
    for (const migration of readMigrationFiles({ migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) })) {
      if (migration.name !== canonicalBaseline && ledger.some(row => row.name === migration.name)) for (const statement of migration.sql) await client.query(statement);
    }
    await client.query('BEGIN'); const expected = await schemaSignature(client); await client.query('ROLLBACK');
    assert.deepEqual(actual, expected);
    await source.query('ROLLBACK');
  } finally { await source.end(); }
}));
