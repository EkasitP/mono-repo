const TIMEOUT_MS = 2000;

/**
 * Fetch a single numeric field from a specialist service, degrading to null on
 * any failure (timeout, non-2xx, malformed body, network error). Shared by the
 * pricing and inventory clients so the timeout and degradation policy live in
 * one place.
 */
export async function fetchNumericField(url: string, field: string): Promise<number | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const body = (await res.json()) as Record<string, unknown>;
    return typeof body?.[field] === 'number' ? (body[field] as number) : null;
  } catch {
    return null;
  }
}
