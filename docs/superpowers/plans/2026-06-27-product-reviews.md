# Product Reviews Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let verified purchasers leave a 1–5 star rating + written review on a product, shown on the product page and (during search) on storefront cards.

**Architecture:** A new `reviews` module inside `marketplace-api` (gateway), same bounded context as Identity/Catalog/Ordering. Reviews live in the gateway's Postgres via Prisma. Eligibility is a gateway-local query against `Order`/`OrderItem` (no cross-service read, no events). Rating aggregates fold into the existing product enrichment. The React app gains a reviews section on the product detail page and conditional rating on cards.

**Tech Stack:** TypeScript, Express, Prisma 6.8 (Postgres), Zod, Vitest + Supertest (backend); React, @tanstack/react-query, Vitest + Testing Library (web).

## Global Constraints

- **ESM imports in `marketplace-api` use `.js` extensions** (e.g. `import { prisma } from '../db.js'`). Match this exactly.
- **Tests run against the real marketplace Postgres** via `DATABASE_URL` (the same env the existing suite uses). `prisma migrate dev` and `vitest` both read it. Run all backend commands from `marketplace-api/`.
- **`tests/helpers.ts` `resetDb()` clears all rows between tests.** Reviews must be cleared there.
- **Order status is a plain string**; the only values are `PLACED` and `CANCELLED`. Eligibility = a non-cancelled order containing the product. `PLACED` ≡ payment success (a documented simplification).
- **Web tests** stub `fetch` via `vi.stubGlobal('fetch', …)` and render via `renderWithProviders` from `../test/utils`. Web API calls go through `apiRequest` (base `/api`, bearer token from `localStorage`).
- **Roles:** `ADMIN`, `STORE_OWNER`, `CUSTOMER`. `requireAuth` / `requireRole(...roles)` live in `src/auth/middleware.ts`; `req.user` is `{ sub, role, storeId }`.
- Spec of record: `docs/superpowers/specs/2026-06-27-product-reviews-design.md`.

---

### Task 1: Review model, migration, and test reset

**Files:**
- Modify: `marketplace-api/prisma/schema.prisma` (add `Review`, back-relations on `Product` and `User`)
- Create: `marketplace-api/prisma/migrations/<generated>_add_reviews/migration.sql`
- Modify: `marketplace-api/tests/helpers.ts` (clear reviews in `resetDb`)
- Test: `marketplace-api/tests/reviews.model.test.ts`

**Interfaces:**
- Produces: a `Review` table and `prisma.review` client model with fields `id, productId, userId, rating, body, createdAt, updatedAt`; unique `(userId, productId)`; DB check `rating BETWEEN 1 AND 5`.

- [ ] **Step 1: Add the model to `schema.prisma`**

Append to `marketplace-api/prisma/schema.prisma`:

```prisma
model Review {
  id        String   @id @default(uuid())
  productId String
  product   Product  @relation(fields: [productId], references: [id], onDelete: Cascade)
  userId    String
  user      User     @relation(fields: [userId], references: [id])
  rating    Int
  body      String
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@unique([userId, productId])
  @@index([productId])
}
```

Add a back-relation line to `model Product` (after `orderItems  OrderItem[]`):

```prisma
  reviews     Review[]
```

Add a back-relation line to `model User` (after `orders       Order[]`):

```prisma
  reviews      Review[]
```

- [ ] **Step 2: Create the migration without applying, then add the CHECK constraint**

Run: `npx prisma migrate dev --create-only --name add_reviews`
Then append to the generated `marketplace-api/prisma/migrations/<ts>_add_reviews/migration.sql`:

```sql
ALTER TABLE "Review" ADD CONSTRAINT "Review_rating_range" CHECK (rating BETWEEN 1 AND 5);
```

- [ ] **Step 3: Apply the migration and regenerate the client**

Run: `npx prisma migrate dev`
Expected: migration `add_reviews` applied; `✔ Generated Prisma Client`.

- [ ] **Step 4: Clear reviews in `resetDb`**

In `marketplace-api/tests/helpers.ts`, add `prisma.review.deleteMany()` as the **first** statement in `resetDb()`:

```ts
export async function resetDb() {
  await prisma.review.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.product.deleteMany();
  await prisma.user.deleteMany();
  await prisma.store.deleteMany();
}
```

- [ ] **Step 5: Write the failing model test**

Create `marketplace-api/tests/reviews.model.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { prisma } from '../src/db.js';
import { resetDb, createCustomer, createStoreWithOwner } from './helpers.js';

async function seedProduct(slug: string) {
  const { store } = await createStoreWithOwner(slug);
  return prisma.product.create({ data: { name: `Item ${slug}`, storeId: store.id } });
}

beforeEach(async () => {
  await resetDb();
});

describe('Review model', () => {
  it('enforces one review per (user, product)', async () => {
    const { user } = await createCustomer();
    const product = await seedProduct('acme');
    await prisma.review.create({ data: { userId: user.id, productId: product.id, rating: 5, body: 'great' } });
    await expect(
      prisma.review.create({ data: { userId: user.id, productId: product.id, rating: 4, body: 'again' } }),
    ).rejects.toThrow();
  });

  it('rejects a rating outside 1..5 via the check constraint', async () => {
    const { user } = await createCustomer();
    const product = await seedProduct('acme');
    await expect(
      prisma.review.create({ data: { userId: user.id, productId: product.id, rating: 6, body: 'too high' } }),
    ).rejects.toThrow();
  });
});
```

- [ ] **Step 6: Run the test**

Run: `npx vitest run tests/reviews.model.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 7: Commit**

```bash
git add prisma/schema.prisma prisma/migrations tests/helpers.ts tests/reviews.model.test.ts
git commit -m "feat: add Review model, migration, and test reset"
```

---

### Task 2: Eligibility domain service

**Files:**
- Create: `marketplace-api/src/reviews/eligibility.ts`
- Test: `marketplace-api/tests/reviews.eligibility.test.ts`

**Interfaces:**
- Produces: `hasPurchased(userId: string, productId: string): Promise<boolean>` — true iff the user has a non-cancelled order containing the product.

- [ ] **Step 1: Write the failing test**

Create `marketplace-api/tests/reviews.eligibility.test.ts`:

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { prisma } from '../src/db.js';
import { hasPurchased } from '../src/reviews/eligibility.js';
import { resetDb, createCustomer, createStoreWithOwner } from './helpers.js';

async function seedProduct(slug: string) {
  const { store } = await createStoreWithOwner(slug);
  return prisma.product.create({ data: { name: `Item ${slug}`, storeId: store.id } });
}

async function orderFor(userId: string, product: { id: string; storeId: string }, status: string) {
  return prisma.order.create({
    data: {
      userId, status, total: '10.00',
      items: { create: [{ productId: product.id, storeId: product.storeId, quantity: 1, unitPrice: '10.00' }] },
    },
  });
}

beforeEach(async () => {
  await resetDb();
});

describe('hasPurchased', () => {
  it('is true when the user has a non-cancelled order with the product', async () => {
    const { user } = await createCustomer();
    const product = await seedProduct('acme');
    await orderFor(user.id, product, 'PLACED');
    expect(await hasPurchased(user.id, product.id)).toBe(true);
  });

  it('is false when no order exists', async () => {
    const { user } = await createCustomer();
    const product = await seedProduct('acme');
    expect(await hasPurchased(user.id, product.id)).toBe(false);
  });

  it('is false when the only order is cancelled', async () => {
    const { user } = await createCustomer();
    const product = await seedProduct('acme');
    await orderFor(user.id, product, 'CANCELLED');
    expect(await hasPurchased(user.id, product.id)).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/reviews.eligibility.test.ts`
Expected: FAIL — cannot find module `../src/reviews/eligibility.js`.

- [ ] **Step 3: Implement the service**

Create `marketplace-api/src/reviews/eligibility.ts`:

```ts
import { prisma } from '../db.js';

/**
 * A customer may review a product iff they have a non-cancelled order
 * containing it. Authoritative and synchronous — queries the gateway's own
 * Order/OrderItem tables, no cross-service read.
 */
export async function hasPurchased(userId: string, productId: string): Promise<boolean> {
  const item = await prisma.orderItem.findFirst({
    where: { productId, order: { userId, status: { not: 'CANCELLED' } } },
    select: { id: true },
  });
  return item !== null;
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run tests/reviews.eligibility.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/reviews/eligibility.ts tests/reviews.eligibility.test.ts
git commit -m "feat: add review eligibility domain service"
```

---

### Task 3: optionalAuth middleware + reviews routes (GET list, POST create)

**Files:**
- Modify: `marketplace-api/src/auth/middleware.ts` (add `optionalAuth`)
- Create: `marketplace-api/src/reviews/routes.ts`
- Modify: `marketplace-api/src/app.ts` (mount `reviewRoutes`)
- Test: `marketplace-api/tests/reviews.test.ts`

**Interfaces:**
- Consumes: `hasPurchased` (Task 2); `requireAuth`, `requireRole`, `optionalAuth`.
- Produces: a default-exported `reviewRoutes` Express `Router` handling `GET/POST /products/:id/reviews` and (Task 4) `PATCH/DELETE /reviews/:reviewId`. Review view shape: `{ id, rating, body, author, createdAt, updatedAt }`. List response shape: `{ average: number | null, count: number, reviews: ReviewView[], viewer?: { canReview: boolean, myReviewId: string | null } }`.

- [ ] **Step 1: Add `optionalAuth` to the auth middleware**

In `marketplace-api/src/auth/middleware.ts`, add after `requireAuth`:

```ts
export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    try {
      req.user = verifyToken(header.slice(7));
    } catch {
      // invalid token — proceed as anonymous
    }
  }
  next();
}
```

- [ ] **Step 2: Write the failing test**

Create `marketplace-api/tests/reviews.test.ts`:

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';

vi.mock('../src/clients/pricing.js', () => ({ getPrice: vi.fn() }));
vi.mock('../src/clients/inventory.js', () => ({ getStock: vi.fn() }));

import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { resetDb, createCustomer, createStoreWithOwner } from './helpers.js';
import { signToken } from '../src/auth/jwt.js';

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
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run tests/reviews.test.ts`
Expected: FAIL — `404` for the review routes (not mounted yet).

- [ ] **Step 4: Implement the routes**

Create `marketplace-api/src/reviews/routes.ts`:

```ts
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth, requireRole, optionalAuth } from '../auth/middleware.js';
import { hasPurchased } from './eligibility.js';

const router = Router();

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().min(1).max(2000),
});

type ReviewRow = {
  id: string; userId: string; rating: number; body: string;
  createdAt: Date; updatedAt: Date; user: { name: string };
};

function toView(r: ReviewRow) {
  return { id: r.id, rating: r.rating, body: r.body, author: r.user.name, createdAt: r.createdAt, updatedAt: r.updatedAt };
}

router.get('/products/:id/reviews', optionalAuth, async (req, res) => {
  const productId = req.params.id;
  const reviews = await prisma.review.findMany({
    where: { productId },
    include: { user: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
  });
  const count = reviews.length;
  const average = count ? reviews.reduce((s, r) => s + r.rating, 0) / count : null;

  let viewer: { canReview: boolean; myReviewId: string | null } | undefined;
  if (req.user) {
    const mine = reviews.find((r) => r.userId === req.user!.sub);
    const eligible =
      req.user.role === 'CUSTOMER' && !mine && (await hasPurchased(req.user.sub, productId));
    viewer = { canReview: eligible, myReviewId: mine?.id ?? null };
  }

  res.json({ average, count, reviews: reviews.map(toView), viewer });
});

router.post('/products/:id/reviews', requireAuth, requireRole('CUSTOMER'), async (req, res) => {
  const productId = req.params.id;
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
  if (!product) return res.status(404).json({ error: 'product not found' });

  if (!(await hasPurchased(req.user!.sub, productId))) {
    return res.status(403).json({ error: 'must purchase before reviewing' });
  }
  const existing = await prisma.review.findUnique({
    where: { userId_productId: { userId: req.user!.sub, productId } },
  });
  if (existing) return res.status(409).json({ error: 'already reviewed' });

  const review = await prisma.review.create({
    data: { productId, userId: req.user!.sub, rating: parsed.data.rating, body: parsed.data.body },
    include: { user: { select: { name: true } } },
  });
  res.status(201).json(toView(review));
});

export default router;
```

- [ ] **Step 5: Mount the router in `app.ts`**

In `marketplace-api/src/app.ts`, add the import with the others:

```ts
import reviewRoutes from './reviews/routes.js';
```

and mount it after `recommendationRoutes` (before the 404 handler):

```ts
  app.use(reviewRoutes);
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npx vitest run tests/reviews.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 7: Commit**

```bash
git add src/auth/middleware.ts src/reviews/routes.ts src/app.ts tests/reviews.test.ts
git commit -m "feat: add reviews list + create endpoints with eligibility"
```

---

### Task 4: Edit and delete a review (authorization)

**Files:**
- Modify: `marketplace-api/src/reviews/routes.ts` (add `PATCH`/`DELETE`)
- Test: `marketplace-api/tests/reviews.test.ts` (append a describe block)

**Interfaces:**
- Consumes: the `router`, `reviewSchema`, `toView` from Task 3.
- Produces: `PATCH /reviews/:reviewId` (author only) returning a review view; `DELETE /reviews/:reviewId` (author or ADMIN) returning `204`.

- [ ] **Step 1: Append the failing tests**

Add to `marketplace-api/tests/reviews.test.ts` (use the existing helpers; add imports for ADMIN/owner as needed):

```ts
import { createAdmin } from './helpers.js';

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
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/reviews.test.ts`
Expected: FAIL — `PATCH`/`DELETE` return `404` (not implemented).

- [ ] **Step 3: Implement PATCH and DELETE**

In `marketplace-api/src/reviews/routes.ts`, add before `export default router;`:

```ts
const patchSchema = reviewSchema.partial();

router.patch('/reviews/:reviewId', requireAuth, async (req, res) => {
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });

  const review = await prisma.review.findUnique({ where: { id: req.params.reviewId } });
  if (!review) return res.status(404).json({ error: 'review not found' });
  if (review.userId !== req.user!.sub) return res.status(403).json({ error: 'not your review' });

  const updated = await prisma.review.update({
    where: { id: review.id },
    data: { rating: parsed.data.rating ?? review.rating, body: parsed.data.body ?? review.body },
    include: { user: { select: { name: true } } },
  });
  res.json(toView(updated));
});

router.delete('/reviews/:reviewId', requireAuth, async (req, res) => {
  const review = await prisma.review.findUnique({ where: { id: req.params.reviewId } });
  if (!review) return res.status(404).json({ error: 'review not found' });
  const isAuthor = review.userId === req.user!.sub;
  const isAdmin = req.user!.role === 'ADMIN';
  if (!isAuthor && !isAdmin) return res.status(403).json({ error: 'forbidden' });
  await prisma.review.delete({ where: { id: review.id } });
  res.status(204).end();
});
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run tests/reviews.test.ts`
Expected: PASS (all 12 tests).

- [ ] **Step 5: Commit**

```bash
git add src/reviews/routes.ts tests/reviews.test.ts
git commit -m "feat: add review edit (author) and delete (author/admin) endpoints"
```

---

### Task 5: Rating aggregate in product enrichment

**Files:**
- Modify: `marketplace-api/src/products/enrich.ts`
- Test: `marketplace-api/tests/reviews.enrich.test.ts`

**Interfaces:**
- Consumes: `prisma.review`.
- Produces: each enriched product gains `ratingAvg: number | null` and `ratingCount: number`, served by `GET /products` and `GET /products/:id`.

- [ ] **Step 1: Write the failing test**

Create `marketplace-api/tests/reviews.enrich.test.ts`:

```ts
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/reviews.enrich.test.ts`
Expected: FAIL — `ratingAvg`/`ratingCount` are `undefined`.

- [ ] **Step 3: Implement the aggregate**

In `marketplace-api/src/products/enrich.ts`, add the import at the top:

```ts
import { prisma } from '../db.js';
```

Extend the `EnrichedProduct` type:

```ts
type EnrichedProduct = CatalogProduct & {
  price: number | null;
  stock: number | null;
  ratingAvg: number | null;
  ratingCount: number;
};
```

Add a helper and use it in `enrichProducts`:

```ts
async function ratingAggregates(
  productIds: string[],
): Promise<Map<string, { avg: number; count: number }>> {
  if (productIds.length === 0) return new Map();
  const groups = await prisma.review.groupBy({
    by: ['productId'],
    where: { productId: { in: productIds } },
    _avg: { rating: true },
    _count: { rating: true },
  });
  return new Map(groups.map((g) => [g.productId, { avg: g._avg.rating ?? 0, count: g._count.rating }]));
}

export async function enrichProducts(products: CatalogProduct[]): Promise<EnrichedProduct[]> {
  const ratings = await ratingAggregates(products.map((p) => p.id));
  return Promise.all(
    products.map(async (p) => {
      const [price, stock] = await Promise.all([getPrice(p.id), getStock(p.id)]);
      const r = ratings.get(p.id);
      return {
        ...p,
        price,
        stock,
        ratingAvg: r ? r.avg : null,
        ratingCount: r ? r.count : 0,
      };
    }),
  );
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run tests/reviews.enrich.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Run the whole backend suite (no regressions)**

Run: `npm test`
Expected: all suites PASS (existing + the new review suites).

- [ ] **Step 6: Commit**

```bash
git add src/products/enrich.ts tests/reviews.enrich.test.ts
git commit -m "feat: include rating aggregate in product enrichment"
```

---

### Task 6: Web types + review query hooks

**Files:**
- Modify: `marketplace-web/src/lib/types.ts`
- Modify: `marketplace-web/src/hooks/queries.ts`

**Interfaces:**
- Produces: `Review`, `ProductReviews` types; `Product` gains `ratingAvg`/`ratingCount`; hooks `useProductReviews(productId)`, `useCreateReview(productId)`, `useUpdateReview(productId)`, `useDeleteReview(productId)`.

- [ ] **Step 1: Extend types**

In `marketplace-web/src/lib/types.ts`, add `ratingAvg`/`ratingCount` to `Product`:

```ts
export interface Product {
  id: string;
  name: string;
  description: string | null;
  storeId: string;
  createdAt: string;
  price: number | null;
  stock: number | null;
  ratingAvg: number | null;
  ratingCount: number;
  store: StoreRef;
}
```

and append:

```ts
export interface Review {
  id: string;
  rating: number;
  body: string;
  author: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductReviews {
  average: number | null;
  count: number;
  reviews: Review[];
  viewer?: { canReview: boolean; myReviewId: string | null };
}
```

- [ ] **Step 2: Add the hooks**

In `marketplace-web/src/hooks/queries.ts`, add `ProductReviews`, `Review` to the type import, add a query key, and append the hooks:

```ts
// add to qk object:
//   productReviews: (id: string) => ['products', id, 'reviews'] as const,

export function useProductReviews(productId: string) {
  return useQuery({
    queryKey: ['products', productId, 'reviews'],
    queryFn: () => apiRequest<ProductReviews>(`/products/${productId}/reviews`),
    enabled: Boolean(productId),
  });
}

export interface ReviewInput {
  rating: number;
  body: string;
}

export function useCreateReview(productId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ReviewInput) =>
      apiRequest<Review>(`/products/${productId}/reviews`, { method: 'POST', body: input }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['products', productId, 'reviews'] });
      qc.invalidateQueries({ queryKey: ['products', productId] });
      qc.invalidateQueries({ queryKey: qk.products });
    },
  });
}

export function useUpdateReview(productId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: ReviewInput & { id: string }) =>
      apiRequest<Review>(`/reviews/${id}`, { method: 'PATCH', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['products', productId, 'reviews'] }),
  });
}

export function useDeleteReview(productId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/reviews/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['products', productId, 'reviews'] });
      qc.invalidateQueries({ queryKey: ['products', productId] });
      qc.invalidateQueries({ queryKey: qk.products });
    },
  });
}
```

Also add `Review, ProductReviews` to the existing `import type { … } from '../lib/types'` line.

- [ ] **Step 3: Type-check**

Run (from `marketplace-web/`): `npx tsc --noEmit`
Expected: no errors. (Existing test fixtures that build `Product` objects may now need `ratingAvg`/`ratingCount` — fix any flagged fixtures by adding `ratingAvg: null, ratingCount: 0`.)

- [ ] **Step 4: Commit**

```bash
git add src/lib/types.ts src/hooks/queries.ts
git commit -m "feat: add review types and query hooks (web)"
```

---

### Task 7: StarRating component

**Files:**
- Create: `marketplace-web/src/components/StarRating.tsx`
- Test: `marketplace-web/src/components/StarRating.test.tsx`

**Interfaces:**
- Produces: `StarRating({ value, count, onChange })`. Read-only when `onChange` is omitted (renders stars + optional `(count)`); interactive radiogroup when `onChange` is provided.

- [ ] **Step 1: Write the failing test**

Create `marketplace-web/src/components/StarRating.test.tsx`:

```tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StarRating } from './StarRating';

describe('StarRating', () => {
  it('renders an accessible read-only rating with count', () => {
    render(<StarRating value={4} count={3} />);
    expect(screen.getByLabelText('4.0 out of 5')).toBeInTheDocument();
    expect(screen.getByText('(3)')).toBeInTheDocument();
  });

  it('shows "No ratings" when value is null', () => {
    render(<StarRating value={null} />);
    expect(screen.getByLabelText('No ratings')).toBeInTheDocument();
  });

  it('calls onChange when a star is clicked in interactive mode', async () => {
    const onChange = vi.fn();
    render(<StarRating value={0} onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: '4 stars' }));
    expect(onChange).toHaveBeenCalledWith(4);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run (from `marketplace-web/`): `npx vitest run src/components/StarRating.test.tsx`
Expected: FAIL — cannot find `./StarRating`.

- [ ] **Step 3: Implement**

Create `marketplace-web/src/components/StarRating.tsx`:

```tsx
const STARS = [1, 2, 3, 4, 5];

interface Props {
  value: number | null;
  count?: number;
  onChange?: (value: number) => void;
}

export function StarRating({ value, count, onChange }: Props) {
  if (onChange) {
    const current = value ?? 0;
    return (
      <div role="radiogroup" aria-label="Your rating" className="inline-flex gap-0.5">
        {STARS.map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={current === s}
            aria-label={`${s} star${s > 1 ? 's' : ''}`}
            onClick={() => onChange(s)}
            className={`text-xl leading-none ${s <= current ? 'text-warn' : 'text-faint'}`}
          >
            ★
          </button>
        ))}
      </div>
    );
  }

  const rounded = value === null ? 0 : Math.round(value);
  return (
    <span className="inline-flex items-center" aria-label={value === null ? 'No ratings' : `${value.toFixed(1)} out of 5`}>
      <span aria-hidden="true">
        {STARS.map((s) => (
          <span key={s} className={s <= rounded ? 'text-warn' : 'text-faint'}>★</span>
        ))}
      </span>
      {count !== undefined && <span className="ml-1 text-[12.5px] text-muted">({count})</span>}
    </span>
  );
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run src/components/StarRating.test.tsx`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/StarRating.tsx src/components/StarRating.test.tsx
git commit -m "feat: add StarRating component"
```

---

### Task 8: Product reviews section on the detail page

**Files:**
- Create: `marketplace-web/src/components/ProductReviews.tsx`
- Modify: `marketplace-web/src/pages/ProductDetailPage.tsx` (render the section)
- Test: `marketplace-web/src/components/ProductReviews.test.tsx`

**Interfaces:**
- Consumes: `useProductReviews`, `useCreateReview`, `useUpdateReview`, `useDeleteReview` (Task 6), `StarRating` (Task 7), `useAuth`.
- Produces: `ProductReviews({ productId })` — renders the aggregate, the list, and (for an eligible viewer) a write form; for the author, edit/delete; for ADMIN, delete on any review.

- [ ] **Step 1: Write the failing test**

Create `marketplace-web/src/components/ProductReviews.test.tsx`:

```tsx
import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/utils';
import { ProductReviews } from './ProductReviews';
import type { ProductReviews as PR } from '../lib/types';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
afterEach(() => vi.unstubAllGlobals());

const data: PR = {
  average: 4, count: 1,
  reviews: [{ id: 'r1', rating: 4, body: 'Solid', author: 'Dana', createdAt: 'x', updatedAt: 'x' }],
  viewer: { canReview: true, myReviewId: null },
};

describe('ProductReviews', () => {
  it('shows the aggregate and the review list', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(data)));
    renderWithProviders(<ProductReviews productId="p1" />);
    expect(await screen.findByText('Solid')).toBeInTheDocument();
    expect(screen.getByText('Dana')).toBeInTheDocument();
  });

  it('shows the write form when the viewer can review', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(data)));
    renderWithProviders(<ProductReviews productId="p1" />);
    expect(await screen.findByRole('button', { name: /submit review/i })).toBeInTheDocument();
  });

  it('hides the write form when the viewer cannot review', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ ...data, viewer: { canReview: false, myReviewId: null } })));
    renderWithProviders(<ProductReviews productId="p1" />);
    await screen.findByText('Solid');
    expect(screen.queryByRole('button', { name: /submit review/i })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/components/ProductReviews.test.tsx`
Expected: FAIL — cannot find `./ProductReviews`.

- [ ] **Step 3: Implement the section**

Create `marketplace-web/src/components/ProductReviews.tsx`:

```tsx
import { useState } from 'react';
import { StarRating } from './StarRating';
import { useAuth } from '../auth/AuthContext';
import {
  useProductReviews, useCreateReview, useUpdateReview, useDeleteReview,
} from '../hooks/queries';

export function ProductReviews({ productId }: { productId: string }) {
  const { user } = useAuth();
  const { data, isLoading } = useProductReviews(productId);
  const create = useCreateReview(productId);
  const remove = useDeleteReview(productId);

  const [rating, setRating] = useState(5);
  const [body, setBody] = useState('');

  if (isLoading || !data) return <p className="mt-8 text-muted">Loading reviews…</p>;

  const isAdmin = user?.role === 'ADMIN';

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (body.trim().length === 0) return;
    create.mutate({ rating, body: body.trim() }, { onSuccess: () => setBody('') });
  }

  return (
    <section className="mt-10">
      <div className="flex items-center gap-3">
        <h2 className="text-xl font-bold tracking-tight">Reviews</h2>
        <StarRating value={data.average} count={data.count} />
      </div>

      {data.viewer?.canReview && (
        <form onSubmit={submit} className="mt-4 rounded-card border border-line bg-surface p-4">
          <span className="text-sm font-medium">Your rating</span>
          <div className="mt-1"><StarRating value={rating} onChange={setRating} /></div>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Share your experience…"
            maxLength={2000}
            className="mt-3 w-full rounded-control border border-line-strong px-3 py-2 text-sm"
            rows={3}
          />
          <button
            type="submit"
            disabled={create.isPending || body.trim().length === 0}
            className="mt-2 rounded-control bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            Submit review
          </button>
          {create.isError && <p className="mt-2 text-sm text-danger">{(create.error as Error).message}</p>}
        </form>
      )}

      <ul className="mt-6 flex flex-col gap-4">
        {data.reviews.length === 0 && <li className="text-muted">No reviews yet.</li>}
        {data.reviews.map((r) => {
          const mine = data.viewer?.myReviewId === r.id;
          return (
            <li key={r.id} className="rounded-card border border-line bg-surface p-4">
              <div className="flex items-center justify-between">
                <StarRating value={r.rating} />
                <span className="text-[13px] text-muted">{r.author}</span>
              </div>
              <p className="mt-2 text-sm text-ink/80">{r.body}</p>
              {(mine || isAdmin) && (
                <button
                  type="button"
                  onClick={() => remove.mutate(r.id)}
                  className="mt-2 text-[13px] text-danger hover:underline"
                >
                  Delete
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
```

(Edit-in-place reuses `useUpdateReview`; for v1 the author edits by deleting and re-submitting, so `useUpdateReview` is wired in hooks and available but the inline edit UI is out of this slice — listed in spec §11 follow-ups. Keep the import only if used; otherwise omit `useUpdateReview` from this file to avoid an unused-import lint error.)

- [ ] **Step 4: Render it on the detail page**

In `marketplace-web/src/pages/ProductDetailPage.tsx`, add the import:

```ts
import { ProductReviews } from '../components/ProductReviews';
```

and render it after the closing `</div>` of the right-hand column but inside the page — replace the final `</div>` of the component's return with:

```tsx
      </div>
      <div className="md:col-span-2">
        <ProductReviews productId={product.id} />
      </div>
    </div>
  );
```

- [ ] **Step 5: Run to verify it passes**

Run: `npx vitest run src/components/ProductReviews.test.tsx`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add src/components/ProductReviews.tsx src/components/ProductReviews.test.tsx src/pages/ProductDetailPage.tsx
git commit -m "feat: add reviews section to product detail page"
```

---

### Task 9: Conditional rating on storefront cards (search only)

**Files:**
- Modify: `marketplace-web/src/components/ProductCard.tsx` (accept `showRating`)
- Modify: `marketplace-web/src/pages/StorefrontPage.tsx` (pass `showRating` keyed on search)
- Test: `marketplace-web/src/components/ProductCard.test.tsx`

**Interfaces:**
- Consumes: `StarRating` (Task 7); `Product.ratingAvg`/`ratingCount` (Task 6).
- Produces: `ProductCard` renders the rating only when `showRating` is true; `StorefrontPage` passes `showRating={query.trim() !== ''}`.

- [ ] **Step 1: Write the failing test**

Create `marketplace-web/src/components/ProductCard.test.tsx`:

```tsx
import { describe, it, expect } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import { ProductCard } from './ProductCard';
import { CartProvider } from '../cart/CartContext';
import type { Product } from '../lib/types';

const product: Product = {
  id: 'p1', name: 'Widget', description: null, storeId: 's1', createdAt: 'x',
  price: 10, stock: 5, ratingAvg: 4, ratingCount: 2,
  store: { id: 's1', name: 'Acme', slug: 'acme' },
};

function renderCard(showRating: boolean) {
  return render(
    <MemoryRouter><CartProvider><ProductCard product={product} showRating={showRating} /></CartProvider></MemoryRouter>,
  );
}

describe('ProductCard rating', () => {
  it('shows the rating when showRating is true', () => {
    renderCard(true);
    expect(screen.getByLabelText('4.0 out of 5')).toBeInTheDocument();
  });

  it('hides the rating when showRating is false', () => {
    renderCard(false);
    expect(screen.queryByLabelText('4.0 out of 5')).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/components/ProductCard.test.tsx`
Expected: FAIL — `showRating` prop unknown / rating not rendered.

- [ ] **Step 3: Implement the prop**

In `marketplace-web/src/components/ProductCard.tsx`, add the import:

```ts
import { StarRating } from './StarRating';
```

change the signature:

```ts
export function ProductCard({ product, showRating = false }: { product: Product; showRating?: boolean }) {
```

and insert the rating just under the product name block (after the `</Link>` that closes the image+name, before the price/stock row) — add inside the lower content `div`, right after the optional description line:

```tsx
        {showRating && product.ratingCount > 0 && (
          <div className="pt-1"><StarRating value={product.ratingAvg} count={product.ratingCount} /></div>
        )}
```

- [ ] **Step 4: Pass `showRating` from the storefront**

In `marketplace-web/src/pages/StorefrontPage.tsx`, update the card render:

```tsx
          {filtered.map((p) => (
            <ProductCard key={p.id} product={p} showRating={query.trim() !== ''} />
          ))}
```

- [ ] **Step 5: Run to verify it passes**

Run: `npx vitest run src/components/ProductCard.test.tsx`
Expected: PASS (2 tests).

- [ ] **Step 6: Run the full web suite + type-check (no regressions)**

Run: `npx vitest run` then `npx tsc --noEmit`
Expected: all PASS; no type errors. (If `StorefrontPage`/`ProductCard` existing tests build `Product` fixtures, add `ratingAvg`/`ratingCount` to them.)

- [ ] **Step 7: Commit**

```bash
git add src/components/ProductCard.tsx src/components/ProductCard.test.tsx src/pages/StorefrontPage.tsx
git commit -m "feat: show product rating on storefront cards during search"
```

---

## Self-Review

**Spec coverage:**
- Eligibility (non-cancelled order) → Task 2 + enforced in Task 3 POST. ✓
- Content rating 1–5 required + body required → Task 1 (check constraint) + Task 3 (zod). ✓
- One per (user, product), editable, deletable → Task 1 (unique) + Task 4 (PATCH/DELETE). ✓
- Detail display (avg + count + list) → Task 8. ✓
- List display on search only → Task 9. ✓
- Aggregate in enrichment, cached 30s → Task 5 (cache is the existing `enrichedListWithCache`, unchanged). ✓
- Moderation (author edit/delete, ADMIN delete, STORE_OWNER barred) → Task 4. ✓
- `viewer.canReview` semantics → Task 3 GET. ✓
- Out of scope (events, recommender, pagination, inline edit UI) → not implemented. ✓

**Placeholder scan:** No TBD/TODO; every code step shows complete code; every run step shows the command + expected result.

**Type consistency:** Review view shape `{ id, rating, body, author, createdAt, updatedAt }` is identical in Task 3 (`toView`), Task 6 (`Review` type), and consumed in Tasks 8–9. `ProductReviews` response shape matches between Task 3 and Task 6. `hasPurchased` signature matches between Tasks 2 and 3. `ratingAvg`/`ratingCount` names match between Tasks 5, 6, and 9.

**One note for the implementer:** Tasks 6 and 9 may surface pre-existing `Product` test fixtures missing the two new fields — add `ratingAvg: null, ratingCount: 0` where `tsc --noEmit` flags them. This is expected fallout of widening the `Product` type, not a plan gap.
