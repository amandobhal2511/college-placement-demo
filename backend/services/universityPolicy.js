export function validateProduction() {
  if (process.env.DEMO_MODE !== undefined && process.env.DEMO_MODE !== 'false') throw new Error('DEMO_MODE is retired. Remove it or temporarily set it to false; only normal mode is supported.');
  if (process.env.NODE_ENV !== 'production') return;
  const required = ['FRONTEND_URL', 'DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'];
  if (required.some(key => !process.env[key])) throw new Error('Production configuration is incomplete. See the deployment runbook.');
  if (new URL(process.env.FRONTEND_URL).protocol !== 'https:') throw new Error('Production requires an HTTPS frontend origin.');
  if (process.env.EMAIL_TEST_CAPTURE === 'true') throw new Error('Test email capture cannot run in production.');
  if (process.env.EMAIL_DELIVERY_ENABLED !== 'true') throw new Error('Enable verified email delivery before starting production.');
  if (process.env.VERCEL && process.env.SIMULATE_RESUME_STORAGE !== 'true') throw new Error('Vercel normal mode requires SIMULATE_RESUME_STORAGE=true.');
  if (process.env.VERCEL && (process.env.CRON_SECRET || '').length < 32) throw new Error('Configure a strong CRON_SECRET for scheduled email retries.');
  if (process.env.JWT_SECRET.length < 32) throw new Error('Production requires a strong JWT secret of at least 32 characters.');
}
