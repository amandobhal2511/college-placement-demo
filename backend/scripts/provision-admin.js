import 'dotenv/config';
import bcrypt from 'bcrypt';
import db from '../models/drizzle.js';
import { usersTable } from '../models/schema.js';
import { eq } from 'drizzle-orm';

// Operator-only command: credentials come from the environment, never arguments/logs.
try {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.ADMIN_NAME?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name || !password || password.length < 12 || Buffer.byteLength(password) > 72) throw new Error('Set ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD (12–72 bytes).');
  const [existing] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, email));
  if (existing) throw new Error('Account already exists; no account was modified.');
  const scope = process.env.ADMIN_SCOPE || 'assigned';
  if (!['all', 'assigned'].includes(scope)) throw new Error('ADMIN_SCOPE must be all (placement manager) or assigned (own jobs).');
  await db.insert(usersTable).values({ name, email, password_hash: await bcrypt.hash(password, 12), role: 'admin', admin_scope: scope, email_verified: true });
  console.log('Verified administrator account created.');
} finally { await db.$client.end(); }
