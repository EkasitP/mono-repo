import type { ChatTurn } from '../../types/voice';

// A single transcript bubble. User on the right (ink), assistant on the left
// (accent-soft). An assistant turn that has started but has no text yet shows a
// three-dot "typing" indicator rather than an empty pulsing box.
export function ChatMessage({ turn }: { turn: ChatTurn }) {
  const isUser = turn.role === 'user';
  const typing = !isUser && !turn.final && turn.text === '';

  return (
    <div className={`mw-rise flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={[
          'max-w-[82%] whitespace-pre-wrap break-words rounded-card px-3.5 py-2 text-[13.5px] leading-relaxed',
          isUser ? 'bg-ink text-white' : 'bg-accent-soft text-ink',
        ].join(' ')}
      >
        {typing ? (
          <span className="flex items-center gap-1 py-1" role="status" aria-label="กำลังพิมพ์">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="mw-typing-dot h-1.5 w-1.5 rounded-full bg-accent/70"
                style={{ animationDelay: `${i * 0.16}s` }}
              />
            ))}
          </span>
        ) : (
          turn.text || (isUser ? '…' : '')
        )}
        {turn.interrupted && <span className="ml-1.5 align-middle text-[11px] text-muted">· หยุดแล้ว</span>}
      </div>
    </div>
  );
}
