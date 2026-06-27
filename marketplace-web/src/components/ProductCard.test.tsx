import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../test/utils';
import { ProductCard } from './ProductCard';
import { useCart } from '../cart/CartContext';
import type { Product } from '../lib/types';

const base: Product = {
  id: 'p1',
  name: 'Coffee Beans 1kg',
  description: 'Dark roast',
  storeId: 's1',
  createdAt: '2026-06-14T00:00:00.000Z',
  price: 19.99,
  stock: 5,
  ratingAvg: null,
  ratingCount: 0,
  store: { id: 's1', name: 'Acme', slug: 'acme' },
};

function CartCount() {
  const { count } = useCart();
  return <div data-testid="count">{count}</div>;
}

describe('ProductCard', () => {
  it('shows name, store, price and stock', () => {
    renderWithProviders(<ProductCard product={base} />);
    expect(screen.getByText('Coffee Beans 1kg')).toBeInTheDocument();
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

  it('adds the product to the cart when "Add to cart" is clicked', async () => {
    renderWithProviders(
      <>
        <ProductCard product={base} />
        <CartCount />
      </>,
    );
    await userEvent.click(screen.getByRole('button', { name: /add to cart/i }));
    expect(screen.getByTestId('count')).toHaveTextContent('1');
  });

  it('disables Add to cart when out of stock', () => {
    renderWithProviders(<ProductCard product={{ ...base, stock: 0 }} />);
    expect(screen.getByRole('button', { name: /add to cart/i })).toBeDisabled();
  });

  it('links to the product detail page', () => {
    renderWithProviders(<ProductCard product={base} />);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/products/p1');
  });
});

describe('ProductCard rating', () => {
  it('shows the rating when showRating is true', () => {
    renderWithProviders(<ProductCard product={{ ...base, ratingAvg: 4, ratingCount: 2 }} showRating={true} />);
    expect(screen.getByLabelText('4.0 out of 5')).toBeInTheDocument();
  });

  it('hides the rating when showRating is false', () => {
    renderWithProviders(<ProductCard product={{ ...base, ratingAvg: 4, ratingCount: 2 }} showRating={false} />);
    expect(screen.queryByLabelText('4.0 out of 5')).not.toBeInTheDocument();
  });

  it('hides the rating when ratingCount is 0 even if showRating is true', () => {
    renderWithProviders(<ProductCard product={{ ...base, ratingAvg: null, ratingCount: 0 }} showRating={true} />);
    expect(screen.queryByLabelText(/out of 5/)).not.toBeInTheDocument();
  });
});
