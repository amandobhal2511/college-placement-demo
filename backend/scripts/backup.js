import 'dotenv/config';
import { spawn } from 'node:child_process';
import { mkdir, cp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Offline backups keep database records and resume files at the same point in time.
if (process.env.BACKUP_OFFLINE_CONFIRMED !== 'true') throw new Error('Stop the API and all workers, then set BACKUP_OFFLINE_CONFIRMED=true before taking a consistent backup.');
const url = new URL(process.env.DATABASE_URL);
const root = path.resolve(process.env.BACKUP_DIR || fileURLToPath(new URL('../private/backups/', import.meta.url)));
const resumes = path.resolve(process.env.RESUME_STORAGE_DIR || fileURLToPath(new URL('../private/resumes/', import.meta.url)));
if (root === resumes || root.startsWith(resumes + path.sep)) throw new Error('BACKUP_DIR must be outside the resume directory.');
const destination = path.join(root, new Date().toISOString().replace(/[:.]/g, '-'));
await mkdir(destination, { recursive: true, mode: 0o700 });
const env = { ...process.env, PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: decodeURIComponent(url.pathname.slice(1)), ...(url.searchParams.get('sslmode') ? { PGSSLMODE: url.searchParams.get('sslmode') } : {}) };
await new Promise((resolve, reject) => {
  const child = spawn(process.env.PG_DUMP_PATH || 'pg_dump', ['--format=custom', '--file=' + path.join(destination, 'database.dump')], { env, windowsHide: true, stdio: 'ignore' });
  child.once('error', () => reject(new Error('Could not start pg_dump. Install PostgreSQL client tools or set PG_DUMP_PATH.')));
  child.once('exit', code => code === 0 ? resolve() : reject(new Error('Database backup failed. No complete backup manifest was written.')));
});
try { await cp(resumes, path.join(destination, 'resumes'), { recursive: true, errorOnExist: true }); }
catch (error) { if (error.code !== 'ENOENT') throw error; await mkdir(path.join(destination, 'resumes')); }
await writeFile(path.join(destination, 'manifest.json'), JSON.stringify({ created_at: new Date().toISOString(), database: 'database.dump', resumes: 'resumes', consistency: 'offline', complete: true }, null, 2));
console.log('Backup completed. Store the database, resume directory and manifest together in encrypted, access-controlled storage.');
