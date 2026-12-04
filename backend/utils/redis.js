import Redis from "ioredis";

const redis = new Redis(process.env.REDIS_URL || 'redis://127.0.0.1:6379', { maxRetriesPerRequest: 2, connectTimeout: 5000, commandTimeout: 5000, retryStrategy: attempts => attempts <= 3 ? Math.min(attempts * 250, 1000) : null });

redis.on('error', () => console.error('Redis connection unavailable. Check REDIS_URL and TLS configuration.'));

export default redis;
