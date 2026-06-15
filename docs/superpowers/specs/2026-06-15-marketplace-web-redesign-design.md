# marketplace-web redesign — "Modern Commerce" design spec (2026-06-15)

## Goal

Replace the plain default-Tailwind look of the existing `marketplace-web` storefront with a distinctive, production-grade **"Modern Commerce"** visual identity, and add the UX features the new look implies — a real multi-item **cart + checkout**, **search**, **store filter**, a **hero**, and **emoji-gradient product thumbnails**. No backend/gateway changes; same routes, same API contracts, same RBAC.

Approved artifacts:
- Direction approved from mockup `/tmp/pwplay/shots/mock-modern-commerce.png` (source `/tmp/pwplay/mock-storefront.html`).
- Scope approved: restyle + UX upgrades; **real multi-item cart**; functional store-filter chips, search box, hero, emoji-gradient thumbnails.

## Non-goals (out of scope)

- Real product image assets / uploads (emoji-gradient placeholders only).
- Payments, shipping, discounts, reviews, wishlists.
- Any marketplace-api / inventory / pricing / recommendation change.
- New routes beyond `/cart`. Existing flows (single-product order from detail) are **replaced** by the cart flow, not kept in parallel.
- Dark mode toggle (the storefront stays light; only the recommendations strip is dark by design).

## Design language — "Modern Commerce"

### Design tokens (single source of truth)

Implement as Tailwind v4 `@theme` custom properties in `src/index.css` so components consume semantic utility classes, not hard-coded hex. Tokens:

| Token | Value | Use |
|---|---|---|
| `--color-bg` | `#f7f7f8` (zinc-50-ish) | page background |
| `--color-surface` | `#ffffff` | cards, header |
| `--color-ink` | `#18181b` (zinc-900) | primary text, dark buttons |
| `--color-muted` | `#71717a` (zinc-500) | secondary text |
| `--color-faint` | `#a1a1aa` (zinc-400) | tertiary text, counts |
| `--color-line` | `#e4e4e7` (zinc-200) | hairlines |
| `--color-line-strong` | `#d4d4d8` (zinc-300) | inputs, chips |
| `--color-accent` | `#4f46e5` (indigo-600) | primary actions, links, active nav |
| `--color-accent-press` | `#4338ca` (indigo-700) | hover/active |
| `--color-accent-soft` | `#eef2ff` (indigo-50) | idle add-button bg, badges |
| `--color-ok` | `#16a34a` | in-stock dot |
| `--color-warn` | `#ea580c` | low-stock dot (≤ 15) |
| `--color-danger` | `#dc2626` | errors, out-of-stock |
| `--radius-card` / `--radius-control` | `16px` / `10px` | cards / controls |
| `--shadow-card` / `--shadow-lift` | per mockup | cards / hover-lift |

Type: system stack (`-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif`) — no web-font network dependency. Scale: hero `40px/1.05/-0.03em`, h1 `28–32px`, h2 `18px`, body `14–16px`, captions `12.5–13px`. Headings use tight negative letter-spacing.

Tailwind v4 note: define tokens via `@theme { --color-accent: #4f46e5; ... }` in `index.css`; this generates `bg-accent`, `text-muted`, `border-line`, etc. Keep `@import "tailwindcss";` at top. (Implementation uses the semantic names `--color-line`/`--color-line-strong`, `--radius-card`/`--radius-control`, `--shadow-card`/`--shadow-lift` — utilities `border-line`, `rounded-card`, `shadow-lift`, etc.)

### Visual primitives (reused across pages)

- **Card:** `--surface` bg, `--line` hairline, `--radius-card`, `--shadow-card`; on hover `translateY(-3px)` + `--shadow-lift`.
- **Primary button:** `--accent` bg, white text, `--radius-control`, hover `--accent-press`. Disabled = 50% opacity.
- **Soft button** (e.g. idle "Add to cart" in card): `--accent-soft` bg / `--accent` text; becomes solid accent on card hover.
- **Dark button** (header cart, logout): `--ink` bg, white text.
- **Stock pill:** dot (`--ok`, or `--warn` when stock ≤ 15) + label.
- **Store tag:** translucent white chip over the thumbnail.
- **Field:** `--line-strong` border, `--radius-control`, white bg, `--faint` placeholder.

### Brand

Wordmark "Marketplace" + a 30px rounded-square logo mark: gradient `135deg, var(--color-accent) → #7c73ff`, white "M".

## Architecture / components

All under `marketplace-web/src`. Changes are additive + restyle; existing hooks/types/api unchanged except where noted.

### New: cart

- **`cart/CartContext.tsx`** — `CartProvider` + `useCart()`. State: `items: Array<{ product: Product; quantity: number }>`. API: `add(product, qty=1)`, `setQty(productId, qty)`, `remove(productId)`, `clear()`, derived `count` (sum qty) and `subtotal` (sum price*qty, treating `null` price as 0 / non-orderable). Persist to `localStorage` key `mw_cart` (id+qty only; re-hydrate against fresh product data on load — but minimally, store the full line for demo simplicity). Cart is cleared on logout (wire into `Layout` logout, alongside the existing `queryClient.clear()`).
- **`pages/CartPage.tsx`** (route `/cart`, any visitor can view; checkout requires CUSTOMER) — line items (thumbnail, name, store, unit price, qty stepper, remove), subtotal, "Checkout" button. Checkout calls existing `usePlaceOrder()` with `{ items: cart.items.map(i => ({ productId: i.product.id, quantity: i.quantity })) }`, then `clear()` + navigate to `/orders` (or show success). Non-CUSTOMER (or anonymous) sees a "log in as a customer to check out" prompt. Empty cart = empty state with a "Browse products" link.
- **Header cart indicator** in `Layout`: a dark "Cart" button with an accent count pill (hidden/0-state styled); links to `/cart`.

### Restyle (no logic change unless noted)

- **`components/Layout.tsx`** — new header: sticky, blurred white, brand mark, role-aware nav (Shop / Orders / Dashboard / Admin per role — unchanged logic), cart button, avatar (initials from user name; hidden when logged out), logout as dark button. Add `<CartProvider>` to the provider stack in `main.tsx` (inside `AuthProvider`, around `BrowserRouter`) and clear cart on logout.
- **`components/ProductCard.tsx`** — restyled card with thumbnail (emoji-gradient), store tag, name, optional desc, price, stock pill, and an **"Add to cart"** soft button (calls `useCart().add(product)`; disabled when `price === null` or `stock === 0`). Clicking the card body (not the button) still navigates to detail.
- **`pages/StorefrontPage.tsx`** — hero (eyebrow + heading + functional search), recommendations strip (restyled dark band, authed only — unchanged data), filter/search bar (store chips + result count), responsive grid. **Search + filter are client-side** over the already-fetched `useProducts()` list (no API change): filter by selected store chip and case-insensitive name/store match. Loading = skeleton cards; empty/error polished.
- **`pages/ProductDetailPage.tsx`** — restyled; the order form becomes **"Add to cart"** (qty + add) for CUSTOMERs, plus a "Go to cart" affordance; anonymous/non-customer messaging preserved. (Direct single-order flow removed in favor of cart checkout.)
- **`pages/OrdersPage.tsx`**, **`OwnerDashboardPage.tsx`**, **`AdminPage.tsx`**, **`LoginPage.tsx`**, **`RegisterPage.tsx`** — restyle to the token system (cards, fields, buttons, headings). No logic change. Auth pages get a centered card treatment.
- **`components/RecommendationStrip.tsx`** — restyle to the dark indigo band from the mockup; data/logic unchanged.

### New helper

- **`lib/productVisuals.ts`** — deterministic `productVisual(product) → { emoji, gradient }` mapping by hashing `product.id` (or keyword match on name) into a fixed palette of gradient pairs + a default emoji set, so thumbnails are stable per product without assets. Pure function, unit-tested.

## Data flow

Unchanged backend. New client-only state is the cart (Context + localStorage). Checkout is the only cart→server interaction and reuses `POST /orders` via the existing `usePlaceOrder` mutation (already invalidates orders/products/recommendations/stores). Search/filter operate on in-memory `useProducts()` data.

## States & polish

- **Loading:** skeleton product cards (animated shimmer via a token) on the storefront; spinners/disabled buttons on mutations.
- **Empty:** storefront "no products / no matches", cart empty, orders empty — each a centered muted message + action link.
- **Error:** query errors render a `--danger` inline message (existing pattern, restyled).
- **Feedback:** adding to cart bumps the header count (visual confirm); checkout success → navigate to `/orders` with a success banner (reuse existing banner pattern). A lightweight toast is optional, not required.
- **Low stock:** dot turns `--warn` at stock ≤ 15.

## Testing (Vitest + Testing Library)

Keep the existing 47 tests green (restyle must not break behavioral assertions — note some assert button text "Place order"; those tests update to the new "Add to cart"/checkout flow). New/changed tests:
- `lib/productVisuals.test.ts` — deterministic + stable mapping; handles unknown names.
- `cart/CartContext.test.tsx` — add/increment, setQty, remove, clear, count/subtotal, localStorage persist + rehydrate, cleared on logout.
- `pages/CartPage.test.tsx` — renders line items + subtotal; checkout POSTs the combined items array and clears + navigates; CUSTOMER-gated; empty state.
- `components/ProductCard.test.tsx` — "Add to cart" adds to cart; disabled when price null / stock 0; card links to detail.
- `pages/StorefrontPage.test.tsx` — search filters by name; store chip filters; "no matches" empty state; (existing grid/empty/error tests retained).
- `pages/ProductDetailPage.test.tsx` — add-to-cart flow replaces place-order; role/anon messaging retained.
- `components/Layout.test.tsx` — cart indicator shows count; logout clears cart (+ existing nav/role/logout tests).

All tests use stubbed `fetch`; no real backend. `npm run build` (`tsc -b` + vite) must stay clean (watch `noUnusedLocals`, and remember `tsconfig.node.json` includes `vitest-shim.d.ts`).

## Container / ports

No change. Host **3001** → container 3000 stays (open-webui owns 3000). The redesign is static-asset + client only; the existing Dockerfile/nginx/compose are unaffected. Re-verify the container after build (host 3001) as before.

## Rollout / verification

- Branch `feat/web-redesign-modern-commerce`. Subagent-driven TDD, atomic commits.
- Final: `npm test` green, `npm run build` clean, container rebuilt + verified healthy on 3001, Playwright re-shoot of the live pages to confirm the look matches the mockup. Merge to `main` locally (no remote).

## Self-review notes

- Placeholder scan: none — tokens, files, and test list are concrete.
- Consistency: cart replaces the single-product order path everywhere (ProductDetail + ProductCard both feed the cart; checkout is the only order POST). Tests that asserted "Place order" are explicitly updated.
- Scope: single implementation plan; cohesive (one app, one design system). No decomposition needed.
- Ambiguity: cart persistence chosen as localStorage of full line items (demo-simple) rather than id+refetch; low-stock threshold fixed at ≤ 15; search is name+store substring. All made explicit above.
