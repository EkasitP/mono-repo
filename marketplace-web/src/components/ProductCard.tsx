import { Link } from 'react-router-dom';
import type { Product } from '../lib/types';

export function ProductCard({ product }: { product: Product }) {
  const priceLabel = product.price === null ? 'Unavailable' : `$${product.price.toFixed(2)}`;
  const stockLabel =
    product.stock === null
      ? 'Stock unknown'
      : product.stock === 0
        ? 'Out of stock'
        : `${product.stock} in stock`;

  return (
    <Link
      to={`/products/${product.id}`}
      className="flex flex-col rounded-lg border bg-white p-4 shadow-sm transition hover:shadow-md"
    >
      <h3 className="text-lg font-semibold">{product.name}</h3>
      <p className="text-sm text-gray-500">{product.store.name}</p>
      {product.description && (
        <p className="mt-1 line-clamp-2 text-sm text-gray-600">{product.description}</p>
      )}
      <div className="mt-auto flex items-center justify-between pt-3">
        <span className={`font-bold ${product.price === null ? 'text-gray-400' : 'text-gray-900'}`}>
          {priceLabel}
        </span>
        <span className={`text-sm ${product.stock === 0 ? 'text-red-600' : 'text-gray-500'}`}>
          {stockLabel}
        </span>
      </div>
    </Link>
  );
}
