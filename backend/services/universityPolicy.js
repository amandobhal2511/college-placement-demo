export const universityName = process.env.UNIVERSITY_NAME || 'Doon University';
export function validateProduction() {
  if (process.env.NODE_ENV !== 'production') return;
  const demo = process.env.DEMO_MODE === 'true';
  const required = ['FRONTEND_URL', 'DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', ...(demo ? [] : ['SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'])];
  if (required.some(key => !process.env[key])) throw new Error('Production configuration is incomplete. See the deployment runbook.');
  if (new URL(process.env.FRONTEND_URL).protocol !== 'https:') throw new Error('Production requires an HTTPS frontend origin.');
  if (process.env.EMAIL_TEST_CAPTURE === 'true') throw new Error('Test email capture cannot run in production.');
  if (!demo && process.env.EMAIL_DELIVERY_ENABLED !== 'true') throw new Error('Enable verified email delivery before starting production.');
  if (process.env.VERCEL && !demo && process.env.SIMULATE_RESUME_STORAGE !== 'true') throw new Error('Vercel normal mode requires SIMULATE_RESUME_STORAGE=true.');
  if (process.env.VERCEL && !demo && (process.env.CRON_SECRET || '').length < 32) throw new Error('Configure a strong CRON_SECRET for scheduled email retries.');
  if (process.env.JWT_SECRET.length < 32) throw new Error('Production requires a strong JWT secret of at least 32 characters.');
}
