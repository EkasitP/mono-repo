import { Router } from 'express';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../auth/middleware.js';

const router = Router();

router.get('/', async (_req, res) => {
  const stores = await prisma.store.findMany({
    select: { id: true, name: true, slug: true, description: true },
  });
  res.json(stores);
});

const createSchema = z.object({
  name: z.string().min(1),
  slug: z.string().min(1),
  description: z.string().optional(),
  owner: z.object({
    email: z.string().email(),
    password: z.string().min(8),
    name: z.string().min(1),
  }),
});

router.post('/', requireAuth, requireRole('ADMIN'), async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const { name, slug, description, owner } = parsed.data;

  const passwordHash = await bcrypt.hash(owner.password, 10);
  try {
    const { store, user } = await prisma.$transaction(async (tx) => {
      const store = await tx.store.create({ data: { name, slug, description } });
      const user = await tx.user.create({
        data: {
          email: owner.email,
          name: owner.name,
          passwordHash,
          role: 'STORE_OWNER',
          storeId: store.id,
        },
      });
      return { store, user };
    });
    res.status(201).json({ store, owner: { id: user.id, email: user.email } });
  } catch (err) {
    // Atomic create above prevents an orphaned store when the owner insert fails.
    // A duplicate store slug or owner email trips the unique constraint -> 409.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return res.status(409).json({ error: 'store slug or owner email already exists' });
    }
    throw err;
  }
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
});

router.patch('/:id', requireAuth, requireRole('ADMIN', 'STORE_OWNER'), async (req, res) => {
  if (req.user!.role === 'STORE_OWNER' && req.user!.storeId !== req.params.id) {
    return res.status(403).json({ error: 'not your store' });
  }
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const store = await prisma.store.update({ where: { id: req.params.id }, data: parsed.data });
  res.json(store);
});

router.get('/:id/orders', requireAuth, requireRole('ADMIN', 'STORE_OWNER'), async (req, res) => {
  const storeId = req.params.id;
  if (req.user!.role === 'STORE_OWNER' && req.user!.storeId !== storeId) {
    return res.status(403).json({ error: 'not your store' });
  }
  const orders = await prisma.order.findMany({
    where: { items: { some: { storeId } } },
    include: { items: { where: { storeId } } },
    orderBy: { createdAt: 'desc' },
  });
  // Store-scoped view: drop the order-level `total`, which sums items across all
  // stores in a multi-store order and would leak other tenants' values. Items are
  // already filtered to this store by the query above.
  res.json(orders.map(({ total, ...order }) => order));
});

export default router;
