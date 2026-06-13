import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

vi.mock('../src/clients/pricing.js', () => ({ getPrice: vi.fn() }));
vi.mock('../src/clients/inventory.js', () => ({ getStock: vi.fn() }));

import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { redis } from '../src/redis.js';
import { getPrice } from '../src/clients/pricing.js';
import { getStock } from '../src/clients/inventory.js';
import { resetDb, createStoreWithOwner } from './helpers.js';

const app = createApp();

beforeEach(async () => {
  await resetDb();
  await redis.flushdb();
  vi.mocked(getPrice).mockReset();
  vi.mocked(getStock).mockReset();
});

describe('GET /products enrichment', () => {
  it('includes price and stock from specialist services', async () => {
    const { store } = await createStoreWithOwner('acme');
    await prisma.product.create({ data: { name: 'Coffee', storeId: store.id } });
    vi.mocked(getPrice).mockResolvedValue(12.5);
    vi.mocked(getStock).mockResolvedValue(7);

    const res = await request(app).get('/products');
    expect(res.status).toBe(200);
    expect(res.body[0].price).toBe(12.5);
    expect(res.body[0].stock).toBe(7);
  });

  it('degrades to null price/stock when services are down', async () => {
    const { store } = await createStoreWithOwner('acme');
    await prisma.product.create({ data: { name: 'Coffee', storeId: store.id } });
    vi.mocked(getPrice).mockResolvedValue(null);
    vi.mocked(getStock).mockResolvedValue(null);

    const res = await request(app).get('/products');
    expect(res.status).toBe(200);
    expect(res.body[0].price).toBeNull();
    expect(res.body[0].stock).toBeNull();
  });

  it('caches the enriched list (second call skips clients)', async () => {
    const { store } = await createStoreWithOwner('acme');
    await prisma.product.create({ data: { name: 'Coffee', storeId: store.id } });
    vi.mocked(getPrice).mockResolvedValue(12.5);
    vi.mocked(getStock).mockResolvedValue(7);

    await request(app).get('/products');
    await request(app).get('/products');
    expect(vi.mocked(getPrice)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(getStock)).toHaveBeenCalledTimes(1);
  });
});
