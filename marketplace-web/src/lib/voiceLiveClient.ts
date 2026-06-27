import { TOKEN_KEY } from './api';
import { int16ToFloat32, isAudioSupported } from './pcmUtils';
import type { VoiceProductCard, VoiceCartSuggestion, VoiceServerMessage } from '../types/voice';

// Drives the realtime voice WebSocket and the browser audio pipeline.
//
//   mic  -> AudioWorklet (PCM16 16kHz) -> WS (binary) -> gateway -> Gemini
//   Gemini -> gateway -> WS (binary 24kHz) -> gapless Web Audio playback
//
// Text and audio share ONE connection/session. All UI/React concerns live in the
// useVoiceLive hook; this class is framework-agnostic and event-driven.

export interface VoiceClientEvents {
  onStatus(connected: boolean): void;
  onUserTranscript(deltaText: string): void;
  onAssistantTranscript(deltaText: string): void;
  onTurnComplete(): void;
  onInterrupted(): void;
  onProducts(items: VoiceProductCard[]): void;
  onSuggestions(items: VoiceCartSuggestion[]): void;
  onError(code: string, message: string): void;
  onSpeakingChange(speaking: boolean): void;
  onListeningChange(listening: boolean): void;
}

const INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

export class VoiceLiveClient {
  private ws: WebSocket | null = null;
  private events: VoiceClientEvents;

  // Capture (mic) graph
  private captureCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private workletNode: AudioWorkletNode | null = null;

  // Playback graph
  private playbackCtx: AudioContext | null = null;
  private nextPlayTime = 0;
  private scheduled: AudioBufferSourceNode[] = [];

  constructor(events: VoiceClientEvents) {
    this.events = events;
  }

  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.ws) return resolve();
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = localStorage.getItem(TOKEN_KEY) ?? '';
      const url = `${proto}//${window.location.host}/api/voice/live${token ? `?token=${encodeURIComponent(token)}` : ''}`;

      const ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      ws.onopen = () => this.events.onStatus(true);
      ws.onclose = () => {
        this.events.onStatus(false);
        this.events.onSpeakingChange(false);
        this.ws = null;
      };
      ws.onerror = () => {
        this.events.onError('ws_error', 'การเชื่อมต่อมีปัญหา');
        reject(new Error('ws_error'));
      };
      ws.onmessage = (ev: MessageEvent) => {
        if (typeof ev.data === 'string') {
          this.handleServerMessage(JSON.parse(ev.data) as VoiceServerMessage);
          // Resolve once the session is actually ready, not just socket-open.
          if ((JSON.parse(ev.data) as VoiceServerMessage).type === 'ready') resolve();
        } else {
          this.enqueueAudio(ev.data as ArrayBuffer);
        }
      };
    });
  }

  disconnect(): void {
    this.send({ type: 'stop' });
    this.stopMic();
    this.stopPlayback();
    try {
      this.ws?.close();
    } catch {
      /* noop */
    }
    this.ws = null;
    void this.playbackCtx?.close();
    this.playbackCtx = null;
  }

  sendText(text: string): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    // A new user turn implies the previous assistant audio is stale — stop it.
    this.stopPlayback();
    this.send({ type: 'text', content: trimmed });
  }

  async startMic(): Promise<void> {
    if (this.workletNode) return;
    if (!isAudioSupported()) throw new Error('เบราว์เซอร์นี้ไม่รองรับไมโครโฟน');
    // getUserMedia only works in a secure context (https or localhost).
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      throw new Error('ต้องเปิดผ่าน https หรือ localhost จึงจะใช้ไมโครโฟนได้');
    }

    // Request the mic. Keep constraints minimal — an exact sampleRate constraint
    // makes some devices throw OverconstrainedError; the AudioContext resamples instead.
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
    } catch (err) {
      console.error('[voice] getUserMedia failed', err);
      const name = (err as DOMException)?.name;
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        throw new Error('ไม่ได้รับอนุญาตให้ใช้ไมโครโฟน กรุณากด Allow ในเบราว์เซอร์แล้วลองใหม่');
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
        throw new Error('ไม่พบไมโครโฟนในเครื่อง');
      }
      throw new Error(`เปิดไมโครโฟนไม่ได้: ${(err as Error)?.message ?? name ?? 'unknown'}`);
    }

    try {
      this.mediaStream = stream;
      this.captureCtx = new AudioContext({ sampleRate: INPUT_SAMPLE_RATE });
      if (this.captureCtx.state === 'suspended') await this.captureCtx.resume();
      await this.captureCtx.audioWorklet.addModule('/pcm-processor.js');
      const source = this.captureCtx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(this.captureCtx, 'pcm-processor');
      node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
        if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(e.data);
      };
      source.connect(node);
      // Intentionally NOT connected to destination — avoids a mic->speaker feedback loop.
      this.workletNode = node;
      this.events.onListeningChange(true);
    } catch (err) {
      console.error('[voice] mic audio setup failed (worklet/context)', err);
      stream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
      void this.captureCtx?.close();
      this.captureCtx = null;
      throw new Error(`เริ่มไมโครโฟนไม่สำเร็จ: ${(err as Error)?.message ?? 'audio'}`);
    }
  }

  stopMic(): void {
    if (this.workletNode) {
      this.send({ type: 'audio_end' });
    }
    this.workletNode?.port.close();
    this.workletNode?.disconnect();
    this.workletNode = null;
    this.mediaStream?.getTracks().forEach((t) => t.stop());
    this.mediaStream = null;
    void this.captureCtx?.close();
    this.captureCtx = null;
    this.events.onListeningChange(false);
  }

  // User explicitly stops the assistant mid-reply.
  interrupt(): void {
    this.stopPlayback();
    this.send({ type: 'interrupt' });
  }

  // ---- internals ----

  private send(msg: { type: string; content?: string }): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private handleServerMessage(msg: VoiceServerMessage): void {
    switch (msg.type) {
      case 'ready':
        this.events.onStatus(true);
        break;
      case 'user_transcript':
        this.events.onUserTranscript(msg.text);
        break;
      case 'assistant_transcript':
        this.events.onAssistantTranscript(msg.text);
        break;
      case 'turn_complete':
        this.events.onTurnComplete();
        break;
      case 'interrupted':
        this.stopPlayback();
        this.events.onInterrupted();
        break;
      case 'products':
        this.events.onProducts(msg.items);
        break;
      case 'suggestions':
        this.events.onSuggestions(msg.items);
        break;
      case 'error':
        this.events.onError(msg.code, msg.message);
        break;
    }
  }

  private enqueueAudio(buffer: ArrayBuffer): void {
    if (!isAudioSupported()) return;
    if (!this.playbackCtx) this.playbackCtx = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
    const ctx = this.playbackCtx;
    void ctx.resume();

    const float32 = int16ToFloat32(new Int16Array(buffer));
    if (float32.length === 0) return;
    const audioBuffer = ctx.createBuffer(1, float32.length, OUTPUT_SAMPLE_RATE);
    audioBuffer.getChannelData(0).set(float32);

    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(ctx.destination);

    const startAt = Math.max(ctx.currentTime, this.nextPlayTime);
    src.start(startAt);
    this.nextPlayTime = startAt + audioBuffer.duration;
    this.scheduled.push(src);
    this.events.onSpeakingChange(true);

    src.onended = () => {
      this.scheduled = this.scheduled.filter((s) => s !== src);
      if (this.scheduled.length === 0) this.events.onSpeakingChange(false);
    };
  }

  private stopPlayback(): void {
    for (const s of this.scheduled) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    this.scheduled = [];
    if (this.playbackCtx) this.nextPlayTime = this.playbackCtx.currentTime;
    this.events.onSpeakingChange(false);
  }
}
