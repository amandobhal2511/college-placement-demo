import redis from '../utils/redis.js';
import { createHash } from 'node:crypto';

// Shared across instances, including anonymous signup/recovery requests.
export async function reserveMail() {
  if (process.env.EMAIL_TEST_CAPTURE === 'true' && process.env.NODE_ENV !== 'production') return;
  const limit = Number(process.env.MAIL_DAILY_LIMIT || 100);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new Error('Invalid mail budget.');
  const key = 'mail-budget:' + createHash('sha256').update(process.env.SMTP_USER || 'portal').digest('hex') + ':' + new Date().toISOString().slice(0, 10);
  const allowed = await redis.eval(`local n=tonumber(redis.call('GET',KEYS[1]) or '0'); if n>=tonumber(ARGV[1]) then return 0 end; redis.call('INCR',KEYS[1]); redis.call('EXPIRE',KEYS[1],172800); return 1`, 1, key, limit);
  if (!allowed) throw Object.assign(new Error('Email delivery has reached its daily limit. Please try again tomorrow.'), { status: 429, code: 'MAIL_BUDGET' });
}
