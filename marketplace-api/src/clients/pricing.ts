import { config } from '../config.js';

const TIMEOUT_MS = 2000;

export async function getPrice(productId: string): Promise<number | null> {
  try {
    const res = await fetch(`${config.pricingUrl}/price/${productId}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { price?: unknown };
    return typeof body?.price === 'number' ? body.price : null;
  } catch {
    return null;
  }
}
