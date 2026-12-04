import { readFileSync } from 'node:fs';

export function databaseOptions(connectionString) {
  const url = new URL(connectionString);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('Invalid database connection URL.');
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (local) return { connectionString };
  // Do not allow URL sslmode=require/no-verify to override certificate validation.
  for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'ssl', 'uselibpqcompat']) url.searchParams.delete(key);
  const ca = url.hostname.endsWith('.pooler.supabase.com') || url.hostname.endsWith('.supabase.co') ? readFileSync(new URL('../certs/supabase-ca.crt', import.meta.url), 'utf8') : undefined;
  return { connectionString: url.toString(), ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) } };
}
