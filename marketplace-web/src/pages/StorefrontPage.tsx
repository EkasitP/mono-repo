import { useProducts } from '../hooks/queries';
import { ProductCard } from '../components/ProductCard';
import { RecommendationStrip } from '../components/RecommendationStrip';
import { useAuth } from '../auth/AuthContext';

export function StorefrontPage() {
  const { isAuthenticated } = useAuth();
  const { data: products, isLoading, isError, error } = useProducts();

  return (
    <div>
      {isAuthenticated && <RecommendationStrip />}
      <h1 className="mb-4 text-2xl font-bold">Shop</h1>
      {isLoading && <p className="text-gray-500">Loading products…</p>}
      {isError && (
        <p className="text-red-600">Failed to load products: {(error as Error).message}</p>
      )}
      {products && products.length === 0 && <p className="text-gray-500">No products yet.</p>}
      {products && products.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}
