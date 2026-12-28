// Synthesized sound (no audio files): chimes, cracker sounds and a song for each occasion.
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

// Cracker / firework sound effects can be switched off on their own (when the sender picked a song).
let sfxOff = false;
export function setSfxMuted(v) { sfxOff = v; if (v) stopFizz(); }

let lastBang = 0;
export function playBang(distance = 4) {
  if (muted || sfxOff) return;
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
  if (muted || sfxOff) return;
  const t = ensure().currentTime;
  noiseBurst({ when: t, dur: 1.0, vol: 0.06, type: 'bandpass', f0: 500, f1: 3500, q: 2 });
}

export function playCrackle(n = 8) {
  if (muted || sfxOff) return;
  const t = ensure().currentTime;
  for (let i = 0; i < n; i++) noiseBurst({ when: t + Math.random() * 0.35, dur: 0.03, vol: rand01() * 0.12, type: 'highpass', f0: 2500, f1: 4000 });
}
const rand01 = () => 0.4 + Math.random() * 0.6;

// Continuous sparkler fizz
let fizz;
export function startFizz() {
  if (muted || sfxOff || fizz) return;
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

// ---------- suspense music for the 5-4-3-2-1 countdown (every wish) ----------
// Low drone that opens up, a rising tremolo string, a cinematic "boom" exactly on each number (with a reversed
// whoosh sucking into it), heartbeats in between that speed up, and a timpani roll into the burst.
let suspense = null;
export function startSuspense(count = 5, tail = 0.9) {
  if (muted || suspense) return;
  const c = ensure(), t = c.currentTime + 0.02, dur = count + tail;
  const out = c.createGain(); out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(1, t + 0.15); out.connect(master);
  const nodes = [];
  const thump = (when, vol, freq = 55, len = 0.3) => {
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(freq * 1.8, when); o.frequency.exponentialRampToValueAtTime(freq, when + 0.1);
    g.gain.setValueAtTime(vol, when); g.gain.exponentialRampToValueAtTime(0.0001, when + len);
    o.connect(g); g.connect(out); o.start(when); o.stop(when + len + 0.05);
  };
  const hiss = (when, len, vol, f0, f1, type = 'bandpass', rise = false) => {
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = noise(); f.type = type; f.Q.value = 1.2;
    f.frequency.setValueAtTime(f0, when); f.frequency.exponentialRampToValueAtTime(f1, when + len);
    if (rise) { g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(vol, when + len); }
    else { g.gain.setValueAtTime(vol, when); g.gain.exponentialRampToValueAtTime(0.0001, when + len); }
    src.connect(f); f.connect(g); g.connect(out); src.start(when, Math.random()); src.stop(when + len + 0.02);
  };
  // drone (D) through a filter that slowly opens
  const df = c.createBiquadFilter(); df.type = 'lowpass'; df.Q.value = 4;
  df.frequency.setValueAtTime(150, t); df.frequency.exponentialRampToValueAtTime(1600, t + dur); df.connect(out);
  [36.7, 37.15, 73.4].forEach(fr => {
    const o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = fr; g.gain.value = 0.06;
    o.connect(g); g.connect(df); o.start(t); nodes.push(o);
  });
  // rising tremolo "strings"
  const r = c.createOscillator(), rf = c.createBiquadFilter(), rg = c.createGain(), trem = c.createOscillator(), tg = c.createGain();
  r.type = 'sawtooth'; r.frequency.setValueAtTime(220, t); r.frequency.exponentialRampToValueAtTime(880, t + dur);
  rf.type = 'lowpass'; rf.frequency.value = 2600;
  rg.gain.setValueAtTime(0.0001, t); rg.gain.exponentialRampToValueAtTime(0.04, t + dur);
  trem.frequency.setValueAtTime(5, t); trem.frequency.linearRampToValueAtTime(14, t + dur); tg.gain.value = 0.018;
  trem.connect(tg); tg.connect(rg.gain); r.connect(rf); rf.connect(rg); rg.connect(out);
  r.start(t); trem.start(t); nodes.push(r, trem);
  // one boom per number, louder each time; heartbeat in between
  for (let i = 0; i < count; i++) {
    const when = t + i, k = i / Math.max(1, count - 1);
    if (i > 0) hiss(when - 0.45, 0.45, 0.05 + 0.08 * k, 400, 5000, 'bandpass', true);   // reversed whoosh into the hit
    thump(when, 0.55 + 0.35 * k, 46, 0.9);                                             // sub boom
    thump(when, 0.25 + 0.2 * k, 110, 0.25);                                            // punch
    hiss(when, 0.6, 0.12 + 0.12 * k, 2400, 150, 'lowpass');                            // impact noise tail
    if (i >= 1 && i < count - 1) { thump(when + 0.5, 0.22, 52); thump(when + 0.66, 0.15, 52); }
  }
  // timpani roll crescendo from just after "1" into the burst
  for (let x = t + count - 0.35; x < t + dur; x += 0.05) thump(x, 0.05 + 0.45 * ((x - (t + count - 0.35)) / (dur - count + 0.35)), 68);
  suspense = { out, nodes };
}
export function stopSuspense() {
  if (!suspense) return;
  const c = ensure(), t = c.currentTime, { out, nodes } = suspense;
  out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(out.gain.value, t); out.gain.setTargetAtTime(0.0001, t, 0.12);
  nodes.forEach(n => { try { n.stop(t + 1); } catch {} });
  setTimeout(() => out.disconnect(), 1500);
  suspense = null;
}

// ---------- occasion songs (public-domain melodies, synthesized live) ----------
// notes: [midi, beats] (0 = rest). chords: [rootMidi, beats, 'm' for minor]. spb = seconds per beat.
const SONGS = {
  birthday: { // Happy Birthday to You
    spb: 0.42, lead: 'bell', backing: 'waltz',
    notes: [[67,.75],[67,.25],[69,1],[67,1],[72,1],[71,2],
            [67,.75],[67,.25],[69,1],[67,1],[74,1],[72,2],
            [67,.75],[67,.25],[79,1],[76,1],[72,1],[71,1],[69,2],
            [77,.75],[77,.25],[76,1],[72,1],[74,1],[72,3],[0,1]],
    chords: [[48,4],[43,2],[43,4],[48,2],[48,4],[41,3],[48,3],[43,1],[48,4]],
  },
  newyear: { // Auld Lang Syne
    spb: 0.5, lead: 'piano', backing: 'pad',
    notes: [[67,1],[72,1.5],[72,.5],[72,1],[76,1],[74,1.5],[72,.5],[74,1],[76,1],
            [72,1.5],[72,.5],[76,1],[79,1],[81,3],[81,1],[79,1.5],[76,.5],[76,1],[72,1],
            [74,1.5],[72,.5],[74,1],[76,1],[72,1.5],[69,.5],[69,1],[67,1],[72,3],[0,1]],
    chords: [[48,5],[43,4],[48,4],[41,4],[48,4],[43,4],[41,2],[43,2],[48,4]],
  },
  valentine: { // Für Elise (Beethoven)
    spb: 0.5, lead: 'piano', backing: 'pad',
    notes: [[76,.5],[75,.5],[76,.5],[75,.5],[76,.5],[71,.5],[74,.5],[72,.5],
            [69,1],[60,.5],[64,.5],[69,.5],[71,1],[64,.5],[68,.5],[71,.5],[72,1],[64,.5],
            [76,.5],[75,.5],[76,.5],[75,.5],[76,.5],[71,.5],[74,.5],[72,.5],
            [69,1],[60,.5],[64,.5],[69,.5],[71,1],[64,.5],[72,.5],[71,.5],[69,2],[0,1]],
    chords: [[45,4,'m'],[45,2.5,'m'],[40,2.5],[45,1.5,'m'],[45,4,'m'],[45,2.5,'m'],[40,2.5],[45,3,'m']],
  },
  anniversary: { // Canon in D (Pachelbel)
    spb: 0.55, lead: 'strings', backing: 'arp',
    notes: [[78,2],[76,2],[74,2],[73,2],[71,2],[69,2],[71,2],[73,2],
            [74,2],[73,2],[71,2],[69,2],[67,2],[66,2],[67,2],[64,2]],
    chords: [[50,2],[45,2],[47,2,'m'],[42,2,'m'],[43,2],[38,2],[43,2],[45,2],
             [50,2],[45,2],[47,2,'m'],[42,2,'m'],[43,2],[38,2],[43,2],[45,2]],
  },
  festival: { // festive raga-style tune with tabla and tanpura drone
    spb: 0.36, lead: 'pluck', backing: 'drone', tabla: true,
    notes: [[72,.5],[74,.5],[76,.5],[79,.5],[76,1],[74,.5],[72,.5],[74,1],[76,1],[72,2],
            [79,.5],[81,.5],[79,.5],[76,.5],[74,1],[76,.5],[74,.5],[72,1],[69,1],[72,2],
            [76,.5],[79,.5],[81,.5],[84,.5],[81,1],[79,1],[76,.5],[79,.5],[76,.5],[74,.5],[76,2],
            [74,.5],[76,.5],[79,.5],[76,.5],[74,1],[72,1],[69,1],[67,1],[72,2]],
    chords: [[48,32]],
  },
  special: { // Ode to Joy (Beethoven)
    spb: 0.4, lead: 'bell', backing: 'arp',
    notes: [[76,1],[76,1],[77,1],[79,1],[79,1],[77,1],[76,1],[74,1],[72,1],[72,1],[74,1],[76,1],[76,1.5],[74,.5],[74,2],
            [76,1],[76,1],[77,1],[79,1],[79,1],[77,1],[76,1],[74,1],[72,1],[72,1],[74,1],[76,1],[74,1.5],[72,.5],[72,2]],
    chords: [[48,4],[43,4],[48,4],[43,4],[48,4],[43,4],[48,4],[43,2],[48,2]],
  },
};
SONGS.gift = SONGS.special;

function tone(type, freq, when, dur, vol, { attack = 0.01, release, filter } = {}) {
  const c = ensure(), o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(vol, when + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, when + (release ?? dur));
  let out = o;
  if (filter) {
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 1;
    f.frequency.setValueAtTime(filter, when); f.frequency.exponentialRampToValueAtTime(Math.max(300, filter / 6), when + dur);
    o.connect(f); out = f;
  }
  out.connect(g); g.connect(master); o.start(when); o.stop(when + (release ?? dur) + 0.05);
}

const LEADS = {
  bell:    (f, t, d) => bell(f, t, Math.max(1.2, d * 2), 0.16),
  piano:   (f, t, d) => { tone('triangle', f, t, d, 0.16, { release: Math.max(0.8, d * 1.6) }); tone('sine', f * 2, t, d, 0.05, { release: 0.6 }); },
  strings: (f, t, d) => { tone('sawtooth', f, t, d, 0.05, { attack: 0.25, release: d + 0.5, filter: 2200 }); tone('sine', f, t, d, 0.09, { attack: 0.2, release: d + 0.5 }); },
  pluck:   (f, t, d) => tone('sawtooth', f, t, d, 0.12, { release: Math.max(0.6, d * 1.4), filter: 4200 }),
};
function triad(root, minor) { return [root, root + (minor ? 3 : 4), root + 7]; }

function tabla(when, beat) {
  const c = ensure();
  const low = beat % 4 === 0 || beat % 4 === 2.5;                  // "dha"/"ge" bass strokes
  const o = c.createOscillator(), g = c.createGain();
  o.frequency.setValueAtTime(low ? 130 : 420, when); o.frequency.exponentialRampToValueAtTime(low ? 70 : 380, when + 0.25);
  g.gain.setValueAtTime(low ? 0.3 : 0.12, when); g.gain.exponentialRampToValueAtTime(0.0001, when + (low ? 0.35 : 0.12));
  o.connect(g); g.connect(master); o.start(when); o.stop(when + 0.4);
}

// Builds the event list for one pass through a song (times in beats).
function songEvents(song) {
  const ev = []; let t = 0;
  for (const [m, d] of song.notes) { if (m) ev.push({ t, kind: 'lead', m, d }); t += d; }
  const len = t; t = 0;
  for (const [root, d, q] of song.chords) {
    const tri = triad(root, q === 'm');
    if (song.backing === 'drone') {
      for (let b = 0; b < d; b += 4) { ev.push({ t: t + b, kind: 'drone', m: root, d: 4 }); ev.push({ t: t + b, kind: 'drone', m: root + 7, d: 4 }); }
    } else {
      ev.push({ t, kind: 'bass', m: root - 12 < 33 ? root : root - 12, d });
      for (let b = 0; b < d; b += 1) {
        if (song.backing === 'waltz') { if (b > 0 || d === 1) tri.forEach(n => ev.push({ t: t + b, kind: 'pad', m: n + 12, d: 0.8, v: 0.035 })); }
        else if (song.backing === 'arp') ev.push({ t: t + b, kind: 'pad', m: tri[b % 3] + 12, d: 1, v: 0.05 });
        else if (b === 0) tri.forEach(n => ev.push({ t, kind: 'pad', m: n + 12, d, v: 0.03 }));
      }
    }
    t += d;
  }
  if (song.tabla) for (let b = 0; b < len; b += 0.5) if ([0, 1, 1.5, 2.5, 3, 3.5].includes(b % 4)) ev.push({ t: b, kind: 'tabla', b: b % 4 });
  ev.sort((x, y) => x.t - y.t);
  return { ev, len: len + 1 };                                     // 1-beat breath before repeating
}

function playEvent(song, e, when) {
  const s = song.spb;
  if (e.kind === 'lead') LEADS[song.lead](N(e.m), when, e.d * s);
  else if (e.kind === 'bass') tone('sine', N(e.m), when, e.d * s, 0.12, { release: e.d * s + 0.3 });
  else if (e.kind === 'pad') tone('sine', N(e.m), when, e.d * s, e.v, { attack: song.backing === 'pad' ? 0.3 : 0.01, release: e.d * s + 0.2 });
  else if (e.kind === 'drone') tone('sawtooth', N(e.m - 12), when, e.d * s, 0.025, { attack: 0.6, release: e.d * s + 0.6, filter: 900 });
  else if (e.kind === 'tabla') tabla(when, e.b);
}

export function startMusic(occasion = 'special') {
  if (muted || loopTimer) return;
  const c = ensure(), song = SONGS[occasion] || SONGS.special, { ev, len } = songEvents(song);
  let passStart = c.currentTime + 0.15, i = 0;
  const schedule = () => {
    while (true) {
      if (i >= ev.length) { i = 0; passStart += len * song.spb; }
      const when = passStart + ev[i].t * song.spb;
      if (when > c.currentTime + 1) break;
      if (when >= c.currentTime - 0.05) playEvent(song, ev[i], when);
      i++;
    }
  };
  schedule(); loopTimer = setInterval(schedule, 300);
}

export function stopMusic() { clearInterval(loopTimer); loopTimer = null; }

export function setMuted(m) {
  muted = m;
  if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.1);
  if (m) { stopMusic(); stopFizz(); stopSuspense(); }
}
export const isMuted = () => muted;
