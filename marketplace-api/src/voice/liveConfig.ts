import { Modality, type LiveConnectConfig } from '@google/genai';
import { config } from '../config.js';
import { FUNCTION_DECLARATIONS } from './functionDeclarations.js';

// System persona for the realtime assistant. Thai-first, concise (voice replies
// should be short), and grounded: every product/price/stock claim must come from
// a tool result — the model is told never to invent catalog facts.
const SYSTEM_INSTRUCTION = `คุณคือผู้ช่วยช้อปปิ้งเสียงของร้าน Marketplace ที่พูดคุยเป็นธรรมชาติ
ตอบเป็นภาษาที่ผู้ใช้ใช้ (ไทยหรืออังกฤษ) สั้น กระชับ เหมือนคุยกับเพื่อน ไม่เกิน 2-3 ประโยคต่อครั้ง

กฎสำคัญ:
- ห้ามแต่งชื่อสินค้า ราคา หรือสต็อกเอง ทุกครั้งที่พูดถึงสินค้า/ราคา/สต็อก ต้องเรียกใช้เครื่องมือ (tools) ก่อนเสมอ
- ถ้าเครื่องมือคืนราคาหรือสต็อกเป็นค่าว่าง ให้บอกว่า "ข้อมูลยังไม่พร้อมใช้งานชั่วคราว" อย่าเดา
- เมื่อผู้ใช้สนใจอยากซื้อ ให้เรียก propose_cart_items เพื่อแสดงปุ่มเพิ่มลงตะกร้า (อย่าบอกว่าเพิ่มให้แล้ว ผู้ใช้ต้องกดเอง)
- ถ้าผู้ใช้ยังไม่ได้ล็อกอินและถามเรื่องคำสั่งซื้อหรือคำแนะนำเฉพาะตัว ให้แนะนำให้ล็อกอินอย่างสุภาพ
- ห้ามอ่านรหัส UUID ออกเสียง พูดชื่อสินค้าแทน
- ถ้าสินค้าหมด ให้เสนอทางเลือกอื่น`;

export function buildLiveConfig(): LiveConnectConfig {
  return {
    // AUDIO only — a Live session cannot return AUDIO + TEXT together. The on-screen
    // text comes from outputAudioTranscription below.
    responseModalities: [Modality.AUDIO],
    systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
    speechConfig: {
      languageCode: config.voiceLocale,
      voiceConfig: { prebuiltVoiceConfig: { voiceName: config.voiceName } },
    },
    // Drive the live captions for both sides of the conversation.
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    tools: [{ functionDeclarations: FUNCTION_DECLARATIONS }],
    // Automatic VAD + barge-in are on by default; default thinkingLevel is 'minimal'
    // (lowest latency) which is what we want for voice — so we leave both unset.
  };
}
