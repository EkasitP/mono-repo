import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../auth/middleware.js';
import { getPrice } from '../clients/pricing.js';
import { getStock } from '../clients/inventory.js';
import { publishOrderPlaced } from '../events/publisher.js';

const router = Router();

const placeSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().positive(),
      }),
    )
    .min(1),
});

router.post('/', requireAuth, requireRole('CUSTOMER'), async (req, res) => {
  const parsed = placeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const lines: { productId: string; storeId: string; quantity: number; unitPrice: number }[] = [];

  for (const item of parsed.data.items) {
    const product = await prisma.product.findUnique({
      where: { id: item.productId },
      select: { id: true, storeId: true },
    });
    if (!product) {
      return res.status(404).json({ error: `product ${item.productId} not found` });
    }
    // price and stock are independent — fetch concurrently; the checks below
    // keep the same precedence (pricing reported before inventory).
    const [price, stock] = await Promise.all([getPrice(item.productId), getStock(item.productId)]);
    if (price === null) {
      return res.status(503).json({ error: 'pricing-api unavailable' });
    }
    if (stock === null) {
      return res.status(503).json({ error: 'inventory-api unavailable' });
    }
    if (stock < item.quantity) {
      return res.status(409).json({ error: `insufficient stock for ${item.productId}` });
    }
    lines.push({
      productId: product.id,
      storeId: product.storeId,
      quantity: item.quantity,
      unitPrice: price,
    });
  }

  // Sum in integer cents to avoid IEEE-754 drift, then hand Prisma a fixed-2 string
  // so the Decimal(12,2) column and the 201 response body are both exact to the cent.
  const totalCents = lines.reduce((sum, l) => sum + Math.round(l.unitPrice * 100) * l.quantity, 0);
  const total = (totalCents / 100).toFixed(2);
  const order = await prisma.order.create({
    data: {
      userId: req.user!.sub,
      total,
      items: { create: lines },
    },
    include: { items: true },
  });

  // v1 contract: the order is already committed above. If publishOrderPlaced throws
  // (broker down), Express returns 500 on a committed order and no event is emitted.
  // Accepted for v1; v2 should add an outbox/retry. See publisher JSDoc.
  await publishOrderPlaced({ orderId: order.id, userId: order.userId, items: lines });
  res.status(201).json(order);
});

router.get('/', requireAuth, async (req, res) => {
  const orders = await prisma.order.findMany({
    where: { userId: req.user!.sub },
    include: { items: true },
    orderBy: { createdAt: 'desc' },
  });
  res.json(orders);
});

export default router;
