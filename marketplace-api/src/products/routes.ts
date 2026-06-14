import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../auth/middleware.js';
import { enrichProducts, enrichedListWithCache } from './enrich.js';
import { upsertStock } from '../clients/inventory.js';
import { upsertPrice } from '../clients/pricing.js';

const DEFAULT_INITIAL_STOCK = 100;
const DEFAULT_INITIAL_PRICE = 9.99;

const router = Router();

router.get('/', async (_req, res) => {
  const enriched = await enrichedListWithCache(() =>
    prisma.product.findMany({
      include: { store: { select: { id: true, name: true, slug: true } } },
    }),
  );
  res.json(enriched);
});

router.get('/:id', async (req, res) => {
  const product = await prisma.product.findUnique({
    where: { id: req.params.id },
    include: { store: { select: { id: true, name: true, slug: true } } },
  });
  if (!product) return res.status(404).json({ error: 'not found' });
  const [enriched] = await enrichProducts([product]);
  res.json(enriched);
});

const createSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  storeId: z.string().uuid().optional(),
});

router.post('/', requireAuth, requireRole('ADMIN', 'STORE_OWNER'), async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const storeId = req.user!.role === 'ADMIN' ? parsed.data.storeId : req.user!.storeId;
  if (!storeId) return res.status(400).json({ error: 'storeId required' });

  const product = await prisma.product.create({
    data: { name: parsed.data.name, description: parsed.data.description, storeId },
  });
  // Gateway-driven provisioning: seed inventory-api with initial stock for the
  // new product. Best-effort — upsertStock never throws, so inventory-api being
  // down does not fail product creation.
  await upsertStock(product.id, product.storeId, DEFAULT_INITIAL_STOCK);
  await upsertPrice(product.id, product.storeId, DEFAULT_INITIAL_PRICE);
  res.status(201).json(product);
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
});

router.patch('/:id', requireAuth, requireRole('ADMIN', 'STORE_OWNER'), async (req, res) => {
  const product = await prisma.product.findUnique({ where: { id: req.params.id } });
  if (!product) return res.status(404).json({ error: 'not found' });
  if (req.user!.role === 'STORE_OWNER' && req.user!.storeId !== product.storeId) {
    return res.status(403).json({ error: 'not your store' });
  }
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const updated = await prisma.product.update({ where: { id: req.params.id }, data: parsed.data });
  res.json(updated);
});

export default router;
