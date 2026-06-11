import { config } from '../config.js';

export async function getPrice(productId: string): Promise<number | null> {
  try {
    const res = await fetch(`${config.pricingUrl}/price/${productId}`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { price: number };
    return body.price;
  } catch {
    return null;
  }
}
