import { describe, it, expect, beforeEach, vi } from 'vitest';

// enrichProducts() pulls price/stock from the pricing/inventory clients — mock them
// for deterministic, fast results (real calls would 2s-timeout to null in tests).
vi.mock('../../src/clients/pricing.js', () => ({ getPrice: vi.fn(async () => 9.99), upsertPrice: vi.fn() }));
vi.mock('../../src/clients/inventory.js', () => ({ getStock: vi.fn(async () => 5), upsertStock: vi.fn() }));
vi.mock('../../src/clients/recommendation.js', () => ({ getRecommendations: vi.fn() }));

import { prisma } from '../../src/db.js';
import { executeToolCall } from '../../src/voice/toolExecutors.js';
import { getRecommendations } from '../../src/clients/recommendation.js';
import type { TokenClaims } from '../../src/auth/jwt.js';
import { resetDb, createStoreWithOwner, createCustomer } from '../helpers.js';

beforeEach(async () => {
  await resetDb();
  vi.mocked(getRecommendations).mockReset();
});

describe('executeToolCall: search_products', () => {
  it('returns enriched products matching the query', async () => {
    const { store } = await createStoreWithOwner('acme');
    const product = await prisma.product.create({ data: { name: 'Coffee Beans', description: 'Dark roast', storeId: store.id } });

    const res = await executeToolCall('search_products', { query: 'coffee' }, null);

    expect(res.products).toHaveLength(1);
    expect(res.products?.[0]).toMatchObject({ id: product.id, name: 'Coffee Beans', price: 9.99, stock: 5 });
    expect(res.products?.[0].store.slug).toBe('acme');
    // The model-facing content mirrors the cards (without internal store ids).
    expect((res.content as { products: unknown[] }).products).toHaveLength(1);
  });

  it('returns empty for a blank query without hitting the DB', async () => {
    const res = await executeToolCall('search_products', { query: '   ' }, null);
    expect(res.products).toEqual([]);
  });

  it('caps the limit at 10', async () => {
    const { store } = await createStoreWithOwner('acme');
    for (let i = 0; i < 12; i++) {
      await prisma.product.create({ data: { name: `Widget ${i}`, storeId: store.id } });
    }
    const res = await executeToolCall('search_products', { query: 'widget', limit: 50 }, null);
    expect(res.products!.length).toBeLessThanOrEqual(10);
  });
});

describe('executeToolCall: get_product_details', () => {
  it('returns not_found for an unknown id', async () => {
    const res = await executeToolCall('get_product_details', { productId: '11111111-1111-1111-1111-111111111111' }, null);
    expect(res.content).toMatchObject({ error: 'not_found' });
  });

  it('returns a single enriched product', async () => {
    const { store } = await createStoreWithOwner('acme');
    const product = await prisma.product.create({ data: { name: 'French Press', storeId: store.id } });
    const res = await executeToolCall('get_product_details', { productId: product.id }, null);
    expect(res.products?.[0]).toMatchObject({ id: product.id, name: 'French Press', price: 9.99, stock: 5 });
  });
});

describe('executeToolCall: get_recommendations', () => {
  it('guest falls back to popular products', async () => {
    const { store } = await createStoreWithOwner('acme');
    await prisma.product.create({ data: { name: 'Mug', storeId: store.id } });
    const res = await executeToolCall('get_recommendations', {}, null);
    expect(res.products!.length).toBeGreaterThan(0);
    expect(getRecommendations).not.toHaveBeenCalled();
  });

  it('uses the recommender ranking for a logged-in user', async () => {
    const { store } = await createStoreWithOwner('acme');
    const a = await prisma.product.create({ data: { name: 'Drill', storeId: store.id } });
    const b = await prisma.product.create({ data: { name: 'Saw', storeId: store.id } });
    const { user } = await createCustomer();
    const claims: TokenClaims = { sub: user.id, role: 'CUSTOMER', storeId: null };

    vi.mocked(getRecommendations).mockResolvedValue([
      { productId: b.id, storeId: store.id, score: 9 },
      { productId: a.id, storeId: store.id, score: 3 },
    ]);

    const res = await executeToolCall('get_recommendations', {}, claims);
    expect(res.products!.map((p) => p.id)).toEqual([b.id, a.id]); // ranking preserved
  });
});

describe('executeToolCall: list_my_orders', () => {
  it('guest gets a friendly not_authenticated result', async () => {
    const res = await executeToolCall('list_my_orders', {}, null);
    expect(res.content).toMatchObject({ error: 'not_authenticated' });
  });

  it('returns the user orders with item counts', async () => {
    const { store } = await createStoreWithOwner('acme');
    const product = await prisma.product.create({ data: { name: 'Coffee', storeId: store.id } });
    const { user } = await createCustomer();
    await prisma.order.create({
      data: {
        userId: user.id,
        total: '19.98',
        items: { create: [{ productId: product.id, storeId: store.id, quantity: 2, unitPrice: '9.99' }] },
      },
    });
    const claims: TokenClaims = { sub: user.id, role: 'CUSTOMER', storeId: null };
    const res = await executeToolCall('list_my_orders', {}, claims);
    const orders = (res.content as { orders: Array<{ itemCount: number }> }).orders;
    expect(orders).toHaveLength(1);
    expect(orders[0].itemCount).toBe(2);
  });
});

describe('executeToolCall: propose_cart_items', () => {
  it('passes through suggestions and clamps quantity, no DB mutation', async () => {
    const res = await executeToolCall(
      'propose_cart_items',
      { items: [{ productId: 'p1', quantity: 200 }, { productId: 'p2' }, { bad: true }] },
      null,
    );
    expect(res.suggestions).toEqual([
      { productId: 'p1', quantity: 99 }, // clamped to max 99
      { productId: 'p2', quantity: 1 }, // default 1
    ]);
  });
});

describe('executeToolCall: resilience', () => {
  it('unknown tool returns an error result', async () => {
    const res = await executeToolCall('does_not_exist', {}, null);
    expect(res.content).toMatchObject({ error: 'unknown_tool' });
  });

  it('never throws — wraps a DB failure as tool_unavailable', async () => {
    const spy = vi.spyOn(prisma.product, 'findMany').mockRejectedValueOnce(new Error('db down'));
    const res = await executeToolCall('search_products', { query: 'coffee' }, null);
    expect(res.content).toMatchObject({ error: 'tool_unavailable' });
    spy.mockRestore();
  });
});
