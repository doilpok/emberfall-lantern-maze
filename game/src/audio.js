// Synthesised sound for Emberfall Lantern — no audio files, just
// oscillators and filtered noise shaped into footsteps, chimes and
// the soft whoosh of a portal. Starts on the first user gesture.

let ctx = null;
let master = null;
let muted = false;

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === "suspended") ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function isMuted() {
  return muted;
}

function tone(freq, dur, type, vol, slideTo, delay) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + (delay || 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type || "sine";
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, vol, filterFreq, delay) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + (delay || 0);
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  src.start(t0);
}

export const sfx = {
  step() { noiseBurst(0.07, 0.10, 700); },
  ember() { tone(880, 0.18, "sine", 0.16); tone(1318, 0.26, "sine", 0.12, null, 0.06); },
  key() { tone(659, 0.14, "triangle", 0.18); tone(988, 0.22, "triangle", 0.18, null, 0.09); },
  door() { noiseBurst(0.5, 0.22, 300); tone(98, 0.55, "triangle", 0.20, 65); },
  locked() { tone(196, 0.12, "square", 0.07); tone(185, 0.16, "square", 0.07, null, 0.11); },
  hurt() { tone(392, 0.3, "sawtooth", 0.12, 147); noiseBurst(0.25, 0.14, 1200); },
  rune() { tone(523, 0.3, "sine", 0.14, 1046); },
  portal() {
    tone(440, 0.7, "sine", 0.14, 880);
    tone(660, 0.7, "sine", 0.10, 1320, 0.08);
    noiseBurst(0.6, 0.06, 2400, 0.05);
  },
  clear() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, i) => tone(n, 0.42, "triangle", 0.16, null, i * 0.13));
  },
  click() { tone(740, 0.06, "triangle", 0.10); },
};
