import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCart } from '../../cart/CartContext';
import { productVisual } from '../../lib/productVisuals';
import { cardToProduct, type VoiceProductCard } from '../../types/voice';

// Compact in-chat product card. Mirrors ProductCard's price/stock language and
// reuses the cart context so an assistant suggestion adds to the same cart.
// `highlight` marks an explicitly proposed item (accent framing).
export function ChatProductCard({
  card,
  quantity = 1,
  highlight = false,
  onAdded,
}: {
  card: VoiceProductCard;
  quantity?: number;
  highlight?: boolean;
  onAdded?: () => void;
}) {
  const { add } = useCart();
  const [added, setAdded] = useState(false);
  const { emoji, gradient } = productVisual(card);

  const unpriced = card.price === null;
  const soldOut = card.stock === 0;
  const lowStock = card.stock !== null && card.stock > 0 && card.stock <= 15;
  const priceLabel = unpriced ? 'ไม่พร้อมจำหน่าย' : `$${card.price!.toFixed(2)}`;

  function handleAdd() {
    add(cardToProduct(card), quantity);
    setAdded(true);
    onAdded?.();
    setTimeout(() => setAdded(false), 1800);
  }

  return (
    <div
      className={[
        'flex items-center gap-3 rounded-control border p-2.5 transition',
        highlight ? 'border-accent/30 bg-accent-soft/60' : 'border-line bg-surface',
      ].join(' ')}
    >
      <Link
        to={`/products/${card.id}`}
        className="grid h-12 w-12 flex-none place-items-center rounded-[10px] text-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        style={{ background: gradient }}
        aria-label={card.name}
      >
        <span aria-hidden="true">{emoji}</span>
      </Link>

      <div className="min-w-0 flex-1">
        <Link
          to={`/products/${card.id}`}
          className="block truncate text-[13.5px] font-semibold text-ink hover:text-accent"
        >
          {card.name}
        </Link>
        <div className="mt-0.5 flex items-center gap-2 text-[11.5px]">
          <span className={unpriced ? 'text-faint' : 'font-semibold text-ink'}>{priceLabel}</span>
          <span className="inline-flex items-center gap-1 text-muted">
            <span className={`h-[6px] w-[6px] rounded-full ${soldOut ? 'bg-danger' : lowStock ? 'bg-warn' : 'bg-ok'}`} />
            {card.stock === null ? 'ไม่ทราบสต็อก' : soldOut ? 'หมด' : `เหลือ ${card.stock}`}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={handleAdd}
        disabled={soldOut || unpriced}
        aria-label={`เพิ่ม ${card.name} ลงตะกร้า`}
        className={[
          'flex-none rounded-control px-2.5 py-2 text-[12px] font-semibold transition',
          'min-w-[84px] text-center', // fixed width so the label swap doesn't shift layout
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface',
          'disabled:cursor-not-allowed disabled:opacity-50',
          added
            ? 'bg-ok/10 text-ok'
            : 'bg-accent-soft text-accent hover:bg-accent hover:text-white disabled:hover:bg-accent-soft disabled:hover:text-accent',
        ].join(' ')}
      >
        {added ? 'เพิ่มแล้ว ✓' : 'เพิ่มลงตะกร้า'}
      </button>
    </div>
  );
}
