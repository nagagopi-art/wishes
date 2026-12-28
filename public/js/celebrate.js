// Celebration effects shown after the gift opens: Indian-style crackers (phuljhadi sparklers, anar flower pots,
// chakri ground spinners, rockets with shaped bursts) plus balloons, floating hearts, sky lanterns and diyas.
// All sparks share one GPU particle pool so hundreds of effects stay fast on phones.
import * as THREE from 'three';
import { dotTexture } from './scenes.js';
import { playBang, playWhoosh, playCrackle, startFizz, stopFizz } from './audio.js';
import { Couples, YearSky, Party } from './backdrops.js';

const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const IS_PHONE = matchMedia('(pointer: coarse)').matches;
const RATE = IS_PHONE ? 0.6 : 1;           // fewer particles on phones
const hdr = (hex, k) => new THREE.Color(hex).multiplyScalar(k);

// ---------- what each occasion celebrates with ----------
const PLANS = {
  newyear:     { shells: ['lightning', 'peony', 'ring', 'lightning', 'crackle', 'willow', 'multi'], gap: [0.25, 0.6], sparklers: 1, anar: 1, yearSky: 1, balloons: ['#f5c542', '#e8e8f0', '#d4af37', '#1c1c22'] },
  valentine:   { shells: ['heart', 'heart', 'ring'], gap: [0.9, 1.6], sparklers: 1, couples: 1, balloons: ['#ff2d55', '#ff9bb3', '#e8a598', '#dfe3ea'], foil: 'heart' },
  birthday:    { shells: ['peony', 'ring', 'multi', 'crackle'], gap: [0.6, 1.2], sparklers: 1, party: 1, balloons: ['#ff4fd8', '#3df5ff', '#c6ff3d', '#ffd36b', '#8b5cf6'] },
  anniversary: { shells: ['ring', 'heart', 'willow', 'peony'], gap: [0.6, 1.1], sparklers: 1, hearts: 1, lanterns: 1, balloons: ['#f3d9a4', '#dfe3ea', '#d4af37', '#e8a598'], foil: 'heart' },
  festival:    { shells: ['peony', 'crackle', 'willow', 'multi', 'ring'], gap: [0.3, 0.7], sparklers: 1, anar: 1, chakri: 1, lanterns: 1, diyas: 1, balloons: ['#ff9f1c', '#ffd23f', '#e91e63', '#d4af37'] },
  special:     { shells: ['peony', 'ring', 'crackle', 'willow'], gap: [0.5, 1.0], sparklers: 1, balloons: ['#4d7cff', '#ffd36b', '#dfe3ea', '#ff6f91'] },
};
const SHELL_COLORS = ['#ff3b3b', '#ffd23b', '#3bff6e', '#3bb0ff', '#c43bff', '#ff8a3b', '#ffffff', '#ff3bb0'];

// ---------- GPU spark pool ----------
class Sparks {
  constructor(parent, max = 7000) {
    this.max = max; this.head = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4); this.base = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.baseSize = new Float32Array(max);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.drag = new Float32Array(max); this.grav = new Float32Array(max); this.flags = new Uint8Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 500 } },
      vertexShader: `attribute float aSize; attribute vec4 aColor; uniform float uScale; varying vec4 vColor;
        void main(){ vColor = aColor; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aColor.a > 0.0 ? max(1.0, aSize * uScale / -mv.z) : 0.0; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vColor;
        void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
          float a = pow(1.0 - d * 2.0, 1.7); gl_FragColor = vec4(vColor.rgb * vColor.a * a, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.mat); this.points.frustumCulled = false;
    parent.add(this.points);
  }
  // flags: 1 = crackles (glitter pops when it dies), 2 = flickers
  spawn(x, y, z, vx, vy, vz, life, c, size, drag = 1, grav = -1, flags = 0) {
    const i = this.head; this.head = (this.head + 1) % this.max;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3);
    this.base.set([c.r, c.g, c.b], i * 3);
    this.life[i] = 0; this.maxLife[i] = life; this.baseSize[i] = size;
    this.drag[i] = drag; this.grav[i] = grav; this.flags[i] = flags;
  }
  update(dt, camera, renderer) {
    this.mat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    const P = this.pos, V = this.vel, C = this.col, B = this.base;
    let pops = 0;
    for (let i = 0; i < this.max; i++) {
      if (this.maxLife[i] <= 0) continue;
      const l = (this.life[i] += dt);
      if (l >= this.maxLife[i]) {
        this.maxLife[i] = 0; C[i * 4 + 3] = 0;
        if (this.flags[i] & 1 && pops < 40) { pops++; this.pop(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); }
        continue;
      }
      const k = 1 - this.drag[i] * dt, j = i * 3;
      V[j] *= k; V[j + 1] = V[j + 1] * k + this.grav[i] * dt; V[j + 2] *= k;
      P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt;
      const t = l / this.maxLife[i];
      let a = (1 - t) ** 1.4;
      if (this.flags[i] & 2) a *= 0.35 + Math.random() * 0.65;
      C[i * 4] = B[j]; C[i * 4 + 1] = B[j + 1]; C[i * 4 + 2] = B[j + 2]; C[i * 4 + 3] = a;
      this.size[i] = this.baseSize[i] * (1 - t * 0.5);
    }
    if (pops) playCrackle(Math.min(10, pops));
    const g = this.points.geometry.attributes;
    g.position.needsUpdate = g.aColor.needsUpdate = g.aSize.needsUpdate = true;
  }
  pop(x, y, z) {   // tiny white glitter flash
    const white = hdr('#ffffff', 5);
    for (let n = 0; n < 3; n++) this.spawn(x, y, z, rand(-0.6, 0.6), rand(-0.6, 0.6), rand(-0.6, 0.6), rand(0.05, 0.14), white, 0.035, 4, 0, 0);
  }
  clear() { this.maxLife.fill(0); for (let i = 3; i < this.col.length; i += 4) this.col[i] = 0; this.points.geometry.attributes.aColor.needsUpdate = true; }
}

const flameMat = k => new THREE.SpriteMaterial({ map: dotTexture(), color: hdr('#ffb347', k), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });

// ---------- phuljhadi (sparkler) ----------
class Sparkler {
  constructor(parent, sparks, x, z, lean) {
    this.sparks = sparks;
    this.g = new THREE.Group(); this.g.position.set(x, 0, z); this.g.rotation.z = lean; parent.add(this.g);
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.1, 8), new THREE.MeshStandardMaterial({ color: 0x555555, metalness: 0.9, roughness: 0.4 }));
    wire.position.y = 0.55; this.g.add(wire);
    this.coat = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 12), new THREE.MeshStandardMaterial({ color: 0x6d6a66, roughness: 0.95 }));
    this.g.add(this.coat);
    this.glow = new THREE.Sprite(flameMat(4)); this.glow.scale.setScalar(0.12); this.g.add(this.glow);
    this.burn = 0; this.acc = 0; this.tip = new THREE.Vector3();
  }
  update(dt) {
    this.burn = (this.burn + dt / 22) % 1;                       // burns down over ~22 s, then a fresh one
    const len = 0.75 * (1 - this.burn), top = 0.3 + len;
    this.coat.scale.y = Math.max(0.001, len); this.coat.position.y = 0.3 + len / 2;
    this.glow.position.y = top; this.glow.scale.setScalar(0.1 + Math.random() * 0.06);
    this.tip.set(0, top, 0); this.g.localToWorld(this.tip);
    this.acc += dt * 420 * RATE;
    const gold = hdr('#ffd9a0', 3.2), white = hdr('#fff6e8', 4);
    for (; this.acc >= 1; this.acc--) {
      const d = new THREE.Vector3().randomDirection(), s = rand(0.6, 2.4);
      this.sparks.spawn(this.tip.x, this.tip.y, this.tip.z, d.x * s, d.y * s, d.z * s, rand(0.1, 0.38),
        Math.random() < 0.4 ? white : gold, rand(0.018, 0.04), 2.5, -1.5, Math.random() < 0.12 ? 3 : 2);
    }
  }
}

// ---------- anar (flower pot) ----------
class Anar {
  constructor(parent, sparks, x, z, delay) {
    this.sparks = sparks; this.t = -delay; this.acc = 0;
    this.g = new THREE.Group(); this.g.position.set(x, 0, z); parent.add(this.g);
    const pot = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.36, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xb8322a, roughness: 0.7, side: THREE.DoubleSide }));
    pot.position.y = 0.18; this.g.add(pot);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.13, 0.06, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xf2c14e, metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide }));
    band.position.y = 0.14; this.g.add(band);
    this.light = new THREE.PointLight(0xffa040, 0, 4); this.light.position.y = 0.6; this.g.add(this.light);
    this.glow = new THREE.Sprite(flameMat(3)); this.glow.position.y = 0.38; this.glow.scale.setScalar(0); this.g.add(this.glow);
  }
  update(dt) {
    this.t += dt;
    const cycle = this.t % 11, on = this.t > 0 && cycle < 9;          // burns 9 s, rests 2 s, relights
    const power = on ? Math.min(1, cycle / 0.6) * (0.85 + 0.15 * Math.sin(this.t * 13)) : 0;
    this.light.intensity = power * (5 + Math.random() * 2);
    this.glow.scale.setScalar(power * (0.25 + Math.random() * 0.08));
    if (!on) return;
    this.acc += dt * 520 * RATE * power;
    const x = this.g.position.x, z = this.g.position.z;
    const gold = hdr('#ffc46b', 3), orange = hdr('#ff8a3b', 2.6), white = hdr('#fffbe8', 4.5);
    for (; this.acc >= 1; this.acc--) {
      const up = rand(3, 4.8) * power, sp = rand(0, 0.55);
      const a = rand(0, Math.PI * 2);
      const r = Math.random();
      this.sparks.spawn(x, 0.38, z, Math.cos(a) * sp, up, Math.sin(a) * sp, rand(0.8, 1.4),
        r < 0.2 ? white : r < 0.6 ? gold : orange, rand(0.025, 0.055), 0.7, -5.5, Math.random() < 0.15 ? 3 : 2);
    }
  }
}

// ---------- chakri (ground spinner) ----------
class Chakri {
  constructor(parent, sparks, x, z, delay) {
    this.sparks = sparks; this.t = -delay; this.acc = 0; this.home = new THREE.Vector2(x, z);
    this.g = new THREE.Group(); this.g.position.set(x, 0.03, z); parent.add(this.g);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.028, 12, 32), new THREE.MeshStandardMaterial({ color: 0x2e8b57, roughness: 0.6 }));
    wheel.rotation.x = Math.PI / 2; this.g.add(wheel);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 12), new THREE.MeshStandardMaterial({ color: 0xf2c14e, metalness: 0.5, roughness: 0.4 }));
    this.g.add(hub);
    this.light = new THREE.PointLight(0x9dff7a, 0, 3); this.light.position.y = 0.3; this.g.add(this.light);
    this.angle = 0;
  }
  update(dt) {
    this.t += dt;
    const cycle = this.t % 9, on = this.t > 0 && cycle < 7;
    const power = on ? Math.min(1, cycle / 0.5) : 0;
    this.angle += dt * 26 * power; this.g.rotation.y = this.angle;
    this.g.position.x = this.home.x + Math.sin(this.t * 1.3) * 0.12 * power;
    this.g.position.z = this.home.y + Math.cos(this.t * 1.7) * 0.08 * power;
    this.light.intensity = power * (3 + Math.random() * 2);
    if (!on) return;
    this.acc += dt * 480 * RATE;
    const cols = [hdr('#9dff7a', 3), hdr('#ffd36b', 3.2), hdr('#ff5a3b', 2.8), hdr('#ffffff', 4)];
    for (; this.acc >= 1; this.acc--) {
      const a = this.angle + rand(0, Math.PI * 2), cx = this.g.position.x, cz = this.g.position.z;
      const px = cx + Math.cos(a) * 0.14, pz = cz + Math.sin(a) * 0.14, s = rand(1.8, 3.4);
      this.sparks.spawn(px, 0.05, pz, -Math.sin(a) * s + Math.cos(a) * 0.4, rand(0.2, 1.2), Math.cos(a) * s + Math.sin(a) * 0.4,
        rand(0.25, 0.6), pick(cols), rand(0.025, 0.045), 1.6, -3, 2);
    }
  }
}

// ---------- rockets with shaped bursts ----------
class Rockets {
  constructor(parent, sparks, plan, theme) {
    this.sparks = sparks; this.plan = plan; this.list = []; this.timer = 0.4;
    this.colors = [...new Set([...theme.confetti, ...SHELL_COLORS])];
    this.sky = new THREE.PointLight(0xffffff, 0, 30); parent.add(this.sky);
    // the whole night sky lights up on each burst; lightning shells give a sharp double flicker
    this.flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(80, 50), this.flashMat); this.flash.position.set(0, 4, -12); parent.add(this.flash);
    this.flashT = 9; this.flashK = 0;
  }
  skyFlash(color, strength) { this.flashMat.color.set(color); this.flashT = 0; this.flashK = strength; }
  launch() {
    const color = pick(this.colors);
    this.list.push({ p: new THREE.Vector3(rand(-3.8, 3.8), 0, rand(-5.5, -2.5)), v: new THREE.Vector3(rand(-0.5, 0.5), rand(4.4, 5.4), rand(-0.2, 0.2)),
      t: 0, fuse: rand(0.7, 1.0), color, shape: pick(this.plan.shells) });
    playWhoosh();
  }
  burst(r) {
    const S = this.sparks, { x, y, z } = r.p, c = hdr(r.color, 3), c2 = hdr(pick(this.colors), 3);
    const N = Math.round(200 * RATE);
    const add = (dx, dy, dz, speed, opts = {}) => S.spawn(x, y, z, dx * speed, dy * speed, dz * speed,
      opts.life ?? rand(1.4, 2.0), opts.color ?? c, opts.size ?? rand(0.045, 0.065), opts.drag ?? 1.4, opts.grav ?? -1.1, opts.flags ?? 2);
    const dir = new THREE.Vector3();
    switch (r.shape) {
      case 'ring': {
        const n = new THREE.Vector3().randomDirection(), u = new THREE.Vector3(1, 0, 0).cross(n).normalize(), w = n.clone().cross(u);
        for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; dir.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a)); add(dir.x, dir.y, dir.z, rand(2.5, 2.7)); }
        for (let i = 0; i < N / 3; i++) { dir.randomDirection(); add(dir.x, dir.y, dir.z, rand(0.3, 0.9), { color: c2 }); }
        break;
      }
      case 'heart':
        for (let i = 0; i < N; i++) {
          const t = (i / N) * Math.PI * 2;
          const hx = 16 * Math.sin(t) ** 3, hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
          add(hx / 17, hy / 17, rand(-0.05, 0.05), 2.6, { color: hdr(pick(['#ff3b6b', '#ff7aa2', '#ff1f4f']), 3.2), grav: -0.6 });
        }
        break;
      case 'willow':
        for (let i = 0; i < N * 0.8; i++) { dir.randomDirection(); add(dir.x, dir.y, dir.z, rand(1.6, 2.3), { color: hdr('#ffc46b', 2.6), life: rand(2.6, 3.4), drag: 1.9, grav: -0.55, size: 0.04 }); }
        break;
      case 'crackle':
        for (let i = 0; i < N; i++) { dir.randomDirection(); add(dir.x, dir.y, dir.z, rand(2, 2.7), { color: hdr('#ffe9b0', 3), life: rand(0.9, 1.4), flags: 3 }); }
        break;
      case 'lightning': {   // jagged electric branches that flash and crackle, like lightning blooming in the sky
        const white = hdr('#d8ecff', 6), tint = hdr(pick(['#9ad0ff', '#c9a6ff', '#ffffff']), 5);
        const bolt = (px, py, pz, d, len, depth) => {
          for (let s = 0; s < len; s++) {
            d.x += rand(-0.55, 0.55); d.y += rand(-0.55, 0.55); d.z += rand(-0.2, 0.2); d.normalize();
            const step = rand(0.14, 0.26);
            for (let q = 0; q < 4; q++) { const f = q / 4;
              S.spawn(px + d.x * step * f, py + d.y * step * f, pz + d.z * step * f, 0, 0, 0, rand(0.18, 0.42) + s * 0.015, q ? tint : white, rand(0.035, 0.05), 6, -0.2, 2); }
            px += d.x * step; py += d.y * step; pz += d.z * step;
            if (depth < 2 && Math.random() < 0.22) bolt(px, py, pz, d.clone().add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), 0)).normalize(), Math.round(len * 0.5), depth + 1);
          }
        };
        const arms = IS_PHONE ? 6 : 8;
        for (let a = 0; a < arms; a++) { const ang = (a / arms) * Math.PI * 2 + rand(-0.3, 0.3); bolt(x, y, z, new THREE.Vector3(Math.cos(ang), Math.sin(ang), rand(-0.2, 0.2)), IS_PHONE ? 7 : 9, 0); }
        for (let i = 0; i < N / 3; i++) { dir.randomDirection(); add(dir.x, dir.y, dir.z, rand(0.6, 1.6), { color: hdr('#ffffff', 5), life: rand(0.4, 0.9), flags: 3 }); }
        this.skyFlash('#bcd8ff', 0.32);
        break;
      }
      case 'multi':
        for (let i = 0; i < N; i++) { dir.randomDirection(); add(dir.x, dir.y, dir.z, rand(2.3, 2.7), { color: i % 2 ? c : c2 }); }
        break;
      default: // peony, with a bright core
        for (let i = 0; i < N; i++) { dir.randomDirection(); add(dir.x, dir.y, dir.z, rand(2.3, 2.75), { flags: Math.random() < 0.25 ? 3 : 2 }); }
        for (let i = 0; i < N / 4; i++) { dir.randomDirection(); add(dir.x, dir.y, dir.z, rand(0.4, 1), { color: hdr('#ffffff', 4), life: rand(0.5, 0.9) }); }
    }
    this.sky.position.copy(r.p); this.sky.color.set(r.color); this.sky.intensity = 60;
    if (r.shape !== 'lightning') this.skyFlash(r.color, 0.03);
    playBang(-r.p.z);
  }
  update(dt) {
    this.timer -= dt;
    if (this.timer <= 0) { this.launch(); if (Math.random() < 0.25) this.launch(); this.timer = rand(...this.plan.gap); }
    this.sky.intensity *= Math.max(0, 1 - dt * 6);
    this.flashT += dt;   // two quick flickers, then fade
    const f = this.flashT, env = f < 0.06 ? 1 : f < 0.12 ? 0.25 : f < 0.18 ? 0.8 : Math.max(0, 0.8 - (f - 0.18) * 3);
    this.flashMat.opacity = this.flashK * env;
    const trail = hdr('#ffb070', 2.2);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const r = this.list[i]; r.t += dt;
      r.v.y -= 3 * dt; r.p.addScaledVector(r.v, dt);
      for (let k = 0; k < 5; k++) this.sparks.spawn(r.p.x, r.p.y, r.p.z, rand(-0.25, 0.25), rand(-0.8, -0.2), rand(-0.25, 0.25), rand(0.25, 0.55), trail, 0.03, 2, -1, 2);
      if (r.t >= r.fuse) { this.burst(r); this.list.splice(i, 1); }
    }
  }
  clear() { this.list.length = 0; this.sky.intensity = 0; this.timer = 0.4; this.flashMat.opacity = 0; this.flashT = 9; }
}

// ---------- rising things: balloons, hearts, sky lanterns ----------
function starGeometry() {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.24 : 0.55; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 6 });
  g.center(); return g;
}
function heartGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, 0.25); s.bezierCurveTo(0, 0.3, -0.05, 0.45, -0.25, 0.45); s.bezierCurveTo(-0.55, 0.45, -0.55, 0.1, -0.55, 0.1);
  s.bezierCurveTo(-0.55, -0.1, -0.35, -0.32, 0, -0.5); s.bezierCurveTo(0.35, -0.32, 0.55, -0.1, 0.55, 0.1);
  s.bezierCurveTo(0.55, 0.1, 0.55, 0.45, 0.25, 0.45); s.bezierCurveTo(0.1, 0.45, 0, 0.3, 0, 0.25);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 6, curveSegments: 24 });
  g.center(); return g;
}

class Risers {
  constructor(parent, kind, colors, foil = 'star') {
    this.items = []; this.kind = kind;
    const n = kind === 'balloon' ? 12 : kind === 'heart' ? 14 : 9;
    const heartGeo = kind === 'heart' ? heartGeometry() : null;
    for (let i = 0; i < n; i++) {
      const g = new THREE.Group(); let flame = null, body;
      if (kind === 'balloon') {
        // Gen Z party balloons: mirror-chrome, soft matte pastel, and foil stars / hearts
        const col = new THREE.Color(colors[i % colors.length]);
        const type = i % 4 === 3 ? 'foil' : i % 2 ? 'matte' : 'chrome';
        const mat = type === 'matte'
          ? new THREE.MeshPhysicalMaterial({ color: col.clone().lerp(new THREE.Color('#ffffff'), 0.25), roughness: 0.55, clearcoat: 0.6, clearcoatRoughness: 0.4, sheen: 0.5, sheenColor: new THREE.Color('#ffffff') })
          : new THREE.MeshPhysicalMaterial({ color: col, metalness: 1, roughness: type === 'foil' ? 0.22 : 0.06, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.6 });
        if (type === 'foil') {
          body = new THREE.Mesh(foil === 'heart' ? heartGeometry() : starGeometry(), mat);
          body.scale.setScalar(foil === 'heart' ? 0.42 : 0.5); if (foil === 'heart') body.rotation.z = Math.PI;
          g.add(body);
        } else {
          body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 40, 28), mat);
          body.scale.set(1, 1.15, 1); g.add(body);
          const knot = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.06, 12), mat); knot.position.y = -0.27; knot.rotation.x = Math.PI; g.add(knot);
        }
        const pts = Array.from({ length: 18 }, (_, k) => new THREE.Vector3(Math.sin(k * 1.3) * 0.035, -0.28 - k * 0.04, Math.cos(k * 1.3) * 0.035));   // curly ribbon
        g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.8 })));
        g.scale.setScalar(rand(0.85, 1.25));
      } else if (kind === 'heart') {
        body = new THREE.Mesh(heartGeo, new THREE.MeshPhysicalMaterial({ color: pick(['#ff2d55', '#ff6b8b', '#e0003a', '#ff9bb3']), roughness: 0.25, clearcoat: 1 }));
        body.rotation.z = Math.PI; g.add(body); g.scale.setScalar(rand(0.25, 0.45));
      } else {  // sky lantern
        body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.34, 20, 1, true),
          new THREE.MeshStandardMaterial({ color: 0xffb35a, emissive: 0xff7a1a, emissiveIntensity: 1.6, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }));
        g.add(body);
        flame = new THREE.Sprite(flameMat(5)); flame.position.y = -0.12; flame.scale.setScalar(0.18); g.add(flame);
      }
      parent.add(g);
      this.items.push({ g, body, flame, phase: rand(0, 6.28), speed: kind === 'lantern' ? rand(0.25, 0.4) : rand(0.35, 0.6) });
    }
    this.items.forEach(it => this.reset(it, true));
  }
  reset(it, first) {
    // start beyond the floor's edge (behind or to the sides) so they don't pop up through the floor
    const side = Math.random() < 0.5;
    it.g.position.set(side ? pick([-1, 1]) * rand(2.6, 4.2) : rand(-4, 4), first ? rand(-2.5, 1) : -1.2, side ? rand(-3, 0) : rand(-5.5, -2.8));
    it.g.visible = true;
  }
  update(t, dt) {
    for (const it of this.items) {
      it.g.position.y += it.speed * dt;
      it.g.position.x += Math.sin(t * 0.8 + it.phase) * 0.15 * dt;
      it.g.rotation.z = Math.sin(t * 1.1 + it.phase) * 0.12;
      if (this.kind === 'heart') it.g.rotation.y = t * 0.8 + it.phase;
      if (it.flame) { it.flame.scale.setScalar(0.16 + Math.random() * 0.05); it.body.material.emissiveIntensity = 1.4 + Math.random() * 0.4; }
      if (it.g.position.y > 7) this.reset(it, false);
    }
  }
}

// ---------- diyas (oil lamps) ----------
class Diyas {
  constructor(parent) {
    this.flames = [];
    const clay = new THREE.MeshStandardMaterial({ color: 0xa8461f, roughness: 0.8 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xf2c14e, metalness: 0.7, roughness: 0.3 });
    const N = 7;
    for (let i = 0; i < N; i++) {
      // arc of lamps behind the gift, so the message text never covers them
      const a = Math.PI * (1.08 + 0.84 * (i / (N - 1)));
      const g = new THREE.Group(); g.position.set(Math.cos(a) * 2.3, 0, -0.5 + Math.sin(a) * 1.0);
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), clay);
      bowl.scale.set(1.3, 0.7, 1); bowl.position.y = 0.065; g.add(bowl);   // bottom hemisphere = bowl opening upward
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.01, 8, 32), gold); rim.rotation.x = Math.PI / 2; rim.scale.set(1.3, 1, 1); rim.position.y = 0.065; g.add(rim);
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 8), new THREE.MeshBasicMaterial({ color: hdr('#ffb347', 5), toneMapped: false }));
      flame.scale.set(1, 2.2, 1); flame.position.set(0.07, 0.1, 0); g.add(flame);
      const halo = new THREE.Sprite(flameMat(1.5)); halo.position.copy(flame.position); halo.scale.setScalar(0.22); g.add(halo);
      parent.add(g); this.flames.push({ flame, halo, p: rand(0, 6) });
    }
    this.light = new THREE.PointLight(0xffa040, 4, 5); this.light.position.set(0, 0.5, -0.8); parent.add(this.light);
  }
  update(t) {
    for (const f of this.flames) { const k = 1 + Math.sin(t * 15 + f.p) * 0.1 + Math.sin(t * 27 + f.p) * 0.05; f.flame.scale.set(1 / k, 2.2 * k, 1 / k); f.halo.scale.setScalar(0.2 + 0.03 * k); }
    this.light.intensity = 4 + Math.sin(t * 19) * 0.5;
  }
}

// ---------- public API ----------
export function createCelebration(stage, occasion, theme) {
  const plan = PLANS[occasion] || PLANS.special;
  const root = new THREE.Group(); root.visible = false; stage.scene.add(root);
  const sparks = new Sparks(root);
  const parts = [];
  if (plan.sparklers) { parts.push(new Sparkler(root, sparks, -1.5, 0.3, 0.22), new Sparkler(root, sparks, 1.5, 0.3, -0.22)); }
  if (plan.anar) { parts.push(new Anar(root, sparks, -2.3, -0.4, 1.2), new Anar(root, sparks, 2.3, -0.4, 1.8)); }
  if (plan.chakri) parts.push(new Chakri(root, sparks, -0.95, -1.2, 2.5), new Chakri(root, sparks, 0.95, -1.2, 3.4));
  const rockets = new Rockets(root, sparks, plan, theme);
  const risers = [];
  if (plan.balloons) risers.push(new Risers(root, 'balloon', plan.balloons, plan.foil));
  if (plan.hearts) risers.push(new Risers(root, 'heart'));
  if (plan.lanterns) risers.push(new Risers(root, 'lantern'));
  const diyas = plan.diyas ? new Diyas(root) : null;
  const couples = plan.couples ? new Couples(root) : null;
  const party = plan.party ? new Party(root) : null;
  const yearSky = plan.yearSky ? new YearSky(root, p => {   // the new year has formed: big bursts around it
    rockets.burst({ p: p.clone().add(new THREE.Vector3(0, 0.3, -0.5)), color: '#ffd23f', shape: 'ring' });
    rockets.burst({ p: p.clone().add(new THREE.Vector3(-2.2, -0.4, -0.8)), color: '#ffffff', shape: 'lightning' });
    rockets.burst({ p: p.clone().add(new THREE.Vector3(2.2, -0.4, -0.8)), color: '#ffd23f', shape: 'peony' });
  }) : null;

  let active = false, startedAt = 0;
  return {
    start(t) { active = true; startedAt = t; root.visible = true; if (plan.sparklers) startFizz(); },
    stop() {
      active = false; root.visible = false; sparks.clear(); rockets.clear(); stopFizz();
      parts.forEach(p => { if ('burn' in p) p.burn = 0; if ('t' in p) p.t = -1.5; });
      risers.forEach(r => r.items.forEach(it => r.reset(it, true)));
      yearSky?.reset();
    },
    update(t, dt) {
      if (!active) return;
      const k = t - startedAt;
      parts.forEach(p => p.update(dt));
      if (k > 0.7) rockets.update(dt);
      risers.forEach(r => r.update(t, dt));
      diyas?.update(t);
      couples?.update(k, dt, stage.camera);
      party?.update(k, dt, stage.camera);
      yearSky?.update(k, dt, stage.camera);
      sparks.update(dt, stage.camera, stage.renderer);
    },
  };
}
