// Low Gear: driving, traffic, damage, points and screens.
import * as THREE from 'three';
import * as W from './world.js';
import * as F from './gfx.js';
import * as A from './audio.js';
import { Post } from './post.js';
import * as D from './traffic.js';
import { Vista } from './vista.js';
import { Crash, Body, carShape, boxShape, ballShape, crushAt, bend } from './crash.js';
import { CARS, makeCar, Rig, trafficGeometry, vents } from './convert.js';
import { Gate, Life } from './maps.js';
import { Showroom } from './evolve.js';
const { clamp, lerp, smooth, hash, rnd, pick, place, roadY, slope, curve, heading, LANE, RAIL, EDGE, MAPS } = W;
const $ = id => document.getElementById(id), V3 = THREE.Vector3;

/* ================= saved progress and settings ================= */
const KEY = 'lowgear.v1';
const save = { bank: 0, best: 0, far: 0, runs: 0, up: {}, paint: 0, owned: [0], evo: 0, map: 0, from: 0, set: { sound: .8, music: .5, gfx: 'auto', side: 'left', unit: 'mph', steer: 'tap', shake: true } };
try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o) { Object.assign(save, o, { set: { ...save.set, ...o.set } }); if (save.set.gfx === 'ultra') save.set.gfx = 'auto'; } } catch { }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { } };
const lvl = k => save.up[k] || 0, opt = save.set; save.evo = clamp(save.evo | 0, 0, 7); save.map = clamp(save.map | 0, 0, 3); save.from = clamp(save.from | 0, 0, save.map);
let mapI = save.from; W.setMap(mapI); const kit = () => MAPS[mapI % 4].kit;   // the map you are in, and what cars turn into there
Object.assign(A.levels, { sound: opt.sound, music: opt.music });

/* ================= scene ================= */
const canvas = $('c'), renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NoToneMapping; const post = new Post(renderer), PU = post.comp.uniforms; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, 1, .4, 2900);
scene.fog = new THREE.Fog('#ffffff', 90, 330);
const sun = new THREE.DirectionalLight('#fff', 3), hemi = new THREE.HemisphereLight('#fff', '#888', 1);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .05;
Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 260 }); scene.add(sun, sun.target, hemi);
const vista = new Vista(scene), sky = F.makeSky(scene), glows = new F.Glows(scene), pools = new F.Pools(scene, 40), beams = new F.Pools(scene, 40, 'beam'), streaks = new F.Pools(scene, 200, 'streak'), shades = new F.Pools(scene, 50, 'shade'), skids = new F.Skids(scene, 900), bubbles = new F.Bubbles(scene), gate = new Gate(scene), life = new Life(scene), streams = new F.Streamers(scene), weather = new F.Weather(scene);
const boom = new THREE.PointLight('#ff9a45', 0, 60, 1.4); scene.add(boom);
const ico = new THREE.IcosahedronGeometry(1, 2), puffs = new F.Bits(scene, ico, 150, { dissolve: 1 }), fire = new F.Bits(scene, ico, 90, { dissolve: 1, fire: 1 }), chips = new F.Bits(scene, new THREE.TetrahedronGeometry(1, 0), 260);
/* paint and chrome reflect the real sky, re-captured as the light changes on the way down */
const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(sky.dome.geometry, sky.dome.material)); let envKey = '', envRT = null;
function reflectSky(m) { const k = mapI + '|' + m.i + '|' + Math.floor(m.t * 2.01) + '|' + (m.t > 0); if (k === envKey) return; envKey = k; sky.u.disc.value = .12; const rt = pmrem.fromScene(envScene, .03, .1, 1200); sky.u.disc.value = 1; scene.environment = rt.texture; envRT && envRT.dispose(); envRT = rt; }
let show = null, evoDone = 0, pr = 1, slowFrames = 0, autoLow = save.tier || 0;
function resize() {
  const w = innerWidth, h = innerHeight, low = opt.gfx === 'low' || (opt.gfx === 'auto' && autoLow > 1);
  pr = opt.gfx === 'high' ? Math.min(devicePixelRatio, 2) : low ? 1 : Math.min(devicePixelRatio, autoLow ? 1.2 : 1.6);
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false); camera.aspect = w / h; glows.u.h.value = bubbles.u.h.value = h * pr; show && show.size(w, h); sun.castShadow = !low; post.size(w, h, pr, low ? 0 : opt.gfx === 'high' || !autoLow ? 2 : 1); camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

/* ================= chunks of road ================= */
const chunks = new Map(), ahead = new Map(), scenery = new F.Scenery(scene); let lastC = -99, turbines = [], lamps = [], warmQ = [];
const makeChunk = (i, hide) => { const mesh = W.buildChunk(i, F.landMat); mesh.visible = !hide; scene.add(mesh); const sc = W.sceneryFor(i); for (const p of sc) { p.pos = place(p.s, p.d); p.pos.y = p.y; } return { mesh, sc }; }, dropChunk = c => { scene.remove(c.mesh); c.mesh.geometry.dispose(); };
function updateChunks(s) {
  const c0 = Math.floor(s / W.CHUNK); if (c0 === lastC) return; lastC = c0; const B = W.mapStart(mapI + 1) / W.CHUNK;
  for (const M of [chunks, ahead]) for (const [i, c] of M) if (i < c0 - 1 || i > c0 + 8) { dropChunk(c); M.delete(i); }
  for (let i = Math.max(0, c0 - 1, W.mapStart(mapI) / W.CHUNK); i <= c0 + 8; i++) {
    if (!chunks.has(i)) chunks.set(i, makeChunk(i));
    if (i >= B && !ahead.has(i)) W.inMap(mapI + 1, () => { const c = makeChunk(i, true); ahead.set(i, c); for (const p of c.sc) { const t = p.far ? p.type + '_FAR' : p.type; if (!scenery.t[t] && !warmQ.includes(t)) warmQ.push(t); } });   // the next map is built out of sight before you reach it
  }
  fillScenery();
}
function fillScenery() {
  const thin = opt.gfx === 'low' || opt.gfx === 'auto' && autoLow > 1, all = [...chunks.values()].flatMap(c => thin ? c.sc.filter((p, i) => !p.far || i % 3 === 0) : c.sc); scenery.fill(all.filter(p => p.type !== 'BALLOON')); festoons = all.filter(p => p.type === 'FESTOON'); ferris = all.filter(p => p.type === 'FERRISBASE'); floats = all.filter(p => p.type === 'BALLOON'); turbines = all.filter(p => p.type === 'TURBINE'); lamps = all.filter(p => p.lamp || p.type === 'LANTERNP');
  for (const p of all) if (p.type === 'BILLBOARD' && !p.ad) { p.ad = F.signFace('ad', String(Math.abs(Math.floor(p.s)) % F.ADS.length)); const h = p.rot; p.ad.position.copy(p.pos).add(new V3(Math.sin(h) * .16, 4.3, Math.cos(h) * .16)); p.ad.rotation.y = h; scene.add(p.ad); ads.push(p); }
  ads = ads.filter(p => { if (all.includes(p)) return true; scene.remove(p.ad); return false; });
}
let ads = [], festoons = [], ferris = [], floats = [];
const rotorGeo = F.geometry('ROTOR'), rotors = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(rotorGeo, F.propMat); m.visible = false; scene.add(m); return m; });

/* pose something on the hill in (distance, sideways) coordinates */
function pose(o, s, d, yaw, up = 0, hl = 1.5, pitch = 0, roll = 0) {
  const a = roadY(s + hl), b = roadY(s - hl), sl = Math.atan2(b - a, 2 * hl);
  place(s, d, 0, o.position); o.position.y = Math.max((a + b) / 2, roadY(s) - .05) + up;
  o.rotation.set(-sl * Math.cos(yaw) + pitch, -(heading(s) + yaw), sl * Math.sin(yaw) + roll, 'YXZ');
}

/* ================= the player's car ================= */
const PARTS_ = ['engine', 'wheelL', 'wheelR', 'lampL', 'lampR', 'doorL', 'doorR', 'rear'];
const NAMES = { engine: 'Engine', wheelL: 'Left wheel', wheelR: 'Right wheel', lampL: 'Left headlight', lampR: 'Right headlight', doorL: 'Left door', doorR: 'Right door', rear: 'Back end' };
const PAINTS = [['Rally red', '#e5352b', 0], ['Sky blue', '#1f86e0', 800], ['Lime', '#8fd02a', 1500], ['Hot pink', '#ff3f8e', 2500], ['Ghost white', '#f3f3ee', 4000], ['Midnight', '#23263a', 6000]];
const carMat = F.vehicleMat(PAINTS[save.paint][1]), car = new THREE.Group(), body = new THREE.Group(), part = {}, home = {}; let C, rig, liftY = 0;
car.add(body); scene.add(car);
const deadLamp = new THREE.MeshLambertMaterial({ color: '#23252b', flatShading: true });
const beam = new THREE.SpotLight('#ffe9b8', 0, 95, .46, .8, 1); beam.position.set(0, 1.1, -1.8); beam.target.position.set(0, -1.6, -22); car.add(beam, beam.target);
const P = { s: 6, d: 0, v: 0, yaw: 0, y: 0, vy: 0, up: 0, air: 0, kd: 0, steer: 0, hp: {}, gone: {}, roll: 0, pitch: 0, sq: 0, hl: 2.05, hw: .94, evo: 0, inv: 0, sim: false, free: 1.4, hot: {} };
function resetCar() {
  for (const k of PARTS_) P.hp[k] = 100; P.gone = {}; P.sim = false; P.free = 1.4; P.flip = P.off = P.over = 0; P.hot = {}; pb.dyn = false; pb.D.fill(0); pb.crushed = 0; pb.dirty = false; pb.on.fill(1); pb.since = 9; pb.ghost = 0; body.quaternion.identity(); resK = 0; justBack = false; P.simT = 0; heroSkin.reset(); rig.snap(kit()); trans = null;
  for (const k in part) { part[k].visible = true; part[k].position.copy(home[k].p); part[k].rotation.set(0, 0, 0); }
  part.lampL.material = part.lampR.material = carMat;
}

/* ================= crash bodies ================= */
const shapes = {}, SPEC = { SEDAN: [.77, 1.36], TAXI: [.77, 1.36], SUV: [.83, 1.36, .78, 200], PICKUP: [.83, 1.55, .74, 210], VAN: [.87, 1.65, .85, 235, .85], LORRY: [.98, 3.1, 1.3, 620, .35], BUS: [1.08, 2.7, 1.4, 620, .4] };
function shapeOf(type) {
  if (shapes[type]) return shapes[type]; const pts = []; let hl, hw, h, x, z, com, FF, soft;
  { const a = (geos[type] ||= F.geometry(type)).attributes.position.array; for (const v of a) pts.push(v); [hl, hw, h] = TYPES[type]; [x, z, com = .62, FF = 185, soft = 1] = SPEC[type]; }
  return shapes[type] = carShape(pts, { hl, hw, h, com, F: FF, soft, wheels: [[-x, -z], [x, -z], [-x, z], [x, z]] });
}
const townAt = s => { const m = W.biomeAt(s); return (m.a.lamps ? 1 - m.t : 0) + (m.b.lamps ? m.t : 0) > .5; };
const sim = new Crash({
  ground: (x, z) => { const a = Math.abs(x) - W.SH; return a < 8.8 ? 0 : a < 11.4 && townAt(-z) ? .14 : a < 9.2 ? 0 : W.landY(-z, x) - roadY(-z); },
  rail: (z, b) => (b && b.hero && mode === 'run') || (Math.abs(-z - W.nearestJunction(-z)) > 11 && !townAt(-z)),
  slope: z => slope(-z), bend: z => curve(-z), crest: z => (slope(-z + 1.5) - slope(-z - 1.5)) / 3,
  wake(b, o, fast) {
    if (b.hero) { if (o && o.m < .2) return; loose(); return; }
    if (b.kind === 'car') { if (o && (o.m < .2 || fast < .4)) return; const c = b.ref; b.dyn = true; b.asleep = false; b.quiet = 0; b.lock = .85; c.wreck = c.touched = true; c.hitAt = tm; c.lc = c.ev = null; c.sig = 0; c.haz = false; c.vs = -b.v[2] || 0; c.vd = b.v[0] || 0; return; }
    b.dyn = true; b.asleep = false; b.quiet = 0; if (b.ref) { b.ref.loose = true; if (b.m < .2) b.ref.block = false; }
  } });
let pb = null, heroSkin, resK = 0, justBack = false; const resQ = new THREE.Quaternion(), oldQ = new THREE.Quaternion(), qI = new THREE.Quaternion(), tq = new THREE.Quaternion(), oldP = new V3(); let resY = 0;
/* put the player in car number n */
function useCar(n) {
  const q = makeCar(n, carMat); if (pb) sim.remove(pb); for (const g of [car, body]) while (g.children.length) g.remove(g.children[0]); for (const k in part) { part[k].geometry.dispose(); delete part[k]; delete home[k]; }
  car.add(body, beam, beam.target); for (const k in q.part) { part[k] = q.part[k]; home[k] = q.home[k]; (k.startsWith('wheel') ? car : body).add(part[k]); } C = q.C; P.evo = n; P.hl = C.hl; P.hw = C.hw;
  pb = new Body(carShape(C.pts, { hl: C.hl, hw: C.hw, h: Math.min(1.5, C.roof + .02), com: n ? .52 : .58, F: 180 + n * 7, soft: 1, wheels: [[-C.wx, C.zF], [C.wx, C.zF], [-C.wx, C.zR], [C.wx, C.zR]] }), 1, { hero: true, active: true, ctl: control }); sim.add(pb);
  heroSkin = new F.Skin(Object.keys(part).filter(k => !k.startsWith('wheel')).map(k => ({ g: part[k].geometry, o: home[k].p.toArray() })), pb.shape); rig = new Rig({ C, body, group: car }, carMat); rig.snap(kit());
}
/* the player's car lets go of its driving model and becomes a free body */
function loose() { if (P.sim) return; P.sim = true; P.simT = 0; pb.dyn = true; pb.asleep = false; pb.quiet = 0; pb.since = 0; }
/* really at rest: not sliding, not rocking. If something keeps nudging it, get gradually less strict */
const stopped = t => { const q = 1 + Math.max(0, t - 5) * .35; return pb.speed < .13 * q && Math.hypot(pb.w[0], pb.w[1], pb.w[2]) < .16 * q; };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/* while loose you can still steer, brake and catch the slide, if the wheels are on the ground */
const drv = { want: 0, grip: 1, eng: 0 };
function control(b, h) {
  const alive = mode === 'run'; b.lock = alive ? braking ? 1 : .03 : .8; b.mu = alive ? Math.min(1.16, 1.08 * drv.grip) : .85; b.steer = alive ? clamp(P.steer, -1, 1) * .7 : b.steer; b.on[0] = P.hp.wheelL > 0 ? 1 : 0; b.on[1] = P.hp.wheelR > 0 ? 1 : 0; if (!alive) return;
  if (b.up > -.2 && b.up < .8 && b.since > .35 && b.speed < 11) { const s = Math.sign(b.R[3]) || 1, f = [-b.R[2], -b.R[5], -b.R[8]]; for (let i = 0; i < 3; i++) b.w[i] -= f[i] * s * -17 * h; }   // on its side: tip it back
  if (b.up > .3 && b.load) { const q = (5 + 2.6 * P.evo) * h, dmp = Math.exp(-(1 + .35 * P.evo) * h), ux = b.R[1], uz = b.R[7], y = b.w[1]; b.w[0] = (b.w[0] - uz * q) * dmp; b.w[2] = (b.w[2] + ux * q) * dmp; b.w[1] = y; }   // low, wide and heavy: the better the car, the harder it is to tip
  if (b.up < .75 || b.load < 2) return; const k = smooth(.06, .6, b.since), err = wrap(drv.want - b.yaw), v = b.v, t = clamp(err * 3.4, -3, 3); b.w[1] += (-t - b.w[1]) * Math.min(1, k * 9 * h); b.w[0] *= 1 - k * 2 * h; b.w[2] *= 1 - k * 2 * h;
  if (!braking) { const a = (drv.eng - drag() * b.speed * b.speed) * h * k * Math.max(0, Math.cos(b.yaw)); v[0] += -b.R[2] * a; v[2] += -b.R[8] * a; } if (v[2] > 0) v[2] *= 1 - 3 * h;
}
/* back on its wheels and pointing downhill: hand it back to the driving model with no jump */
function regain() { P.sim = false; P.simT = 0; pb.dyn = false; P.yaw = clamp(wrap(pb.yaw), -.6, .6); const v = pb.v; P.v = Math.max(3, -v[2] / Math.max(.7, Math.cos(P.yaw))); P.kd = clamp(v[0] - Math.sin(P.yaw) * P.v, -6, 6); P.y = roadY(P.s); P.vy = -slope(P.s) * P.v; P.up = P.air = 0; oldQ.copy(car.quaternion); oldP.copy(car.position); justBack = true; }

/* draw something where its body is */
const w3 = [0, 0, 0], E3 = new THREE.Euler();
function poseBody(o, b, ly = 0) { b.world(0, ly, 0, w3); const s = -w3[2], hl = 1.4, a = roadY(s + hl), c = roadY(s - hl); place(s, w3[0], 0, o.position); o.position.y = Math.max((a + c) / 2, roadY(s) - .05) + w3[1]; E3.set(-Math.atan2(c - a, 2 * hl), -heading(s), 0, 'YXZ'); o.quaternion.setFromEuler(E3).multiply(tq.set(b.q[0], b.q[1], b.q[2], b.q[3])); }

/* parts that come off are real bodies too */
let debris = []; const bx = new THREE.Box3(), partShapes = {}, wheelPts = (() => { const p = []; for (const x of [-.12, .12]) for (let i = 0; i < 12; i++) p.push(x, .37 + Math.cos(i / 6 * Math.PI) * .37, Math.sin(i / 6 * Math.PI) * .37); return { kind: 'box', hw: .14, h: .74, hl: .37, pts: Float32Array.from(p), r: .4, com: .37, soft: 0 }; })();
function shed(geo, mat, b, off, o = {}) {   // off: where the part sits on the car
  geo.computeBoundingBox(); bx.copy(geo.boundingBox); const c = bx.getCenter(new V3()), z = bx.getSize(new V3()), sh = o.wheel ? wheelPts : boxShape(Math.max(.05, z.x / 2), Math.max(.08, z.y), Math.max(.05, z.z / 2)), g = new THREE.Group(), m = new THREE.Mesh(geo, mat); m.castShadow = true; m.position.set(-c.x, -bx.min.y, -c.z); g.add(m); scene.add(g);
  const q = new Body(sh, o.wheel ? .03 : .02, { solo: true, dyn: true, fric: o.wheel ? .7 : .5, kind: 'part' }), y0 = off[1] + bx.min.y; b.world(off[0] + c.x, y0 + sh.com, off[2] + c.z, q.p); q.q = b.q.slice(); q.turn(); b.velAt(q.p[0], q.p[1], q.p[2], q.v); q.p[1] = Math.max(q.p[1], sh.com + .03);
  const R = b.R, kx = (off[0] + c.x) * (o.kick || 2.2), kz = (off[2] + c.z) * .5; q.v[0] += R[0] * kx + R[2] * kz + rnd(-1, 1); q.v[1] += rnd(1.5, 4.5); q.v[2] += R[6] * kx + R[8] * kz + rnd(-1, 1); q.w = [rnd(-6, 6), rnd(-5, 5), rnd(-6, 6)]; sim.add(q); debris.push({ g, b: q, t: 0, smoke: o.smoke || 0 }); if (debris.length > 34) { const x = debris.shift(); scene.remove(x.g); sim.remove(x.b); } return q;
}
function drop(k) { if (P.gone[k]) return; P.gone[k] = 1; part[k].visible = false; const p = part[k].position; if (!P.sim) syncBody(0); shed(part[k].geometry.clone(), carMat, pb, [p.x, p.y, p.z], { wheel: k.startsWith('wheel'), kick: k.startsWith('door') ? 3.4 : 2 }); A.play.clink(clamp(p.x, -1, 1)); }
function syncBody(dt, s0 = P.s, d0 = P.d, u0 = P.up) { pb.setPose(d0, u0, -s0, P.yaw); if (dt > 0) { pb.v[0] = (P.d - d0) / dt; pb.v[1] = (P.up - u0) / dt; pb.v[2] = -(P.s - s0) / dt; pb.w.fill(0); } }
function carVisuals(t, dt) {
  const h = P.hp, fold = rig.fold, spin = (mode === 'dead' ? 0 : P.v) * dt / .37 * (1 - fold), wob = Math.sin(t * 19), fl = Math.min(1, P.v / 25); if (pb.dirty) { heroSkin.update(pb.D); pb.dirty = false; }
  for (const [k, sd] of [['L', -1], ['R', 1]]) {
    const w = part['wheelF' + k], r_ = part['wheelR' + k], q = 1 - h['wheel' + k] / 100; if (pb.crushed > .02) for (const [m, z] of [[w, C.zF], [r_, C.zR]]) { bend(pb.shape, pb.D, sd * C.wx, .45, z, w3); const p = home[z < 0 ? 'wheelF' + k : 'wheelR' + k].p; m.position.set(p.x + clamp(w3[0] * .6, -.3, .3), p.y, p.z + clamp(w3[2] * .6, -.35, .35)); m.rotation.z = clamp(w3[0] * 1.5, -.5, .5); } else { w.position.copy(home['wheelF' + k].p); r_.rotation.z = w.rotation.z = 0; r_.position.copy(home['wheelR' + k].p); }
    w.rotation.x -= spin; w.rotation.y = -P.steer * .42; if (q > .35) w.rotation.z += -sd * q * .28 + wob * q * .1 * fl; if (h['wheel' + k] <= 0) drop('wheelF' + k); r_.rotation.x -= spin; if (fold > 0) for (const m of [w, r_]) { m.rotation.z = lerp(m.rotation.z, sd * 1.5708, fold); m.position.y += .06 * fold; m.position.x -= sd * .1 * fold; }   // wheels tuck flat when the car is not on the road
    const dr = h['door' + k]; part['door' + k].rotation.y = dr < 60 ? sd * ((60 - dr) / 60 * .7 + .12 + Math.sin(t * 13 + sd) * .12 * fl) : 0; if (dr <= 0) drop('door' + k);
    part['lamp' + k].material = h['lamp' + k] <= 40 ? deadLamp : carMat;
  }
  const e = h.engine; part.hood.rotation.x = e < 60 && e > 15 ? (60 - e) / 60 * .5 + .06 + Math.sin(t * 15) * .05 * fl : e <= 15 && !P.gone.hood ? .62 : 0; if (e <= 15 && hoodOff) drop('hood');
  const fb = Math.min(h.lampL, h.lampR); part.bumperF.rotation.z = fb < 50 ? (h.lampL < h.lampR ? 1 : -1) * (50 - fb) * .0045 : 0; if (h.lampL + h.lampR < 40) drop('bumperF');
  part.bumperR.rotation.z = h.rear < 55 ? -(55 - h.rear) * .004 : 0; if (h.rear <= 10) drop('bumperR');
}
let hoodOff = true;

/* ================= traffic ================= */
const TYPES = { SEDAN: [2.3, .9, 1.45, 1.1], TAXI: [2.3, .9, 1.6, 1.1], SUV: [2.4, .96, 2.0, 1.5], PICKUP: [2.55, .96, 1.75, 1.6], VAN: [2.65, 1.0, 2.35, 1.9], LORRY: [4.15, 1.25, 3.6, 5], BUS: [4.35, 1.2, 3.9, 6] };
const WORD = { SEDAN: 'a saloon', TAXI: 'a taxi', SUV: 'an estate car', PICKUP: 'a pickup', VAN: 'a van', LORRY: 'a lorry', BUS: 'a bus' };
const COLS = ['#f2f0ea', '#2f6fd0', '#ffb81f', '#2fa67a', '#8c9199', '#e8622c', '#7a4fc0', '#30b4c9', '#d94b6a', '#35383f'];
const geos = {}, pool = {}; let cars = [], obs = [], closures = [], juncs = [], wrenches = [], signs = [];
let SIDE = 1; const setSide = () => SIDE = opt.side === 'left' ? 1 : -1, side = () => SIDE, laneD = i => side() * W.LANES[i], laneDir = i => i < 2 ? 1 : -1;
const carGeo = key => { const [t, k] = key.split('@'); return k ? trafficGeometry(t, k, TYPES[t], SPEC[t]) : F.geometry(t); };
function getMesh(type) { const m = (pool[type] ||= []).pop(); if (m) { m.visible = true; return m; } geos[type] ||= carGeo(type); const q = new THREE.Mesh(geos[type], F.vehicleMat()); q.castShadow = true; q.receiveShadow = true; scene.add(q); return q; }
const skins = {};
function free(c) { c.mesh.visible = false; sim.remove(c.b); if (c.skin) { c.mesh.geometry = geos[c.mk]; c.skin.reset(); (skins[c.mk] ||= []).push(c.skin); c.skin = null; } c.mesh.scale.setScalar(1); (pool[c.mk] ||= []).push(c.mesh); }
/* the same driver, a different machine */
function convertCar(c, k) { k ||= null; if (c.skin || (c.kit || null) === k) return; const key = k ? c.type + '@' + k : c.type, m = getMesh(key); m.material.u.uPaint.value.copy(c.mesh.material.u.uPaint.value); c.mesh.visible = false; (pool[c.mk] ||= []).push(c.mesh); c.mesh = m; c.kit = k; c.mk = key; c.pop = 1; }
/* the moment a traffic car is bent it swaps to a finer mesh that can crumple */
function crumple(c) {
  if (!c.skin) { c.skin = (skins[c.mk] ||= []).pop() || new F.Skin([{ g: F.fine(geos[c.mk], c.m > 3 ? .6 : .36), o: [0, 0, 0] }], c.b.shape); c.mesh.geometry = c.skin.parts[0].g; }
  c.skin.update(c.b.D); c.b.dirty = false; const S = c.b.shape, q = (x, z) => crushAt(c.b, x * c.hw * .8, .7, z * c.hl * .96) < .09; c.lampOK = [q(-1, -1), q(1, -1), q(-1, 1), q(1, 1)];
}
const RWHEEL = () => F.geometry('HERO', ['wheelFR'], true), bodyMats = {}; let spareWheel, spareBump;
function breakBits(c, e, z) {   // wheels and bumpers torn off traffic
  if (!c.skin || c.m > 3 && Math.random() < .5) return; c.lost ||= {}; const S = c.b.shape, col = c.mesh.material.u.uPaint.value, hex = col.getHexString(), mat = bodyMats[hex] ||= F.vehicleMat('#' + hex);
  if (!c.kit) S.wheels.forEach(([x, wz], i) => { if (c.lost['w' + i] || crushAt(c.b, x, .5, wz) < (c.m > 3 ? .3 : .27)) return; c.lost['w' + i] = 1; c.b.on[i] = 0; const r = c.m > 3 ? .48 : .38; c.skin.lose((X, Y, Z, k) => k === 3 && Math.sign(X) === Math.sign(x) && Math.hypot(Y - r, Z - wz) < r + .06 && Math.abs(X) > c.hw - .5, x * .7, r + .1, wz); c.b.dirty = true; spareWheel ||= RWHEEL(); shed(spareWheel, mat, c.b, [x * 1.1, r, wz], { wheel: true, kick: 2.6 }); });
  if (c.m < 3) for (const e of [-1, 1]) if (!c.lost['b' + e] && crushAt(c.b, 0, .4, e * c.hl) > .3) { c.lost['b' + e] = 1; c.skin.lose((X, Y, Z, k) => (k === 5 || k === 6) && Z * e > c.hl - .24 && Y < .5, 0, .4, e * (c.hl - .3)); c.b.dirty = true; spareBump ||= F.geometry('HERO', ['bumperF'], true); shed(spareBump, mat, c.b, [0, .42, e * c.hl], { kick: 1 }); }
}
function newCar(type, s, d, o) {
  const k = o.kit === undefined ? kit() : o.kit, mk = k ? type + '@' + k : type, [hl, hw, h, m] = TYPES[type], mesh = getMesh(mk), big = type === 'LORRY' || type === 'BUS';
  mesh.material.u.uPaint.value.set(type === 'BUS' ? pick(['#d8232a', '#1f7f6a', '#e8902c']) : type === 'TAXI' ? '#15161a' : pick(COLS));
  const v0 = big ? rnd(11, 13.5) : type === 'VAN' || type === 'PICKUP' ? rnd(13, 17) : rnd(14.5, 20);
  const c = { type, mesh, s, d, hl, hw, h, m, v: v0, v0, pop: 0, lift: k ? .3 : 0, yaw: 0, a: 0, sig: 0, lc: null, think: rnd(.5), rude: Math.random() < .13, up: 0, roll: 0, ps: s, pd: d, ...o, kit: k, mk }; D.temper(c); c.b = sim.add(new Body(shapeOf(type), m, { ref: c })); cars.push(c); return c;
}
const prog = (c, s) => (s - c.s) * c.dir;
/* what is in front of this driver, in the given lane? */
function leader(c, lane, tight) {
  let gap = 200, lv = 30, who = null; const ld = tight ?? laneD(lane), fit = (d, hw, w) => Math.abs(d - ld) < (tight === undefined ? w : c.hw + hw + .18), see = (s, hl, v, w) => { const g = prog(c, s) - c.hl - hl; if (g > -1.5 && prog(c, s) > 0 && g < gap) { gap = Math.max(.1, g); lv = v; who = w; } };
  for (const o of cars) if (o !== c && (fit(o.d, o.hw, LANE / 2 + o.hw - .6) || tight === undefined && o.lc && o.lc.to === lane && (o.lc.go || c.sharp > .86) && o.dir === c.dir && prog(c, o.s) > c.hl + o.hl)) see(o.s, o.cross ? o.hw : o.hl, o.wreck ? o.vs * c.dir : o.cross ? 0 : o.v * o.dir * c.dir, o);
  if (onRoad() && fit(P.d, P.hw, LANE / 2 + P.hw - .5)) see(P.s, P.hl, (P.sim ? -pb.v[2] : P.v) * c.dir, P);
  for (const o of obs) if (o.block && fit(o.d, o.hw, LANE / 2)) see(o.s, o.hl, o.vs || 0, o);
  if (tight === undefined) for (const k of closures) if (k.lane === lane) see(c.dir > 0 ? k.s0 : k.s1, 0, 0, k);
  return { gap, lv, who };
}
const onRoad = () => mode === 'run' || mode === 'dead';
function laneClear(c, lane) {
  const ld = laneD(lane);
  for (const k of closures) if (k.lane === lane && prog(c, c.dir > 0 ? k.s0 : k.s1) > -45 && prog(c, c.dir > 0 ? k.s0 : k.s1) < 60) return false;
  const chk = (o, v, hl) => { const q = prog(c, o.s); if (q >= 0) return q > c.hl + hl + 6 + Math.max(0, c.v - v) * 1.2; return -q > c.hl + hl + 5 + Math.max(0, v - c.v) * 1.5; };
  for (const o of cars) if (o !== c && (Math.abs(o.d - ld) < 3 || (o.lc && o.lc.to === lane)) && !chk(o, o.wreck ? 0 : o.v, o.hl)) return false;
  for (const o of obs) if (o.block && Math.abs(o.d - ld) < 2.7 && Math.abs(o.s - c.s) < 40) return false;
  if (onRoad() && Math.abs(P.d - ld) < 3.1) { const q = -prog(c, P.s), cl = P.v * c.dir - c.v; if (!c.rude ? !chk(P, P.v * c.dir, P.hl) : Math.abs(q) < c.hl + P.hl + 3 || q > 0 && cl > 0 && q / cl < 1.5) return false; } return true;
}
const JT = 17.5;   // seconds per light cycle, UK sequence
function lightState(j, t) { const q = (t + j.off) % JT; return { t: q, main: q < 8 ? 'g' : q < 9.8 ? 'a' : q < 16.5 ? 'r' : 'ra', cross: q > 11 && q < 15 ? 'g' : q >= 15 && q < 16 ? 'a' : q > 10.2 && q <= 11 ? 'ra' : 'r' }; }
function tickCar(c, dt, t) {
  if (c.wreck) {
    const b = c.b; b.world(0, 0, 0, w3); c.s = -w3[2]; c.d = w3[0]; c.up = w3[1]; c.vs = -b.v[2]; c.vd = b.v[0]; c.yaw = b.yaw; const sp = b.speed;
    if (!b.asleep && sp > 4 && b.load && Math.random() < dt * 22) smoke(c.s + rnd(-1, 1), c.d, .15, '#d8d4cc', .34); if (b.crushed > .45 && Math.random() < dt * 5) { const f = b.world(rnd(-.4, .4), .95, -c.hl * .75, w3); smoke(-f[2], f[0], f[1], b.crushed > .8 ? '#4a4b52' : '#dfe3e8', .22, { vel: new V3(0, 1.5, 0), life: 1.2, grow: 1.9 }); } if (c.fire > 0) { c.fire -= dt; if (Math.random() < dt * 20) { const f = b.world(rnd(-.4, .4), 1, -c.hl * .7, w3); flame(-f[2], f[0], f[1], .24); } }
    // only a scuff: collect itself and drive on
    if (!c.cross && b.crushed < .1 && b.since > .55 && b.up > .995 && b.load > 3 && tm - c.hitAt > .7) { const base = c.dir > 0 ? 0 : Math.PI, y = wrap(b.yaw - base); if (Math.abs(y) < .28 && Math.abs(c.d) < 9.4) { c.wreck = false; b.dyn = false; c.yaw = y * c.dir; c.lv = clamp(c.vd, -4, 4); c.ev = null; c.seen = 0; c.up = 0; c.v = Math.max(1, c.vs * c.dir); let best = c.lane, q = 9; for (let i = 0; i < 4; i++) if (laneDir(i) === c.dir && Math.abs(laneD(i) - c.d) < q) { q = Math.abs(laneD(i) - c.d); best = i; } c.lane = best; c.v0 *= .85; A.play.horn(1); } }
    return;
  }
  if (c.cross) {
    const st = lightState(c.j, t).cross, x = c.d * c.cd; let gap = 99, lv = 12; c.lead = null;            // x runs from -90 to +90 in its own direction
    if (x < -12.8 && st !== 'g') { gap = -12.6 - x - c.hl; lv = 0; }
    for (const o of cars) if (o !== c && Math.abs(o.s - c.s) < 1.6 + (o.cross ? .6 : o.hl)) { const g = (o.d - c.d) * c.cd - c.hl - (o.cross ? o.hl : o.hw); if (g > -1 && g < gap && (o.d - c.d) * c.cd > 0) { gap = Math.max(.1, g); lv = o.cross ? o.v : 0; c.lead = o; } }
    // look before pulling out: somebody may be about to run the red
    if (x < -12.4 && x > -37 && onRoad() && P.v > 7) { const q = c.j.s - P.s, tp = q / P.v, brakes = P.v * P.v / 17; if (q > -9 && tp < 3.4 && (!braking || q < brakes)) { const g = -12.6 - x - c.hl; if (g > -.6 && g < gap && g > c.v * c.v / 17 - 1) { gap = Math.max(.1, g); lv = 0; if (tp < 1.6 && c.held <= 0) { c.held = 4; hoot(c); } } } } c.held -= dt;
    const v = c.v; follow(c, gap, lv, dt); if ((c.look -= dt) < 0) { c.look = .09; if (Math.abs(x) < 26 && (c.v > .6 || x > -12.4)) D.think(c, traffic, 0, BRAIN); else c.ev = null; } c.seen = Math.max(0, c.seen - dt) || (c.seen > 0 ? .01 : 0);
    if (c.ev) { c.a = c.ev.a; c.v = c.ev.a > 0 && gap < 9 ? c.v : clamp(v + c.ev.a * dt, 0, c.v0 * 1.4); } c.d += c.cd * c.v * dt; return;
  }
  let L = c.sq !== undefined ? leader(c, c.lane, lerp(c.d, c.sq, .35)) : c.lc && c.lc.go ? leader(c, c.lane, c.d) : leader(c, c.lane); if (c.lc && c.lc.go) { const q = leader(c, c.lc.to); if (q.gap < L.gap) L = q; }
  // traffic lights
  c.wait = 0;
  for (const j of juncs) { const q = prog(c, j.s) - 8.6 - c.hl, st = lightState(j, t).main; if (q > -.8 && q < 120 && st !== 'g' && (st !== 'a' || q > c.v * c.v / 8)) { if (q < L.gap) L = { gap: Math.max(.1, q), lv: 0 }; if (q < 30) c.wait = 1; } }
  c.lead = L.who; const still = L.who && L.who.dir === undefined && L.lv < 1 || L.who && L.who.wreck; if (still && c.sq === undefined && !(c.lc && c.lc.go)) L.gap = Math.max(.1, L.gap - 3.5);   // leave room to steer round a wreck
  const v = c.v; follow(c, L.gap, L.lv, dt); c.haz = still && c.v < 4 && L.gap < 12;
  // choosing lanes: overtake slower traffic, merge before closures, let faster cars by, then keep to the slow lane
  c.think -= dt; const home_ = c.dir > 0 ? 0 : 3, pass = c.dir > 0 ? 1 : 2;
  if (c.think < 0 && !c.lc && !c.wait && !c.ev) {
    c.think = rnd(.35, .8); const other = c.lane === home_ ? pass : home_;
    const shut = closures.some(k => k.lane === c.lane && prog(c, c.dir > 0 ? k.s0 : k.s1) > 0 && prog(c, c.dir > 0 ? k.s0 : k.s1) < 130);
    const slow = L.gap < 32 && L.lv < c.v0 - 1.8, jq = W.nearestJunction(c.s), nearJ = prog(c, jq) > -5 && prog(c, jq) < 45, pushed = c.mirror && c.lane === pass && onRoad() && c.dir > 0 && P.v > c.v + 5 && Math.abs(P.d - c.d) < 1.6 && c.s - P.s > 12 && c.s - P.s < 70;
    if ((shut || still || c.ask || (!nearJ && (slow || pushed || (c.lane === pass && Math.random() < .3 && leader(c, home_).gap > 45)))) && laneClear(c, other) && (!still || leader(c, other).gap > L.gap + 12)) c.lc = { to: other, t: c.rude || still ? .45 : 1.1, go: false };
    c.ask = 0;
  }
  if (c.lc) { const D_ = laneD(c.lc.to) - c.d; c.sig = Math.sign(D_) * c.dir || c.sig; if (!c.lc.go) { c.lc.t -= dt; if (c.lc.t < 0) { if (laneClear(c, c.lc.to)) c.lc.go = true; else { c.lc = null; c.sig = 0; } } } else if (Math.abs(D_) < .08) { c.lane = c.lc.to; c.lc = null; c.sig = 0; } else if (c.v < 2.6 && L.gap > .8) c.v = Math.min(2.6, c.v + 3 * dt + .02); }
  // boxed in: thread a way past at walking pace
  c.jam = still && c.v < .6 && !c.wait ? (c.jam || 0) + dt : 0; if (c.jam > 1.2 && c.sq === undefined) { c.jam = .6; const q = D.squeeze(c, traffic, laneD(c.lane), BRAIN); if (q !== null) { c.sq = q; c.sqS = c.s; c.lc = null; } }
  if (c.sq !== undefined) { c.v = L.gap > .7 ? Math.min(Math.max(c.v, Math.min(2.4, v + 2 * dt)), 5) : c.v; const own = leader(c, c.lane); if (own.gap > 9 && Math.abs(c.s - c.sqS) > 5 || Math.abs(c.s - c.sqS) > 45) c.sq = undefined; else if (c.v < .2 && (c.sqT = (c.sqT || 0) + dt) > 2) { c.sq = undefined; c.sqT = 0; } }
  // watching for trouble: predict, brake, swerve
  let line = c.sq ?? laneD(c.lc && c.lc.go ? c.lc.to : c.lane);
  if ((c.look -= dt) < 0) { c.look = c.ev ? .06 : .1; D.think(c, traffic, line, BRAIN); if (c.ev && c.lc) { c.lc = null; c.sig = 0; } } c.seen = Math.max(0, c.seen - dt) || (c.seen > 0 ? .01 : 0);
  let ease = c.lc ? .42 : .6; if (c.ev) { line = c.ev.d; ease = 1; c.dodged = tm; c.a = lerp(c.a, c.ev.a, Math.min(1, dt * 14)); c.v = clamp(v + c.a * dt, 0, c.v0 * 1.35); if (Math.abs(c.d - laneD(c.lane)) > LANE * .6) { let q = 9; for (let i = 0; i < 4; i++) if (laneDir(i) === c.dir && Math.abs(laneD(i) - c.d) < q) { q = Math.abs(laneD(i) - c.d); c.lane = i; } } c.sig = Math.abs(line - c.d) > .8 ? Math.sign(line - c.d) * c.dir : 0; }
  else if (!c.lc) { c.sig = c.sq !== undefined && Math.abs(line - c.d) > .5 ? Math.sign(line - c.d) * c.dir : 0; if (c.sq === undefined && c.dir < 0 && mode === 'run' && c.v > 5) line = D.shy(c, line, P, Math.sin(P.yaw) * P.v + P.kd); }
  // steering: the car points where it is really going
  const [A_, V_] = D.handling(c), lv = c.lv; c.lv = D.sideways(lv, line - c.d, c.v, A_ * ease * (c.ev ? c.sharp : 1), c.ev ? V_ : Math.min(2.2, V_), dt); const d0 = c.d, s0 = c.s; c.d += c.lv * dt; c.s += c.dir * c.v * dt;
  for (const o of cars) if (o !== c && !o.wreck && !o.cross && Math.abs(o.s - c.s) < c.hl + o.hl && Math.abs(o.d - c.d) < c.hw + o.hw + .06) {   // nobody drives through anybody
    if (Math.abs(o.d - d0) >= Math.abs(o.d - c.d) && Math.abs(o.s - s0) < c.hl + o.hl) { c.d = d0; c.lv = o.lv * .5; if (Math.abs(o.d - d0) < c.hw + o.hw + .02) c.d -= Math.sign(o.d - d0 || 1) * .8 * dt; }
    else if ((o.s - s0) * c.dir > 0) { const hit = c.v - o.v * o.dir * c.dir; if (hit > 3.5 && Math.abs(c.s - P.s) < 200) { bump(c); bump(o); } else { c.s = s0; c.v = Math.max(0, Math.min(c.v, o.v * o.dir * c.dir)); } } }
  const ay = (c.lv - lv) / dt * c.dir;
  c.yaw = lerp(c.yaw, Math.atan2(c.lv, Math.max(1, c.v)), Math.min(1, dt * 11)); c.lean = lerp(c.lean, clamp(ay * .011, -.085, .085), Math.min(1, dt * 8));
  const hard = Math.max(Math.abs(ay) / 8.5, -c.a / 9); if (c.ev && hard > .62 && c.v > 6 && Math.abs(c.s - P.s) < 110) { const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw); for (const w of [-1, 1]) { const ws = c.s - c.dir * c.hl * .6 * cy, wd = c.d - c.hl * .6 * sy + w * c.hw * .82; skids.mark('t' + c.b.id + w, place(ws, wd - .12, .035), place(ws, wd + .12, .035), .42); if (Math.random() < dt * 16) smoke(ws, wd, .14, '#d9d5cd', .34); } }
  c.flash = Math.max(0, (c.flash || 0) - dt);
}
/* two drivers got it wrong: over to the crash simulation */
function bump(c) { const b = c.b; if (b.dyn) return; b.v[0] = c.lv; b.v[1] = 0; b.v[2] = -c.dir * c.v; sim.env.wake(b, null, 9); }
/* what every driver can see this instant */
let traffic = [], hootT = 0;
function survey() {
  traffic = []; const add = (ref, s, d, vs, vd, hl, hw, hold, lim, fuzz, w) => traffic.push({ ref, s, d, vs, vd, hl, hw, hold, lim, fuzz, w });
  if (onRoad()) { const y = Math.abs(P.sim ? pb.yaw : 0), k = Math.abs(Math.sin(y)); if (P.sim) add(P, P.s, P.d, -pb.v[2], pb.v[0], lerp(P.hl, P.hw, k), lerp(P.hw, P.hl, k), 1, 10, .3, 1.1); else for (const hold of [.15, .8]) add(P, P.s, P.d, Math.cos(P.yaw) * P.v, Math.sin(P.yaw) * P.v + P.kd, P.hl, P.hw, hold, 9.8, .2, 1.1); }   // you might straighten up, or keep coming: plan for both
  for (const c of cars) { if (c.wreck) { const k = Math.abs(Math.sin(c.yaw)); add(c, c.s, c.d, c.vs || 0, c.vd || 0, lerp(c.hl, c.hw, k), lerp(c.hw, c.hl, k), 1, 10.4, .12, 1); } else if (c.cross) add(c, c.s, c.d, 0, c.cd * c.v, c.hw, c.hl, 9, 300, 0, 1); else add(c, c.s, c.d, c.dir * c.v, c.lv, c.hl, c.hw, 1.1, 10, .08, 1); }
  for (const o of obs) { const soft = o.type === 'CONE'; add(o, o.s, o.d, o.b && o.b.dyn ? -o.b.v[2] : o.vs || 0, o.b && o.b.dyn ? o.b.v[0] : o.vd || 0, o.hl, o.hw, 1.2, 10.4, .05, soft ? .06 : o.type === 'SIGN' || o.type === 'BIN' ? .5 : .9); }
}
function hoot(c) { c.flash = .7; if (hootT < tm && Math.abs(c.s - P.s) < 90) { hootT = tm + rnd(.5, 1.1); A.play.horn(1); } }
const BRAIN = { get side() { return SIDE; }, alarm(c, who, t) { if (!who) return; if (who.ref === P || Math.random() < .25) hoot(c); if (Math.abs(c.s - P.s) < 80 && c.v > 9 && (c.ev.a < -4 || Math.abs(c.ev.d - c.d) > 1.2)) A.play.screech(clamp((c.d - P.d) / 5, -1, 1), 1 / (1 + Math.abs(c.s - P.s) * .035)); } };
function follow(c, gap, lv, dt) {   // Intelligent Driver Model: the standard car-following rule used in traffic research
  const want = 3 + Math.max(0, c.v * 1.05 + c.v * (c.v - lv) / (2 * Math.sqrt(1.7 * 3.2)));
  let a = 1.7 * (1 - Math.pow(c.v / c.v0, 4) - Math.pow(want / Math.max(.3, gap), 2)); a = clamp(a, -8.5, 1.7);
  c.a = lerp(c.a, a, Math.min(1, dt * 8)); c.v = Math.max(0, c.v + a * dt);
}
const density = () => clamp((run0 + dist()) / 5200, 0, 1), dist = () => Math.max(0, P.s - start0); let run0 = 0, start0 = 6;
const lastIn = [null, null, null, null], needIn = [40, 60, 50, 60];
function spawnTraffic(first) {
  const top = P.s + 285;
  for (let i = 0; i < 4; i++) {
    const L = lastIn[i], where = first ? null : top; if (first) continue;
    if (closures.some(k => k.lane === i && where > k.s0 - 40 && where < k.s1 + 40)) continue;
    if (Math.abs(where - W.nearestJunction(where)) < 14) continue; const jn = W.join(where).d; if (jn > -40 && jn < 170) continue;   // the gates between maps stay clear
    if (!L || L.gone || Math.abs(where - L.s) > needIn[i]) addLane(i, where);
  }
}
function addLane(i, s) {
  if (cars.some(c => !c.cross && Math.abs(c.s - s) < 16 && Math.abs(c.d - laneD(i)) < 2.6)) return;
  const k = density(), slow = i === 0 || i === 3; needIn[i] = rnd(.5, 1.36) * (laneDir(i) > 0 ? lerp(slow ? 58 : 80, slow ? 32 : 42, k) : lerp(slow ? 72 : 100, slow ? 42 : 54, k));
  const r = Math.random(), type = slow && r < .17 ? 'LORRY' : slow && r < .26 ? 'BUS' : r < .4 ? 'VAN' : r < .54 ? 'PICKUP' : r < .7 ? 'SUV' : r < .78 ? 'TAXI' : 'SEDAN';
  lastIn[i] = newCar(type, s, laneD(i), { lane: i, dir: laneDir(i), yawBase: laneDir(i) > 0 ? 0 : Math.PI });
}

/* ================= junctions ================= */
const jGeo = {};
function addJunction(s) {
  const g = new THREE.Group(), S = side(), j = { s, off: rnd(JT), g, heads: [] };
  const mk = (type, ds, d, face, flip) => { const m = new THREE.Mesh(jGeo[type] ||= F.geometry(type), F.propMat); m.castShadow = true; place(s + ds, d, 0, m.position); m.rotation.y = face - heading(s); if (type === 'GANTRYLIGHT') m.scale.x = 1.35; if (flip) m.scale.x *= -1; g.add(m); m.updateMatrixWorld(true);
    for (const [x, hs] of type === 'LIGHTPOST' ? [[0, [3.82, 3.42, 3.02]]] : [[-1.9, [6.17, 5.77, 5.37]], [-5.2, [6.17, 5.77, 5.37]]]) j.heads.push({ p: hs.map(h => new V3(x, h, .5).applyMatrix4(m.matrixWorld)), cross: Math.abs(Math.sin(face)) > .5, s: s + ds, d: type === 'LIGHTPOST' ? d : d + (flip ? -1 : 1) * (Math.cos(face) > 0 ? x : -x) * 1.35, h: hs[1] }); };
  mk('LIGHTPOST', -8.8, -S * 11.95, 0); mk('GANTRYLIGHT', 9.4, -S * 12.15, 0, S > 0);
  mk('LIGHTPOST', 8.8, S * 11.95, Math.PI); mk('GANTRYLIGHT', -9.4, S * 12.15, Math.PI, S > 0);
  mk('LIGHTPOST', -5.5, 13.05, Math.PI / 2); mk('LIGHTPOST', 5.5, -13.05, -Math.PI / 2);
  scene.add(g); juncs.push(j); addSign('lights', s - 95, -S);
  for (const cd of [1, -1]) { const n = 1 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) crossCar(j, cd, -17 - i * 8); } return j;
}
function crossCar(j, cd, x) { const t = pick(['SEDAN', 'SUV', 'VAN', 'SEDAN', 'PICKUP']); newCar(t, j.s + cd * side() * 2.1, x * cd, { cross: true, j, cd, dir: 1, v: x > -34 ? 0 : 9, v0: rnd(10, 13), yawBase: cd * Math.PI / 2 }); }

/* ================= signs, roadworks, rocks and other trouble ================= */
const postGeo = F.geometry('POSTTRI'), KIND = {
  CONE: [.24, .24, 2, .03, 'a cone'], BARRIER: [.35, 1.4, 11, .16, 'a road barrier'], ARROWBOARD: [.6, 1.15, 30, .7, 'an arrow board'], SIGN: [.15, .5, 9, .1, 'a road sign'],
  BOULDER: [.8, .8, 27, 1.3, 'a boulder'], HAY: [.75, .7, 10, .3, 'a hay bale'], BIN: [.36, .36, 6, .1, 'a wheelie bin'],
  URCHIN: [.8, .8, 24, 1.1, 'a spiky urchin'], CHEST: [.45, .58, 10, .3, 'a treasure chest'], BARREL: [.4, .4, 7, .12, 'a barrel'], HAILBALL: [.8, .8, 24, 1.1, 'a giant hailstone'], CRATE: [.6, .6, 9, .22, 'a crate'], METEOR: [.8, .8, 28, 1.3, 'a meteorite'], CANISTER: [.42, .42, 8, .14, 'a fuel can'] };
/* what turns up on the road in each map: something that rolls, something soft, something small */
const JUNK = { sub: { BOULDER: 'URCHIN', HAY: 'CHEST', BIN: 'BARREL' }, jet: { BOULDER: 'HAILBALL', HAY: 'CRATE', BIN: 'CRATE' }, star: { BOULDER: 'METEOR', HAY: 'CANISTER', BIN: 'CANISTER' } };
const mk = f => { let s; return () => s ||= f(); }, OBB = { CONE: [mk(() => boxShape(.2, .7, .2, .2)), .012], BARRIER: [mk(() => boxShape(1.4, 1.15, .22, .5)), .11], ARROWBOARD: [mk(() => boxShape(1.15, 2.7, .55, .7)), .7], SIGN: [mk(() => boxShape(.42, 2.1, .1, 1)), .04], BOULDER: [mk(() => ballShape(.78)), 1.25], HAY: [mk(() => ballShape(.75)), .32], BIN: [mk(() => boxShape(.33, 1.15, .4, .5)), .05], URCHIN: [mk(() => ballShape(.78)), 1.0], CHEST: [mk(() => boxShape(.55, .8, .38, .3)), .3], BARREL: [mk(() => boxShape(.36, 1.0, .36, .45)), .1], HAILBALL: [mk(() => ballShape(.78)), 1.0], CRATE: [mk(() => boxShape(.56, 1.1, .56, .5)), .2], METEOR: [mk(() => ballShape(.78)), 1.25], CANISTER: [mk(() => boxShape(.4, 1.1, .4, .5)), .12] };
function addSign(kind, s, sd, text) {
  if (s < 12) return; const g = new THREE.Group(), post = new THREE.Mesh(postGeo, F.propMat), f = F.signFace(kind, text); post.castShadow = f.castShadow = true; f.position.set(0, kind === 'plate' ? 2.35 : 2.4, .08); g.add(post, f);
  if (kind === 'plate') { post.scale.x = 1; const p2 = post.clone(); post.position.x = -1.2; p2.position.x = 1.2; g.add(p2); }
  place(s, sd * ((kind === 'plate' ? 11.6 : 9.6) + W.SH), 0, g.position); g.rotation.y = -heading(s); scene.add(g); signs.push({ s, g }); return g;
}
function addOb(type, s, d, o = {}) {
  const J = kit() && JUNK[kit()]; if (J && J[type]) type = J[type];
  const k = KIND[type], g = new THREE.Group();
  if (type === 'SIGN') { const p = new THREE.Mesh(postGeo, F.propMat), f = F.signFace(o.face); f.position.set(0, 1.55, .08); p.scale.y = .62; p.castShadow = f.castShadow = true; g.add(p, f); }
  else { const m = new THREE.Mesh(jGeo[type] ||= F.geometry(type), F.propMat); m.castShadow = true; g.add(m); if (type === 'ARROWBOARD') { const f = F.signFace('arrow', o.arrow); f.position.set(0, 2.25, .09); g.add(f); } if (o.roll) { m.position.y = -k[0]; const p = new THREE.Group(); p.position.y = k[0]; g.remove(m); p.add(m); g.add(p); o.spinner = p; if (/BOULDER|URCHIN|HAILBALL|METEOR/.test(type)) m.position.y = -.7; } }
  const e = { type, s, d, hl: k[0], hw: k[1], g, yaw: 0, up: 0, block: type !== 'CONE' && type !== 'SIGN', ...o }; scene.add(g); obs.push(e);
  const [sh, m] = OBB[type], b = e.b = sim.add(new Body(sh(), m, { ref: e, kind: 'prop', fric: type === 'HAY' || o.roll ? .8 : .55 })); b.setPose(d, 0, -s, 0); return e;
}
/* nobody is already standing where the trouble appears */
function vacate(a, b, d, w) { for (const c of cars) if (!c.cross && !c.wreck && c.s > a && c.s < b && Math.abs(c.d - d) < w && c.s - P.s > 200) c.s = 1e9; }
let nextEvent = 260, nextWrench = 420, nextMark = 500, nextBend = 160, nextJ = 0;
function director() {
  const far = P.s + 372;
  while (W.junctionS(nextJ) < far) { const s = W.junctionS(nextJ++); if (s > P.s + 60) addJunction(s); }
  if (nextMark < far) { W.join(nextMark).d > -40 && W.join(nextMark).d < 60 || addSign('plate', nextMark, -side(), nextMark >= 1000 ? (nextMark / 1000).toFixed(1).replace('.0', '') + ' km down' : nextMark + ' m down'); nextMark += 500; }
  while (nextBend < far) { const k = curve(nextBend + 70); if (Math.abs(k) > .0026 && Math.abs(nextBend - W.nearestJunction(nextBend)) > 60) { addSign(k > 0 ? 'bendR' : 'bendL', nextBend, -side()); nextBend += 170; } else if (slope(nextBend + 40) > .165) { addSign('hill', nextBend, -side()); nextBend += 200; } nextBend += 30; }
  if (nextWrench < far) { const i = Math.random() * 4 | 0, m = new THREE.Mesh(jGeo.WRENCH ||= F.geometry('WRENCH'), F.propMat); scene.add(m); wrenches.push({ s: nextWrench, d: laneD(i) + rnd(-.6, .6), m }); nextWrench += rnd(330, 520) * (1 - up_('tools', .55, .015)); }
  if (nextEvent < far) {
    let s = nextEvent; const q = s - W.nearestJunction(s); if (Math.abs(q) < 85) { nextEvent = s = W.nearestJunction(s) + 90; if (s > far) return; }
    { const jn = W.join(s); if (jn.d > -190 && jn.d < 250) { nextEvent = s = jn.B + 262; if (s > far) return; } }
    const b = W.biomeAt(s), name = (b.t < .5 ? b.a : b.b).name, town = (b.t < .5 ? b.a : b.b).lamps, r = Math.random(), S = side();
    if (r < .42) {   // lane closure: advance signs, taper, arrow board, cones, then the works
      const lane = Math.random() < .55 ? 0 : 1, c = laneD(lane), e = lane === 0 ? -1 : 1, x = S * e, len = 26 + rnd(16), inn = lane === 0 ? S * .0 + 1 : -1;
      addSign('works', s - 85, -S); addOb('SIGN', s - 34, c, { face: 'works' });
      const open = lane === 0 ? S : -S;   // the side with the open lane
      for (let i = 0; i < 6; i++) addOb('CONE', s - 22 + i * 4.2, c - open * (2.1 - i * .82));
      addOb('ARROWBOARD', s + 4, c, { arrow: open > 0 ? 'R' : 'L' }); for (let i = 0; i < len; i += 5.5) addOb('CONE', s + 4 + i, c + open * 2.15);
      for (const q of [-1.1, 1.1]) { addOb('BARRIER', s + 9, c + q * .95); addOb('BARRIER', s + 4 + len, c + q * .95); } closures.push({ lane, s0: s - 24, s1: s + len + 6 }); vacate(s - 30, s + len + 10, c, 2.9); nextEvent = s + len;
    } else if (r < .72 && !town) {
      const hay = /Harvest/.test(name); addSign('rocks', s - 80, -S); const n = 1 + (Math.random() * (1.5 + density() * 2) | 0);
      vacate(s - 4, s + n * 14, 0, 11.4); for (let i = 0; i < n; i++) { const roll = Math.random() < .6; addOb(hay ? 'HAY' : 'BOULDER', s + i * rnd(9, 16), rnd(-8.8, 8.8), roll ? { roll: true, vs: rnd(4, 8), vd: rnd(-1.6, 1.6) } : {}); }
    } else if (town) { vacate(s - 5, s + 60, 0, 11.4); for (let i = 0; i < 2 + density() * 3; i++) addOb('BIN', s + i * rnd(7, 13), pick([-1, 1]) * rnd(3.4, 9.6), { roll: false }); }
    else { const d0 = laneD(pick([0, 1, 1, 2])); vacate(s - 5, s + 30, d0, 4.2); for (let i = 0; i < 5; i++) addOb('CONE', s + i * rnd(3, 7), d0 + rnd(-2.4, 2.4)); addOb('SIGN', s + 8, d0, { face: 'hill' }); }
    nextEvent += rnd(120, 200) * lerp(1.25, .72, density());
  }
}
function clearWorld() {
  cars.forEach(free); obs.forEach(o => scene.remove(o.g)); juncs.forEach(j => scene.remove(j.g)); signs.forEach(o => scene.remove(o.g)); wrenches.forEach(o => scene.remove(o.m)); debris.forEach(o => { scene.remove(o.g); sim.remove(o.b); }); obs.forEach(o => sim.remove(o.b));
  cars = []; obs = []; closures = []; juncs = []; signs = []; wrenches = []; debris = []; lastIn.fill(null); life.clear(); bubbles.a = [];
}

/* ================= effects ================= */
const cc = {}, colr = h => cc[h] ||= new THREE.Color(h);
/* under water there is no smoke: everything comes out as bubbles */
const sea = () => mapI % 4 === 1;
function bubble(s, d, up, size, vel, life = rnd(.9, 2), rise) { bubbles.add(place(s, d, up), vel || new V3(rnd(-.6, .6), rnd(.2, 1.4), rnd(-.6, .6)), size * rnd(.5, 1.3), life, rise); }
function smoke(s, d, up, col, size, o = {}) { if (sea()) { const v = o.vel || new V3(); for (let i = 0; i < 2; i++) bubble(s + rnd(-.2, .2), d + rnd(-.2, .2), up, size * .3, new V3(rnd(-1, 1) + v.x * .5, rnd(.2, 1.6) + v.y * .4, rnd(-1, 1) + v.z * .5)); if (Math.random() < .7) return; col = '#d9cba0'; size *= .8; } const pos = place(s, d, up); puffs.add({ pos, vel: new V3(rnd(-.8, .8), rnd(.6, 1.6), rnd(-.8, .8)).add(o.vel || new V3()), size: size * rnd(.7, 1.2), life: o.life || rnd(.7, 1.2), grow: o.grow || 1.5, drag: 1.4, col: colr(col), spin: .8 }); }
function flame(s, d, up, size, o = {}) { if (sea()) { const v = o.vel || new V3(); for (let i = 0; i < 2; i++) bubble(s, d, up, size * .32, new V3(rnd(-1.4, 1.4), rnd(.4, 2), rnd(-1.4, 1.4)).addScaledVector(v, .5)); if (Math.random() < .62) return; } fire.add({ pos: place(s, d, up), vel: new V3(rnd(-.6, .6), rnd(1, 2.6), rnd(-.6, .6)).add(o.vel || new V3()), size: size * rnd(.7, 1.25), life: o.life || rnd(.3, .6), grow: o.grow || 1.1, drag: o.drag || 1.5, col: o.col || HOT[Math.random() * 3 | 0], spin: 2 }); }
const HOT = [new THREE.Color(3.6, 1.35, .22), new THREE.Color(4.6, 2.2, .45), new THREE.Color(2.6, .7, .12)], SPARK = new THREE.Color(5.5, 2.7, .8), WINDC = new THREE.Color(.55, .62, .7), PLASMA = [new THREE.Color(1.9, .7, 4.6), new THREE.Color(3.2, 1.4, 5), new THREE.Color(.9, .9, 4.8)], VAPOR = new THREE.Color(.8, .85, .95), STARDUST = new THREE.Color(1.3, 1.1, 2.6), GOLD = new THREE.Color(4.5, 3, .6);
function shards(s, d, up, col, n, sp = 7, size = .1) { const f = fwd(s); for (let i = 0; i < n; i++) chips.add({ pos: place(s, d, up), vel: new V3(rnd(-sp, sp), rnd(1, sp), rnd(-sp, sp)).addScaledVector(f, P.v * .6), size: size * rnd(.6, 1.8), life: rnd(.7, 1.7), g: 17, col: colr(Array.isArray(col) ? pick(col) : col), spin: 9, floor: roadY(s) - 1.2 }); }
function sparks(s, d, up, n, sp = 7) { const f = fwd(s), fl = roadY(s) + .02; for (let i = 0; i < n; i++) streams.add({ p: place(s, d, up), v: new V3(rnd(-sp, sp), rnd(.5, sp), rnd(-sp, sp)).addScaledVector(f, P.v * rnd(.45, .95)), life: rnd(.25, .75), c: SPARK, w: .028, k: rnd(.5, 1.3), floor: fl - .3 }); }
/* the picture itself gets shoved by big hits */
const ring = { t: 9, k: 0, x: .5, y: .5 }; let hurtV = 0, fovKick = 0, flashV = 0, boomK = 0;
function shockwave(pos, k) { const v = pos.clone().project(camera); ring.t = 0; ring.k = k; ring.x = clamp(v.x * .5 + .5, 0, 1); ring.y = clamp(v.y * .5 + .5, 0, 1); }
function explode(s, d) {
  const c = place(s, d, 1), f = fwd(s).multiplyScalar(P.v * .25); shockwave(c, 1.15); pb.asleep = false; pb.v[1] += 3; pb.w[0] += rnd(-2, 2); pb.w[2] += pick([-1, 1]) * rnd(2, 4.2); sim.blast(d, .3, -s, 6, 12); for (const c of cars) if (c.wreck && c.b.crushed > .5 && Math.abs(c.s - s) < 7) c.fire = rnd(4, 9); flashV = .35; boom.position.copy(c).y += 1.5; boomK = 150;
  for (let i = 0; i < 26; i++) { const a = rnd(6.28), q = rnd(1, 7); flame(s, d, rnd(.6, 1.4), rnd(.5, 1.25), { vel: new V3(Math.cos(a) * q, rnd(1, 7), Math.sin(a) * q).add(f), life: rnd(.4, .95), grow: 1.6, drag: 2.6 }); }
  for (let i = 0; i < 16; i++) { const a = rnd(6.28), q = rnd(1, 4); puffs.add({ pos: place(s, d, rnd(1, 2)), vel: new V3(Math.cos(a) * q, rnd(2, 6), Math.sin(a) * q).add(f), size: rnd(.6, 1.2), life: rnd(1.4, 2.6), grow: 2, drag: 1.5, col: colr(pick(['#2a2b31', '#3d3e46', '#55565e'])), spin: .6 }); }
  sparks(s, d, 1, 70, 13); if (sea()) for (let i = 0; i < 90; i++) { const a = rnd(6.28), q = rnd(1, 7); bubble(s, d, rnd(.4, 1.6), rnd(.08, .24), new V3(Math.cos(a) * q, rnd(0, 6), Math.sin(a) * q), rnd(1, 2.8)); } shards(s, d, 1, ['#1d1f24', PAINTS[save.paint][1], '#dfe6ee', '#33363d'], 46, 12, .15);
}
const fwd = s => { const h = heading(s); return new V3(Math.sin(h), -slope(s), -Math.cos(h)); };
const LEAF = ['#ef8a2c', '#e0b12f', '#c9502a'];
let boltT = 0; const run_ok = () => (mode === 'run' || mode === 'title') && rig.k > .6;
function ambient(dt) { const m = W.biomeAt(P.s), z = m.t > .5 ? m.b : m.a; if (z.name === 'Harvest Valley' && Math.random() < dt * 9) chips.add({ pos: place(P.s + rnd(8, 45) + P.v * .7, P.d + rnd(-14, 14), rnd(1, 8)), vel: new V3(rnd(-2.5, 1), -1.3, rnd(-1.5, 1.5)), size: .11 * rnd(.8, 1.4), life: rnd(1.6, 3), col: colr(pick(LEAF)), spin: 4 });
  if (z.bolts && Math.random() < dt * .34) { const s = P.s + rnd(70, 230), d = pick([-1, 1]) * rnd(26, 95); let a = place(s, d, 62), y = 62; const C_ = new THREE.Color(3.4, 3.6, 5.2); for (let i = 0; i < 7; i++) { y -= rnd(9, 14); const b = place(s + rnd(-7, 7), d + rnd(-7, 7), y); streams.add({ p: a.clone(), v: b.clone().sub(a).multiplyScalar(-1), g: 0, len: 1, life: rnd(.16, .34), c: C_, w: .34, k: 1.6 }); a = b; } flashV = Math.max(flashV, .3); boltT = .25; A.play.thunder(clamp(d / 60, -1, 1), 1 - (s - P.s) / 320); }
  // what each kit leaves behind it
  { const kd = rig.kind, run_ = mode === 'run' && !panel, u = rig.k < .55 ? 0 : run_ || mode === 'title' ? .35 + Math.min(1, P.v / 26) * .65 : mode === 'dead' ? .15 : .3; if (kd && u) { car.updateMatrixWorld(); const back_ = fwd(P.s).multiplyScalar(-1); for (const [x, y, zz, k] of vents(kd, C)) { let n = dt * u * k * (kd === 'sub' ? 62 : 50); while (n > 0) { if (Math.random() < n) { const q = new V3(x + rnd(-.1, .1), y + rnd(-.1, .1), zz).applyMatrix4(body.matrixWorld), drift = P.v * (kd === 'sub' ? .42 : .62), v = fwd(P.s).multiplyScalar(drift).add(new V3(rnd(-.8, .8), rnd(-.3, .9), rnd(-.8, .8))); if (kd === 'sub') bubbles.add(q, v, rnd(.03, .13) * (k > 1 ? 1.2 : .9), rnd(.8, 2.1), rnd(.8, 2)); else fire.add({ pos: q, vel: v, size: rnd(.1, .19) * (.7 + u * .6), life: rnd(.1, .24), grow: .9, drag: 1.2, col: (kd === 'star' ? PLASMA : HOT)[Math.random() * 3 | 0], spin: 3 }); } n--; } } } }
  if (rig.kind === 'jet' && run_ok() && P.v > 14 && Math.random() < dt * 30) for (const sd of [-1, 1]) streams.add({ p: new V3(sd * (C.hw + .6), .7, .9).applyMatrix4(body.matrixWorld), v: fwd(P.s).multiplyScalar(P.v * .1), g: 0, len: .5, life: .5, c: VAPOR, w: .022, k: .55 });
  if (rig.kind === 'star' && run_ok() && Math.random() < dt * 26) streams.add({ p: place(P.s - 2.4, P.d + rnd(-.8, .8), rnd(.3, 1.2) + P.up), v: fwd(P.s).multiplyScalar(P.v * .3).add(new V3(rnd(-1, 1), rnd(-.4, 1), 0)), g: 0, len: .05, life: rnd(.5, 1.1), c: STARDUST, w: .024, k: .8 });
  if (P.v > 30 && mode === 'run' && Math.random() < dt * (P.v - 30) * 1.7) { const sd = pick([-1, 1]), f = fwd(P.s); streams.add({ p: place(P.s + rnd(8, 22), P.d + sd * rnd(1.8, 5), rnd(.4, 3)), v: f.multiplyScalar(-P.v * .25), g: 0, len: .22, life: .4, c: WINDC, w: .02, k: .5 }); } }

/* ================= damage ================= */
function effect(k) {
  const h = P.hp[k];
  if (k === 'engine') return h <= 0 ? 'Dead' : h < 45 ? 'Smoking, much slower' : 'Losing power';
  if (k.startsWith('wheel')) return h <= 0 ? 'Gone' : 'Pulls ' + (k === 'wheelL' ? 'left' : 'right');
  if (k.startsWith('lamp')) return h <= 40 ? 'Light out' : 'Cracked';
  if (k.startsWith('door')) return h <= 0 ? 'Ripped off, wheel exposed' : h < 60 ? 'Hanging open' : 'Dented';
  return h < 45 ? 'Little grip, weak brakes' : 'Less grip';
}
let lastHit = '', hitQ = 0;
function hurt(list, word) {
  let top = null; if (trans) return;
  for (let [k, amt] of list) {
    amt *= (k === 'engine' || k.startsWith('lamp')) ? soak(P.evo, lvl('bar'), .55) : soak(P.evo, lvl('cage'), k === 'rear' ? .3 : .55);
    if (k.startsWith('door') && P.hp[k] <= 0) { k = 'wheel' + k.slice(-1); amt *= .8; }
    if (amt < .4) continue; const was = P.hp[k]; P.hp[k] = Math.max(0, was - amt); if (k.startsWith('lamp') && was > 40 && P.hp[k] <= 40) { A.play.glass(); shards(P.s + 2, P.d + (k === 'lampL' ? -.6 : .6), .7, ['#ffffff', '#fff3c9'], 14, 6, .06); }
    const q = P.hot[k] ||= { a: 0, t: -9 }; if (tm - q.t > .9) q.a = 0; q.a += was - P.hp[k]; q.t = tm; if (!top || q.a > P.hot[top[0]].a) top = [k, amt];
  }
  if (word) lastHit = word; if (!top) return; const live = PARTS_.filter(k => P.hot[k] && tm - P.hot[k].t < .9 && P.hot[k].a > 1.5).sort((a, b) => P.hot[b].a - P.hot[a].a); if (live.length) showDamage(live.slice(0, 4), live[0]);
  if (P.hp.engine <= 0 || (P.hp.wheelL <= 0 && P.hp.wheelR <= 0)) { if (P.sim && pb.up < .75 && P.hp.engine > 0) return; die(); }   // rolling: let it finish first
}
/* turn a point of contact on the car into the parts that take the hit */
function zone(lx, ly, nf, nl, amt) {
  const a = Math.abs(ly) / P.hw, sd = ly < 0 ? 'L' : 'R', f = lx / P.hl;
  if (Math.abs(nf) > Math.abs(nl)) {
    if (nf < 0) return [['rear', amt]];
    return a < .38 ? [['engine', amt], ['lampL', amt * .25], ['lampR', amt * .25]] : [['lamp' + sd, amt * 1.2], ['engine', amt * .5], ['wheel' + sd, amt * .55]];
  }
  const s2 = nl < 0 ? 'L' : 'R'; return f > .3 ? [['wheel' + s2, amt], ['door' + s2, amt * .5]] : f > -.62 ? [['door' + s2, amt * 1.2], ['wheel' + s2, amt * .2]] : [['rear', amt * .8], ['door' + s2, amt * .4]];
}
/* two boxes in road space: returns how deep, which way, and where on box a */
let stuck = 0; const lastBang = new Map();
function unstick(dt) {   // never leave the player wedged: whatever is jammed against the car gets shoved to the verge
  const v = P.sim ? pb.speed : P.v; stuck = v < 3.4 && !braking && dist() > 20 && (!P.sim || pb.up > .5) ? stuck + dt : Math.max(0, stuck - dt * 2); const long = P.sim && P.simT > 3.6 && pb.up > .8; if (stuck < 1 && !long) return; stuck = 0; if (long) P.simT = 2; let hitAny = false;
  for (const q of [...cars, ...obs.filter(o => o.b.m > .1)]) { const ds = q.s - P.s, dd = q.d - P.d, r = q.hl + 3.4; if (Math.abs(ds) > r || ds < -r * .8 || Math.abs(dd) > q.hw + 2.6) continue; const b = q.b; if (!b.dyn) sim.env.wake(b, null, 9); b.asleep = false; b.quiet = 0; b.ghost = 2; const sd = (Math.abs(dd) > .4 ? Math.sign(dd) : -Math.sign(P.d)) || 1; b.v[0] = sd * 6; b.v[1] = 2; b.v[2] = clamp(b.v[2], -4, 2); hitAny = true; for (let i = 0; i < 5; i++) smoke(q.s + rnd(-1, 1), q.d + rnd(-1, 1), .3, '#dcdad4', .4); }
  if (hitAny) toast('Shove!', 'hint', 700); if (P.sim) { pb.since = 9; pb.quiet = 0; const f = [-pb.R[2], -pb.R[8]]; if (Math.abs(wrap(pb.yaw)) < .9) { const q = Math.max(6, pb.speed); pb.v[0] = f[0] * q; pb.v[2] = f[1] * q; } else pb.w[1] = Math.sign(wrap(pb.yaw)) * 2.6; } else P.v = Math.max(P.v, 7);
}
let slowT = 0, slowMax = 1, boomAt = 0, deadR = 0, crashDv = 0;
function slam(k) { if (slowT <= 0 && mode === 'run') camSide = P.d > 0 ? -1 : 1; const t = .28 + k * .55; if (t > slowT) { slowT = t; slowMax = t; } }
/* read back what the simulation did this frame: damage, sparks, glass, sound, camera */
function aftermath(dt) {
  P.free = Math.min(1.4, P.free + dt * 2.2); let budget = 26, grind = 0; const alive = mode === 'run';
  for (const e of sim.events) {
    const J = e.j || 1e-6, x = e.p[0] / J, y = e.p[1] / J, z = e.p[2] / J, s = -z, hero = e.a === pb ? 1 : e.b === pb ? 2 : 0, A_ = e.a, B_ = e.b, near_ = Math.abs(s - P.s) < 75; if (!near_ && !hero) continue;
    const metal = A_.kind === 'car' || B_ && B_.kind === 'car' || A_.kind === 'part', hit = Math.hypot(e.n[0], e.n[1], e.n[2]) / Math.min(A_.m, B_ ? B_.m : 99), pan = clamp((x - P.d) / 4, -1, 1), key = A_.id * 4096 + (B_ ? B_.id : e.type), ago = tm - (lastBang.get(key) ?? -9), light_ = A_.m < .2 || B_ && B_.m < .2;
    // sparks and scraped paint come from the exact point of contact
    if (metal && e.slide > 2.5 && budget > 0 && (e.type !== 2 || A_.up < .93 || A_.load < 3)) { const n = Math.min(budget, Math.ceil(Math.min(7, e.slide * .16 + e.bent * 26) * (.4 + Math.random() * .6))); budget -= n; const v = A_.velAt(x, y, z, [0, 0, 0]), f = fwd(s), h = heading(s); for (let i = 0; i < n; i++) streams.add({ p: place(s + rnd(-.2, .2), x + rnd(-.2, .2), Math.max(.05, y)), v: f.clone().multiplyScalar(-v[2] * rnd(.4, 1)).add(new V3(Math.cos(h) * (v[0] * .7 + rnd(-3, 3)), rnd(.5, 5), Math.sin(h) * (v[0] * .7 + rnd(-3, 3)))), life: rnd(.2, .7), c: SPARK, w: .026, k: rnd(.5, 1.3), floor: roadY(s) - .3 }); grind = Math.max(grind, Math.min(1, e.slide / 16) * (hero ? 1 : .35)); if (e.type === 2) skids.mark('g' + A_.id, place(s, x - .12, .035), place(s, x + .12, .035), Math.min(.42, .12 + e.slide * .015)); }
    if (e.bent > .01 && budget > 0 && Math.random() < .7) { const c = A_.ref && A_.ref.mesh ? A_.ref : B_ && B_.ref && B_.ref.mesh ? B_.ref : null; budget -= 2; shards(s, x, y, [c && Math.random() < .5 ? '#' + c.mesh.material.u.uPaint.value.getHexString() : PAINTS[save.paint][1], '#dfe6ee', '#1d1f24'], 2 + Math.min(5, e.bent * 30 | 0), 7, .085); }
    // the bang itself
    const big = clamp(e.app / 30, 0, 1), snd = e.type === 1 ? e.app : e.app * .7; if (snd > (light_ ? 3 : 2) && ago > .16) { lastBang.set(key, tm); if (lastBang.size > 200) lastBang.clear(); const o = [A_, B_].find(b => b && b.ref && b.ref.type && !b.ref.mesh), kind = o && o.ref.type; if (light_ && !metal) A.play.clink(pan); else if (light_ && !/BARRIER|SIGN/.test(kind || '')) A.play.knock(); else A.play.crash(clamp(snd / 28, .08, 1) * (hero ? 1 : .55), pan, kind);
      if (!light_ && e.type === 1) { for (let i = 0; i < 4 + big * 12; i++) smoke(s + rnd(-.6, .6), x + rnd(-.6, .6), y, '#cfcac2', .26 + big * .2, { grow: 1.8 }); if (e.app > 7) { shards(s, x, 1, ['#dfeaf2', '#bcd2de', '#ffffff'], 8 + big * 26, 8, .06); if (e.app > 12) { shockwave(place(s, x, .8), big * (hero ? .8 : .4)); for (let i = 0; i < big * 8; i++) flame(s, x, y, .22 + big * .26, { life: rnd(.1, .26) }); boom.position.copy(place(s, x, 1.4)); boomK = Math.max(boomK, big * 60); } } }
      else if (metal && e.type === 2 && e.app > 4) for (let i = 0; i < 6; i++) smoke(s + rnd(-1, 1), x + rnd(-1, 1), .1, '#c9c2b6', .32); }
    for (const b of [A_, B_]) if (b && b.kind === 'car' && !b.hero && b.dirty && b.ref) b.ref.bend = true;
    if (!hero) continue;
    // what it did to you
    const L = hero === 1 ? e.la : e.lb, g = (hero === 1 ? -1 : 1) / (Math.hypot(e.n[0], e.n[1], e.n[2]) || 1), R = pb.R, nx = e.n[0] * g, ny = e.n[1] * g, nz = e.n[2] * g, nl = R[0] * nx + R[3] * ny + R[6] * nz, nf = -(R[2] * nx + R[5] * ny + R[8] * nz), nu = R[1] * nx + R[4] * ny + R[7] * nz, other = hero === 1 ? B_ : A_, ref = other && other.ref;
    if (light_ && ref) { if (!P.sim) P.v = Math.max(0, P.v - e.j * 1.1); if (ref.hit || !alive) continue; ref.hit = 1; const k = KIND[ref.type], q = Math.min(1.4, e.app / 28); let amt = k[2] * (.35 + q * .75); if ((lvl('bar') || P.evo) && /CONE|SIGN|BIN|BARREL|CANISTER/.test(ref.type)) amt = 0; shake = Math.max(shake, clamp(k[2] / 26 * q, .1, .6)); const col = { BIN: ['#1fae5c', '#f1efe8', '#b9764a'], CONE: ['#ff6a1a'], BARREL: ['#9a6238', '#7a4a2a'], CRATE: ['#9a6238', '#ff9850'], CHEST: ['#e8b23a', '#9a6238'], CANISTER: ['#ff9a3a', '#d8dde4'] }[ref.type] || ['#dd2a20', '#f7f7f2']; shards(s, x, .8, col, 9, 7, .1); hurt(zone(Math.max(-L[2] / J, 1.4), L[0] / J, 1, 0, amt), 'Hit ' + k[4]); continue; }
    if (e.type === 2 && P.sim === false) continue; const use = Math.min(P.free, hit); P.free -= use; const dv = Math.min(hit - use, .3 + e.app * 1.1); crashDv += hit; if (ref && ref.type === 'HAY') shards(s, x, 1, ['#e5b751', '#c8973a'], 14, 6, .13); else if (ref && ref.type === 'HAILBALL') shards(s, x, 1, ['#bfe8ff', '#ffffff'], 18, 7, .14);
    shake = Math.max(shake, clamp(hit / 5, 0, 1.25)); hurtV = Math.max(hurtV, clamp(hit / 7, 0, .9)); if (hit > 1.6) { flashV = Math.max(flashV, clamp(hit / 26, 0, .22)); if (alive && e.app > 11) slam(clamp((e.app - 10) / 30, 0, 1)); if (hit > 3) buzz(40); }
    if (!alive || dv <= .02) continue; const f = e.type === 1 ? 3.4 : e.type === 3 ? 2.3 : 1.2, word = e.type === 1 && ref ? 'Hit ' + (WORD[ref.type] || KIND[ref.type][4]) + (ref.dir < 0 && e.app > 28 ? ' head on' : '') : e.type === 3 ? 'Hit the crash barrier' : 'Rolled it';
    hurt(Math.abs(nu) > .72 ? [['doorL', dv * f * .5], ['doorR', dv * f * .5], ['engine', dv * f * .3]] : zone(-L[2] / J, L[0] / J, nf, nl, dv * f), word);
  }
  scr = Math.max(scr - dt * 5, grind);
  for (const c of cars) if (c.bend || c.b.dirty && c.wreck) { c.bend = false; crumple(c); breakBits(c); if (c.b.dirty) crumple(c); }
}
/* follow the simulated car, and decide when it is over or under control again */
function ride(dt) {
  const s0 = P.s; pb.world(0, 0, 0, w3); P.s = -w3[2]; P.d = w3[0]; P.up = pb.up > .8 ? Math.max(0, w3[1]) : 0; P.y = roadY(P.s) + P.up; P.yaw = pb.yaw; const v = pb.v; P.v = Math.max(0, Math.hypot(v[0], v[2]) * (v[2] < 0 ? 1 : 0)); const alive = mode === 'run'; if (alive && P.s > s0) pts += (P.s - s0) * mult(); if (!alive) return;
  P.simT = (P.simT || 0) + dt; const over_ = pb.up < .75, still = stopped(P.over || 0); P.flip = !over_ ? 0 : still || pb.asleep ? P.flip + dt : Math.max(0, P.flip - dt); P.over = over_ ? (P.over || 0) + dt : 0;
  if (P.flip > .55 || P.over > 16 && pb.speed < 1.5) { lastHit = pb.up < -.4 ? 'Ended up on the roof' : 'Ended up on its side'; die(); return; }   // upside down is not the end until everything has stopped moving
  if (Math.abs(P.d) > 9.4 + W.SH && pb.speed < (over_ ? .5 : 6)) { P.off = (P.off || 0) + dt; if (P.off > .5) { lastHit = 'Left the road'; die(); return; } } else P.off = 0;
  const ok = pb.up > .99 && pb.load >= (P.hp.wheelL > 0) + (P.hp.wheelR > 0) + 1 && Math.abs(P.d) <= 7.75 + W.SH && P.up < .2, y = Math.abs(wrap(P.yaw - drv.want)); if (ok && pb.since > .32 && y < .2 && Math.abs(pb.w[1]) < 1.6 && Math.abs(v[0]) < 9) regain(); else if (ok && pb.since > 1.2 && y < .5) regain();
}
function pickups() {
  for (const c of cars) if (!c.hop && !P.sim && P.up > c.h * .72 && Math.abs(P.s - c.s) < 2 && Math.abs(P.d - c.d) < 1.8) { c.hop = 1; bonus('Jumped it!', 200); }
  for (const w of wrenches) if (!w.got && mode === 'run' && Math.abs(w.s - P.s) < 2.6 && Math.abs(w.d - P.d) < 1.7 && P.up < 2) { w.got = 1; scene.remove(w.m); repair(); }
}
function repair() {
  const amt = 34 + up_('tools', 45, 2.4), bad = PARTS_.slice().sort((a, b) => P.hp[a] - P.hp[b]).filter(k => P.hp[k] < 100).slice(0, 3); A.play.fix();
  for (let i = 0; i < 16; i++) chips.add({ pos: place(P.s, P.d + rnd(-1, 1), rnd(.5, 2)), vel: new V3(rnd(-2, 2), rnd(2, 5), rnd(-2, 2)).addScaledVector(fwd(P.s), P.v), size: .09, life: .8, col: colr('#ffc928'), spin: 6 });
  for (let i = 0; i < 26; i++) { const a = i / 26 * 6.28; streams.add({ p: place(P.s, P.d, 1), v: new V3(Math.cos(a) * 6, rnd(1, 6), Math.sin(a) * 6).addScaledVector(fwd(P.s), P.v), g: 9, life: rnd(.4, .8), c: GOLD, w: .035, k: 1 }); }
  if (!bad.length) { bonus('Spare wrench', 75); return; }
  for (const k of bad) { P.hp[k] = Math.min(100, P.hp[k] + amt); const back = { wheelL: ['wheelFL'], wheelR: ['wheelFR'], doorL: ['doorL'], doorR: ['doorR'], rear: ['bumperR'], engine: ['hood'], lampL: ['bumperF'], lampR: ['bumperF'] }[k]; for (const q of back) if (P.gone[q]) { P.gone[q] = 0; part[q].visible = true; } }
  pb.heal(.35); showDamage(bad, bad[0], true);
}

/* ================= run state ================= */
let mode = 'title', panel = null, pts = 0, chain = 0, chainT = 0, near = 0, shake = 0, deadT = 0, tm = 0, hornT = 0, ranRed = null, wrongT = 0, topV = 0, steerRaw = 0, braking = false;
const mult = () => (1 + Math.floor(dist() / 400) * .2 + run0 / 2600) * (1 + save.evo * .2);
let trans = null;   // going through a gate
function begin() {
  A.wake(); setSide(); lastHit = ''; clearWorld(); resetCar(); mode = 'run'; pts = chain = near = shake = deadT = topV = hurtV = 0; slowT = 0; deadR = 0; boomAt = 99; crashDv = 0; stuck = 0; hoodOff = true; skids.clear(); puffs.a = []; fire.a = []; zoneI = -1; zoneT = .7; ranRed = null; mapCard = mapI % 4 ? 1 : 0;
  goMap(save.from); const base = W.mapStart(mapI) + (mapI ? 60 : 0); run0 = mapI % 4 * 1300; start0 = base + 6; rig.snap(kit());
  P.s = base + 6 + lvl('start') * 300; const nj = W.nearestJunction(P.s); if (Math.abs(nj - P.s) < 30) P.s = nj + 32;
  P.d = laneD(1); P.v = lvl('start') ? 20 : 8; P.yaw = P.kd = P.steer = P.up = P.vy = P.air = 0; P.y = roadY(P.s);
  nextEvent = P.s + 230; nextWrench = P.s + 380; nextMark = Math.ceil((P.s + 60) / 500) * 500; nextBend = P.s + 90; nextJ = Math.max(0, Math.floor((P.s - 900) / 640)); lastC = -99; updateChunks(P.s);
  for (let i = 0; i < 4; i++) for (let s = P.s + (i < 2 ? 75 : 110) + rnd(40); s < P.s + 280; s += needIn[i]) if (Math.abs(s - W.nearestJunction(s)) > 16) addLane(i, s);
  closePanel(); $('hud').classList.add('on'); seen = 0; $('zone').classList.remove('on'); $('title').classList.remove('on'); camSnap = 1; $('dmg').classList.remove('on');
  if (save.runs < 2) toast(matchMedia('(pointer:coarse)').matches ? (opt.steer === 'tap' ? 'Hold left or right to steer' : 'Drag to steer') : 'Steer with the arrow keys', 'hint', 3200);
}
/* switch the whole world to map k */
function goMap(k) { if (k === mapI && W.curMap() === k) return; mapI = k; W.setMap(k); for (const M of [chunks, ahead]) { for (const c of M.values()) dropChunk(c); M.clear(); } lastC = -99; gate.clear(); envKey = ''; A.key((k % 4) * 5); }
/* through the gate: the next map opens and the car changes into whatever it needs to be there */
function cross() {
  const from = mapI % 4; mapI++; W.setMap(mapI); const to = mapI % 4; for (const c of chunks.values()) dropChunk(c); chunks.clear(); for (const [i, c] of ahead) { c.mesh.visible = true; chunks.set(i, c); } ahead.clear(); lastC = -99; clearWorld(); updateChunks(P.s); gate.clear(); envKey = ''; skids.clear(); puffs.a = []; fire.a = [];
  nextEvent = Math.max(nextEvent, P.s + 270); nextWrench = Math.max(nextWrench, P.s + 300); nextBend = Math.max(nextBend, P.s + 200); save.map = Math.max(save.map, to); store(); rig.change(kit()); zoneI = -1; zoneT = .5; mapCard = 1; vista.want(mapI);
  if (mode !== 'run') { rig.snap(kit()); return; }
  if (P.sim) { P.sim = false; P.simT = 0; pb.dyn = false; P.yaw = 0; P.v = Math.max(14, pb.speed); P.y = roadY(P.s); P.vy = -slope(P.s) * P.v; P.up = 0; } P.flip = P.over = P.off = 0; P.kd = 0; P.d = clamp(P.d, -EDGE + 1, EDGE - 1); P.v = clamp(P.v, 17, 44);
  trans = { t: 0, dur: 3.5, from, to, side: P.d > 0 ? -1 : 1 }; $('zone').classList.remove('on'); $('toast').className = ''; trackColours(); flashV = 1.25; shake = .8; camSnap = 1; slowT = 0; const gv = -slope(P.s) * P.v;
  if (to === 1) { P.v *= .82; P.y = roadY(P.s); P.vy = gv; P.up = 0; for (let i = 0; i < 170; i++) { const a = rnd(6.28), q = rnd(1, 9); bubble(P.s + rnd(-2, 4), P.d + rnd(-2.5, 2.5), rnd(.2, 2.6), rnd(.06, .3), new V3(Math.cos(a) * q, rnd(-1, 5), Math.sin(a) * q).addScaledVector(fwd(P.s), P.v * .5), rnd(1, 3.4)); } }
  else if (to === 2) { P.y = roadY(P.s) + .6; P.vy = gv + 15; }
  else if (to === 3) { P.y = roadY(P.s) + .6; P.vy = gv + 14; }
  else { P.y = roadY(P.s) + 9.5; P.vy = gv - 1; }
  if (to !== 1) for (let i = 0; i < 46; i++) { const a = rnd(6.28), q = rnd(2, 9); puffs.add({ pos: place(P.s + rnd(-3, 6), P.d + rnd(-4, 4), rnd(0, 3) + P.up), vel: new V3(Math.cos(a) * q, rnd(-1, 4), Math.sin(a) * q).addScaledVector(fwd(P.s), P.v * .4), size: rnd(.7, 1.7), life: rnd(.7, 1.8), grow: 2, drag: 1.4, col: colr(to === 2 ? pick(['#ffffff', '#e2f4ff', '#c9ecff']) : to === 3 ? pick(['#cfc4ff', '#ffd9b0', '#ffffff']) : pick(['#c9a4ff', '#a8f0ff', '#ffffff'])), spin: .5 }); }
  for (let i = 0; i < 40; i++) { const a = i / 40 * 6.28; streams.add({ p: place(P.s, P.d, 1 + P.up), v: new V3(Math.cos(a) * 11, Math.sin(a) * 11, 0).addScaledVector(fwd(P.s), P.v), g: 0, life: rnd(.4, .9), c: to === 1 ? new THREE.Color(.8, 3, 4) : to === 2 ? VAPOR : PLASMA[i % 3], w: .05, k: 1 }); }
  shockwave(place(P.s, P.d, 1 + P.up), 1.1); A.play.gate(to); buzz(120); for (const k of PARTS_) if (P.hp[k] < 100) P.hp[k] = Math.min(100, P.hp[k] + 25); for (const [q, k] of [['wheelFL', 'wheelL'], ['wheelFR', 'wheelR'], ['doorL', 'doorL'], ['doorR', 'doorR'], ['bumperR', 'rear'], ['hood', 'engine'], ['bumperF', 'lampL']]) if (P.gone[q] && P.hp[k] > 0) { P.gone[q] = 0; part[q].visible = true; } pb.heal(.3); bonus('Map ' + (to + 1), 1500);
  // a few drivers come through with you, and change one after another
  const old = MAPS[from].kit; [[0, 24], [0, 58], [1, 92], [2, 104], [3, 74]].forEach(([l, ds], i) => { const c = newCar(pick(['SEDAN', 'SUV', 'VAN', 'PICKUP', 'TAXI']), P.s + ds, laneD(l), { lane: l, dir: laneDir(l), yawBase: laneDir(l) > 0 ? 0 : Math.PI, kit: old }); c.v = c.v0 = laneDir(l) > 0 ? Math.max(15, P.v * (l ? 1 : .86)) : 9; c.turn = .5 + i * .38; c.think = 9; });
}
function die() { if (mode !== 'run') return; mode = 'dead'; deadT = deadR = 0; if (!P.sim) { syncBody(0); pb.v = [Math.sin(P.yaw) * P.v + P.kd, 0, -Math.cos(P.yaw) * P.v]; loose(); } slam(.9); hoodOff = Math.random() < .6; boomAt = P.hp.engine <= 0 ? rnd(.42, .8) : 99; camSide = P.d > 0 ? -1 : 1; A.play.over(); buzz(180); $('dmg').classList.remove('on'); }
function finish() {
  const p = Math.round(pts), depth = Math.round(P.s - 6), m = depth, rec = p > save.best; save.bank += p; save.best = Math.max(save.best, p); save.far = Math.max(save.far, depth); save.runs++; store();
  $('why').textContent = lastHit || 'Wrecked'; $('oPts').textContent = p.toLocaleString(); $('oDist').textContent = m.toLocaleString() + ' m'; $('oNear').textContent = near; $('oTop').textContent = spd(topV) + ' ' + opt.unit; $('oBest').textContent = rec && p ? 'New best' : 'Best ' + save.best.toLocaleString(); $('oBest').className = rec && p ? 'rec' : ''; $('oBank').textContent = save.bank.toLocaleString();
  const can = canEvolve() || UPS.some(u => lvl(u.k) < 5 && cost(u) <= save.bank); $('canBuy').hidden = !can; $('hud').classList.remove('on'); cam.orbit = -2.15; openPanel('over'); drawHill(P.s);
}
const spd = v => Math.round(v * (opt.unit === 'mph' ? 2.237 : 3.6)), buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch { } };
function bonus(txt, n) { n = Math.round(n * mult()); pts += n; pop(txt, n); }
function horn() {
  if (trans || mode !== 'run' || hornT > 0) return; hornT = 1.1; A.play.horn(); const R = 30 + up_('horn', 55, 6);
  let n = 0; for (const c of cars) if (!c.wreck && !c.cross && c.dir > 0 && c.s > P.s && c.s - P.s < R && Math.abs(c.d - P.d) < 2.2 && Math.random() < .5 + up_('horn', .5, 0)) { c.ask = 1; c.think = 0; c.rude = false; c.v0 = Math.min(26, c.v0 * 1.12); n++; } if (n) toast('Honk!', 'hint', 600);
}

/* power and drag: every evolution starts a little stronger than the last car finished */
/* every part keeps what the last car had: a brand new car starts just above the old one with everything maxed. a: gain over the first five levels, b: gain per car after that */
const gain = (e, l, a, b) => { const x = (6 * e + l) / 5; return a * Math.min(x, 1) + b * Math.max(0, x - 1); }, up_ = (k, a, b) => gain(P.evo, lvl(k), a, b);
const gripAt = (e, l) => 1 + gain(e, l, .5, .075), soak = (e, l, a) => (1 - gain(e, l, a, 0)) * Math.pow(.9, gain(e, l, 0, 1)), stopAt = (e, l) => 9 + gain(e, l, 9.5, 1);
const tune = (evo, l) => 1 + .6 * Math.pow((evo * 6 + l) / 5, .78), drag = (e = P.evo) => .0043 * Math.pow(.985, e), topOf = (e, l) => Math.sqrt((9.8 * .16 + 3.3 * tune(e, l)) / drag(e));
const nose = y => { if (!P.sim) return [P.s + 1.4 + rnd(-.3, .3), P.d + rnd(-.4, .4), y + .1 + P.up]; pb.world(rnd(-.45, .45), y, -1.3 + rnd(-.3, .3), w3); return [-w3[2], w3[0], w3[1]]; };
function drivePlayer(dt) {
  const s0 = P.s, d0 = P.d, u0 = P.up, h = P.hp, dead = mode === 'dead', E1 = h.engine / 100, wl = 1 - h.wheelL / 100, wr = 1 - h.wheelR / 100, rear = h.rear / 100, m = W.biomeAt(P.s);
  const snow = kit() ? 0 : (m.a.name === 'The Summit' ? 1 - m.t : 0) + (m.b.name === 'The Summit' ? m.t : 0), K_ = kit(), grip = gripAt(P.evo, lvl('tyres')) * lerp(.62, 1, rear) * lerp(1, .86, snow);
  const pull = (Math.pow(wr, 1.4) - Math.pow(wl, 1.4)) * .42 + (wl > .3 || wr > .3 ? Math.sin(tm * 9) * .05 * (wl + wr) : 0);
  if (trans) { const L = laneD(1); steerRaw = clamp((L - P.d) * .3 - P.yaw * 2.4, -1, 1); braking = false; } P.steer = lerp(P.steer, dead ? pull : steerRaw, 1 - Math.exp(-dt * 11)); const st = clamp(P.steer + pull, -1.15, 1.15);
  const lat = Math.min(.46, (8.2 + P.v * .1) / Math.max(6, P.v)), want = st * lat, ground = P.up < .02;
  const eng = 3.3 * tune(P.evo, lvl('engine')) * (1 + Math.min(.4, dist() / 6500) * Math.pow(.86, P.evo)) * lerp(.35, 1, E1) * (E1 < .25 && Math.sin(tm * 23) > .2 ? .2 : 1); drv.want = want; drv.grip = grip; drv.eng = eng; let slip = 0; scr = P.sim ? scr : Math.max(0, scr - dt * 5);
  if (P.sim) { slip = pb.load ? Math.min(16, (pb.slip || 0) * .8) : 0; topV = Math.max(topV, pb.speed); }
  else {
    if (ground) P.yaw += (want - P.yaw) * (1 - Math.exp(-dt * 5.4 * grip)); slip = Math.abs(want - P.yaw) * P.v;
    P.kd *= Math.exp(-dt * 2.6); P.d += (Math.sin(P.yaw) * P.v + P.kd - (ground ? curve(P.s) * P.v * P.v * .2 : 0)) * dt;
    // gravity pulls you down the hill, the engine helps, the air fights back
    let a = 9.8 * slope(P.s) + eng - P.v * P.v * drag() * (1 + .25 * (h.wheelL <= 0 || h.wheelR <= 0));
    if (braking && ground) { a -= stopAt(P.evo, lvl('brakes')) * lerp(.5, 1, rear); if (P.v > 6 && Math.random() < dt * 20) smoke(P.s - 1.4, P.d + pick([-.8, .8]), .15, '#dcdad4', .34); }
    P.v = Math.max(trans ? 15 : 0, P.v + a * dt); topV = Math.max(topV, P.v); const ds = Math.cos(P.yaw) * P.v * dt; P.s += ds; pts += ds * mult();
    // flying off crests
    const gy = roadY(P.s), gv = -slope(P.s) * P.v; P.vy -= 19 * dt; P.y += P.vy * dt;
    if (P.y <= gy) { const hit = trans || K_ ? Math.min(9, gv - P.vy) : gv - P.vy; if (P.air > .22) { P.sq = Math.min(.24, hit * .03 + .05); A.play.land(clamp(hit / 9, .2, 1)); shake = Math.max(shake, clamp(hit / 22, .08, .4)); for (let i = 0; i < 8; i++) smoke(P.s + rnd(-1.6, 1.6), P.d + pick([-1, 1]), .1, snow > .5 ? '#ffffff' : '#c9c2b6', .5); if (P.air > .35) sparks(P.s - 1.5, P.d, .1, 22, 5); if (P.air > .5 && !trans) bonus('Air ' + P.air.toFixed(1) + 's', 60 * P.air); if (hit > 13) hurt([['rear', (hit - 12) * 2]], 'Landed too hard'); } P.y = gy; P.vy = gv; P.air = 0; } else if (P.y - gy > .03) P.air += dt;
    P.up = P.y - gy; if (P.up < .03) P.up = 0; if (mode !== 'run') return; if (trans) { P.d = clamp(P.d, -RAIL + 1.4, RAIL - 1.4); syncBody(dt, s0, d0, u0); return after(); }
    // crash barrier: a graze scrapes along it, a proper hit goes to the simulation
    const toward = Math.max(0, P.yaw * Math.sign(P.d)), lim = RAIL - .12 - (P.hw + .01) * Math.cos(toward) - (P.hl - .03) * Math.sin(toward);
    if (Math.abs(P.d) > lim && P.up < .9) { const sd = Math.sign(P.d), into = (Math.sin(P.yaw) * P.v + P.kd) * sd, k = sd < 0 ? 'L' : 'R'; P.d = sd * lim;
      if (into > 4.2) { syncBody(0); pb.v = [into * sd, 0, -Math.cos(P.yaw) * P.v]; pb.w.fill(0); loose(); }
      else { const s = P.s + rnd(-1, 1.8), d = P.d + sd * .95; if (into > 2.2) { const amt = (into - 1) * 2.6; hurt([['wheel' + k, amt * .75], ['door' + k, amt]], 'Hit the crash barrier'); A.play.crash(clamp(into / 13, .15, .7)); shake = Math.max(shake, clamp(into / 16, .1, .6)); sparks(s, d, .6, 16); P.v *= .93; } P.yaw = -sd * Math.min(.05, Math.abs(P.yaw)); P.kd = -sd * Math.max(1.2, Math.abs(P.kd) * .4); scr = 1; if (Math.random() < .8) sparks(s, d, .6, 2); if (P.v > 8) { P.v -= 3 * dt; P.hp['door' + k] = Math.max(0, P.hp['door' + k] - 5 * dt); } } }
    else if (Math.abs(P.d) > lim + .15 && P.up >= .9) { const v = [Math.sin(P.yaw) * P.v + P.kd, P.vy + slope(P.s) * P.v, -Math.cos(P.yaw) * P.v]; syncBody(0); pb.v = v; pb.w.fill(0); loose(); }   // clean over the top
    if (mode !== 'run') return; if (!P.sim) syncBody(dt, s0, d0, u0);
  }
  after();
  function after() {
  if (h.wheelL <= 0 || h.wheelR <= 0) { const q = h.wheelL <= 0 ? -.8 : .8; if (P.v > 3 && ground && !P.sim) sparks(P.s + 1.2, P.d + q, .1, 1); }
  const sq = P.sim && pb.up < .7 ? 0 : clamp((slip - 4.6) / 6, 0, 1), wetN = W.mixNum(m, 'wet'); if (sq > .25 && ground && wetN < .6 && Math.random() < dt * 26) smoke(P.s - 1.3, P.d + pick([-.8, .8]), .12, snow > .5 ? '#ffffff' : '#d9d5cd', .36);
  if (!K_ && snow > .5 && P.v > 9 && ground && Math.random() < dt * 22) smoke(P.s - 1.7, P.d + pick([-.8, .8]), .06, '#ffffff', .24, { grow: 2 }); if (!K_ && wetN > .5 && P.v > 8 && ground && Math.random() < dt * 34) smoke(P.s - 1.8, P.d + pick([-.8, .8]), .05, '#aab6dc', .2, { life: .45, grow: 2.2, vel: new V3(0, 1.2, 0) });
  { const sk = ground && P.v > 5 ? clamp(sq * .75 + (braking && !dead ? .5 : 0) + (snow > .5 ? .13 : 0), 0, .62) * (K_ ? 0 : 1) : 0, cy = Math.cos(P.yaw), sy = Math.sin(P.yaw); for (const w of [-1, 1]) { const ws = P.s - C.zR * cy - w * C.wx * sy, wd = P.d - C.zR * sy + w * C.wx * cy; skids.mark(w, place(ws, wd - .13, .035), place(ws, wd + .13, .035), sk); } }
  { const gr = A.gearOf(P.v).gear; if (gr > gearN && E1 > .3 && !dead) { for (let i = 0; i < 5; i++) flame(P.s - 2.2, P.d + pick([-.5, .5]), .3 + P.up, .13, { vel: fwd(P.s).multiplyScalar(P.v - 5), life: rnd(.09, .2) }); A.play.pop(); fovKick += 1.6; } gearN = gr; }
  if (E1 < .6 && Math.random() < dt * (dead ? 10 : 6 + (60 - h.engine) * .26)) smoke(...nose(.95), h.engine < 22 ? '#33343b' : '#a9aab0', .26 + (1 - E1) * .18, { vel: fwd(P.s).multiplyScalar(P.v * .4).add(new V3(0, 1.8, 0)), life: 1.05, grow: 1.7 });
  if ((dead || E1 < .22) && Math.random() < dt * (dead ? 34 : 18)) flame(...nose(.9), dead ? .36 : .22, { vel: fwd(P.s).multiplyScalar(P.v * .7) });
  A.drive(P.v, !dead, sq * (wetN > .6 ? .4 : 1) * (K_ ? .25 : 1), scr, E1 < .4 ? 1 - E1 : 0, !ground, braking);
  if (dead) return;
  // close shaves
  chainT -= dt; if (chainT < 0) chain = 0;
  for (const c of cars) if (!c.cross && !c.passed && c.s < P.s) { c.passed = true; const g = Math.abs(c.d - P.d) - c.hw - P.hw, rv = P.v - c.v * c.dir; if (!c.touched && !c.wreck && g < 1.05 && g > -.1 && rv > 6 && P.up < 1) { chain++; chainT = 4; near++; fovKick += 2.4; { const sd = Math.sign(c.d - P.d) || 1; for (let i = 0; i < 9; i++) streams.add({ p: place(P.s + rnd(-1, 4), P.d + sd * 1.1, rnd(.3, 1.7)), v: fwd(P.s).multiplyScalar(P.v * .45), g: 0, len: .12, life: rnd(.16, .34), c: SPARK, w: .018, k: .5 }); } A.play.near(chain); A.play.whoosh(Math.min(1, rv / 40), clamp((c.d - P.d) / 3, -1, 1)); bonus(chain > 1 ? 'Close shave ×' + chain : 'Close shave', (c.dir < 0 ? 45 : 25) * (1 + (chain - 1) * .35) * (1 + up_('nerve', 1.5, .12))); } else if (g < 3.4 && rv > 5) A.play.whoosh(.4, clamp((c.d - P.d) / 4, -1, 1)); }
  for (const j of juncs) if (!j.done && P.s > j.s) { j.done = 1; if (lightState(j, tm).main === 'r') { bonus('Ran a red', 70); flashV = .7; A.play.flash(); } }
  }
}
let scr = 0, flashT = 0, gearN = 0, zoneI = -1, zoneT = 0;

/* ================= camera ================= */
const cam = { yaw: 0, y: 0, p: new V3(), orbit: 0 }; let camSnap = 1, camSide = 1;
const camM = new THREE.Matrix4();
function moveCamera(dt) {
  const port = camera.aspect < .85, menu = mode === 'title' || panel === 'shop' || panel === 'over', p = car.position, h = heading(P.s);
  let fov = 62, vx = 0, vy = 0;
  if (menu) {
    cam.orbit += dt * (mode === 'dead' ? .3 : .16); const a = -h + (mode === 'title' && !panel ? 2.55 + Math.sin(cam.orbit) * .35 : cam.orbit + 2.4), R = port ? 9.4 : 7.6, q = new V3(p.x + Math.sin(a) * R, 0, p.z + Math.cos(a) * R); q.y = Math.max(p.y + (panel && mode === 'dead' ? 3 : 1.9), roadY(P.s - 7) + .9);
    if (port) vy = panel ? .21 : -.02; else vx = panel ? .17 : .16;
    cam.p.lerp(q, camSnap ? 1 : 1 - Math.exp(-dt * 3)); camera.position.copy(cam.p); camera.lookAt(p.x, p.y + .75, p.z); fov = port ? 55 : 42;
  } else {
    const tk = trans ? clamp(trans.t / trans.dur, 0, 1) : 1, orb = trans ? (2.75 * (1 - smooth(.42, 1, tk)) + .25 * Math.sin(tk * 5)*(1 - tk)) * trans.side : 0, low = trans ? 1 - smooth(.5, 1, tk) : 0;
    const k = Math.min(1.15, P.v / 45), dead = mode === 'dead', swing = dead ? smooth(.1, 2.2, deadR) : smooth(0, .42, slowT) * .52, R = (port ? 8.3 : 6.9) + k * 1.1 + swing * 1.4 - low * 1.2, a = h + (P.sim ? clamp(wrap(P.yaw), -1, 1) * .12 : P.yaw * .4) + camSide * swing * 1.15 + orb; cam.yaw = camSnap || trans ? a : lerp(cam.yaw, a, 1 - Math.exp(-dt * 7));
    const f = new V3(Math.sin(cam.yaw), 0, -Math.cos(cam.yaw)), y = Math.max(p.y + (port ? 3.7 : 2.85) * (1 - low * .62) + swing * .5, roadY(P.s - R * Math.cos(camSide * swing * 1.15 + orb)) + (trans ? .9 : 1.5)); { let need = 0; if (P.sim && !trans) for (const c of cars) { if (Math.abs(c.s - P.s) > 18) continue; camM.copy(c.mesh.matrixWorld).invert(); for (const t of [1, .72, .46]) { q3.set(p.x - f.x * R * t, p.y, p.z - f.z * R * t).applyMatrix4(camM); if (Math.abs(q3.x) < c.hw + .9 && Math.abs(q3.z) < c.hl + .9) need = Math.max(need, Math.min(7.5, (c.m > 3 ? 4.3 : 2.5) / t)); } } cam.lift = camSnap ? 0 : lerp(cam.lift || 0, need, 1 - Math.exp(-dt * 6)); }   // never let a wreck block the view
    cam.y = camSnap ? y : lerp(cam.y, Math.max(y, roadY(P.s) + cam.lift), 1 - Math.exp(-dt * 11));
    cam.p.set(p.x - f.x * R, cam.y, p.z - f.z * R); camera.position.copy(cam.p); const S2 = opt.shake ? shake * shake * .55 + (P.v > 30 ? (P.v - 30) * .0009 : 0) : 0; camera.position.x += rnd(-S2, S2); camera.position.y += rnd(-S2, S2);
    const ah = 9 * (1 - swing) * (1 - low) + .01; camera.lookAt(p.x + f.x * ah, p.y + .9 - slope(P.s) * ah * .38, p.z + f.z * ah); if (!P.sim && !trans) camera.rotateZ(-P.yaw * .17 - P.steer * k * .014); fov = 57 + k * 19 - swing * 9 - low * 16 - smooth(0, .4, slowT) * 7 + fovKick + clamp(P.air, 0, 1) * 5;
    if (port) vy = .055; if (port) fov = clamp(2 * Math.atan(Math.tan((45 + k * 10 + fovKick * .6) * Math.PI / 360) / camera.aspect) * 180 / Math.PI, 66, 84) - low * 12;
  }
  camera.fov = camSnap ? fov : lerp(camera.fov, fov, 1 - Math.exp(-dt * 5)); camSnap = 0;
  if (vx || vy) camera.setViewOffset(innerWidth, innerHeight, vx * innerWidth, vy * innerHeight, innerWidth, innerHeight); else if (camera.view) camera.clearViewOffset(); camera.updateProjectionMatrix();
}

/* ================= light, sky and everything drawn ================= */
const fc = new THREE.Color(), dirV = new V3(), tv = new V3(), rX = new V3(), rY = new V3(), U = F.U;
function light(dt) {
  const m = W.biomeAt(P.s), N = k => W.mixNum(m, k), n = N('night'); F.uNight.value = n; const el = N('el') * Math.PI / 180, az = N('az') * Math.PI / 180;
  dirV.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)); W.mixCol(m, 'sun', sun.color); sun.intensity = N('sunI') * 1.42; W.mixCol(m, 'sky', hemi.color); W.mixCol(m, 'gnd', hemi.groundColor); hemi.intensity = N('hemi') * 1.42;
  W.mixCol(m, 'hor', fc); scene.fog.color.copy(fc); scene.fog.near = lerp(lerp(95, 60, n), 26, U.uSea.value); scene.fog.far = N('fogF'); U.uHor.value.copy(fc); W.mixCol(m, 'top', U.uTop.value); W.mixCol(m, 'mid', U.uMid.value); U.uSunC.value.copy(sun.color).multiplyScalar(lerp(1, .55, n)); U.uSun.value.copy(dirV); U.uT.value = tm; U.uWet.value = N('wet'); U.uSnow.value = N('snow'); U.uCloud.value = N('cloud') * (1 - n * .7) * (mode === 'title' ? .15 : 1); U.uSea.value = N('sea'); U.uStar.value = m.a.star || m.b.star ? 1 : 0; sky.u.hole.value = N('hole'); sky.clouds.visible = !m.a.sea && !m.a.star; boltT = Math.max(0, boltT - dt); if (boltT > 0) hemi.intensity *= 1.9; PU.vig.value = mode === 'title' ? .16 : .3;
  sky.dome.position.copy(camera.position); sky.clouds.position.copy(camera.position); W.mixCol(m, 'water', sky.u.water.value); sky.u.under.value = N('under'); vista.update(mapI % 4 * 5, m, camera.position, tm, n); sky.u.sea.value.set(-vista.u.sea.value, -vista.shift); vista.u.uLs.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI); vista.u.uLh.value.copy(hemi.color).multiplyScalar(hemi.intensity / Math.PI); vista.u.uLg.value.copy(hemi.groundColor).multiplyScalar(hemi.intensity / Math.PI);
  sky.clouds.rotation.y = tm * .0012; reflectSky(m); scene.environmentIntensity = lerp(.95, 1.25, n);
  const f = fwd(P.s); tv.copy(car.position).addScaledVector(f, panel || mode === 'title' ? 0 : 26); rX.set(0, 1, 0).cross(dirV).normalize(); rY.copy(dirV).cross(rX); const tx = 96 / 2048, a = tv.dot(rX), b = tv.dot(rY); tv.addScaledVector(rX, Math.round(a / tx) * tx - a).addScaledVector(rY, Math.round(b / tx) * tx - b);
  sun.target.position.copy(tv); sun.position.copy(tv).addScaledVector(dirV, 130);
  // weather
  const z = m.t > .5 ? m.b : m.a, x = z.wx, q = weather.u, edge = Math.abs(m.t - .5) * 2, amt = m.t > 0 ? x[1] * edge : x[1]; q.t.value = tm; q.eye.value.copy(camera.position); q.a.value.set(amt * (autoLow > 1 || opt.gfx === 'low' ? .5 : 1), x[2], x[3], x[4]); q.fall.value.set(x[6], x[5], x[6] * .4); q.col.value.copy(z.wc).multiplyScalar(z.name === 'The Summit' ? 1.15 : x[3] === 2 ? .75 : 1.5); q.rel.value.copy(f).multiplyScalar(mode === 'run' ? P.v : 0);
  // grade, rays and screen effects
  W.mixCol(m, 'sh', PU.sh.value); W.mixCol(m, 'hi', PU.hi.value); PU.sat.value = N('sat'); PU.con.value = N('con'); PU.expo.value = N('exp') * (1 + flashV * .4); PU.bloom.value = N('bloom'); PU.time.value = tm % 100;
  tv.copy(camera.position).addScaledVector(dirV, 500).project(camera); const front = tv.z < 1 && tv.z > -1, off = Math.max(Math.abs(tv.x), Math.abs(tv.y)); post.rays.uniforms.sun.value.set(tv.x * .5 + .5, tv.y * .5 + .5); PU.ray.value = front ? N('ray') * smooth(2.1, .8, off) * .55 : 0;
  hurtV = Math.max(0, hurtV - dt * 1.5); flashV = Math.max(0, flashV - dt * 3.2); fovKick = lerp(fovKick, 0, 1 - Math.exp(-dt * 4.5)); boomK = Math.max(0, boomK - boomK * dt * 5); boom.intensity = boomK; ring.t += dt * 1.5;
  const run = mode === 'run' && !panel, crit = run && P.hp.engine < 28 ? .16 + .1 * Math.sin(tm * 7) : 0; PU.hurt.value = Math.min(.55, Math.max(hurtV * .5, crit)); PU.flash.value = flashV * .55; PU.shock.value.set(ring.x, ring.y, ring.t * 1.3, ring.t < 1 ? ring.k * (1 - ring.t) : 0); PU.ca.value = Math.min(.7, shake * .55 + hurtV * .25);
  PU.blur.value = run ? clamp((P.v - 23) / 20, 0, 1) * .75 + fovKick * .06 : 0; PU.speed.value = run ? clamp((P.v - 31) / 11, 0, 1) : 0; tv.copy(car.position).project(camera); PU.focus.value.set(.5, clamp(tv.y * .5 + .56, .3, .7)); return n;
}
const q3 = new V3(), q4 = new V3();
/* a lamp at (s, d, height) mirrored in the wet road: place the streak where the reflection would actually fall */
function mirror(s, d, h, r, g, b, k, w) {
  const wet = U.uWet.value; if (wet < .25) return; const cs = P.s - 7, ch = camera.position.y - roadY(cs), t = ch / (ch + h), rs = lerp(cs, s, t), rd = lerp(P.d, d, t); if (Math.abs(rd) > 10.8 || s < cs + 3 || s - P.s > 150) return;
  place(rs, rd, .045, q4); const yaw = Math.atan2(camera.position.x - q4.x, camera.position.z - q4.z), far = q4.distanceTo(camera.position); CR.setRGB(r, g, b); streaks.add(q4, yaw, Math.atan(slope(rs)) * -1, w + h * .05, Math.min(26, 2.2 + h * 1.5 + far * .16), CR, k * wet * .62);
}
const ALLOK = [1, 1, 1, 1], CR = new THREE.Color(), WARM = '#ffe0a6';
function lamp(M, x, y, z, size, r, g, b, k, s, d, w) { q3.set(x, y, z).applyMatrix4(M); glows.add(q3.x, q3.y, q3.z, size, r, g, b, k); if (w) mirror(s, d, y, r, g, b, k, w); }
function draw(dt, n) {
  const t = tm, blink = t % .76 < .4 ? 2.4 : 0;
  for (const c of cars) {
    if (c.kit) c.lift = c.wreck ? Math.max(0, c.lift - dt * .9) : Math.min(.3, c.lift + dt * .5); if (c.pop > 0) { c.pop = Math.max(0, c.pop - dt * 1.6); c.mesh.scale.setScalar(1 + Math.sin(c.pop * 9) * c.pop * .22); }
    if (c.wreck) poseBody(c.mesh, c.b); else pose(c.mesh, c.s, c.d, c.yawBase + c.yaw * (c.dir || 1), c.up, Math.min(c.hl, 2.6), clamp(c.a * .0045, -.045, .02), c.lean); if (c.kit) c.mesh.position.y += c.lift + (c.wreck ? 0 : Math.sin(t * 2.3 + c.b.id) * .035); const u = c.mesh.material.u.uL.value, br = !c.wreck && (c.a < -.9 || c.v < .4);
    const ok = c.lampOK || ALLOK, hl = c.flash > 0 ? (t % .24 < .12 ? 3 : .2) : .5 + n * 1.5; u.set(hl, br ? 2.4 : .15 + n * .8, c.wreck || c.haz || c.sig < 0 ? blink : 0, c.wreck || c.haz || c.sig > 0 ? blink : 0);
    c.mesh.visible = !((mode !== 'run') && panel && c.mesh.position.distanceToSquared(camera.position) < 30); if (Math.abs(c.s - P.s) > 230) continue; c.mesh.updateMatrix(); const M = c.mesh.matrix, y = c.type === 'LORRY' || c.type === 'BUS' ? .8 : .72, near = Math.abs(c.s - P.s) < 130;
    if (near) { if (c.wreck) { const b = c.b, up = Math.max(0, b.p[1] - 1); place(-b.p[2], b.p[0], .045, q3); if (up < 1.6 && Math.abs(b.p[0]) < 11.4) shades.add(q3, -heading(c.s) - b.yaw, -Math.atan(slope(c.s)) * Math.cos(b.yaw), c.hw * 2 + 1.1, c.hl * 2 + 1.1, '#ffffff', .72 * (1 - up / 1.6)); } else { q3.set(0, .04, 0).applyMatrix4(M); shades.add(q3, c.mesh.rotation.y, c.mesh.rotation.x, c.hw * 2 + .9, c.hl * 2 + 1, '#ffffff', .72, c.mesh.rotation.z); } }
    if (hl > .3 && (c.dir < 0 || c.cross || c.wreck)) for (const x of [-1, 1]) if (ok[x < 0 ? 0 : 1]) lamp(M, x * c.hw * .72, y, -c.hl - .15, .8 + n * 1.1 + (c.flash > 0 ? 1.2 : 0), 1, .92, .7, .55 + n * 1.9, c.s - c.hl, c.d + x * c.hw * .7, c.cross ? 0 : .5);
    if ((c.dir > 0 || c.cross) && (br || n > .3)) for (const x of [-1, 1]) if (ok[x < 0 ? 2 : 3]) lamp(M, x * c.hw * .72, y, c.hl + .12, br ? 1.15 : .75, 1, .07, .04, br ? 2 : 1.1 * n, c.s - c.hl, c.d + x * c.hw * .7, c.cross ? 0 : .45);
    if (blink && (c.sig || c.wreck || c.haz)) for (const e of [-1, 1]) for (const x of c.wreck || c.haz ? [-1, 1] : [c.sig]) if (ok[(e > 0 ? 2 : 0) + (x > 0 ? 1 : 0)]) lamp(M, x * c.hw * .85, y, e * (c.hl + .12), .8, 1, .48, .04, 1.7, c.s - c.hl, c.d + x * c.dir * c.hw * .85, 0);
    if (c.kit && !c.wreck && Math.abs(c.s - P.s) < 100) { const ex = c.kit === 'sub' ? .3 : c.kit === 'jet' ? .6 : .5; if (c.kit === 'sub') { if (Math.random() < dt * 9) { q3.set(rnd(-.3, .3), .75, c.hl + .5).applyMatrix4(M); bubbles.add(q3.clone(), new V3(rnd(-.5, .5), rnd(.2, 1), rnd(-.5, .5)), rnd(.05, .13), rnd(.9, 2)); } } else for (const x of [-1, 1]) lamp(M, x * c.hw, .8, c.hl * ex + 1.0, .95 + .2 * Math.sin(t * 40 + c.b.id), ...(c.kit === 'jet' ? [1, .5, .12] : [.65, .3, 1]), 1.5, c.s, c.d, 0); }
    if (n > .2 && !c.wreck && near) { q3.set(0, .07, -c.hl - 7.5).applyMatrix4(M); beams.add(q3, c.mesh.rotation.y, c.mesh.rotation.x, 6, 15, WARM, n * .42); }
  }
  // the player
  rig.pose(dt, pb, P.v); if (P.sim) poseBody(car, pb); else { pose(car, P.s, P.d, P.yaw, P.up, 1.4); if (justBack) { justBack = false; resK = 1; resQ.copy(car.quaternion).invert().multiply(oldQ); resY = clamp(oldP.y - car.position.y, -.5, .5); } if (resK > 0) { resK = Math.max(0, resK - dt * 3.4); const e = resK * resK * (3 - 2 * resK); car.quaternion.multiply(tq.copy(qI).slerp(resQ, e)); car.position.y += resY * e; } } const lean = clamp(-P.steer * P.v * .0036, -.13, .13); P.roll = lerp(P.roll, lean, dt * 7); P.pitch = lerp(P.pitch, braking ? -.04 : .012, dt * 7); P.sq = lerp(P.sq, 0, dt * 7);
  const wl = P.hp.wheelL <= 0, wr = P.hp.wheelR <= 0; const sm = P.sim ? 0 : 1; body.rotation.set(P.pitch * sm - (wl || wr ? .035 : 0) * sm, 0, P.roll * sm + ((wl ? .06 : 0) - (wr ? .06 : 0)) * sm + Math.sin(t * 31) * .0022 * Math.min(1, P.v / 20)); body.position.y = -P.sq + Math.sin(t * 24) * .006 * Math.min(1, P.v / 15); if (P.up && !P.sim) car.rotateX(clamp(P.air * .1, 0, .12)); { const want = rig.fold * (P.sim || mode === 'dead' ? .04 : .34); liftY = lerp(liftY, want, 1 - Math.exp(-dt * 5)); car.position.y += liftY + (rig.fold > .5 && !P.sim ? Math.sin(t * 2.1) * .04 : 0); } if (celebrate > 0) { celebrate -= dt; body.position.y += Math.abs(Math.sin(celebrate * 11)) * celebrate * .22; body.rotation.z += Math.sin(celebrate * 17) * celebrate * .05; } carVisuals(t, dt);
  const L = P.hp.lampL > 40, R = P.hp.lampR > 40, bl = braking || mode === 'dead'; carMat.u.uL.value.set(.7 + n * 1.8, bl ? 2.7 : .22 + n * .9, 0, 0); beam.intensity = n * 260 * ((L ? .5 : 0) + (R ? .5 : 0)); beam.target.position.x = L && !R ? -5 : R && !L ? 5 : 0;
  car.updateMatrixWorld(); place(P.s, P.d, .035, q3); if (Math.abs(P.d) < 11.4) shades.add(q3, -heading(P.s) - P.yaw, -Math.atan(slope(P.s)), P.hw * 2 + 1 + P.up * .4, P.hl * 2 + 1.1 + P.up * .4, '#ffffff', .8 * Math.max(0, 1 - P.up / 2.6));
  for (const x of [-C.tail[0], C.tail[0]]) if (bl || n > .2) lamp(body.matrixWorld, x, C.tail[1], C.tail[2], bl ? 1.2 : .75, 1, .07, .04, bl ? 2.1 : n * 1.2, P.s - 2.1, P.d + x, .45);
  if (n > .15 && P.up < .6 && (!P.sim || pb.up > .8)) for (const [x, on] of [[-.62, L], [.62, R]]) if (on) { q3.set(x * 2.2, .09, -16).applyMatrix4(car.matrixWorld); beams.add(q3, car.rotation.y + x * -.045, car.rotation.x, 8.5, 28, WARM, n * 1.15); }
  if (mode === 'title' || panel) for (const x of [-C.lamp[0], C.lamp[0]]) if (x < 0 ? L : R) lamp(body.matrixWorld, x, C.lamp[1], C.lamp[2], .8, 1, .93, .72, 1.1 + n * 1.2, P.s, P.d, 0);
  if (rig.fold > .4) { const k = rig.kind, col = k === 'star' || !k && rig.old === 'star' ? '#b060ff' : '#46d8ff'; place(P.s, P.d, .05, q3); if (P.up < 3) pools.add(q3, -heading(P.s) - P.yaw, -Math.atan(slope(P.s)), 4.4, 6.6, col, .55 * rig.fold * (1 - P.up / 3) * (P.sim ? .3 : 1)); if (k && k !== 'sub' && rig.k > .6) for (const [x, y, zz, w] of vents(k, C)) lamp(body.matrixWorld, x, y, zz + .1, (.8 + .3 * Math.sin(t * 47 + x)) * (.7 + w * .4), ...(k === 'jet' ? [1, .55, .16] : [.62, .3, 1]), 1.3 + P.v * .03, P.s, P.d, 0); }
  if (trans) { const e = 1 - trans.t / trans.dur; for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28 + t * 6; q3.set(Math.cos(a) * 1.7, .8 + Math.sin(a) * 1.1, Math.sin(t * 9 + i) * 2).applyMatrix4(car.matrixWorld); glows.add(q3.x, q3.y, q3.z, .7, ...(trans.to === 3 ? [.8, .4, 1] : [.4, .9, 1]), 1.4 * e); } }
  gate.glow(glows, t, n); for (const g of life.glow) glows.add(...g); if (n > .45) for (const [i, c] of chunks) for (const p of c.sc) { const g = GLOWS[p.type]; if (!g || Math.abs(p.s - P.s - 60) > 95) continue; glows.add(p.pos.x, p.pos.y + g[0] * p.sc, p.pos.z, g[1] * p.sc, g[2], g[3], g[4], g[5] * (n - .3)); }
  for (const o of obs) { if (o.type === 'METEOR' && !o.b.dyn) { glows.add(o.g.position.x, o.g.position.y + .7, o.g.position.z, 2.6, 1, .45, .12, .8 + .3 * Math.sin(t * 9 + o.s)); if (Math.random() < dt * 9 && o.s - P.s < 90) flame(o.s, o.d, .8, .2); } if (o.roll && !o.b.dyn) { o.spinner.rotation.x -= o.vs * dt / .75; if (Math.random() < dt * 5 && Math.abs(o.s - P.s) < 90) smoke(o.s, o.d, .1, '#c9c2b6', .28); } if (o.b.dyn) poseBody(o.g, o.b); else pose(o.g, o.s, o.d, 0, 0, .5); if (o.type !== 'SIGN' && !(o.b.dyn && o.b.p[1] > 1.5) && o.s - P.s < 90) { place(o.s, o.d, .035, q3); shades.add(q3, -heading(o.s), -Math.atan(slope(o.s)), o.hw * 2 + .7, o.hl * 2 + .7, '#ffffff', .55); }
    if (o.type === 'BARRIER' && t % 1.1 < .5) { glows.add(o.g.position.x, o.g.position.y + 1.32, o.g.position.z, .95, 1, .62, .12, 1.6); mirror(o.s, o.d, 1.3, 1, .6, .1, 1.2, .5); } if (o.type === 'ARROWBOARD') o.g.children[1].visible = t % 1.2 < .85; }
  for (const w of wrenches) if (!w.got) { place(w.s, w.d, 1.25 + Math.sin(t * 3) * .15, w.m.position); w.m.rotation.set(0, t * 2.6, .35); w.m.scale.setScalar(1.25); glows.add(w.m.position.x, w.m.position.y, w.m.position.z, 3, 1, .7, .12, .45); place(w.s, w.d, .05, q3); pools.add(q3, 0, -Math.atan(slope(w.s)), 3.4, 3.4, '#ffc22e', .5 + .2 * Math.sin(t * 5)); if (Math.random() < dt * 7 && w.s - P.s < 80) streams.add({ p: w.m.position.clone().add(new V3(rnd(-.5, .5), rnd(-.4, .6), rnd(-.5, .5))), v: new V3(0, 1.6, 0), g: 0, life: .5, c: GOLD, w: .03, k: .6 }); }
  for (const j of juncs) { const st = lightState(j, t); for (const h of j.heads) { const q = h.cross ? st.cross : st.main; if (q[0] === 'r') glow3(h, 0, 1, .06, .03, j); if (q.includes('a')) glow3(h, 1, 1, .52, .03, j); if (q === 'g') glow3(h, 2, .06, 1, .4, j); } }
  if (n > .2) for (const l of lamps) { if (Math.abs(l.s - P.s) > 190) continue; const LT = LAMPS[l.type] || LAMPS.LAMP, sd = Math.sign(l.d), x = l.d - sd * LT[0]; place(l.s, x, 7.0, q3); q3.y = l.pos.y + LT[1]; glows.add(q3.x, q3.y, q3.z, 1.9, LT[2], LT[3], LT[4], n * 1.9); if (l.type !== 'LAMP') { if (l.type !== 'LANTERNP') { place(l.s, l.d - sd * 2.6, .07, q3); pools.add(q3, -heading(l.s), -Math.atan(slope(l.s)), 11, 14, LT[5], n * .4); } continue; } mirror(l.s, x, 7, 1, .7, .34, n * 1.5, .8); place(l.s, l.d - sd * 2.6, .07, q3); pools.add(q3, -heading(l.s), -Math.atan(slope(l.s)), 12, 15, '#ffb866', n * .42); }
  for (const l of festoons) if (n > .2 && Math.abs(l.s - P.s) < 170) for (let i = 1; i < 18; i += l.s - P.s > 70 ? 2 : 1) { const x = -11.8 + 23.6 * i / 18, y = 6.74 - 1.35 * (1 - ((i - 9) / 9) ** 2), c = FEST[i % 4]; place(l.s, x, y, q3); glows.add(q3.x, q3.y, q3.z, .62, c[0], c[1], c[2], n * 1.5); if (i % 3 === 0) mirror(l.s, x, y, c[0], c[1], c[2], n * .8, .5); }
  turbines.slice(0, rotors.length).forEach((p, i) => { const r = rotors[i]; r.visible = true; r.position.copy(p.pos); r.position.y += 23.4 * p.sc; r.rotation.set(0, p.rot, t * .9 + i, 'YXZ'); r.position.x += Math.sin(p.rot) * 1.6 * p.sc; r.position.z += Math.cos(p.rot) * 1.6 * p.sc; r.scale.setScalar(p.sc); }); for (let i = turbines.length; i < rotors.length; i++) rotors[i].visible = false;
  wheels.forEach((m, i) => { const p = ferris[i]; m.visible = !!p; if (!p) return; m.position.copy(p.pos); m.position.y += 16; m.rotation.set(0, p.rot, t * .16, 'YXZ'); if (n > .3) for (let k = 0; k < 16; k++) { const a = k / 16 * 6.2832 + t * .16, c = FEST[(k + (t * 3 | 0)) % 4]; q3.set(Math.cos(a) * 13.5, Math.sin(a) * 13.5, 1.3).applyAxisAngle(UP, p.rot).add(m.position); glows.add(q3.x, q3.y, q3.z, 1.7, c[0], c[1], c[2], n * 1.6); } });
  balloons.forEach((m, i) => { const p = floats[i]; m.visible = !!p; if (!p) return; m.position.copy(p.pos); m.position.y += Math.sin(t * .35 + p.s) * 2.2; m.position.x += Math.sin(t * .12 + p.d) * 5; m.rotation.y = t * .08 + p.s; m.scale.setScalar(1.25); if (Math.sin(t * .9 + p.s) > .55) glows.add(m.position.x, m.position.y + .3, m.position.z, 3, 1, .55, .15, 1.4); });
  for (const o of debris) { poseBody(o.g, o.b); if (o.smoke > 0) o.smoke -= dt; }
}
const LAMPS = { LAMP: [1.6, 6.95, 1, .74, .38, '#ffb866'], LAMPSEA: [1.6, 5.2, .3, .85, 1, '#4ad8ff'], LAMPSPACE: [.95, 5.62, .75, .35, 1, '#b060ff'], LANTERNP: [-.85, 2.4, 1, .7, .35, '#ffb866'] };
const GLOWS = { GLOWCORAL: [1.9, 3.6, .3, .75, 1, .5], VENT: [3.2, 4.6, 1, .5, .15, .6], ICESPIRE: [2.6, 6, .3, .6, 1, .28], SPACECRYSTAL: [3.4, 7, .65, .25, 1, .4], SPACECRYSTALB: [1.9, 4.4, .2, .7, 1, .42], GLOWSHROOM: [2.9, 4.6, .2, 1, .6, .42], ALIENTREE: [4, 4.4, .55, .6, 1, .34], HOLOSIGN: [4.3, 4.6, .5, .5, 1, .55], LIGHTNINGROD: [11.9, 4, .4, .75, 1, .8], CHEST: [.8, 2.2, 1, .8, .3, .5], WRECK: [4, 7, .3, 1, .6, .3], STATUEHEAD: [3, 4.4, .25, .75, 1, .4], SKYBUOY: [2.6, 2, 1, .85, .4, 1.2] };
const UP = new V3(0, 1, 0), FEST = [[1, .62, .22], [1, .2, .42], [.2, .85, 1], [.75, .5, 1]]; let celebrate = 0;
const wheels = [0, 1].map(() => { const m = new THREE.Mesh(F.geometry('FERRISWHEEL'), F.propMat); m.visible = false; scene.add(m); return m; }), balloons = [0, 1, 2].map(() => { const m = new THREE.Mesh(F.geometry('BALLOON'), F.propMat); m.visible = false; scene.add(m); return m; });
const glow3 = (h, i, r, g, b, j) => { const p = h.p[i]; if (p.distanceToSquared(camera.position) > 90000) return; glows.add(p.x, p.y, p.z, .9, r, g, b, 2.1); if (!h.cross) mirror(h.s, h.d, h.h, r, g, b, 1.4, .7); };

/* ================= the loop ================= */
let last = 0, acc = 0, ft = 16;
function step(dt) {
  tm += dt; hornT -= dt; shake = Math.max(0, shake - dt * 1.7);
  if (trans) { trans.t += dt / Math.max(.2, trans.ts || 1); rig.k = Math.min(1, trans.t / (trans.dur * .74)); if (trans.t >= trans.dur) { trans = null; rig.k = 1; } } if (onRoad() && P.s > W.mapStart(mapI + 1) + (mapI % 4 ? 0 : 1.5)) cross();
  updateChunks(P.s); director(); spawnTraffic(); survey(); gate.update(P.s, mapI);
  for (const c of cars) { if (c.turn !== undefined && (c.turn -= dt / (trans && trans.ts || 1)) < 0) { c.turn = undefined; convertCar(c, kit()); const q = place(c.s, c.d, 1); for (let i = 0; i < 14; i++) sea() ? bubble(c.s + rnd(-2, 2), c.d + rnd(-1, 1), rnd(.3, 1.6), rnd(.08, .2), new V3(rnd(-2, 2), rnd(1, 4), rnd(-2, 2))) : streams.add({ p: q.clone(), v: new V3(rnd(-7, 7), rnd(-1, 7), rnd(-7, 7)), g: 4, life: rnd(.3, .7), c: mapI % 4 === 3 ? PLASMA[i % 3] : VAPOR, w: .035, k: 1 }); A.play.snap(3); }
    c.ps = c.s; c.pd = c.d; tickCar(c, dt, tm); if (!c.b.dyn) { const b = c.b, y = c.yawBase + c.yaw * (c.dir || 1); b.setPose(c.pd, 0, -c.ps, y); b.v[0] = (c.d - c.pd) / dt; b.v[1] = 0; b.v[2] = -(c.s - c.ps) / dt; } }
  for (const o of obs) if (!o.b.dyn) { o.b.setPose(o.d, 0, -o.s, 0); if (o.roll) { o.b.v[0] = o.vd; o.b.v[2] = -o.vs; o.s += o.vs * dt; o.d += o.vd * dt; if (Math.abs(o.d) > RAIL - .8) o.vd = -Math.sign(o.d) * Math.abs(o.vd); } } else { o.b.world(0, 0, 0, w3); o.s = -w3[2]; o.d = w3[0]; o.vs = -o.b.v[2]; }
  const playing = mode === 'run' || mode === 'dead'; pb.active = playing; if (playing) { if (mode === 'dead' && (deadT += dt) > boomAt) { boomAt = 99; explode(P.s, P.d); A.play.boom(); slam(.5); } drivePlayer(dt); } else { A.drive(0, false, 0, 0, 0); syncBody(0); pb.v.fill(0); }
  sim.step(dt); if (playing) { if (P.sim) ride(dt); aftermath(dt); if (mode === 'run') { pickups(); unstick(dt); } }
  cars = cars.filter(c => { const gone = c.cross ? c.d * c.cd > 97 || c.s < P.s - 60 : c.s < P.s - 55 || c.s > P.s + 330 || c.s > W.mapStart(mapI + 1) + 12; if (gone) { c.gone = true; free(c); } return !gone; });
  juncs = juncs.filter(j => { if (j.s < P.s - 60) { scene.remove(j.g); return false; } j.t = (j.t || 3) - dt; if (j.t < 0) { j.t = rnd(3, 6); const cd = pick([1, -1]); if (j.s - P.s < 260 && !cars.some(c => c.cross && c.j === j && c.cd === cd && c.d * cd < -70)) crossCar(j, cd, -88); } return true; });
  obs = obs.filter(o => o.s > P.s - 40 || (scene.remove(o.g), sim.remove(o.b), false)); signs = signs.filter(o => o.s > P.s - 30 || (scene.remove(o.g), false)); wrenches = wrenches.filter(o => !o.got && (o.s > P.s - 20 || (scene.remove(o.m), false))); closures = closures.filter(k => k.s1 > P.s - 60); debris = debris.filter(o => { o.t += dt; const b = o.b; b.world(0, 0, 0, w3); if (o.t < 14 && -w3[2] > P.s - 40 && w3[1] > -30) return true; scene.remove(o.g); sim.remove(b); return false; });
}
function frame(now) {
  requestAnimationFrame(frame); let dt = Math.min(.05, (now - last) / 1000 || .016); last = now; if (globalThis.__hold) return;
  ft = lerp(ft, dt * 1000, .05); if (!document.hidden && opt.gfx === 'auto' && now > 2500 && ft > 21.5) { if (++slowFrames > 45 && autoLow < 2) { save.tier = ++autoLow; slowFrames = -40; ft = 16; store(); resize(); } } else slowFrames = Math.min(0, slowFrames);
  tickAll(dt);
}
function tickAll(dt) {
  if (show && show.active) { evolveTick(dt); return; }
  const real = dt; let ts = 1; if (trans) { const u = trans.t / trans.dur; ts = trans.ts = lerp(.34, 1, smooth(.5, 1, u)); dt *= ts; } if (slowT > 0) { slowT -= dt; ts = lerp(1, .13, smooth(0, slowMax * .45, slowT)); dt *= ts; } if (mode === 'dead') deadR += real;
  const paused = panel === 'paused' || (panel === 'settings' && back === 'paused');
  if (!paused) { const n = Math.max(1, Math.ceil(dt / .02)); for (let i = 0; i < n; i++) step(dt / n); if (mode === 'dead' && !panel && deadR > 1.6 && (boomAt === 99 && deadT > 1.1 && (pb.asleep || stopped(deadT)) || deadR > 12)) finish(); }
  const n = light(paused ? 0 : real); if (!paused) { ambient(dt); draw(dt, n); puffs.tick(dt, camera.position); fire.tick(dt, camera.position); chips.tick(dt, camera.position); streams.tick(dt); bubbles.tick(dt); life.update(P.s, zoneNow().name, dt, tm); for (const q of [glows, pools, beams, streaks, shades]) q.flush(); }
  moveCamera(real); hud(real); idleWork(); soundscape(real, ts < .6); A.music(mode === 'run' && !panel, P.v / 40); post.render(scene, camera);
}

const zoneNow = () => { const m = W.biomeAt(P.s); return m.t > .5 ? m.b : m.a; };
/* spare moments: get the scenery and landscape of the next zone and map ready a little at a time */
function idleWork() { if (warmQ.length && !trans) { const t = warmQ.shift(); if (!scenery.t[t]) { scenery.mesh(t, 40).visible = false; } } vista.work(mode === 'run' ? 2.2 : 7, mode === 'run' || mode === 'dead'); }

/* what you hear from the world: the three nearest cars, and the zone you are in */
let soundT = 0;
function soundscape(dt, slow) {
  if ((soundT -= dt) > 0) return; soundT = .05; const live = mode !== 'title' && !panel, m = W.biomeAt(P.s);
  const near_ = live ? cars.filter(c => !c.wreck && Math.abs(c.s - P.s) < 70).sort((a, b) => Math.abs(a.s - P.s) - Math.abs(b.s - P.s)).slice(0, 3).map(c => { const D = c.s - P.s, cv = c.cross ? 0 : c.v * c.dir, dist_ = Math.hypot(D, c.d - P.d); return { id: c, pan: clamp((c.d - P.d) / Math.max(3, dist_ * .7), -1, 1), g: 1 / (1 + dist_ * dist_ * .012), pitch: 1 + clamp((P.v - cv) * Math.sign(D) * .0045, -.3, .35), big: c.m > 3, v: c.v }; }) : [];
  const w = {}; w[m.a.name] = 1 - m.t; w[m.b.name] = (w[m.b.name] || 0) + m.t; A.world(near_, w, slow, panel ? .5 : 1, { map: mapI % 4, zone: m.i, night: F.uNight.value, live });
}

/* ================= HUD ================= */
let shown = -1, toastT, dmgT, seen = 0;
let mapCard = 0; const TRACK = [...document.querySelectorAll('.track i')];
function hud(dt) {
  if (mode === 'title') return; if (mode === 'dead') { $('spd').textContent = spd(pb.speed); $('rpm').style.strokeDashoffset = 100; $('gear').textContent = 'N'; } const m = W.biomeAt(P.s), z = mapI % 4 * 5 + (m.t > .5 ? m.i + 1 : m.i);
  if (mode === 'run') {
    seen = pts > seen ? Math.min(pts, seen + Math.max(1, (pts - seen) * dt * 11)) : pts; const p = Math.floor(seen); if (p !== shown) { shown = p; $('pts').textContent = p.toLocaleString(); }
    const D = dist(), M = MAPS[mapI % 4]; $('dist').textContent = Math.max(0, Math.round(P.s - 6)).toLocaleString() + ' m down'; $('mult').textContent = '×' + mult().toFixed(1); $('mult').style.setProperty('--p', D % 400 / 4 + '%'); $('here').style.left = clamp((P.s - W.mapStart(mapI)) / (M.len * 5), 0, 1) * 100 + '%';
    $('spd').textContent = spd(P.sim ? pb.speed : P.v); $('unit').textContent = opt.unit; const G = A.gearOf(P.v); $('gear').textContent = P.v < .5 ? 'N' : G.gear; $('rpm').style.strokeDashoffset = 100 - G.rpm * 100; $('dial').classList.toggle('hot', G.rpm > .86); $('chain').style.transform = `scaleX(${chain > 0 ? clamp(chainT / 4, 0, 1) : 0})`;
    if (zoneT > 0) zoneT -= dt; else if (z !== zoneI) { zoneI = z; const e = $('zone'); if (mapCard) { $('zName').textContent = M.name; $('zSub').textContent = 'Map ' + (mapI % 4 + 1); mapCard = 0; zoneT = 3; zoneI = -1; } else { $('zName').textContent = W.BIOMES[z].name; $('zSub').textContent = z ? 'Zone ' + (z % 5 + 1) + ' of 5' : 'It is all downhill from here'; } trackColours(); e.classList.toggle('film', !!trans); e.style.setProperty('--z', ZC[z]); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); if (z) A.play.zone(); A.key(z); }
  }
}
const ZC = ['#7fb7ea', '#3f9a58', '#e79a2c', '#e2604f', '#5a62d8', '#ff8f6a', '#4fae6c', '#b98a5a', '#4a90e0', '#5a4fd0', '#6cc25a', '#f59abf', '#7f8cab', '#f2a35a', '#5fb8d8', '#b9bfce', '#d9693f', '#d9b884', '#9a62e0', '#e05ac8'];
/* the strip under the score only ever shows the map you are in */
let tracked = -1; function trackColours() { const k = mapI % 4; if (k === tracked) return; tracked = k; TRACK.forEach((e, i) => e.style.background = k || i !== 0 ? ZC[k * 5 + i] : '#cfe6fb'); }
function toast(txt, cls = '', ms = 1100) { const e = $('toast'); e.textContent = txt; e.className = 'on ' + cls; clearTimeout(toastT); toastT = setTimeout(() => e.className = cls, ms); }
/* bonuses pop out of the car itself */
function pop(txt, n) {
  const box = $('pops'); while (box.children.length > 3) box.firstChild.remove(); tv.copy(car.position); tv.y += 1.9; tv.project(camera); const e = document.createElement('div'); e.className = 'pop'; e.innerHTML = `<b>+${n.toLocaleString()}</b><span></span>`; e.lastChild.textContent = txt; e.style.left = clamp(tv.x * 50 + 50, 18, 82) + '%'; e.style.top = `calc(${clamp(50 - tv.y * 50, 30, 78)}% - ${[...box.children].filter(x => performance.now() - x.t < 500).length * 46}px)`; e.t = performance.now(); e.style.setProperty('--s', Math.min(1.45, 1 + chain * .07)); box.append(e); setTimeout(() => e.remove(), 1150);
  const q = $('pts'); q.classList.remove('bump'); void q.offsetWidth; q.classList.add('bump');
}
let dmgAt = 0; const ramp = h => h >= 99 ? '#fbfaf5' : h > 65 ? '#ffd23a' : h > 32 ? '#ff8a1f' : h > 0 ? '#d8232a' : '#15171b';
function showDamage(list, top, fixed) {
  for (const k of PARTS_) { const e = $('d_' + k); e.style.fill = ramp(P.hp[k]); e.classList.toggle('hit', list.includes(k)); }
  const now_ = performance.now(), jolt = now_ - dmgAt > 260; if (jolt) dmgAt = now_; const h = P.hp[top]; $('dName').textContent = NAMES[top]; $('dPct').textContent = Math.round(h) + '%'; $('dFx').textContent = fixed ? 'Repaired' : effect(top); $('dBar').style.width = h + '%'; $('dBar').style.background = fixed ? '#1a8f57' : h > 65 ? '#e0a800' : h > 32 ? '#f07a10' : '#d8232a'; const d = $('dmg'); d.classList.toggle('fix', !!fixed); if (!d.classList.contains('on')) d.classList.add('on'); if (jolt) { d.classList.remove('jolt'); void d.offsetWidth; d.classList.add('jolt'); } clearTimeout(dmgT); dmgT = setTimeout(() => d.classList.remove('on'), 2700);
}
/* the results popup counts up and shows the run on a map of the hill */
const HILL = x => 12 + 62 * Math.pow(x, .82) + Math.sin(x * 21) * 2.2 * (1 - x);
function drawHill(at) {
  const K = mapI % 4, len = MAPS[K].len * 5, base = W.mapStart(mapI), best = save.far + 6 > base && save.far + 6 < base + len ? save.far + 6 - base : 0, d = clamp(at - base, 0, len); $('hMap').textContent = K || save.map ? 'Map ' + (K + 1) + ': ' + MAPS[K].name : '';
  const pt = x => [8 + x * 304, HILL(x)], f = v => Math.min(1, v / len), seg = i => { let s = ''; for (let k = 0; k <= 12; k++) { const [x, y] = pt((i + k / 12) / 5); s += (k ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); } return s; }; let h = '';
  for (let i = 0; i < 5; i++) { const [x1] = pt((i + 1) / 5), [x0] = pt(i / 5); h += `<path d="${seg(i)}L${x1} 96L${x0} 96Z" fill="${ZC[K * 5 + i]}" opacity=".2"/><path d="${seg(i)}" stroke="${ZC[K * 5 + i]}" stroke-width="5" fill="none" stroke-linecap="round"/>`; }
  const [bx, by] = pt(f(best)); if (best > 0) h += `<path d="M${bx} ${by}v-22" stroke="#15171b" stroke-width="2.2"/><path d="M${bx} ${by - 23}l13 4.5-13 4.5z" fill="#15171b"/>`;
  $('hill').innerHTML = h + `<g id="me"><circle r="8.5" fill="#fff" stroke="#15171b" stroke-width="2.4"/><circle r="4.2" fill="#d8232a"/></g>`; const t0 = performance.now(), me = $('me'), end = Math.round(pts), T = Math.min(1500, 500 + d * .4);
  (function go(now) { if (panel !== 'over') { $('oPts').textContent = end.toLocaleString(); return; } const k = clamp((now - t0) / T, 0, 1), e = 1 - Math.pow(1 - k, 3), [x, y] = pt(f(d * e)); me.setAttribute('transform', `translate(${x} ${y})`); $('oPts').textContent = Math.round(end * e).toLocaleString(); if (k < 1) requestAnimationFrame(go); else $('oBest').classList.add('in'); })(t0);
}

/* ================= upgrades and settings ================= */
const pc = x => Math.round(x * 100), std = t => save.evo ? 'Standard fit' : t;
const UPS = [
  { k: 'bar', n: 'Bull bar', d: 'Front hits hurt less. Cones, bins and signs do nothing.', f: l => l ? `−${pc(1 - soak(save.evo, l, .55) / soak(save.evo, 0, .55))}% front damage` : std('Stock bumper') },
  { k: 'cage', n: 'Side bars', d: 'Doors and wheels shrug off side swipes.', f: l => l ? `−${pc(1 - soak(save.evo, l, .55) / soak(save.evo, 0, .55))}% side damage` : std('Bare doors') },
  { k: 'tyres', n: 'Sticky tyres', d: 'The car turns in faster, even on snow.', f: l => l ? `+${pc(gripAt(save.evo, l) / gripAt(save.evo, 0) - 1)}% grip` : std('Worn rubber') },
  { k: 'engine', n: 'Engine tune', d: 'Faster down the hill, so points come quicker.', f: l => l ? `+${Math.round((tune(save.evo, l) / tune(save.evo, 0) - 1) * 100)}% power` : std('Stock engine') },
  { k: 'brakes', n: 'Big brakes', d: 'Slow down hard when a gap closes.', f: l => l ? `+${pc(stopAt(save.evo, l) / stopAt(save.evo, 0) - 1)}% braking` : std('Drum brakes') },
  { k: 'horn', n: 'Air horn', d: 'Honk and slower cars ahead pull over.', f: l => `Reaches ${Math.round(30 + gain(save.evo, l, 55, 6))} m` },
  { k: 'tools', n: 'Toolbox', d: 'Wrenches turn up more often and fix more.', f: l => `Fixes ${Math.min(100, Math.round(34 + gain(save.evo, l, 45, 2.4)))}%` },
  { k: 'nerve', n: 'Steel nerves', d: 'Close shaves pay more.', f: l => l || save.evo ? `+${pc(gain(save.evo, l, 1.5, .12))}% bonus` : 'Normal bonus' },
  { k: 'start', n: 'Head start', d: 'Begin further down, where metres are worth more.', f: l => l ? `Start ${l * 300} m down` : 'Start at the top' }];
const ICON = {
  bar: '<path d="M3 16h26v5H3zM6 9h20v3H6zM8 12h3v4H8zM21 12h3v4h-3zM14.5 12h3v4h-3zM5 21h4v5H5zM23 21h4v5h-4z"/>', cage: '<path d="M4 25V13l8-7h12a4 4 0 0 1 4 4v15zM8 21l12-7h4v-3a1 1 0 0 0-1-1h-9l-6 5z" fill-rule="evenodd"/>',
  tyres: '<path d="M16 3a13 13 0 1 0 0 26 13 13 0 0 0 0-26zm0 7a6 6 0 1 1 0 12 6 6 0 0 1 0-12z" fill-rule="evenodd"/><circle cx="16" cy="16" r="2.5"/>', engine: '<path d="M10 6h9v3h-3v3h5l3 4h2v-3h3v12h-3v-3h-2v4H12l-4-4H6v4H3V14h3v3h2v-5h5V9h-3z"/>',
  brakes: '<path d="M16 3a13 13 0 1 0 0 26 13 13 0 0 0 0-26zm-2 6h4v9h-4zm0 11h4v4h-4z" fill-rule="evenodd"/>', horn: '<path d="M4 12h6l12-7v22l-12-7H4zM25 10q4 6 0 12v-3q2-3 0-6z"/>',
  tools: '<path d="M27 8a7 7 0 0 1-9 8L9 26a3.2 3.2 0 0 1-4-4l10-9a7 7 0 0 1 8-9l-4 4 1 4 4 1z"/>', nerve: '<path d="M5 5h4v22H5zM23 5h4v22h-4zM12 9l8 7-8 7z"/>', start: '<path d="M4 6v20h24zM20 5h8v3h-3v8h-3V8h-2z"/>' };
const cost = u => Math.round(200 * Math.pow(1.6, lvl(u.k)) * (1 + .45 * save.evo) / 50) * 50;
const levels = () => UPS.reduce((a, u) => a + lvl(u.k), 0), canEvolve = () => save.evo < 7 && levels() >= UPS.length * 5;
/* speed, power, grip and toughness of a car, 0 to 1 */
const statsOf = (e, l) => [topOf(e, l) / topOf(7, 5), tune(e, l) / tune(7, 5), gripAt(e, l) / gripAt(7, 5), soak(7, 5, .55) / soak(e, l, .55)];
function evolveCard() {
  const e = $('evoBox'), n = levels(), max = UPS.length * 5; if (save.evo >= 7) { e.className = 'last'; e.innerHTML = `<b>${CARS[7].n}</b><p>Fully evolved. There is no faster car.</p>`; return; }
  const nx = CARS[save.evo + 1]; if (canEvolve()) { e.className = 'go'; e.innerHTML = `<button id="evolve"><span class="ch" aria-hidden="true"></span><b>Evolve</b><small>into the ${nx.n}</small></button>`; $('evolve').onclick = startEvolve; }
  else { e.className = ''; e.innerHTML = `<div class="row"><b>Next car: ${nx.n}</b><span>${n} / ${max}</span></div><span class="bar"><i style="width:${n / max * 100}%"></i></span><p>Max out every part to evolve.</p>`; }
}
/* the reveal */
function startEvolve() {
  if (!canEvolve() || wiping || show && show.active) return; A.play.buy(); const from = save.evo; save.evo++; save.up = {}; store(); evoDone = 0;
  wipe_(() => { show ||= new Showroom(renderer, post, A.play); show.size(innerWidth, innerHeight); show.start(from, save.evo, PAINTS[save.paint][1]); closePanel(); $('title').classList.remove('on'); $('hud').classList.remove('on'); $('evo').classList.add('on'); $('evoCard').classList.remove('on'); $('evoSkip').hidden = false; useCar(save.evo); });
}
function evolveTick(dt) {
  tm += dt; if (show.tick(dt) && !evoDone) { evoDone = 1; const e = save.evo, now_ = statsOf(e, 0), was = statsOf(e - 1, 5); $('evoN').textContent = 'Evolution ' + e + ' of 7'; $('evoName').textContent = CARS[e].n; $('evoSub').textContent = CARS[e].d; $('evoSkip').hidden = true; show.shown = true;
    $('evoStats').innerHTML = ['Speed', 'Power', 'Grip', 'Toughness'].map((n, i) => `<div><span>${n}</span><span class="bar"><i class="was" style="width:${was[i] * 100}%"></i><i class="now" style="--w:${now_[i] * 100}%"></i></span></div>`).join(''); $('evoCard').classList.add('on'); $('evoGo').focus({ preventScroll: true }); }
  A.music(false, 0); post.render(show.scene, show.camera);
}
function endEvolve(fn) { wipe_(() => { show.stop(); $('evo').classList.remove('on'); $('evoCard').classList.remove('on'); show.shown = false; tracked = -1; fn(); }); }
$('evo').addEventListener('pointerup', e => { if (!e.target.closest('button') && !evoDone && show) show.skip(); });
let tab = 'ups';
function drawShop() {
  evolveCard(); $('shopCar').textContent = CARS[save.evo].n; $('evoBox').hidden = tab !== 'ups';
  $('bank').textContent = save.bank.toLocaleString(); document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab)); $('ups').hidden = tab !== 'ups'; $('paints').hidden = tab !== 'paints';
  $('ups').innerHTML = UPS.map(u => { const l = lvl(u.k), max = l >= 5, c = cost(u), ok = save.bank >= c && !max; return `<li class="${max ? 'max' : ok ? 'ok' : ''}" data-row="${u.k}"><span class="sign"><svg viewBox="0 0 32 32" aria-hidden="true">${ICON[u.k]}</svg></span><div><b>${u.n}</b><p>${u.d}</p><div class="lv"><span class="pips" aria-label="Level ${l} of 5">${[0, 1, 2, 3, 4].map(i => `<i class="${i < l ? 'f' : ''}"></i>`).join('')}</span><small>${u.f(l)}${max ? '' : ` <em>${u.k === 'start' && !l ? '300 m' : u.f(l + 1).match(/[−+]?\d+( m|%)?/)[0]}</em>`}</small></div></div><button data-up="${u.k}" ${ok ? '' : 'disabled'} aria-label="${max ? u.n + ' is at its highest level' : 'Buy ' + u.n + ' for ' + c + ' points'}">${max ? 'Max' : c.toLocaleString()}</button></li>`; }).join('');
  $('paints').innerHTML = PAINTS.map(([n, c, p], i) => { const own = save.owned.includes(i); return `<button data-paint="${i}" class="${save.paint === i ? 'sel' : ''}" ${!own && save.bank < p ? 'disabled' : ''}><i style="--c:${c}"></i><b>${n}</b><small>${save.paint === i ? 'On the car' : own ? 'Yours' : p.toLocaleString()}</small></button>`; }).join('');
}
function cheer() { celebrate = .8; for (let i = 0; i < 34; i++) { const a = i / 34 * 6.28; streams.add({ p: car.position.clone().add(new V3(Math.cos(a) * 1.4, .3, Math.sin(a) * 2.2)), v: new V3(Math.cos(a) * 3, rnd(3, 8), Math.sin(a) * 3), g: 9, life: rnd(.5, 1), c: GOLD, w: .035, k: .8 }); } }
$('shop').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; if (b.dataset.tab) { tab = b.dataset.tab; A.play.tap(); drawShop(); $('shop').querySelector('.scroll').scrollTop = 0; return; }
  if (b.dataset.up) { const u = UPS.find(u => u.k === b.dataset.up), c = cost(u); if (save.bank < c || lvl(u.k) >= 5) return; save.bank -= c; save.up[u.k] = lvl(u.k) + 1; A.play.buy(); cheer(); store(); drawShop(); $('ups').querySelector(`[data-row="${u.k}"]`).classList.add('won'); const n = $('ups').querySelector(`[data-up="${u.k}"]`); if (n && !n.disabled) n.focus({ preventScroll: true }); }
  if (b.dataset.paint) { const i = +b.dataset.paint; if (!save.owned.includes(i)) { if (save.bank < PAINTS[i][2]) return; save.bank -= PAINTS[i][2]; save.owned.push(i); A.play.buy(); cheer(); } else A.play.tap(); save.paint = i; carMat.u.uPaint.value.set(PAINTS[i][1]); store(); drawShop(); }
});
function drawSettings() {
  $('sound').value = opt.sound * 100; $('music').value = opt.music * 100;
  document.querySelectorAll('[data-set]').forEach(g => g.querySelectorAll('button').forEach(b => { const on = String(opt[g.dataset.set]) === b.value; b.setAttribute('aria-pressed', on); }));
}
$('settings').addEventListener('click', e => { const b = e.target.closest('[data-set] button'); if (!b) return; const k = b.closest('[data-set]').dataset.set; opt[k] = b.value === 'true' ? true : b.value === 'false' ? false : b.value; if (k === 'side' && mode !== 'run') { idle(); } if (k === 'gfx') { save.tier = autoLow = 0; resize(); } A.play.tap(); store(); drawSettings(); if (k === 'side' && back === 'paused') $('sideNote').hidden = false; });
for (const k of ['sound', 'music']) $(k).addEventListener('input', e => { opt[k] = A.levels[k] = e.target.value / 100; A.wake(); A.setLevels(); store(); });
let wipe = 0; $('reset').addEventListener('click', () => { if (!wipe) { wipe = 1; $('reset').textContent = 'Tap again to erase everything'; setTimeout(() => { wipe = 0; $('reset').textContent = 'Reset progress'; }, 3000); return; } Object.assign(save, { bank: 0, best: 0, far: 0, runs: 0, up: {}, paint: 0, owned: [0], evo: 0, map: 0, from: 0 }); useCar(0); if (mode === 'title') idle(); carMat.u.uPaint.value.set(PAINTS[0][1]); store(); wipe = 0; $('reset').textContent = 'Progress erased'; setTimeout(() => $('reset').textContent = 'Reset progress', 1500); titleInfo(); });

/* ================= panels ================= */
let wiping = 0; function wipe_(fn) { if (wiping) return; wiping = 1; const e = $('wipe'); e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); setTimeout(fn, 300); setTimeout(() => { wiping = 0; e.classList.remove('go'); }, 760); }
let back = null;
function openPanel(id, from) { document.querySelectorAll('.plate').forEach(p => p.classList.toggle('on', p.id === id)); panel = id; if (from !== undefined) back = from; if (id === 'shop') drawShop(); if (id === 'settings') { drawSettings(); $('sideNote').hidden = true; } $('title').classList.toggle('on', false); document.body.classList.toggle('paneled', true); const f = $(id).querySelector('.first'); f && f.focus({ preventScroll: true }); $(id).querySelector('.scroll') && ($(id).querySelector('.scroll').scrollTop = 0); }
function closePanel() { document.querySelectorAll('.plate').forEach(p => p.classList.remove('on')); panel = null; document.body.classList.remove('paneled'); }
function goBack() { const b = back; A.play.tap(); if (b === 'over') { $('oBank').textContent = save.bank.toLocaleString(); openPanel('over'); $('oBest').classList.add('in'); } else if (b === 'paused') openPanel('paused'); else { closePanel(); $('title').classList.add('on'); titleInfo(); } }
function idle() { setSide(); goMap(save.from); clearWorld(); if (P.evo !== save.evo || !pb) useCar(save.evo); resetCar(); mode = 'title'; const b = W.mapStart(mapI) + (mapI ? 220 : 0); run0 = mapI % 4 * 1300; start0 = b + 6; P.s = b + 20; P.d = laneD(0); P.v = P.yaw = P.kd = P.steer = P.up = P.vy = 0; P.y = roadY(P.s); nextEvent = b + 400; nextWrench = 1e9; nextMark = b + 500; nextBend = b + 160; nextJ = Math.max(0, Math.floor((b - 900) / 640)); lastC = -99; for (let i = 0; i < 4; i++) for (let s = b + 60 + rnd(30); s < b + 280; s += needIn[i]) addLane(i, s); camSnap = 1; vista.want(mapI); }
function titleInfo() { $('tBest').textContent = save.best ? 'Best ' + save.best.toLocaleString() + ' points, ' + save.far.toLocaleString() + ' m down' : 'Dodge the traffic. Get to the sea.'; const e = $('maps'); e.hidden = !save.map; e.innerHTML = '<span>Start in</span>' + MAPS.map((m, i) => i > save.map ? '' : `<button data-map="${i}" aria-pressed="${save.from === i}">${m.name}</button>`).join(''); }
$('maps').addEventListener('click', e => { const b = e.target.closest('[data-map]'); if (!b) return; A.play.tap(); save.from = +b.dataset.map; store(); titleInfo(); wipe_(() => { idle(); updateChunks(P.s); }); });
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
  A.wake(); const g = b.dataset.go; if (g === 'play') { A.play.go(); wipe_(begin); } else if (g === 'evodrive') { A.play.go(); endEvolve(begin); } else if (g === 'evoshop') { A.play.tap(); endEvolve(() => { idle(); tab = 'ups'; openPanel('shop', 'title'); }); } else if (g === 'back') goBack(); else if (g === 'pause') { if (mode === 'run') { A.play.tap(); openPanel('paused'); A.drive(0, false, 0, 0, 0); } }
  else if (g === 'resume') { A.play.tap(); closePanel(); } else if (g === 'home') { lastHit = 'You pulled over'; trans = null; rig.snap(kit()); mode = 'dead'; A.drive(0, false, 0, 0, 0); boomAt = 99; hoodOff = false; finish(); } else { A.play.tap(); openPanel(g, mode === 'run' ? 'paused' : mode === 'dead' ? 'over' : 'title'); }
}));

/* ================= controls: hold a side, drag, or keys ================= */
const keys = {}, ptr = new Map();
const readSteer = () => {
  let l = keys.ArrowLeft || keys.KeyA, r = keys.ArrowRight || keys.KeyD, b = keys.ArrowDown || keys.KeyS, s = 0;
  if (opt.steer === 'tap') { for (const p of ptr.values()) p.x < innerWidth / 2 ? l = 1 : r = 1; if (ptr.size > 1 && l && r) { b = 1; l = r = 0; } } else { const p = [...ptr.values()]; if (p.length) s = clamp((p[0].x - p[0].x0) / Math.min(90, innerWidth * .16), -1, 1); if (p.length > 1) b = 1; }
  steerRaw = clamp((r ? 1 : 0) - (l ? 1 : 0) + s, -1, 1); braking = !!b;
};
addEventListener('keydown', e => { if (e.target.closest && e.target.closest('input')) return; keys[e.code] = 1; if (/Arrow|Space/.test(e.code) && mode === 'run' && !panel) e.preventDefault(); if (e.repeat) return; if (e.code === 'Space' && !panel) horn(); if (e.code === 'KeyP' || e.code === 'Escape') { if (show && show.active) return; if (panel === 'paused') closePanel(); else if (mode === 'run' && !panel) openPanel('paused'); else if (panel === 'shop' || panel === 'settings') goBack(); } if ((e.code === 'Enter' || e.code === 'Space') && show && show.active && !evoDone) { show.skip(); return; } if (e.code === 'Enter' && mode === 'title' && !panel && !(show && show.active) && e.target.tagName !== 'BUTTON') { A.wake(); A.play.go(); wipe_(begin); } readSteer(); });
addEventListener('keyup', e => { delete keys[e.code]; readSteer(); });
canvas.addEventListener('pointerdown', e => { A.wake(); if (mode === 'title' && !panel) return; if (mode === 'dead' && !panel && deadR > 1.2) { finish(); return; } ptr.set(e.pointerId, { x: e.clientX, x0: e.clientX, y0: e.clientY, t: performance.now() }); try { canvas.setPointerCapture(e.pointerId); } catch { } readSteer(); });
canvas.addEventListener('pointermove', e => { const p = ptr.get(e.pointerId); if (!p) return; p.x = e.clientX; if (!p.h && p.y0 - e.clientY > 45 && performance.now() - p.t < 380) { p.h = 1; horn(); } readSteer(); });
for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(k, e => { ptr.delete(e.pointerId); readSteer(); });
addEventListener('blur', () => { for (const k in keys) delete keys[k]; ptr.clear(); readSteer(); });
document.addEventListener('visibilitychange', () => { A.hush(document.hidden); if (document.hidden && mode === 'run' && !panel) openPanel('paused'); });
/* phones and tablets only let sound start from a finished tap, so keep offering it one */
for (const k of ['touchend', 'pointerup', 'click', 'keydown']) addEventListener(k, () => A.wake(), { capture: true, passive: true });
for (const k of ['contextmenu', 'gesturestart']) addEventListener(k, e => e.preventDefault());

/* ================= go ================= */
globalThis.lowGear = { P, save, begin, tickAll, get cars() { return cars; }, get obs() { return obs; }, get juncs() { return juncs; }, get mode() { return mode; }, get pts() { return pts; }, get panel() { return panel; }, hurt, repair, lightState, renderer, scene, post, vista, sky, explode, bonus, sim, get pb() { return pb; }, get slow() { return slowT; }, get debris() { return debris; }, addLane, newCar, laneD, addOb, get deadR() { return deadR; }, car, get trans() { return trans; }, get mapI() { return mapI; }, get rig() { return rig; }, get C() { return C; }, get show() { return show; }, W, useCar, goMap, cross, life, gate, chunks, scenery, F, startEvolve, idle, titleInfo, openPanel, get warmQ() { return warmQ; }, steer: (s, b) => { steerRaw = s; braking = !!b; }, jump: s => { let k = 0; while (W.mapStart(k + 1) <= s) k++; if (k !== mapI) { goMap(k); rig.snap(kit()); } P.s = s; P.y = roadY(s); clearWorld(); lastC = -99; nextJ = 0; nextEvent = s + 120; nextMark = Math.ceil(s / 500) * 500; nextBend = s; nextWrench = s + 60; nextJ = Math.max(0, Math.floor((s - 900) / 640)); camSnap = 1; vista.want(mapI); }, time: () => tm };
const ready = async () => { try { await Promise.race([document.fonts.load('900 40px Overpass'), new Promise(r => setTimeout(r, 1800))]); } catch { }
  useCar(save.evo); resize(); idle(); const a = F.signFace('arch'), arch = new THREE.Mesh(F.geometry('ARCH'), F.propMat); arch.castShadow = true; a.position.set(0, 6.6, .36); arch.add(a); place(34, 0, 0, arch.position); scene.add(arch);
  { const q = ['SEDAN', 'SUV', 'VAN', 'PICKUP', 'TAXI', 'LORRY', 'BUS', 'SEDAN']; const next = () => { const t = q.shift(); if (!t) return; shapeOf(t); (skins[t] ||= []).push(new F.Skin([{ g: F.fine(geos[t], TYPES[t][3] > 3 ? .6 : .36), o: [0, 0, 0] }], shapes[t])); setTimeout(next, 220); }; setTimeout(next, 500); }   // build the crumple meshes before anyone needs one
  titleInfo(); $('drive').disabled = false; $('drive').textContent = 'Drive'; document.body.classList.add('ready'); last = performance.now(); requestAnimationFrame(frame); };
ready();
