// Velvet Shadow — synthesized WebAudio: footsteps that tell you where a
// guard is, a rising detection sting, pebble ticks, alarm, gem chime.
// No audio files, no network.
let ctx = null, master = null, muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
}
export function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; return muted; }
export const isMuted = () => muted;

function tone(freq, dur, type = 'sine', gain = 0.16, slideTo = null, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.02);
}
function noise(dur, gain = 0.1, freq = 900, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.9;
  const g = ctx.createGain(); g.gain.value = gain;
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t0);
}

export const sfx = {
  step: () => noise(0.07, 0.05, 420),
  stepLoud: () => noise(0.09, 0.11, 360),
  stepSoft: () => noise(0.05, 0.02, 520),
  guardStep: (vol) => noise(0.06, 0.05 * vol, 300),
  pebble: () => { tone(1900, 0.08, 'triangle', 0.1, 900); noise(0.05, 0.06, 2400); },
  throwWhoosh: () => noise(0.16, 0.05, 1400),
  takedown: () => { noise(0.14, 0.14, 240); tone(140, 0.22, 'sine', 0.18, 60); },
  gem: () => { tone(880, 0.16, 'triangle', 0.14); tone(1318, 0.24, 'triangle', 0.14, null, 0.09); tone(1760, 0.34, 'sine', 0.1, null, 0.18); },
  loot: () => { tone(1174, 0.12, 'triangle', 0.1); tone(1568, 0.18, 'triangle', 0.09, null, 0.07); },
  spotted: () => { tone(196, 0.4, 'sawtooth', 0.14, 392); tone(98, 0.5, 'square', 0.07, 147); },
  alarm: () => { for (let i = 0; i < 3; i++) tone(740, 0.18, 'square', 0.06, 988, i * 0.22); },
  caught: () => { tone(220, 0.7, 'sawtooth', 0.16, 55); noise(0.4, 0.1, 200); },
  clear: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, 'triangle', 0.13, null, i * 0.11)); },
  ui: () => tone(660, 0.07, 'triangle', 0.07),
  heartbeat: (rate) => { tone(58, 0.12, 'sine', 0.22); tone(52, 0.1, 'sine', 0.16, null, 60 / rate / 3); },
};
