# Plan 1: Infra + marketplace-api Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the monorepo skeleton (docker-compose infra) and a complete, tested `marketplace-api` — JWT auth, RBAC, multi-tenant stores/products, orders with `order.placed` event publishing.

**Architecture:** Flat monorepo. `marketplace-api` is the Node.js/Express gateway: it owns users, stores, products, orders in Postgres (Prisma), caches with Redis, publishes order events to RabbitMQ, and calls pricing/inventory services via HTTP clients that degrade gracefully (those services arrive in plans 2–3; here they are mocked in tests).

**Tech Stack:** Node 22, TypeScript (tsx runtime, no build step), Express 5, Prisma 6 + PostgreSQL 17, ioredis, amqplib, zod, bcryptjs, jsonwebtoken. Tests: Vitest + supertest. Infra: docker-compose.

**Spec:** `docs/superpowers/specs/2026-06-11-marketplace-monorepo-design.md`
**Note:** Spec said "Jest or node:test" for Node tests — this plan uses Vitest instead (zero-config TS, consistent with marketplace-web later). Treat as spec amendment.

**Prerequisites:** Node 22+, Docker Desktop running. Tests hit real Postgres/Redis from compose — run `make up` before `npm test`. Tests wipe the database; re-run `make seed` afterwards if you want demo data back.

---

### Task 1: Repo scaffolding + infra compose

**Files:**
- Create: `.gitignore`
- Create: `docker-compose.yml`
- Create: `Makefile`
- Create: `README.md`

- [ ] **Step 1: Create `.gitignore`**

```gitignore
node_modules/
dist/
.env
*.log
.DS_Store
```

- [ ] **Step 2: Create `docker-compose.yml`** (only marketplace-api dependencies; plans 2–4 add their own DBs)

```yaml
services:
  postgres-marketplace:
    image: postgres:17-alpine
    environment:
      POSTGRES_USER: marketplace
      POSTGRES_PASSWORD: marketplace
      POSTGRES_DB: marketplace
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U marketplace"]
      interval: 5s
      timeout: 3s
      retries: 10
    volumes:
      - pgdata-marketplace:/var/lib/postgresql/data

  redis-marketplace:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 10

  rabbitmq:
    image: rabbitmq:4-management-alpine
    ports:
      - "5672:5672"
      - "15672:15672"
    healthcheck:
      test: ["CMD", "rabbitmq-diagnostics", "-q", "ping"]
      interval: 10s
      timeout: 5s
      retries: 10

volumes:
  pgdata-marketplace:
```

- [ ] **Step 3: Create `Makefile`**

```makefile
.PHONY: up down seed test

up:
	docker compose up -d --wait

down:
	docker compose down

seed:
	cd marketplace-api && npm run seed

test:
	cd marketplace-api && npm test
```

- [ ] **Step 4: Create `README.md`**

```markdown
# Marketplace Monorepo

Polyglot monorepo demo: a multi-tenant e-commerce platform.
See `docs/superpowers/specs/2026-06-11-marketplace-monorepo-design.md` for the full design.

## Services

| Folder | Stack | Role | Port |
|---|---|---|---|
| `marketplace-api` | Node + Express | Auth, RBAC, stores, products, orders, gateway | 4000 |
| `inventory-api` | Go | Stock levels (plan 2) | 4001 |
| `pricing-api` | Rust + axum | Prices + history (plan 3) | 4002 |
| `recommendation-api` | Python + FastAPI | Suggestions (plan 4) | 4003 |
| `marketplace-web` | React + Vite | Storefront (plan 5) | 3000 |

## Quickstart

    make up      # start infra (Postgres, Redis, RabbitMQ)
    make seed    # seed demo data
    make test    # run all test suites
```

- [ ] **Step 5: Verify infra boots**

Run: `make up`
Expected: `docker compose up -d --wait` exits 0; `docker compose ps` shows postgres-marketplace, redis-marketplace, rabbitmq all healthy.

- [ ] **Step 6: Commit**

```bash
git add .gitignore docker-compose.yml Makefile README.md
git commit -m "chore: scaffold monorepo with infra compose"
```

---

### Task 2: marketplace-api project init + health endpoint

**Files:**
- Create: `marketplace-api/package.json`
- Create: `marketplace-api/tsconfig.json`
- Create: `marketplace-api/vitest.config.ts`
- Create: `marketplace-api/src/config.ts`
- Create: `marketplace-api/src/app.ts`
- Create: `marketplace-api/src/server.ts`
- Test: `marketplace-api/tests/health.test.ts`

- [ ] **Step 1: Create `marketplace-api/package.json`**

```json
{
  "name": "marketplace-api",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "test": "vitest run",
    "seed": "tsx src/seed.ts"
  },
  "dependencies": {
    "@prisma/client": "^6.8.0",
    "amqplib": "^0.10.4",
    "bcryptjs": "^3.0.2",
    "express": "^5.1.0",
    "ioredis": "^5.4.1",
    "jsonwebtoken": "^9.0.2",
    "zod": "^3.24.0"
  },
  "devDependencies": {
    "@types/amqplib": "^0.10.5",
    "@types/express": "^5.0.0",
    "@types/jsonwebtoken": "^9.0.7",
    "@types/node": "^22.10.0",
    "@types/supertest": "^6.0.2",
    "prisma": "^6.8.0",
    "supertest": "^7.0.0",
    "tsx": "^4.19.0",
    "typescript": "^5.7.0",
    "vitest": "^3.0.0"
  }
}
```

- [ ] **Step 2: Create `marketplace-api/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["node"]
  },
  "include": ["src", "tests"]
}
```

- [ ] **Step 3: Create `marketplace-api/vitest.config.ts`** (serial files — tests share one database)

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    fileParallelism: false,
  },
});
```

- [ ] **Step 4: Install dependencies**

Run: `cd marketplace-api && npm install`
Expected: exits 0, `node_modules/` created.

- [ ] **Step 5: Write the failing test** — `marketplace-api/tests/health.test.ts`

```ts
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('GET /health', () => {
  it('returns ok', async () => {
    const res = await request(createApp()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', service: 'marketplace-api' });
  });
});
```

- [ ] **Step 6: Run test to verify it fails**

Run: `cd marketplace-api && npx vitest run tests/health.test.ts`
Expected: FAIL — cannot find module `../src/app.js`.

- [ ] **Step 7: Write minimal implementation**

`marketplace-api/src/config.ts`:

```ts
export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgresql://marketplace:marketplace@localhost:5432/marketplace',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  rabbitUrl: process.env.RABBITMQ_URL ?? 'amqp://guest:guest@localhost:5672',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
  pricingUrl: process.env.PRICING_API_URL ?? 'http://localhost:4002',
  inventoryUrl: process.env.INVENTORY_API_URL ?? 'http://localhost:4001',
};
```

`marketplace-api/src/app.ts`:

```ts
import express from 'express';

export function createApp() {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'marketplace-api' });
  });

  return app;
}
```

`marketplace-api/src/server.ts`:

```ts
import { createApp } from './app.js';
import { config } from './config.js';

createApp().listen(config.port, () => {
  console.log(`marketplace-api listening on :${config.port}`);
});
```

- [ ] **Step 8: Run test to verify it passes**

Run: `cd marketplace-api && npx vitest run tests/health.test.ts`
Expected: PASS (1 test).

- [ ] **Step 9: Commit**

```bash
git add marketplace-api
git commit -m "feat(marketplace-api): project init with health endpoint"
```

---

### Task 3: Prisma schema + migration

**Files:**
- Create: `marketplace-api/prisma/schema.prisma`
- Create: `marketplace-api/src/db.ts`
- Create: `marketplace-api/.env`

- [ ] **Step 1: Create `marketplace-api/prisma/schema.prisma`**

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum Role {
  ADMIN
  STORE_OWNER
  CUSTOMER
}

model User {
  id           String   @id @default(uuid())
  email        String   @unique
  passwordHash String
  name         String
  role         Role     @default(CUSTOMER)
  storeId      String?
  store        Store?   @relation(fields: [storeId], references: [id])
  orders       Order[]
  createdAt    DateTime @default(now())
}

model Store {
  id          String    @id @default(uuid())
  name        String
  slug        String    @unique
  description String?
  users       User[]
  products    Product[]
  createdAt   DateTime  @default(now())
}

model Product {
  id          String      @id @default(uuid())
  storeId     String
  store       Store       @relation(fields: [storeId], references: [id])
  name        String
  description String?
  orderItems  OrderItem[]
  createdAt   DateTime    @default(now())
}

model Order {
  id        String      @id @default(uuid())
  userId    String
  user      User        @relation(fields: [userId], references: [id])
  status    String      @default("PLACED")
  total     Decimal     @db.Decimal(12, 2)
  items     OrderItem[]
  createdAt DateTime    @default(now())
}

model OrderItem {
  id        String  @id @default(uuid())
  orderId   String
  order     Order   @relation(fields: [orderId], references: [id])
  productId String
  product   Product @relation(fields: [productId], references: [id])
  storeId   String
  quantity  Int
  unitPrice Decimal @db.Decimal(12, 2)
}
```

Note: `OrderItem.storeId` is a plain column (denormalized tenant key for event payloads and store-scoped order queries), not a relation — intentional.

- [ ] **Step 2: Create `marketplace-api/.env`** (Prisma CLI reads it; already gitignored)

```env
DATABASE_URL=postgresql://marketplace:marketplace@localhost:5432/marketplace
```

- [ ] **Step 3: Run the migration** (infra must be up: `make up`)

Run: `cd marketplace-api && npx prisma migrate dev --name init`
Expected: migration created under `prisma/migrations/`, "Your database is now in sync", Prisma Client generated.

- [ ] **Step 4: Create `marketplace-api/src/db.ts`**

```ts
import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();
```

- [ ] **Step 5: Verify client works**

Run: `cd marketplace-api && npx tsx -e "import { prisma } from './src/db.js'; console.log(await prisma.user.count()); await prisma.\$disconnect();"`
Expected: prints `0`.

- [ ] **Step 6: Commit**

```bash
git add marketplace-api/prisma marketplace-api/src/db.ts
git commit -m "feat(marketplace-api): prisma schema for users, stores, products, orders"
```

---

### Task 4: JWT helper + auth/RBAC middleware

**Files:**
- Create: `marketplace-api/src/auth/jwt.ts`
- Create: `marketplace-api/src/auth/middleware.ts`
- Test: `marketplace-api/tests/middleware.test.ts`

- [ ] **Step 1: Write the failing test** — `marketplace-api/tests/middleware.test.ts`

```ts
import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { signToken } from '../src/auth/jwt.js';
import { requireAuth, requireRole } from '../src/auth/middleware.js';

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
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd marketplace-api && npx vitest run tests/middleware.test.ts`
Expected: FAIL — cannot find module `../src/auth/jwt.js`.

- [ ] **Step 3: Write minimal implementation**

`marketplace-api/src/auth/jwt.ts`:

```ts
import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export type RoleName = 'ADMIN' | 'STORE_OWNER' | 'CUSTOMER';

export type TokenClaims = {
  sub: string;
  role: RoleName;
  storeId: string | null;
};

export function signToken(claims: TokenClaims): string {
  return jwt.sign(claims, config.jwtSecret, { expiresIn: '1d' });
}

export function verifyToken(token: string): TokenClaims {
  return jwt.verify(token, config.jwtSecret) as TokenClaims;
}
```

`marketplace-api/src/auth/middleware.ts`:

```ts
import type { Request, Response, NextFunction } from 'express';
import { verifyToken, type TokenClaims, type RoleName } from './jwt.js';

declare global {
  namespace Express {
    interface Request {
      user?: TokenClaims;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'missing token' });
  }
  try {
    req.user = verifyToken(header.slice(7));
    next();
  } catch {
    return res.status(401).json({ error: 'invalid token' });
  }
}

export function requireRole(...roles: RoleName[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'missing token' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'forbidden' });
    }
    next();
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd marketplace-api && npx vitest run tests/middleware.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add marketplace-api/src/auth marketplace-api/tests/middleware.test.ts
git commit -m "feat(marketplace-api): jwt helper and auth/rbac middleware"
```

---

### Task 5: Auth routes (register, login)

**Files:**
- Create: `marketplace-api/src/auth/routes.ts`
- Create: `marketplace-api/tests/helpers.ts`
- Modify: `marketplace-api/src/app.ts`
- Test: `marketplace-api/tests/auth.test.ts`

- [ ] **Step 1: Create test helpers** — `marketplace-api/tests/helpers.ts`

```ts
import bcrypt from 'bcryptjs';
import { prisma } from '../src/db.js';
import { signToken } from '../src/auth/jwt.js';

export async function resetDb() {
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.product.deleteMany();
  await prisma.user.deleteMany();
  await prisma.store.deleteMany();
}

export async function createAdmin() {
  const user = await prisma.user.create({
    data: {
      email: 'admin@test.dev',
      name: 'Admin',
      role: 'ADMIN',
      passwordHash: await bcrypt.hash('admin12345', 10),
    },
  });
  return { user, token: signToken({ sub: user.id, role: 'ADMIN', storeId: null }) };
}

export async function createStoreWithOwner(slug: string) {
  const store = await prisma.store.create({ data: { name: `Store ${slug}`, slug } });
  const owner = await prisma.user.create({
    data: {
      email: `owner@${slug}.dev`,
      name: `Owner ${slug}`,
      role: 'STORE_OWNER',
      storeId: store.id,
      passwordHash: await bcrypt.hash('owner12345', 10),
    },
  });
  return { store, owner, token: signToken({ sub: owner.id, role: 'STORE_OWNER', storeId: store.id }) };
}

export async function createCustomer() {
  const user = await prisma.user.create({
    data: {
      email: 'customer@test.dev',
      name: 'Customer',
      role: 'CUSTOMER',
      passwordHash: await bcrypt.hash('customer12345', 10),
    },
  });
  return { user, token: signToken({ sub: user.id, role: 'CUSTOMER', storeId: null }) };
}
```

- [ ] **Step 2: Write the failing test** — `marketplace-api/tests/auth.test.ts`

```ts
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
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd marketplace-api && npx vitest run tests/auth.test.ts`
Expected: FAIL — 404s (routes not mounted).

- [ ] **Step 4: Write minimal implementation**

`marketplace-api/src/auth/routes.ts`:

```ts
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../db.js';
import { signToken } from './jwt.js';

const router = Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
});

router.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const { email, password, name } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return res.status(409).json({ error: 'email already registered' });

  const user = await prisma.user.create({
    data: { email, name, passwordHash: await bcrypt.hash(password, 10) },
  });
  const token = signToken({ sub: user.id, role: user.role, storeId: user.storeId });
  res.status(201).json({
    token,
    user: { id: user.id, email: user.email, name: user.name, role: user.role, storeId: user.storeId },
  });
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
    return res.status(401).json({ error: 'invalid credentials' });
  }
  const token = signToken({ sub: user.id, role: user.role, storeId: user.storeId });
  res.json({
    token,
    user: { id: user.id, email: user.email, name: user.name, role: user.role, storeId: user.storeId },
  });
});

export default router;
```

Modify `marketplace-api/src/app.ts`:

```ts
import express from 'express';
import authRoutes from './auth/routes.js';

export function createApp() {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'marketplace-api' });
  });

  app.use('/auth', authRoutes);

  return app;
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd marketplace-api && npx vitest run tests/auth.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 6: Commit**

```bash
git add marketplace-api/src marketplace-api/tests
git commit -m "feat(marketplace-api): register and login with jwt"
```

---

### Task 6: Stores routes (admin CRUD, owner tenancy, store orders view)

**Files:**
- Create: `marketplace-api/src/stores/routes.ts`
- Modify: `marketplace-api/src/app.ts`
- Test: `marketplace-api/tests/stores.test.ts`

- [ ] **Step 1: Write the failing test** — `marketplace-api/tests/stores.test.ts`

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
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
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd marketplace-api && npx vitest run tests/stores.test.ts`
Expected: FAIL — 404s (routes not mounted).

- [ ] **Step 3: Write minimal implementation**

`marketplace-api/src/stores/routes.ts`:

```ts
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../auth/middleware.js';

const router = Router();

router.get('/', async (_req, res) => {
  const stores = await prisma.store.findMany({
    select: { id: true, name: true, slug: true, description: true },
  });
  res.json(stores);
});

const createSchema = z.object({
  name: z.string().min(1),
  slug: z.string().min(1),
  description: z.string().optional(),
  owner: z.object({
    email: z.string().email(),
    password: z.string().min(8),
    name: z.string().min(1),
  }),
});

router.post('/', requireAuth, requireRole('ADMIN'), async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const { name, slug, description, owner } = parsed.data;

  const store = await prisma.store.create({ data: { name, slug, description } });
  const user = await prisma.user.create({
    data: {
      email: owner.email,
      name: owner.name,
      passwordHash: await bcrypt.hash(owner.password, 10),
      role: 'STORE_OWNER',
      storeId: store.id,
    },
  });
  res.status(201).json({ store, owner: { id: user.id, email: user.email } });
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
});

router.patch('/:id', requireAuth, requireRole('ADMIN', 'STORE_OWNER'), async (req, res) => {
  if (req.user!.role === 'STORE_OWNER' && req.user!.storeId !== req.params.id) {
    return res.status(403).json({ error: 'not your store' });
  }
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const store = await prisma.store.update({ where: { id: req.params.id }, data: parsed.data });
  res.json(store);
});

router.get('/:id/orders', requireAuth, requireRole('ADMIN', 'STORE_OWNER'), async (req, res) => {
  const storeId = req.params.id;
  if (req.user!.role === 'STORE_OWNER' && req.user!.storeId !== storeId) {
    return res.status(403).json({ error: 'not your store' });
  }
  const orders = await prisma.order.findMany({
    where: { items: { some: { storeId } } },
    include: { items: { where: { storeId } } },
    orderBy: { createdAt: 'desc' },
  });
  res.json(orders);
});

export default router;
```

Modify `marketplace-api/src/app.ts` (add two lines):

```ts
import express from 'express';
import authRoutes from './auth/routes.js';
import storeRoutes from './stores/routes.js';

export function createApp() {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'marketplace-api' });
  });

  app.use('/auth', authRoutes);
  app.use('/stores', storeRoutes);

  return app;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd marketplace-api && npx vitest run tests/stores.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add marketplace-api/src marketplace-api/tests
git commit -m "feat(marketplace-api): store crud with rbac and tenant scoping"
```

---

### Task 7: Product catalog routes

**Files:**
- Create: `marketplace-api/src/products/routes.ts`
- Modify: `marketplace-api/src/app.ts`
- Test: `marketplace-api/tests/products.test.ts`

- [ ] **Step 1: Write the failing test** — `marketplace-api/tests/products.test.ts`

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { resetDb, createAdmin, createStoreWithOwner, createCustomer } from './helpers.js';

const app = createApp();

beforeEach(resetDb);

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
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd marketplace-api && npx vitest run tests/products.test.ts`
Expected: FAIL — 404s (routes not mounted).

- [ ] **Step 3: Write minimal implementation**

`marketplace-api/src/products/routes.ts`:

```ts
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../auth/middleware.js';

const router = Router();

router.get('/', async (_req, res) => {
  const products = await prisma.product.findMany({
    include: { store: { select: { id: true, name: true, slug: true } } },
  });
  res.json(products);
});

router.get('/:id', async (req, res) => {
  const product = await prisma.product.findUnique({
    where: { id: req.params.id },
    include: { store: { select: { id: true, name: true, slug: true } } },
  });
  if (!product) return res.status(404).json({ error: 'not found' });
  res.json(product);
});

const createSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  storeId: z.string().uuid().optional(),
});

router.post('/', requireAuth, requireRole('ADMIN', 'STORE_OWNER'), async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const storeId = req.user!.role === 'ADMIN' ? parsed.data.storeId : req.user!.storeId;
  if (!storeId) return res.status(400).json({ error: 'storeId required' });

  const product = await prisma.product.create({
    data: { name: parsed.data.name, description: parsed.data.description, storeId },
  });
  res.status(201).json(product);
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
});

router.patch('/:id', requireAuth, requireRole('ADMIN', 'STORE_OWNER'), async (req, res) => {
  const product = await prisma.product.findUnique({ where: { id: req.params.id } });
  if (!product) return res.status(404).json({ error: 'not found' });
  if (req.user!.role === 'STORE_OWNER' && req.user!.storeId !== product.storeId) {
    return res.status(403).json({ error: 'not your store' });
  }
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const updated = await prisma.product.update({ where: { id: req.params.id }, data: parsed.data });
  res.json(updated);
});

export default router;
```

Modify `marketplace-api/src/app.ts` (add product routes):

```ts
import express from 'express';
import authRoutes from './auth/routes.js';
import storeRoutes from './stores/routes.js';
import productRoutes from './products/routes.js';

export function createApp() {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'marketplace-api' });
  });

  app.use('/auth', authRoutes);
  app.use('/stores', storeRoutes);
  app.use('/products', productRoutes);

  return app;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd marketplace-api && npx vitest run tests/products.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add marketplace-api/src marketplace-api/tests
git commit -m "feat(marketplace-api): product catalog with tenant-scoped writes"
```

---

### Task 8: Gateway clients (pricing, inventory) with graceful degradation

**Files:**
- Create: `marketplace-api/src/clients/pricing.ts`
- Create: `marketplace-api/src/clients/inventory.ts`
- Test: `marketplace-api/tests/clients.test.ts`

- [ ] **Step 1: Write the failing test** — `marketplace-api/tests/clients.test.ts`

```ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import { getPrice } from '../src/clients/pricing.js';
import { getStock } from '../src/clients/inventory.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('pricing client', () => {
  it('returns price on 200', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ productId: 'p1', price: 9.99 }), { status: 200 }),
    ));
    expect(await getPrice('p1')).toBe(9.99);
  });

  it('returns null on non-200', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 500 })));
    expect(await getPrice('p1')).toBeNull();
  });

  it('returns null on network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));
    expect(await getPrice('p1')).toBeNull();
  });
});

describe('inventory client', () => {
  it('returns stock on 200', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ productId: 'p1', stock: 42 }), { status: 200 }),
    ));
    expect(await getStock('p1')).toBe(42);
  });

  it('returns null on network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));
    expect(await getStock('p1')).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd marketplace-api && npx vitest run tests/clients.test.ts`
Expected: FAIL — cannot find module `../src/clients/pricing.js`.

- [ ] **Step 3: Write minimal implementation**

`marketplace-api/src/clients/pricing.ts`:

```ts
import { config } from '../config.js';

export async function getPrice(productId: string): Promise<number | null> {
  try {
    const res = await fetch(`${config.pricingUrl}/price/${productId}`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { price: number };
    return body.price;
  } catch {
    return null;
  }
}
```

`marketplace-api/src/clients/inventory.ts`:

```ts
import { config } from '../config.js';

export async function getStock(productId: string): Promise<number | null> {
  try {
    const res = await fetch(`${config.inventoryUrl}/stock/${productId}`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { stock: number };
    return body.stock;
  } catch {
    return null;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd marketplace-api && npx vitest run tests/clients.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add marketplace-api/src/clients marketplace-api/tests/clients.test.ts
git commit -m "feat(marketplace-api): pricing and inventory http clients with degradation"
```

---

### Task 9: Product enrichment (price + stock) with Redis cache

**Files:**
- Create: `marketplace-api/src/redis.ts`
- Create: `marketplace-api/src/products/enrich.ts`
- Modify: `marketplace-api/src/products/routes.ts` (GET endpoints only)
- Test: `marketplace-api/tests/enrich.test.ts`

- [ ] **Step 1: Write the failing test** — `marketplace-api/tests/enrich.test.ts`

```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd marketplace-api && npx vitest run tests/enrich.test.ts`
Expected: FAIL — cannot find module `../src/redis.js`.

- [ ] **Step 3: Write minimal implementation**

`marketplace-api/src/redis.ts`:

```ts
import Redis from 'ioredis';
import { config } from './config.js';

export const redis = new Redis(config.redisUrl, { maxRetriesPerRequest: 1 });
```

`marketplace-api/src/products/enrich.ts`:

```ts
import { redis } from '../redis.js';
import { getPrice } from '../clients/pricing.js';
import { getStock } from '../clients/inventory.js';

const LIST_CACHE_KEY = 'products:enriched';
const CACHE_TTL_SECONDS = 30;

type CatalogProduct = { id: string; [key: string]: unknown };
type EnrichedProduct = CatalogProduct & { price: number | null; stock: number | null };

export async function enrichProducts(products: CatalogProduct[]): Promise<EnrichedProduct[]> {
  return Promise.all(
    products.map(async (p) => ({
      ...p,
      price: await getPrice(p.id),
      stock: await getStock(p.id),
    })),
  );
}

export async function enrichedListWithCache(
  loadProducts: () => Promise<CatalogProduct[]>,
): Promise<EnrichedProduct[]> {
  try {
    const cached = await redis.get(LIST_CACHE_KEY);
    if (cached) return JSON.parse(cached);
  } catch {
    // redis down — fall through to live load
  }

  const enriched = await enrichProducts(await loadProducts());

  try {
    await redis.set(LIST_CACHE_KEY, JSON.stringify(enriched), 'EX', CACHE_TTL_SECONDS);
  } catch {
    // redis down — serve uncached
  }
  return enriched;
}
```

Replace `marketplace-api/src/products/routes.ts` with this full version (only the imports and the two GET handlers changed; POST/PATCH are byte-identical to Task 7):

```ts
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../auth/middleware.js';
import { enrichProducts, enrichedListWithCache } from './enrich.js';

const router = Router();

router.get('/', async (_req, res) => {
  const enriched = await enrichedListWithCache(() =>
    prisma.product.findMany({
      include: { store: { select: { id: true, name: true, slug: true } } },
    }),
  );
  res.json(enriched);
});

router.get('/:id', async (req, res) => {
  const product = await prisma.product.findUnique({
    where: { id: req.params.id },
    include: { store: { select: { id: true, name: true, slug: true } } },
  });
  if (!product) return res.status(404).json({ error: 'not found' });
  const [enriched] = await enrichProducts([product]);
  res.json(enriched);
});

const createSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  storeId: z.string().uuid().optional(),
});

router.post('/', requireAuth, requireRole('ADMIN', 'STORE_OWNER'), async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
  const storeId = req.user!.role === 'ADMIN' ? parsed.data.storeId : req.user!.storeId;
  if (!storeId) return res.status(400).json({ error: 'storeId required' });

  const product = await prisma.product.create({
    data: { name: parsed.data.name, description: parsed.data.description, storeId },
  });
  res.status(201).json(product);
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
});

router.patch('/:id', requireAuth, requireRole('ADMIN', 'STORE_OWNER'), async (req, res) => {
  const product = await prisma.product.findUnique({ where: { id: req.params.id } });
  if (!product) return res.status(404).json({ error: 'not found' });
  if (req.user!.role === 'STORE_OWNER' && req.user!.storeId !== product.storeId) {
    return res.status(403).json({ error: 'not your store' });
  }
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const updated = await prisma.product.update({ where: { id: req.params.id }, data: parsed.data });
  res.json(updated);
});

export default router;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd marketplace-api && npx vitest run tests/enrich.test.ts`
Expected: PASS (3 tests). Also run `npx vitest run tests/products.test.ts` — the public list test now requires mocking or live degradation; clients are NOT mocked there so price/stock degrade to null (fetch fails fast against ports 4001/4002 with nothing listening). Expected: still PASS.

- [ ] **Step 5: Commit**

```bash
git add marketplace-api/src marketplace-api/tests
git commit -m "feat(marketplace-api): enrich products with price/stock and redis cache"
```

---

### Task 10: RabbitMQ event publisher

**Files:**
- Create: `marketplace-api/src/events/publisher.ts`
- Test: `marketplace-api/tests/publisher.test.ts`

- [ ] **Step 1: Write the failing test** — `marketplace-api/tests/publisher.test.ts`

```ts
import { describe, it, expect, vi } from 'vitest';

const { publish, assertExchange } = vi.hoisted(() => ({
  publish: vi.fn(),
  assertExchange: vi.fn(),
}));

vi.mock('amqplib', () => ({
  default: {
    connect: vi.fn().mockResolvedValue({
      createChannel: vi.fn().mockResolvedValue({ assertExchange, publish }),
    }),
  },
}));

import { publishOrderPlaced } from '../src/events/publisher.js';

describe('publishOrderPlaced', () => {
  it('publishes to marketplace exchange with order.placed routing key', async () => {
    const event = {
      orderId: 'o1',
      userId: 'u1',
      items: [{ productId: 'p1', storeId: 's1', quantity: 2, unitPrice: 9.99 }],
    };
    await publishOrderPlaced(event);

    expect(assertExchange).toHaveBeenCalledWith('marketplace', 'topic', { durable: true });
    expect(publish).toHaveBeenCalledTimes(1);
    const [exchange, routingKey, buffer, opts] = publish.mock.calls[0];
    expect(exchange).toBe('marketplace');
    expect(routingKey).toBe('order.placed');
    expect(JSON.parse(buffer.toString())).toEqual(event);
    expect(opts).toEqual({ persistent: true });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd marketplace-api && npx vitest run tests/publisher.test.ts`
Expected: FAIL — cannot find module `../src/events/publisher.js`.

- [ ] **Step 3: Write minimal implementation**

`marketplace-api/src/events/publisher.ts`:

```ts
import amqplib from 'amqplib';
import type { Channel } from 'amqplib';
import { config } from '../config.js';

const EXCHANGE = 'marketplace';

let channel: Channel | null = null;

async function getChannel(): Promise<Channel> {
  if (channel) return channel;
  const conn = await amqplib.connect(config.rabbitUrl);
  channel = await conn.createChannel();
  await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
  return channel;
}

export type OrderPlacedEvent = {
  orderId: string;
  userId: string;
  items: { productId: string; storeId: string; quantity: number; unitPrice: number }[];
};

export async function publishOrderPlaced(event: OrderPlacedEvent): Promise<void> {
  const ch = await getChannel();
  ch.publish(EXCHANGE, 'order.placed', Buffer.from(JSON.stringify(event)), {
    persistent: true,
  });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd marketplace-api && npx vitest run tests/publisher.test.ts`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add marketplace-api/src/events marketplace-api/tests/publisher.test.ts
git commit -m "feat(marketplace-api): rabbitmq order.placed publisher"
```

---

### Task 11: Orders routes (place order, list own, event publish)

**Files:**
- Create: `marketplace-api/src/orders/routes.ts`
- Modify: `marketplace-api/src/app.ts`
- Test: `marketplace-api/tests/orders.test.ts`

- [ ] **Step 1: Write the failing test** — `marketplace-api/tests/orders.test.ts`

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

vi.mock('../src/clients/pricing.js', () => ({ getPrice: vi.fn() }));
vi.mock('../src/clients/inventory.js', () => ({ getStock: vi.fn() }));
vi.mock('../src/events/publisher.js', () => ({ publishOrderPlaced: vi.fn() }));

import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { getPrice } from '../src/clients/pricing.js';
import { getStock } from '../src/clients/inventory.js';
import { publishOrderPlaced } from '../src/events/publisher.js';
import { resetDb, createStoreWithOwner, createCustomer } from './helpers.js';

const app = createApp();

beforeEach(async () => {
  await resetDb();
  vi.mocked(getPrice).mockReset();
  vi.mocked(getStock).mockReset();
  vi.mocked(publishOrderPlaced).mockReset().mockResolvedValue(undefined);
});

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd marketplace-api && npx vitest run tests/orders.test.ts`
Expected: FAIL — 404s (routes not mounted).

- [ ] **Step 3: Write minimal implementation**

`marketplace-api/src/orders/routes.ts`:

```ts
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole } from '../auth/middleware.js';
import { getPrice } from '../clients/pricing.js';
import { getStock } from '../clients/inventory.js';
import { publishOrderPlaced } from '../events/publisher.js';

const router = Router();

const placeSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().positive(),
      }),
    )
    .min(1),
});

router.post('/', requireAuth, requireRole('CUSTOMER'), async (req, res) => {
  const parsed = placeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const lines: { productId: string; storeId: string; quantity: number; unitPrice: number }[] = [];

  for (const item of parsed.data.items) {
    const product = await prisma.product.findUnique({ where: { id: item.productId } });
    if (!product) {
      return res.status(404).json({ error: `product ${item.productId} not found` });
    }
    const price = await getPrice(item.productId);
    if (price === null) {
      return res.status(503).json({ error: 'pricing-api unavailable' });
    }
    const stock = await getStock(item.productId);
    if (stock === null) {
      return res.status(503).json({ error: 'inventory-api unavailable' });
    }
    if (stock < item.quantity) {
      return res.status(409).json({ error: `insufficient stock for ${item.productId}` });
    }
    lines.push({
      productId: product.id,
      storeId: product.storeId,
      quantity: item.quantity,
      unitPrice: price,
    });
  }

  const total = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  const order = await prisma.order.create({
    data: {
      userId: req.user!.sub,
      total,
      items: { create: lines },
    },
    include: { items: true },
  });

  await publishOrderPlaced({ orderId: order.id, userId: order.userId, items: lines });
  res.status(201).json(order);
});

router.get('/', requireAuth, async (req, res) => {
  const orders = await prisma.order.findMany({
    where: { userId: req.user!.sub },
    include: { items: true },
    orderBy: { createdAt: 'desc' },
  });
  res.json(orders);
});

export default router;
```

Modify `marketplace-api/src/app.ts` (final form):

```ts
import express from 'express';
import authRoutes from './auth/routes.js';
import storeRoutes from './stores/routes.js';
import productRoutes from './products/routes.js';
import orderRoutes from './orders/routes.js';

export function createApp() {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'marketplace-api' });
  });

  app.use('/auth', authRoutes);
  app.use('/stores', storeRoutes);
  app.use('/products', productRoutes);
  app.use('/orders', orderRoutes);

  return app;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd marketplace-api && npx vitest run tests/orders.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Run full suite**

Run: `cd marketplace-api && npm test`
Expected: ALL PASS (~28 tests across 7 files).

- [ ] **Step 6: Commit**

```bash
git add marketplace-api/src marketplace-api/tests
git commit -m "feat(marketplace-api): order placement with stock check and event publish"
```

---

### Task 12: Seed script

**Files:**
- Create: `marketplace-api/src/seed.ts`

- [ ] **Step 1: Write `marketplace-api/src/seed.ts`**

```ts
import bcrypt from 'bcryptjs';
import { prisma } from './db.js';

async function main() {
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.product.deleteMany();
  await prisma.user.deleteMany();
  await prisma.store.deleteMany();

  const hash = (pw: string) => bcrypt.hash(pw, 10);

  await prisma.user.create({
    data: {
      email: 'admin@marketplace.dev',
      name: 'Platform Admin',
      role: 'ADMIN',
      passwordHash: await hash('admin12345'),
    },
  });

  const acme = await prisma.store.create({
    data: { name: 'Acme Goods', slug: 'acme', description: 'General goods' },
  });
  const bolt = await prisma.store.create({
    data: { name: 'Bolt Supplies', slug: 'bolt', description: 'Hardware and tools' },
  });

  await prisma.user.create({
    data: {
      email: 'owner@acme.dev',
      name: 'Acme Owner',
      role: 'STORE_OWNER',
      storeId: acme.id,
      passwordHash: await hash('owner12345'),
    },
  });
  await prisma.user.create({
    data: {
      email: 'owner@bolt.dev',
      name: 'Bolt Owner',
      role: 'STORE_OWNER',
      storeId: bolt.id,
      passwordHash: await hash('owner12345'),
    },
  });
  await prisma.user.create({
    data: {
      email: 'customer@marketplace.dev',
      name: 'Demo Customer',
      role: 'CUSTOMER',
      passwordHash: await hash('customer12345'),
    },
  });

  await prisma.product.createMany({
    data: [
      { storeId: acme.id, name: 'Coffee Beans 1kg', description: 'Dark roast' },
      { storeId: acme.id, name: 'Ceramic Mug', description: '350ml' },
      { storeId: acme.id, name: 'French Press', description: '1L glass' },
      { storeId: bolt.id, name: 'Cordless Drill', description: '18V' },
      { storeId: bolt.id, name: 'Screwdriver Set', description: '12 pieces' },
      { storeId: bolt.id, name: 'Tape Measure', description: '5m' },
    ],
  });

  console.log('Seeded: 1 admin, 2 store owners, 1 customer, 2 stores, 6 products');
  console.log('Logins (password): admin@marketplace.dev (admin12345),');
  console.log('owner@acme.dev / owner@bolt.dev (owner12345), customer@marketplace.dev (customer12345)');
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
```

- [ ] **Step 2: Run seed and verify**

Run: `make seed`
Expected: prints "Seeded: 1 admin, 2 store owners, 1 customer, 2 stores, 6 products".

Run: `cd marketplace-api && npx tsx -e "import { prisma } from './src/db.js'; console.log(await prisma.product.count()); await prisma.\$disconnect();"`
Expected: prints `6`.

- [ ] **Step 3: Commit**

```bash
git add marketplace-api/src/seed.ts
git commit -m "feat(marketplace-api): seed script with demo users, stores, products"
```

---

### Task 13: Dockerfile + compose service entry

**Files:**
- Create: `marketplace-api/Dockerfile`
- Create: `marketplace-api/.dockerignore`
- Modify: `docker-compose.yml`

- [ ] **Step 1: Create `marketplace-api/.dockerignore`**

```
node_modules
.env
```

- [ ] **Step 2: Create `marketplace-api/Dockerfile`**

```dockerfile
FROM node:22-alpine
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY prisma ./prisma
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src

EXPOSE 4000
CMD ["sh", "-c", "npx prisma migrate deploy && npx tsx src/server.ts"]
```

- [ ] **Step 3: Add service to `docker-compose.yml`** (append under `services:`)

```yaml
  marketplace-api:
    build: ./marketplace-api
    environment:
      DATABASE_URL: postgresql://marketplace:marketplace@postgres-marketplace:5432/marketplace
      REDIS_URL: redis://redis-marketplace:6379
      RABBITMQ_URL: amqp://guest:guest@rabbitmq:5672
      JWT_SECRET: dev-secret-change-me
      PRICING_API_URL: http://pricing-api:4002
      INVENTORY_API_URL: http://inventory-api:4001
    ports:
      - "4000:4000"
    healthcheck:
      test: ["CMD-SHELL", "wget -qO- http://localhost:4000/health || exit 1"]
      interval: 10s
      timeout: 3s
      retries: 10
    depends_on:
      postgres-marketplace:
        condition: service_healthy
      redis-marketplace:
        condition: service_healthy
      rabbitmq:
        condition: service_healthy
```

- [ ] **Step 4: Verify the container runs**

Run: `docker compose up -d --build --wait marketplace-api`
Expected: exits 0, container healthy.

Run: `curl -s http://localhost:4000/health`
Expected: `{"status":"ok","service":"marketplace-api"}`

- [ ] **Step 5: Commit**

```bash
git add marketplace-api/Dockerfile marketplace-api/.dockerignore docker-compose.yml
git commit -m "feat(marketplace-api): dockerfile and compose service"
```

---

### Task 14: Service README + root README update

**Files:**
- Create: `marketplace-api/README.md`
- Modify: `README.md`

- [ ] **Step 1: Create `marketplace-api/README.md`**

```markdown
# marketplace-api

Node.js (Express 5 + TypeScript) gateway service. Owns auth, RBAC, stores, products, orders.

**Port:** 4000 · **DB:** PostgreSQL (Prisma) · **Cache:** Redis · **Events:** RabbitMQ (publishes `order.placed`)

## Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | — | Health check |
| POST | `/auth/register` | — | Register (always CUSTOMER) |
| POST | `/auth/login` | — | Login → JWT |
| GET | `/stores` | — | List stores |
| POST | `/stores` | ADMIN | Create store + owner user |
| PATCH | `/stores/:id` | ADMIN, own STORE_OWNER | Update store |
| GET | `/stores/:id/orders` | ADMIN, own STORE_OWNER | Store's order items |
| GET | `/products` | — | List products (enriched with price/stock, cached 30s) |
| GET | `/products/:id` | — | Product detail (enriched) |
| POST | `/products` | ADMIN, STORE_OWNER | Create product (owner: own store) |
| PATCH | `/products/:id` | ADMIN, own STORE_OWNER | Update product |
| POST | `/orders` | CUSTOMER | Place order (sync stock check, publishes `order.placed`) |
| GET | `/orders` | any authenticated | Own orders |

## JWT claims

`{ sub: userId, role: ADMIN | STORE_OWNER | CUSTOMER, storeId: string | null }`

## Run

    make up                  # infra first (repo root)
    npm install
    npx prisma migrate dev   # first time
    npm run dev              # http://localhost:4000

## Test

    npm test                 # needs infra up; wipes the database

## Seed

    npm run seed             # demo users/stores/products (see console output for logins)
```

- [ ] **Step 2: Update root `README.md`** — replace the marketplace-api row's role text and add a status column note. Full updated table section:

```markdown
## Services

| Folder | Stack | Role | Port | Status |
|---|---|---|---|---|
| `marketplace-api` | Node + Express | Auth, RBAC, stores, products, orders, gateway | 4000 | ✅ plan 1 |
| `inventory-api` | Go | Stock levels | 4001 | ⏳ plan 2 |
| `pricing-api` | Rust + axum | Prices + history | 4002 | ⏳ plan 3 |
| `recommendation-api` | Python + FastAPI | Suggestions | 4003 | ⏳ plan 4 |
| `marketplace-web` | React + Vite | Storefront | 3000 | ⏳ plan 5 |
```

- [ ] **Step 3: Commit**

```bash
git add marketplace-api/README.md README.md
git commit -m "docs: marketplace-api readme and root status table"
```

---

### Task 15: Final verification

**Files:** none (verification only)

- [ ] **Step 1: Full clean run**

```bash
make down
make up
cd marketplace-api && npx prisma migrate dev && cd ..
make seed
make test
```

Expected: all containers healthy; migrations apply; seed prints summary; full test suite passes.

- [ ] **Step 2: Manual smoke test**

```bash
# login as customer
curl -s -X POST http://localhost:4000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"customer@marketplace.dev","password":"customer12345"}'
```

Expected: JSON with `token` and `user.role: "CUSTOMER"`.

```bash
curl -s http://localhost:4000/products | head -c 400
```

Expected: JSON array of 6 products, each with `price: null` and `stock: null` (specialist services arrive in plans 2–3 — degradation working as designed).

Note: run `make seed` again here if tests ran after seeding (tests wipe the DB).

- [ ] **Step 3: Commit any remaining changes and tag plan completion**

```bash
git status   # should be clean
git commit --allow-empty -m "chore: plan 1 complete — infra + marketplace-api"
```

---

## Spec coverage (plan 1 scope)

| Spec item | Task |
|---|---|
| Flat structure, naming | 1 |
| docker-compose: postgres-marketplace, redis-marketplace, rabbitmq | 1, 13 |
| Makefile up/down/seed/test | 1 |
| JWT auth, bcrypt, register=customer | 4, 5 |
| RBAC roles + middleware + 401/403 | 4, 6, 7, 11 |
| Multi-tenancy: store_id scoping, owner isolation | 6, 7 |
| Products catalog (source of truth) | 7 |
| Gateway aggregation + graceful degradation | 8, 9 |
| Redis caching | 9 |
| `order.placed` publish with store_id per item | 10, 11 |
| Sync stock check before order | 11 |
| Seed: 1 user per role, 2 stores, products | 12 |
| Dockerfile per service, compose entry | 13 |
| Service README + root README | 14 |
| Deferred to plans 2–4: inventory/pricing/recommendation DBs + consumers | — |
| Deferred to plan 5: marketplace-web | — |
```
