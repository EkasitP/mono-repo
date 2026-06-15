import { describe, it, expect } from 'vitest';
import { productVisual } from './productVisuals';

describe('productVisual', () => {
  it('is deterministic for the same id', () => {
    const a = productVisual({ id: 'p1', name: 'Whatever' });
    const b = productVisual({ id: 'p1', name: 'Whatever' });
    expect(a).toEqual(b);
  });

  it('returns an emoji and a CSS gradient string', () => {
    const v = productVisual({ id: 'xyz', name: 'Random Thing' });
    expect(typeof v.emoji).toBe('string');
    expect(v.emoji.length).toBeGreaterThan(0);
    expect(v.gradient).toMatch(/linear-gradient/);
  });

  it('uses a keyword emoji when the name matches', () => {
    expect(productVisual({ id: '1', name: 'Coffee Beans 1kg' }).emoji).toBe('☕');
    expect(productVisual({ id: '2', name: 'Cordless Drill' }).emoji).toBe('🔩');
  });

  it('falls back to a stable default emoji for unknown names', () => {
    const v = productVisual({ id: 'same-id', name: 'Quibblefluff' });
    const w = productVisual({ id: 'same-id', name: 'Quibblefluff' });
    expect(v.emoji).toBe(w.emoji);
  });

  it('varies gradient by id across products', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => productVisual({ id, name: id }).gradient);
    expect(new Set(ids).size).toBeGreaterThan(1);
  });
});
