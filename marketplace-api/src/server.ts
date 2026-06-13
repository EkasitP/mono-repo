import { createApp } from './app.js';
import { config } from './config.js';
import { prisma } from './db.js';
import { redis } from './redis.js';
import { closePublisher } from './events/publisher.js';

const server = createApp().listen(config.port, () => {
  console.log(`marketplace-api listening on :${config.port}`);
});

process.on('SIGTERM', () => {
  server.close(async () => {
    await Promise.allSettled([prisma.$disconnect(), redis.quit(), closePublisher()]);
    process.exit(0);
  });
});
