import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';

vi.mock('../src/clients/pricing.js', () => ({ getPrice: vi.fn() }));
vi.mock('../src/clients/inventory.js', () => ({ getStock: vi.fn() }));

import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { getPrice } from '../src/clients/pricing.js';
import { getStock } from '../src/clients/inventory.js';
import { resetDb, createCustomer, createStoreWithOwner } from './helpers.js';

const app = createApp();

beforeEach(async () => {
  await resetDb();
  vi.mocked(getPrice).mockResolvedValue(10);
  vi.mocked(getStock).mockResolvedValue(5);
});

describe('rating aggregate in product enrichment', () => {
  it('GET /products/:id includes ratingAvg and ratingCount', async () => {
    const { user } = await createCustomer();
    const { store } = await createStoreWithOwner('acme');
    const product = await prisma.product.create({ data: { name: 'Mug', storeId: store.id } });
    await prisma.review.create({ data: { userId: user.id, productId: product.id, rating: 4, body: 'good' } });

    const res = await request(app).get(`/products/${product.id}`);
    expect(res.status).toBe(200);
    expect(res.body.ratingAvg).toBe(4);
    expect(res.body.ratingCount).toBe(1);
  });

  it('reports null average and zero count when there are no reviews', async () => {
    const { store } = await createStoreWithOwner('acme');
    const product = await prisma.product.create({ data: { name: 'Mug', storeId: store.id } });
    const res = await request(app).get(`/products/${product.id}`);
    expect(res.body.ratingAvg).toBeNull();
    expect(res.body.ratingCount).toBe(0);
  });
});
