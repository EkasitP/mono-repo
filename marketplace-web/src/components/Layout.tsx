import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { useCart } from '../cart/CartContext';

export function Layout() {
  const { user, isAuthenticated, logout } = useAuth();
  const { count, clear } = useCart();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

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
      <header className="sticky top-0 z-10 border-b border-line bg-surface/80 backdrop-blur-md backdrop-saturate-150">
        <nav aria-label="Main" className="mx-auto flex h-16 max-w-5xl items-center gap-7 px-6">
          <Link to="/" className="mr-auto flex items-center gap-2.5 text-lg font-bold tracking-tight">
            <span className="grid h-[30px] w-[30px] place-items-center rounded-[9px] bg-gradient-to-br from-accent to-[#7c73ff] text-base font-extrabold text-white">
              M
            </span>
            Marketplace
          </Link>
          <NavLink to="/" className={linkClass} end>
            Shop
          </NavLink>
          {isAuthenticated && (
            <NavLink to="/orders" className={linkClass}>
              Orders
            </NavLink>
          )}
          {user?.role === 'STORE_OWNER' && (
            <NavLink to="/dashboard" className={linkClass}>
              Dashboard
            </NavLink>
          )}
          {user?.role === 'ADMIN' && (
            <NavLink to="/admin" className={linkClass}>
              Admin
            </NavLink>
          )}
          <Link
            to="/cart"
            className="flex items-center gap-2 rounded-control bg-ink px-3.5 py-2 text-sm font-semibold text-white"
          >
            Cart
            {count > 0 && (
              <span className="rounded-full bg-accent px-1.5 py-px text-[11px] font-bold">{count}</span>
            )}
          </Link>
          {isAuthenticated ? (
            <button
              type="button"
              onClick={handleLogout}
              title="Log out"
              aria-label="Log out"
              className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[#fca5a5] to-[#f87171] text-[13px] font-bold text-white"
            >
              {initials}
            </button>
          ) : (
            <>
              <NavLink to="/login" className={linkClass}>
                Login
              </NavLink>
              <NavLink to="/register" className={linkClass}>
                Register
              </NavLink>
            </>
          )}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}
