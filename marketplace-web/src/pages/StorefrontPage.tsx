import { useMemo, useState } from 'react';
import { useProducts } from '../hooks/queries';
import { ProductCard } from '../components/ProductCard';
import { SkeletonCard } from '../components/Skeleton';
import { RecommendationStrip } from '../components/RecommendationStrip';
import { ChatSearch } from '../components/ChatSearch';
import { useAuth } from '../auth/AuthContext';

export function StorefrontPage() {
  const { isAuthenticated } = useAuth();
  const { data: products, isLoading, isError, error } = useProducts();

  const [store, setStore] = useState<string>('all');

  const stores = useMemo(() => {
    const map = new Map<string, string>();
    (products ?? []).forEach((p) => map.set(p.store.id, p.store.name));
    return Array.from(map, ([id, name]) => ({ id, name }));
  }, [products]);

  const filtered = useMemo(
    () => (products ?? []).filter((p) => store === 'all' || p.store.id === store),
    [products, store],
  );

  const chip = (active: boolean) =>
    `rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition ${
      active ? 'border-ink bg-ink text-white' : 'border-line-strong bg-surface text-muted hover:text-ink'
    }`;

  return (
    <div>
      {isAuthenticated && <RecommendationStrip />}

      <section className="pb-2 pt-3">
        <h1 className="max-w-[15ch] text-3xl font-bold leading-[1.05] tracking-[-0.03em] text-balance sm:text-[2.5rem]">
          Tell us what you need.
        </h1>
        <p className="mt-3 max-w-[56ch] text-pretty text-muted">
          Describe it in your own words and the assistant finds it across every store, with live
          prices and stock, ready for one cart.
        </p>
        <div className="mt-6 max-w-[720px]">
          <ChatSearch />
        </div>
      </section>

      <div className="mb-4 mt-6 flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold tracking-tight">All products</h2>
        <span className="text-[13px] text-faint">
          {products ? `${filtered.length} item${filtered.length === 1 ? '' : 's'}` : ''}
        </span>
        {stores.length > 0 && (
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" className={chip(store === 'all')} onClick={() => setStore('all')}>
              All
            </button>
            {stores.map((s) => (
              <button key={s.id} type="button" className={chip(store === s.id)} onClick={() => setStore(s.id)}>
                {s.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {isLoading && (
        <div className="grid grid-cols-1 gap-5 pb-10 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      )}
      {isError && <p className="text-danger">Failed to load products: {(error as Error).message}</p>}
      {products && products.length === 0 && <p className="text-muted">No products yet.</p>}
      {filtered.length > 0 && (
        <div className="grid grid-cols-1 gap-5 pb-10 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}
