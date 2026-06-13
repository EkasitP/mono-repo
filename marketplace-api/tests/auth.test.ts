import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { resetDb } from './helpers.js';

const app = createApp();

beforeEach(resetDb);

describe('POST /auth/register', () => {
  it('creates a customer and returns a token', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({ email: 'new@test.dev', password: 'password123', name: 'New User' });
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTypeOf('string');
    expect(res.body.user.role).toBe('CUSTOMER');
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('rejects duplicate email with 409', async () => {
    const payload = { email: 'dup@test.dev', password: 'password123', name: 'Dup' };
    await request(app).post('/auth/register').send(payload);
    const res = await request(app).post('/auth/register').send(payload);
    expect(res.status).toBe(409);
  });

  it('rejects short password with 400', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({ email: 'x@test.dev', password: 'short', name: 'X' });
    expect(res.status).toBe(400);
  });
});

describe('POST /auth/login', () => {
  it('returns token for valid credentials', async () => {
    await request(app)
      .post('/auth/register')
      .send({ email: 'login@test.dev', password: 'password123', name: 'L' });
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'login@test.dev', password: 'password123' });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTypeOf('string');
    expect(res.body.user?.passwordHash).toBeUndefined();
  });

  it('rejects wrong password with 401', async () => {
    await request(app)
      .post('/auth/register')
      .send({ email: 'wrong@test.dev', password: 'password123', name: 'W' });
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'wrong@test.dev', password: 'nope-nope' });
    expect(res.status).toBe(401);
  });

  it('rejects unknown email with 401', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ email: 'ghost@test.dev', password: 'password123' });
    expect(res.status).toBe(401);
  });
});
