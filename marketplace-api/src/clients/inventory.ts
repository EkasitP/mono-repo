import { config } from '../config.js';

export async function getStock(productId: string): Promise<number | null> {
  try {
    const res = await fetch(`${config.inventoryUrl}/stock/${productId}`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { stock: number };
    return body.stock;
  } catch {
    return null;
  }
}
