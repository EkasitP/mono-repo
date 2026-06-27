import { GoogleGenAI, Type } from '@google/genai';
import { config } from '../config.js';

// Compact view of a catalog product handed to the model as grounding context.
// We deliberately send only what the model needs to reason about intent
// (name/description/store/price/stock) — never internal ids beyond the one it
// must echo back to identify a match.
export type CatalogItem = {
  id: string;
  name: string;
  description: string | null;
  store: string;
  price: number | null;
  stock: number | null;
};

export type ChatSearchResult = { reply: string; productIds: string[] };

// Single client, created once. Null when no key is configured so the route can
// degrade to a 503 instead of constructing a doomed request.
const ai = config.geminiApiKey ? new GoogleGenAI({ apiKey: config.geminiApiKey }) : null;

const SYSTEM_INSTRUCTION = `You are a warm, concise shopping assistant for a multi-store marketplace.
You receive a JSON catalog of products and a shopper message. Choose the catalog products that
best match the shopper's intent — budget, category, use case, store, occasion, in-stock, etc.

Rules:
- Only return ids that appear in the catalog. Never invent products or ids.
- Order productIds best match first; return at most 8.
- Treat price as USD and stock as units available. Prefer in-stock items when the shopper implies buying now.
- If nothing fits, return an empty productIds array and say so kindly.
- "reply" is one or two short, friendly sentences. Do not dump ids or restate the whole list.`;

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: { type: Type.STRING },
    productIds: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ['reply', 'productIds'],
  propertyOrdering: ['reply', 'productIds'],
} as const;

/**
 * Ask Gemini to pick catalog matches for a natural-language shopper message.
 * Returns the model's short reply plus the ids it selected (already shape-guarded).
 * Throws on any failure — the caller maps that to a 503 with the service name.
 */
export async function chatSearch(message: string, catalog: CatalogItem[]): Promise<ChatSearchResult> {
  if (!ai) throw new Error('gemini not configured');

  const res = await ai.models.generateContent({
    model: config.geminiModel,
    contents: `Catalog (JSON):\n${JSON.stringify(catalog)}\n\nShopper message: ${message}`,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
      temperature: 0.3,
    },
  });

  const parsed = JSON.parse(res.text ?? '{}') as Partial<ChatSearchResult>;
  return {
    reply: typeof parsed.reply === 'string' ? parsed.reply : '',
    productIds: Array.isArray(parsed.productIds)
      ? parsed.productIds.filter((id): id is string => typeof id === 'string')
      : [],
  };
}
