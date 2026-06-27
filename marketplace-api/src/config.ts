export const config = {
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgresql://marketplace:marketplace@localhost:5433/marketplace',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6380',
  rabbitUrl: process.env.RABBITMQ_URL ?? 'amqp://guest:guest@localhost:5672',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
  pricingUrl: process.env.PRICING_API_URL ?? 'http://localhost:4002',
  inventoryUrl: process.env.INVENTORY_API_URL ?? 'http://localhost:4001',
  recommendationUrl: process.env.RECOMMENDATION_API_URL ?? 'http://localhost:4003',
  // Used by both the text search and the realtime voice assistant. Supplied via the
  // GEMINI_API_KEY env var (see .env.example); empty when unset, in which case the
  // AI search and voice endpoints report "not configured" instead of running.
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-2.5-flash',
  // Realtime voice assistant (Gemini Live API over WebSocket). Reuses GEMINI_API_KEY.
  geminiLiveModel: process.env.GEMINI_LIVE_MODEL ?? 'gemini-3.1-flash-live-preview',
  // Voice in Thai by default; the model auto-switches if the caller speaks English.
  voiceLocale: process.env.VOICE_LOCALE ?? 'th-TH',
  voiceName: process.env.VOICE_NAME ?? 'Aoede',
  // Cap concurrent live sessions to bound realtime-audio cost.
  maxLiveSessions: Number(process.env.MAX_LIVE_SESSIONS ?? 20),
  // 8.5 min wall clock — leaves ~90s headroom before Gemini's ~10 min connection cap.
  liveSessionMaxMs: Number(process.env.LIVE_SESSION_MAX_MS ?? 8.5 * 60 * 1000),
  // Reclaim a session after 3 min of silence (caller walked away).
  liveSessionIdleMs: Number(process.env.LIVE_SESSION_IDLE_MS ?? 3 * 60 * 1000),
};
