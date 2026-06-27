import { prisma } from '../db.js';
import { enrichProducts } from '../products/enrich.js';
import { getRecommendations } from '../clients/recommendation.js';
import type { TokenClaims } from '../auth/jwt.js';
import type { ToolResult, VoiceProductCard, VoiceCartSuggestion } from './types.js';

// Tool executors for the voice assistant. They reuse the SAME data path as the
// storefront: Prisma for the catalog, enrichProducts() for live price/stock from
// the pricing/inventory specialists. Per the gateway degradation rule, an executor
// NEVER throws — on any failure it returns a JSON error the model can read and
// announce ("temporarily unavailable") instead of crashing the session.

const PRODUCT_INCLUDE = { store: { select: { id: true, name: true, slug: true } } } as const;

type EnrichedRow = {
  id: string;
  name: string;
  description: string | null;
  storeId: string;
  price: number | null;
  stock: number | null;
  store?: { id: string; name: string; slug: string } | null;
};

function toCard(p: EnrichedRow): VoiceProductCard {
  return {
    id: p.id,
    name: p.name,
    description: p.description ?? null,
    storeId: p.storeId,
    price: p.price ?? null,
    stock: p.stock ?? null,
    store: p.store
      ? { id: p.store.id, name: p.store.name, slug: p.store.slug }
      : { id: p.storeId, name: '', slug: '' },
  };
}

// Compact view handed back to the model — drops ids it doesn't need to speak.
function modelView(cards: VoiceProductCard[]) {
  return cards.map((c) => ({
    productId: c.id,
    name: c.name,
    description: c.description,
    store: c.store.name,
    price: c.price,
    stock: c.stock,
  }));
}

export async function executeToolCall(
  name: string,
  args: Record<string, unknown>,
  user: TokenClaims | null,
): Promise<ToolResult> {
  try {
    switch (name) {
      case 'search_products':
        return await searchProducts(args);
      case 'get_product_details':
        return await getProductDetails(args);
      case 'get_recommendations':
        return await getRecs(args, user);
      case 'list_my_orders':
        return await listMyOrders(user);
      case 'propose_cart_items':
        return proposeCartItems(args);
      default:
        return { content: { error: 'unknown_tool', tool: name } };
    }
  } catch (err) {
    // Never propagate: keep the live session alive, let the model degrade.
    const message = err instanceof Error ? err.message : 'unknown error';
    return { content: { error: 'tool_unavailable', tool: name, message } };
  }
}

async function searchProducts(args: Record<string, unknown>): Promise<ToolResult> {
  const query = typeof args.query === 'string' ? args.query.trim() : '';
  const limit = Math.min(Math.max(Number(args.limit) || 5, 1), 10);
  if (!query) return { content: { products: [] }, products: [] };

  const rows = await prisma.product.findMany({
    where: {
      OR: [
        { name: { contains: query, mode: 'insensitive' } },
        { description: { contains: query, mode: 'insensitive' } },
      ],
    },
    include: PRODUCT_INCLUDE,
    take: limit,
  });

  const cards = (await enrichProducts(rows as never[])).map((p) => toCard(p as EnrichedRow));
  return { content: { products: modelView(cards) }, products: cards };
}

async function getProductDetails(args: Record<string, unknown>): Promise<ToolResult> {
  const productId = typeof args.productId === 'string' ? args.productId : '';
  if (!productId) return { content: { error: 'missing_product_id' } };

  const row = await prisma.product.findUnique({ where: { id: productId }, include: PRODUCT_INCLUDE });
  if (!row) return { content: { error: 'not_found', productId } };

  const [enriched] = await enrichProducts([row] as never[]);
  const card = toCard(enriched as EnrichedRow);
  return { content: { product: modelView([card])[0] }, products: [card] };
}

async function getRecs(args: Record<string, unknown>, user: TokenClaims | null): Promise<ToolResult> {
  const limit = Math.min(Math.max(Number(args.limit) || 5, 1), 10);

  let rows: unknown[] | null = null;
  if (user) {
    const recs = await getRecommendations(user.sub);
    if (recs && recs.length > 0) {
      const ids = recs.slice(0, limit).map((r) => r.productId);
      const found = await prisma.product.findMany({ where: { id: { in: ids } }, include: PRODUCT_INCLUDE });
      // Preserve the recommender's ranking.
      const byId = new Map(found.map((p) => [p.id, p]));
      rows = ids.map((id) => byId.get(id)).filter((p): p is (typeof found)[number] => p != null);
    }
  }

  // Guest, or no purchase history yet: fall back to popular (most recent) products.
  if (!rows || rows.length === 0) {
    rows = await prisma.product.findMany({ include: PRODUCT_INCLUDE, orderBy: { createdAt: 'desc' }, take: limit });
  }

  const cards = (await enrichProducts(rows as never[])).map((p) => toCard(p as EnrichedRow));
  return { content: { products: modelView(cards) }, products: cards };
}

async function listMyOrders(user: TokenClaims | null): Promise<ToolResult> {
  if (!user) {
    return { content: { error: 'not_authenticated', message: 'กรุณาเข้าสู่ระบบก่อนดูประวัติคำสั่งซื้อ' } };
  }
  const orders = await prisma.order.findMany({
    where: { userId: user.sub },
    include: { items: true },
    orderBy: { createdAt: 'desc' },
    take: 10,
  });
  const view = orders.map((o) => ({
    orderId: o.id,
    total: o.total.toString(),
    createdAt: o.createdAt.toISOString(),
    itemCount: o.items.reduce((n, it) => n + it.quantity, 0),
  }));
  return { content: { orders: view } };
}

function proposeCartItems(args: Record<string, unknown>): ToolResult {
  const raw = Array.isArray(args.items) ? args.items : [];
  const suggestions: VoiceCartSuggestion[] = raw
    .map((it): VoiceCartSuggestion | null => {
      if (!it || typeof it !== 'object') return null;
      const obj = it as Record<string, unknown>;
      const productId = typeof obj.productId === 'string' ? obj.productId : '';
      if (!productId) return null;
      const quantity = Math.min(Math.max(Number(obj.quantity) || 1, 1), 99);
      return { productId, quantity };
    })
    .filter((s): s is VoiceCartSuggestion => s !== null);

  return {
    content: { proposed: suggestions, note: 'แสดงปุ่มเพิ่มลงตะกร้าให้ผู้ใช้กดเอง' },
    suggestions,
  };
}
