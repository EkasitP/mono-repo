import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVoiceLive } from '../../hooks/useVoiceLive';
import { ChatPanel } from './ChatPanel';

// Floating voice/text shopping assistant. Mounted once in Layout so it persists
// across route changes. The Gemini Live session opens on first open (a user gesture,
// required for audio autoplay) and is torn down on unmount (e.g. logout remount).
export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const voice = useVoiceLive();

  // Connect the first time the panel is opened.
  useEffect(() => {
    if (open && voice.status === 'idle') void voice.connect();
  }, [open, voice]);

  return createPortal(
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open && <ChatPanel voice={voice} onClose={() => setOpen(false)} />}

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'ปิดผู้ช่วย' : 'เปิดผู้ช่วยช้อปปิ้ง'}
        aria-expanded={open}
        className="grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-accent to-[#7c73ff] text-2xl text-white shadow-lift transition duration-200 ease-out hover:scale-105 hover:shadow-[0_14px_40px_-12px_rgb(79_70_229_/_0.55)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg motion-reduce:transition-none motion-reduce:hover:scale-100"
      >
        {open ? '✕' : '🛍️'}
      </button>
    </div>,
    document.body,
  );
}
