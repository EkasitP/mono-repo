import type { Product, StoreRef } from '../lib/types';

// A product the assistant surfaced over the voice WS. Shaped to map cleanly onto
// the storefront `Product` so it can be added to the cart with no extra fetch.
export interface VoiceProductCard {
  id: string;
  name: string;
  description: string | null;
  storeId: string;
  price: number | null;
  stock: number | null;
  store: StoreRef;
}

export interface VoiceCartSuggestion {
  productId: string;
  quantity: number;
}

export type ChatRole = 'user' | 'assistant';

// One transcript bubble. Text accumulates from streaming transcripts; `final` flips
// when the turn ends, `interrupted` when the assistant was barged-in.
export interface ChatTurn {
  id: string;
  role: ChatRole;
  text: string;
  final: boolean;
  interrupted?: boolean;
}

export type VoiceStatus = 'idle' | 'connecting' | 'connected' | 'error';

// ---- WS protocol: gateway -> browser (mirrors marketplace-api/src/voice/types.ts) ----
export type VoiceServerMessage =
  | { type: 'ready' }
  | { type: 'user_transcript'; text: string; isFinal: boolean }
  | { type: 'assistant_transcript'; text: string; isFinal: boolean }
  | { type: 'turn_complete' }
  | { type: 'interrupted' }
  | { type: 'products'; items: VoiceProductCard[] }
  | { type: 'suggestions'; items: VoiceCartSuggestion[] }
  | { type: 'error'; code: string; message: string };

// Adapt a voice product card to the storefront Product shape used by the cart.
// `createdAt` is unused by cart math, so a placeholder is safe.
export function cardToProduct(card: VoiceProductCard): Product {
  return {
    id: card.id,
    name: card.name,
    description: card.description,
    storeId: card.storeId,
    createdAt: '',
    price: card.price,
    stock: card.stock,
    store: card.store,
  };
}
