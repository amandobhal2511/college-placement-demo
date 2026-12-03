// Existing installations already configure SMTP for verification OTPs. Use that
// configuration for queued mail too, unless delivery is explicitly paused.
export function emailDeliveryEnabled(env = process.env) {
  if (env.DEMO_MODE === 'true') return false;
  if (env.EMAIL_DELIVERY_ENABLED !== undefined && env.EMAIL_DELIVERY_ENABLED !== '') return env.EMAIL_DELIVERY_ENABLED === 'true';
  return Boolean(env.SMTP_USER && env.SMTP_PASS) || (env.EMAIL_TEST_CAPTURE === 'true' && env.NODE_ENV !== 'production');
}
