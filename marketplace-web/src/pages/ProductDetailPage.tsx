import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useProduct, usePlaceOrder } from '../hooks/queries';
import { useAuth } from '../auth/AuthContext';
import { ApiError } from '../lib/api';

export function ProductDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const { data: product, isLoading, isError, error } = useProduct(id);
  const placeOrder = usePlaceOrder();
  const [quantity, setQuantity] = useState(1);
  const [orderError, setOrderError] = useState('');
  const [placed, setPlaced] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setOrderError('');
    setPlaced(false);
    try {
      const qty = Math.max(1, Math.floor(quantity || 1));
      await placeOrder.mutateAsync({ items: [{ productId: id, quantity: qty }] });
      setPlaced(true);
    } catch (err) {
      setOrderError(err instanceof ApiError ? err.message : 'order failed');
    }
  }

  if (isLoading) return <p className="text-gray-500">Loading…</p>;
  if (isError) return <p className="text-red-600">Failed to load: {(error as Error).message}</p>;
  if (!product) return <p className="text-gray-500">Not found.</p>;

  const canOrder = user?.role === 'CUSTOMER';
  const soldOut = product.stock === 0;
  const unpriced = product.price === null;

  return (
    <div className="max-w-xl">
      <Link to="/" className="text-sm text-blue-700 underline">
        ← Back to shop
      </Link>
      <h1 className="mt-2 text-3xl font-bold">{product.name}</h1>
      <p className="text-gray-500">{product.store.name}</p>
      {product.description && <p className="mt-3 text-gray-700">{product.description}</p>}
      <div className="mt-4 flex items-center gap-4">
        <span className="text-2xl font-bold">
          {unpriced ? 'Unavailable' : `$${product.price!.toFixed(2)}`}
        </span>
        <span className={soldOut ? 'text-red-600' : 'text-gray-500'}>
          {product.stock === null
            ? 'Stock unknown'
            : soldOut
              ? 'Out of stock'
              : `${product.stock} in stock`}
        </span>
      </div>

      {placed && (
        <p className="mt-4 rounded bg-green-100 px-3 py-2 text-green-800">Order placed!</p>
      )}

      {canOrder ? (
        <form onSubmit={onSubmit} className="mt-4 flex items-end gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Quantity</span>
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="w-24 rounded border px-3 py-2"
            />
          </label>
          <button
            type="submit"
            disabled={placeOrder.isPending || soldOut || unpriced}
            className="rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {placeOrder.isPending ? 'Placing…' : 'Place order'}
          </button>
        </form>
      ) : (
        <p className="mt-4 text-sm text-gray-500">
          {user
            ? 'Only customers can place orders.'
            : <Link to="/login" className="text-blue-700 underline">Log in to order.</Link>}
        </p>
      )}

      {orderError && <p className="mt-3 text-sm text-red-600">{orderError}</p>}
    </div>
  );
}
