import type { Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, type LiveServerMessage, type FunctionCall } from '@google/genai';
import { config } from '../config.js';
import { verifyToken, type TokenClaims } from '../auth/jwt.js';
import { buildLiveConfig } from './liveConfig.js';
import { executeToolCall } from './toolExecutors.js';
import type { VoiceServerMessage } from './types.js';

// Browser-facing WebSocket relay for the realtime voice assistant.
//
// Flow: browser <-WS-> this relay <-> Gemini Live session (server-side).
// The browser never sees the Gemini key; the gateway holds it and runs the tool
// executors (which need Prisma + the specialist clients). One Gemini Live session
// is opened per connected client.
//
// The web app connects to `/api/voice/live`; Vite (dev) and nginx (prod) strip the
// `/api` prefix, so the gateway sees `/voice/live`. We accept both to be safe.
const WS_PATHS = new Set(['/voice/live', '/api/voice/live']);

let activeSessions = 0;

// Session type without guessing the SDK's exported name.
type LiveSession = Awaited<ReturnType<GoogleGenAI['live']['connect']>>;

export function attachVoiceRelay(server: Server): void {
  if (!config.geminiApiKey) {
    console.warn('[voice] GEMINI_API_KEY not set — /voice/live will reject connections');
  }
  const ai = config.geminiApiKey ? new GoogleGenAI({ apiKey: config.geminiApiKey }) : null;
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket: Duplex, head) => {
    let pathname: string;
    try {
      pathname = new URL(req.url ?? '', `http://${req.headers.host ?? 'localhost'}`).pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (!WS_PATHS.has(pathname)) {
      // Not ours — close the socket so it doesn't hang.
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (clientWs: WebSocket, req) => {
    const sendJson = (msg: VoiceServerMessage) => {
      if (clientWs.readyState === WebSocket.OPEN) clientWs.send(JSON.stringify(msg));
    };
    const sendBinary = (buf: Buffer) => {
      if (clientWs.readyState === WebSocket.OPEN) clientWs.send(buf, { binary: true });
    };

    if (!ai) {
      sendJson({ type: 'error', code: 'gemini_not_configured', message: 'ผู้ช่วยเสียงยังไม่พร้อมใช้งาน' });
      clientWs.close();
      return;
    }

    // Auth: browsers can't set headers on the WS upgrade, so the JWT rides as a
    // query param. Guests (no/invalid token) are allowed; tools gate personal data.
    let user: TokenClaims | null = null;
    try {
      const token = new URL(req.url ?? '', `http://${req.headers.host ?? 'localhost'}`).searchParams.get('token');
      if (token) user = verifyToken(token);
    } catch {
      user = null; // invalid token -> treat as guest
    }

    if (activeSessions >= config.maxLiveSessions) {
      sendJson({ type: 'error', code: 'session_limit', message: 'ผู้ใช้งานเต็ม กรุณาลองใหม่ภายหลัง' });
      clientWs.close();
      return;
    }
    activeSessions++;

    let session: LiveSession | null = null;
    let closed = false;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      activeSessions = Math.max(0, activeSessions - 1);
      clearTimeout(wallClock);
      clearTimeout(idleTimer);
      try {
        session?.close();
      } catch {
        /* already closed */
      }
      if (clientWs.readyState === WebSocket.OPEN) clientWs.close();
    };

    const wallClock = setTimeout(() => {
      sendJson({ type: 'error', code: 'session_timeout', message: 'หมดเวลาการสนทนา กรุณาเริ่มใหม่' });
      cleanup();
    }, config.liveSessionMaxMs);

    let idleTimer = setTimeout(cleanup, config.liveSessionIdleMs);
    const resetIdle = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(cleanup, config.liveSessionIdleMs);
    };

    const handleToolCalls = async (calls: FunctionCall[]) => {
      const functionResponses = [];
      for (const fc of calls) {
        const result = await executeToolCall(fc.name ?? '', (fc.args ?? {}) as Record<string, unknown>, user);
        // Side-channel the cards/suggestions to the browser BEFORE replying to the
        // model, so the UI renders them while the assistant is still speaking.
        if (result.products && result.products.length > 0) {
          sendJson({ type: 'products', items: result.products });
        }
        if (result.suggestions && result.suggestions.length > 0) {
          sendJson({ type: 'suggestions', items: result.suggestions });
        }
        functionResponses.push({ id: fc.id, name: fc.name, response: result.content });
      }
      try {
        await session?.sendToolResponse({ functionResponses });
      } catch (err) {
        console.error('[voice] sendToolResponse failed', err);
      }
    };

    const handleServerMessage = (msg: LiveServerMessage) => {
      if (closed) return;
      if (msg.toolCall?.functionCalls?.length) {
        void handleToolCalls(msg.toolCall.functionCalls);
      }
      const sc = msg.serverContent;
      if (!sc) return;

      // Audio: forward every inlineData part as a binary frame (24kHz PCM16).
      const parts = sc.modelTurn?.parts ?? [];
      for (const part of parts) {
        const data = part.inlineData?.data;
        if (data) sendBinary(Buffer.from(data, 'base64'));
      }
      if (sc.inputTranscription?.text) {
        sendJson({ type: 'user_transcript', text: sc.inputTranscription.text, isFinal: false });
      }
      if (sc.outputTranscription?.text) {
        sendJson({ type: 'assistant_transcript', text: sc.outputTranscription.text, isFinal: false });
      }
      if (sc.interrupted) sendJson({ type: 'interrupted' });
      if (sc.turnComplete) sendJson({ type: 'turn_complete' });
    };

    // Open the Gemini Live session.
    ai.live
      .connect({
        model: config.geminiLiveModel,
        config: buildLiveConfig(),
        callbacks: {
          onopen: () => sendJson({ type: 'ready' }),
          onmessage: handleServerMessage,
          onerror: (e: unknown) => {
            console.error('[voice] gemini error', e);
            sendJson({ type: 'error', code: 'gemini_error', message: 'เกิดข้อผิดพลาดกับผู้ช่วยเสียง' });
            cleanup();
          },
          onclose: cleanup,
        },
      })
      .then((s) => {
        if (closed) {
          try {
            s.close();
          } catch {
            /* noop */
          }
          return;
        }
        session = s;
      })
      .catch((err) => {
        console.error('[voice] gemini connect failed', err);
        sendJson({ type: 'error', code: 'gemini_unreachable', message: 'เชื่อมต่อผู้ช่วยเสียงไม่ได้' });
        cleanup();
      });

    // Browser -> Gemini.
    clientWs.on('message', (data: Buffer, isBinary: boolean) => {
      resetIdle();
      if (!session) return; // not connected yet — drop early frames

      if (isBinary) {
        // Raw PCM16 16kHz mic audio.
        session.sendRealtimeInput({
          audio: { data: data.toString('base64'), mimeType: 'audio/pcm;rate=16000' },
        });
        return;
      }

      let msg: { type?: string; content?: unknown };
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      switch (msg.type) {
        case 'text':
          if (typeof msg.content === 'string' && msg.content.trim()) {
            session.sendRealtimeInput({ text: msg.content });
          }
          break;
        case 'audio_end':
          session.sendRealtimeInput({ audioStreamEnd: true });
          break;
        case 'interrupt':
          // Mirror an immediate stop to the browser; Gemini VAD also handles barge-in.
          session.sendRealtimeInput({ audioStreamEnd: true });
          sendJson({ type: 'interrupted' });
          break;
        case 'stop':
          cleanup();
          break;
        case 'start':
        default:
          break;
      }
    });

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);
  });
}
