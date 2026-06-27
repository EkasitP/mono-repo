import { useState, type FormEvent, type KeyboardEvent } from 'react';

// Line-style control icons (one consistent family) — replaces the mixed glyphs.
function MicIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}
function SendIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h13M12 6l6 6-6 6" />
    </svg>
  );
}
function StopIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="6" width="12" height="12" rx="2.5" />
    </svg>
  );
}

const CTRL =
  'grid h-10 w-10 flex-none place-items-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed';

// Text input + mic + send. The mic is hidden when the browser can't capture audio.
// While the assistant is speaking, a Stop button surfaces for barge-in.
export function ChatComposer({
  onSend,
  onToggleMic,
  onInterrupt,
  listening,
  speaking,
  audioSupported,
  disabled,
}: {
  onSend: (text: string) => void;
  onToggleMic: () => void;
  onInterrupt: () => void;
  listening: boolean;
  speaking: boolean;
  audioSupported: boolean;
  disabled: boolean;
}) {
  const [text, setText] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim() || disabled) return;
    onSend(text);
    setText('');
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit(e);
    }
  }

  return (
    <form onSubmit={submit} className="flex items-center gap-2 border-t border-line bg-surface p-2.5">
      {audioSupported && (
        <button
          type="button"
          onClick={onToggleMic}
          disabled={disabled}
          aria-pressed={listening}
          aria-label={listening ? 'หยุดพูด' : 'พูดเพื่อค้นหา'}
          title={listening ? 'หยุดพูด' : 'พูด'}
          className={[
            CTRL,
            'disabled:opacity-50',
            listening
              ? 'bg-danger text-white ring-2 ring-danger/30 animate-pulse motion-reduce:animate-none'
              : 'bg-accent-soft text-accent hover:bg-accent hover:text-white',
          ].join(' ')}
        >
          <MicIcon />
        </button>
      )}

      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKeyDown}
        disabled={disabled}
        placeholder={listening ? 'กำลังฟัง…' : 'พิมพ์หรือพูดเพื่อถามสินค้า…'}
        aria-label="ข้อความถึงผู้ช่วย"
        className="min-w-0 flex-1 rounded-control border border-line bg-bg px-3.5 py-2.5 text-[13.5px] text-ink outline-none transition placeholder:text-faint focus:border-accent focus:bg-surface focus:ring-[3px] focus:ring-accent/15 disabled:opacity-50"
      />

      {speaking ? (
        <button
          type="button"
          onClick={onInterrupt}
          aria-label="หยุดเสียงผู้ช่วย"
          title="หยุด"
          className={[CTRL, 'bg-ink text-white hover:bg-ink/90'].join(' ')}
        >
          <StopIcon />
        </button>
      ) : (
        <button
          type="submit"
          disabled={disabled || !text.trim()}
          aria-label="ส่งข้อความ"
          className={[CTRL, 'bg-accent text-white hover:bg-accent-press disabled:opacity-40'].join(' ')}
        >
          <SendIcon />
        </button>
      )}
    </form>
  );
}
