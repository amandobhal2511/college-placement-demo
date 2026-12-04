import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { fileURLToPath } from 'node:url';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { canonicalBaseline, reconcileBaseline } from './migrationCompatibility.js';
import { databaseOptions } from '../utils/databaseOptions.js';

export async function runMigrations(connectionString) {
  const client = new pg.Client({ ...databaseOptions(connectionString), connectionTimeoutMillis: 10000 });
  const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url));
  await client.connect();
  try {
    await client.query("SELECT pg_advisory_lock(hashtext('college_portal_migrations'))");
    await reconcileBaseline(client, readMigrationFiles({ migrationsFolder }).find(m => m.name === canonicalBaseline));
    await migrate(drizzle({ client }), { migrationsFolder });
  } finally { await client.end(); }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.MIGRATION_DATABASE_URL || (process.env.NODE_ENV !== 'production' ? process.env.DATABASE_URL : null);
  if (!url) throw new Error('Set MIGRATION_DATABASE_URL explicitly for production migrations.');
  if (new URL(url).port === '6543') throw new Error('Migrations require the session pooler on port 5432.');
  await runMigrations(url);
  console.log('Migrations applied.');
}
