import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useRegister } from '../hooks/queries';
import { ApiError } from '../lib/api';

export function RegisterPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const mutation = useRegister();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const res = await mutation.mutateAsync({ name, email, password });
      login(res.token, res.user);
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'registration failed');
    }
  }

  const field = 'rounded-control border border-line-strong px-3 py-2';

  return (
    <div className="mx-auto mt-8 max-w-sm rounded-card border border-line bg-surface p-6 shadow-card">
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Create account</h1>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Name</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} required className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">Password</span>
          <input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required className={field} />
        </label>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button
          type="submit"
          disabled={mutation.isPending}
          className="rounded-control bg-accent px-3 py-2 font-semibold text-white hover:bg-accent-press disabled:opacity-50"
        >
          {mutation.isPending ? 'Creating…' : 'Create account'}
        </button>
      </form>
      <p className="mt-4 text-sm text-muted">
        Have an account?{' '}
        <Link to="/login" className="text-accent underline">Log in</Link>
      </p>
    </div>
  );
}
