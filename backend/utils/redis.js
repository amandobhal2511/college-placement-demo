import Redis from 'ioredis';
import { AsyncLocalStorage } from 'node:async_hooks';

export function createRedisAccess(getUrl = () => process.env.REDIS_URL || 'redis://127.0.0.1:6379') {
  const requests = new AsyncLocalStorage();
  const shared = { client: null, connecting: null, closed: false };
  function release(scope) {
    scope.client?.disconnect();
    scope.client = null;
    scope.connecting = null;
  }
  async function ready(scope) {
    if (scope.closed) throw new Error('Request ended');
    if (scope.connecting) return scope.connecting;
    if (scope.client?.status === 'ready') return scope.client;
    release(scope);
    const client = new Redis(getUrl(), {
      lazyConnect: true, connectTimeout: 8000, commandTimeout: 8000,
      maxRetriesPerRequest: 0, enableOfflineQueue: false,
      retryStrategy: () => null, autoResendUnfulfilledCommands: false,
    });
    client.on('error', () => {});
    scope.client = client;
    const connecting = client.connect().then(() => client);
    scope.connecting = connecting;
    try { return await connecting; }
    finally { if (scope.connecting === connecting) scope.connecting = null; }
  }
  const redis = {};
  for (const method of ['get', 'getdel', 'set', 'del', 'eval', 'ttl', 'ping', 'flushdb', 'call']) {
    redis[method] = async (...args) => {
      const scope = requests.getStore() || shared;
      const connection = ready(scope);
      const attempted = scope.client;
      try { const client = await connection; return await client[method](...args); }
      catch (error) {
        // Never replay an ambiguous write/OTP consumption. The next request
        // gets a fresh connection, but this operation fails closed.
        if (scope.client === attempted) release(scope);
        const reason = ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND'].includes(error.code) ? error.code : error.name === 'ReplyError' ? 'REDIS_REPLY' : 'CONNECTION_OR_TIMEOUT';
        console.error('Redis operation unavailable:', reason);
        throw Object.assign(new Error('Sign-in and verification are temporarily unavailable. Please try again in a few seconds.'), { status: 503, code: 'REDIS_UNAVAILABLE' });
      }
    };
  }
  redis.disconnect = () => release(requests.getStore() || shared);
  function requestConnection(req, res, next) {
    if (!process.env.VERCEL) return next();
    const scope = { client: null, connecting: null, closed: false };
    const close = () => { scope.closed = true; release(scope); };
    // Lazy connections: static pages never open sockets. Awaited OTP/outbox
    // sends complete before finish; no sockets survive a serverless response.
    res.once('finish', close);
    res.once('close', close);
    requests.run(scope, next);
  }
  return { redis, requestConnection };
}

const access = createRedisAccess();
export const redisRequestConnection = access.requestConnection;
export default access.redis;
