import { describe, it, expect } from 'vitest';
import { int16ToFloat32, float32ToInt16, isAudioSupported } from './pcmUtils';

describe('pcmUtils', () => {
  it('int16ToFloat32 maps the rails to [-1, ~1]', () => {
    const out = int16ToFloat32(Int16Array.from([0, -32768, 16384]));
    expect(out[0]).toBe(0);
    expect(out[1]).toBe(-1);
    expect(out[2]).toBeCloseTo(0.5, 5);
  });

  it('float32ToInt16 maps and clamps', () => {
    const out = float32ToInt16(Float32Array.from([0, 1, -1, 2, -2]));
    expect(out[0]).toBe(0);
    expect(out[1]).toBe(32767);
    expect(out[2]).toBe(-32768);
    expect(out[3]).toBe(32767); // clamped
    expect(out[4]).toBe(-32768); // clamped
  });

  it('isAudioSupported is false under jsdom (no AudioContext/getUserMedia)', () => {
    expect(isAudioSupported()).toBe(false);
  });
});
