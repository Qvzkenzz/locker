// The big view: a full low-poly landscape for each zone, far beyond the road. Mountains, forests, villages, a harbour, a city.
import * as THREE from 'three';
import { SKY, U, geometry } from './gfx.js';
import more from './vista2.js';
import { clamp, lerp, smooth, hash } from './world.js';

export const BASE = -120;   // sea level, relative to the eye at the top of a zone
const V = (x, y, z) => [x, y, z], C = h => new THREE.Color(h), mix = (a, b, t) => a.clone().lerp(b, clamp(t, 0, 1));
const h2 = (x, y) => { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(h2(i, j), h2(i + 1, j), u), lerp(h2(i, j + 1), h2(i + 1, j + 1), u), v); };
const fbm = (x, y, o = 4) => { let s = 0, a = .5, k = 0; for (let i = 0; i < o; i++) { s += a * noise(x, y); k += a; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= .5; } return s / k; };
const ridge = (x, y, o = 4) => { let s = 0, a = .5, k = 0, w = 1; for (let i = 0; i < o; i++) { let n = 1 - Math.abs(2 * noise(x, y) - 1); n *= n; s += a * n * w; k += a; w = clamp(n * 1.6, 0, 1); x = x * 2.1 + 5.3; y = y * 2.1 + 11.9; a *= .5; } return s / k; };

const KIT = {};
/* ---------- a tiny modelling kit ---------- */
class Kit {
  constructor() { this.p = []; this.c = []; this.e = []; this.jobs = []; }
  /* set one of the Blender models down in the landscape */
  model(type, x, y, z, s = 1, rot = 0, tint, sy = 1) { const m = KIT[type] ||= (g => ({ p: g.attributes.position.array, c: g.attributes.color.array, a: g.attributes.aM.array, i: g.index.array }))(geometry(type)), k = Math.cos(rot) * s, n = Math.sin(rot) * s, t = tint && C(tint); for (const i of m.i) { const a = m.p[i * 3], b = m.p[i * 3 + 1], q = m.p[i * 3 + 2], l = m.a[i * 4], pt = t && m.a[i * 4 + 2] > .5; this.p.push(x + a * k + q * n, y + b * s * sy, z - a * n + q * k); this.c.push(m.c[i * 3] * (pt ? t.r : 1), m.c[i * 3 + 1] * (pt ? t.g : 1), m.c[i * 3 + 2] * (pt ? t.b : 1)); this.e.push(l === 9 ? 6 : l === 8 || l === 5 ? 2 : 0, 0); } }
  tri(a, b, c, col, e = 0, r = 0) { this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { this.c.push(col.r, col.g, col.b); this.e.push(e, r); } }
  quad(a, b, c, d, col, e, r) { this.tri(a, b, c, col, e, r); this.tri(a, c, d, col, e, r); }
  box(x, y, z, w, h, d, rot, col, top, e = 0, r = 0) { const s = Math.sin(rot), k = Math.cos(rot), P = (a, b, q) => V(x + a * w / 2 * k + b * d / 2 * s, y + q * h, z - a * w / 2 * s + b * d / 2 * k), q = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (let i = 0; i < 4; i++) { const [a, b] = q[i], [m, n] = q[(i + 1) % 4]; this.quad(P(a, b, 0), P(m, n, 0), P(m, n, 1), P(a, b, 1), col, e, r); } if (top) this.quad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), top); }
  cone(x, y, z, r, h, n, col, e = 0, a0 = 0, r2 = 0) { for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.2832, b = a0 + (i + 1) / n * 6.2832, A = V(x + Math.sin(a) * r, y, z + Math.cos(a) * r), B = V(x + Math.sin(b) * r, y, z + Math.cos(b) * r); if (r2) this.quad(A, B, V(x + Math.sin(b) * r2, y + h, z + Math.cos(b) * r2), V(x + Math.sin(a) * r2, y + h, z + Math.cos(a) * r2), col, e); else this.tri(A, B, V(x, y + h, z), col, e); } }
  house(x, y, z, w, d, h, rot, wall, roof, r, pitch = .5) { this.box(x, y - 6, z, w, h + 6, d, rot, wall, null, 1, r); const s = Math.sin(rot), k = Math.cos(rot), P = (a, b, q) => V(x + a * w * .55 * k + b * d * .55 * s, y + q, z - a * w * .55 * s + b * d * .55 * k), t = h + d * pitch; this.quad(P(-1, -1, h), P(1, -1, h), P(1, 0, t), P(-1, 0, t), roof); this.quad(P(1, 1, h), P(-1, 1, h), P(-1, 0, t), P(1, 0, t), roof); this.tri(P(1, -1, h), P(1, 1, h), P(1, 0, t), wall); this.tri(P(-1, 1, h), P(-1, -1, h), P(-1, 0, t), wall); }
  bar(a, b, w, col, e = 0) { this.quad(V(a[0], a[1] - w / 2, a[2]), V(b[0], b[1] - w / 2, b[2]), V(b[0], b[1] + w / 2, b[2]), V(a[0], a[1] + w / 2, a[2]), col, e); this.quad(V(a[0] - w / 2, a[1], a[2]), V(b[0] - w / 2, b[1], b[2]), V(b[0] + w / 2, b[1], b[2]), V(a[0] + w / 2, a[1], a[2]), col, e); }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aE', new THREE.Float32BufferAttribute(this.e, 2)); return g; }
}

/* ---------- the shape of the land ----------
   x is across, f is forward from where the zone starts. A corridor is kept low for the road; beyond it a bay opens towards the sea. */
const hollow = (f, o) => f < -140 ? 120 : f < 760 ? 190 + .56 * clamp(f + 20, 0, 440) : lerp(436, o.bay, smooth(760, 1080, f)) + 46 * Math.sin(f / 150 + o.k);
function land(o, x, f) {
  const cx = f > 700 ? 90 * Math.sin(f / 420 + o.k) * smooth(700, 1100, f) : 0, a = Math.abs(x - cx), w = hollow(f, o), m = smooth(w, w + o.rise, a), sd = x > 0 ? 7.3 : 0;
  const big = 1 + .5 * smooth(700, 1300, a) + .25 * smooth(900, 1700, f), n = o.sharp ? Math.pow(ridge(x / o.size + sd + o.k * 3, f / o.size, 5), o.sharp) * 1.55 : fbm(x / o.size + sd + o.k * 3, f / o.size, 4) * 1.15 - .12;
  let h = BASE - 16 + m * (24 + o.amp * n * big) + (fbm(x / 60 + 3, f / 60, 2) - .5) * 14 * m;
  for (const [px, pf, pr, ph] of o.peaks || []) { const q = Math.hypot(x - px, f - pf) / pr; if (q < 1) h = Math.max(h, BASE - 10 + ph * Math.pow(1 - q, o.sharp ? 1.18 : 1.6) * (1 + (ridge(x / 90, f / 90, 3) - .5) * .34 * q)); }
  for (const [px, pf, rx, rf, ph] of o.flats || []) { const q = Math.max(Math.abs(x - px) / rx, Math.abs(f - pf) / rf); if (q < 1.35) h = lerp(BASE + ph, h, smooth(1, 1.35, q)); }
  return h;
}
const STEP = 30, X0 = -1560, X1 = 1560, F0 = -780, F1 = 2010;
function terrain(K, o, paint) {
  const nx = Math.round((X1 - X0) / STEP), nf = Math.round((F1 - F0) / STEP), g = [], J = K.jobs;
  for (let j = 0; j <= nf; j++) J.push(() => { for (let i = 0; i <= nx; i++) { const x = X0 + (i + (h2(i, j) - .5) * .62) * STEP, f = F0 + (j + (h2(i + 91, j) - .5) * .62) * STEP; g.push([x, land(o, x, f), -f]); } });
  for (let j = 0; j < nf; j++) J.push(() => { for (let i = 0; i < nx; i++) {
    const a = g[j * (nx + 1) + i], b = g[j * (nx + 1) + i + 1], c = g[(j + 1) * (nx + 1) + i], d = g[(j + 1) * (nx + 1) + i + 1];
    for (const [p, q, r] of h2(i, j + 77) < .5 ? [[a, b, c], [b, d, c]] : [[a, b, d], [a, d, c]]) {
      if (Math.max(p[1], q[1], r[1]) < BASE - 2) continue; const mx = (p[0] + q[0] + r[0]) / 3, my = (p[1] + q[1] + r[1]) / 3, mz = (p[2] + q[2] + r[2]) / 3, ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2], nX = uy * vz - uz * vy, nY = uz * vx - ux * vz, nZ = ux * vy - uy * vx;
      K.tri(p, q, r, paint(mx, my - BASE, -mz, Math.abs(nY) / Math.hypot(nX, nY, nZ), h2(i * 2 + (p === b ? 1 : 0), j)));
    }
  } });
}
/* scatter things over the land where a test says yes */
let JOBS = null;
function sow(o, n, seed, box, ok, put) { const [x0, x1, f0, f1] = box; for (let i0 = 0; i0 < n; i0 += 60) JOBS.push(() => { for (let i = i0; i < Math.min(n, i0 + 60); i++) { const x = lerp(x0, x1, hash(i * 1.71 + seed)), f = lerp(f0, f1, hash(i * 2.93 + seed + 5)), y = land(o, x, f), up = y - BASE; if (up < 3) continue; const s = Math.abs(land(o, x + 12, f) - y) + Math.abs(land(o, x, f + 12) - y); if (ok(x, f, up, s / 12)) put(x, y, -f, hash(i * 3.7 + seed), i); } }); }
const fir = (K, x, y, z, s, col) => { K.cone(x, y - 1, z, s * .42, s * .72, 5, col, 0, x); K.cone(x, y + s * .42, z, s * .29, s * .66, 5, mix(col, C('#ffffff'), .06), 0, x + 1); };
const bush = (K, x, y, z, s, col) => { K.cone(x, y - 1, z, s * .34, s * .5, 5, col, 0, x, s * .5); K.cone(x, y + s * .5 - 1, z, s * .5, s * .5, 5, mix(col, C('#fff2c0'), .1), 0, x); };

/* ---------- five zones ---------- */
const MOVERS = [];
const Z = [
  { // The Summit: jagged peaks standing in a sea of cloud, a cable car, a village below
    k: 1.3, amp: 330, size: 430, sharp: 1.25, rise: 210, bay: 300, peaks: [[-520, 1180, 330, 470], [470, 1420, 300, 400], [700, 700, 260, 380], [-720, 520, 260, 400], [-90, 1890, 230, 250], [180, 1240, 95, 120]],
    build(K, o) {
      const rock = C('#6f7d99'), dark = C('#56627e'), snow = C('#f6faff'), ice = C('#cfe2f7');
      terrain(K, o, (x, h, f, up, r) => { const line = .66 - clamp((h - 60) / 420, 0, .22) + (r - .5) * .14; return up > line ? mix(snow, ice, r * .55) : mix(rock, dark, r); });
      sow(o, 2600, 3, [-1100, 1100, -200, 1500], (x, f, h, s) => h < 105 && s < .75 && fbm(x / 120, f / 120, 2) > .46, (x, y, z, r) => fir(K, x, y, z, 15 + r * 11, mix(C('#2d5a55'), C('#dbe8f2'), .18 + r * .3)));
      const A = V(-455, 130, -760), B = V(455, 95, -900); for (const dy of [0, 7]) K.bar([A[0], A[1] - dy, A[2]], [B[0], B[1] - dy, B[2]], 1.1, C('#3b4252')); for (const [x, y, z] of [A, B]) { K.box(x, y - 120, z, 9, 124, 9, .5, C('#59637a'), null); K.box(x, y - 2, z, 26, 12, 18, .15, C('#c8402f'), C('#f4f8ff'), 1, .4); }
      for (let i = 0; i < 6; i++) MOVERS.push({ zone: 0, make: g => { g.box(0, -13, 0, 11, 9, 9, 0, C(i % 2 ? '#e8432f' : '#f4b52e'), C('#ffffff'), 1, .9); g.bar(V(0, -4, 0), V(0, 0, 0), 1, C('#39404f')); }, move: (m, t) => { const u = ((t * .011 + i / 6) % 1) * 2, q = u < 1 ? u : 2 - u; m.position.set(lerp(A[0], B[0], q), lerp(A[1], B[1], q) - 14 * Math.sin(q * 3.1416) + (u < 1 ? 0 : -7), lerp(A[2], B[2], q)); } });
      const T = [C('#8a5a3c'), C('#a06a45'), C('#d9c7a8')]; sow(o, 300, 9, [-560, 640, 760, 1150], (x, f, h, s) => h < 70 && s < .6, (x, y, z, r, i) => { if (i % 4 === 0) K.house(x, y, z, 15, 12, 8, r * 6, T[i % 3], C('#f3f8ff'), r, .7); });
    }
  },
  { // Pine Pass: deep forest, a lake, waterfalls and a steam train on a stone viaduct
    k: 2.9, amp: 235, size: 400, sharp: .95, rise: 230, bay: 330, peaks: [[-600, 1250, 340, 390], [620, 1500, 330, 350], [-820, 420, 300, 330], [860, 620, 300, 340], [40, 1950, 300, 230], [-120, 1330, 105, 62]],
    build(K, o) {
      const g1 = C('#5f9d4c'), g2 = C('#3f7f45'), rock = C('#8b8a7c'), snow = C('#f4f8fb'), sand = C('#d8cf9f');
      terrain(K, o, (x, h, f, up, r) => h < 7 ? sand : h > 285 - r * 60 && up > .42 ? snow : up < .4 + r * .12 + h * .0006 ? mix(rock, C('#6d7466'), r) : mix(g1, g2, r * .6 + fbm(x / 170, f / 170, 2) * .6));
      const a = C('#2c6b43'), b = C('#4c9150'), c = C('#8db04a'); sow(o, 7200, 1, [-1200, 1200, -260, 1650], (x, f, h, s) => h > 9 && h < 230 && s < 1.05 && fbm(x / 110 + 4, f / 110, 3) > .47, (x, y, z, r, i) => i % 11 === 0 ? bush(K, x, y, z, 15 + r * 8, mix(c, b, r)) : fir(K, x, y, z, 17 + r * 15, mix(a, b, hash(i * 9.1))));
      // viaduct
      const st = C('#c0ae90'), sh = C('#9f8e75'), y1 = -18, zf = x => -870 - x * .12; for (let x = -480; x < 480; x += 40) { const z = zf(x), q = zf(x + 40); K.box(x, BASE - 8, z, 10, y1 - BASE - 10, 13, .12, st, null); for (const s of [-6, 6]) { K.quad(V(x, y1 - 1, z + s), V(x + 40, y1 - 1, q + s), V(x + 40, y1 + 8, q + s), V(x, y1 + 8, z + s), st); for (let i = 0; i < 4; i++) { const u0 = i / 4, u1 = (i + 1) / 4, ar = u => y1 - 1 - 17 * Math.pow(Math.abs(u * 2 - 1), 2.4); K.quad(V(x + 40 * u0, ar(u0), lerp(z, q, u0) + s), V(x + 40 * u1, ar(u1), lerp(z, q, u1) + s), V(x + 40 * u1, y1, lerp(z, q, u1) + s), V(x + 40 * u0, y1, lerp(z, q, u0) + s), sh); } } K.quad(V(x, y1 + 8, z - 6), V(x + 40, y1 + 8, q - 6), V(x + 40, y1 + 8, q + 6), V(x, y1 + 8, z + 6), sh); }
      for (let i = 0; i < 7; i++) MOVERS.push({ zone: 1, make: g => { if (i) { g.box(0, 0, 0, 19, 9, 8, 0, C(i % 2 ? '#a3312b' : '#e9d9b4'), C('#4a4038'), 1, .97); } else { g.box(4, 0, 0, 13, 7, 7, 0, C('#1f2f2a'), C('#2f4a40')); g.box(-6, 0, 0, 8, 11, 8, 0, C('#1f4f3e'), C('#20302b'), 1, .5); g.cone(8, 7, 0, 1.6, 6, 6, C('#1b1f22'), 0, 0, 2.4); } }, train: i, move: (m, t) => { const x = -620 + (t * 27 % 1700) - i * 21.5; m.visible = Math.abs(x) < 480; m.position.set(x, y1 + 8, zf(x)); m.rotation.y = .12; } });
      // a waterfall down each side of the pass, following the rock
      for (const [x, f0] of [[-560, 1010], [600, 1130]]) { const w = 6, pts = []; for (let i = 0; i <= 9; i++) { const f = f0 - i * 13; pts.push([f, land(o, x, f)]); } for (let i = 0; i < 9; i++) { const [f, y] = pts[i], [g, z] = pts[i + 1]; K.quad(V(x - w, y + 5, -f), V(x + w, y + 5, -f), V(x + w, z + 5, -g), V(x - w, z + 5, -g), C('#eef8ff'), 3); } }
    }
  },
  { // Harvest Valley: a quilt of fields, windmills, a church village and a castle on its hill
    k: 4.1, amp: 105, size: 520, sharp: 0, rise: 190, bay: 300, peaks: [[-360, 1090, 165, 120], [900, 1300, 420, 260], [-980, 1100, 430, 280], [360, 1900, 420, 210]],
    build(K, o) {
      const F = ['#e6b844', '#c98f35', '#8f9c3e', '#d7a23c', '#a8823a', '#efcf74', '#6f8f3f', '#b86f34'].map(C), hedge = C('#6d7a34'), rock = C('#a58a78'), water = C('#7fb0c8');
      const cell = (x, f) => { const u = (x * .94 + f * .34) / 92, v = (f * .94 - x * .34) / 68; return [Math.floor(u + noise(v, 3) * .8), Math.floor(v), u + noise(v, 3) * .8, v]; }, river = f => 150 * Math.sin(f / 260 + 1) + 40 * Math.sin(f / 90);
      terrain(K, o, (x, h, f, up, r) => { if (f > 620 && Math.abs(x - river(f)) < 20 && h < 60) return water; if (h > 170) return mix(rock, C('#c9a68c'), r); if (up < .7) return hedge; const [a, b] = cell(x, f); return mix(F[h2(a, b) * 8 | 0], F[h2(a + 9, b) * 8 | 0], r * .16); });
      const L = ['#d9642a', '#e8962c', '#b9482a', '#9a8a35', '#7a8a3a'].map(C); sow(o, 5200, 2, [-1200, 1200, -260, 1600], (x, f, h, s) => { const [, , u, v] = cell(x, f), e = Math.min(u % 1 < 0 ? u % 1 + 1 : u % 1, v % 1 < 0 ? v % 1 + 1 : v % 1); return h < 200 && s < .8 && (e < .1 || fbm(x / 140, f / 140, 2) > .63); }, (x, y, z, r, i) => bush(K, x, y, z, 11 + r * 9, L[hash(i * 5.3) * 5 | 0]));
      const W = ['#f4e6c8', '#e9d2a8', '#fbf4e4'].map(C), R = ['#b5472e', '#9c3d2b', '#c9603a'].map(C), village = (cx, cf, rad, n) => sow(o, n, cx, [cx - rad, cx + rad, cf - rad * .6, cf + rad * .6], (x, f, h, s) => s < .7, (x, y, z, r, i) => K.house(x, y, z, 13 + r * 6, 11, 9 + r * 4, Math.round(r * 9) * .8, W[i % 3], R[i % 3], r, .62));
      const church = (x, f, s = 1) => { const y = land(o, x, f); K.house(x, y, -f, 30 * s, 15 * s, 13 * s, .3, W[2], R[1], .3, .8); K.box(x - 19 * s, y - 5, -f + 5, 10 * s, 36 * s, 10 * s, .3, W[2], null, 1, .7); K.cone(x - 19 * s, y - 5 + 36 * s, -f + 5, 8.4 * s, 25 * s, 4, C('#5d5f72'), 0, .3 + .785); };
      village(330, 900, 120, 46); church(318, 905, 1.25); village(-420, 830, 90, 26); village(520, 1250, 120, 34); church(540, 1235); village(-160, 1330, 100, 26);
      { const x = -360, f = 1090, y = land(o, x, f) - 8, s = C('#cdb596'), d = C('#8b4a3a'); K.box(x, y, -f, 62, 30, 46, .3, s, C('#a08a70'), 1, .2); for (const [a, b, h, r] of [[-31, -23, 48, 9], [31, -23, 44, 9], [31, 23, 52, 10], [-31, 23, 46, 9], [-4, 2, 74, 13]]) { const X = x + a * Math.cos(.3) + b * Math.sin(.3), z = -f - a * Math.sin(.3) + b * Math.cos(.3); K.cone(X, y, z, r, h, 7, s, 1, 0, r * .94); K.cone(X, y + h, z, r * 1.25, r * 2.3, 7, d); } }
      [[255, 760, 1.5], [-330, 770, 1.35], [470, 980, 1.5], [-240, 940, 1.2]].forEach(([x, f, s], i) => { const y = Math.max(BASE + 8, land(o, x, f)); K.cone(x, y - 6, -f, 11 * s, 38 * s, 7, C('#f7efe0'), 1, 0, 7 * s); K.cone(x, y - 6 + 38 * s, -f, 8.2 * s, 9 * s, 7, C('#a8432f')); MOVERS.push({ zone: 2, make: g => { for (let k = 0; k < 4; k++) { const a = k * 1.5708, u = [Math.cos(a), Math.sin(a)], n = [-u[1], u[0]], P = (r, w) => V((u[0] * r + n[0] * w) * s, (u[1] * r + n[1] * w) * s, 0); g.quad(P(3, -1), P(30, -1), P(30, 6), P(3, 6), C('#fff6e2')); g.quad(P(0, -1), P(31, -1), P(31, .4), P(0, .4), C('#6b4a35')); } }, move: (m, t) => { m.position.set(x, y + 33 * s, -f + 11 * s); m.rotation.z = t * .5 + i; } }); });
    }
  },
  { // Sunset Town: terracotta terraces climbing the hills round a harbour, sails on the water
    k: 5.6, amp: 165, size: 460, sharp: 0, rise: 260, bay: 330, peaks: [[-560, 1020, 330, 190], [600, 1180, 340, 210], [-1000, 1500, 520, 330], [980, 1600, 520, 340], [225, 1260, 70, 34], [-60, 1900, 200, 90]],
    build(K, o) {
      const g1 = C('#8d8f58'), g2 = C('#6f7a4e'), rock = C('#a98674'), sand = C('#e6c79a');
      terrain(K, o, (x, h, f, up, r) => h < 8 ? sand : up < .66 ? mix(rock, C('#8c6c66'), r) : mix(g1, g2, r * .8 + (h > 170 ? .3 : 0)));
      const W = ['#f7dfc0', '#f0b89a', '#e99f85', '#fbeedb', '#d9b8b0', '#f3cf96'].map(C), R = ['#c4553a', '#b0462f', '#d56a45'].map(C);
      sow(o, 3000, 4, [-900, 900, 640, 1420], (x, f, h, s) => h > 7 && h < 150 - 60 * smooth(500, 900, Math.abs(x)) && s < .95 && fbm(x / 150 + 8, f / 150, 2) > .34, (x, y, z, r, i) => K.house(x, y, z, 13 + r * 9, 12, 11 + hash(i) * 15, Math.round(hash(i * 2.2) * 3) * .5 + (x < 0 ? .5 : -.5), W[i % 6], R[i % 3], r, .34));
      sow(o, 1700, 8, [-1100, 1100, -260, 1500], (x, f, h, s) => h > 10 && s < .9, (x, y, z, r, i) => i % 3 ? bush(K, x, y, z, 11 + r * 8, mix(C('#6b7a3c'), C('#a8823c'), hash(i))) : K.cone(x, y - 2, z, 3.6, 24 + r * 12, 5, C('#47633f')));
      // domed cathedral and bell tower
      { const x = -455, f = 905, y = Math.max(BASE + 14, land(o, x, f)), s = C('#f6dcb8'), d = C('#4d9a94'); K.house(x, y, -f, 62, 34, 26, .4, s, R[1], .4, .4); K.cone(x + 6, y + 26, -f, 17, 16, 10, s, 1, 0, 17); for (let i = 0; i < 4; i++) { const a = i / 4 * 1.5708, b = (i + 1) / 4 * 1.5708; K.cone(x + 6, y + 42 + Math.sin(a) * 19, -f, 18.5 * Math.cos(a), (Math.sin(b) - Math.sin(a)) * 19, 12, d, 0, 0, Math.max(.4, 18.5 * Math.cos(b))); } K.cone(x + 6, y + 60, -f, 2, 11, 6, C('#ffd98a')); K.box(x + 48, y - 4, -f + 18, 15, 80, 15, .4, s, null, 1, .8); K.cone(x + 48, y + 76, -f + 18, 11.6, 22, 4, R[0], 0, .4 + .785); }
      // lighthouse on the rock, harbour wall
      { const x = 225, f = 1260, y = land(o, x, f); for (let i = 0; i < 5; i++) K.cone(x, y - 4 + i * 11, -f, 8 - i * .7, 11, 8, C(i % 2 ? '#d8452f' : '#fbf3e4'), 0, 0, 7.3 - i * .7); K.cone(x, y + 51, -f, 4.6, 7, 8, C('#ffe7a8'), 2, 0, 4.6); K.cone(x, y + 58, -f, 6, 6, 8, C('#7a3a34')); K.box(x, BASE - 4, -f + 150, 190, 10, 9, .5, C('#b8a08c'), C('#d6bfa6')); }
      for (let i = 0; i < 11; i++) MOVERS.push({ zone: 3, make: g => { const s = .8 + hash(i) * .7, w = C(['#fff4e4', '#ffd9b0', '#f7b28c'][i % 3]); g.box(0, 0, 0, 17 * s, 4 * s, 5.5 * s, 0, C(i % 2 ? '#7a3b36' : '#f3e4cf'), C('#c99a6b')); g.tri(V(1 * s, 5 * s, 0), V(-9 * s, 5 * s, 1), V(1 * s, 30 * s, 0), w); g.tri(V(2 * s, 5 * s, 0), V(10 * s, 5 * s, -1), V(1.6 * s, 26 * s, 0), w); }, move: (m, t) => { const a = hash(i * 7.7); m.position.set(lerp(-235, 260, (a + t * .0035 * (i % 2 ? 1 : -1) + 9) % 1), BASE + .5 + Math.sin(t * .8 + i) * .7, -(800 + hash(i * 3.1) * 700)); m.rotation.set(0, i % 2 ? .3 : 3.4, Math.sin(t * .7 + i) * .05); } });
    }
  },
  { // Neon Coast: a glittering skyline over the bay, a lit suspension bridge and a cruise ship
    k: 7.2, amp: 120, size: 420, sharp: .9, rise: 240, bay: 390, peaks: [[-900, 1500, 520, 300], [1000, 1700, 520, 330]], flats: [[620, 1120, 300, 300, 9], [-640, 1130, 250, 260, 9], [470, 830, 90, 60, 8], [-480, 860, 80, 60, 8]],
    build(K, o) {
      const g1 = C('#4a5a6d'), g2 = C('#3a4660'), sand = C('#a89a94');
      terrain(K, o, (x, h, f, up, r) => h < 7 ? sand : mix(g1, g2, r));
      const T = ['#3b4675', '#2f3b69', '#4b4f86', '#27325c', '#5a4a84', '#2d5277'].map(C), city = (cx, cf, rx, rf, n, H) => { const used = []; for (let i = 0; i < n * 3 && used.length < n; i++) { const x = cx + (hash(i * 1.9 + cx) - .5) * 2 * rx, f = cf + (hash(i * 3.3 + cx + 4) - .5) * 2 * rf, w = 20 + hash(i * 7.1) * 16; if (used.some(u => Math.hypot(u[0] - x, u[1] - f) < (u[2] + w) * .56)) continue; used.push([x, f, w]); const q = Math.hypot((x - cx) / rx, (f - cf) / rf), h = (26 + H * Math.pow(Math.max(0, 1.12 - q), 1.7) * (.45 + hash(i * 5.7) * .85)), r = hash(i * 11.3), c = T[i % 6], z = -f, y = BASE + 6; K.box(x, y, z, w, h, w * .86, 0, c, mix(c, C('#000000'), .4), 1, r);
        if (h > 85) { const k = i % 4; if (k === 0) { K.box(x, y + h, z, w * .66, h * .24, w * .6, 0, c, C('#1a2040'), 1, r); K.box(x, y + h * 1.24, z, 1.8, 34, 1.8, 0, C('#8890b0'), null); K.box(x, y + h * 1.24 + 34, z, 3.4, 3.4, 3.4, 0, C('#ff2a3a'), null, 2); } else if (k === 1) K.cone(x, y + h, z, w * .62, w * 1.2, 4, c, 0, .785); else if (k === 2) for (const e of [0, 1]) K.box(x, y + h - e * h * .3, z, w * 1.06, 2.6, w * .94, 0, C(['#ff3f9a', '#36e0ff', '#ffb52e', '#9a6bff'][(i + e) % 4]), null, 2); else K.box(x, y + h, z, w * .5, 12, w * .5, 0, c, c, 1, r); }
        if (i % 5 === 2) K.box(x, y + 18 + r * 20, z + w * .44, w * .7, 11, 2, 0, C(['#ff4f8b', '#3fe0ff', '#ffc13d', '#7dff9a'][i % 4]), null, 2); } };
      city(620, 1110, 275, 270, 74, 235); city(-650, 1130, 225, 230, 46, 130);
      // suspension bridge
      const D = -58, z0 = -1010, tw = [-190, 190], st = C('#d2476a'), wire = C('#ffd9a0'); K.box(0, D, z0, 960, 5, 16, 0, C('#5a5f88'), C('#3a3f60')); for (const x of tw) { for (const e of [-7, 7]) K.box(x, BASE - 6, z0 + e, 8, 172, 5, 0, st, st); for (const y of [D + 30, D + 66, D + 104]) K.box(x, y, z0, 8, 6, 14, 0, st, st); K.box(x, 47, z0, 5, 5, 5, 0, C('#ff3040'), null, 2); }
      const cab = x => { const a = Math.abs(x); return a < 190 ? D + 12 + 92 * Math.pow(a / 190, 2) : D + 6 + 98 * Math.pow(Math.max(0, 1 - (a - 190) / 250), 1.5); }; for (const e of [-7, 7]) for (let x = -440; x < 440; x += 20) { K.bar(V(x, cab(x), z0 + e), V(x + 20, cab(x + 20), z0 + e), 1.6, st); if (e > 0) { K.bar(V(x, cab(x), z0 + e), V(x + .01, D + 4, z0 + e), .7, st); K.box(x, cab(x) + 1.2, z0 + e, 2.1, 2.1, 2.1, 0, wire, null, 2); K.box(x + 10, D + 9, z0 + e, 2.4, 2.4, 2.4, 0, C('#ffb45a'), null, 2); } }
      MOVERS.push({ zone: 4, make: g => { const w = C('#e9ecff'); g.box(0, 0, 0, 120, 13, 20, 0, C('#2a3566'), w, 0); g.box(-4, 13, 0, 92, 9, 17, 0, w, w, 1, .99); g.box(-8, 22, 0, 74, 8, 14, 0, w, w, 1, .98); g.box(-12, 30, 0, 50, 7, 11, 0, w, w, 1, .97); g.box(-22, 37, 0, 9, 12, 7, 0, C('#ff3f7a'), null, 2); for (let i = 0; i < 14; i++) g.box(-56 + i * 8.6, 38 + 12 * Math.pow(Math.abs(i / 6.5 - 1), 2) - 14, 9, 1.6, 1.6, 1.6, 0, C('#ffd27a'), null, 2); }, move: (m, t) => { m.position.set(250 - (t * 3.2 + 120) % 520, BASE, -1330); m.rotation.y = .06; } });
      for (let i = 0; i < 26; i++) MOVERS.push({ zone: 4, make: g => { g.box(0, 0, 0, 5, 2.6, 2.6, 0, C(i % 2 ? '#fff0cc' : '#ff3030'), null, 2); }, move: (m, t) => { const x = ((i * 71.3 + t * 19) % 940) - 470; m.position.set(i % 2 ? x : -x, D + 5.5, z0 + (i % 2 ? 4 : -4)); } });
      for (let i = 0; i < 3; i++) MOVERS.push({ zone: 4, ray: 1, make: g => { for (const a of [0, 1.5708]) g.quad(V(-2 * Math.cos(a), 0, -2 * Math.sin(a)), V(2 * Math.cos(a), 0, 2 * Math.sin(a)), V(24 * Math.cos(a), 520, 24 * Math.sin(a)), V(-24 * Math.cos(a), 520, -24 * Math.sin(a)), C(['#8fb4ff', '#ff9ad0', '#9affe8'][i]), 4); }, move: (m, t) => { m.position.set([560, 700, -610][i], BASE + 90, -1150); m.rotation.set(Math.sin(t * .23 + i * 2) * .28, 0, Math.sin(t * .31 + i * 1.7) * .5); } });
    }
  }
];

Z.push(...more({ V, C, mix, h2, noise, fbm, ridge, land, terrain, sow, fir, bush, BASE, MOVERS, clamp, lerp, smooth, hash }));

/* ---------- drawing it ---------- */
export class Vista {
  constructor(scene) {
    this.scene = scene; this.group = new THREE.Group(); scene.add(this.group); this.cache = {}; this.zone = -1;
    this.u = { ...U, fade: { value: 1 }, uLs: { value: new THREE.Color() }, uLh: { value: new THREE.Color() }, uLg: { value: new THREE.Color() }, sea: { value: BASE }, mist: { value: .5 }, thick: { value: 1 } };
    const frag = body => `varying vec3 vC,w,o; varying vec2 vE; uniform float fade,sea,mist,thick; uniform vec3 uLs,uLh,uLg; ${SKY}
      void main(){ float D=length(w); vec3 d=w/D; vec3 hc=skyc(normalize(vec3(d.x,max(0.,d.y)*.6+.004,d.z))); ${body} }`;
    const vert = 'attribute vec2 aE; varying vec3 vC,w,o; varying vec2 vE; void main(){ vC=color; vE=aE; o=position; vec4 q=modelMatrix*vec4(position,1.); w=q.xyz-cameraPosition; gl_Position=projectionMatrix*viewMatrix*q; }';
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexColors: true, side: THREE.DoubleSide, vertexShader: vert, fragmentShader: frag(`
      if(fade>.995) discard; if(vE.x>5.5&&h2(vec2(floor(uT*6.),floor(o.x*.006)+floor(o.z*.006)*9.))<.86) discard; vec3 N=normalize(cross(dFdx(w),dFdy(w))); if(dot(N,d)>0.) N=-N; float up=w.y-sea;
      float cs=mix(1.,.55+.45*smoothstep(.34,.56,ns(o.xz*.0045+uT*.02)),uCloud); float nl=max(0.,dot(N,uSun)); vec3 c=vC;
      vec3 lit=c*(uLs*nl*cs+mix(uLg,uLh,N.y*.5+.5)*mix(.72,1.,smoothstep(0.,120.,up))); lit+=c*uLs*pow(max(0.,dot(d,uSun)),5.)*.35*(1.-nl);          // light, and sun glowing through from behind
      if(vE.x>.5&&vE.x<1.5){ vec2 g=vec2((abs(N.x)>abs(N.z)?o.z:o.x)*.15+vE.y*9.,o.y*.15); vec2 q=fract(g); vec2 fw=fwidth(g)*1.2; float a=smoothstep(.2,.2+fw.x+.04,q.x)*(1.-smoothstep(.72-fw.x,.76,q.x))*smoothstep(.22,.22+fw.y+.04,q.y)*(1.-smoothstep(.7-fw.y,.74,q.y)); a*=1.-abs(N.y); float r=h2(floor(g)+floor(vE.y*97.)); float on=step(r,.16+.5*uNight); float blurK=smoothstep(.4,.95,max(fw.x,fw.y)); a=mix(a,.3,blurK); on=mix(on,.55,blurK); 
        vec3 wc=mix(vec3(1.,.66,.28),r<.16?vec3(.55,.85,1.):vec3(1.,.82,.5),step(.5,fract(r*57.))); lit=mix(lit,lit*.5,a*(1.-on)); lit+=wc*a*on*uNight*uNight*(1.3+1.6*fract(r*31.)*(1.-blurK)); lit+=vC*uNight*uNight*uNight*(.72+1.2*exp(-up/50.)); }
      if(vE.x>5.5) lit=c*4.; if(vE.x>1.5&&vE.x<2.5) lit=c*mix(1.1,3.2,uNight);
      if(vE.x>2.5&&vE.x<3.5){ float s=ns(vec2(o.x*.9,o.y*.07+uT*1.6))*.6+ns(vec2(o.x*2.3,o.y*.16+uT*2.7))*.4; lit=(uLs*.5+uLh)*(.55+.75*s); }
      float hz=1.-exp(-max(0.,D-240.)*.00092*thick); float lo=exp(-max(0.,up)/26.)*mist; lo=max(lo,.55*mist*exp(-max(0.,up)/70.)*(1.-smoothstep(420.,900.,D)));
      float f=1.-(1.-hz)*(1.-lo); f=max(f,fade); gl_FragColor=vec4(mix(lit,hc,f),1.);`) });
    this.ray = new THREE.ShaderMaterial({ uniforms: this.u, vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: vert, fragmentShader: frag('float k=clamp(o.y/520.,0.,1.); float x=abs(length(o.xz))/mix(2.,24.,k); gl_FragColor=vec4(vC*pow(1.-k,1.6)*max(0.,1.-x*x)*.34*uNight*(1.-fade),1.);') });
  }
  /* start building a zone; the work is cut into small jobs so it can be spread over many frames */
  begin(i) { if (this.cache[i]) return this.cache[i]; const K = new Kit(), n = MOVERS.length; JOBS = K.jobs; Z[i].build(K, Z[i]); return this.cache[i] = { K, mv: MOVERS.splice(n), g: null, at: 0 }; }
  finish(c) {
    const K = c.K, g = c.g = new THREE.Group(), m = new THREE.Mesh(K.geo(), this.mat); m.frustumCulled = false; g.add(m); c.tris = K.p.length / 9;
    c.mv = c.mv.map(q => { const k = new Kit(); q.make(k); const e = new THREE.Mesh(k.geo(), q.ray ? this.ray : this.mat); e.frustumCulled = false; if (q.ray) e.renderOrder = 3; g.add(e); return { m: e, q }; }); c.K = null;
  }
  load(i) { const c = this.begin(i); if (!c.g) { while (c.at < c.K.jobs.length) c.K.jobs[c.at++](); this.finish(c); } return c; }
  /* which zones are worth having ready: this map from here on, then the next one's first two */
  want(k) { this.k = k; }
  work(ms, live) {
    const b = (this.k || 0) % 4 * 5, n = ((this.k || 0) + 1) % 4 * 5, at = this.zone >= b && this.zone < b + 5 ? this.zone : b, list = []; for (let i = at; i < b + 5; i++) list.push(i); if (live && at - b > 1 || at - b > 3) list.push(n, n + 1); const need = list.slice(0, 4), t0 = performance.now();
    for (const i of need) { const c = this.cache[i] || this.begin(i); if (c.g) continue; JOBS = c.K.jobs; while (c.at < c.K.jobs.length) { c.K.jobs[c.at++](); if (performance.now() - t0 > ms) return; } this.finish(c); return; }
    for (const i in this.cache) if (!need.includes(+i) && +i !== this.zone && Object.keys(this.cache).length > 5) { const c = this.cache[i]; if (c.g) c.g.traverse(o => o.geometry && o.geometry.dispose()); delete this.cache[i]; return; }
  }
  /* base: first zone of this map; eye: camera, so the far world slides past slowly and rises as you descend */
  update(base, m, eye, t, night) {
    const next = m.t > .5, zone = base + m.i + (next ? 1 : 0), p = next ? m.p - 1 : m.p, k = Math.abs(m.t - .5) * 2, fade = m.t > 0 ? 1 - smooth(.12, .95, k) : 0, o = Z[zone];
    if (zone !== this.zone) { const c = this.load(zone); this.group.clear(); this.group.add(c.g); this.zone = zone; this.now = c; }
    const y = -24 + 26 * clamp(p, -.1, 1) + (o.lift || 0); this.group.position.set(eye.x, eye.y + y, eye.z + clamp(p, -.08, 1) * 270); this.shift = clamp(p, -.08, 1) * 270; this.u.sea.value = y + BASE; this.u.fade.value = fade; this.u.mist.value = o.mist ?? MIST[zone]; this.u.thick.value = o.thick ?? THICK[zone];
    for (const { m: e, q } of this.now.mv) q.move(e, t);
  }
}
const MIST = [.92, .5, .5, .4, .3], THICK = [.62, .52, .56, .5, .34];
