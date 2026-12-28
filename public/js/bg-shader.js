// Cinematic animated backgrounds, one look per occasion, drawn by a single full-screen shader:
// sky gradient + glow behind the subject, drifting bokeh lights (round, or heart-shaped for love occasions),
// sweeping spotlight beams, twinkling stars, soft nebula clouds and a vignette.
// Used by the 3D scenes (scenes.js, through three.js) and by plain pages like the dashboard (mountCinematicBg).

// Colours are sRGB hex; amounts are 0..1. sweep = how lively the spotlights move (party = high).
export const BG_THEMES = {
  gift:        { name: 'Velvet Gold',     top: '#06030a', horizon: '#2a0e16', glow: '#a2452e', b1: '#ffd59a', b2: '#fff1dc', b3: '#ff9e6b', ray: '#ffd7a0', neb: '#3a1018', bokeh: 0.6,  rays: 0.5, stars: 0.2, nebula: 0.25, heart: 0, sweep: 0.1 },
  newyear:     { name: 'Night Sky',       top: '#000106', horizon: '#081033', glow: '#1c2a6e', b1: '#ffd36b', b2: '#dfe6ff', b3: '#ff9b4a', ray: '#ffcf8a', neb: '#24306a', bokeh: 0.08, rays: 0,    stars: 1.0,  nebula: 0.55, heart: 0, sweep: 0, night: 1 },
  valentine:   { name: 'Rose Night',      top: '#0e0107', horizon: '#560622', glow: '#e01f5e', b1: '#ff4d7e', b2: '#ffb3c9', b3: '#ff1f4f', ray: '#ff7aa2', neb: '#7a0b33', bokeh: 1.0,  rays: 0.4,  stars: 0.25, nebula: 0.5,  heart: 1, sweep: 0.12 },
  birthday:    { name: 'Party Lights',    top: '#05031a', horizon: '#1f0c55', glow: '#13a6d8', b1: '#ff5fb0', b2: '#5fe4ff', b3: '#ffd36b', ray: '#9fd8ff', neb: '#3a1080', bokeh: 1.0,  rays: 0.85, stars: 0.35, nebula: 0.45, heart: 0, sweep: 0.9 },
  anniversary: { name: 'Champagne Gold',  top: '#08050f', horizon: '#2a1a0c', glow: '#b9853a', b1: '#ffd98a', b2: '#fff1d2', b3: '#e9b45c', ray: '#ffd79a', neb: '#4a2a12', bokeh: 0.85, rays: 0.65, stars: 0.45, nebula: 0.3,  heart: 0.35, sweep: 0.12 },
  festival:    { name: 'Festival Lights', top: '#0a0418', horizon: '#33110a', glow: '#d9600f', b1: '#ffb43a', b2: '#ffe27a', b3: '#ff5a1f', ray: '#ffb15c', neb: '#5a1630', bokeh: 1.0,  rays: 0.35, stars: 0.6,  nebula: 0.4,  heart: 0, sweep: 0.2 },
  special:     { name: 'Royal Blue',      top: '#02061a', horizon: '#0e2a6e', glow: '#3f7bff', b1: '#9cc2ff', b2: '#ffffff', b3: '#ffd36b', ray: '#a9c8ff', neb: '#1a2a80', bokeh: 0.8,  rays: 0.75, stars: 0.7,  nebula: 0.5,  heart: 0, sweep: 0.35 },
};
export const BG_ORDER = ['newyear', 'valentine', 'birthday', 'anniversary', 'festival', 'special'];

// Everything is computed in linear colour; the host converts to the screen.
export const BG_GLSL = /* glsl */`
uniform float uTime, uAspect, uShape, uSweep, uNight;
uniform vec3 uTop, uHorizon, uGlow, uB1, uB2, uB3, uRay, uNeb;
uniform vec4 uAmt;   // x bokeh, y rays, z stars, w nebula

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * vnoise(p); p *= 2.03; a *= 0.5; } return v; }
float dot2(vec2 v) { return dot(v, v); }
// iq's heart distance (heart spans y 0..1)
float heartSdf(vec2 p) {
  p.x = abs(p.x);
  if (p.y + p.x > 1.0) return sqrt(dot2(p - vec2(0.25, 0.75))) - sqrt(2.0) / 4.0;
  return sqrt(min(dot2(p - vec2(0.0, 1.0)), dot2(p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
}

vec3 bokehLayer(vec2 uv, float scale, float speed, float seed, float blur, float dens) {
  vec2 p = uv * scale;
  p.y -= uTime * speed; p.x += sin(uTime * 0.11 + seed) * 0.55 + sin(uTime * 0.23 + seed * 2.0) * 0.15;
  vec2 id = floor(p), f = fract(p) - 0.5;
  float r = h21(id + seed);
  if (r > dens) return vec3(0.0);
  vec2 q = f - (vec2(h21(id + seed + 1.3), h21(id + seed + 7.1)) - 0.5) * 0.45;
  float size = 0.1 + 0.16 * h21(id + seed + 3.7);
  float dC = length(q) - size;
  vec2 hq = q / (size * 1.25); float dH = heartSdf(vec2(hq.x, -hq.y + 0.55)) * size * 1.25;
  float d = mix(dC, dH, uShape);
  float disc = smoothstep(blur, -blur, d);
  float rim = smoothstep(blur * 1.6, 0.0, abs(d + blur * 0.7)) * (0.5 - blur * 3.0);   // real lens bokeh has a brighter edge
  float tw = 0.55 + 0.45 * sin(uTime * (0.4 + r * 1.6) + r * 40.0);
  float k = fract(r * 7.13);
  vec3 col = k < 0.34 ? uB1 : k < 0.67 ? uB2 : uB3;
  return col * (disc * 0.5 + rim) * tw;
}

float beams(vec2 uv) {
  vec2 d = uv - vec2(0.0, 1.35);
  float ang = atan(d.x, -d.y), s = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float a0 = (fi - 1.5) * 0.36 + sin(uTime * (0.18 + uSweep * 0.6) + fi * 1.7) * (0.12 + uSweep * 0.32);
    float w = 0.07 + 0.03 * sin(fi * 2.3);
    s += smoothstep(w, 0.0, abs(ang - a0)) * (0.55 + 0.45 * sin(fi * 3.1 + uTime * 0.35));
  }
  return s * smoothstep(3.0, 0.3, length(d)) * (0.8 + 0.2 * fbm(uv * 3.0 + uTime * 0.1));   // dusty, fading with distance
}

// uv: centred, y from -1 (bottom) to 1 (top), x scaled by aspect
vec3 cinematic(vec2 uv) {
  vec3 col = mix(uHorizon, uTop, smoothstep(-0.35, 0.95, uv.y));
  col += uNeb * smoothstep(0.42, 0.85, fbm(uv * 1.5 + vec2(uTime * 0.04, sin(uTime * 0.05) * 0.3) + fbm(uv * 2.0 - uTime * 0.03) * 0.6)) * uAmt.w * smoothstep(-0.5, 0.7, uv.y) * 0.9;
  vec2 sp = uv * 55.0; vec2 sid = floor(sp); float sr = h21(sid + 11.0);
  float star = step(1.0 - 0.018 * uAmt.z, sr) * smoothstep(0.12, 0.0, length(fract(sp) - 0.5)) * (0.4 + 0.6 * sin(uTime * (1.0 + sr * 3.0) + sr * 90.0));
  col += vec3(1.0, 0.95, 0.9) * max(star, 0.0) * smoothstep(-0.3, 0.5, uv.y) * 1.2;
  if (uNight > 0.0) {   // real night sky: dense twinkling stars, a milky way band, a moon, shooting stars, a city skyline
    float band = exp(-abs(uv.y - 0.55 + uv.x * 0.35) * 3.2) * smoothstep(-0.2, 0.6, uv.y);
    col += vec3(0.45, 0.55, 1.0) * band * fbm(uv * 4.0 + vec2(uTime * 0.01, 0.0)) * 0.16 * uNight;
    for (int L = 0; L < 2; L++) {
      float sc = L == 0 ? 120.0 : 210.0;
      vec2 q = uv * sc; vec2 id = floor(q); float rr = h21(id + 31.0 + float(L) * 9.0);
      float dens = (L == 0 ? 0.035 : 0.06) + band * 0.12;
      float tw = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (1.5 + rr * 4.0) + rr * 70.0), 2.0);
      col += vec3(0.9, 0.95, 1.0) * step(1.0 - dens, rr) * smoothstep(0.22, 0.0, length(fract(q) - 0.5)) * tw * (L == 0 ? 1.4 : 0.8) * uNight * smoothstep(-0.25, 0.3, uv.y);
    }
    vec2 mc = vec2(-0.62 * min(uAspect, 1.6), 0.7); float md = length(uv - mc);
    float moon = smoothstep(0.105, 0.098, md) * (1.0 - 0.25 * fbm((uv - mc) * 22.0));               // full moon with soft craters
    col += vec3(1.0, 0.96, 0.86) * moon * 1.6 * uNight + vec3(0.5, 0.6, 1.0) * exp(-md * 7.0) * 0.18 * uNight;
    float sc = floor(uTime / 3.7), ph = fract(uTime / 3.7);                                          // a shooting star every ~4 s
    vec2 s0 = vec2((h21(vec2(sc, 3.0)) - 0.2) * uAspect * 1.6, 0.55 + 0.4 * h21(vec2(sc, 9.0)));
    vec2 sd = normalize(vec2(-1.0, -0.42)), sp2 = s0 + sd * ph * 1.4, rel = uv - sp2;
    float along = dot(rel, sd), across = abs(rel.x * sd.y - rel.y * sd.x);
    col += vec3(0.9, 0.95, 1.0) * smoothstep(0.004, 0.0, across) * smoothstep(-0.35, 0.0, along) * step(along, 0.0) * (1.0 + along * 2.8) * smoothstep(0.0, 0.1, ph) * smoothstep(0.55, 0.3, ph) * 2.0 * uNight;
    float bx = floor(uv.x * 14.0), bh = -0.19 + 0.025 + 0.11 * pow(h21(vec2(bx, 4.0)), 2.0);   // distant city skyline
    if (uv.y < bh && uv.y > -0.34) {
      vec2 g = vec2(uv.x * 110.0, uv.y * 80.0); vec2 w = fract(g);
      float lit = step(0.9, h21(floor(g))) * step(uv.y, bh - 0.012);
      col = mix(col, vec3(0.003, 0.004, 0.012) + vec3(1.0, 0.78, 0.45) * lit * step(0.35, w.x) * step(0.4, w.y) * 0.16, uNight);
    }
  }
  float breathe = 0.85 + 0.15 * sin(uTime * 0.9) + 0.06 * sin(uTime * 2.3);
  col += uGlow * exp(-length((uv - vec2(0.0, -0.05)) * vec2(0.75, 1.25)) * 2.0) * 0.75 * breathe;   // glow behind the subject
  col += uGlow * 0.18 * exp(-abs(uv.y + 0.18) * 10.0);                                        // horizon haze
  col += uRay * beams(uv) * uAmt.y * 0.32;
  vec3 bk = bokehLayer(uv, 2.2, 0.06, 1.0, 0.06, 0.32 * uAmt.x)
          + bokehLayer(uv, 3.6, 0.1, 17.0, 0.035, 0.38 * uAmt.x) * 0.8
          + bokehLayer(uv, 6.0, 0.16, 41.0, 0.02, 0.42 * uAmt.x) * 0.6;
  col += bk * uAmt.x * 0.8 * mix(0.35, 1.0, smoothstep(-0.85, 0.15, uv.y));   // fewer lights behind the text area
  col *= mix(0.45, 1.0, smoothstep(-1.05, -0.15, uv.y));                                     // darker floor for depth
  float ph = fract(uTime / 9.0), fx = mix(-2.2, 2.2, ph) * max(uAspect, 1.0);               // every 9 s
  float flare = exp(-abs(uv.x - fx - uv.y * 0.35) * 6.0) * smoothstep(0.0, 0.15, ph) * smoothstep(0.6, 0.35, ph);
  col += mix(uGlow, vec3(1.0, 0.92, 0.8), 0.5) * flare * 0.22;
  vec2 v = uv / vec2(max(uAspect, 1.0), 1.0);
  col *= 1.0 - 0.45 * smoothstep(0.55, 1.45, length(v));                                       // vignette
  return col;
}
`;

// sRGB hex -> linear rgb
function lin(hex) {
  const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => v / 255);
  return c.map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
}
const COLOR_KEYS = { uTop: 'top', uHorizon: 'horizon', uGlow: 'glow', uB1: 'b1', uB2: 'b2', uB3: 'b3', uRay: 'ray', uNeb: 'neb' };

// Blends two themes (m = 0..1) into plain numbers for the uniforms.
export function bgParams(a, b, m) {
  const A = BG_THEMES[a] || BG_THEMES.gift, B = BG_THEMES[b] || BG_THEMES.gift, mix = (x, y) => x + (y - x) * m;
  const out = {};
  for (const [u, k] of Object.entries(COLOR_KEYS)) { const ca = lin(A[k]), cb = lin(B[k]); out[u] = ca.map((v, i) => mix(v, cb[i])); }
  out.uAmt = [mix(A.bokeh, B.bokeh), mix(A.rays, B.rays), mix(A.stars, B.stars), mix(A.nebula, B.nebula)];
  out.uShape = mix(A.heart, B.heart); out.uSweep = mix(A.sweep, B.sweep); out.uNight = mix(A.night || 0, B.night || 0);
  return out;
}

// ---------- full-page background for plain pages (dashboard), plain WebGL, no three.js ----------
export function mountCinematicBg(themeName) {
  const canvas = document.createElement('canvas');
  canvas.className = 'cine-bg'; canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) { canvas.remove(); return null; }
  const vs = 'attribute vec2 p; varying vec2 vUv; void main(){ vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }';
  const fs = `precision highp float; varying vec2 vUv;${BG_GLSL}
    void main(){
      vec2 uv = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.0;
      vec3 c = cinematic(uv) * 0.85;
      c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);        // ACES tone map
      gl_FragColor = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);   // to screen (sRGB)
    }`;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { canvas.remove(); return null; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(prog, n);
  const params = bgParams(themeName, themeName, 1);
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) (v.length === 4 ? gl.uniform4fv : gl.uniform3fv).call(gl, U(k), v); else gl.uniform1f(U(k), v);
  }
  const uTime = U('uTime'), uAspect = U('uAspect');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // up to 4K like the 3D scenes: native sharpness (capped at 3840x2160 pixels), lowered if the device struggles
  const MAX_PIXELS = 3840 * 2160, NATIVE = Math.min(devicePixelRatio || 1, 3);
  let quality = NATIVE, frames = 0, acc = 0, lastNow = 0;
  let raf = 0, t0 = performance.now();
  function resize() {
    const w = innerWidth, h = innerHeight, s = Math.max(0.75, Math.min(quality, Math.sqrt(MAX_PIXELS / (w * h))));
    canvas.width = Math.round(w * s); canvas.height = Math.round(h * s);
    gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform1f(uAspect, w / h);
  }
  function draw(now) {
    const d = lastNow ? (now - lastNow) / 1000 : 0; lastNow = now;
    if (d > 0 && d < 0.25 && (frames++, acc += d) > 2) {
      const fps = frames / acc; frames = 0; acc = 0;
      if (fps < 42 && quality > 1) { quality = Math.max(1, quality - 0.25); resize(); }
    }
    gl.uniform1f(uTime, (now - t0) / 1000 + 20);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!still) raf = requestAnimationFrame(draw);
  }
  addEventListener('resize', () => { resize(); if (still) draw(performance.now()); });
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(raf);
    if (!document.hidden && !still) raf = requestAnimationFrame(draw);
  });
  resize(); raf = requestAnimationFrame(draw);
  return { canvas, theme: BG_THEMES[themeName] };
}

// Picks a different theme from last time (remembered on this device).
export function nextRotatingTheme(key = 'bgTheme') {
  let last = null; try { last = localStorage.getItem(key); } catch {}
  const pool = BG_ORDER.filter(k => k !== last);
  const pick = pool[Math.floor(Math.random() * pool.length)];
  try { localStorage.setItem(key, pick); } catch {}
  return pick;
}
