// Synthesized sound (no audio files): a bell chime for opening and a soft music-box loop.
let ctx, master, loopTimer, muted = false;

function ensure() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.5;
    // simple reverb-ish echo
    const delay = ctx.createDelay(); delay.delayTime.value = 0.22;
    const fb = ctx.createGain(); fb.gain.value = 0.28;
    master.connect(ctx.destination); master.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function bell(freq, when, dur = 1.6, vol = 0.25) {
  const c = ensure();
  [1, 2.01, 3.98].forEach((h, i) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = freq * h;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(vol / (i * 2.5 + 1), when + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur / (i + 1));
    o.connect(g); g.connect(master); o.start(when); o.stop(when + dur);
  });
}

const N = n => 440 * Math.pow(2, (n - 69) / 12);

export function playChime() {
  if (muted) return;
  const c = ensure(), t = c.currentTime;
  [84, 88, 91, 96, 100].forEach((n, i) => bell(N(n), t + i * 0.07, 2.2, 0.18));
}

// Countdown tick (higher and brighter on the last number)
export function playTick(last = false) {
  if (muted) return;
  const c = ensure(), t = c.currentTime;
  bell(last ? N(88) : N(76), t, last ? 1.2 : 0.5, last ? 0.22 : 0.16);
}

// ---------- cracker sounds (filtered noise) ----------
let _noise;
function noise() {
  const c = ensure();
  if (_noise) return _noise;
  _noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = _noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return _noise;
}
function noiseBurst({ when, dur, vol, type = 'lowpass', f0, f1, q = 0.7 }) {
  const c = ensure(), src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  src.buffer = noise(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, when); f.frequency.exponentialRampToValueAtTime(f1, when + dur);
  g.gain.setValueAtTime(vol, when); g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(when, Math.random()); src.stop(when + dur + 0.05);
}

let lastBang = 0;
export function playBang(distance = 4) {
  if (muted) return;
  const c = ensure(), t = c.currentTime;
  if (t - lastBang < 0.12) return; lastBang = t;              // avoid stacking too many at once
  const vol = 0.9 / (1 + distance * 0.25), delay = distance * 0.02;   // farther = quieter and slightly later
  noiseBurst({ when: t + delay, dur: 1.1, vol, f0: 1800, f1: 120 });
  const o = c.createOscillator(), g = c.createGain();            // low "thump"
  o.frequency.setValueAtTime(90, t + delay); o.frequency.exponentialRampToValueAtTime(35, t + delay + 0.4);
  g.gain.setValueAtTime(vol * 0.9, t + delay); g.gain.exponentialRampToValueAtTime(0.0001, t + delay + 0.5);
  o.connect(g); g.connect(master); o.start(t + delay); o.stop(t + delay + 0.6);
}

export function playWhoosh() {
  if (muted) return;
  const t = ensure().currentTime;
  noiseBurst({ when: t, dur: 1.0, vol: 0.06, type: 'bandpass', f0: 500, f1: 3500, q: 2 });
}

export function playCrackle(n = 8) {
  if (muted) return;
  const t = ensure().currentTime;
  for (let i = 0; i < n; i++) noiseBurst({ when: t + Math.random() * 0.35, dur: 0.03, vol: rand01() * 0.12, type: 'highpass', f0: 2500, f1: 4000 });
}
const rand01 = () => 0.4 + Math.random() * 0.6;

// Continuous sparkler fizz
let fizz;
export function startFizz() {
  if (muted || fizz) return;
  const c = ensure(), src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  src.buffer = noise(); src.loop = true; f.type = 'bandpass'; f.frequency.value = 6000; f.Q.value = 0.8;
  g.gain.value = 0; g.gain.linearRampToValueAtTime(0.035, c.currentTime + 0.5);
  src.connect(f); f.connect(g); g.connect(master); src.start();
  fizz = { src, g };
}
export function stopFizz() {
  if (!fizz) return;
  const c = ensure(); fizz.g.gain.setTargetAtTime(0, c.currentTime, 0.1); fizz.src.stop(c.currentTime + 0.5); fizz = null;
}

// I–V–vi–IV arpeggio in C major
const PROG = [[60, 64, 67, 72], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]];
export function startMusic() {
  if (muted || loopTimer) return;
  const c = ensure();
  let bar = 0, next = c.currentTime + 0.1;
  const step = 0.28;
  const schedule = () => {
    while (next < c.currentTime + 1) {
      const chord = PROG[bar % 4];
      const pattern = [0, 1, 2, 3, 2, 1, 2, 3];
      pattern.forEach((p, i) => bell(N(chord[p] + 12), next + i * step, 1.4, i === 0 ? 0.12 : 0.07));
      bell(N(chord[0] - 12), next, 2.4, 0.08);
      next += step * 8; bar++;
    }
  };
  schedule(); loopTimer = setInterval(schedule, 400);
}

export function stopMusic() { clearInterval(loopTimer); loopTimer = null; }

export function setMuted(m) {
  muted = m;
  if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.1);
  if (m) { stopMusic(); stopFizz(); }
}
export const isMuted = () => muted;
