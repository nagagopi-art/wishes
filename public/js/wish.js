import { api, $, OCCASIONS } from './common.js';
import { createStage, buildGiftBox, buildOccasionObject, makeSparkles, Confetti, makeFlash, THEMES, THREE } from './scenes.js';
import { playChime, startMusic, stopMusic, startFizz, setMuted, isMuted, startSuspense, stopSuspense, setSfxMuted } from './audio.js';
import { createCelebration } from './celebrate.js';

const ease = {
  outCubic: x => 1 - (1 - x) ** 3,
  inCubic: x => x ** 3,
  outBack: x => 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2,
};
const clamp01 = x => Math.min(1, Math.max(0, x));

// ---------- load the wish (or a demo for /preview/:occasion) ----------
const [, kind, id] = location.pathname.split('/');
const isPreview = kind === 'preview';
let wish, serverOffset = 0;
if (isPreview) {
  const occ = OCCASIONS[id] ? id : 'birthday';
  wish = { occasion: occ, recipientName: 'Priya', senderName: 'Vicky', message: OCCASIONS[occ].defaultMessage, revealAt: new Date(Date.now() + 6000).toISOString() };
} else {
  try {
    const r = await api(`/api/wishes/${encodeURIComponent(id)}`);
    wish = r.wish; serverOffset = new Date(r.serverTime).getTime() - Date.now();
  } catch {
    $('#notFound').classList.remove('hidden'); $('#before').classList.add('hidden');
  }
}

if (wish) document.body.dataset.occ = wish.occasion;   // occasion-coloured buttons

// ---------- scene ----------
const BASE_Z = 7.4;
const stage = createStage($('#stage'), { theme: 'gift', reflector: true, camPos: [0, 1.5, BASE_Z], target: [0, 0.2, 0] });
stage.onResize((w, h) => { stage.camera.position.z = BASE_Z * Math.max(1, 0.8 / (w / h)); });

const sparkles = makeSparkles({ count: 260, color: THEMES.gift.spark, area: [12, 7, 7], size: 0.055, center: [0, 1.5, -2] });
stage.scene.add(sparkles);
const shadow = stage.addContactShadow(2.8, 0.85);
const gift = buildGiftBox();
stage.scene.add(gift);
const { lid, body, H, lidMats } = gift.userData;

const flash = makeFlash(); flash.position.set(0, H + 0.2, 0.2); stage.scene.add(flash);
const burstLight = new THREE.PointLight(0xffd9a0, 0, 8); burstLight.position.set(0, H + 0.4, 0.6); stage.scene.add(burstLight);
const confetti = new Confetti(stage.scene);

const holder = new THREE.Group(); holder.visible = false; stage.scene.add(holder);
let occObj = null, celebration = null;
if (wish) {
  buildOccasionObject(wish.occasion).then(o => { occObj = o; holder.add(o); }).catch(console.error);
  celebration = createCelebration(stage, wish.occasion, THEMES[wish.occasion]);
}

// ---------- optional YouTube song (chosen by the sender) ----------
// Audio only: YouTube's player is kept invisible behind the scene. If the browser blocks sound, the default
// song plays and a small "Tap to play song" button appears.
const song = wish?.music?.type === 'youtube' ? wish.music : null;
if (song) setSfxMuted(true);   // the sender's song plays alone: no cracker / firework sounds over it
let yt = null, ytReady = false, ytFailed = false, songOn = false;
if (song) {
  window.onYouTubeIframeAPIReady = () => {
    yt = new YT.Player('ytPlayer', {
      videoId: song.id, host: 'https://www.youtube-nocookie.com',
      playerVars: { start: song.start, end: song.start + song.length + 1, playsinline: 1, controls: 1, rel: 0, modestbranding: 1 },
      events: {
        onReady: () => { ytReady = true; },
        onError: () => { ytFailed = true; $('#ytTap').classList.add('hidden'); if (songOn) startMusic(wish.occasion); },
        onStateChange: e => { if (e.data === 1 && songOn) { $('#ytTap').classList.add('hidden'); stopMusic(); watchClip(); } },
      },
    });
  };
  const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
}
// Started silently inside the "open" tap (so the browser counts it as user-started) and kept running under the
// suspense countdown; at the burst it jumps to the chosen clip and the volume comes up. iPhones ignore volume
// changes from pages, so there it is muted instead.
const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function primeSong() {
  if (!yt || !ytReady || ytFailed) return;
  try { if (IS_IOS) yt.mute(); else { yt.unMute(); yt.setVolume(0); } yt.seekTo(song.start, true); yt.playVideo(); } catch {}
}
function playSong() {
  songOn = true;
  if (!song || ytFailed || !yt || !ytReady) return startMusic(wish.occasion);
  try { yt.seekTo(song.start, true); if (isMuted()) yt.mute(); else yt.unMute(); yt.setVolume(VOL); yt.playVideo(); } catch {}
  if (yt.getPlayerState?.() === 1) { stopMusic(); watchClip(); }      // already running from the tap
  setTimeout(() => {                                  // blocked? fall back to the tune and offer a tap
    if (!songOn) return;
    const st = yt.getPlayerState?.();
    if (st !== 1 && st !== 3) { $('#ytTap').classList.remove('hidden'); startMusic(wish.occasion); }
  }, 2500);
}
// Play only the chosen 30/45/60 s clip, fading out over the last 3 seconds.
let clipTimer = null;
const VOL = 80;
function watchClip() {
  clearInterval(clipTimer);
  try {                                     // pressed play after the clip ended (or scrubbed away)? restart the clip
    const t = yt.getCurrentTime();
    if (t >= song.start + song.length - 0.5 || t < song.start - 1) { yt.seekTo(song.start, true); yt.setVolume(VOL); }
  } catch {}
  clipTimer = setInterval(() => {
    if (!yt?.getCurrentTime || !songOn) return;
    const left = song.start + song.length - yt.getCurrentTime();
    if (left <= 0) { clearInterval(clipTimer); try { yt.pauseVideo(); yt.setVolume(VOL); } catch {} return; }
    try { yt.setVolume(left < 3 ? Math.round(VOL * left / 3) : VOL); } catch {}
  }, 200);
}
function stopSong() {
  clearInterval(clipTimer);
  songOn = false; stopMusic(); stopSuspense();
  try { yt?.pauseVideo(); } catch {}
  $('#ytTap').classList.add('hidden');
}
$('#ytTap').onclick = () => { try { yt.seekTo(song.start, true); yt.unMute(); yt.setVolume(VOL); yt.playVideo(); } catch {} };

let state = 'idle', openStart = 0, countStart = 0, burstFired = false, textShown = false, lastHit = -9, hitPower = 0;

stage.onFrame((t, dt) => {
  sparkles.userData.update(t, dt);
  confetti.update(dt);
  celebration?.update(t, dt);
  gift.userData.update?.(t);

  if (state === 'idle') {
    gift.rotation.y = Math.sin(t * 0.6) * 0.35 - 0.3;
    lid.position.y = H + Math.max(0, Math.sin(t * 2.6)) ** 12 * 0.05;  // the lid "breathes" with anticipation
    return;
  }

  if (state === 'counting') {
    // ease the gift to face the camera, then shake and rattle the lid, building with each second
    const c = clamp01((t - countStart) / COUNT_FROM);
    gift.rotation.y += (-0.3 - gift.rotation.y) * Math.min(1, dt * 3);
    gift.rotation.z = Math.sin(t * (18 + c * 30)) * 0.012 * (1 + c * 4);
    gift.position.x = Math.sin(t * (23 + c * 30)) * 0.008 * (1 + c * 4);
    lid.position.y = H + Math.abs(Math.sin(t * (10 + c * 25))) * 0.06 * c;
    // on every boom: a burst of light from inside the box and a squash of the box, stronger each number
    const p = Math.max(0, 1 - (t - lastHit) * 3.5), hp = p * p * (0.6 + hitPower);
    burstLight.intensity = c * c * 6 + hp * 9;   // light leaks out of the box, flaring on each hit
    gift.scale.set(1 + hp * 0.05, 1 - hp * 0.08, 1 + hp * 0.05);
    return;
  }
  gift.position.x = 0;

  const k = t - openStart;
  // 1) shake + squash
  if (k < 0.9) {
    const a = k / 0.9;
    gift.rotation.z = Math.sin(k * 42) * 0.05 * a;
    gift.scale.set(1 + 0.04 * a, 1 - 0.06 * a, 1 + 0.04 * a);
  } else { gift.rotation.z = 0; gift.scale.setScalar(1); }

  // 2) lid pops off
  if (k >= 0.9) {
    const a = clamp01((k - 0.9) / 1.3);
    lid.position.set(a * 1.8, H + ease.outCubic(a) * 3.2, a * 0.4);
    lid.rotation.set(a * 0.7, 0, -a * 1.4);
    lidMats.forEach(m => (m.opacity = 1 - clamp01((a - 0.35) / 0.65)));
    if (!burstFired) {
      burstFired = true;
      confetti.burst(new THREE.Vector3(0, H, 0), THEMES[wish.occasion].confetti);
      stopSuspense(); if (!song) playChime(); playSong();
      stage.setTheme(wish.occasion, 1.6);
      sparkles.userData.setColor(THEMES[wish.occasion].spark);
      celebration?.start(t);
    }
    const f = clamp01((k - 0.9) / 1.1);
    flash.scale.setScalar(0.5 + ease.outCubic(f) * 5);
    flash.material.opacity = (1 - f) ** 3;
    burstLight.intensity = 14 * (1 - f) ** 2;
  }

  // 3) box sinks away
  if (k >= 1.2) {
    const a = clamp01((k - 1.2) / 1.0);
    body.scale.setScalar(Math.max(0.0001, 1 - ease.inCubic(a)));
    shadow.scale.setScalar(1 - a * 0.45);
    shadow.material.opacity = 0.85 - a * 0.45;
    if (a >= 1) gift.visible = false;
  }

  // 4) the occasion object rises out, spinning into place
  if (k >= 1.3 && occObj) {
    const a = clamp01((k - 1.3) / 1.6);
    holder.visible = true;
    holder.scale.setScalar(Math.max(0.0001, ease.outBack(a)));
    holder.rotation.y = (1 - ease.outCubic(a)) * Math.PI * 4;
    occObj.userData.baseY = 0.3 + ease.outCubic(a) * 0.95;
    occObj.userData.update(t, dt);
  }

  // gentle camera push-in
  stage.camera.position.y = 1.5 - clamp01((k - 1) / 3) * 0.25;

  if (k >= 2.6 && !textShown) { textShown = true; showMessage(); }
});

// ---------- UI ----------
if (wish) {
  $('#toName').textContent = wish.recipientName;
  $('#fromLine').textContent = `${wish.senderName} sent you something 👀`;
  $('#occTitle').textContent = OCCASIONS[wish.occasion].title;
  $('#revealTo').textContent = wish.recipientName;
  $('#sign').textContent = `With love, ${wish.senderName}`;
  const back = $('#backBtn');
  if (isPreview) { back.textContent = 'make one like this ✨'; back.href = `/create?occasion=${wish.occasion}`; }
  else back.href = `/create?occasion=${wish.occasion}&to=${encodeURIComponent(wish.senderName)}`;
  startCountdown();
}

function startCountdown() {
  const target = wish.revealAt ? new Date(wish.revealAt).getTime() : 0;
  const pad = n => String(n).padStart(2, '0');
  const tick = () => {
    const left = target - (Date.now() + serverOffset);
    if (left <= 0) {
      clearInterval(timer);
      $('#countdown').classList.add('hidden');
      $('#openBtn').classList.remove('hidden');
      if (new URLSearchParams(location.search).has('autoplay')) openGift();
      return;
    }
    $('#countdown').classList.remove('hidden');
    const s = Math.floor(left / 1000);
    $('#cdD').textContent = Math.floor(s / 86400);
    $('#cdH').textContent = pad(Math.floor((s % 86400) / 3600));
    $('#cdM').textContent = pad(Math.floor((s % 3600) / 60));
    $('#cdS').textContent = pad(s % 60);
  };
  const timer = setInterval(tick, 250); tick();
}

// Tap -> big 5,4,3,2,1 countdown (gift shakes harder each second) -> burst open
const COUNT_FROM = 5;
let countTimer;
function openGift() {
  if (state !== 'idle' || $('#openBtn').classList.contains('hidden')) return;
  state = 'counting'; countStart = stage.elapsed;
  primeSong();
  startSuspense(COUNT_FROM, 0.9);   // suspense music for every wish, its booms land on each number
  $('#before').classList.add('hidden');
  document.body.classList.add('counting');
  const el = $('#bigCount'), flashEl = $('#hitFlash');
  let n = COUNT_FROM;
  const show = () => {
    const i = (COUNT_FROM - n) / (COUNT_FROM - 1);          // 0 on the first number -> 1 on the last
    $('#countNum').textContent = n;
    el.style.setProperty('--i', i); flashEl.style.setProperty('--i', i);
    document.body.style.setProperty('--amp', `${3 + i * 9}px`);
    [el, flashEl, document.body].forEach(x => x.classList.remove('hit', 'on', 'shake'));
    void el.offsetWidth;                                     // restart the CSS animations
    el.classList.remove('hidden'); el.classList.add('hit'); flashEl.classList.add('on'); document.body.classList.add('shake');
    lastHit = stage.elapsed; hitPower = i;
  };
  show();
  countTimer = setInterval(() => {
    if (--n > 0) return show();
    clearInterval(countTimer);
    el.classList.add('hidden'); document.body.classList.remove('counting', 'shake');
    state = 'opening'; openStart = stage.elapsed;
    if (!isPreview) api(`/api/wishes/${encodeURIComponent(id)}/open`, { method: 'POST' }).catch(() => {});
  }, 1000);
}
$('#openBtn').onclick = openGift;
$('#stage').addEventListener('click', openGift);

let typing;
function showMessage() {
  $('#after').classList.remove('hidden');
  const parts = ['#occTitle', '#revealTo', '#msgCard'];
  if (wish.photo) { $('#photo').src = wish.photo; $('#photo').alt = wish.recipientName; $('#photoWrap').classList.remove('hidden'); parts.unshift('#photoWrap'); }
  parts.forEach((s, i) => setTimeout(() => $(s).classList.add('in'), i * 350));
  $('#msgCard').classList.add('mf-' + (wish.msgFont || 'classic'));
  const text = wish.message, out = $('#msgText'); out.textContent = '';
  let i = 0;
  setTimeout(() => {
    typing = setInterval(() => {
      out.textContent = text.slice(0, ++i);
      if (i >= text.length) {
        clearInterval(typing);
        $('#sign').classList.add('in'); setTimeout(() => $('#btns').classList.add('in'), 300);
      }
    }, 32);
  }, 1100);
}

$('#replayBtn').onclick = () => {
  clearInterval(typing); clearInterval(countTimer);
  $('#bigCount').classList.add('hidden'); gift.position.x = 0; document.body.classList.remove('counting', 'shake');
  document.querySelectorAll('#after .fade-up').forEach(el => el.classList.remove('in'));
  $('#after').classList.add('hidden');
  confetti.clear(); celebration?.stop(); stopSong();
  stage.setTheme('gift', 0.8); sparkles.userData.setColor(THEMES.gift.spark);
  gift.visible = true; body.scale.setScalar(1);
  lid.position.set(0, H, 0); lid.rotation.set(0, 0, 0); lidMats.forEach(m => (m.opacity = 1));
  shadow.scale.setScalar(1); shadow.material.opacity = 0.85;
  holder.visible = false; flash.material.opacity = 0; burstLight.intensity = 0;
  stage.camera.position.y = 1.5;
  state = 'idle'; burstFired = false; textShown = false;
  $('#before').classList.remove('hidden');
  setTimeout(openGift, 900);
};

$('#muteBtn').onclick = () => {
  setMuted(!isMuted());
  $('#muteBtn').textContent = isMuted() ? '🔇' : '♪';
  if (yt && ytReady && !ytFailed) { try { isMuted() ? yt.mute() : yt.unMute(); } catch {} }
  const ytPlaying = yt?.getPlayerState?.() === 1;
  if (!isMuted() && state !== 'idle') { if (!ytPlaying) startMusic(wish.occasion); startFizz(); }
};
window.addEventListener('pagehide', stopSong);
