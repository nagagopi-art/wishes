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
  if (m) stopMusic();
}
export const isMuted = () => muted;
