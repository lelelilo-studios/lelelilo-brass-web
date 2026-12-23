class Brass extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.seed = options.processorOptions?.seed >>> 0;
    this.player = 0;
    this.port.onmessage = ({ data }) => { try { this.hear(data); } catch (e) { this.fail(e); } };
    this.port.onmessageerror = () => this.port.postMessage({ need: 'bytes' });
  }
  fail(e) {
    this.player = 0;
    this.port.postMessage({ failed: String(e) });
  }
  hear(m) {
    if (m.module || m.bytes) {
      if (this.player) return;
      this.x = new WebAssembly.Instance(m.module || new WebAssembly.Module(m.bytes), {}).exports;
      this.player = this.x.audio_new(sampleRate, this.seed);
      this.port.postMessage({ ready: true });
      return;
    }
    if (!this.player) return;
    if (m.cues) for (let i = 0; i + 5 <= m.cues.length; i += 5) this.x.audio_cue(this.player, m.cues[i], m.cues[i + 1], m.cues[i + 2], m.cues[i + 3], m.cues[i + 4]);
    if (m.dials) for (const [dial, value] of m.dials) this.x.audio_set(this.player, dial, value);
    if (m.voice) this.voice(m.voice);
  }
  voice({ id, rate, sound }) {
    const name = Uint8Array.from(id, c => c.charCodeAt(0));
    const raw = new Uint8Array(sound.buffer, sound.byteOffset, sound.byteLength);
    const at = this.x.audio_alloc(name.length), to = this.x.audio_alloc(raw.length);
    if (at && to) {
      new Uint8Array(this.x.memory.buffer, at, name.length).set(name);
      new Uint8Array(this.x.memory.buffer, to, raw.length).set(raw);
      this.x.audio_voice(this.player, at, name.length, to, rate ? raw.length / 4 : raw.length, rate);
    }
    if (at) this.x.audio_free(at, name.length);
    if (to) this.x.audio_free(to, raw.length);
  }
  process(_, outputs) {
    const out = outputs[0];
    if (!this.player || !out.length) return true;
    const n = out[0].length;
    try {
      this.x.audio_render(this.player, n);
      for (let side = 0; side < out.length && side < 2; side++) out[side].set(this.side(side).subarray(0, n));
    } catch (e) { this.fail(e); }
    return true;
  }
  side(k) {
    if (this.memory !== this.x.memory.buffer) {
      this.memory = this.x.memory.buffer;
      this.sides = [0, 1].map(s => new Float32Array(this.memory, this.x.audio_out(this.player, s), 1024));
    }
    return this.sides[k];
  }
}
registerProcessor('brass', Brass);
