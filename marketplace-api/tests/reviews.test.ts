import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';

vi.mock('../src/clients/pricing.js', () => ({ getPrice: vi.fn() }));
vi.mock('../src/clients/inventory.js', () => ({ getStock: vi.fn() }));

import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { resetDb, createCustomer, createStoreWithOwner, createAdmin } from './helpers.js';

const app = createApp();

async function seedProduct(slug: string) {
  const { store } = await createStoreWithOwner(slug);
  return prisma.product.create({ data: { name: `Item ${slug}`, storeId: store.id } });
}

async function placeOrder(userId: string, product: { id: string; storeId: string }, status = 'PLACED') {
  await prisma.order.create({
    data: {
      userId, status, total: '10.00',
      items: { create: [{ productId: product.id, storeId: product.storeId, quantity: 1, unitPrice: '10.00' }] },
    },
  });
}

beforeEach(async () => {
  await resetDb();
});

describe('POST /products/:id/reviews', () => {
  it('lets an eligible customer create a review (201)', async () => {
    const { user, token } = await createCustomer();
    const product = await seedProduct('acme');
    await placeOrder(user.id, product);

    const res = await request(app)
      .post(`/products/${product.id}/reviews`)
      .set('Authorization', `Bearer ${token}`)
      .send({ rating: 5, body: 'Excellent' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ rating: 5, body: 'Excellent', author: 'Customer' });
  });

  it('rejects a customer who has not purchased (403)', async () => {
    const { token } = await createCustomer();
    const product = await seedProduct('acme');
    const res = await request(app)
      .post(`/products/${product.id}/reviews`)
      .set('Authorization', `Bearer ${token}`)
      .send({ rating: 5, body: 'No purchase' });
    expect(res.status).toBe(403);
  });

  it('rejects a second review for the same product (409)', async () => {
    const { user, token } = await createCustomer();
    const product = await seedProduct('acme');
    await placeOrder(user.id, product);
    await request(app).post(`/products/${product.id}/reviews`).set('Authorization', `Bearer ${token}`).send({ rating: 5, body: 'first' });
    const res = await request(app).post(`/products/${product.id}/reviews`).set('Authorization', `Bearer ${token}`).send({ rating: 4, body: 'second' });
    expect(res.status).toBe(409);
  });

  it('rejects rating outside 1..5 (400)', async () => {
    const { user, token } = await createCustomer();
    const product = await seedProduct('acme');
    await placeOrder(user.id, product);
    const res = await request(app).post(`/products/${product.id}/reviews`).set('Authorization', `Bearer ${token}`).send({ rating: 6, body: 'bad' });
    expect(res.status).toBe(400);
  });
});

describe('GET /products/:id/reviews', () => {
  it('lists reviews with average and count, no viewer block when anonymous', async () => {
    const { user, token } = await createCustomer();
    const product = await seedProduct('acme');
    await placeOrder(user.id, product);
    await request(app).post(`/products/${product.id}/reviews`).set('Authorization', `Bearer ${token}`).send({ rating: 4, body: 'good' });

    const res = await request(app).get(`/products/${product.id}/reviews`);
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.average).toBe(4);
    expect(res.body.reviews[0]).toMatchObject({ rating: 4, body: 'good', author: 'Customer' });
    expect(res.body.viewer).toBeUndefined();
  });

  it('returns viewer.canReview=true for an eligible customer who has not reviewed', async () => {
    const { user, token } = await createCustomer();
    const product = await seedProduct('acme');
    await placeOrder(user.id, product);
    const res = await request(app).get(`/products/${product.id}/reviews`).set('Authorization', `Bearer ${token}`);
    expect(res.body.viewer).toEqual({ canReview: true, myReviewId: null });
  });

  it('returns viewer.myReviewId and canReview=false after the customer reviews', async () => {
    const { user, token } = await createCustomer();
    const product = await seedProduct('acme');
    await placeOrder(user.id, product);
    const created = await request(app).post(`/products/${product.id}/reviews`).set('Authorization', `Bearer ${token}`).send({ rating: 5, body: 'mine' });
    const res = await request(app).get(`/products/${product.id}/reviews`).set('Authorization', `Bearer ${token}`);
    expect(res.body.viewer).toEqual({ canReview: false, myReviewId: created.body.id });
  });

  it('returns 404 for a non-existent product', async () => {
    const res = await request(app).get('/products/00000000-0000-0000-0000-000000000000/reviews');
    expect(res.status).toBe(404);
  });
});

describe('PATCH/DELETE /reviews/:reviewId', () => {
  async function reviewBy(slug = 'acme') {
    const { user, token } = await createCustomer();
    const product = await seedProduct(slug);
    await placeOrder(user.id, product);
    const created = await request(app).post(`/products/${product.id}/reviews`).set('Authorization', `Bearer ${token}`).send({ rating: 3, body: 'ok' });
    return { user, token, product, reviewId: created.body.id as string };
  }

  it('lets the author edit their review', async () => {
    const { token, reviewId } = await reviewBy();
    const res = await request(app).patch(`/reviews/${reviewId}`).set('Authorization', `Bearer ${token}`).send({ rating: 5, body: 'updated' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ rating: 5, body: 'updated' });
  });

  it('forbids a non-author from editing (403)', async () => {
    const { reviewId } = await reviewBy();
    const other = await createCustomer();
    const res = await request(app).patch(`/reviews/${reviewId}`).set('Authorization', `Bearer ${other.token}`).send({ rating: 1, body: 'sabotage' });
    expect(res.status).toBe(403);
  });

  it('lets the author delete their review (204)', async () => {
    const { token, reviewId } = await reviewBy();
    const res = await request(app).delete(`/reviews/${reviewId}`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(204);
  });

  it('lets an ADMIN delete any review (204)', async () => {
    const { reviewId } = await reviewBy();
    const { token: adminToken } = await createAdmin();
    const res = await request(app).delete(`/reviews/${reviewId}`).set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(204);
  });

  it('forbids a STORE_OWNER from deleting a review (403)', async () => {
    const { reviewId } = await reviewBy('acme');
    const { token: ownerToken } = await createStoreWithOwner('bolt');
    const res = await request(app).delete(`/reviews/${reviewId}`).set('Authorization', `Bearer ${ownerToken}`);
    expect(res.status).toBe(403);
  });

  it('rejects an empty PATCH body (400)', async () => {
    const { token, reviewId } = await reviewBy();
    const res = await request(app).patch(`/reviews/${reviewId}`).set('Authorization', `Bearer ${token}`).send({});
    expect(res.status).toBe(400);
  });
});
