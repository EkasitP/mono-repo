import { Router } from 'express';
import { prisma } from '../db.js';
import { requireAuth } from '../auth/middleware.js';
import { getRecommendations } from '../clients/recommendation.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  const recs = await getRecommendations(req.user!.sub);
  if (!recs || recs.length === 0) return res.json([]);

  const products = await prisma.product.findMany({
    where: { id: { in: recs.map((r) => r.productId) } },
    include: { store: { select: { id: true, name: true, slug: true } } },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  const enriched = recs
    .map((r) => {
      const p = byId.get(r.productId);
      if (!p) return null;
      return { productId: p.id, name: p.name, store: p.store, score: r.score };
    })
    .filter((x) => x !== null);
  res.json(enriched);
});

export default router;
