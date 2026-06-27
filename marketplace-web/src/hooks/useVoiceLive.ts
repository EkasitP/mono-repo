import { useCallback, useEffect, useRef, useState } from 'react';
import { VoiceLiveClient } from '../lib/voiceLiveClient';
import { isAudioSupported } from '../lib/pcmUtils';
import type { ChatTurn, VoiceProductCard, VoiceCartSuggestion, VoiceStatus } from '../types/voice';

const MAX_PRODUCTS = 12;

function uid(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `id-${Math.random().toString(36).slice(2)}`;
}

export interface UseVoiceLive {
  status: VoiceStatus;
  connected: boolean;
  listening: boolean;
  speaking: boolean;
  audioSupported: boolean;
  messages: ChatTurn[];
  products: VoiceProductCard[];
  suggestions: VoiceCartSuggestion[];
  error: string | null;
  connect: () => Promise<void>;
  disconnect: () => void;
  sendText: (text: string) => void;
  toggleMic: () => void;
  interrupt: () => void;
}

// React state machine over VoiceLiveClient. Accumulates streaming transcripts into
// chat bubbles: the user bubble is finalized when the assistant starts replying, the
// assistant bubble when the turn completes.
export function useVoiceLive(): UseVoiceLive {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [products, setProducts] = useState<VoiceProductCard[]>([]);
  const [suggestions, setSuggestions] = useState<VoiceCartSuggestion[]>([]);
  const [error, setError] = useState<string | null>(null);

  const clientRef = useRef<VoiceLiveClient | null>(null);
  const userTurn = useRef<string | null>(null);
  const asstTurn = useRef<string | null>(null);
  const audioSupported = isAudioSupported();

  // Note: turn-tracking refs are mutated synchronously OUTSIDE the setState
  // updaters (updaters must stay pure — React may invoke them more than once).
  const appendUser = useCallback((delta: string) => {
    if (!userTurn.current) {
      const id = uid();
      userTurn.current = id;
      setMessages((prev) => [...prev, { id, role: 'user', text: delta, final: false }]);
    } else {
      const id = userTurn.current;
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, text: m.text + delta } : m)));
    }
  }, []);

  const appendAssistant = useCallback((delta: string) => {
    // The user's turn is done once the assistant starts replying.
    if (userTurn.current) {
      const finishedUser = userTurn.current;
      userTurn.current = null;
      setMessages((prev) => prev.map((m) => (m.id === finishedUser ? { ...m, final: true } : m)));
    }
    if (!asstTurn.current) {
      const id = uid();
      asstTurn.current = id;
      setMessages((prev) => [...prev, { id, role: 'assistant', text: delta, final: false }]);
    } else {
      const id = asstTurn.current;
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, text: m.text + delta } : m)));
    }
  }, []);

  const finishTurn = useCallback(() => {
    const a = asstTurn.current;
    const u = userTurn.current;
    asstTurn.current = null;
    userTurn.current = null;
    setMessages((prev) => prev.map((m) => (m.id === a || m.id === u ? { ...m, final: true } : m)));
  }, []);

  const markInterrupted = useCallback(() => {
    const a = asstTurn.current;
    asstTurn.current = null;
    setMessages((prev) => prev.map((m) => (m.id === a ? { ...m, interrupted: true, final: true } : m)));
  }, []);

  // Build the client once.
  if (!clientRef.current) {
    clientRef.current = new VoiceLiveClient({
      onStatus: (c) => setStatus(c ? 'connected' : 'idle'),
      onUserTranscript: appendUser,
      onAssistantTranscript: appendAssistant,
      onTurnComplete: finishTurn,
      onInterrupted: markInterrupted,
      onProducts: (items) =>
        setProducts((prev) => {
          const byId = new Map(prev.map((p) => [p.id, p]));
          for (const it of items) byId.set(it.id, it);
          return [...items, ...[...byId.values()].filter((p) => !items.some((i) => i.id === p.id))].slice(0, MAX_PRODUCTS);
        }),
      onSuggestions: (items) => setSuggestions(items),
      onError: (_code, message) => {
        setError(message);
        setStatus('error');
      },
      onSpeakingChange: setSpeaking,
      onListeningChange: setListening,
    });
  }

  const connect = useCallback(async () => {
    setError(null);
    setStatus('connecting');
    try {
      await clientRef.current!.connect();
    } catch {
      setStatus('error');
    }
  }, []);

  const disconnect = useCallback(() => {
    clientRef.current?.disconnect();
    setStatus('idle');
  }, []);

  const sendText = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    // Typed text isn't transcribed back, so show it as a finalized user bubble now.
    const id = uid();
    userTurn.current = null;
    setMessages((prev) => [...prev, { id, role: 'user', text: trimmed, final: true }]);
    clientRef.current!.sendText(trimmed);
  }, []);

  const toggleMic = useCallback(() => {
    const client = clientRef.current!;
    if (listening) {
      client.stopMic();
      return;
    }
    setError(null);
    void client.startMic().catch((e) =>
      setError(e instanceof Error ? e.message : 'ไม่สามารถเข้าถึงไมโครโฟนได้'),
    );
  }, [listening]);

  const interrupt = useCallback(() => clientRef.current?.interrupt(), []);

  // Tear down on unmount (e.g. logout remounts the widget via key).
  useEffect(() => {
    const client = clientRef.current;
    return () => client?.disconnect();
  }, []);

  return {
    status,
    connected: status === 'connected',
    listening,
    speaking,
    audioSupported,
    messages,
    products,
    suggestions,
    error,
    connect,
    disconnect,
    sendText,
    toggleMic,
    interrupt,
  };
}
