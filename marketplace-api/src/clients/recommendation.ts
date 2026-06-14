import { config } from '../config.js';

export type Recommendation = { productId: string; storeId: string; score: number };

/**
 * Best-effort: fetch recommendations for a user from recommendation-api.
 * Returns null on any failure (the gateway then degrades to []).
 */
export async function getRecommendations(userId: string): Promise<Recommendation[] | null> {
  try {
    const res = await fetch(`${config.recommendationUrl}/recommendations/${userId}`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as unknown;
    return Array.isArray(body) ? (body as Recommendation[]) : null;
  } catch {
    return null;
  }
}
