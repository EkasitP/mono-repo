import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../cart/CartContext';
import { useAuth } from '../auth/AuthContext';
import { usePlaceOrder } from '../hooks/queries';
import { productVisual } from '../lib/productVisuals';
import { ApiError } from '../lib/api';

export function CartPage() {
  const { items, subtotal, setQty, remove, clear } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const placeOrder = usePlaceOrder();
  const [error, setError] = useState('');

  const canCheckout = user?.role === 'CUSTOMER';

  async function checkout() {
    setError('');
    try {
      await placeOrder.mutateAsync({
        items: items.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
      });
      clear();
      navigate('/orders');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'checkout failed');
    }
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <h1 className="text-2xl font-bold tracking-tight">Your cart is empty</h1>
        <p className="mt-2 text-muted">Find something you like in the shop.</p>
        <Link to="/" className="mt-4 inline-block rounded-control bg-accent px-4 py-2 font-semibold text-white hover:bg-accent-press">
          Browse products
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
      <div>
        <h1 className="mb-4 text-2xl font-bold tracking-tight">Your cart</h1>
        <ul className="flex flex-col gap-3">
          {items.map((l) => {
            const { emoji, gradient } = productVisual(l.product);
            return (
              <li key={l.product.id} className="flex items-center gap-4 rounded-card border border-line bg-surface p-3 shadow-card">
                <div className="grid h-16 w-16 shrink-0 place-items-center rounded-control text-2xl" style={{ background: gradient }}>
                  <span aria-hidden="true">{emoji}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{l.product.name}</p>
                  <p className="text-[13px] text-muted">{l.product.store.name}</p>
                  <p className="text-[13px] text-muted">
                    {l.product.price === null ? 'Unavailable' : `$${l.product.price.toFixed(2)}`} each
                  </p>
                </div>
                <input
                  type="number"
                  min={1}
                  max={l.product.stock ?? undefined}
                  aria-label={`Quantity for ${l.product.name}`}
                  value={l.quantity}
                  onChange={(e) => setQty(l.product.id, Number(e.target.value))}
                  className="w-16 rounded-control border border-line-strong px-2 py-1.5 text-sm"
                />
                <button
                  type="button"
                  onClick={() => remove(l.product.id)}
                  className="rounded-control px-2 py-1.5 text-sm text-muted hover:text-danger"
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <aside className="h-fit rounded-card border border-line bg-surface p-5 shadow-card">
        <h2 className="text-lg font-semibold">Summary</h2>
        <div className="mt-3 flex items-center justify-between border-b border-line pb-3 text-sm text-muted">
          <span>Subtotal</span>
          <span className="text-base font-bold text-ink">${subtotal.toFixed(2)}</span>
        </div>
        {canCheckout ? (
          <button
            type="button"
            onClick={checkout}
            disabled={placeOrder.isPending}
            className="mt-4 w-full rounded-control bg-accent py-2.5 font-semibold text-white hover:bg-accent-press disabled:opacity-50"
          >
            {placeOrder.isPending ? 'Placing order…' : 'Checkout'}
          </button>
        ) : (
          <p className="mt-4 text-sm text-muted">
            {user ? 'Only customers can check out.' : (
              <>
                Please <Link to="/login" className="text-accent underline">log in as a customer</Link> to check out.
              </>
            )}
          </p>
        )}
        {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      </aside>
    </div>
  );
}
