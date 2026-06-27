import { useMemo, useState } from 'react';
import { useProducts } from '../hooks/queries';
import { ProductCard } from '../components/ProductCard';
import { SkeletonCard } from '../components/Skeleton';
import { RecommendationStrip } from '../components/RecommendationStrip';
import { useAuth } from '../auth/AuthContext';

export function StorefrontPage() {
  const { isAuthenticated } = useAuth();
  const { data: products, isLoading, isError, error } = useProducts();

  const [query, setQuery] = useState('');
  const [store, setStore] = useState<string>('all');

  const stores = useMemo(() => {
    const map = new Map<string, string>();
    (products ?? []).forEach((p) => map.set(p.store.id, p.store.name));
    return Array.from(map, ([id, name]) => ({ id, name }));
  }, [products]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (products ?? []).filter((p) => {
      const matchesStore = store === 'all' || p.store.id === store;
      const matchesQuery =
        q === '' || p.name.toLowerCase().includes(q) || p.store.name.toLowerCase().includes(q);
      return matchesStore && matchesQuery;
    });
  }, [products, query, store]);

  const chip = (active: boolean) =>
    `rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition ${
      active ? 'border-ink bg-ink text-white' : 'border-line-strong bg-surface text-muted hover:text-ink'
    }`;

  return (
    <div>
      {isAuthenticated && <RecommendationStrip />}

      <section className="pb-2 pt-2">
        <p className="text-xs font-bold uppercase tracking-[0.08em] text-accent">Polyglot demo storefront</p>
        <h1 className="mt-2.5 max-w-[620px] text-3xl sm:text-4xl font-bold leading-[1.05] tracking-[-0.03em]">
          Everything you need, from independent stores.
        </h1>
        <p className="mt-3 max-w-[520px] text-muted">
          Browse live inventory and pricing across every store — one cart, one checkout.
        </p>
        <div className="mt-5 max-w-[520px]">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products, stores…"
            className="w-full rounded-xl border border-line-strong bg-surface px-3.5 py-3 text-sm outline-none placeholder:text-faint focus:border-accent"
          />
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
      {products && products.length > 0 && filtered.length === 0 && (
        <p className="text-muted">No matches for your search.</p>
      )}
      {filtered.length > 0 && (
        <div className="grid grid-cols-1 gap-5 pb-10 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => (
            <ProductCard key={p.id} product={p} showRating={query.trim() !== ''} />
          ))}
        </div>
      )}
    </div>
  );
}
