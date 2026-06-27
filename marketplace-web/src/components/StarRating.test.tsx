import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StarRating } from './StarRating';

describe('StarRating', () => {
  it('renders an accessible read-only rating with count', () => {
    render(<StarRating value={4} count={3} />);
    expect(screen.getByLabelText('4.0 out of 5')).toBeInTheDocument();
    expect(screen.getByText('(3)')).toBeInTheDocument();
  });

  it('shows "No ratings" when value is null', () => {
    render(<StarRating value={null} />);
    expect(screen.getByLabelText('No ratings')).toBeInTheDocument();
  });

  it('calls onChange when a star is clicked in interactive mode', async () => {
    const onChange = vi.fn();
    render(<StarRating value={0} onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: '4 stars' }));
    expect(onChange).toHaveBeenCalledWith(4);
  });
});
