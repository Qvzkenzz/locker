// What stands between the maps, and what lives in them: the four gates, shoals, flocks, whales, airships, saucers.
import * as THREE from 'three';
import * as W from './world.js';
import * as F from './gfx.js';
const { place, roadY, heading, lerp, clamp, rnd, hash } = W, V3 = THREE.Vector3;
const GATE = ['GATESEA', 'GATEVENT', 'GATELAUNCH', 'GATEWARP'];

/* the way out of the map you are in; it appears as you come down to it */
export class Gate {
  constructor(scene) { this.scene = scene; this.g = null; this.k = -1; this.sheet = F.seaSheet(); scene.add(this.sheet); }
  clear() { if (this.g) { this.scene.remove(this.g); this.g.traverse(o => { if (o.material && o.material !== F.propMat) o.material.dispose(); }); this.g = null; } this.k = -1; this.sheet.visible = false; }
  update(s, k) {
    const B = W.mapStart(k + 1), D = B - s; if (D > 430 || D < -30) { if (this.g) this.clear(); return; } if (this.k === k) { this.tick(); return; }
    this.clear(); this.k = k; const t = k % 4, g = this.g = new THREE.Group(), at = t === 0 ? B - 15 : B, m = new THREE.Mesh(F.geometry(GATE[t]), F.propMat); m.castShadow = t === 0 || t === 2; m.rotation.y = Math.PI; g.add(m);
    place(at, 0, 0, g.position); g.rotation.y = -heading(at); this.at = at; this.t = t; const next = W.MAPS[(k + 1) % 4].name.toUpperCase();
    if (t === 0) { const f = F.signFace('gate', next); f.position.set(0, 7.0, .42); g.add(f); this.sheet.visible = true; place(B, 0, 0, this.sheet.position); this.sheet.rotation.y = -heading(B); this.sheet.material.uniforms.water.value.copy(W.BIOMES[4].water); }
    else { const c = this.curtain = F.curtain(t, t === 3 ? 25.4 : t === 1 ? 25 : 26, t === 3 ? 25.4 : t === 1 ? 10.6 : 10.4, t !== 3); c.position.set(0, t === 3 ? 3.4 : 5.2, -.4); if (t === 3) { c.geometry.dispose(); c.geometry = new THREE.CircleGeometry(12.7, 40); } g.add(c); if (t === 2) { const f = F.signFace('gate', next); f.position.set(0, 12.6, .3); g.add(f); } }
    this.scene.add(g);
  }
  tick() { }
  /* lights around the gate, drawn with everything else's glows */
  glow(glows, t, n) {
    if (!this.g) return; const p = new V3(), put = (x, y, z, r, a, b, c, k) => { p.set(x, y, z).applyMatrix4(this.g.matrixWorld); glows.add(p.x, p.y, p.z, r, a, b, c, k); };
    if (this.t === 0) { for (const x of [-13.2, 13.2]) put(x, 8.4, 0, 5, 1, .8, .4, 1.6); for (let i = 0; i < 13; i++) put(-11.4 + i * 1.9, 6.2, .3, .9, .3, .8, 1, (Math.floor(t * 4) + i) % 3 ? .5 : 1.8); }
    else if (this.t === 2) { for (const x of [-13.4, 13.4]) put(x, 13.2, 0, 4, 1, .15, .1, Math.sin(t * 6) > 0 ? 2.2 : .3); for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const on = Math.floor(t * 2.4) % 3 === j; if (on) put(-6.9 + i * 4.6 + (j - 1) * .45, 9.9, 1.05, 1.1, ...[[1, .1, .05], [1, .6, .05], [.1, 1, .4]][j], 2); } }
    else if (this.t === 1) for (let i = 0; i < 9; i++) { const a = Math.PI * i / 8; put(Math.cos(a) * 12.4, Math.sin(a) * 10 - .4, .4, 2, .2, .75, 1, .8 + .5 * Math.sin(t * 3 + i)); }
    else for (let i = 0; i < 16; i++) { const a = Math.PI * 2 * i / 16 + t * .5; put(Math.cos(a) * 13.2, Math.sin(a) * 13.2 + 3.4, 1, 2.6, .7, .3, 1, 1.1); }
  }
}

/* ---------- creatures and craft ----------
   each group: model, how many, how far out, how high, speed along the road, size, how it moves */
const T1 = ['#ffb03a', '#ff6a4a', '#4ac8ff', '#ffe05a', '#ff8ac8', '#7de0a0'], T2 = ['#9fd8e8', '#c8e6ee', '#7fb8d0'];
const LIFE = {
  'Coral Shallows': [['FISH', 5, 9, 14, 40, 1.5, 6, 2.2, 1.0, 'shoal', T1], ['TURTLE', 3, 1, 14, 34, 2, 7, 1.4, 1.3, 'glide'], ['RAY', 2, 1, 15, 40, 4, 9, 2.2, 1.1, 'glide']],
  'Kelp Forest': [['FISH', 4, 8, 14, 44, 2, 9, 1.8, 1.0, 'shoal', T1], ['TURTLE', 3, 1, 14, 36, 2, 8, 1.4, 1.3, 'glide'], ['JELLY', 8, 1, 14, 50, 2, 14, .2, .8, 'bob']],
  'Shipwreck Graveyard': [['SHARK', 4, 1, 14, 46, 3, 10, 3.4, 1.15, 'glide'], ['FISH', 4, 9, 14, 44, 1.5, 8, 1.8, .9, 'shoal', T2], ['JELLY', 5, 1, 16, 52, 3, 14, .2, .9, 'bob']],
  'Sunken City': [['FISH', 4, 9, 14, 40, 2, 9, 2, 1.0, 'shoal', T1], ['RAY', 3, 1, 15, 44, 5, 13, 2.4, 1.3, 'glide'], ['WHALE', 1, 1, 52, 70, 20, 30, 3.4, 1.5, 'whale'], ['RESEARCHSUB', 1, 1, 24, 40, 6, 12, 2.6, 1, 'glide']],
  'Midnight Trench': [['JELLY', 16, 1, 13, 60, 2, 20, .2, 1.1, 'bob'], ['ANGLER', 6, 1, 14, 40, 2, 8, 1.2, 1.3, 'glide'], ['WHALE', 1, 1, 58, 76, 22, 34, 3.2, 1.6, 'whale'], ['RESEARCHSUB', 2, 1, 24, 44, 7, 14, 2.6, 1, 'glide']],
  'Floating Isles': [['BIRD', 5, 7, 16, 56, 5, 18, 8, 1.2, 'flock'], ['AIRSHIP', 1, 1, 70, 100, 12, 30, 4, 1, 'glide']],
  'Blossom Peaks': [['BIRD', 4, 7, 16, 50, 6, 20, 8, 1.2, 'flock'], ['WEATHERBALLOON', 2, 1, 30, 70, 6, 20, .3, 1, 'bob']],
  'Storm Front': [['AIRSHIP', 1, 1, 74, 100, 14, 30, 3, 1, 'glide'], ['BIRD', 2, 5, 16, 40, 5, 12, 9, 1.1, 'flock']],
  'Sky Harbour': [['AIRSHIP', 4, 1, 46, 120, 6, 40, 5, .9, 'glide'], ['BIRD', 4, 6, 16, 50, 5, 18, 8, 1.2, 'flock'], ['WEATHERBALLOON', 2, 1, 26, 70, 4, 20, .3, 1, 'bob']],
  'Aurora Heights': [['BIRD', 2, 6, 18, 50, 6, 18, 8, 1.2, 'flock'], ['AIRSHIP', 1, 1, 70, 100, 16, 34, 4, 1, 'glide']],
  'Moon Base': [['UFO', 2, 1, 30, 80, 14, 34, 9, 1, 'saucer'], ['ROCKETSHIP', 1, 1, 70, 110, 0, 0, 0, 1.1, 'launch'], ['MINERPOD', 2, 1, 16, 40, 4, 10, 5, .9, 'glide']],
  'Red Canyon': [['MINERPOD', 3, 1, 16, 44, 4, 14, 6, .9, 'glide'], ['UFO', 1, 1, 30, 70, 16, 34, 9, 1, 'saucer']],
  'Ring Road': [['MINERPOD', 5, 1, 15, 50, 2, 16, 6, .9, 'glide'], ['UFO', 1, 1, 30, 70, 14, 30, 9, 1, 'saucer'], ['ASTEROID', 7, 1, 24, 90, -8, 28, -3, .8, 'tumble']],
  'Crystal World': [['UFO', 3, 1, 26, 70, 10, 30, 8, 1, 'saucer'], ['JELLY', 9, 1, 14, 50, 4, 18, .2, 1, 'bob']],
  'Event Horizon': [['UFO', 6, 1, 18, 80, 6, 34, 11, .9, 'saucer'], ['MINERPOD', 5, 1, 16, 50, 3, 18, 7, .9, 'glide'], ['ROCKETSHIP', 1, 1, 60, 100, 0, 0, 0, 1.1, 'launch']]
};
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), S = new V3(), P = new V3(), C = new THREE.Color();
export class Life {
  constructor(scene) { this.scene = scene; this.m = {}; this.a = []; this.zone = ''; this.glow = []; }
  mesh(type) { if (this.m[type]) return this.m[type]; const m = new THREE.InstancedMesh(F.geometry(type), F.propMat, 64); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(192).fill(1), 3); m.frustumCulled = false; m.castShadow = /TURTLE|RAY|SHARK/.test(type); m.count = 0; this.scene.add(m); return this.m[type] = m; }
  warm(names) { for (const n of names) for (const l of LIFE[n] || []) this.mesh(l[0]); if ((names.join() + '').includes('City')) this.mesh('WHALETAIL'); }
  clear() { this.a = []; this.zone = ''; }
  spawn(o, s, first) { const [, , , d0, d1, y0, y1] = o.def; o.s = s + (first ? rnd(10, 300) : rnd(170, 320)); o.sd = Math.random() < .5 ? -1 : 1; o.d = o.sd * (rnd(d0, d1) + W.SH); o.y = rnd(y0, y1); o.p = rnd(6.28); o.dir = Math.random() < .5 ? 1 : -1; o.t = 0; o.col = o.def[10] && o.def[10][Math.random() * o.def[10].length | 0]; }
  update(s, name, dt, t, speed) {
    if (name !== this.zone) { this.zone = name; const keep = this.a.filter(o => o.s > s - 30); this.a = keep.map(o => (o.old = 1, o)); for (const def of LIFE[name] || []) for (let i = 0; i < def[1]; i++) { const o = { def }; this.spawn(o, s, true); this.a.push(o); } }
    const by = {}; this.glow.length = 0; this.a = this.a.filter(o => { if (o.s > s - 45 && Math.abs(o.d) < 190) return true; if (o.old) return false; this.spawn(o, s); return true; });
    for (const o of this.a) {
      const [type, , n, , , , , v, size, how, tint] = o.def, L = (by[type] ||= []); o.t += dt; if (L.length + n > 62) continue; o.s += o.dir * v * dt; const h = heading(o.s), yaw = o.dir > 0 ? 0 : Math.PI;
      const put = (ds, dd, dy, ry, rx, rz, sc, sy = 1, col) => { place(o.s + ds, o.d + dd, 0, P); P.y = roadY(o.s) + o.y + dy; M.compose(P, Q.setFromEuler(E.set(rx, -h - ry, rz)), S.set(sc, sc * sy, sc)); L.push([M.clone(), col]); return P; };
      if (how === 'shoal') for (let i = 0; i < n; i++) { const a = o.p + i * 2.4 + t * .5, r = .7 + i * .22, w = Math.sin(t * 7 + i * 1.7); put(Math.cos(a) * r * 1.3, Math.sin(a) * r, Math.sin(a * 1.7 + i) * .7, yaw + w * .16 * o.dir, 0, 0, size * (.8 + hash(i + o.p) * .5), 1, i % 5 === 4 ? '#ffffff' : o.col); }
      else if (how === 'flock') for (let i = 0; i < n; i++) { const k = (i + 1 >> 1) * (i % 2 ? 1 : -1), f = Math.sin(t * 9 + i * 1.1 + o.p); put(-Math.abs(k) * 1.5 * o.dir, k * 1.4, Math.sin(t * .9 + o.p + i) * .5, yaw, 0, 0, size, f * 1.5 + .25); }
      else if (how === 'bob') { const q = Math.sin(t * 1.7 + o.p), p = put(0, Math.sin(t * .3 + o.p) * 1.5, Math.sin(t * .5 + o.p) * 1.3, o.p, Math.sin(t * .6 + o.p) * .12, 0, size * (1 + q * .05), 1 - q * .12); if (type === 'JELLY') this.glow.push([p.x, p.y + 1.7 * size, p.z, 3.4, .75, .35, 1, .55]); }
      else if (how === 'whale') { const b = Math.sin(t * .8 + o.p); put(0, 0, b * 1.4, yaw, Math.cos(t * .8 + o.p) * .05, 0, size); const c = Math.cos(yaw); const T_ = (by.WHALETAIL ||= []), k = o.dir; place(o.s - 5.3 * size * k, o.d, 0, P); P.y = roadY(o.s) + o.y + b * 1.4 + .3 * size; M.compose(P, Q.setFromEuler(E.set(Math.sin(t * .8 + o.p - .9) * .26, -h - yaw, 0)), S.setScalar(size)); T_.push([M.clone()]); }
      else if (how === 'saucer') { o.d += Math.sin(t * .7 + o.p) * 6 * dt; const p = put(0, 0, Math.sin(t * 1.3 + o.p) * 1.6, t * 1.2, Math.sin(t * .7 + o.p) * .14, Math.cos(t * .9 + o.p) * .14, size); this.glow.push([p.x, p.y - .5, p.z, 5, .3, 1, .6, .55 + .3 * Math.sin(t * 5 + o.p)]); }
      else if (how === 'launch') { const u = (o.t % 16), y = u < 3 ? 0 : (u - 3) ** 2 * 5; const p = put(0, 0, -10 + y, 0, 0, 0, size); if (u > 2 && u < 11) { this.glow.push([p.x, p.y + .4, p.z, 11, 1, .6, .25, 1.6]); this.fire && this.fire(p, u); } if (y > 260) o.t = 0; }
      else if (how === 'tumble') { put(0, 0, 0, t * .2 + o.p, t * .3 + o.p, 0, size * (.5 + hash(o.p) * .9)); }
      else { const w = Math.sin(t * (type === 'SHARK' ? 2.6 : 1.5) + o.p), craft = /POD|SHIP|SUB/.test(type), p = put(0, w * .8, Math.sin(t * .6 + o.p) * (craft ? .6 : 1.2), yaw + w * (craft ? .03 : .13) * o.dir, w * (type === 'TURTLE' ? .1 : .03), type === 'RAY' ? w * .1 : 0, size, type === 'RAY' ? 1 + w * .5 : 1); if (type === 'ANGLER') this.glow.push([p.x, p.y + .9 * size, p.z, 2.6, 1, .85, .4, 1]); }
    }
    for (const k in this.m) { const L = by[k], m = this.m[k]; if (!L || !L.length) { m.count = 0; m.visible = false; } }
    for (const k in by) { const L = by[k], m = this.mesh(k); m.visible = L.length > 0; m.count = Math.min(64, L.length); L.slice(0, 64).forEach(([x, c], i) => { m.setMatrixAt(i, x); m.setColorAt(i, C.set(c || '#ffffff')); }); m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
  }
}
