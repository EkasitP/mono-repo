import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { enrichedListWithCache } from '../products/enrich.js';
import { chatSearch, type CatalogItem } from './gemini.js';

const router = Router();

const chatSchema = z.object({ message: z.string().min(1).max(500) });

// Public, like GET /products — the storefront search box is unauthenticated.
// Browser -> gateway only; the gateway owns the Gemini key and the catalog.
router.post('/chat', async (req, res) => {
  if (!config.geminiApiKey) {
    return res.status(503).json({ error: 'AI search unavailable: gemini not configured' });
  }

  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  // Reuse the exact enriched+cached catalog the storefront already serves, so AI
  // results carry the same live price/stock the product grid shows.
  const enriched = await enrichedListWithCache(() =>
    prisma.product.findMany({
      include: { store: { select: { id: true, name: true, slug: true } } },
    }),
  );

  type Enriched = (typeof enriched)[number] & {
    name: string;
    description: string | null;
    store: { name: string };
    price: number | null;
    stock: number | null;
  };
  const items = enriched as Enriched[];

  const catalog: CatalogItem[] = items.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description ?? null,
    store: p.store?.name ?? '',
    price: p.price ?? null,
    stock: p.stock ?? null,
  }));

  let result;
  try {
    result = await chatSearch(parsed.data.message, catalog);
  } catch (err) {
    console.error('gemini chatSearch failed', err);
    return res.status(503).json({ error: 'AI search unavailable: gemini request failed' });
  }

  // Resolve the model's ids back to full enriched products, preserving its order
  // and silently dropping any id that is not in the catalog.
  const byId = new Map(items.map((p) => [p.id, p]));
  const products = result.productIds.map((id) => byId.get(id)).filter((p): p is Enriched => p !== undefined);

  res.json({ reply: result.reply, products });
});

export default router;
