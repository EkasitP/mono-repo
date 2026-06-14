import { describe, it, expect, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from './AuthContext';
import { TOKEN_KEY } from '../lib/api';
import type { User } from '../lib/types';

const user: User = {
  id: 'u1',
  email: 'c@x.dev',
  name: 'Cust',
  role: 'CUSTOMER',
  storeId: null,
};

function wrapper({ children }: { children: ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}

describe('AuthContext', () => {
  beforeEach(() => localStorage.clear());

  it('starts logged out', () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('login stores token + user and flips isAuthenticated', () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    act(() => result.current.login('tok.123', user));
    expect(result.current.user).toEqual(user);
    expect(result.current.isAuthenticated).toBe(true);
    expect(localStorage.getItem(TOKEN_KEY)).toBe('tok.123');
  });

  it('logout clears token + user', () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    act(() => result.current.login('tok.123', user));
    act(() => result.current.logout());
    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('rehydrates the user from localStorage on mount', () => {
    localStorage.setItem(TOKEN_KEY, 'tok.123');
    localStorage.setItem('mw_user', JSON.stringify(user));
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user).toEqual(user);
  });
});
