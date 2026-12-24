const version = new URL(import.meta.url).search;
const KEY = 'lelelilo-brass';
let audio = null, opening = null;
const waiting = new Map();
async function open() {
  if (opening) return;
  opening = true;
  try {
    const { openAudio } = await sound;
    audio = await openAudio();
    for (const [d, v] of waiting) audio.set(d, v);
    const lines = await (await fetch(new URL(`./voice/lines.json${version}`, import.meta.url))).json();
    for (const id of lines) {
      const got = await fetch(new URL(`./voice/${id}.ogg${version}`, import.meta.url));
      if (got.ok) audio.voice(id, await got.arrayBuffer());
    }
  } catch (e) { console.warn('no sound:', e); }
}
const sound = import(`./audio.js${version}`);
sound.catch(() => {});
if (!new URLSearchParams(location.search).has('capture')) for (const type of ['pointerdown', 'pointerup', 'touchend', 'click']) addEventListener(type, open, { capture: true, passive: true });
const edge = document.createElement('div');
edge.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;width:0;height:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
document.documentElement.append(edge);
window.lelelilo_page = {
  cue(raw) { audio?.cue(new Float32Array(raw)); },
  dial(d, v) { waiting.set(d, v); audio?.set(d, v); },
  buzz(pattern) { try { navigator.vibrate?.([...pattern]); } catch { /* not this phone */ } },
  keep(text) { try { localStorage.setItem(KEY, text); } catch { /* private: this visit only */ } },
  kept() { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } },
  anew() {
    try {
      const last = +sessionStorage.getItem('anew') || 0;
      sessionStorage.setItem('anew', Date.now());
      if (Date.now() - last < 15000) return false;
    } catch { return false; }
    const go = () => { if (!document.hidden) { removeEventListener('visibilitychange', go, true); location.reload(); } };
    addEventListener('visibilitychange', go, true);
    go();
    return true;
  },
  safe() { const s = getComputedStyle(edge); return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(v => parseFloat(v) || 0); },
};
