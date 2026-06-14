import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';

vi.mock('../src/clients/recommendation.js', () => ({ getRecommendations: vi.fn() }));

import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { getRecommendations } from '../src/clients/recommendation.js';
import { resetDb, createStoreWithOwner, createCustomer } from './helpers.js';

const app = createApp();
beforeEach(async () => { await resetDb(); vi.mocked(getRecommendations).mockReset(); });

describe('GET /recommendations', () => {
  it('401 without auth', async () => {
    const res = await request(app).get('/recommendations');
    expect(res.status).toBe(401);
  });

  it('enriches recommendations with product details', async () => {
    const { store } = await createStoreWithOwner('acme');
    const product = await prisma.product.create({ data: { name: 'Coffee', storeId: store.id } });
    const { token } = await createCustomer();
    vi.mocked(getRecommendations).mockResolvedValue([{ productId: product.id, storeId: store.id, score: 7 }]);

    const res = await request(app).get('/recommendations').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ productId: product.id, name: 'Coffee', score: 7 });
    expect(res.body[0].store.slug).toBe('acme');
  });

  it('degrades to [] when recommendation-api is unavailable', async () => {
    const { token } = await createCustomer();
    vi.mocked(getRecommendations).mockResolvedValue(null);
    const res = await request(app).get('/recommendations').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });
});
