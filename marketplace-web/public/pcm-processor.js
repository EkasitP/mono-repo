// AudioWorklet processor: converts mic Float32 frames to 16-bit PCM (little-endian)
// in the audio rendering thread and posts the raw bytes to the main thread, which
// streams them over the voice WebSocket. Served unhashed from /pcm-processor.js.
class PcmProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    const pcm = new Int16Array(channel.length);
    for (let i = 0; i < channel.length; i++) {
      const s = Math.max(-1, Math.min(1, channel[i]));
      pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    // Transfer the buffer (zero-copy) to the main thread.
    this.port.postMessage(pcm.buffer, [pcm.buffer]);
    return true; // keep the processor alive
  }
}
registerProcessor('pcm-processor', PcmProcessor);
