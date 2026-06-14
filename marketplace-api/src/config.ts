export const config = {
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgresql://marketplace:marketplace@localhost:5433/marketplace',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6380',
  rabbitUrl: process.env.RABBITMQ_URL ?? 'amqp://guest:guest@localhost:5672',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
  pricingUrl: process.env.PRICING_API_URL ?? 'http://localhost:4002',
  inventoryUrl: process.env.INVENTORY_API_URL ?? 'http://localhost:4001',
  recommendationUrl: process.env.RECOMMENDATION_API_URL ?? 'http://localhost:4003',
};
