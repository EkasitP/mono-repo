import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useProduct } from '../hooks/queries';
import { useCart } from '../cart/CartContext';
import { productVisual } from '../lib/productVisuals';
import { ProductReviews } from '../components/ProductReviews';

export function ProductDetailPage() {
  const { id = '' } = useParams();
  const { data: product, isLoading, isError, error } = useProduct(id);
  const { add } = useCart();
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(false), 2000);
    return () => clearTimeout(timer);
  }, [added]);

  if (isLoading) return <p className="text-muted">Loading…</p>;
  if (isError) return <p className="text-danger">Failed to load: {(error as Error).message}</p>;
  if (!product) return <p className="text-muted">Not found.</p>;

  const unpriced = product.price === null;
  const soldOut = product.stock === 0;
  const { emoji, gradient } = productVisual(product);

  function addToCart() {
    add(product!, Math.max(1, Math.floor(quantity || 1)));
    setAdded(true);
  }

  return (
    <div className="grid gap-8 md:grid-cols-2">
      <div className="grid aspect-square place-items-center rounded-card text-8xl shadow-card" style={{ background: gradient }}>
        <span aria-hidden="true">{emoji}</span>
      </div>
      <div>
        <Link to="/" className="text-sm text-accent hover:underline">← Back to shop</Link>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">{product.name}</h1>
        <p className="text-muted">{product.store.name}</p>
        {product.description && <p className="mt-3 text-ink/80">{product.description}</p>}
        <div className="mt-4 flex items-center gap-4">
          <span className="text-2xl font-bold tracking-tight">
            {unpriced ? 'Unavailable' : `$${product.price!.toFixed(2)}`}
          </span>
          <span className={soldOut ? 'text-danger' : 'text-muted'}>
            {product.stock === null ? 'Stock unknown' : soldOut ? 'Out of stock' : `${product.stock} in stock`}
          </span>
        </div>

        {added && (
          <p className="mt-4 rounded-control bg-accent-soft px-3 py-2 text-sm text-accent">
            Added to cart. <Link to="/cart" className="font-semibold underline">View cart</Link>
          </p>
        )}

        <div className="mt-4 flex items-end gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Quantity</span>
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
              className="w-24 rounded-control border border-line-strong px-3 py-2"
            />
          </label>
          <button
            type="button"
            onClick={addToCart}
            disabled={soldOut || unpriced}
            className="rounded-control bg-accent px-5 py-2.5 font-semibold text-white hover:bg-accent-press disabled:opacity-50"
          >
            Add to cart
          </button>
        </div>
      </div>
      <div className="md:col-span-2">
        <ProductReviews productId={product.id} />
      </div>
    </div>
  );
}
