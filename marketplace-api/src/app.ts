import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import authRoutes from './auth/routes.js';
import storeRoutes from './stores/routes.js';
import productRoutes from './products/routes.js';
import orderRoutes from './orders/routes.js';
import recommendationRoutes from './recommendations/routes.js';
import searchRoutes from './search/routes.js';

export function createApp() {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'marketplace-api' });
  });

  app.use('/auth', authRoutes);
  app.use('/stores', storeRoutes);
  app.use('/products', productRoutes);
  app.use('/orders', orderRoutes);
  app.use('/recommendations', recommendationRoutes);
  app.use('/search', searchRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: 'not found' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    res.status(500).json({ error: 'internal error' });
  });

  return app;
}
