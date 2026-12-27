// The cars you can evolve through, and what they turn into: submarine, jet and rocket kits that fold out of the bodywork.
import * as THREE from 'three';
import * as F from './gfx.js';
import { bend } from './crash.js';
import { clamp, lerp, smooth } from './world.js';

/* ---------- eight cars, all modelled in Blender ---------- */
export const CARS = [
  { id: 'HERO', n: 'Hatchback', d: 'The one that started it all' }, { id: 'CAR1', n: 'Ridgeback', d: 'Wide-arched rally coupe' }, { id: 'CAR2', n: 'Brawler', d: 'Supercharged muscle' }, { id: 'CAR3', n: 'Comet', d: 'Long-nosed grand tourer' },
  { id: 'CAR4', n: 'Stiletto', d: 'A wedge with a wing' }, { id: 'CAR5', n: 'Halo', d: 'Carbon hypercar' }, { id: 'CAR6', n: 'Nightjar', d: 'Built to race for 24 hours' }, { id: 'CAR7', n: 'Apex Zero', d: 'Nothing left to improve' }];
export const PART_KEYS = ['body', 'extra', 'glass', 'tail', 'indL', 'indR', 'hood', 'doorL', 'doorR', 'bumperF', 'bumperR', 'lampL', 'lampR', 'wheelFL', 'wheelFR', 'wheelRL', 'wheelRR'];
/* build one car as separate parts, and measure it */
export function makeCar(evo, mat, detail = .26) {
  const id = CARS[evo].id, group = new THREE.Group(), body = new THREE.Group(), part = {}, home = {}; group.add(body);
  for (const k of PART_KEYS) {
    const g = F.fine(F.geometry(id, [k], true), k.startsWith('wheel') ? 9 : detail), m = part[k] = new THREE.Mesh(g, mat); m.position.fromArray(F.origin(id, k)); m.castShadow = true; m.receiveShadow = true;
    home[k] = { p: m.position.clone(), v: g.attributes.position.array.slice() }; if (k.startsWith('wheel')) { m.rotation.order = 'YXZ'; group.add(m); } else body.add(m);
  }
  const ext = (keys, a, f) => { let r = f === Math.min ? 9 : -9; for (const k of keys) { const v = home[k].v, o = home[k].p.getComponent(a); for (let i = a; i < v.length; i += 3) r = f(r, v[i] + o); } return r; };
  const roofAt = () => { const v = home.body.v; let y = 0, z0 = 9, z1 = -9; for (let i = 0; i < v.length; i += 3) y = Math.max(y, v[i + 1]); for (let i = 0; i < v.length; i += 3) if (v[i + 1] > y - .07 && Math.abs(v[i]) < .4) { z0 = Math.min(z0, v[i + 2]); z1 = Math.max(z1, v[i + 2]); } return [y + home.body.p.y, (z0 + z1) / 2]; };
  const w = home.wheelFR.p, q = home.wheelRR.p, [roof, roofZ] = roofAt(), shell = ['body', 'bumperF', 'bumperR'], C = { evo, id, wx: w.x, zF: w.z, zR: q.z, rF: w.y, rR: q.y, roof, roofZ };
  C.hl = clamp(Math.max(-ext(shell, 2, Math.min), ext(shell, 2, Math.max)) - .03, 1.9, 2.4); C.hw = clamp(ext(['body', 'doorR'], 0, Math.max) - .02, .88, 1.02); C.lamp = [Math.abs(home.lampR.p.x), home.lampR.p.y, ext(['lampR'], 2, Math.min) - .06];
  { const y0 = ext(['tail'], 1, Math.min), y1 = ext(['tail'], 1, Math.max); C.tail = [ext(['tail'], 0, Math.max) * .74, (y0 + y1) / 2, ext(['tail'], 2, Math.max) + .05]; }
  C.pts = []; for (const k in part) if (k !== 'extra') { const a = home[k].v, p = home[k].p; for (let i = 0; i < a.length; i += 3) C.pts.push(a[i] + p.x, a[i + 1] + p.y, a[i + 2] + p.z); }
  return { group, body, part, home, C };
}

/* ---------- what folds out of the car for each map ---------- */
const PIECES = {
  sub: C => [
    { m: 'SUBPOD', at: [C.hw + .06, .4, .04], s: [.8, .8, C.hl / 2.05 * .9], from: { at: [C.hw - .45, .36, .04], s: .22 }, pair: 1, d: .04 },
    { m: 'SUBFIN', at: [C.hw - .05, .6, -C.hl * .56], s: [.72, .9, .9], from: { rz: 1.5, s: .25 }, pair: 1, d: .3 },
    { m: 'SUBDUCT', at: [0, .66, C.hl + .26], s: [.94, .94, .94], from: { at: [0, .62, C.hl - .8], s: .12 }, d: .38 },
    { m: 'SUBPROP', at: [0, .66, C.hl + .22], s: [.94, .94, .94], from: { at: [0, .62, C.hl - .8], s: .1 }, d: .44, spin: 1 },
    { m: 'SUBTOP', at: [0, C.roof - .04, C.roofZ], s: [.86, .86, .86], from: { at: [0, C.roof - .62, C.roofZ], s: .3 }, d: .58 }],
  jet: C => [
    { m: 'JETWING', at: [C.hw - .06, .6, C.hl * .1], s: [.62, .9, .95], from: { rz: 1.9, s: .2 }, pair: 1, d: .06 },
    { m: 'JETPOD', at: [C.hw - .02, .84, C.hl * .66], s: [.86, .86, .95], from: { at: [C.hw - .6, .6, C.hl * .5], s: .15 }, pair: 1, d: .32 },
    { m: 'JETTAIL', at: [C.hw * .6, .84, C.hl * .84], s: [.9, .95, .85], from: { rz: 1.7, s: .2 }, rz: -.2, pair: 1, d: .52 }],
  star: C => [
    { m: 'STARBOOST', at: [C.hw + .1, .56, C.hl * .3], s: [.86, .86, .96], from: { at: [C.hw - .5, .5, C.hl * .3], s: .18 }, pair: 1, d: .05 },
    { m: 'STARPANEL', at: [C.hw - .04, .84, -C.hl * .16], s: [.46, 1, .8], from: { rz: 1.9, s: .2 }, rz: .12, pair: 1, d: .34 },
    { m: 'STARNOZ', at: [0, .68, C.hl + .06], s: [.95, .95, .95], from: { at: [0, .6, C.hl - .7], s: .15 }, d: .44 },
    { m: 'STARDISH', at: [0, C.roof - .03, C.roofZ + .1], s: [.86, .86, .86], from: { at: [0, C.roof - .6, C.roofZ + .1], s: .2 }, d: .6 }] };
const DISC = { sub: 'HOVER', jet: 'HOVER', star: 'HOVERV' };
/* where the bubbles, flames and plasma come out: x, y, z, strength */
export const vents = (kind, C) => kind === 'sub' ? [[C.hw + .06, .4, C.hl * .62 + .5, .7], [-C.hw - .06, .4, C.hl * .62 + .5, .7], [0, .66, C.hl + .6, 1.4]] : kind === 'jet' ? [[C.hw + .0, .84, C.hl * .66 + .6, 1], [-C.hw - .0, .84, C.hl * .66 + .6, 1]] : [[C.hw + .1, .56, C.hl * .3 + .9, .7], [-C.hw - .1, .56, C.hl * .3 + .9, .7], [0, .68, C.hl + .5, 1.2]];
const G = {}, geo = n => G[n] ||= F.geometry(n), back = x => { const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); }, w3 = [0, 0, 0];

/* the kit on one car. k runs 0 to 1 while it changes: the old kit tucks away, then the new one unfolds */
export class Rig {
  constructor(car, mat) { this.car = car; this.mat = mat; this.kind = null; this.old = null; this.k = 1; this.sets = {}; this.spin = 0; }
  set(kind) {
    if (!kind) return null; if (this.sets[kind]) return this.sets[kind]; const C = this.car.C, list = [];
    for (const p of PIECES[kind](C)) for (const sd of p.pair ? [1, -1] : [1]) { const m = new THREE.Mesh(geo(p.m), this.mat); m.castShadow = true; m.visible = false; m.frustumCulled = false; this.car.body.add(m); list.push({ m, p, sd }); }
    for (const [x, z, r] of [[C.wx, C.zF, C.rF], [-C.wx, C.zF, C.rF], [C.wx, C.zR, C.rR], [-C.wx, C.zR, C.rR]]) { const m = new THREE.Mesh(geo(DISC[kind]), this.mat); m.visible = false; this.car.group.add(m); list.push({ m, disc: 1, x: x * .9, z, r }); }
    return this.sets[kind] = list;
  }
  change(kind) { if (kind === this.kind) return; this.old = this.kind; this.kind = kind; this.k = 0; this.set(kind); }
  snap(kind) { for (const k in this.sets) for (const q of this.sets[k]) q.m.visible = false; this.old = null; this.kind = kind; this.k = 1; this.set(kind); }
  /* how folded the wheels are, 0 on the road, 1 tucked flat */
  get fold() { const a = this.kind ? 1 : 0, b = this.old ? 1 : 0; return this.k >= 1 ? a : lerp(b, a, smooth(.05, .42, this.k)); }
  pose(dt, body, speed = 0) {
    const had = this.old; this.spin += dt * (6 + speed * .9);
    if (had) { const e = 1 - smooth(0, .3, this.k); for (const q of this.sets[had]) this.place(q, e, body); if (this.k > .3) this.old = null; }
    if (this.kind) { const u = had || this.k < 1 ? clamp((this.k - .18) / .82, 0, 1) : 1; for (const q of this.sets[this.kind]) { const e = q.disc ? smooth(.12, .4, u) : clamp((u * 1.05 - q.p.d) / .4, 0, 1); this.place(q, e, body); } }
  }
  place(q, e, body) {
    const m = q.m; m.visible = e > .001; if (!m.visible) return;
    if (q.disc) { m.position.set(q.x, .1 + q.r * .3, q.z); m.scale.setScalar(Math.max(.01, e * q.r / .4 * .92)); m.rotation.y = this.spin * .7; return; }
    const { p, sd } = q, f = p.from, a = back(e), at = f.at || p.at; m.position.set(lerp(at[0], p.at[0], a) * sd, lerp(at[1], p.at[1], a), lerp(at[2], p.at[2], a)); const s = lerp(f.s, 1, Math.min(1.12, a)); m.scale.set(p.s[0] * s * sd, p.s[1] * s, p.s[2] * s);
    m.rotation.set(0, 0, ((p.rz || 0) + (f.rz || 0) * (1 - a)) * sd); if (p.spin) m.rotation.z = -this.spin * 1.6;
    if (body && body.crushed > .02) { bend(body.shape, body.D, clamp(m.position.x, -this.car.C.hw, this.car.C.hw), m.position.y, clamp(m.position.z, -this.car.C.hl, this.car.C.hl), w3); m.position.x += w3[0]; m.position.y += w3[1]; m.position.z += w3[2]; }
  }
  hide() { for (const k in this.sets) for (const q of this.sets[k]) q.m.visible = false; }
}

/* ---------- traffic: the same idea welded into one mesh per vehicle and map ---------- */
export function trafficGeometry(type, kind, [hl, hw, h], [wx, wz]) {
  const big = h > 3, list = [[F.geometry(type, undefined, false, /^(Tire|Rim)$/), null]], P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler();
  const put = (n, x, y, z, sx, sy = sx, sz = sx, rz = 0) => list.push([geo(n), new THREE.Matrix4().compose(P.set(x, y, z), Q.setFromEuler(E.set(0, 0, rz)), S.set(sx, sy, sz))]), both = f => { f(1); f(-1); }, u = big ? 1.5 : 1, y = big ? .95 : .7;
  if (kind === 'sub') { both(q => put('SUBPOD', q * (hw + .02), .42 * u, .05, .74 * u * q, .74 * u, hl / 2.05 * .86)); put('SUBDUCT', 0, y, hl + .16, .86 * u); put('SUBPROP', 0, y, hl + .12, .86 * u); if (type !== 'BUS' && type !== 'LORRY' && type !== 'PICKUP') put('SUBTOP', 0, h - .1, .1, .7); }
  else if (kind === 'jet') { both(q => { put('JETPOD', q * (hw + .02), y + .1, hl * .62, .82 * u * q, .82 * u, .9 * u); put('JETTAIL', q * hw * .68, big ? h - .1 : type === 'PICKUP' ? .95 : h * .62, hl * .82, .8 * u * q, .85 * u, .8 * u, -.18 * q); put('JETWING', q * (hw - .06), big ? .9 : .62, 0, .3 * q, .9, .8); }); }
  else { both(q => put('STARBOOST', q * (hw + .06), y - .06, hl * .34, .8 * u * q, .8 * u, .92 * u)); put('STARNOZ', 0, y, hl + .02, .82 * u); if (!big && type !== 'PICKUP') put('STARDISH', 0, h - .08, .2, .72); }
  for (const x of [-1, 1]) for (const z of [-1, 1]) put(DISC[kind], x * wx * .92, .2, z * wz, big ? 1.15 : .92);
  return F.weld(list);
}
