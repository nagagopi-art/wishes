// Real-time 3D scene engine for the wish animations (Three.js).
// Physically based materials + studio environment reflections + bloom give a "rendered video" look.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { BG_GLSL, bgParams } from './bg-shader.js';

export const THEMES = {
  gift:        { glow: '#5a1a24', edge: '#07040a', rim: '#ffcf9a', spark: '#ffd6a0', confetti: ['#ffd36b', '#ff4d6d', '#ffffff', '#f7a1c4'] },
  newyear:     { glow: '#7a1414', edge: '#120304', rim: '#ffb060', spark: '#ffd27a', confetti: ['#ffd36b', '#f29b38', '#ffffff', '#e0453a'] },
  valentine:   { glow: '#86104a', edge: '#16030c', rim: '#ff5c9a', spark: '#ffb3cf', confetti: ['#ff3b6b', '#ff9ebd', '#ffffff', '#c2003b'] },
  birthday:    { glow: '#0d6278', edge: '#03151b', rim: '#62e3ff', spark: '#c9f6ff', confetti: ['#ffd36b', '#ff6fa5', '#62e3ff', '#9bff8a', '#ffffff'] },
  anniversary: { glow: '#6b22a8', edge: '#0e0420', rim: '#d29bff', spark: '#f0dcff', confetti: ['#f5d38a', '#e7c3ff', '#ffffff', '#c48cff'] },
  festival:    { glow: '#127a33', edge: '#03150a', rim: '#ffd36b', spark: '#fff1b0', confetti: ['#ffd36b', '#ff7a2e', '#ff3b5c', '#7dff8d', '#ffffff'] },
  special:     { glow: '#163fb5', edge: '#030a26', rim: '#7fb0ff', spark: '#d8e6ff', confetti: ['#ffd36b', '#7fb0ff', '#ffffff', '#ff6f91'] },
};

const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

// ---------- shared textures ----------
let _dot;
export function dotTexture() {
  if (_dot) return _dot;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.25, 'rgba(255,255,255,.8)');
  grd.addColorStop(0.6, 'rgba(255,255,255,.15)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return (_dot = new THREE.CanvasTexture(c));
}
function shadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(0,0,0,.85)'); grd.addColorStop(0.5, 'rgba(0,0,0,.35)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Mirror floor that fades out with distance (the glossy reflection under the gift)
const FadeReflectorShader = {
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
  vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec2 vPos;
    void main(){ vUv = textureMatrix * vec4(position,1.0); vPos = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `uniform vec3 color; uniform sampler2D tDiffuse; varying vec4 vUv; varying vec2 vPos;
    void main(){ vec4 base = texture2DProj(tDiffuse, vUv); float a = (1.0 - smoothstep(0.2, 2.4, length(vPos))) * 0.5;
      gl_FragColor = vec4(base.rgb * color, a); }`,
};

// ---------- stage ----------
export function createStage(canvas, opts = {}) {
  const isPhone = matchMedia('(pointer: coarse)').matches;
  const o = { theme: 'gift', bloom: true, fov: 35, camPos: [0, 0, 5], target: [0, 0, 0], reflector: false, ...opts };
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  // Up to 4K: render at the screen's full native sharpness, capped at 3840x2160 worth of pixels. A frame-rate
  // watcher steps the sharpness down on devices that can't keep it smooth, and back up when there's headroom.
  const MAX_PIXELS = 3840 * 2160, NATIVE = Math.min(window.devicePixelRatio || 1, 3);
  let quality = NATIVE;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;

  const scene = new THREE.Scene();
  // Cinematic animated background (per-occasion look from bg-shader.js), drawn first as a full-screen quad
  const bgU = { uTime: { value: 0 }, uAspect: { value: 1 } };
  for (const [k, v] of Object.entries(bgParams(o.theme, o.theme, 1))) bgU[k] = { value: v };
  const bgMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: bgU, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }',
    fragmentShader: `varying vec2 vUv;${BG_GLSL}
      void main(){ gl_FragColor = vec4(cinematic((vUv - 0.5) * vec2(uAspect, 1.0) * 2.0), 1.0); }`,
  }));
  bgMesh.frustumCulled = false; bgMesh.renderOrder = -1000;
  scene.add(bgMesh);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(o.fov, 1, 0.1, 100);
  camera.position.set(...o.camPos);
  const target = new THREE.Vector3(...o.target);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x220011, 0.2));
  const key = new THREE.DirectionalLight(0xfff1e0, 1.8); key.position.set(3, 5, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(THEMES[o.theme].rim, 3); rim.position.set(-4, 2.5, -3); scene.add(rim);
  const front = new THREE.PointLight(0xffffff, 2, 12); front.position.set(0, 1.5, 4); scene.add(front);

  if (o.reflector) {
    const mirror = new Reflector(new THREE.CircleGeometry(4, 64), {
      shader: FadeReflectorShader, color: 0x999999,
      textureWidth: Math.min(2048, Math.round(innerWidth * NATIVE * 0.5)), textureHeight: Math.min(2048, Math.round(innerHeight * NATIVE * 0.5)),
    });
    mirror.material.transparent = true;
    mirror.rotation.x = -Math.PI / 2;
    scene.add(mirror);
  }

  let composer = null;
  if (o.bloom) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.4, 1.6));
    composer.addPass(new OutputPass());
  }

  // Background theme cross-fade (blends the shader parameters and the rim light colour)
  const bg = { from: o.theme, to: o.theme, mix: 1, dur: 1, fromRim: THEMES[o.theme].rim };
  const ca = new THREE.Color(), cb = new THREE.Color();
  function lerpHex(a, b, m) { ca.set(a); cb.set(b); return '#' + ca.lerp(cb, m).getHexString(); }
  let blendFrom = null;   // snapshot when a fade starts mid-way
  function paintBg() {
    const m = bg.mix, e = m * m * (3 - 2 * m), p = bgParams(bg.to, bg.to, 1);
    if (blendFrom) for (const k in p) {
      const a = blendFrom[k], b = p[k];
      p[k] = Array.isArray(b) ? b.map((v, i) => a[i] + (v - a[i]) * e) : a + (b - a) * e;
    }
    for (const k in p) bgU[k].value = p[k];
    rim.color.set(lerpHex(bg.fromRim, (THEMES[bg.to] || THEMES.gift).rim, e));
  }
  paintBg();

  const updaters = new Set(), resizers = new Set();
  let raf = 0, last = 0, elapsed = 0, onScreen = true;

  // adaptive resolution
  const perf = { frames: 0, time: 0, lastDrop: -99 };
  function watchFps(rawDt) {
    if (rawDt > 0.25) return;                                // tab was in the background; ignore
    perf.frames++; perf.time += rawDt;
    if (perf.time < 2) return;
    const fps = perf.frames / perf.time; perf.frames = 0; perf.time = 0;
    if (fps < 42 && quality > 1) { quality = Math.max(1, quality - 0.25); perf.lastDrop = elapsed; resize(); }
    else if (fps > 57 && quality < NATIVE && elapsed - perf.lastDrop > 12) { quality = Math.min(NATIVE, quality + 0.25); resize(); }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const rawDt = last ? (now - last) / 1000 : 0;
    if (last) watchFps(rawDt);
    const dt = last ? Math.min(0.05, rawDt) : 0.016; last = now; elapsed += dt;
    if (bg.mix < 1) { bg.mix = Math.min(1, bg.mix + dt / bg.dur); paintBg(); }
    bgU.uTime.value = elapsed + 20;
    for (const fn of updaters) fn(elapsed, dt);
    camera.lookAt(target);
    composer ? composer.render(dt) : renderer.render(scene, camera);
  }
  const start = () => { if (!raf && onScreen && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = Math.max(0.75, Math.min(quality, Math.sqrt(MAX_PIXELS / (w * h))));
    renderer.setPixelRatio(ratio); composer?.setPixelRatio(ratio);
    renderer.setSize(w, h, false); composer?.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix(); bgU.uAspect.value = w / h;
    resizers.forEach(fn => fn(w, h));
  }
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; onScreen ? start() : stop(); }).observe(canvas);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  resize(); start();

  return {
    scene, camera, renderer, target,
    get elapsed() { return elapsed; },
    onFrame(fn) { updaters.add(fn); return () => updaters.delete(fn); },
    onResize(fn) { resizers.add(fn); resize(); return () => resizers.delete(fn); },
    setTheme(name, dur = 1.2) {
      // start the new fade from exactly what is on screen now
      blendFrom = Object.fromEntries(Object.entries(bgU).filter(([k]) => k !== 'uTime' && k !== 'uAspect').map(([k, u]) => [k, Array.isArray(u.value) ? [...u.value] : u.value]));
      bg.fromRim = '#' + rim.color.getHexString(); bg.from = bg.to; bg.to = name; bg.mix = 0; bg.dur = dur;
    },
    addContactShadow(size = 2.6, opacity = 0.8) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size),
        new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.003; scene.add(m); return m;
    },
  };
}

// ---------- materials ----------
const phys = p => new THREE.MeshPhysicalMaterial({ envMapIntensity: 0.65, ...p });
const MAT = {
  gold: () => phys({ color: 0xf0b450, metalness: 1, roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.1 }),
  roseGold: () => phys({ color: 0xe8a07a, metalness: 1, roughness: 0.18, clearcoat: 0.6 }),
  silver: () => phys({ color: 0xf2f2f8, metalness: 1, roughness: 0.08 }),
  pearl: () => phys({ color: 0xf7efe4, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05, sheen: 1, sheenColor: new THREE.Color(0xffe6f0), iridescence: 0.4 }),
  gem: c => phys({ color: c, roughness: 0.02, metalness: 0.1, clearcoat: 1, emissive: c, emissiveIntensity: 0.15, flatShading: true }),
};

// ---------- normalize: center an object and scale it to a common size ----------
function normalize(inner, size = 1.6, idle = 'sway') {
  const box = new THREE.Box3().setFromObject(inner);
  const dim = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const s = size / Math.max(dim.x, dim.y);
  inner.scale.multiplyScalar(s);
  inner.position.sub(center.multiplyScalar(s));
  const wrap = new THREE.Group(); wrap.add(inner);
  const upd = inner.userData.update;
  wrap.userData.update = (t, dt) => {
    upd?.(t, dt);
    if (idle === 'spin') wrap.rotation.y = t * 0.45;
    else wrap.rotation.y = Math.sin(t * 0.7) * 0.4;
    wrap.position.y = (wrap.userData.baseY || 0) + Math.sin(t * 1.4) * 0.04;
  };
  return wrap;
}

// ---------- gift box ----------
// Holographic foil texture: diagonal rainbow bands with soft light streaks (scrolled over time for shimmer)
// Luxury wrapping paper: deep wine colour with a tone-on-tone embossed lattice (colour map + bump map)
function wrapTextures() {
  const N = 1024, mk = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c; };
  const col = mk(), bump = mk(), g = col.getContext('2d'), b = bump.getContext('2d');
  const base = g.createLinearGradient(0, 0, N, N); base.addColorStop(0, '#5e0b1a'); base.addColorStop(1, '#4a0814');
  g.fillStyle = base; g.fillRect(0, 0, N, N); b.fillStyle = '#808080'; b.fillRect(0, 0, N, N);
  const step = 128;
  const draw = (ctx, line, dot) => {
    ctx.strokeStyle = line; ctx.lineWidth = 3;
    for (let k = -N; k <= 2 * N; k += step) {
      ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k + N, N); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(k, N); ctx.lineTo(k + N, 0); ctx.stroke();
    }
    ctx.fillStyle = dot;
    for (let y = 0; y <= N; y += step) for (let x = 0; x <= N; x += step) {
      for (const [dx, dy] of [[0, 0], [step / 2, step / 2]]) {
        ctx.save(); ctx.translate(x + dx, y + dy); ctx.rotate(Math.PI / 4);
        ctx.fillRect(-7, -7, 14, 14); ctx.restore();                       // little embossed diamonds
      }
    }
  };
  draw(g, 'rgba(255,190,150,0.10)', 'rgba(255,205,160,0.16)');
  draw(b, '#b8b8b8', '#d0d0d0');
  for (let i = 0; i < 9000; i++) {                                           // paper grain
    const x = Math.random() * N, y = Math.random() * N, v = 110 + Math.random() * 40;
    b.fillStyle = `rgb(${v},${v},${v})`; b.fillRect(x, y, 2, 2);
  }
  const map = new THREE.CanvasTexture(col); map.colorSpace = THREE.SRGBColorSpace;
  const bm = new THREE.CanvasTexture(bump);
  for (const t of [map, bm]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1.4, 1.4); t.anisotropy = 8; }
  return { map, bump: bm };
}

// A ribbon tail with a V-cut end, gently curved, lying on the lid
function tailGeometry(len = 0.62, w = 0.17) {
  const sh = new THREE.Shape();
  sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, len); sh.lineTo(0, len - 0.09); sh.lineTo(-w / 2, len); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: false, curveSegments: 4, steps: 1 });
  const pos = geo.attributes.position;                                       // drape: bend it down over the lid edge
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); pos.setZ(i, pos.getZ(i) - Math.max(0, y - len * 0.55) ** 2 * 1.6); }
  geo.computeVertexNormals(); return geo;
}

// Realistic luxury gift box: embossed wine wrapping paper, champagne-gold satin ribbon, a big satin bow and a gift tag
export function buildGiftBox() {
  const g = new THREE.Group();
  const W = 1.5, H = 1.3;
  const tex = wrapTextures();
  const paper = () => phys({ color: 0xffffff, map: tex.map, bumpMap: tex.bump, bumpScale: 1.4, roughness: 0.62, metalness: 0,
    sheen: 0.35, sheenColor: new THREE.Color('#ff9fb0'), sheenRoughness: 0.5, clearcoat: 0.2, clearcoatRoughness: 0.55 });
  const satin = () => phys({ color: 0xd9ad62, metalness: 0.45, roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.25,
    sheen: 0.8, sheenColor: new THREE.Color('#ffe8b8'), sheenRoughness: 0.35, envMapIntensity: 0.9, side: THREE.DoubleSide });

  const bodyMat = paper(), bodyRib = satin();
  const body = new THREE.Group();
  const box = new THREE.Mesh(new RoundedBoxGeometry(W, H, W, 6, 0.035), bodyMat); box.position.y = H / 2; body.add(box);
  const r1 = new THREE.Mesh(new RoundedBoxGeometry(W + 0.016, H - 0.01, 0.2, 2, 0.006), bodyRib); r1.position.y = H / 2; body.add(r1);
  const r2 = new THREE.Mesh(new RoundedBoxGeometry(0.2, H - 0.01, W + 0.016, 2, 0.006), bodyRib); r2.position.y = H / 2; body.add(r2);
  g.add(body);

  // Lid has its own materials so it can fade out independently
  const lidMat = paper(), lidRib = satin(), lidBow = satin(), tagMat = phys({ color: 0xf6eedd, roughness: 0.8 });
  [lidMat, lidRib, lidBow, tagMat].forEach(m => (m.transparent = true));
  const lid = new THREE.Group(); lid.position.y = H;
  const LW = W + 0.08, LH = 0.28;
  const lidBox = new THREE.Mesh(new RoundedBoxGeometry(LW, LH, LW, 6, 0.03), lidMat); lidBox.position.y = LH / 2 - 0.04; lid.add(lidBox);
  const l1 = new THREE.Mesh(new RoundedBoxGeometry(LW + 0.016, LH + 0.014, 0.2, 2, 0.006), lidRib); l1.position.y = LH / 2 - 0.04; lid.add(l1);
  const l2 = new THREE.Mesh(new RoundedBoxGeometry(0.2, LH + 0.014, LW + 0.016, 2, 0.006), lidRib); l2.position.y = LH / 2 - 0.04; lid.add(l2);

  // Bow: six satin loops in two layers, a wrapped knot and two V-cut tails
  const bow = new THREE.Group(); bow.position.y = LH - 0.03; bow.scale.setScalar(1.25);
  // each loop is a flat band of ribbon: an open, oval cylinder whose height is the ribbon width
  const loopGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.17, 64, 1, true); loopGeo.rotateX(Math.PI / 2);
  const loops = [[0.2, 1, 0.75], [Math.PI / 2 + 0.2, 0.92, 0.7], [Math.PI / 4 + 0.2, 0.72, 0.62]];
  for (const [rot, sc, lift] of loops) for (const side of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.rotation.y = rot; bow.add(pivot);
    const loop = new THREE.Mesh(loopGeo, lidBow);
    loop.scale.set(sc, sc * lift, 1);
    loop.position.set(side * 0.26 * sc, 0.17 * sc, 0); loop.rotation.z = side * -0.5;
    pivot.add(loop);
  }
  const knot = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.13, 0.2, 3, 0.05), lidBow); knot.position.y = 0.07; bow.add(knot);
  const tg = tailGeometry();
  for (const s of [-1, 1]) {
    const tail = new THREE.Mesh(tg, lidBow);
    tail.rotation.set(-Math.PI / 2, 0, s * 0.45 + Math.PI); tail.position.set(s * 0.05, 0.02, 0.05); bow.add(tail);
  }
  lid.add(bow);

  // A little cream gift tag on a gold string, hanging from the bow
  const tag = new THREE.Group(); tag.position.set(0.32, 0.02, LW / 2 + 0.02);
  const card = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.28, 0.008, 2, 0.01), tagMat); card.position.y = -0.2; card.rotation.z = 0.12; tag.add(card);
  const str = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.12, 6), lidRib); str.position.set(-0.01, -0.04, 0); tag.add(str);
  lid.add(tag);
  g.add(lid);

  const update = t => { tag.rotation.z = Math.sin(t * 1.3) * 0.06; };   // the tag sways a little
  g.userData = { lid, body, H, lidMats: [lidMat, lidRib, lidBow, tagMat], bodyMats: [bodyMat, bodyRib], height: H + LH + 0.5, update };
  return g;
}

// ---------- occasion objects ----------
let _font;
const loadFont = () => (_font ||= new FontLoader().loadAsync('/vendor/three/examples/fonts/helvetiker_bold.typeface.json'));

export function upcomingYear() {
  const d = new Date();
  return d.getMonth() >= 9 ? d.getFullYear() + 1 : d.getFullYear(); // from October, celebrate next year
}

async function buildYear() {
  const font = await loadFont();
  const g = new THREE.Group();
  const mat = phys({ color: 0xf2a25a, metalness: 1, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08 });
  const meshes = []; let x = 0;
  for (const d of String(upcomingYear())) {
    const geo = new TextGeometry(d, { font, size: 1, height: 0.28, curveSegments: 18, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.075, bevelSegments: 10 });
    geo.computeBoundingBox();
    const bb = geo.boundingBox, w = bb.max.x - bb.min.x;
    geo.translate(-bb.min.x - w / 2, -(bb.max.y + bb.min.y) / 2, 0);
    const m = new THREE.Mesh(geo, mat); m.position.x = x + w / 2; x += w + 0.1;
    meshes.push(m); g.add(m);
  }
  meshes.forEach(m => (m.position.x -= (x - 0.1) / 2));
  g.rotation.set(0.05, -0.2, 0.08);
  g.userData.update = t => meshes.forEach((m, i) => { m.position.y = Math.sin(t * 2 + i * 0.9) * 0.07; m.rotation.y = Math.sin(t * 1.1 + i) * 0.18; });
  return g;
}

function buildHeart() {
  const s = new THREE.Shape();
  s.moveTo(5, 5); s.bezierCurveTo(5, 5, 4, 0, 0, 0); s.bezierCurveTo(-6, 0, -6, 7, -6, 7);
  s.bezierCurveTo(-6, 11, -3, 15.4, 5, 19); s.bezierCurveTo(12, 15.4, 16, 11, 16, 7);
  s.bezierCurveTo(16, 7, 16, 0, 10, 0); s.bezierCurveTo(7, 0, 5, 5, 5, 5);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 2.5, bevelEnabled: true, bevelSegments: 16, steps: 1, bevelSize: 3, bevelThickness: 3.5, curveSegments: 64 });
  geo.center(); geo.computeVertexNormals();
  const heart = new THREE.Mesh(geo, phys({ color: 0xb00018, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 0.8 }));
  heart.rotation.z = Math.PI;
  const g = new THREE.Group(); g.add(heart);
  g.userData.update = t => {
    const p = (t * 1.1) % 1;
    const beat = Math.exp(-((p - 0.1) ** 2) / 0.002) * 0.07 + Math.exp(-((p - 0.3) ** 2) / 0.003) * 0.045;
    heart.scale.setScalar(1 + beat);
  };
  return g;
}

function buildCake() {
  const g = new THREE.Group();
  const choc = phys({ color: 0x3d1c10, roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color(0x7a3a20) });
  const ganache = phys({ color: 0x2a0f07, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.08 });
  const cream = phys({ color: 0xe88aa0, roughness: 0.6, sheen: 0.25, sheenColor: new THREE.Color(0xffd0dc) });
  const white = phys({ color: 0xd8ccc0, roughness: 0.6 });
  const cherry = phys({ color: 0xc0001a, roughness: 0.08, clearcoat: 1 });
  const plate = phys({ color: 0xcfcfd4, roughness: 0.15, clearcoat: 1 });
  const cyl = (r, h, m, y, seg = 72) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m); c.position.y = y; g.add(c); return c; };

  const p = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.18, 0.08, 72), plate); p.position.y = 0.04; g.add(p);
  cyl(0.95, 0.3, choc, 0.08 + 0.15);
  cyl(0.955, 0.11, cream, 0.38 + 0.055);
  cyl(0.95, 0.2, choc, 0.49 + 0.1);
  cyl(0.97, 0.06, ganache, 0.69 + 0.03);
  // chocolate drips
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2, len = rand(0.08, 0.26);
    const d = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, len, 6, 12), ganache);
    d.position.set(Math.cos(a) * 0.955, 0.72 - len / 2, Math.sin(a) * 0.955); g.add(d);
  }
  // cream piping around the bottom
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), white); b.position.set(Math.cos(a) * 0.97, 0.12, Math.sin(a) * 0.97); g.add(b);
  }
  // top tier
  cyl(0.6, 0.42, cream, 0.72 + 0.21);
  cyl(0.62, 0.05, white, 1.14 + 0.02);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const dollop = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.12, 12), white); dollop.position.set(Math.cos(a) * 0.5, 1.22, Math.sin(a) * 0.5); g.add(dollop);
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.055, 20, 14), cherry); c.position.set(Math.cos(a) * 0.5, 1.31, Math.sin(a) * 0.5); g.add(c);
  }
  // candles + flames
  const flames = [], colors = [0xfff3f8, 0xffc4d6, 0xc9f1ff, 0xfff0b8];
  const light = new THREE.PointLight(0xffb050, 1.2, 3); light.position.y = 1.85; g.add(light);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4, r = 0.22;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 16), phys({ color: colors[i], roughness: 0.35, clearcoat: 0.5 }));
    c.position.set(Math.cos(a) * r, 1.16 + 0.2, Math.sin(a) * r); g.add(c);
    const outer = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.55, 0.15).multiplyScalar(4), toneMapped: false }));
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.95, 0.7).multiplyScalar(6), toneMapped: false }));
    outer.scale.set(1, 2.1, 1); inner.scale.set(1, 1.8, 1); inner.position.y = -0.015;
    const f = new THREE.Group(); f.add(outer, inner); f.position.set(c.position.x, 1.16 + 0.48, c.position.z); g.add(f);
    flames.push(f);
  }
  g.userData.update = t => {
    flames.forEach((f, i) => { const k = 1 + Math.sin(t * 17 + i * 3) * 0.08 + Math.sin(t * 29 + i) * 0.05; f.scale.set(1 / k, k, 1 / k); f.rotation.z = Math.sin(t * 5 + i) * 0.08; });
    light.intensity = 1.2 + Math.sin(t * 23) * 0.2;
  };
  return g;
}

function buildRings() {
  const g = new THREE.Group();
  const r1 = new THREE.Group();
  const band1 = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.055, 32, 128), MAT.silver()); r1.add(band1);
  // pavé of tiny stones along the band
  const pave = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.022), MAT.silver(), 28);
  const dm = new THREE.Object3D();
  for (let i = 0; i < 28; i++) { const a = Math.PI / 2 + (i - 13.5) * 0.06; dm.position.set(Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.05); dm.updateMatrix(); pave.setMatrixAt(i, dm.matrix); }
  r1.add(pave);
  const head = new THREE.Group(); head.position.y = 0.6;
  const setting = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.05, 0.12, 24), MAT.silver()); head.add(setting);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 8), MAT.silver());
    prong.position.set(Math.cos(a) * 0.12, 0.12, Math.sin(a) * 0.12); prong.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3); head.add(prong);
  }
  // brilliant-cut diamond (low segment lathe = facets)
  const pts = [[0, -0.2], [0.17, 0.02], [0.165, 0.05], [0.1, 0.1], [0, 0.1]].map(([x, y]) => new THREE.Vector2(x, y));
  const diamond = new THREE.Mesh(new THREE.LatheGeometry(pts, 12),
    phys({ color: 0xffffff, roughness: 0, transmission: 1, ior: 2.42, thickness: 0.4, specularIntensity: 1, envMapIntensity: 3, flatShading: true, iridescence: 0.6 }));
  diamond.position.y = 0.2; head.add(diamond);
  const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTexture(), color: new THREE.Color(3, 3, 3), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  glint.position.set(0.05, 0.28, 0.1); head.add(glint);
  r1.add(head);
  r1.position.set(-0.22, 0.15, 0); r1.rotation.set(0.15, 0.35, 0.12);
  g.add(r1);

  const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.085, 32, 128), MAT.roseGold());
  r2.scale.z = 0.8;
  r2.position.set(0.32, -0.25, 0.05); r2.rotation.set(0.2, -0.75, -0.2);
  g.add(r2);
  g.userData.update = t => {
    const s = Math.max(0, Math.sin(t * 2.3)) ** 8; glint.scale.setScalar(0.05 + s * 0.35); glint.material.rotation = t;
    r1.rotation.y = 0.35 + Math.sin(t * 0.8) * 0.25;
  };
  return g;
}

function petalGeometry(w, len, cup, thick = 0.02) {
  const geo = new THREE.SphereGeometry(1, 24, 16);
  geo.translate(0, 0, 1); geo.scale(w, thick, len / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setY(i, p.getY(i) + cup * (z / len) ** 2 * len); }
  geo.computeVertexNormals();
  return geo;
}

function flower({ petals, layers = 1, w, len, cup, color, center, centerR, tilt = 0.25 }) {
  const f = new THREE.Group();
  for (let L = 0; L < layers; L++) {
    const geo = petalGeometry(w * (1 - L * 0.15), len * (1 - L * 0.18), cup * (1 + L * 0.6));
    const mat = phys({ color: new THREE.Color(color).offsetHSL(0, 0, -L * 0.06), roughness: 0.6, sheen: 0.3, sheenColor: new THREE.Color(color), side: THREE.DoubleSide });
    for (let i = 0; i < petals; i++) {
      const pivot = new THREE.Group(); pivot.rotation.y = (i / petals) * Math.PI * 2 + L * 0.3;
      const pt = new THREE.Mesh(geo, mat); pt.rotation.x = -(tilt + L * 0.35); pt.position.y = L * 0.02; pivot.add(pt); f.add(pivot);
    }
  }
  const c = new THREE.Mesh(new THREE.SphereGeometry(centerR, 32, 16), phys({ color: center, roughness: 0.9 }));
  c.scale.y = 0.55; c.position.y = 0.03; f.add(c);
  return f;
}

function buildFlowers() {
  const g = new THREE.Group();
  const leafGeo = petalGeometry(0.16, 0.7, 0.25, 0.015);
  const leafMat = phys({ color: 0x2f7d32, roughness: 0.4, clearcoat: 0.6, side: THREE.DoubleSide });
  for (let i = 0; i < 7; i++) {
    const pivot = new THREE.Group(); pivot.rotation.z = -Math.PI / 2 + (i - 3) * 0.45 + Math.PI;
    const leaf = new THREE.Mesh(leafGeo, leafMat); leaf.rotation.x = -Math.PI / 2; pivot.add(leaf);
    pivot.position.set(0, -0.05, -0.3); pivot.rotation.x = 0.3; g.add(pivot);
  }
  const red = flower({ petals: 5, layers: 2, w: 0.3, len: 0.6, cup: 0.5, color: 0xc8001e, center: 0xffc23a, centerR: 0.08, tilt: 0.1 });
  const stamen = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.35, 8), phys({ color: 0xff3a50, roughness: 0.5 }));
  stamen.position.y = 0.18; stamen.rotation.x = 0.4; red.add(stamen);
  const pollen = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), phys({ color: 0xffd23a, roughness: 0.9 })); pollen.position.set(0, 0.34, 0.07); red.add(pollen);
  red.position.set(0.05, 0.45, 0.1); red.rotation.set(Math.PI / 2 - 0.35, 0, 0.1);
  const yellow = flower({ petals: 26, layers: 3, w: 0.045, len: 0.42, cup: 0.25, color: 0xf6b800, center: 0xd18a00, centerR: 0.1, tilt: 0.05 });
  yellow.position.set(-0.5, -0.25, 0.25); yellow.rotation.set(Math.PI / 2 - 0.4, 0.3, 0.2);
  const daisy = flower({ petals: 20, layers: 1, w: 0.06, len: 0.42, cup: 0.12, color: 0xd9d6d2, center: 0xf2b705, centerR: 0.11, tilt: 0.08 });
  daisy.position.set(0.5, -0.2, 0.3); daisy.rotation.set(Math.PI / 2 - 0.3, -0.3, -0.25);
  g.add(red, yellow, daisy);
  g.userData.update = t => {
    red.rotation.z = 0.1 + Math.sin(t * 1.3) * 0.05;
    yellow.rotation.z = 0.2 + Math.sin(t * 1.1 + 1) * 0.06;
    daisy.rotation.z = -0.25 + Math.sin(t * 1.5 + 2) * 0.06;
  };
  return g;
}

function buildCrown() {
  const g = new THREE.Group();
  const gold = MAT.gold();
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.7, 0.36, 96, 1, true), phys({ color: 0xf0b450, metalness: 1, roughness: 0.2, clearcoat: 0.6, side: THREE.DoubleSide }));
  band.position.y = 0.18; g.add(band);
  const rimB = new THREE.Mesh(new THREE.TorusGeometry(0.705, 0.04, 16, 96), gold); rimB.rotation.x = Math.PI / 2; g.add(rimB);
  const rimT = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.03, 16, 96), gold); rimT.rotation.x = Math.PI / 2; rimT.position.y = 0.36; g.add(rimT);
  const pearl = MAT.pearl();
  // pearls along the base
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 12), pearl); p.position.set(Math.cos(a) * 0.74, 0.07, Math.sin(a) * 0.74); g.add(p);
  }
  // points with pearls on top
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.42, 4), gold);
    spike.position.set(Math.cos(a) * 0.73, 0.57, Math.sin(a) * 0.73); spike.rotation.y = -a + Math.PI / 4; spike.rotation.z = 0;
    const lean = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    spike.rotateOnWorldAxis(new THREE.Vector3(-lean.z, 0, lean.x), -0.15);
    g.add(spike);
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.06, 24, 16), pearl); p.position.set(Math.cos(a) * 0.79, 0.81, Math.sin(a) * 0.79); g.add(p);
  }
  // jewels on the band
  const gemColors = [0xd0001a, 0x00a050, 0x1a4dff, 0xd0001a, 0x00a050, 0x1a4dff, 0xd0001a, 0x1a4dff];
  const gems = [];
  gemColors.forEach((c, i) => {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), MAT.gem(c));
    gem.scale.set(1, 1.2, 0.5); gem.position.set(Math.cos(a) * 0.765, 0.2, Math.sin(a) * 0.765); gem.lookAt(Math.cos(a) * 2, 0.2, Math.sin(a) * 2);
    g.add(gem); gems.push(gem);
    const mount = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.014, 8, 24), gold);
    mount.position.copy(gem.position); mount.lookAt(Math.cos(a) * 2, 0.2, Math.sin(a) * 2); g.add(mount);
  });
  // velvet cap
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.69, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2),
    phys({ color: 0x80071f, roughness: 0.85, sheen: 1, sheenRoughness: 0.4, sheenColor: new THREE.Color(0xff4d6d) }));
  cap.scale.y = 0.75; cap.position.y = 0.12; g.add(cap);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 32, 16), gold); orb.position.y = 0.12 + 0.69 * 0.75 + 0.05; g.add(orb);
  g.rotation.x = 0.35;
  g.userData.update = t => gems.forEach((gm, i) => (gm.material.emissiveIntensity = 0.15 + Math.max(0, Math.sin(t * 2 + i)) ** 6 * 0.6));
  return g;
}

const BUILDERS = {
  newyear: [buildYear, 'sway', 2.0], valentine: [buildHeart, 'sway', 1.5], birthday: [buildCake, 'spin', 1.6],
  anniversary: [buildRings, 'sway', 1.5], festival: [buildFlowers, 'sway', 1.6], special: [buildCrown, 'spin', 1.55],
};

export async function buildOccasionObject(occasion) {
  const [fn, idle, size] = BUILDERS[occasion] || BUILDERS.special;
  return normalize(await fn(), size, idle);
}

// ---------- particles ----------
export function makeSparkles({ count = 160, color = '#ffd6a0', area = [9, 6, 5], size = 0.06, center = [0, 1, -0.5] } = {}) {
  const group = new THREE.Group();
  const sets = [];
  for (let s = 0; s < 2; s++) {
    const n = Math.floor(count / 2), pos = new Float32Array(n * 3), speed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = center[0] + rand(-0.5, 0.5) * area[0];
      pos[i * 3 + 1] = center[1] + rand(-0.5, 0.5) * area[1];
      pos[i * 3 + 2] = center[2] + rand(-0.5, 0.5) * area[2];
      speed[i] = rand(0.05, 0.25);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ size: size * (s ? 0.7 : 1), map: dotTexture(), color: new THREE.Color(color).multiplyScalar(1.6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const pts = new THREE.Points(geo, mat); group.add(pts); sets.push({ pts, pos, speed, n, mat, phase: s * Math.PI });
  }
  group.userData.update = (t, dt) => {
    for (const st of sets) {
      for (let i = 0; i < st.n; i++) {
        st.pos[i * 3 + 1] += st.speed[i] * dt;
        if (st.pos[i * 3 + 1] > center[1] + area[1] / 2) st.pos[i * 3 + 1] = center[1] - area[1] / 2;
      }
      st.pts.geometry.attributes.position.needsUpdate = true;
      st.mat.opacity = 0.55 + 0.45 * Math.sin(t * 2.2 + st.phase);
    }
  };
  group.userData.setColor = c => sets.forEach(st => st.mat.color.set(c).multiplyScalar(1.6));
  return group;
}

export class Confetti {
  constructor(scene, count = 280) {
    this.count = count;
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.06, 0.1),
      new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.35, metalness: 0.4 }), count);
    this.mesh.frustumCulled = false; this.mesh.visible = false; scene.add(this.mesh);
    this.p = Array.from({ length: count }, () => ({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Euler(), spin: new THREE.Vector3() }));
    this.dummy = new THREE.Object3D(); this.t = 0;
  }
  burst(origin, colors) {
    const col = new THREE.Color();
    this.p.forEach((q, i) => {
      q.pos.set(origin.x + rand(-0.4, 0.4), origin.y, origin.z + rand(-0.4, 0.4));
      const a = rand(0, Math.PI * 2), sp = rand(0.6, 2.6);
      q.vel.set(Math.cos(a) * sp, rand(3.5, 7), Math.sin(a) * sp * 0.6);
      q.rot.set(rand(0, 6), rand(0, 6), rand(0, 6)); q.spin.set(rand(-9, 9), rand(-9, 9), rand(-9, 9));
      this.mesh.setColorAt(i, col.set(pick(colors)));
    });
    this.mesh.instanceColor.needsUpdate = true; this.mesh.visible = true;
  }
  update(dt) {
    if (!this.mesh.visible) return;
    this.t += dt;
    this.p.forEach((q, i) => {
      q.vel.y -= 7 * dt; q.vel.x *= 1 - 1.5 * dt; q.vel.z *= 1 - 1.5 * dt;
      if (q.vel.y < -1.1) q.vel.y = -1.1;                       // flutter at terminal velocity
      q.vel.x += Math.sin(this.t * 3 + i) * dt * 0.8;
      q.pos.addScaledVector(q.vel, dt);
      q.rot.x += q.spin.x * dt; q.rot.y += q.spin.y * dt; q.rot.z += q.spin.z * dt;
      this.dummy.position.copy(q.pos); this.dummy.rotation.copy(q.rot); this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() { this.mesh.visible = false; }
}

export function makeFlash(color = "#ffd9a8") {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTexture(), color: new THREE.Color(color).multiplyScalar(1.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, opacity: 0 }));
  s.scale.setScalar(0.01); return s;
}

export { THREE };
