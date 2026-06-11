import { config } from '../config.js';

const TIMEOUT_MS = 2000;

export async function getStock(productId: string): Promise<number | null> {
  try {
    const res = await fetch(`${config.inventoryUrl}/stock/${productId}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { stock?: unknown };
    return typeof body?.stock === 'number' ? body.stock : null;
  } catch {
    return null;
  }
}
