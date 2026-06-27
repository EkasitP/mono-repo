// Shared types for the realtime voice assistant (Gemini Live over WebSocket).
// The browser talks only to the gateway; the gateway relays to Gemini and runs
// the tool executors. These types describe the gateway<->browser WS protocol and
// the structured artifacts the tools emit.

// A product the assistant surfaced — shaped so the web app can render a card and
// add it to the (client-side) cart with no extra fetch.
export type VoiceProductCard = {
  id: string;
  name: string;
  description: string | null;
  storeId: string;
  price: number | null;
  stock: number | null;
  store: { id: string; name: string; slug: string };
};

// A cart proposal from `propose_cart_items` — the UI renders an Add-to-cart button.
// Never a server-side mutation: the cart lives in the browser.
export type VoiceCartSuggestion = {
  productId: string;
  quantity: number;
};

// What a tool executor returns to the relay. `content` is always sent back to the
// model as the functionResponse; `products`/`suggestions` are side-channelled to
// the browser so cards render while the assistant is still speaking.
export type ToolResult = {
  content: Record<string, unknown>;
  products?: VoiceProductCard[];
  suggestions?: VoiceCartSuggestion[];
};

// ---- WS protocol: server (gateway) -> client (browser) ----
export type VoiceServerErrorCode =
  | 'session_limit'
  | 'gemini_not_configured'
  | 'gemini_unreachable'
  | 'gemini_error'
  | 'session_timeout';

export type VoiceServerMessage =
  | { type: 'ready' }
  | { type: 'user_transcript'; text: string; isFinal: boolean }
  | { type: 'assistant_transcript'; text: string; isFinal: boolean }
  | { type: 'turn_complete' }
  | { type: 'interrupted' }
  | { type: 'products'; items: VoiceProductCard[] }
  | { type: 'suggestions'; items: VoiceCartSuggestion[] }
  | { type: 'error'; code: VoiceServerErrorCode; message: string };

// ---- WS protocol: client (browser) -> server (gateway) ----
// Binary frames are raw PCM16 LE 16kHz mono mic audio (no JSON wrapper).
export type VoiceClientMessage =
  | { type: 'start'; locale?: string }
  | { type: 'text'; content: string }
  | { type: 'audio_end' }
  | { type: 'interrupt' }
  | { type: 'stop' };
