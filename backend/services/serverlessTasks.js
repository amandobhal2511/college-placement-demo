import { timingSafeEqual } from 'node:crypto';
import { deliverEmails, maintainRecruitment } from '../jobs/recruitmentWorker.js';
import { emailDeliveryEnabled } from './emailPolicy.js';

// Await delivery before completing the invocation. Never start untracked work
// on `finish`: Vercel may freeze that process immediately after the response.
export function requestEmailDelivery(req, res, next) {
  const json = res.json.bind(res);
  res.json = body => {
    res.json = json;
    if (!process.env.VERCEL || !emailDeliveryEnabled() || !req.user?.id || res.statusCode >= 400 || !req.originalUrl.startsWith('/api/') && req.originalUrl.split('?')[0] !== '/auth/verify-email') return json(body);
    void deliverEmails({ limit: 2 }).catch(() => {
      console.error('Queued email delivery deferred; database or mail service unavailable.');
    }).finally(() => json(body));
    return res;
  };
  next();
}

export async function scheduledMaintenance(req, res) {
  res.set('Cache-Control', 'no-store');
  const expected = process.env.CRON_SECRET;
  const actual = req.get('authorization') || '';
  const valid = expected && Buffer.byteLength(actual) === Buffer.byteLength('Bearer ' + expected) && timingSafeEqual(Buffer.from(actual), Buffer.from('Bearer ' + expected));
  if (!valid) return res.status(401).json({ success: false, message: 'Unauthorized.' });
  if (process.env.DEMO_MODE === 'true') return res.json({ success: true, skipped: true });
  await maintainRecruitment();
  if (emailDeliveryEnabled()) await deliverEmails({ limit: 3 });
  res.json({ success: true });
}
