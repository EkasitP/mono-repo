import Redis from 'ioredis';
import { config } from './config.js';

export const redis = new Redis(config.redisUrl, { maxRetriesPerRequest: 1 });

// Caching is best-effort and every call site degrades gracefully, so a Redis
// outage must never crash the process. Without an 'error' listener, ioredis's
// emitted errors would surface as an unhandled exception.
redis.on('error', () => {});
