export function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}
export function uuid(value, field = 'id', optional = false) {
  if (optional && (value == null || value === '')) return null;
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) fail(`${field} must be a UUID.`);
  return value;
}
export function string(value, field, max, required = false) {
  if (value == null || value === '') {
    if (required) fail(`${field} is required.`);
    return null;
  }
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) fail(`${field} must be text of at most ${max} characters.`);
  return value.trim() || null;
}
export function object(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('A JSON object is required.');
  return value;
}
export function url(value, field) {
  const result = string(value, field, 500);
  if (!result) return null;
  try { if (['https:', 'http:'].includes(new URL(result).protocol)) return result; } catch {}
  fail(`${field} must be an HTTP or HTTPS URL.`);
}
