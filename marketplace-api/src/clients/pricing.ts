import { config } from '../config.js';
import { fetchNumericField } from './http.js';

export function getPrice(productId: string): Promise<number | null> {
  return fetchNumericField(`${config.pricingUrl}/price/${productId}`, 'price');
}

/**
 * Best-effort: push a price to pricing-api. Never throws — a failure (service
 * down, timeout) is swallowed so product creation/seeding is not coupled to
 * pricing-api availability. Returns true on a 2xx.
 */
export async function upsertPrice(
  productId: string,
  storeId: string,
  price: number,
): Promise<boolean> {
  try {
    const res = await fetch(`${config.pricingUrl}/price/${productId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ store_id: storeId, price }),
      signal: AbortSignal.timeout(2000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
