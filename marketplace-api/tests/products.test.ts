import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { redis } from '../src/redis.js';
import { resetDb, createAdmin, createStoreWithOwner, createCustomer } from './helpers.js';

vi.mock('../src/clients/inventory.js', () => ({
  getStock: vi.fn(),
  upsertStock: vi.fn().mockResolvedValue(true),
}));
import { upsertStock } from '../src/clients/inventory.js';

vi.mock('../src/clients/pricing.js', () => ({
  getPrice: vi.fn(),
  upsertPrice: vi.fn().mockResolvedValue(true),
}));
import { upsertPrice } from '../src/clients/pricing.js';

const app = createApp();

beforeEach(async () => {
  await resetDb();
  await redis.flushdb();
});

describe('POST /products', () => {
  it('owner creates product in own store (storeId from token)', async () => {
    const { store, token } = await createStoreWithOwner('acme');
    const res = await request(app)
      .post('/products')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Coffee Beans', description: 'Dark roast' });
    expect(res.status).toBe(201);
    expect(res.body.storeId).toBe(store.id);
  });

  it('admin creates product with explicit storeId', async () => {
    const { token } = await createAdmin();
    const { store } = await createStoreWithOwner('acme');
    const res = await request(app)
      .post('/products')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Mug', storeId: store.id });
    expect(res.status).toBe(201);
    expect(res.body.storeId).toBe(store.id);
  });

  it('customer cannot create products (403)', async () => {
    const { token } = await createCustomer();
    const res = await request(app)
      .post('/products')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Nope' });
    expect(res.status).toBe(403);
  });

  it('owner cannot override storeId via body (uses token store)', async () => {
    const acme = await createStoreWithOwner('acme');
    const bolt = await createStoreWithOwner('bolt');
    const res = await request(app)
      .post('/products')
      .set('Authorization', `Bearer ${acme.token}`)
      .send({ name: 'Sneaky', storeId: bolt.store.id });
    expect(res.status).toBe(201);
    expect(res.body.storeId).toBe(acme.store.id);
  });

  it('provisions initial stock in inventory-api on create (best-effort)', async () => {
    const { store, token } = await createStoreWithOwner('acme');
    const res = await request(app)
      .post('/products')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Kettle' });
    expect(res.status).toBe(201);
    expect(vi.mocked(upsertStock)).toHaveBeenCalledWith(res.body.id, store.id, expect.any(Number));
  });

  it('still creates the product when inventory upsert fails', async () => {
    vi.mocked(upsertStock).mockResolvedValueOnce(false);
    const { token } = await createStoreWithOwner('bolt');
    const res = await request(app)
      .post('/products')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Whisk' });
    expect(res.status).toBe(201);
  });

  it('provisions an initial price in pricing-api on create (best-effort)', async () => {
    const { store, token } = await createStoreWithOwner('acme');
    const res = await request(app)
      .post('/products')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Carafe' });
    expect(res.status).toBe(201);
    expect(vi.mocked(upsertPrice)).toHaveBeenCalledWith(res.body.id, store.id, expect.any(Number));
  });
});

describe('PATCH /products/:id (tenancy)', () => {
  it("owner cannot edit another store's product (403)", async () => {
    const acme = await createStoreWithOwner('acme');
    const bolt = await createStoreWithOwner('bolt');
    const product = await prisma.product.create({
      data: { name: 'Drill', storeId: bolt.store.id },
    });
    const res = await request(app)
      .patch(`/products/${product.id}`)
      .set('Authorization', `Bearer ${acme.token}`)
      .send({ name: 'Hijacked' });
    expect(res.status).toBe(403);
  });

  it('owner edits own product', async () => {
    const { store, token } = await createStoreWithOwner('acme');
    const product = await prisma.product.create({
      data: { name: 'Mug', storeId: store.id },
    });
    const res = await request(app)
      .patch(`/products/${product.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Big Mug' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Big Mug');
  });
});

describe('GET /products', () => {
  it('is public and lists products across stores with store info', async () => {
    const acme = await createStoreWithOwner('acme');
    const bolt = await createStoreWithOwner('bolt');
    await prisma.product.create({ data: { name: 'Coffee', storeId: acme.store.id } });
    await prisma.product.create({ data: { name: 'Drill', storeId: bolt.store.id } });

    const res = await request(app).get('/products');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].store.slug).toBeTypeOf('string');
  });

  it('GET /products/:id returns 404 for unknown id', async () => {
    const res = await request(app).get('/products/00000000-0000-0000-0000-000000000000');
    expect(res.status).toBe(404);
  });

  it('GET /products/:id returns the product with store info', async () => {
    const acme = await createStoreWithOwner('acme');
    const product = await prisma.product.create({ data: { name: 'Coffee', storeId: acme.store.id } });
    const res = await request(app).get(`/products/${product.id}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(product.id);
    expect(res.body.store.slug).toBe('acme');
  });
});
