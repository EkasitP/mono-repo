import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/utils';
import { ProductCard } from './ProductCard';
import type { Product } from '../lib/types';

const base: Product = {
  id: 'p1',
  name: 'Widget',
  description: 'A widget',
  storeId: 's1',
  createdAt: '2026-06-14T00:00:00.000Z',
  price: 19.99,
  stock: 5,
  store: { id: 's1', name: 'Acme', slug: 'acme' },
};

describe('ProductCard', () => {
  it('shows name, store, price and stock', () => {
    renderWithProviders(<ProductCard product={base} />);
    expect(screen.getByText('Widget')).toBeInTheDocument();
    expect(screen.getByText('Acme')).toBeInTheDocument();
    expect(screen.getByText(/\$19\.99/)).toBeInTheDocument();
    expect(screen.getByText(/5 in stock/i)).toBeInTheDocument();
  });

  it('shows "Unavailable" when price is null', () => {
    renderWithProviders(<ProductCard product={{ ...base, price: null }} />);
    expect(screen.getByText(/unavailable/i)).toBeInTheDocument();
  });

  it('shows "Out of stock" when stock is 0', () => {
    renderWithProviders(<ProductCard product={{ ...base, stock: 0 }} />);
    expect(screen.getByText(/out of stock/i)).toBeInTheDocument();
  });

  it('shows "Stock unknown" when stock is null', () => {
    renderWithProviders(<ProductCard product={{ ...base, stock: null }} />);
    expect(screen.getByText(/stock unknown/i)).toBeInTheDocument();
  });
});
