// Occasion backdrops shown behind the opened gift:
//  - Valentine's: two moonlit couples, a boy proposing to a girl and a girl proposing to a boy,
//    with a glinting ring and hearts floating up between them.
//  - New Year: the old year glows in the night sky, crumbles away like embers, and the new year
//    assembles from scattered glitter, finishing with a big burst.
// Both lay themselves out every frame from the camera, so they fit phones (portrait) and desktops.
import * as THREE from 'three';
import { dotTexture, upcomingYear } from './scenes.js';

const IS_PHONE = matchMedia('(pointer: coarse)').matches;
const clamp01 = v => Math.min(1, Math.max(0, v));
const rand = (a, b) => a + Math.random() * (b - a);
const easeOut = t => 1 - (1 - t) ** 3;

// Visible area of the camera at depth z: centre point, half width and half height.
const _dir = new THREE.Vector3();
function viewAt(camera, z) {
  camera.getWorldDirection(_dir);
  const t = (z - camera.position.z) / _dir.z;
  const halfH = t * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  return { cx: camera.position.x + _dir.x * t, cy: camera.position.y + _dir.y * t, halfH, halfW: halfH * camera.aspect };
}

// ======================= Valentine's: proposing couples =======================
const CW = 1024, CH = 768, GROUND = 700, INK = '#1b0613';

function limb(ctx, pts, w) {
  ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) ctx.lineTo(...pts[i]); ctx.stroke();
}
function poly(ctx, pts) { ctx.beginPath(); ctx.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) ctx.lineTo(...pts[i]); ctx.closePath(); ctx.fill(); ctx.stroke(); }
function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
function ellipse(ctx, x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); ctx.fill(); }

// Each figure is drawn facing +x with its feet at y = 0; dir = -1 mirrors it.
const FIG = {
  manStanding(ctx) {                       // surprised: one hand on his chest
    limb(ctx, [[-12, -170], [-16, 0]], 26); limb(ctx, [[12, -170], [18, 0]], 26);
    limb(ctx, [[-16, -5], [6, -5]], 13); limb(ctx, [[18, -5], [40, -5]], 13);
    poly(ctx, [[-34, -300], [34, -300], [24, -165], [-24, -165]]);
    ctx.fillRect(-9, -322, 18, 28); circle(ctx, 3, -342, 26); ellipse(ctx, -2, -360, 26, 14);
    limb(ctx, [[26, -292], [36, -232], [6, -262]], 18);
    limb(ctx, [[-28, -292], [-36, -215], [-32, -152]], 18);
  },
  manStandingHandsUp(ctx) {                // overjoyed: both hands to his face
    limb(ctx, [[-12, -170], [-16, 0]], 26); limb(ctx, [[12, -170], [18, 0]], 26);
    limb(ctx, [[-16, -5], [6, -5]], 13); limb(ctx, [[18, -5], [40, -5]], 13);
    poly(ctx, [[-34, -300], [34, -300], [24, -165], [-24, -165]]);
    ctx.fillRect(-9, -322, 18, 28); circle(ctx, 3, -342, 26); ellipse(ctx, -2, -360, 26, 14);
    limb(ctx, [[26, -292], [40, -240], [22, -330]], 17);
    limb(ctx, [[-26, -292], [-12, -238], [-4, -326]], 17);
  },
  womanStanding(ctx) {                     // surprised: both hands to her mouth
    ellipse(ctx, -10, -296, 22, 44, 0.08);                         // long hair down her back
    limb(ctx, [[-10, -60], [-12, 0]], 12); limb(ctx, [[10, -60], [14, 0]], 12);
    limb(ctx, [[-12, -4], [4, -4]], 9); limb(ctx, [[14, -4], [30, -4]], 9);
    poly(ctx, [[-17, -206], [17, -206], [62, -55], [-56, -55]]);  // dress
    poly(ctx, [[-24, -284], [24, -284], [15, -200], [-15, -200]]);
    ctx.fillRect(-6, -300, 12, 20); circle(ctx, 4, -320, 23);
    limb(ctx, [[18, -276], [32, -226], [18, -306]], 12);
    limb(ctx, [[-18, -276], [-4, -224], [10, -302]], 12);
  },
  manKneeling(ctx) {                       // down on one knee, holding up a ring
    limb(ctx, [[0, -150], [-10, -14], [-86, -10]], 26);           // back leg: knee on the ground
    limb(ctx, [[0, -150], [70, -150], [72, 0]], 26);               // front leg: knee up
    limb(ctx, [[72, -5], [96, -5]], 13);
    poly(ctx, [[-22, -145], [22, -145], [40, -285], [-20, -285]]);
    ctx.fillRect(4, -306, 18, 26); circle(ctx, 18, -326, 25); ellipse(ctx, 12, -344, 25, 13, -0.2);
    limb(ctx, [[-14, -272], [24, -205], [62, -162]], 17);          // hand resting on his knee
    limb(ctx, [[34, -272], [78, -250], [112, -262]], 17);          // arm reaching out with the ring
    ctx.fillRect(108, -274, 16, 13);                               // ring box
    return [118, -280];                                            // where the ring glints
  },
  womanKneeling(ctx) {                     // the girl proposing, ring held out
    ellipse(ctx, -14, -268, 18, 36, 0.35);                         // ponytail
    limb(ctx, [[78, -138], [80, 0]], 13); limb(ctx, [[80, -4], [98, -4]], 9);
    limb(ctx, [[-60, -8], [-96, -5]], 10);
    ctx.beginPath(); ctx.moveTo(-20, -160); ctx.lineTo(22, -160); ctx.lineTo(92, -140); ctx.lineTo(90, -112);
    ctx.lineTo(24, -96); ctx.lineTo(-6, -8); ctx.lineTo(-72, -8); ctx.closePath(); ctx.fill(); ctx.stroke();   // skirt over her knees
    poly(ctx, [[-20, -150], [20, -150], [30, -262], [-18, -262]]);
    ctx.fillRect(2, -280, 12, 20); circle(ctx, 12, -298, 22);
    limb(ctx, [[-14, -252], [10, -196], [42, -160]], 12);
    limb(ctx, [[26, -254], [64, -238], [100, -252]], 12);
    ctx.fillRect(97, -263, 14, 11);
    return [105, -268];
  },
};

function coupleTexture(kneeler, stander) {
  const c = document.createElement('canvas'); c.width = CW; c.height = CH;
  const ctx = c.getContext('2d');
  // big rose-gold moon behind them
  const moon = ctx.createRadialGradient(512, 360, 0, 512, 360, 380);
  moon.addColorStop(0, 'rgba(255,236,242,1)'); moon.addColorStop(0.42, 'rgba(255,196,214,0.95)');
  moon.addColorStop(0.46, 'rgba(255,120,170,0.55)'); moon.addColorStop(0.75, 'rgba(200,40,110,0.18)'); moon.addColorStop(1, 'rgba(120,0,60,0)');
  ctx.fillStyle = moon; ctx.fillRect(0, 0, CW, CH);
  // a small hill they stand on, fading out at the sides
  const hill = ctx.createLinearGradient(80, 0, 944, 0);
  hill.addColorStop(0, 'rgba(27,6,19,0)'); hill.addColorStop(0.2, INK); hill.addColorStop(0.8, INK); hill.addColorStop(1, 'rgba(27,6,19,0)');
  ctx.fillStyle = hill; ctx.beginPath(); ctx.moveTo(60, CH); ctx.quadraticCurveTo(512, GROUND - 40, 964, CH); ctx.fill();
  ctx.fillRect(220, GROUND - 6, 584, CH);
  // the couple
  ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.save(); ctx.translate(372, GROUND); const g = FIG[kneeler](ctx); ctx.restore();
  ctx.save(); ctx.translate(640, GROUND); ctx.scale(-1, 1); ctx.lineWidth = 14; FIG[stander](ctx); ctx.restore();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return { tex, glint: [372 + g[0], GROUND + g[1]] };
}

function heartTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#ff5c8f'; ctx.shadowColor = '#ff2d6f'; ctx.shadowBlur = 18;
  ctx.beginPath(); ctx.moveTo(64, 108);
  ctx.bezierCurveTo(10, 70, 14, 22, 44, 22); ctx.bezierCurveTo(56, 22, 64, 32, 64, 40);
  ctx.bezierCurveTo(64, 32, 72, 22, 84, 22); ctx.bezierCurveTo(114, 22, 118, 70, 64, 108); ctx.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Couples {
  constructor(parent) {
    this.group = new THREE.Group(); parent.add(this.group);
    const heartTex = heartTexture();
    this.couples = [['manKneeling', 'womanStanding'], ['womanKneeling', 'manStandingHandsUp']].map(([k, s]) => {
      const { tex, glint } = coupleTexture(k, s);
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0, toneMapped: false });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(CW / CH, 1), mat);
      const g = new THREE.Group(); g.add(mesh); this.group.add(g);
      const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTexture(), color: new THREE.Color(6, 5.5, 5), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0 }));
      spark.position.set((glint[0] / CW - 0.5) * (CW / CH), 0.5 - glint[1] / CH, 0.01); g.add(spark);
      const hearts = Array.from({ length: 6 }, () => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
        s.userData.t = -rand(0, 3); g.add(s); return s;
      });
      return { g, mat, spark, hearts, phase: rand(0, 6) };
    });
    // a river of hearts flowing up and across the whole sky behind and around them
    this.flow = Array.from({ length: IS_PHONE ? 34 : 60 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthWrite: false, opacity: 0, toneMapped: false,
        color: new THREE.Color().setHSL(rand(0.93, 1.0), 1, rand(0.62, 0.8)) }));
      s.userData = { u: Math.random(), x: Math.random(), z: rand(-7.5, -2.5), sp: rand(0.07, 0.14), sz: rand(0.12, 0.32), ph: rand(0, 6.28), sw: rand(0.6, 1.4) };
      this.group.add(s); return s;
    });
  }
  layout(camera) {
    const z = -6.5, v = viewAt(camera, z);
    const wide = v.halfW > v.halfH * 0.9;
    // desktop: one couple on each side; phone (portrait): side by side across the top
    const h = wide ? Math.min(v.halfH * 0.95, v.halfW * 0.34) : Math.min(v.halfW * 0.72, v.halfH * 0.42);
    const x = wide ? v.halfW - h * 0.72 : v.halfW * 0.5;
    const y = wide ? v.cy + v.halfH * 0.12 : v.cy + v.halfH - h * 0.62;
    this.couples.forEach((c, i) => { c.g.position.set(v.cx + (i ? x : -x), y, z); c.g.scale.setScalar(h); });
  }
  update(k, dt, camera) {
    this.layout(camera);
    const fade = clamp01((k - 0.6) / 1.6);
    for (const s of this.flow) {
      const d = s.userData, v = viewAt(camera, d.z);
      d.u += d.sp * dt;
      if (d.u > 1) { d.u = 0; d.x = Math.random(); }
      // drift up with a gentle diagonal flow and sway, wrapping around the visible area
      const fx = ((d.x + d.u * 0.35) % 1) * 2 - 1;
      s.position.set(v.cx + fx * v.halfW * 1.05 + Math.sin(k * d.sw + d.ph) * 0.25, v.cy - v.halfH * 1.1 + d.u * v.halfH * 2.3, d.z);
      s.scale.setScalar(d.sz * (1 + 0.08 * Math.sin(k * 4 + d.ph)));     // soft heartbeat pulse
      s.material.rotation = Math.sin(k * d.sw * 0.7 + d.ph) * 0.35;
      s.material.opacity = fade * Math.min(1, Math.sin(d.u * Math.PI) * 1.6) * 0.8;
    }
    for (const c of this.couples) {
      c.mat.opacity = fade;
      // the ring catches the light every couple of seconds
      const p = (k * 0.55 + c.phase) % 1, glow = p < 0.18 ? Math.sin(p / 0.18 * Math.PI) : 0;
      c.spark.material.opacity = fade * (0.35 + glow);
      c.spark.scale.setScalar(0.03 + glow * 0.09);
      c.spark.material.rotation = k * 0.8;
      // hearts drifting up from between them
      for (const s of c.hearts) {
        s.userData.t += dt;
        let t = s.userData.t;
        if (t > 3.2) { t = s.userData.t = 0; s.userData.x = rand(-0.08, 0.16); s.userData.w = rand(0.6, 1.2); }
        if (t < 0 || k < 1.5) { s.material.opacity = 0; continue; }
        const u = t / 3.2;
        s.position.set((s.userData.x ?? 0.04) + Math.sin(t * 2 * (s.userData.w ?? 1)) * 0.04, -0.02 + u * 0.55, 0.02);
        s.scale.setScalar(0.04 + u * 0.06);
        s.material.opacity = fade * Math.sin(u * Math.PI) * 0.95;
      }
    }
  }
}

// ======================= New Year: old year out, new year in =======================
function sampleText(text, n) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const ctx = c.getContext('2d');
  let size = 210;
  ctx.font = `800 ${size}px Unbounded, "Plus Jakarta Sans", Arial, sans-serif`;
  const w = ctx.measureText(text).width;
  if (w > 960) { size *= 960 / w; ctx.font = `800 ${size}px Unbounded, "Plus Jakarta Sans", Arial, sans-serif`; }
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 512, 132);
  const d = ctx.getImageData(0, 0, 1024, 256).data, pts = [];
  for (let y = 0; y < 256; y += 3) for (let x = 0; x < 1024; x += 3) if (d[(y * 1024 + x) * 4 + 3] > 140) pts.push([x / 1024 - 0.5, (128 - y) / 1024]);
  return Array.from({ length: n }, () => pts.length ? pts[(Math.random() * pts.length) | 0] : [0, 0]);
}

export class YearSky {
  constructor(parent, onFormed) {
    this.onFormed = onFormed;
    this.n = Math.round((IS_PHONE ? 1300 : 2200));
    this.group = new THREE.Group(); parent.add(this.group);
    const geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.n * 3); this.col = new Float32Array(this.n * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.017, map: dotTexture(), vertexColors: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.points.frustumCulled = false; this.group.add(this.points);
    this.seed = Array.from({ length: this.n }, () => ({
      drift: rand(-0.12, 0.12), fall: rand(0.25, 0.6), delay: rand(0, 0.35), tw: rand(0, 6.28),
      sx: rand(-0.9, 0.9), sy: rand(-0.5, 0.6), sz: rand(-0.4, 0.4),
    }));
    this.ready = false; this.formed = false;
  }
  prepare() {
    const y = upcomingYear();
    this.A = sampleText(String(y - 1), this.n);            // the year that's leaving
    this.B = sampleText(`HELLO ${y}`, this.n);            // the year arriving
    this.ready = true; this.formed = false;
  }
  layout(camera) {
    const z = -5.5, v = viewAt(camera, z);
    const w = Math.min(v.halfW * 1.5, v.halfH * 1.8, 6.5);
    this.group.position.set(v.cx, v.cy + v.halfH * 0.72, z);      // high in the sky, above the 3D year
    this.group.scale.setScalar(w);
  }
  update(k, dt, camera) {
    if (!this.ready) this.prepare();
    this.layout(camera);
    const P = this.pos, C = this.col, A = this.A, B = this.B;
    for (let i = 0; i < this.n; i++) {
      const s = this.seed[i], j = i * 3;
      const tw = 0.75 + 0.25 * Math.sin(k * 6 + s.tw);
      let x, y, z = 0, r, g, b;
      if (k < 3.0) {                                       // old year glows, cool silver
        const a = clamp01(k / 0.6) * tw * 3.2;
        x = A[i][0]; y = A[i][1]; r = 0.95 * a; g = 0.95 * a; b = 1.1 * a;
      } else if (k < 4.4) {                                // ...and crumbles away like embers, left to right
        const u = clamp01((k - 3.0 - (A[i][0] + 0.5) * 0.6 - s.delay * 0.5) / 0.8), e = u * u;
        x = A[i][0] + s.drift * e; y = A[i][1] - s.fall * e; z = s.sz * e * 0.3;
        const a = (1 - u) * tw * 3.2;
        r = (0.85 + u * 1.6) * a; g = (0.9 - u * 0.3) * a; b = (1.15 - u * 1.0) * a;
      }
      if (k >= 4.0) {                                      // new year gathers from scattered glitter, warm gold
        const v = easeOut(clamp01((k - 4.0 - s.delay) / 1.1));
        if (v > 0 || k >= 4.4) {
          x = s.sx + (B[i][0] - s.sx) * v; y = s.sy + (B[i][1] - s.sy) * v; z = s.sz * (1 - v);
          const a = (0.25 + 0.75 * v) * (v >= 1 ? tw : 1) * 2.4 * Math.min(1, v * 3);
          r = 1.6 * a; g = 1.15 * a; b = 0.35 * a;
        }
      }
      P[j] = x; P[j + 1] = y; P[j + 2] = z; C[j] = r; C[j + 1] = g; C[j + 2] = b;
    }
    if (k > 5.6 && !this.formed) { this.formed = true; this.onFormed?.(this.group.getWorldPosition(new THREE.Vector3())); }
    const a = this.points.geometry.attributes; a.position.needsUpdate = a.color.needsUpdate = true;
  }
  reset() { this.ready = false; this.formed = false; }
}
