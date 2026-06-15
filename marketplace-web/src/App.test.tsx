import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from './test/utils';
import App from './App';
describe('App routing', () => {
  it('renders the storefront at /', () => {
    renderWithProviders(<App />, { route: '/' });
    // Storefront stub renders nothing yet; assert the nav brand from Layout.
    expect(screen.getByRole('link', { name: /^marketplace$/i })).toBeInTheDocument();
  });
});
