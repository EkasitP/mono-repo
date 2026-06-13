import { config } from '../config.js';
import { fetchNumericField } from './http.js';

export function getStock(productId: string): Promise<number | null> {
  return fetchNumericField(`${config.inventoryUrl}/stock/${productId}`, 'stock');
}

/**
 * Best-effort: push initial/updated stock to inventory-api. Never throws — a
 * failure (service down, timeout) is swallowed so product creation/seeding is
 * not coupled to inventory-api availability. Returns true on a 2xx.
 */
export async function upsertStock(
  productId: string,
  storeId: string,
  quantity: number,
): Promise<boolean> {
  try {
    const res = await fetch(`${config.inventoryUrl}/stock/${productId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeId, quantity }),
      signal: AbortSignal.timeout(2000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
