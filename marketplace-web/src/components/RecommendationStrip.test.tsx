import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '../test/utils';
import { RecommendationStrip } from './RecommendationStrip';

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('RecommendationStrip', () => {
  it('renders recommendations from GET /recommendations', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse([
          { productId: 'p2', name: 'Gizmo', store: { id: 's1', name: 'Acme', slug: 'acme' }, score: 3 },
        ]),
      ),
    );
    renderWithProviders(<RecommendationStrip />);
    expect(await screen.findByText('Gizmo')).toBeInTheDocument();
    expect(screen.getByText(/you may also like/i)).toBeInTheDocument();
  });

  it('renders nothing when there are no recommendations', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse([])));
    const { container } = renderWithProviders(<RecommendationStrip />);
    // Wait a microtask for the query to resolve, then assert empty.
    await new Promise((r) => setTimeout(r, 0));
    expect(container.querySelector('section')).toBeNull();
  });
});
