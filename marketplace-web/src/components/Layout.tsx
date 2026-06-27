import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { useCart } from '../cart/CartContext';
import { ChatWidget } from './chat';

export function Layout() {
  const { user, isAuthenticated, logout } = useAuth();
  const { count, clear } = useCart();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  function handleLogout() {
    logout();
    clear();
    queryClient.clear();
    navigate('/login');
  }

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `text-sm font-medium transition ${isActive ? 'text-ink' : 'text-muted hover:text-ink'}`;

  const initials = user?.name
    ? user.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()
    : '';

  return (
    <div className="min-h-screen bg-bg text-ink">
      <header className="relative sticky top-0 z-10 border-b border-line bg-surface/80 backdrop-blur-md backdrop-saturate-150">
        <nav aria-label="Main" className="mx-auto flex h-16 max-w-5xl items-center gap-7 px-6">
          <Link to="/" className="mr-auto flex items-center gap-2.5 text-lg font-bold tracking-tight">
            <span className="grid h-[30px] w-[30px] place-items-center rounded-[9px] bg-gradient-to-br from-accent to-[#7c73ff] text-base font-extrabold text-white">
              M
            </span>
            Marketplace
          </Link>

          {/* Cart always visible; hamburger only on mobile */}
          <Link
            to="/cart"
            className="flex items-center gap-2 rounded-control bg-ink px-3.5 py-2 text-sm font-semibold text-white"
          >
            Cart
            {count > 0 && (
              <span className="rounded-full bg-accent px-1.5 py-px text-[11px] font-bold">{count}</span>
            )}
          </Link>
          <button
            type="button"
            aria-label="Menu"
            className="sm:hidden"
            onClick={() => setMenuOpen((o) => !o)}
          >
            ☰
          </button>

          {/* Nav links + auth — rendered ONCE, styled responsively */}
          <div
            className={
              menuOpen
                ? 'absolute left-0 right-0 top-16 flex flex-col items-start gap-2 border-b border-line bg-surface p-4 shadow-card sm:static sm:flex sm:flex-row sm:items-center sm:gap-7 sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none'
                : 'hidden sm:static sm:flex sm:flex-row sm:items-center sm:gap-7 sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none'
            }
          >
            <NavLink to="/" className={linkClass} end onClick={() => setMenuOpen(false)}>
              Shop
            </NavLink>
            {isAuthenticated && (
              <NavLink to="/orders" className={linkClass} onClick={() => setMenuOpen(false)}>
                Orders
              </NavLink>
            )}
            {user?.role === 'STORE_OWNER' && (
              <NavLink to="/dashboard" className={linkClass} onClick={() => setMenuOpen(false)}>
                Dashboard
              </NavLink>
            )}
            {user?.role === 'ADMIN' && (
              <NavLink to="/admin" className={linkClass} onClick={() => setMenuOpen(false)}>
                Admin
              </NavLink>
            )}
            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => { setMenuOpen(false); handleLogout(); }}
                title="Log out"
                aria-label="Log out"
                className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[#fca5a5] to-[#f87171] text-[13px] font-bold text-white"
              >
                {initials}
              </button>
            ) : (
              <>
                <NavLink to="/login" className={linkClass} onClick={() => setMenuOpen(false)}>
                  Login
                </NavLink>
                <NavLink to="/register" className={linkClass} onClick={() => setMenuOpen(false)}>
                  Register
                </NavLink>
              </>
            )}
          </div>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8">
        <Outlet />
      </main>

      {/* Floating voice/text shopping assistant — persists across routes.
          Keyed by user so it resets (and drops its Gemini session) on login/logout. */}
      <ChatWidget key={user?.id ?? 'guest'} />
    </div>
  );
}
