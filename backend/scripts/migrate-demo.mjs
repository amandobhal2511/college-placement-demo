import { databaseOptions } from '../utils/databaseOptions.js';
import pg from 'pg';
import { runMigrations } from './migrate.js';

if (process.env.DEMO_MODE !== 'true') throw new Error('Set DEMO_MODE=true for the dedicated demo migration.');
const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error('Set MIGRATION_DATABASE_URL to the dedicated demo database session-pooler URL.');
if (new URL(url).port === '6543') throw new Error('Migrations require the session pooler (5432), not transaction pooling.');
const client = new pg.Client({ ...databaseOptions(url), connectionTimeoutMillis: 10000 });
await client.connect();
try {
  const tables = (await client.query("select tablename from pg_tables where schemaname='public'")).rows.map(t => t.tablename);
  if (tables.includes('users')) {
    const hasTag = (await client.query("select 1 from information_schema.columns where table_schema='public' and table_name='users' and column_name='demo_workspace_id'")).rowCount;
    const result = await client.query(hasTag ? 'select 1 from users where demo_workspace_id is null limit 1' : 'select 1 from users limit 1');
    if (result.rowCount) throw new Error('Refusing demo migration: the database contains normal accounts. Use a new empty project.');
  } else if (tables.length) throw new Error('Refusing to initialize a nonempty unrelated public schema. Use a new empty project.');
  await runMigrations(url);
  // This app authenticates through Express. Supabase Data API roles must not bypass it.
  const names = ['users', 'refresh_tokens', 'departments', 'courses', 'specializations', 'student_profiles', 'companies', 'jobs', 'job_eligibility', 'applications', 'saved_jobs', 'notifications', 'application_status_history', 'application_drafts', 'internal_notes', 'interviews', 'audit_events', 'email_outbox', 'demo_workspaces'];
  await client.query('BEGIN');
  for (const name of names) await client.query(`ALTER TABLE public."${name}" ENABLE ROW LEVEL SECURITY`);
  for (const role of ['anon', 'authenticated']) {
    if ((await client.query('select 1 from pg_roles where rolname=$1', [role])).rowCount) {
      await client.query(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM "${role}"`);
      await client.query(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM "${role}"`);
    }
  }
  await client.query('COMMIT');
  console.log('Demo schema ready. Data API access is restricted; no real accounts were changed.');
} catch (error) { await client.query('ROLLBACK'); throw error; }
finally { await client.end(); }
