// The hill itself: road path, slopes, biomes, terrain chunks, junctions and scenery.
import * as THREE from 'three';

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const hash = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
export const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const pick = a => a[Math.random() * a.length | 0];

/* four lanes, each wide enough that there is a real gap between two cars side by side */
export const LANE = 4.8, LANES = [-7.3, -2.5, 2.5, 7.3], DIV = 4.9, EDGE = 9.8, ROAD = 10.35, RAIL = 11, SH = RAIL - 8.55;   // SH: how much further out the roadside sits than it used to

/* ---------- four maps, one road: each map is five zones, and each goes further than the last ---------- */
export const MAPS = [
  { name: 'The Long Hill', sub: 'Summit to sea', kit: null, len: 1008 }, { name: 'The Deep', sub: 'Under the bay', kit: 'sub', len: 1152 },
  { name: 'Above the Clouds', sub: 'Up through the surface', kit: 'jet', len: 1296 }, { name: 'Outer Space', sub: 'Past the top of the sky', kit: 'star', len: 1440 }];
MAPS.reduce((a, m, i) => { m.z = i * 5; m.start = a; return a + m.len * 5; }, 0);
export const LAP = MAPS[3].start + MAPS[3].len * 5;
export const mapStart = k => k < 0 ? 0 : Math.floor(k / 4) * LAP + MAPS[k % 4].start, mapLen = k => MAPS[k % 4].len * 5;
let cur = 0; export const setMap = k => { cur = k; }, curMap = () => cur, inMap = (k, fn) => { const c = cur; cur = k; try { return fn(); } finally { cur = c; } };
/* the nearest join between two maps: which map you are leaving, and how far past it you are */
export function join(s) { let k = Math.floor(Math.max(0, s) / LAP) * 4, b = null; for (let i = 0; i < 5; i++) { const B = mapStart(k + i); if (B > 0 && (!b || Math.abs(s - B) < Math.abs(b.d))) b = { k: k + i - 1, B, d: s - B }; } return b; }

/* ---------- junctions sit at fixed distances down the hill ---------- */
const JS = [];
export const junctionS = k => { if (JS[k] !== undefined) return JS[k]; let s = 520 + k * 640 + Math.floor(hash(k + 3) * 150); const j = join(s); if (j.d > -230 && j.d < 300) s = j.d < 35 ? j.B - 230 : j.B + 300; return JS[k] = s; };   // none near the join between two maps
export function nearestJunction(s) {
  const k = Math.max(0, Math.round((s - 595) / 640));
  let best = null, bd = 1e9;
  for (let i = Math.max(0, k - 2); i <= k + 2; i++) { const j = junctionS(i), d = Math.abs(j - s); if (d < bd) { bd = d; best = j; } }
  return best;
}

/* ---------- road path: distance s -> world position ---------- */
const DS = 2, X = [0], Y = [0], Z = [0], H = [0], G = [.02], K = [0];
const headingAt = s => smooth(20, 260, s) * (.5 * Math.sin(s / 190) + .2 * Math.sin(s / 90 + 1.3)) * lerp(.12, 1, smooth(70, 330, Math.abs(join(s).d)));
function slopeAt(s) {
  let g = .16 + .055 * Math.sin(s / 75) + .045 * Math.sin(s / 33 + 2);
  g = lerp(.02, g, smooth(26, 62, s));
  const j = nearestJunction(s), q = Math.abs(s - j);
  { const { k, d } = join(s), t = k % 4;   // the way out of each map: a slipway into the sea, two launch ramps, and a level run into the wormhole
    if (t === 0) g = lerp(g, .3, smooth(-84, -40, d) * (1 - smooth(16, 70, d))); else if (t < 3) { g = lerp(g, -.075, smooth(-52, -26, d) * (1 - smooth(-3, 0, d))); g += .1 * smooth(0, 14, d) * (1 - smooth(70, 150, d)); } else g = lerp(g, .1, smooth(-150, -60, d) * (1 - smooth(20, 90, d))); }
  g += .12 * smooth(14, 24, s - j) * (1 - smooth(42, 70, s - j));      // the drop after a flat crossing: this is where you fly
  return lerp(.012, g, smooth(13, 21, q));
}
function grow(n) {
  while (X.length <= n) {
    const i = X.length, s = i * DS, h = headingAt(s - DS / 2), g = slopeAt(s - DS / 2);
    X.push(X[i - 1] + Math.sin(h) * DS); Z.push(Z[i - 1] - Math.cos(h) * DS); Y.push(Y[i - 1] - g * DS);
    H.push(headingAt(s)); G.push(slopeAt(s)); K.push((headingAt(s + 1) - headingAt(s - 1)) / 2);
  }
}
const at = (A, s) => { const f = Math.max(0, s) / DS, i = f | 0; grow(i + 2); return A[i] + (A[i + 1] - A[i]) * (f - i); };
export const roadY = s => s < 0 ? -s * .02 : at(Y, s);
export const heading = s => at(H, s);
export const slope = s => at(G, s);
export const curve = s => at(K, s);
export function place(s, d, up = 0, out = new THREE.Vector3()) {
  const h = heading(s), back = s < 0 ? s : 0;
  return out.set(at(X, s) + Math.cos(h) * d + Math.sin(h) * back, roadY(s) + up, at(Z, s) + Math.sin(h) * d - Math.cos(h) * back);
}

/* ---------- biomes: summit to sea, under the sea, up into the sky and out to the stars ---------- */
const c = h => new THREE.Color(h);
const C1 = ['#ff5f7a', '#ff9a52', '#ffd15c', '#e06ad0', '#ff7fb0', '#7fd8c8'], C2 = ['#ff7f5f', '#c45cff', '#ffb84a', '#ff5f9a', '#5fd0e8'], G1 = ['#6ccf8a', '#3fae7c', '#a8dc6a'], G2 = ['#6fc25a', '#8fd468', '#4fa85a', '#a8dc78'], P2 = ['#ff9fc4', '#ffc3da', '#f7a8c8'], W1 = ['#ffffff', '#f2f7ff', '#e6f0ff'], W2 = ['#fff2f6', '#ffe2ec', '#ffffff'], W3 = ['#ffe9d2', '#ffd6c0', '#fff6ec'], W4 = ['#a8bcec', '#8ea6de'], D1 = ['#7a849e', '#8d97b0', '#6a748e'];
const T_ = ['#f0d9b0', '#e9a98a', '#f4efe4', '#b9d3cf', '#e8c25e', '#c9b0d0'], N_ = ['#ff9fb0', '#8fe0dc', '#f4efe4', '#ffd98a', '#b7a6f0'];
export const BIOMES = [
  { name: 'The Summit', fogF: 400, wet: .12, snow: 1, cloud: .35, ray: .5, bloom: .7, exp: 1.0, sh: '#dfe8ff', hi: '#fffdf6', sat: 1.1, con: 1.08, wx: ['#ffffff', .8, .035, 0, .5, -1.7, 1.2], ground: ['#f3f7ff', '#dbe6f7'], bank: '#a9b4c8', road: '#8b93a1', top: '#1f63c4', mid: '#7db7ee', hor: '#e2effa', water: '#3f86c0', under: 1, sun: '#ffe9c4', sunI: 3.1, sky: '#a8ccf5', gnd: '#b9c6dc', hemi: 1.35, el: 27, az: 62, amp: 34, night: 0,
    props: [['PINESNOW', 9, 70, 5.2], ['PINESNOW', 34, 150, 13, null, 1], ['ROCK', 10, 60, 1.4], ['CHALET', 17, 34, .35], ['SNOWMAN', 10.5, 14, .16], ['SNOWBANK', 9.9, 16, 2.6], ['LOGS', 11.5, 16, .22], ['TUFT', 9.4, 20, 5, ['#b9b48f', '#8f9a7c']], ['FENCE', 12, 13, .5], ['BALLOON', 70, 120, .1]] },
  { name: 'Pine Pass', fogF: 420, wet: .1, snow: 0, cloud: .95, ray: .7, bloom: .7, exp: 1.04, sh: '#e2f0ee', hi: '#fffbea', sat: 1.12, con: 1.08, wx: ['#fff6c8', .16, .022, 0, .7, -.12, .3], ground: ['#6fa653', '#4f8a4a'], bank: '#7d7466', road: '#7c828b', top: '#2478cf', mid: '#79bdee', hor: '#d3e9f2', water: '#2f8fa8', under: 0, sun: '#fff0cf', sunI: 3.2, sky: '#bfdcef', gnd: '#83906c', hemi: 1.35, el: 42, az: 40, amp: 32, night: 0,
    props: [['PINE', 9.5, 85, 7], ['PINE', 30, 150, 22, null, 1], ['ROCK', 10, 50, 1], ['TREE', 14, 50, .7, ['#7fb84e', '#5fa04a']], ['TURBINE', 60, 110, .12], ['TUFT', 9.3, 26, 26, ['#7fbf4d', '#5fa445', '#9ccb58']], ['FLOWERS', 9.8, 22, 5], ['BUSH', 10.5, 40, 3, ['#5fa04a', '#7fb84e', '#4a8a45']], ['BIRCH', 11, 45, 1.4, ['#a8c952', '#8fbc4a']], ['LOGS', 11.5, 17, .3], ['BALLOON', 60, 110, .16]] },
  { name: 'Harvest Valley', fogF: 400, wet: .1, snow: 0, cloud: .7, ray: 1.1, bloom: .8, exp: 1.02, sh: '#f0e2ea', hi: '#fff6e2', sat: 1.1, con: 1.06, wx: ['#f08a2a', .3, .075, 1, 1, -1.5, 1.6], ground: ['#dcb050', '#c48f3c'], bank: '#9a6f45', road: '#8b8480', top: '#2f7ac6', mid: '#a9cbd6', hor: '#ffdcae', water: '#6f9fb4', under: 0, sun: '#ffc06a', sunI: 3.5, sky: '#e6dccb', gnd: '#a88f6e', hemi: 1.35, el: 21, az: 70, amp: 15, night: .08,
    props: [['TREE', 36, 150, 9, ['#e8742c', '#f0a02c', '#c9502a', '#b98a32', '#8f9a3e'], 1], ['TREE', 11, 70, 3.6, ['#e8742c', '#f0a02c', '#d94f2a', '#c9b03a']], ['HAY', 11, 60, 1.6], ['BARN', 22, 42, .28], ['TURBINE', 60, 110, .14], ['ROCK', 10, 40, .3], ['TUFT', 9.3, 26, 26, ['#e0b44c', '#c9953a', '#efcd6a']], ['FLOWERS', 9.8, 20, 2], ['BUSH', 10.5, 40, 2, ['#c9702c', '#a8842e']], ['BIRCH', 11, 45, 1.6, ['#f2b632', '#ee9428']], ['FENCE', 11.6, 12.4, 2.6], ['BALLOON', 55, 110, .22]] },
  { name: 'Sunset Town', fogF: 380, wet: .3, snow: 0, cloud: .4, ray: 1.2, bloom: .95, exp: 1.06, sh: '#e0daf6', hi: '#fff2e4', sat: 1.1, con: 1.06, wx: ['#ffd9a0', .1, .02, 0, .5, .1, .2], ground: ['#8fa06a', '#7b8d62'], bank: '#8d6c5c', road: '#8a8390', top: '#3a3a8e', mid: '#d9708c', hor: '#ffae6e', water: '#8a5a86', under: 0, sun: '#ff9150', sunI: 3.3, sky: '#d3b3c9', gnd: '#8d7d85', hemi: 1.55, el: 7, az: 15, amp: 9, night: .5,
    props: [['HOUSEA', 14.2, 17, 1.7, T_], ['HOUSEB', 14.2, 18, 1.5, T_], ['TREE', 11, 13, .7, ['#c98a3c', '#8d9c4a']], ['BIN', 10, 10.8, .7], ['LETTERBOX', 10, 10.6, .3], ['BUSSTOP', 10.9, 11, .3], ['BUSH', 12.2, 13.4, 1.6, ['#6f9a4c', '#8a9c44']], ['FLOWERS', 12, 13.2, 1.2], ['HOUSEA', 34, 130, 3.4, T_], ['HOUSEB', 34, 130, 2.8, T_], ['TREE', 22, 140, 6, ['#c98a3c', '#8d9c4a', '#6f8a44'], 1]], lamps: 1 },
  { name: 'Neon Coast', fogF: 360, wet: 1, snow: 0, cloud: .3, ray: .15, bloom: 1.15, exp: 1.12, sh: '#dbe2ff', hi: '#fff6ff', sat: 1.16, con: 1.08, wx: ['#c4d4ff', .62, .008, 2, 0, -15, 1.5], ground: ['#c8b18a', '#a59272'], bank: '#6b6170', road: '#7e8298', top: '#0a1038', mid: '#232a72', hor: '#6a4fa6', water: '#141c52', under: 0, sun: '#a9bcff', sunI: 1.25, sky: '#8790cf', gnd: '#5a567c', hemi: 1.35, el: 40, az: -45, amp: 14, night: 1,
    props: [['PALM', 9.8, 45, 4], ['PALM', 40, 140, 5, null, 1], ['HOUSEB', 15, 26, .8, N_], ['ROCK', 11, 50, .6], ['LIGHTHOUSE', 34, 48, .16], ['BILLBOARD', 11.5, 12.5, .22], ['BUSSTOP', 10.9, 11, .16], ['BUSH', 12.2, 30, 1.6, ['#3f8f6a', '#4fa07a']], ['TUFT', 11.8, 30, 8, ['#8fa86a', '#b7b27a']], ['FERRISBASE', 40, 46, .3]], lamps: 1 }  ,
  /* ---- map 2: under the bay ---- */
  { name: 'Coral Shallows', sea: 1, fogF: 330, wet: 0, snow: 0, cloud: 0, ray: .5, bloom: .85, exp: 1.06, sh: '#d8f6ff', hi: '#fffdf0', sat: 1.16, con: 1.06, wx: ['#e8ffff', .34, .02, 0, .5, .35, .3], ground: ['#f2dfae', '#e0c48a'], bank: '#cfa777', road: '#86a3aa', top: '#a6f7f2', mid: '#3cc3dc', hor: '#35aecb', water: '#2a9cc0', under: 0, sun: '#fff6da', sunI: 2.9, sky: '#a8ecf2', gnd: '#8fb9a8', hemi: 1.5, el: 60, az: 40, amp: 13, night: .12, rail: '#d98a5c', stud: '#7ff6ff',
    props: [['CORALA', 9.6, 46, 4.6, C1], ['CORALB', 10.2, 46, 4.2, C1], ['CORALFAN', 9.8, 34, 2, C2], ['ROCKSEA', 11, 50, 1.8], ['ANEMONE', 9.5, 20, 1.3, C2], ['SHELL', 9.4, 16, 1.5], ['SEAGRASS', 9.3, 28, 10, G1], ['AMPHORA', 10, 22, .22], ['CORALA', 40, 130, 2.4, C1, 1], ['CORALB', 40, 140, 4, C1, 1], ['ROCKSEA', 40, 150, 2, null, 1]] },
  { name: 'Kelp Forest', sea: 1, fogF: 300, wet: 0, snow: 0, cloud: 0, ray: .7, bloom: .9, exp: 1.08, sh: '#dcf0f0', hi: '#fffaf0', sat: 1.04, con: 1.08, wx: ['#eaffd8', .3, .018, 0, .6, .3, .25], ground: ['#9fae78', '#738f68'], bank: '#6c7d64', road: '#7c9490', top: '#c4f7a4', mid: '#3aa583', hor: '#2b8b78', water: '#1f7a6c', under: 0, sun: '#f7ffc8', sunI: 2.7, sky: '#a5e2bf', gnd: '#6f9a78', hemi: 1.4, el: 55, az: 52, amp: 22, night: .15, rail: '#c9a24e', stud: '#c8ff9a',
    props: [['KELP', 10.5, 70, 4.4], ['KELP', 36, 130, 7, null, 1], ['SEAGRASS', 9.3, 34, 11, G1], ['ROCKSEA', 10.5, 60, 1.7], ['CORALFAN', 10, 40, 1.2, ['#e8b24a', '#d9683f', '#8fd06a']], ['ANEMONE', 9.8, 26, .8, C2], ['CORALB', 11, 50, .7, ['#e8b24a', '#7ec46a']], ['SHELL', 9.5, 16, .6]] },
  { name: 'Shipwreck Graveyard', sea: 1, fogF: 290, wet: 0, snow: 0, cloud: 0, ray: .4, bloom: .85, exp: 1.08, sh: '#d6e6f6', hi: '#fff4dc', sat: 1.06, con: 1.08, wx: ['#cfe6f2', .4, .018, 0, .7, .22, .4], ground: ['#cdbd92', '#a89a74'], bank: '#8f7d62', road: '#7b8c98', top: '#86d3e4', mid: '#2f7fa8', hor: '#2b6d98', water: '#235c86', under: 0, sun: '#e9f4ff', sunI: 2.4, sky: '#8fc3dc', gnd: '#85866f', hemi: 1.4, el: 50, az: 60, amp: 19, night: .32, rail: '#9c6a42', stud: '#ffd98a',
    props: [['WRECK', 25, 62, .24], ['WRECK', 80, 145, .3, null, 1], ['MAST', 13, 46, .5], ['ANCHOR', 13, 34, .4], ['CANNON', 10.5, 24, .6], ['CHEST', 10, 20, .35], ['BARREL', 9.7, 26, 1.1], ['ROCKSEA', 11, 60, 1.6], ['SEAGRASS', 9.4, 40, 9, ['#7fae7c', '#5f8f6d']], ['CORALFAN', 11, 46, .9, C2], ['CORALA', 14, 60, 1.1, C1], ['ROCKSEA', 40, 150, 3, null, 1]] },
  { name: 'Sunken City', sea: 1, fogF: 300, wet: 0, snow: 0, cloud: 0, ray: .5, bloom: 1, exp: 1.1, sh: '#d4e2ff', hi: '#f2fff8', sat: 1.12, con: 1.08, wx: ['#bfe8ff', .36, .02, 0, .5, .3, .2], ground: ['#b3c6b8', '#8fa9a0'], bank: '#7f978f', road: '#8497ae', top: '#6cc6f0', mid: '#2b64b4', hor: '#2a5aa6', water: '#1f4a90', under: 0, sun: '#dff2ff', sunI: 2.3, sky: '#8fb8ea', gnd: '#6f8c93', hemi: 1.45, el: 58, az: 20, amp: 8, night: .55, rail: '#cfd9cc', stud: '#6fe6ff',
    props: [['TEMPLE', 24, 48, .5], ['TEMPLE', 62, 140, .8, null, 1], ['ARCHRUIN', 18, 46, .6], ['STATUEHEAD', 17, 34, .3], ['COLUMN', 12.8, 50, 2.0], ['COLUMNB', 13, 40, 1.4], ['COLUMN', 50, 150, 4, null, 1], ['AMPHORA', 12, 22, .9], ['SEAGRASS', 12, 40, 7, G1], ['CORALA', 13, 50, 1.2, C1], ['ANEMONE', 12.2, 26, .8, C2]], lamps: 1, lampT: 'LAMPSEA' },
  { name: 'Midnight Trench', sea: 1, fogF: 270, wet: 0, snow: 0, cloud: 0, ray: .1, bloom: 1.25, exp: 1.22, sh: '#d4dcff', hi: '#f2f8ff', sat: 1.16, con: 1.06, wx: ['#9fe8ff', .5, .02, 0, .5, .2, .2], ground: ['#4d5a92', '#3a4478'], bank: '#2c3560', road: '#66709c', top: '#1c4f8c', mid: '#132c66', hor: '#1a3a7c', water: '#0c1c48', under: 0, sun: '#9fc4ff', sunI: 1.35, sky: '#6f8fd8', gnd: '#4a4f8c', hemi: 1.3, el: 60, az: -30, amp: 30, night: 1, rail: '#5a6bb8', stud: '#6ff0ff',
    props: [['SPIRE', 17, 80, 1.3], ['SPIRE', 50, 150, 5, null, 1], ['VENT', 11.5, 42, 1.2], ['GLOWCORAL', 10, 50, 5], ['GLOWCORAL', 40, 130, 6, null, 1], ['ROCKSEA', 11, 60, 1.4], ['ANEMONE', 9.8, 30, 1.2, C2], ['CORALFAN', 10.5, 40, .8, ['#5fd9ff', '#c88aff']]] },
  /* ---- map 3: above the clouds ---- */
  { name: 'Floating Isles', drop: 86, fogF: 420, wet: .05, snow: 0, cloud: .5, ray: .8, bloom: .8, exp: 1.02, sh: '#e2ecff', hi: '#fffbea', sat: 1.12, con: 1.06, wx: ['#ffffff', .3, .03, 0, .9, -.1, 1.4], ground: ['#93d468', '#6fb856'], bank: '#a87c56', road: '#8d97a6', top: '#2a78dc', mid: '#86c4f6', hor: '#eaf6ff', water: '#86c4f6', under: 1, sun: '#fff0cc', sunI: 3.3, sky: '#c2ddfa', gnd: '#a9b98a', hemi: 1.4, el: 40, az: 50, amp: 5, night: 0, rail: '#f2efe4', stud: '#ffd23a',
    props: [['ISLE', 34, 125, 1.0, G2], ['ISLEB', 30, 115, 1.2, G2], ['SKYTREE', 11, 21, 1.1, G2], ['CLOUDPUFF', 20, 70, 2.4, W1], ['CLOUDPUFF', 50, 150, 6, W1, 1], ['FLOWERS', 9.8, 18, 5], ['TUFT', 9.3, 19, 22, ['#a8e07a', '#7cc85e', '#c4ec90']], ['BUSH', 10.5, 19, 1.6, G2], ['ROCK', 10.4, 20, .7], ['BALLOON', 60, 110, .2]] },
  { name: 'Blossom Peaks', drop: 90, fogF: 390, wet: .1, snow: 0, cloud: .4, ray: 1.1, bloom: .9, exp: 1.04, sh: '#f2e2f4', hi: '#fff4ea', sat: 1.1, con: 1.05, wx: ['#ffb3d2', .5, .06, 1, 1, -1.1, 1.4], ground: ['#a9d37c', '#e9b7cc'], bank: '#a07d8c', road: '#978f9f', top: '#4a78d8', mid: '#a9bdf0', hor: '#ffe2e4', water: '#e6cfe8', under: 1, sun: '#ffd6b0', sunI: 3.1, sky: '#f0d6e6', gnd: '#c0a89c', hemi: 1.45, el: 24, az: 58, amp: 7, night: .22, rail: '#c93a30', stud: '#ffd98a',
    props: [['BLOSSOM', 11, 24, 3.4], ['PAGODA', 21, 30, .34], ['LANTERNP', 9.7, 10.6, 1.0], ['ISLEB', 36, 120, 1.4, P2], ['ISLE', 40, 130, .8, P2], ['CLOUDPUFF', 20, 70, 2.2, W2], ['CLOUDPUFF', 50, 150, 6, W2, 1], ['TUFT', 9.3, 19, 16, ['#e6d49a', '#f7c4d6', '#b8d98a']], ['FLOWERS', 9.8, 18, 3], ['ROCK', 10.4, 20, .8]], span: 'TORII' },
  { name: 'Storm Front', drop: 80, fogF: 340, wet: .95, snow: 0, cloud: .9, ray: .1, bloom: .95, exp: 1.12, sh: '#dbe2f2', hi: '#fbf8ff', sat: 1.02, con: 1.1, wx: ['#cfdcf6', .8, .008, 2, 0, -16, 5], ground: ['#848f9c', '#69737f'], bank: '#565d6c', road: '#767d8f', top: '#2c3654', mid: '#5b698f', hor: '#8f9cbc', water: '#59668a', under: 1, sun: '#cfd8f2', sunI: 1.7, sky: '#96a2c2', gnd: '#6a7080', hemi: 1.4, el: 46, az: -20, amp: 6, night: .5, rail: '#aab3c2', stud: '#ffe27a', bolts: 1,
    props: [['STORMCLOUD', 26, 125, 2.4], ['LIGHTNINGROD', 13, 24, .7], ['WEATHERBALLOON', 16, 60, .7], ['CLOUDPUFF', 20, 70, 2.4, D1], ['CLOUDPUFF', 50, 150, 7, D1, 1], ['ROCK', 10.4, 21, 2], ['PINE', 10.5, 21, .8], ['TUFT', 9.3, 19, 10, ['#7f8f86', '#93a08f']], ['ISLEB', 40, 120, .8, ['#5f7a6a']]] },
  { name: 'Sky Harbour', drop: 84, fogF: 390, wet: .3, snow: 0, cloud: .4, ray: 1.3, bloom: 1, exp: 1.06, sh: '#e6dcf6', hi: '#fff2e2', sat: 1.1, con: 1.06, wx: ['#ffe2b0', .14, .022, 0, .6, .1, .3], ground: ['#e2c49c', '#cda87c'], bank: '#a07a60', road: '#948b96', top: '#3e4ea8', mid: '#ee9c80', hor: '#ffd6a0', water: '#e8a88e', under: 1, sun: '#ffb070', sunI: 3.3, sky: '#e2c2c6', gnd: '#a48c80', hemi: 1.5, el: 10, az: 24, amp: 3, night: .48, rail: '#e2b060', stud: '#ffb84a',
    props: [['SKYDOCK', 26, 64, .8], ['SKYHOUSE', 30, 100, 1.1, G2], ['SKYBUOY', 15, 44, 1.3], ['WEATHERBALLOON', 24, 70, .4], ['CRATE', 12.2, 17, 1.4], ['BARREL', 12.2, 17, .9], ['BUSSTOP', 10.9, 11, .2], ['CLOUDPUFF', 22, 70, 2.2, W3], ['CLOUDPUFF', 50, 150, 6, W3, 1], ['BALLOON', 50, 110, .4]], lamps: 1 },
  { name: 'Aurora Heights', drop: 88, fogF: 380, wet: .12, snow: 1, cloud: .2, ray: .15, bloom: 1.15, exp: 1.16, sh: '#dbe4ff', hi: '#f6faff', sat: 1.14, con: 1.08, wx: ['#eaf2ff', .6, .03, 0, .5, -1.2, .9], ground: ['#e4eeff', '#b9cdf2'], bank: '#8295c2', road: '#7f8cab', top: '#081040', mid: '#1e3478', hor: '#4a72b4', water: '#2a4488', under: 1, sun: '#b8ccff', sunI: 1.6, sky: '#8fa8e2', gnd: '#7484b4', hemi: 1.4, el: 38, az: -40, amp: 8, night: 1, rail: '#b8c8ea', stud: '#7fffd0',
    props: [['PINESNOW', 10.5, 22, 3.6], ['ICESPIRE', 11.5, 22, 1.4], ['ICESPIRE', 34, 120, 1, null, 1], ['OBSERVATORY', 19, 22, .2], ['SNOWBANK', 9.9, 16, 2.4], ['ROCK', 10.5, 21, .8], ['ISLEB', 38, 120, .9, ['#dfeaff']], ['CLOUDPUFF', 20, 70, 2, W4], ['CLOUDPUFF', 50, 150, 6, W4, 1], ['SNOWMAN', 10.5, 14, .14]] },
  /* ---- map 4: outer space ---- */
  { name: 'Moon Base', star: 1, fogF: 430, wet: .05, snow: 0, cloud: 0, ray: .2, bloom: 1.05, exp: 1.06, sh: '#dfe4ff', hi: '#fffdf4', sat: 1.06, con: 1.1, wx: ['#dfe6ff', .1, .016, 0, .3, -.05, .1], ground: ['#c9ccd8', '#a4a8b8'], bank: '#878ba0', road: '#6b7186', top: '#04050f', mid: '#0a0f26', hor: '#1d2748', water: '#060814', under: 0, sun: '#fff6e2', sunI: 3.3, sky: '#8d9ac8', gnd: '#6f7488', hemi: 1.1, el: 33, az: 48, amp: 17, night: .7, rail: '#dfe4ee', stud: '#ff8a3a', mark: '#fbf6e2', low: 1,
    props: [['CRATER', 15, 70, 1.5], ['CRATER', 40, 150, 3, null, 1], ['MOONROCK', 10.5, 60, 2.2], ['HABDOME', 23, 46, .4], ['SOLARFIELD', 15, 40, .5], ['BIGDISH', 14, 40, .35], ['ROVER', 12, 22, .4], ['LANDER', 14, 36, .3], ['CANISTER', 10.2, 16, .6], ['MOONROCK', 40, 150, 3, null, 1], ['SATELLITE', 30, 90, .5]] },
  { name: 'Red Canyon', star: .8, fogF: 400, wet: .05, snow: 0, cloud: .2, ray: .6, bloom: .95, exp: 1.06, sh: '#f0dcee', hi: '#fff0de', sat: 1.12, con: 1.08, wx: ['#ffb48a', .5, .022, 0, 1, -.2, 4], ground: ['#dd7644', '#bc5732'], bank: '#8f3a28', road: '#8a7478', top: '#170a24', mid: '#70303e', hor: '#e28a5e', water: '#5a2634', under: 0, sun: '#ffc89a', sunI: 3.2, sky: '#d99a8a', gnd: '#96584a', hemi: 1.3, el: 22, az: 44, amp: 36, night: .42, rail: '#c9a08a', stud: '#ffd98a', low: 1,
    props: [['MESA', 40, 110, .9], ['MESA', 90, 150, 1.6, null, 1], ['MARSROCK', 10.5, 60, 3], ['MARSROCK', 40, 150, 5, null, 1], ['MARSARCH', 24, 60, .45], ['DRILLRIG', 17, 36, .4], ['ROVER', 12, 24, .3], ['CANISTER', 10.2, 18, .7], ['HABDOME', 28, 48, .15]] },
  { name: 'Ring Road', star: 1, drop: 60, fogF: 440, wet: .1, snow: 0, cloud: 0, ray: .3, bloom: 1.1, exp: 1.08, sh: '#e2e0ff', hi: '#fff8e6', sat: 1.12, con: 1.08, wx: ['#ffe9c4', .5, .018, 0, .4, -.05, .6], ground: ['#d9c49e', '#b59a78'], bank: '#8c7360', road: '#7c7888', top: '#070616', mid: '#181236', hor: '#4a3560', water: '#0a0718', under: 0, sun: '#ffeccc', sunI: 3.2, sky: '#a898cc', gnd: '#8c7a80', hemi: 1.2, el: 30, az: -38, amp: 3, night: .75, rail: '#e6d2a8', stud: '#ffb86a', low: 1,
    props: [['ASTEROID', 26, 140, 4], ['ASTEROIDB', 24, 130, 3], ['ASTEROID', 60, 150, 6, null, 1], ['SATELLITE', 26, 80, .8], ['MOONROCK', 10.5, 22, 1.8], ['MINERPOD', 20, 60, .8], ['CANISTER', 10.2, 16, .5]] },
  { name: 'Crystal World', star: .9, fogF: 370, wet: .55, snow: 0, cloud: 0, ray: .3, bloom: 1.3, exp: 1.14, sh: '#e6dcff', hi: '#fbf6ff', sat: 1.18, con: 1.06, wx: ['#c8a0ff', .5, .024, 0, .8, .25, .5], ground: ['#7c5cc4', '#573e9c'], bank: '#40307c', road: '#6f6a98', top: '#0c0526', mid: '#40207e', hor: '#8a54d0', water: '#2a1458', under: 0, sun: '#d8c0ff', sunI: 2.2, sky: '#a88ae2', gnd: '#6a4fa4', hemi: 1.4, el: 36, az: 20, amp: 24, night: .95, rail: '#8f7ae0', stud: '#7fffd8', low: 1,
    props: [['SPACECRYSTAL', 14, 90, 2.4], ['SPACECRYSTAL', 40, 150, 5, null, 1], ['SPACECRYSTALB', 10.2, 40, 3], ['GLOWSHROOM', 10.5, 50, 2.6], ['ALIENTREE', 11, 60, 2.4], ['ALIENTREE', 40, 140, 4, null, 1], ['TUFT', 9.3, 30, 16, ['#6fe0b8', '#b88aff', '#5fc8ff']]] },
  { name: 'Event Horizon', star: 1, hole: 1, drop: 70, fogF: 420, wet: .85, snow: 0, cloud: 0, ray: .1, bloom: 1.35, exp: 1.16, sh: '#e0daff', hi: '#fff6fa', sat: 1.18, con: 1.08, wx: ['#a8b8ff', .4, .012, 2, 0, -2, 0], ground: ['#4a4a78', '#363660'], bank: '#28284c', road: '#6c6e92', top: '#03030e', mid: '#1c0c42', hor: '#6a3090', water: '#080418', under: 0, sun: '#ffc6a0', sunI: 1.9, sky: '#9a84d8', gnd: '#5a5090', hemi: 1.35, el: 26, az: 16, amp: 2, night: 1, rail: '#7f8ad8', stud: '#ff6ad0', low: 1,
    props: [['SPACETOWER', 28, 130, 1.9], ['SPACETOWER', 70, 150, 2, null, 1], ['HOLOSIGN', 12.4, 13, .9], ['ROCKETSHIP', 22, 26, .22], ['CANISTER', 12, 15, .8], ['ASTEROIDB', 40, 130, 1], ['SATELLITE', 30, 90, .5]], lamps: 1, lampT: 'LAMPSPACE' }
];
for (const b of BIOMES) { for (const k of ['sea', 'star', 'drop', 'hole']) b[k] ||= 0; b.lampT ||= 'LAMP'; b.railC = c(b.rail || '#c4ccd4'); b.studC = b.stud ? c(b.stud) : null; b.gA = c(b.ground[0]); b.gB = c(b.ground[1]); for (const k of ['bank', 'road', 'mid', 'water', 'top', 'hor', 'sun', 'sky', 'gnd', 'sh', 'hi']) b[k] = c(b[k]); b.wc = c(b.wx[0]); }
/* a, b: this zone and the next; t: how far they have blended; i: zone in this map; p: how far through it. The map you are in never blends into the next one: you go through the gate */
export function biomeAt(s) {
  const M = MAPS[cur % 4], f = clamp((s - mapStart(cur)) / M.len, 0, 4.9999), i = Math.floor(f), t = i === 4 ? 0 : smooth(.86, 1, f - i);
  return { a: BIOMES[M.z + i], b: BIOMES[M.z + Math.min(4, i + 1)], t, i, p: f - i, len: M.len };
}
export const mixNum = (m, k) => lerp(m.a[k], m.b[k], m.t);
export const mixCol = (m, k, out) => out.copy(m.a[k]).lerp(m.b[k], m.t);

const bump = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, h = (a, b) => hash(a * 13.1 + b * 47.7), u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v); };
/* ---------- terrain height either side of the road ---------- */
export function landY(s, d) {
  const a = Math.abs(d); let y = roadY(s);
  if (a < RAIL + .65) return y - .06;
  const m = biomeAt(s), amp = mixNum(m, 'amp'), sd = d > 0 ? 1.7 : 5.1;
  const n = Math.sin(s / 97 + sd) * .6 + Math.sin(s / 47 + sd * 2.3) * .4;
  const flat = SH + lerp(9.5, 20, clamp((m.a.lamps ? 1 - m.t : 0) + (m.b.lamps ? m.t : 0), 0, 1));
  let h = smooth(flat, 75, a) * n * amp * 1.15 + (bump(s / 15, d / 13) - .42) * 4.6 * smooth(14, 36, a);
  h -= .1; const drop = mixNum(m, 'drop'); if (drop) h -= drop * smooth(17.5 + 3 * bump(s / 19, sd), 58, a);   // up here the road runs along a ridge
  const q = Math.abs(s - nearestJunction(s));
  return y + lerp(-.12, h, smooth(15, 34, q));
}

/* ---------- chunk mesh: everything flat, in one draw call ---------- */
const CH = 48, ST = 4, NEAR = [11.4, 13.6, 17.5, 23.5, 32], FAR = [43, 56, 71, 89, 110, 134, 162];
const V = new THREE.Vector3(), tmpC = new THREE.Color(), tA = new THREE.Color(), tB = new THREE.Color();
class Geo {
  constructor() { this.p = []; this.c = []; this.g = []; }
  tri(a, b, d, col, gl = 0, fl = 0, u) { let i = 0; for (const v of [a, b, d]) { this.p.push(v.x, v.y, v.z); this.c.push(col.r, col.g, col.b); this.g.push(gl, u ? u[i++] / 10 : .95, fl, 1); } }
  quad(a, b, d, e, col, gl, fl, u) { this.tri(a, b, d, col, gl, fl, u && [u[0], u[1], u[2]]); this.tri(a, d, e, col, gl, fl, u && [u[0], u[2], u[3]]); }
  build(o) {
    if (o) for (let i = 0; i < this.p.length; i += 3) { this.p[i] -= o.x; this.p[i + 1] -= o.y; this.p[i + 2] -= o.z; }   // measured from the chunk's own corner, so far down the hill stays as steady as the top
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aM', new THREE.Float32BufferAttribute(this.g, 4));
    g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}
const P = (s, d, up) => place(s, d, up);
const L = (s, d) => { const v = place(s, d); v.y = landY(s, d); return v; };
const rim = (s, sd) => { const a = Math.floor(s / 12) * 12, f = (s - a) / 12; return f ? L(a, sd * 32).lerp(L(a + 12, sd * 32), f) : L(s, sd * 32); };   // the fine strip meets the coarse hillside with no gaps
function hillside(G_, p0, p1, sd, s, o, prev, bank, n) {
  const flip = hash(s * .37 + o) > .5, q = sd > 0 ? [p0[0], p1[0], p1[1], p0[1]] : [p1[0], p0[0], p0[1], p1[1]];
  for (let t = 0; t < 2; t++) { const col = tmpC.copy(tA).lerp(tB, clamp(n * 1.1 - .1 + (hash(s * 3.3 + o * 1.7 + sd + t * 5.1) - .5) * .34, 0, 1)), steep = Math.abs(p1[0].y - p0[0].y) / (o - prev); if (steep > .5) col.lerp(bank, smooth(.5, .95, steep) * .85); flip ? (t ? G_.tri(q[0], q[1], q[3], col) : G_.tri(q[1], q[2], q[3], col)) : (t ? G_.tri(q[0], q[2], q[3], col) : G_.tri(q[0], q[1], q[2], col)); }
}
const WHITE = c('#f4f3ea'), YEL = c('#ffd23a'), RAILC = c('#c4ccd4'), POST = c('#6d747d'), CAT = c('#ffffff'), KERB = c('#b9b5ac'), PAVE = c('#a5a19b'), RED = c('#ff3020');

export function buildChunk(i, mat) {
  const G_ = new Geo(), s0 = i * CH, col = tmpC;
  const strip = (sa, sb, d0, d1, up, cl, gl, fl = 2) => G_.quad(P(sa, d0, up), P(sa, d1, up), P(sb, d1, up), P(sb, d0, up), cl, gl, fl, [d0, d1, d1, d0]);
  const J = nearestJunction(s0 + CH / 2), inBox = s => Math.abs(s - J) < 6.2;
  for (let s = s0; s < s0 + CH; s += ST) {
    const m = biomeAt(s), e = s + ST;
    const rc = mixCol(m, 'road', new THREE.Color()).multiplyScalar(.95 + hash(s) * .08);
    strip(s, e, -ROAD - .6, 0, 0, rc, 0, 1); strip(s, e, 0, ROAD + .6, 0, rc, 0, 1);
    // verges and hillside
    mixCol(m, 'gA', tA); mixCol(m, 'gB', tB); const bank = mixCol(m, 'bank', new THREE.Color());
    for (const sd of [-1, 1]) {
      let p0 = [L(s, sd * (ROAD + .5)), L(e, sd * (ROAD + .5))], prev = ROAD + .5;
      for (const o of NEAR) { const p1 = o === 32 ? [rim(s, sd), rim(e, sd)] : [L(s, sd * o), L(e, sd * o)]; hillside(G_, p0, p1, sd, s, o, prev, bank, .5 + .5 * bump(s / 22 + 9, o / 9 * sd)); p0 = p1; prev = o; }
      if ((s - s0) % 12 === 0) { p0 = [L(s, sd * 32), L(s + 12, sd * 32)]; prev = 32; const cut = mixNum(m, 'drop') > 30; for (const o of FAR) { if (cut && o > 72) break; const w = i => (hash(i * 1.31 + o * 3.7 + sd) - .5) * 9 * (o < 200 ? 1 : 0), p1 = [L(s, sd * (o + w(s))), L(s + 12, sd * (o + w(s + 12)))]; hillside(G_, p0, p1, sd, s, o, prev, bank, bump(s / 34 + 5, o / 30 * sd)); p0 = p1; prev = o; } }
    }
    // pavement in town
    const town = (m.a.lamps ? 1 - m.t : 0) + (m.b.lamps ? m.t : 0);
    if (town > .5 && Math.abs(s + 2 - J) > 12) for (const sd of [-1, 1]) {
      const a = sd * (9.0 + SH), b = sd * (11.4 + SH), [l, r] = sd > 0 ? [a, b] : [b, a];
      strip(s, e, l, r, .14, PAVE); const k = sd * (8.75 + SH), [kl, kr] = sd > 0 ? [k, a] : [a, k]; strip(s, e, kl, kr, .14, KERB);
      const f = sd * (8.75 + SH); sd > 0 ? G_.quad(P(s, f, 0), P(s, f, .14), P(e, f, .14), P(e, f, 0), KERB) : G_.quad(P(s, f, .14), P(s, f, 0), P(e, f, 0), P(e, f, .14), KERB);
    }
    // markings
    const zb = m.t > .5 ? m.b : m.a, stud = zb.studC, railC = zb.rail ? mixCol(m, 'railC', new THREE.Color()) : RAILC;
    if (!inBox(s) && !inBox(e)) {
      strip(s, e, -EDGE, -EDGE + .15, .025, WHITE); strip(s, e, EDGE - .15, EDGE, .025, WHITE);
      strip(s, e, -.24, -.1, .025, WHITE); strip(s, e, .1, .24, .025, WHITE);
      const near = Math.abs(s - J) < 50;                       // longer dashes warn of a junction ahead, as on UK roads
      if (near ? (s / ST) % 3 !== 2 : (s / ST) % 2 === 0) for (const d of [-DIV, DIV]) strip(s, s + (near ? 4 : 2.4), d - .07, d + .07, .025, WHITE);
      if ((s / ST) % 3 === 0) for (const d of [-DIV, DIV, 0]) strip(s + 3.1, s + 3.35, d - .1, d + .1, .04, stud || CAT, stud ? 8 : 6);
      // crash barriers
      if (Math.abs(s + 2 - J) > 11) for (const sd of [-1, 1]) {
        const d = sd * RAIL, two = (a, b, u0, u1, cl) => { G_.quad(P(a, d, u0), P(a, d, u1), P(b, d, u1), P(b, d, u0), cl); G_.quad(P(b, d + sd * .06, u0), P(b, d + sd * .06, u1), P(a, d + sd * .06, u1), P(a, d + sd * .06, u0), cl); G_.quad(P(a, sd > 0 ? d : d + sd * .06, u1), P(a, sd > 0 ? d + .06 : d, u1), P(b, sd > 0 ? d + .06 : d, u1), P(b, sd > 0 ? d : d + sd * .06, u1), cl); };
        if (town < .5) { two(s, e, .42, .56, railC); two(s, e, .62, .78, railC); two(s + 1.9, s + 2.05, 0, .74, POST);
          if ((s / ST) % 2 === 0) strip(s + 1.9, s + 2.05, d - .05, d + .05, .8, stud || (sd > 0 ? RED : WHITE), stud ? 8 : 6); }
      }
    }
  }
  // the crossroads
  if (J >= s0 && J < s0 + CH) {
    const m = biomeAt(J), rc = mixCol(m, 'road', new THREE.Color());
    for (const sd of [-1, 1]) for (let a = ROAD + .3; a < (mixNum(m, 'drop') > 30 ? 40 : 120); a += 8) {
      const [l, r] = sd > 0 ? [a, a + 8] : [-a - 8, -a];
      const y = d => { const v = place(J, d); return v; };
      const q = (ds0, ds1, d0, d1, up, cl) => { const h = heading(J), f = (ds, d) => { const v = y(d); v.x += Math.sin(h) * ds; v.z -= Math.cos(h) * ds; v.y += up; return v; }; G_.quad(f(ds0, d0), f(ds0, d1), f(ds1, d1), f(ds1, d0), cl, 0, cl === rc ? 1 : 2, [ds0, ds0, ds1, ds1]); };
      q(-4.2, 4.2, l, r, -.01, rc);
      if (a > 11.5) q(-.07, .07, l + 1, l + 5, .02, WHITE);
      if (a < 11.5) { const x = sd * (9.6 + SH); const near = sd > 0 ? [-4, -.2] : [.2, 4]; q(near[0], near[1], x - .2, x + .2, .02, WHITE); }
    }
    for (const sd of [-1, 1]) {
      const st = J + sd * 8.4, [l, r] = sd < 0 ? [-EDGE, -.2] : [.2, EDGE];
      strip(st - .2, st + .2, -EDGE, EDGE, .03, WHITE);
      for (let d = -EDGE + .4; d < EDGE - .4; d += 1.25) strip(J + sd * 6.9 - .75, J + sd * 6.9 + .75, d, d + .62, .03, WHITE);
    }
    for (let d = -EDGE + .8; d < EDGE; d += 2) { strip(J - 4, J + 4, d, d + .12, .02, YEL); }
    for (let q = -4; q <= 4; q += 2) strip(J + q, J + q + .14, -EDGE + .8, EDGE - .8, .021, YEL);
  }
  const o = place(s0, 0), mesh = new THREE.Mesh(G_.build(o), mat); mesh.position.copy(o); mesh.receiveShadow = true; mesh.updateMatrix(); mesh.matrixAutoUpdate = false; return mesh;
}

/* ---------- scenery placement ---------- */
export function sceneryFor(i) {
  const out = [], s0 = i * CH; let k = i * 97.3;
  const r = () => hash(k += 1.37), used = [];
  const free = (s, d, w) => used.every(u => Math.abs(u[0] - s) > (u[2] + w) || Math.abs(u[1] - d) > (u[2] + w)) && used.push([s, d, w]);
  const wide = { HOUSEA: 4.2, HOUSEB: 4.6, CHALET: 5, BARN: 6, LIGHTHOUSE: 5, TURBINE: 6, BILLBOARD: 3, FERRISBASE: 14, BALLOON: 5, FENCE: 1.9, LOGS: 2, BUSSTOP: 2.4, TUFT: 0, FLOWERS: .1, SNOWBANK: .5,
    SEAGRASS: 0, SHELL: .3, CORALA: 1, CORALB: 1.2, WRECK: 9, TEMPLE: 9, ARCHRUIN: 6.5, STATUEHEAD: 3.4, MAST: 2.6, ANCHOR: 2, SPIRE: 2.6, VENT: 2.2, ISLE: 8, ISLEB: 6.5, CLOUDPUFF: 0, PAGODA: 5, STORMCLOUD: 8, SKYDOCK: 8, SKYHOUSE: 7, LIGHTNINGROD: 2.2, OBSERVATORY: 5.5, ICESPIRE: 2.2, BLOSSOM: 1.7, HABDOME: 8, SOLARFIELD: 5.5, BIGDISH: 3.6, ROVER: 2, LANDER: 3.2, CRATER: 4, MESA: 10, MARSARCH: 7.5, DRILLRIG: 3.6, ASTEROID: 4.5, ASTEROIDB: 3.5, SATELLITE: 4, MINERPOD: 2, SPACECRYSTAL: 2.4, SPACETOWER: 4.5, HOLOSIGN: 2, ROCKETSHIP: 3.6 };
  const AIR = { BALLOON: [26, 66], ISLE: [-22, 20], ISLEB: [-20, 22], STORMCLOUD: [17, 40], WEATHERBALLOON: [-4, 9], SKYDOCK: [-6, 2], SKYHOUSE: [-14, 12], SKYBUOY: [-3, 5], ASTEROID: [-22, 34], ASTEROIDB: [-16, 28], SATELLITE: [10, 34], MINERPOD: [4, 18], SPACETOWER: [-24, -9] }, FACE = /PAGODA|TEMPLE|STATUEHEAD|HABDOME|SKYHOUSE|SKYDOCK|OBSERVATORY|ROVER|BIGDISH|LANDER|LANTERNP/;   // some things hang in the air; some have a front door
  for (const sd of [-1, 1]) {
    const m = biomeAt(s0 + CH / 2), b = r() < m.t ? m.b : m.a;
    for (const [type, near, far, dens, tints, grove] of b.props) {
      let n = Math.floor(dens) + (r() < dens % 1 ? 1 : 0); if (i < 1 && wide[type]) n = 0;
      while (n--) {
        const s = s0 + r() * CH, d = sd * (SH + lerp(near, far, Math.pow(r(), grove ? 1 : 1.35))), w = grove ? 0 : wide[type] ?? .9; if (grove && bump(s / 26 + 40, d / 24) < .5) continue;   // woods grow in clumps
        if (Math.abs(s - nearestJunction(s)) < 9 + w) continue;
        if (w && !free(s, Math.abs(d) * sd, w)) continue;
        const face = FACE.test(type), house = face || /HOUSEA|HOUSEB|LIGHTHOUSE|CHALET|BARN|BILLBOARD|FENCE|BUSSTOP|FERRIS|LETTERBOX/.test(type), sc = type === 'TUFT' || type === 'SEAGRASS' ? .8 + r() * .9 : /CORAL|ANEMONE|ROCKSEA|SHELL/.test(type) ? 1.25 + r() * 1.35 : type === 'CLOUDPUFF' ? 1.6 + r() * 2.4 : house || /TOWER|HOLO|CRATE|CHEST|BARREL/.test(type) ? 1 : .75 + r() * .6, air = AIR[type], puff = type === 'CLOUDPUFF', sq = type === 'SPACETOWER' || type === 'HOLOSIGN';
        out.push({ type, s, d, sc, rot: sq ? -heading(s) + (type === 'HOLOSIGN' ? Math.PI : 0) : house ? (sd > 0 ? -Math.PI / 2 : Math.PI / 2) - heading(s) + (face ? Math.PI : 0) : r() * 6.28, tint: tints ? tints[r() * tints.length | 0] : null, far: grove, y: air ? roadY(s) + lerp(air[0], air[1], r()) : puff ? Math.max(landY(s, d), roadY(s) - 26 + r() * 20) - .6 : landY(s, d) - (house ? .1 : type === 'TUFT' || type === 'SEAGRASS' ? .03 : .15) });
      }
    }
    if ((m.a.lamps && m.t < .5) || (m.b.lamps && m.t >= .5)) for (let s = s0 + (sd > 0 ? 6 : 30); s < s0 + CH; s += 48) if (Math.abs(s - nearestJunction(s)) > 14) { const T = (m.t < .5 ? m.a : m.b).lampT; out.push({ type: T, lamp: 1, s, d: sd * (9.5 + SH), sc: 1, rot: (sd > 0 ? 0 : Math.PI) - heading(s), y: landY(s, 9) + .1 }); }
  }
  { const m = biomeAt(s0 + 24), b = m.t < .5 ? m.a : m.b, s = s0 + 30; if (b.name === 'Neon Coast' && Math.abs(s - nearestJunction(s)) > 16 && i % 2) out.push({ type: 'FESTOON', s, d: 0, sc: 1.262, rot: -heading(s), y: roadY(s) }); if (b.span && i % 3 === 0 && Math.abs(s - nearestJunction(s)) > 20) out.push({ type: b.span, s, d: 0, sc: 1, rot: -heading(s) + Math.PI, y: roadY(s) - .2 }); }
  return out;
}
export const CHUNK = CH;
