const version = new URL(import.meta.url).search;
const here = path => new URL(path + version, import.meta.url);
let bytes = null;
const module = (async () => {
  const got = await fetch(here('./pkg/audio.wasm'));
  if (!got.ok) throw new Error(`audio.wasm: ${got.status}`);
  bytes = await got.arrayBuffer();
  return WebAssembly.compile(bytes);
})();
module.catch(() => {});
const LATE = 100;
const silent = { ready: Promise.resolve(false), context: null, cue() {}, set() {}, voice() {} };
let opened = null;
export async function openAudio() {
  try { return opened ??= open(); } catch (e) { console.warn('no sound:', e); return opened = silent; }
}
function open() {
  const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Context || !globalThis.AudioWorkletNode) return silent;
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* as it likes */ }
  const context = new Context({ latencyHint: 'interactive' });
  const wake = () => { if (context.state !== 'running' && context.state !== 'closed' && !document.hidden) context.resume().catch(() => {}); };
  wake();
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) addEventListener(type, wake, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) context.suspend().catch(() => {}); else wake(); });
  addEventListener('pageshow', wake);
  let port = null, dead = false;
  let cues = [];
  const dials = new Map();
  const ready = (async () => {
    const [compiled] = await Promise.all([module, context.audioWorklet.addModule(here('./audio-worklet.js'))]);
    const node = new AudioWorkletNode(context, 'brass', { numberOfInputs: 0, outputChannelCount: [2], processorOptions: { seed: crypto.getRandomValues(new Uint32Array(1))[0] } });
    node.connect(context.destination);
    await new Promise((done, fail) => {
      const send = () => node.port.postMessage({ bytes });
      const patience = setTimeout(send, 2500);
      node.port.onmessage = ({ data }) => {
        if (data.need) send();
        if (data.ready) { clearTimeout(patience); done(); }
        if (data.failed) { clearTimeout(patience); dead = true; node.disconnect(); fail(new Error(data.failed)); console.warn('the sound stopped:', data.failed); }
      };
      node.onprocessorerror = () => { clearTimeout(patience); dead = true; fail(new Error('the processor could not be made')); };
      try { node.port.postMessage({ module: compiled }); } catch { send(); }
    });
    port = node.port;
    bytes = null;
    const soon = performance.now() - LATE;
    port.postMessage({ dials: [...dials], cues: cues.filter(c => c.at >= soon).flatMap(c => [...c.raw]) });
    cues = [];
    return true;
  })().catch(e => { dead = true; cues = []; console.warn('no sound:', e); return false; });
  let spoken = ready;
  return {
    ready,
    context,
    cue(raw) {
      if (dead) return;
      if (port) { if (context.state === 'running') port.postMessage({ cues: raw.slice() }); return; }
      const now = performance.now();
      cues = cues.filter(c => c.at >= now - LATE);
      cues.push({ at: now, raw: raw.slice() });
    },
    set(dial, value) {
      if (dead) return;
      if (port) port.postMessage({ dials: [[dial, value]] }); else dials.set(dial, value);
    },
    async voice(id, file) {
      if (dead) return;
      const ogg = (ArrayBuffer.isView(file) ? new Uint8Array(file.buffer, file.byteOffset, file.byteLength) : new Uint8Array(file)).slice();
      let v = { id, rate: 0, sound: ogg };
      try {
        const got = await context.decodeAudioData(ogg.slice().buffer);
        v = { id, rate: got.sampleRate, sound: got.getChannelData(0).slice() };
      } catch { /* not a format this browser knows */ }
      spoken = spoken.then(async () => {
        if (dead) return;
        port.postMessage({ voice: v }, [v.sound.buffer]);
        await new Promise(done => setTimeout(done, 25));
      });
      await spoken;
    },
  };
}
