import { Link } from 'react-router-dom';
import type { Product } from '../lib/types';
import { productVisual } from '../lib/productVisuals';
import { useCart } from '../cart/CartContext';

export function ProductCard({ product }: { product: Product }) {
  const { add } = useCart();
  const { emoji, gradient } = productVisual(product);
  const unpriced = product.price === null;
  const soldOut = product.stock === 0;

  const priceLabel = unpriced ? 'Unavailable' : `$${product.price!.toFixed(2)}`;
  const stockLabel =
    product.stock === null
      ? 'Stock unknown'
      : soldOut
        ? 'Out of stock'
        : `${product.stock} in stock`;
  const lowStock = product.stock !== null && product.stock > 0 && product.stock <= 15;

  return (
    <div className="group flex flex-col overflow-hidden rounded-card border border-line bg-surface shadow-card transition duration-150 hover:-translate-y-[3px] hover:shadow-lift">
      <Link
        to={`/products/${product.id}`}
        className="flex flex-col rounded-t-card outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
      >
        <div
          className="relative grid aspect-[16/11] place-items-center overflow-hidden text-5xl"
          style={{ background: gradient }}
        >
          <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-ink shadow-card">
            {product.store.name}
          </span>
          <span
            aria-hidden="true"
            className="transition-transform duration-300 ease-out group-hover:scale-110"
          >
            {emoji}
          </span>
        </div>
        <div className="px-4 pt-4">
          <span className="text-[15.5px] font-semibold tracking-tight hover:text-accent">
            {product.name}
          </span>
        </div>
      </Link>
      <div className="flex flex-1 flex-col gap-1 px-4 pb-4 pt-1">
        {product.description && <p className="text-[13px] text-muted">{product.description}</p>}
        <div className="mt-auto flex items-center justify-between pt-2.5">
          <span className={`text-lg font-bold tracking-tight ${unpriced ? 'text-faint' : 'text-ink'}`}>
            {priceLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[12.5px] text-muted">
            <span
              className={`h-[7px] w-[7px] rounded-full ${soldOut ? 'bg-danger' : lowStock ? 'bg-warn' : 'bg-ok'}`}
            />
            {stockLabel}
          </span>
        </div>
        <button
          type="button"
          onClick={() => add(product)}
          disabled={soldOut || unpriced}
          className="mt-3 w-full rounded-control bg-accent-soft py-2.5 text-sm font-semibold text-accent transition hover:bg-accent hover:text-white disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-accent-soft disabled:hover:text-accent"
        >
          Add to cart
        </button>
      </div>
    </div>
  );
}
