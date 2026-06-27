import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/utils';
import { ProductReviews } from './ProductReviews';
import type { ProductReviews as PR } from '../lib/types';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
afterEach(() => vi.unstubAllGlobals());

const data: PR = {
  average: 4, count: 1,
  reviews: [{ id: 'r1', rating: 4, body: 'Solid', author: 'Dana', createdAt: 'x', updatedAt: 'x' }],
  viewer: { canReview: true, myReviewId: null },
};

describe('ProductReviews', () => {
  it('shows the aggregate and the review list', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(data)));
    renderWithProviders(<ProductReviews productId="p1" />);
    expect(await screen.findByText('Solid')).toBeInTheDocument();
    expect(screen.getByText('Dana')).toBeInTheDocument();
  });

  it('shows the write form when the viewer can review', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(data)));
    renderWithProviders(<ProductReviews productId="p1" />);
    expect(await screen.findByRole('button', { name: /submit review/i })).toBeInTheDocument();
  });

  it('hides the write form when the viewer cannot review', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ ...data, viewer: { canReview: false, myReviewId: null } })));
    renderWithProviders(<ProductReviews productId="p1" />);
    await screen.findByText('Solid');
    expect(screen.queryByRole('button', { name: /submit review/i })).not.toBeInTheDocument();
  });
});
