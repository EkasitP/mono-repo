import { useState, type FormEvent } from 'react';
import { useStores, useCreateStore } from '../hooks/queries';
import { ApiError } from '../lib/api';

export function AdminPage() {
  const { data: stores, isLoading: storesLoading, isError: storesError } = useStores();
  const createStore = useCreateStore();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [error, setError] = useState('');
  const [created, setCreated] = useState('');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setCreated('');
    try {
      await createStore.mutateAsync({
        name,
        slug,
        description: description || undefined,
        owner: { name: ownerName, email: ownerEmail, password: ownerPassword },
      });
      setCreated(`Store "${name}" created.`);
      setName('');
      setSlug('');
      setDescription('');
      setOwnerName('');
      setOwnerEmail('');
      setOwnerPassword('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'create failed');
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Admin · Stores</h1>

      <section className="rounded-lg border bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-lg font-semibold">Stores</h2>
        <ul className="flex flex-col gap-2">
          {storesLoading && <li className="text-gray-500">Loading…</li>}
          {storesError && <li className="text-red-600">Failed to load stores.</li>}
          {stores?.map((s) => (
            <li key={s.id} className="flex items-center justify-between border-b pb-2 text-sm">
              <span className="font-medium">{s.name}</span>
              <span className="text-gray-500">/{s.slug}</span>
            </li>
          ))}
          {stores && stores.length === 0 && <li className="text-gray-500">No stores yet.</li>}
        </ul>
      </section>

      <section className="rounded-lg border bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-lg font-semibold">Create store + owner</h2>
        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Store name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} required className="rounded border px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Slug</span>
            <input value={slug} onChange={(e) => setSlug(e.target.value)} required className="rounded border px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-sm font-medium">Description</span>
            <input value={description} onChange={(e) => setDescription(e.target.value)} className="rounded border px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Owner name</span>
            <input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} required className="rounded border px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">Owner email</span>
            <input type="email" value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} required className="rounded border px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-sm font-medium">Owner password</span>
            <input type="password" minLength={8} value={ownerPassword} onChange={(e) => setOwnerPassword(e.target.value)} required className="rounded border px-3 py-2" />
          </label>
          {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
          {created && <p className="text-sm text-green-700 sm:col-span-2">{created}</p>}
          <button
            type="submit"
            disabled={createStore.isPending}
            className="self-start rounded bg-blue-600 px-4 py-2 text-white hover:bg-blue-500 disabled:opacity-50 sm:col-span-2"
          >
            {createStore.isPending ? 'Creating…' : 'Create store'}
          </button>
        </form>
      </section>
    </div>
  );
}
