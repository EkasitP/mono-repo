import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

vi.mock('../src/clients/pricing.js', () => ({ getPrice: vi.fn() }));
vi.mock('../src/clients/inventory.js', () => ({ getStock: vi.fn() }));
vi.mock('../src/events/publisher.js', () => ({
  publishOrderPlaced: vi.fn(),
  publishOrderCancelled: vi.fn(),
}));

import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { getPrice } from '../src/clients/pricing.js';
import { getStock } from '../src/clients/inventory.js';
import { publishOrderPlaced, publishOrderCancelled } from '../src/events/publisher.js';
import { resetDb, createStoreWithOwner, createCustomer } from './helpers.js';

const app = createApp();

beforeEach(async () => {
  await resetDb();
  vi.mocked(getPrice).mockReset();
  vi.mocked(getStock).mockReset();
  vi.mocked(publishOrderPlaced).mockReset().mockResolvedValue(undefined);
  vi.mocked(publishOrderCancelled).mockReset().mockResolvedValue(undefined);
});

async function placeOrder(token: string, productId: string, quantity: number) {
  vi.mocked(getPrice).mockResolvedValue(10.5);
  vi.mocked(getStock).mockResolvedValue(100);
  const res = await request(app)
    .post('/orders')
    .set('Authorization', `Bearer ${token}`)
    .send({ items: [{ productId, quantity }] });
  expect(res.status).toBe(201);
  return res.body;
}

async function seedProduct(slug: string) {
  const { store } = await createStoreWithOwner(slug);
  return prisma.product.create({ data: { name: `Item ${slug}`, storeId: store.id } });
}

describe('POST /orders', () => {
  it('places order, computes total, publishes order.placed', async () => {
    const { token } = await createCustomer();
    const product = await seedProduct('acme');
    vi.mocked(getPrice).mockResolvedValue(10.5);
    vi.mocked(getStock).mockResolvedValue(100);

    const res = await request(app)
      .post('/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ items: [{ productId: product.id, quantity: 2 }] });

    expect(res.status).toBe(201);
    expect(Number(res.body.total)).toBe(21);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].storeId).toBe(product.storeId);

    expect(publishOrderPlaced).toHaveBeenCalledTimes(1);
    const event = vi.mocked(publishOrderPlaced).mock.calls[0][0];
    expect(event.items[0]).toEqual({
      productId: product.id,
      storeId: product.storeId,
      quantity: 2,
      unitPrice: 10.5,
    });
  });

  it('rejects insufficient stock with 409 and does not publish', async () => {
    const { token } = await createCustomer();
    const product = await seedProduct('acme');
    vi.mocked(getPrice).mockResolvedValue(10.5);
    vi.mocked(getStock).mockResolvedValue(1);

    const res = await request(app)
      .post('/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ items: [{ productId: product.id, quantity: 5 }] });

    expect(res.status).toBe(409);
    expect(publishOrderPlaced).not.toHaveBeenCalled();
  });

  it('returns 503 when pricing is unavailable', async () => {
    const { token } = await createCustomer();
    const product = await seedProduct('acme');
    vi.mocked(getPrice).mockResolvedValue(null);
    vi.mocked(getStock).mockResolvedValue(100);

    const res = await request(app)
      .post('/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ items: [{ productId: product.id, quantity: 1 }] });

    expect(res.status).toBe(503);
  });

  it('returns 503 when inventory is unavailable', async () => {
    const { token } = await createCustomer();
    const product = await seedProduct('acme');
    vi.mocked(getPrice).mockResolvedValue(10.5);
    vi.mocked(getStock).mockResolvedValue(null);

    const res = await request(app)
      .post('/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ items: [{ productId: product.id, quantity: 1 }] });

    expect(res.status).toBe(503);
  });

  it('returns 404 for unknown product', async () => {
    const { token } = await createCustomer();
    const res = await request(app)
      .post('/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ items: [{ productId: '00000000-0000-0000-0000-000000000000', quantity: 1 }] });

    expect(res.status).toBe(404);
  });

  it('store owner cannot place orders (403)', async () => {
    const { token } = await createStoreWithOwner('acme');
    const res = await request(app)
      .post('/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({ items: [{ productId: '00000000-0000-0000-0000-000000000000', quantity: 1 }] });
    expect(res.status).toBe(403);
  });
});

describe('POST /orders/:id/cancel', () => {
  it('cancels a PLACED order, flips status to CANCELLED, publishes order.cancelled', async () => {
    const { token } = await createCustomer();
    const product = await seedProduct('acme');
    const order = await placeOrder(token, product.id, 2);

    const res = await request(app)
      .post(`/orders/${order.id}/cancel`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('CANCELLED');

    expect(publishOrderCancelled).toHaveBeenCalledTimes(1);
    const event = vi.mocked(publishOrderCancelled).mock.calls[0][0];
    expect(event.orderId).toBe(order.id);
    expect(event.items[0]).toEqual({
      productId: product.id,
      storeId: product.storeId,
      quantity: 2,
      unitPrice: 10.5,
    });

    const persisted = await prisma.order.findUnique({ where: { id: order.id } });
    expect(persisted?.status).toBe('CANCELLED');
  });

  it('rejects cancel by a different customer (403) and does not publish', async () => {
    const a = await createCustomer();
    const product = await seedProduct('acme');
    const order = await placeOrder(a.token, product.id, 1);

    const b = await prisma.user.create({
      data: { email: 'other@test.dev', name: 'Other', passwordHash: 'x' },
    });
    const { signToken } = await import('../src/auth/jwt.js');
    const bToken = signToken({ sub: b.id, role: 'CUSTOMER', storeId: null });

    const res = await request(app)
      .post(`/orders/${order.id}/cancel`)
      .set('Authorization', `Bearer ${bToken}`);

    expect(res.status).toBe(403);
    expect(publishOrderCancelled).not.toHaveBeenCalled();
    const persisted = await prisma.order.findUnique({ where: { id: order.id } });
    expect(persisted?.status).toBe('PLACED');
  });

  it('rejects cancelling an already-cancelled order (409), publishing only once', async () => {
    const { token } = await createCustomer();
    const product = await seedProduct('acme');
    const order = await placeOrder(token, product.id, 1);

    const first = await request(app)
      .post(`/orders/${order.id}/cancel`)
      .set('Authorization', `Bearer ${token}`);
    expect(first.status).toBe(200);

    const second = await request(app)
      .post(`/orders/${order.id}/cancel`)
      .set('Authorization', `Bearer ${token}`);
    expect(second.status).toBe(409);
    expect(publishOrderCancelled).toHaveBeenCalledTimes(1);
  });

  it('returns 404 for an unknown order', async () => {
    const { token } = await createCustomer();
    const res = await request(app)
      .post('/orders/00000000-0000-0000-0000-000000000000/cancel')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(404);
  });
});

describe('GET /orders', () => {
  it('customer sees only own orders', async () => {
    const a = await createCustomer();
    const product = await seedProduct('acme');
    vi.mocked(getPrice).mockResolvedValue(5);
    vi.mocked(getStock).mockResolvedValue(10);

    await request(app)
      .post('/orders')
      .set('Authorization', `Bearer ${a.token}`)
      .send({ items: [{ productId: product.id, quantity: 1 }] });

    const b = await prisma.user.create({
      data: { email: 'other@test.dev', name: 'Other', passwordHash: 'x' },
    });
    const { signToken } = await import('../src/auth/jwt.js');
    const bToken = signToken({ sub: b.id, role: 'CUSTOMER', storeId: null });

    const resA = await request(app).get('/orders').set('Authorization', `Bearer ${a.token}`);
    expect(resA.body).toHaveLength(1);

    const resB = await request(app).get('/orders').set('Authorization', `Bearer ${bToken}`);
    expect(resB.body).toHaveLength(0);
  });
});
