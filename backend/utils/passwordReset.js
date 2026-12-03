import redis from './redis.js';
import crypto from 'node:crypto';
import { consumeOtp } from './consumeOtp.js';
import db from '../models/drizzle.js';
import { usersTable } from '../models/schema.js';
import { eq } from 'drizzle-orm';
const sessionKey = token => 'password-reset-session:' + crypto.createHash('sha256').update(token).digest('hex');
export async function storePasswordResetOtp(userId, otpHash) {
  await redis.set(`password-reset:${userId}`, otpHash, 'EX', 300);
}
export async function verifyPasswordResetOtp(userId, otp) {
  return consumeOtp(`password-reset:${userId}`, otp);
}
export async function createPasswordResetSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  await redis.set(sessionKey(token), JSON.stringify({ userId, version: user.auth_version }), 'EX', 600);
  return token;
}
export async function getPasswordResetUserId(token) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return null;
  const session = await redis.getdel(sessionKey(token));
  return session ? JSON.parse(session) : null;
}
