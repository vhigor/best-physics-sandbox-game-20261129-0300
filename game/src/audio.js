// audio.js — tiny WebAudio synth for Fulcrum Foundry. Every sound is
// generated from oscillators and filtered noise at runtime, so the game
// ships no audio files and works fully offline.

let ctx = null;
let enabled = true;
let lastThock = 0;

function ensure() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export function setSound(on) { enabled = on; }
export function soundOn() { return enabled; }

function tone(freq, dur, type, gain, slideTo) {
  if (!enabled) return;
  const ac = ensure();
  if (!ac) return;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  const t = ac.currentTime;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noiseBurst(dur, gain, freq) {
  if (!enabled) return;
  const ac = ensure();
  if (!ac) return;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = freq;
  const g = ac.createGain();
  g.gain.setValueAtTime(gain, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
  src.connect(filter).connect(g).connect(ac.destination);
  src.start();
}

export function sfxPlace() { tone(220, 0.09, 'triangle', 0.12, 140); }
export function sfxPin() { tone(660, 0.07, 'square', 0.05, 880); }
export function sfxErase() { tone(320, 0.08, 'sawtooth', 0.05, 120); }
export function sfxClick() { tone(520, 0.05, 'triangle', 0.06); }
export function sfxWin() {
  tone(523, 0.16, 'triangle', 0.12);
  setTimeout(() => tone(659, 0.16, 'triangle', 0.12), 110);
  setTimeout(() => tone(784, 0.28, 'triangle', 0.14), 220);
}
export function sfxBoom() {
  noiseBurst(0.5, 0.5, 900);
  tone(90, 0.45, 'sine', 0.4, 34);
}
export function sfxThock(speed, material) {
  const now = performance.now();
  if (now - lastThock < 45) return;
  lastThock = now;
  const base = material === 'steel' ? 340 : material === 'gold' ? 520 : 170;
  const gain = Math.min(0.22, 0.04 + speed / 2600);
  tone(base + Math.random() * 40, 0.07, 'triangle', gain, base * 0.6);
  if (speed > 520) noiseBurst(0.08, 0.12, 1600);
}
