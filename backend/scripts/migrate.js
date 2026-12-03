import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { fileURLToPath } from 'node:url';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { canonicalBaseline, reconcileBaseline } from './migrationCompatibility.js';

export async function runMigrations(connectionString) {
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 5000 });
  const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url));
  await client.connect();
  try {
    await client.query("SELECT pg_advisory_lock(hashtext('college_portal_migrations'))");
    await reconcileBaseline(client, readMigrationFiles({ migrationsFolder }).find(m => m.name === canonicalBaseline));
    await migrate(drizzle({ client }), { migrationsFolder });
  } finally { await client.end(); }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await runMigrations(process.env.DATABASE_URL);
  console.log('Migrations applied.');
}
