export interface ProductVisual {
  emoji: string;
  gradient: string;
}

// Soft two-stop gradients (light → mid) keyed by index.
const GRADIENTS = [
  'linear-gradient(135deg, #fde68a, #fbbf24)',
  'linear-gradient(135deg, #bfdbfe, #60a5fa)',
  'linear-gradient(135deg, #ddd6fe, #a78bfa)',
  'linear-gradient(135deg, #fecaca, #f87171)',
  'linear-gradient(135deg, #bbf7d0, #4ade80)',
  'linear-gradient(135deg, #a5f3fc, #22d3ee)',
  'linear-gradient(135deg, #fbcfe8, #f472b6)',
  'linear-gradient(135deg, #fed7aa, #fb923c)',
];

const DEFAULT_EMOJI = ['📦', '🛍️', '🧰', '🎁', '🪧', '🧶', '🔖', '🧴'];

// Keyword → emoji. First match wins (checked in order).
const KEYWORDS: Array<[RegExp, string]> = [
  [/coffee|bean|espresso/i, '☕'],
  [/mug|cup/i, '🥤'],
  [/press|tea|kettle/i, '🫖'],
  [/drill/i, '🔩'],
  [/screw|wrench|tool/i, '🪛'],
  [/tape|measure|ruler/i, '📏'],
  [/book|paper|note/i, '📒'],
  [/shirt|cloth|apparel/i, '👕'],
  [/phone|charger|cable|electronic/i, '🔌'],
  [/plant|seed|garden/i, '🪴'],
];

// Stable non-negative hash of a string (djb2).
function hash(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h;
}

export function productVisual(product: { id: string; name: string }): ProductVisual {
  const h = hash(product.id);
  const gradient = GRADIENTS[h % GRADIENTS.length];
  const keyword = KEYWORDS.find(([re]) => re.test(product.name));
  const emoji = keyword ? keyword[1] : DEFAULT_EMOJI[h % DEFAULT_EMOJI.length];
  return { emoji, gradient };
}
