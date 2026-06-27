import { useEffect, useRef } from 'react';
import { ChatMessage } from './ChatMessage';
import { ChatProductCard } from './ChatProductCard';
import { ChatComposer } from './ChatComposer';
import type { UseVoiceLive } from '../../hooks/useVoiceLive';

// The expanded chat panel: header, scrolling transcript + product cards, composer.
// Driven entirely by the useVoiceLive hook passed down from ChatWidget.
export function ChatPanel({ voice, onClose }: { voice: UseVoiceLive; onClose: () => void }) {
  const bottomRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to the newest content as transcripts stream in.
  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ block: 'end', behavior: 'smooth' });
  }, [voice.messages, voice.products, voice.suggestions]);

  // Resolve cart suggestions to known product cards (assistant surfaces them first).
  const suggested = voice.suggestions
    .map((s) => {
      const card = voice.products.find((p) => p.id === s.productId);
      return card ? { card, quantity: s.quantity } : null;
    })
    .filter((x): x is { card: (typeof voice.products)[number]; quantity: number } => x !== null);

  const suggestedIds = new Set(suggested.map((s) => s.card.id));
  const otherProducts = voice.products.filter((p) => !suggestedIds.has(p.id));

  const statusLabel =
    voice.status === 'connecting'
      ? 'กำลังเชื่อมต่อ…'
      : voice.listening
        ? 'กำลังฟัง'
        : voice.speaking
          ? 'กำลังพูด'
          : voice.connected
            ? 'พร้อมแล้ว'
            : 'ออฟไลน์';

  return (
    <div className="mw-pop flex h-[min(620px,calc(100vh-7rem))] w-[min(384px,calc(100vw-2rem))] flex-col overflow-hidden rounded-card border border-line bg-surface shadow-lift">
      {/* Header */}
      <div className="flex items-center gap-2.5 bg-gradient-to-br from-accent to-[#7c73ff] px-4 py-3 text-white">
        <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-white/20 text-lg">🛍️</span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold leading-tight">ผู้ช่วยช้อปปิ้ง</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[11.5px] font-medium text-white/85">
            {voice.listening ? (
              <span className="flex h-3 items-end gap-[2px]" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="mw-eq-bar h-full w-[3px] rounded-full bg-white/90"
                    style={{ animationDelay: `${i * 0.15}s` }}
                  />
                ))}
              </span>
            ) : (
              <span
                className={[
                  'h-[7px] w-[7px] rounded-full',
                  voice.speaking
                    ? 'bg-white animate-pulse motion-reduce:animate-none'
                    : voice.connected
                      ? 'bg-ok'
                      : 'bg-white/50',
                ].join(' ')}
              />
            )}
            {statusLabel}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดผู้ช่วย"
          className="grid h-9 w-9 flex-none place-items-center rounded-full text-white/85 transition hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3.5">
        {voice.messages.length === 0 && (
          <div className="mw-rise rounded-card bg-accent-soft px-3.5 py-3 text-[13.5px] leading-relaxed text-ink">
            <p className="font-semibold">สวัสดีค่ะ 👋</p>
            <p className="mt-1 text-muted">
              พิมพ์หรือพูด (ไทย/อังกฤษ) เพื่อถามหาสินค้า ขอคำแนะนำ หรือเช็คราคาและสต็อกได้เลยค่ะ
            </p>
          </div>
        )}

        {voice.messages.map((m) => (
          <ChatMessage key={m.id} turn={m} />
        ))}

        {suggested.length > 0 && (
          <section className="space-y-2">
            <p className="px-0.5 text-[11px] font-semibold uppercase tracking-wide text-accent">แนะนำให้เพิ่มลงตะกร้า</p>
            {suggested.map(({ card, quantity }) => (
              <div key={`s-${card.id}`} className="mw-rise">
                <ChatProductCard card={card} quantity={quantity} highlight />
              </div>
            ))}
          </section>
        )}

        {otherProducts.length > 0 && (
          <section className="space-y-2">
            <p className="px-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted">สินค้าที่เกี่ยวข้อง</p>
            {otherProducts.map((card) => (
              <div key={card.id} className="mw-rise">
                <ChatProductCard card={card} />
              </div>
            ))}
          </section>
        )}

        {voice.error && (
          <div className="rounded-control border border-danger/25 bg-danger/5 px-3 py-2.5 text-[12.5px] leading-relaxed text-danger">
            {voice.error}
            {voice.status === 'error' && (
              <button
                type="button"
                onClick={() => void voice.connect()}
                className="ml-1.5 font-semibold underline underline-offset-2 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/40"
              >
                เริ่มใหม่
              </button>
            )}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <ChatComposer
        onSend={voice.sendText}
        onToggleMic={voice.toggleMic}
        onInterrupt={voice.interrupt}
        listening={voice.listening}
        speaking={voice.speaking}
        audioSupported={voice.audioSupported}
        disabled={!voice.connected}
      />
    </div>
  );
}
