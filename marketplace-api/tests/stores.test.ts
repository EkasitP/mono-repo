import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { resetDb, createAdmin, createStoreWithOwner, createCustomer } from './helpers.js';

const app = createApp();

beforeEach(resetDb);

describe('POST /stores (admin creates store + owner)', () => {
  it('creates store and owner user', async () => {
    const { token } = await createAdmin();
    const res = await request(app)
      .post('/stores')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Acme Goods',
        slug: 'acme',
        description: 'General goods',
        owner: { email: 'owner@acme.dev', password: 'owner12345', name: 'Acme Owner' },
      });
    expect(res.status).toBe(201);
    expect(res.body.store.slug).toBe('acme');
    expect(res.body.owner.email).toBe('owner@acme.dev');
  });

  it('rejects non-admin with 403', async () => {
    const { token } = await createCustomer();
    const res = await request(app)
      .post('/stores')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'X', slug: 'x',
        owner: { email: 'o@x.dev', password: 'owner12345', name: 'O' },
      });
    expect(res.status).toBe(403);
  });
});

describe('GET /stores', () => {
  it('is public and lists stores', async () => {
    await createStoreWithOwner('acme');
    const res = await request(app).get('/stores');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].slug).toBe('acme');
  });
});

describe('PATCH /stores/:id (tenancy)', () => {
  it('owner updates own store', async () => {
    const { store, token } = await createStoreWithOwner('acme');
    const res = await request(app)
      .patch(`/stores/${store.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ description: 'Updated' });
    expect(res.status).toBe(200);
    expect(res.body.description).toBe('Updated');
  });

  it("owner cannot update another store (403)", async () => {
    const { token } = await createStoreWithOwner('acme');
    const other = await createStoreWithOwner('bolt');
    const res = await request(app)
      .patch(`/stores/${other.store.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ description: 'Hijack' });
    expect(res.status).toBe(403);
  });

  it('admin updates any store', async () => {
    const { token } = await createAdmin();
    const { store } = await createStoreWithOwner('acme');
    const res = await request(app)
      .patch(`/stores/${store.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Renamed' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('Renamed');
  });
});

describe('GET /stores/:id/orders (tenancy)', () => {
  it('owner sees own store orders only, customer is forbidden', async () => {
    const { store, token } = await createStoreWithOwner('acme');
    const customer = await createCustomer();

    const ownerRes = await request(app)
      .get(`/stores/${store.id}/orders`)
      .set('Authorization', `Bearer ${token}`);
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.body).toEqual([]);

    const customerRes = await request(app)
      .get(`/stores/${store.id}/orders`)
      .set('Authorization', `Bearer ${customer.token}`);
    expect(customerRes.status).toBe(403);
  });

  it("owner cannot read another store's orders (403)", async () => {
    const { token } = await createStoreWithOwner('acme');
    const other = await createStoreWithOwner('bolt');
    const res = await request(app)
      .get(`/stores/${other.store.id}/orders`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it('scopes a multi-store order to the store and hides cross-store total', async () => {
    const acme = await createStoreWithOwner('acme');
    const bolt = await createStoreWithOwner('bolt');
    const pA = await prisma.product.create({ data: { name: 'A', storeId: acme.store.id } });
    const pB = await prisma.product.create({ data: { name: 'B', storeId: bolt.store.id } });
    const customer = await createCustomer();
    await prisma.order.create({
      data: {
        userId: customer.user.id,
        total: 100,
        items: {
          create: [
            { productId: pA.id, storeId: acme.store.id, quantity: 1, unitPrice: 30 },
            { productId: pB.id, storeId: bolt.store.id, quantity: 1, unitPrice: 70 },
          ],
        },
      },
    });

    const res = await request(app)
      .get(`/stores/${acme.store.id}/orders`)
      .set('Authorization', `Bearer ${acme.token}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].items).toHaveLength(1);
    expect(res.body[0].items[0].storeId).toBe(acme.store.id);
    // total is intentionally withheld from the per-store view: it sums items across
    // all stores in a multi-store order and would leak other tenants' values.
    expect(res.body[0].total).toBeUndefined();
  });
});
