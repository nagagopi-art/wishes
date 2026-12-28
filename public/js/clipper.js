// Instagram-style song cropper: a YouTube preview player plus a song strip with a draggable
// 30/45/60-second window. Releasing the window plays that part on loop so you can listen while choosing.

let apiPromise;
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve();
  return (apiPromise ||= new Promise(resolve => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
  }));
}

// Same link formats the server accepts.
export function youTubeId(url) {
  let u; try { u = new URL(/^https?:/i.test(url) ? url : 'https://' + url); } catch { return null; }
  if (!/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(u.hostname)) return null;
  const id = u.hostname.endsWith('youtu.be') ? u.pathname.slice(1) : u.searchParams.get('v') || (u.pathname.match(/\/(?:shorts|embed|live|v)\/([^/?#]+)/) || [])[1];
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

export const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function createClipper(root, { onChange }) {
  root.innerHTML = `
    <div class="clip-player" aria-hidden="true"></div>
    <div class="clip-msg hint">Loading song…</div>
    <div class="clip-bar">
      <button type="button" class="clip-play" aria-label="Play or pause">▶</button>
      <div class="clip-range"><b class="clip-from">0:00</b> – <b class="clip-to">0:45</b><small class="clip-total"></small></div>
    </div>
    <div class="clip-track" title="Drag to choose the part of the song">
      <canvas class="clip-wave"></canvas>
      <div class="clip-win"><div class="clip-head"></div></div>
    </div>
    <div class="hint">Drag the box to the part you like (e.g. the chorus). Tap ▶ to listen.</div>`;
  const q = s => root.querySelector(s);
  const track = q('.clip-track'), win = q('.clip-win'), head = q('.clip-head'), canvas = q('.clip-wave'), playBtn = q('.clip-play');
  let player = null, videoId = null, duration = 0, start = 0, len = 45, playing = false, timer = null, seed = 1;

  // Decorative "waveform" bars (YouTube doesn't expose real audio data), stable per song.
  function drawWave() {
    const w = track.clientWidth, h = track.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = w * dpr; canvas.height = h * dpr;
    const g = canvas.getContext('2d'); g.scale(dpr, dpr); g.clearRect(0, 0, w, h);
    let r = seed;
    const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    const n = Math.floor(w / 4);
    for (let i = 0; i < n; i++) {
      const env = 0.55 + 0.45 * Math.sin(i / n * Math.PI * 3 + seed) ** 2;
      const bh = Math.max(3, h * 0.82 * env * (0.35 + 0.65 * rnd()));
      g.fillStyle = '#f3c46b'; g.globalAlpha = 0.5;
      g.fillRect(i * 4 + 1, (h - bh) / 2, 2, bh);
    }
  }

  function layout() {
    if (!duration) return;
    const L = Math.min(len, duration);
    win.style.left = (start / duration * 100) + '%';
    win.style.width = (L / duration * 100) + '%';
    q('.clip-from').textContent = fmtTime(start);
    q('.clip-to').textContent = fmtTime(start + L);
    q('.clip-total').textContent = ` of ${fmtTime(duration)}`;
  }
  const clampStart = s => Math.max(0, Math.min(Math.round(s), Math.max(0, Math.floor(duration - len))));

  function tick() {
    if (!player?.getCurrentTime) return;
    const t = player.getCurrentTime();
    if (playing && (t >= start + len || t < start - 1)) player.seekTo(start, true);   // loop the clip
    head.style.left = (Math.max(0, Math.min(1, (t - start) / len)) * 100) + '%';
  }
  function play() {
    if (!player) return;
    player.seekTo(start, true); player.playVideo();
  }
  function pause() { try { player?.pauseVideo(); } catch {} }
  playBtn.onclick = () => (playing ? pause() : play());

  // Dragging: grab the box to slide it, or tap elsewhere on the strip to jump there.
  let drag = null;
  track.addEventListener('pointerdown', e => {
    if (!duration) return;
    const rect = track.getBoundingClientRect(), x = (e.clientX - rect.left) / rect.width * duration;
    const onWin = e.target === win || win.contains(e.target);
    drag = { offset: onWin ? x - start : len / 2 };
    if (!onWin) { start = clampStart(x - len / 2); layout(); }
    track.setPointerCapture(e.pointerId); pause();
    e.preventDefault();
  });
  track.addEventListener('pointermove', e => {
    if (!drag) return;
    const rect = track.getBoundingClientRect(), x = (e.clientX - rect.left) / rect.width * duration;
    start = clampStart(x - drag.offset); layout();
  });
  const release = () => { if (!drag) return; drag = null; onChange(start); play(); };
  track.addEventListener('pointerup', release);
  track.addEventListener('pointercancel', release);
  addEventListener('resize', () => { if (!root.hidden) drawWave(); });

  // startAt: seconds from the link's t= parameter, or null to keep the current position
  async function load(id, startAt = null) {
    if (id === videoId) { if (startAt != null && startAt !== start) { setStart(startAt); onChange(start); } return; }
    videoId = id; duration = 0; start = startAt ?? 0; seed = [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 2147483647, 7) || 7;
    root.hidden = false; q('.clip-msg').textContent = 'Loading song…'; q('.clip-msg').hidden = false;
    drawWave();
    await loadYouTubeApi();
    const whenDuration = () => {
      const d = player.getDuration?.() || 0;
      if (d > 0) {
        duration = d; start = clampStart(start); layout(); q('.clip-msg').hidden = true; onChange(start);
      }
      else setTimeout(whenDuration, 300);
    };
    if (player) { player.cueVideoById({ videoId: id, startSeconds: start }); whenDuration(); return; }
    player = new YT.Player(q('.clip-player'), {
      videoId: id, host: 'https://www.youtube-nocookie.com',
      playerVars: { start, playsinline: 1, controls: 0, rel: 0, modestbranding: 1, disablekb: 1 },
      events: {
        onReady: whenDuration,
        onStateChange: e => {
          playing = e.data === 1;
          playBtn.textContent = playing ? '❚❚' : '▶';
          clearInterval(timer); if (playing) timer = setInterval(tick, 150);
        },
        onError: () => { q('.clip-msg').textContent = 'This song can’t be played on other sites. Please choose another one.'; q('.clip-msg').hidden = false; duration = 0; },
      },
    });
  }
  function setStart(s) { start = duration ? clampStart(s) : s; layout(); if (playing) play(); }
  function setLength(l) { len = l; if (duration) { start = clampStart(start); layout(); onChange(start); } if (playing) play(); }
  function hide() { pause(); root.hidden = true; }

  return { load, setStart, setLength, hide, pause, get start() { return start; } };
}
