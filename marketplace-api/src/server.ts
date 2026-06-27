import { createApp } from './app.js';
import { config } from './config.js';
import { prisma } from './db.js';
import { redis } from './redis.js';
import { closePublisher } from './events/publisher.js';
import { attachVoiceRelay } from './voice/relay.js';

const server = createApp().listen(config.port, () => {
  console.log(`marketplace-api listening on :${config.port}`);
});

// Realtime voice assistant: WebSocket relay on the same HTTP server, path /voice/live.
attachVoiceRelay(server);

process.on('SIGTERM', () => {
  server.close(async () => {
    await Promise.allSettled([prisma.$disconnect(), redis.quit(), closePublisher()]);
    process.exit(0);
  });
});
