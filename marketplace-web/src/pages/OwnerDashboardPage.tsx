import { useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useProducts, useStoreOrders, useCreateProduct } from '../hooks/queries';
import { ApiError } from '../lib/api';

export function OwnerDashboardPage() {
  const { user } = useAuth();
  const storeId = user?.storeId ?? '';
  const { data: allProducts } = useProducts();
  const { data: storeOrders } = useStoreOrders(storeId);
  const createProduct = useCreateProduct();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  const myProducts = useMemo(
    () => (allProducts ?? []).filter((p) => p.storeId === storeId),
    [allProducts, storeId],
  );

  async function onAdd(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await createProduct.mutateAsync({ name, description: description || undefined });
      setName('');
      setDescription('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'create failed');
    }
  }

  const card = 'rounded-card border border-line bg-surface p-5 shadow-card';
  const field = 'rounded-control border border-line-strong px-3 py-2';

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold tracking-tight">Store dashboard</h1>

      <section className={card}>
        <h2 className="mb-2 text-lg font-semibold">
          Orders: {storeOrders ? `${storeOrders.length} order${storeOrders.length === 1 ? '' : 's'}` : '…'}
        </h2>
        <p className="text-sm text-muted">Orders containing items from your store.</p>
      </section>

      <section className={card}>
        <h2 className="mb-1 text-lg font-semibold">Your products</h2>
        <p className="mb-3 text-xs text-faint">
          Price and stock are read-only here (managed by the pricing/inventory services).
        </p>
        <ul className="flex flex-col gap-2">
          {myProducts.map((p) => (
            <li key={p.id} className="flex items-center justify-between border-b border-line pb-2 text-sm">
              <span className="font-medium">{p.name}</span>
              <span className="text-muted">
                {p.price === null ? 'Unavailable' : `$${p.price.toFixed(2)}`} · {p.stock === null ? '?' : p.stock} in stock
              </span>
            </li>
          ))}
          {myProducts.length === 0 && <li className="text-muted">No products yet.</li>}
        </ul>
      </section>

      <section className={card}>
        <h2 className="mb-3 text-lg font-semibold">Add a product</h2>
        <form onSubmit={onAdd} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">New product name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required className={field} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Description</span>
            <input value={description} onChange={(e) => setDescription(e.target.value)} className={field} />
          </label>
          {error && <p className="text-sm text-danger">{error}</p>}
          <button
            type="submit"
            disabled={createProduct.isPending}
            className="self-start rounded-control bg-accent px-4 py-2 font-semibold text-white hover:bg-accent-press disabled:opacity-50"
          >
            {createProduct.isPending ? 'Adding…' : 'Add product'}
          </button>
        </form>
        <p className="mt-2 text-xs text-faint">New products start at stock 100, price $9.99.</p>
      </section>
    </div>
  );
}
