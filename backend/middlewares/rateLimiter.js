import redis from '../utils/redis.js';
import { createHash } from 'node:crypto';

const digest = value => createHash('sha256').update(String(value)).digest('hex');
const increment = `local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end; return n`;
export function rateLimit(name, limit, seconds, identity = req => req.ip) {
  return async (req, res, next) => {
    try {
      const key = `limit:${name}:${digest(identity(req))}`;
      const current = await redis.eval(increment, 1, key, seconds);
      if (current > limit) {
        res.set('Retry-After', String(Math.max(1, await redis.ttl(key))));
        return res.status(429).json({ success: false, message: 'Too many attempts. Please wait before trying again.' });
      }
      next();
    } catch (error) { next(error); }
  };
}
const email = req => String(req.body?.email || '').trim().toLowerCase();
export const resendOtpRateLimiter = rateLimit('resend', 3, 600, req => req.user.id);
export const verifyOtpRateLimiter = rateLimit('verify', 5, 600, req => req.user.id);
export const signupRateLimiter = rateLimit('signup', 20, 600);
export const loginRateLimiter = rateLimit('login-account', 10, 600, email);
export const loginIpRateLimiter = rateLimit('login-ip', 300, 600);
export const authIpRateLimiter = rateLimit('auth-ip', 100, 600);
export const forgotPasswordRateLimiter = rateLimit('forgot', 3, 600, email);
export const verifyResetOtpRateLimiter = rateLimit('reset-otp', 5, 600, email);
export const refreshRateLimiter = rateLimit('refresh', 300, 600);
export const resetRateLimiter = rateLimit('reset', 30, 600);
export const demoEntryRateLimiter = rateLimit('demo-entry', 30, 3600);
const demoWriteBudget = rateLimit('demo-write', 100, 86400, req => req.user.demo_workspace_id);
export const demoWriteRateLimiter = (req, res, next) => process.env.DEMO_MODE === 'true' && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? demoWriteBudget(req, res, next) : next();
export const clearLoginFailures = email => redis.del(`limit:login-account:${digest(email)}`);
