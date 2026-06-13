import { redis } from '../redis.js';
import { getPrice } from '../clients/pricing.js';
import { getStock } from '../clients/inventory.js';

// Cross-store public catalog cached under one global key, TTL-only invalidation.
// Known demo tradeoffs (acceptable at this scope):
//  - A product POST does not bust this key, so a new product can take up to
//    CACHE_TTL_SECONDS to appear in GET /products.
//  - If both specialists are down on a cache-miss, null price/stock get cached
//    and served for up to CACHE_TTL_SECONDS even after the services recover.
const LIST_CACHE_KEY = 'products:enriched';
const CACHE_TTL_SECONDS = 30;

type CatalogProduct = { id: string; [key: string]: unknown };
type EnrichedProduct = CatalogProduct & { price: number | null; stock: number | null };

export async function enrichProducts(products: CatalogProduct[]): Promise<EnrichedProduct[]> {
  return Promise.all(
    products.map(async (p) => {
      // Fetch price and stock concurrently — they are independent; awaiting them
      // serially would double worst-case latency when both specialists are slow.
      const [price, stock] = await Promise.all([getPrice(p.id), getStock(p.id)]);
      return { ...p, price, stock };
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
