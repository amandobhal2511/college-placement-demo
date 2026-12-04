import { databaseOptions } from '../utils/databaseOptions.js';
import pg from 'pg';
import { runMigrations } from './migrate.js';

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error('Set MIGRATION_DATABASE_URL to the deployment database session-pooler URL.');
if (new URL(url).port === '6543') throw new Error('Migrations require the session pooler (5432), not transaction pooling.');
const client = new pg.Client({ ...databaseOptions(url), connectionTimeoutMillis: 10000 });
await client.connect();
try {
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
  console.log('Schema ready. Existing records preserved; direct Data API access restricted.');
} catch (error) { await client.query('ROLLBACK'); throw error; }
finally { await client.end(); }
