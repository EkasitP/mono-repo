import { redis } from '../redis.js';
import { getPrice } from '../clients/pricing.js';
import { getStock } from '../clients/inventory.js';
import { prisma } from '../db.js';

// Cross-store public catalog cached under one global key, TTL-only invalidation.
// Known demo tradeoffs (acceptable at this scope):
//  - A product POST does not bust this key, so a new product can take up to
//    CACHE_TTL_SECONDS to appear in GET /products.
//  - If both specialists are down on a cache-miss, null price/stock get cached
//    and served for up to CACHE_TTL_SECONDS even after the services recover.
const LIST_CACHE_KEY = 'products:enriched';
const CACHE_TTL_SECONDS = 30;

type CatalogProduct = { id: string; [key: string]: unknown };
type EnrichedProduct = CatalogProduct & {
  price: number | null;
  stock: number | null;
  ratingAvg: number | null;
  ratingCount: number;
};

async function ratingAggregates(
  productIds: string[],
): Promise<Map<string, { avg: number; count: number }>> {
  if (productIds.length === 0) return new Map();
  const groups = await prisma.review.groupBy({
    by: ['productId'],
    where: { productId: { in: productIds } },
    _avg: { rating: true },
    _count: { rating: true },
  });
  return new Map(groups.map((g) => [g.productId, { avg: g._avg.rating ?? 0, count: g._count.rating }]));
}

export async function enrichProducts(products: CatalogProduct[]): Promise<EnrichedProduct[]> {
  const ratings = await ratingAggregates(products.map((p) => p.id));
  return Promise.all(
    products.map(async (p) => {
      // Fetch price and stock concurrently — they are independent; awaiting them
      // serially would double worst-case latency when both specialists are slow.
      const [price, stock] = await Promise.all([getPrice(p.id), getStock(p.id)]);
      const r = ratings.get(p.id);
      return {
        ...p,
        price,
        stock,
        ratingAvg: r ? r.avg : null,
        ratingCount: r ? r.count : 0,
      };
    }),
  );
}

export async function enrichedListWithCache(
  loadProducts: () => Promise<CatalogProduct[]>,
): Promise<EnrichedProduct[]> {
  try {
    const cached = await redis.get(LIST_CACHE_KEY);
    if (cached) return JSON.parse(cached);
  } catch {
    // redis down — fall through to live load
  }

  const enriched = await enrichProducts(await loadProducts());

  try {
    await redis.set(LIST_CACHE_KEY, JSON.stringify(enriched), 'EX', CACHE_TTL_SECONDS);
  } catch {
    // redis down — serve uncached
  }
  return enriched;
}
