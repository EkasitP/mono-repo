# Product Reviews — Design Spec

Date: 2026-06-27
Status: Approved (brainstorming) — ready for implementation planning
Feature: Customer product reviews to add a buyer-trust / social-proof signal the
marketplace currently lacks.

## 1. Problem & Goal

The marketplace has **no trust or social signal anywhere**. Recommendations are
quantity-only popularity (`score = Σ quantity`); there are no ratings, reviews, or
seller reputation. Shoppers can't judge product quality before buying.

**Goal:** let verified purchasers leave a star rating + written review on a product,
surface those on the product page (and, in a comparison context, in search results),
so buyers gain a trust signal.

**Primary job:** buyer trust on the product page. Feeding reviews into the recommender
is explicitly a **separate, later scope** ("recommendation improvement") and is out of
scope here.

## 2. Scope Decisions (settled during brainstorming)

| Topic | Decision |
|---|---|
| Primary job | Buyer trust on the product page. Recommender integration out of scope. |
| Eligibility | Verified purchaser only: the customer has a **non-cancelled order** containing the product. |
| Payment assumption | The system models **no payment**. We deliberately conflate `PLACED` ≡ payment success, so "non-cancelled order placed" is the eligibility bar. This is a conscious simplification, not "verified purchase" in the Amazon sense. |
| Content | `rating` 1–5 (**required**) + `body` free text (**required**). No title. |
| Body required — why | Forward-prep for the future recommendation-improvement scope: substantive text gives that effort a real quality/sentiment signal. |
| Cardinality | **One** review per `(userId, productId)`, **editable and deletable**. |
| Detail display | `ProductDetailPage` always shows aggregate (avg + count) + the review list. |
| List display | Storefront cards show avg + count **only when the text search box is non-empty** (comparison context). Store-chip filtering does **not** trigger it. |
| Aggregate source | Computed gateway-local from the `Review` table, folded into the existing product enrichment (next to price/stock), cached 30s. Always computed; hidden until search on the frontend. |
| Moderation | Author edits/deletes own; **ADMIN** deletes any; **STORE_OWNER** cannot touch reviews on their products (conflict of interest). |

## 3. Architecture

A new **`reviews` module inside `marketplace-api`** (`src/reviews/`). Modular monolith:
same bounded context as Identity / Catalog / Ordering. **No new service, no message
events, no changes to inventory / pricing / recommendation.** The browser talks only to
the gateway, as today.

Rejected alternative — a separate reviews microservice — because the eligibility rule
depends on Order data the gateway owns; a separate context would force either a
cross-service DB read (violates the repo's "no service reads another service's DB" rule)
or an eventually-consistent eligibility read model fed by events. Reviews share invariants
with Ordering, so the boundary belongs around them, not between them.

## 4. Domain Model (DDD)

- **Subdomain:** Reviews is a *supporting* subdomain, co-located in the gateway context.
- **Aggregate root `Review`** (Entity, mutable): `id`, `productId` (reference by id),
  `userId` (reference by id), `rating`, `body`, `createdAt`, `updatedAt`. It references
  `Product` and `User` by identity — it does not embed them (they are separate aggregates).
- **Value Objects:** `Rating` (integer 1–5 — carries the range invariant), `Body`
  (non-empty text).
- **Collection invariant:** one review per `(userId, productId)` — enforced by a DB unique
  constraint (an aggregate cannot police uniqueness across its own set).
- **Eligibility domain policy:** a Customer may review a Product **iff** they have a
  non-cancelled Order containing it. Implemented as a domain service querying
  `Order` / `OrderItem` directly (same bounded context — no anti-corruption layer needed).
- **Read projection `AggregateRating`:** `{ average, count }` over a product's reviews.
- **Future seam (NOT built now):** a `ReviewSubmitted` domain event the Recommendation
  context could later consume — the same Published-Language pattern as `order.placed` /
  `order.cancelled`. Requiring a body now seeds that future signal.

### Ubiquitous language

- **Review** — a customer's rating + written opinion of a product.
- **Rating** — integer 1–5.
- **Reviewer** — a Customer who has a non-cancelled order containing the product.
- **Verified Order** — the eligibility basis (deliberately *not* "Verified Purchase",
  since there is no payment).
- **Aggregate Rating** — a product's `{ average, count }`.

## 5. Data Model (Prisma + migration)

```prisma
model Review {
  id        String   @id @default(uuid())
  productId String
  product   Product  @relation(fields: [productId], references: [id], onDelete: Cascade)
  userId    String
  user      User     @relation(fields: [userId], references: [id])
  rating    Int      // 1..5
  body      String
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@unique([userId, productId])
  @@index([productId])
}
```

- Add back-relations: `reviews Review[]` on both `Product` and `User`.
- Migration adds a DB check constraint `CHECK (rating BETWEEN 1 AND 5)` for
  defense-in-depth beyond app-level validation.

## 6. API Surface (gateway)

| Method | Path | Auth | Behaviour |
|---|---|---|---|
| `GET` | `/products/:id/reviews` | public (auth optional) | List reviews newest-first: reviewer display name, rating, body, `createdAt`, `updatedAt`. When the request is authenticated, also return `viewer: { canReview: boolean, myReviewId: string \| null }` so the frontend need not infer eligibility. `canReview` = the viewer is a `CUSTOMER`, is eligible (has a non-cancelled order containing the product), **and** has no existing review. `myReviewId` = the viewer's existing review id, or `null`. (So `canReview` and a non-null `myReviewId` are mutually exclusive.) |
| `POST` | `/products/:id/reviews` | `CUSTOMER` | Create. Body `{ rating, body }`. `201` with the review. `403` if not eligible (no non-cancelled order with the product). `409` if the customer already reviewed this product (point them to edit). |
| `PATCH` | `/reviews/:reviewId` | author only | Update `rating` and/or `body`. `403` if not the author. `404` if missing. |
| `DELETE` | `/reviews/:reviewId` | author **or** `ADMIN` | Delete. `403` for STORE_OWNER / other users. `404` if missing. |

**Eligibility query** (gateway-local, authoritative, synchronous):

```ts
prisma.orderItem.findFirst({
  where: { productId, order: { userId, status: { not: 'CANCELLED' } } },
});
```

**Routing/module note:** the `reviews` module owns these routes. The collection routes
(`GET`, `POST`) mount under `/products/:id/reviews`; the item routes (`PATCH`, `DELETE`)
mount under `/reviews/:reviewId`.

## 7. Aggregate Rating in Product Enrichment

Extend `enrichProducts` (`src/products/enrich.ts`) to add per product:

- `ratingAvg: number | null` (null when no reviews)
- `ratingCount: number`

computed gateway-local via a Prisma `groupBy` over `Review` (one grouped query for the
list, single-product for detail). This rides the **existing 30s list cache** alongside
price/stock, so a new review can take up to 30s to change a card's average — consistent
with how price/stock already behave. The aggregate is always computed; the storefront
only *renders* it during search.

## 8. Web UI (`marketplace-web`)

- **`ProductDetailPage`**: render `AggregateRating` (avg stars + count), then the reviews
  list (reviewer name, rating, body, date). Using the `viewer` block from the reviews
  endpoint:
  - eligible and no existing review → show a "Write a review" form (rating + body);
  - has an existing review → show it with **edit** and **delete** controls;
  - `ADMIN` → show a **delete** control on every review.
- **`ProductCard`**: render avg stars + count **only when** the storefront text search is
  active. `StorefrontPage` passes a `showRating` prop derived from `query.trim() !== ''`.

## 9. Validation & Errors

- `rating`: integer, 1–5 (zod) + DB check constraint.
- `body`: trimmed, non-empty, max 2000 characters (zod).
- Status codes: `400` invalid input · `401` unauthenticated · `403`
  ineligible / non-author / owner-delete attempt · `404` not found · `409` duplicate review.

## 10. Testing

- **Gateway (vitest, real DB via `resetDb`):**
  - eligibility: eligible customer can post; customer with no order → `403`; customer whose
    only order for the product is `CANCELLED` → `403`;
  - duplicate review → `409`;
  - edit/delete authorization: author can edit + delete; `ADMIN` can delete any;
    `STORE_OWNER` deleting a review on their product → `403`; non-author edit → `403`;
  - aggregate rating computed correctly in product enrichment (avg + count, null when none);
  - `GET /products/:id/reviews` list + `viewer` block (authed vs anonymous).
- **Web (vitest/RTL):** `ProductDetailPage` renders aggregate + list, gates the form by
  `viewer.canReview`, shows edit/delete for the author and delete for ADMIN; `ProductCard`
  renders rating only when `showRating` is true.
- **E2E (Playwright):** noted as a follow-up (place order → review → see it on the product
  page), not part of this slice.

## 11. Out of Scope (v1)

Recommender integration / `ReviewSubmitted` event · helpful-votes · sort / filter /
paginate reviews by rating · review photos · seller replies · reporting/flagging flow ·
store-level seller reputation · fulfillment-gated ("delivered") reviews · payment modelling.
