import { PrismaClient } from '@prisma/client';
import { config } from './config.js';

// Prisma Client does not read .env at runtime (only the Prisma CLI does), so
// pass the URL from config — which honors process.env.DATABASE_URL when set
// (e.g. the docker compose service) and falls back to the local dev DB.
export const prisma = new PrismaClient({
  datasources: { db: { url: config.databaseUrl } },
});
