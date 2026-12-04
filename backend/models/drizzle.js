import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { databaseOptions } from '../utils/databaseOptions.js';
const pool = new pg.Pool({ ...databaseOptions(process.env.DATABASE_URL), max: process.env.VERCEL ? 1 : 10, connectionTimeoutMillis: 10000, idleTimeoutMillis: 10000, allowExitOnIdle: true, ...(process.env.VERCEL ? { statement_timeout: 15000, query_timeout: 17000 } : {}) });
pool.on('error', () => console.error('Idle database connection failed; the next request will reconnect.'));
const db = drizzle({ client: pool });

export default db;
