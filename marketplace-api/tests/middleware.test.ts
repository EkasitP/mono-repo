import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { signToken } from '../src/auth/jwt.js';
import { requireAuth, requireRole } from '../src/auth/middleware.js';
import { config } from '../src/config.js';

function testApp() {
  const app = express();
  app.get('/admin-only', requireAuth, requireRole('ADMIN'), (req, res) => {
    res.json({ userId: req.user!.sub });
  });
  return app;
}

describe('auth middleware', () => {
  it('rejects missing token with 401', async () => {
    const res = await request(testApp()).get('/admin-only');
    expect(res.status).toBe(401);
  });

  it('rejects garbage token with 401', async () => {
    const res = await request(testApp())
      .get('/admin-only')
      .set('Authorization', 'Bearer not-a-jwt');
    expect(res.status).toBe(401);
  });

  it('rejects wrong role with 403', async () => {
    const token = signToken({ sub: 'u1', role: 'CUSTOMER', storeId: null });
    const res = await request(testApp())
      .get('/admin-only')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it('allows correct role and attaches claims', async () => {
    const token = signToken({ sub: 'u1', role: 'ADMIN', storeId: null });
    const res = await request(testApp())
      .get('/admin-only')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ userId: 'u1' });
  });

  it('multi-role guard passes any listed role', async () => {
    const app = express();
    app.get('/staff', requireAuth, requireRole('ADMIN', 'STORE_OWNER'), (req, res) => {
      res.json({ role: req.user!.role, storeId: req.user!.storeId });
    });
    const token = signToken({ sub: 'u2', role: 'STORE_OWNER', storeId: 's1' });
    const res = await request(app).get('/staff').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ role: 'STORE_OWNER', storeId: 's1' });
  });

  it('rejects token with non-string non-null storeId with 401', async () => {
    const badToken = jwt.sign({ sub: 'u1', role: 'CUSTOMER', storeId: 42 }, config.jwtSecret, { expiresIn: '1d' });
    const res = await request(testApp())
      .get('/admin-only')
      .set('Authorization', `Bearer ${badToken}`);
    expect(res.status).toBe(401);
  });
});
