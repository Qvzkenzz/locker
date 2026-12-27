// The evolution: your car comes apart on the turntable, folds into light, and the next one builds itself out of it.
import * as THREE from 'three';
import * as F from './gfx.js';
import { makeCar, CARS } from './convert.js';
import { clamp, lerp, smooth, rnd } from './world.js';
const V3 = THREE.Vector3, UP = new V3(0, 1, 0);
/* where each part flies to, and when it snaps on to the new car */
const OUT = { hood: [0, 1.7, -1.5], doorL: [-2.1, .5, .1], doorR: [2.1, .5, .1], bumperF: [0, .2, -2.3], bumperR: [0, .4, 2.3], lampL: [-1.2, .9, -1.9], lampR: [1.2, .9, -1.9], glass: [0, 2.3, .2], extra: [0, 1.9, 1.8], tail: [0, 1.2, 2.5], indL: [-1.6, 1.3, -.8], indR: [1.6, 1.3, -.8], wheelFL: [-1.9, -.1, -1.2], wheelFR: [1.9, -.1, -1.2], wheelRL: [-1.9, -.1, 1.2], wheelRR: [1.9, -.1, 1.2] };
const SNAP = [['wheelFL', 0], ['wheelRR', .12], ['wheelFR', .24], ['wheelRL', .36], ['doorL', .56], ['doorR', .68], ['bumperF', .84], ['bumperR', .94], ['hood', 1.1], ['glass', 1.2], ['lampL', 1.32], ['lampR', 1.38], ['tail', 1.46], ['indL', 1.5], ['indR', 1.52], ['extra', 1.66]];
const T = { apart: 1.5, fold: 3.0, flash: 3.6, build: 4.0, drop: 6.1, land: 6.4, on: 6.7, card: 7.1 };
const GOLD = new THREE.Color(5, 3, .7), BLUE = new THREE.Color(.7, 2.6, 5), HOT = new THREE.Color(5, 4.2, 3.2);

export class Showroom {
  constructor(renderer, post, play) {
    this.r = renderer; this.post = post; this.play = play; const s = this.scene = new THREE.Scene(); s.background = new THREE.Color('#0a0c16'); this.camera = new THREE.PerspectiveCamera(42, 1, .1, 120);
    const env = new THREE.Scene(), pane = (x, y, z, w, h, c, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
    env.background = new THREE.Color('#10131f'); pane(0, 8, 0, 7, 7, '#fff4e2', 5); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; pane(Math.cos(a) * 9, 2, Math.sin(a) * 9, .9, 6, i % 2 ? '#ffb070' : '#cfe0ff', 5); } pane(0, -4, 0, 20, 20, '#1a1d2a', .5);
    const pm = new THREE.PMREMGenerator(renderer); s.environment = pm.fromScene(env, .02).texture; s.environmentIntensity = .95; pm.dispose();
    const key = this.key = new THREE.DirectionalLight('#fff2dc', 2.6); key.position.set(3, 9, -4); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 20 }); key.shadow.bias = -.0008; key.shadow.normalBias = .03;
    const a = new THREE.PointLight('#ff8a3a', 60, 20), b = new THREE.PointLight('#5aa8ff', 60, 20); a.position.set(-6, 2.4, 4); b.position.set(6, 2.4, 4); this.core = new THREE.PointLight('#ffd8a0', 0, 18); this.core.position.set(0, 1.2, 0); s.add(key, new THREE.HemisphereLight('#8fa4d8', '#3a3040', .9), a, b, this.core);
    const stage = new THREE.Mesh(F.geometry('STAGE'), F.propMat); stage.receiveShadow = true; this.top = new THREE.Mesh(F.geometry('STAGETOP'), F.propMat); this.top.receiveShadow = true; s.add(stage, this.top); this.hold = new THREE.Group(); s.add(this.hold);
    this.glows = new F.Glows(s, 160); this.streams = new F.Streamers(s, 300); this.dust = new F.Bits(s, new THREE.IcosahedronGeometry(1, 2), 60, { dissolve: 1 });
    this.ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.2, 3) })); this.ball.visible = false; this.hold.add(this.ball); this.active = false;
  }
  size(w, h) { this.camera.aspect = w / h; this.glows.u.h.value = h; this.camera.updateProjectionMatrix(); }
  start(from, to, paint) {
    this.stop(); this.mat = F.vehicleMat(paint); this.a = from >= 0 ? makeCar(from, this.mat, 9) : null; this.b = makeCar(to, this.mat, 9); if (this.a) this.hold.add(this.a.group); this.b.group.visible = false; this.hold.add(this.b.group); this.t = this.a ? 0 : T.on; this.snapped = 0; this.done = {}; this.active = true; this.flash = 0; this.shake = 0; this.spin = this.a ? -2.05 : .8; this.shown = false; this.cut = 1; if (!this.a) { this.b.group.visible = true; }
  }
  stop() { for (const c of [this.a, this.b]) if (c) { this.hold.remove(c.group); c.group.traverse(o => o.geometry && o.geometry.dispose()); } this.a = this.b = null; if (this.mat) this.mat.dispose(); this.streams.a = []; this.dust.a = []; this.active = false; }
  skip() { if (this.t < T.drop) { this.t = T.drop - .02; this.snapped = SNAP.length; this.flash = .8; this.done.flash = 1; this.spin = 2.05; } }
  spray(p, n, c, sp, g = 9) { for (let i = 0; i < n; i++) { const a = rnd(6.28), q = rnd(.3, 1); this.streams.add({ p: p.clone(), v: new V3(Math.cos(a) * sp * q, rnd(-.2, 1) * sp, Math.sin(a) * sp * q), g, life: rnd(.25, .8), c, w: rnd(.014, .032), k: rnd(.5, 1.2), floor: .18 }); } }
  once(k, at, fn) { if (!this.done[k] && this.t >= at) { this.done[k] = 1; fn(); } }
  offset(car, k, e, t, wob = 1) { for (const n in OUT) { const m = car.part[n], h = car.home[n].p, o = OUT[n], f = typeof e === 'function' ? e(n) : e; m.position.set(h.x + o[0] * f, h.y + o[1] * f + Math.sin(t * 2.1 + h.x * 3 + h.z) * .09 * f * wob, h.z + o[2] * f); m.rotation.set(o[2] * f * .32, o[0] * f * .3, -o[0] * f * .16); } }
  tick(dt) {
    const t = this.t += dt, hold = this.hold, U = F.U; this.flash = Math.max(0, this.flash - dt * 2.4); this.shake = Math.max(0, this.shake - dt * 1.8); let light = .9;
    this.spin += dt * (t < T.apart ? .35 : t < T.flash ? lerp(.4, 9, smooth(T.apart, T.flash, t)) : t < T.drop ? .5 : .28); this.top.rotation.y = this.spin; hold.rotation.y = this.spin; let y = .17;
    if (this.a && t < T.flash) {
      const e = smooth(T.apart, T.fold - .1, t), f = smooth(T.fold, T.flash, t); y += smooth(.9, T.fold, t) * 1.05; this.offset(this.a, 0, e * (1 - f), t); this.a.group.scale.setScalar(Math.max(.01, 1 - f * .97)); this.a.group.position.y = f * .5; this.ball.visible = f > .02; this.ball.position.y = .55; this.ball.scale.setScalar(.12 + f * .75); this.core.intensity = e * 14 + f * 160; light = lerp(.9, .25, e);
      this.once('go', .05, () => this.play.go()); this.once('apart', T.apart, () => { this.play.charge(); for (const n in OUT) this.spray(this.a.part[n].getWorldPosition(new V3()), 7, GOLD, 2.4); }); this.once('fold', T.fold, () => this.play.whoosh(1, 0));
      if (e > .05) { const n = e * (1 - f) * 3 + f * 7; for (let i = 0; i < n; i++) if (Math.random() < dt * 40) { const a = rnd(6.28), R = lerp(3.4, 2.2, f); this.streams.add({ p: new V3(Math.cos(a) * R, rnd(.2, 2.8), Math.sin(a) * R), v: new V3(-Math.cos(a) * 4 - Math.sin(a) * 5, rnd(-.6, 1), -Math.sin(a) * 4 + Math.cos(a) * 5), g: 0, life: .5, len: .12, c: Math.random() < .5 ? GOLD : BLUE, w: .02, k: .8 }); } }
    } else {
      this.once('flash', T.flash, () => { this.flash = 1.5; this.shake = 1; this.spin = .8; this.play.boom2(); this.spray(new V3(0, 1.4, 0), 120, HOT, 9, 3); this.spray(new V3(0, 1.4, 0), 60, BLUE, 7, 1); this.ringT = 0; this.cut = 1; });
      if (this.a) this.a.group.visible = false; const b = this.b, g = clamp((t - T.flash) / .55, 0, 1), pop = 1 + 2.2 * Math.pow(g - 1, 3) + 1.2 * Math.pow(g - 1, 2); b.group.visible = true; b.group.scale.setScalar(Math.max(.02, this.a ? pop : 1)); b.group.position.y = 0; this.ball.visible = g < .6; this.ball.scale.setScalar(Math.max(.01, .9 * (1 - g * 1.6))); this.core.intensity = 170 * Math.max(0, 1 - g) + this.flash * 60;
      const fly = n => { if (!this.a) return 0; const q = SNAP.find(x => x[0] === n), at = T.build + q[1]; return 1.5 * (1 - smooth(at - .42, at, t)) ** 1.6; }; this.offset(b, 0, fly, t, .6);
      while (this.a && this.snapped < SNAP.length && t > T.build + SNAP[this.snapped][1]) { const n = SNAP[this.snapped++][0], p = b.part[n].getWorldPosition(new V3()); this.spray(p, n.startsWith('wheel') ? 16 : 10, GOLD, 3.2); this.play.snap(this.snapped); this.shake = Math.max(this.shake, .22); }
      const fall = clamp((t - T.drop) / (T.land - T.drop), 0, 1); y += this.a ? 1.05 * (1 - fall * fall) : 0; const since = t - T.land; if (since > 0) { const k = Math.exp(-since * 5) * Math.sin(since * 22) * .07; b.body.position.y = -Math.abs(k) * .6 + k * .3; b.body.rotation.x = k * .22; } else b.body.position.y = 0;
      this.once('land', T.land, () => { this.play.land(1); this.shake = .8; for (let i = 0; i < 26; i++) { const a = i / 26 * 6.28; this.dust.add({ pos: new V3(Math.cos(a) * 1.8, .25, Math.sin(a) * 1.8), vel: new V3(Math.cos(a) * 3.4, rnd(.2, .8), Math.sin(a) * 3.4), size: rnd(.25, .5), life: rnd(.8, 1.5), grow: 1.9, drag: 1.6, col: new THREE.Color('#6d7288'), spin: .5 }); } this.spray(new V3(0, .3, 0), 40, GOLD, 5); });
      this.once('on', T.on, () => { this.play.rev(); }); const on = t > T.on ? (t < T.on + .35 && Math.sin(t * 70) > .1 ? .2 : 1) : 0; light = lerp(.3, 1.1, smooth(T.flash, T.on, t)); this.mat.u.uL.value.set(on * 2.2, on * 1.4 + .1, 0, 0); this.lampOn = on;
      if (on) { const C = b.C; hold.updateMatrixWorld(true); for (const sx of [-1, 1]) { const p = new V3(sx * C.lamp[0], C.lamp[1], C.lamp[2] - .05).applyMatrix4(b.body.matrixWorld); this.glows.add(p.x, p.y, p.z, 1.1, 1, .93, .75, 1.7 * on); const q = new V3(sx * C.tail[0], C.tail[1], C.tail[2]).applyMatrix4(b.body.matrixWorld); this.glows.add(q.x, q.y, q.z, .9, 1, .08, .05, 1.3 * on); } }
    }
    hold.position.y = y; this.key.intensity = 3.5 * light; this.ringT = (this.ringT ?? 9) + dt;
    for (let i = 0; i < 12; i++) { const a = (i + .5) / 12 * 6.2832; this.glows.add(Math.cos(a) * 8.7, 3 + Math.sin(t * 1.5 + i) * .1, Math.sin(a) * 8.7, 3.2, ...(i % 2 ? [.8, .9, 1.1] : [1.2, .6, .25]), .22); }
    if (this.ball.visible) this.glows.add(0, y + .55, 0, 5 * this.ball.scale.x + 1, 1, .8, .5, 1.6);
    this.streams.tick(dt); this.dust.tick(dt, this.camera.position); this.glows.flush(); this.frame(dt, t);
    // grade
    U.uT.value = t; U.uNight.value = .55; U.uSea.value = U.uStar.value = U.uWet.value = U.uSnow.value = U.uCloud.value = 0; U.uHor.value.set('#39415f'); U.uMid.value.set('#1d2340'); U.uTop.value.set('#0b0d1c'); U.uSunC.value.setRGB(1.1, .85, .6); U.uSun.value.set(.3, .85, -.42).normalize();
    const PU = this.post.comp.uniforms, v = this.v ||= new V3(); PU.sat.value = 1.14; PU.con.value = 1.1; PU.expo.value = 1.08; PU.bloom.value = 1.15; PU.ray.value = 0; PU.vig.value = .5; PU.hurt.value = 0; PU.flash.value = Math.min(1, this.flash); PU.blur.value = this.flash * .7; PU.speed.value = 0; PU.ca.value = Math.min(.6, this.shake * .4); PU.sh.value.set('#e0e4ff'); PU.hi.value.set('#fff4e4'); v.set(0, 1.4, 0).project(this.camera); PU.shock.value.set(v.x * .5 + .5, v.y * .5 + .5, this.ringT * 1.1, this.ringT < 1 ? 1.2 * (1 - this.ringT) : 0); PU.focus.value.set(.5, .5); PU.time.value = t % 100;
    this.r.shadowMap.needsUpdate = true; return t > T.card;
  }
  frame(dt, t) {   // the camera: circling, a hard cut on the flash, low passes, then a slow turn
    const c = this.camera, port = c.aspect < .85, K = [[0, .5, 1.7, 7.6, .8, 40], [1.5, 1.0, 1.3, 6.8, .9, 40], [3, 1.9, 2.3, 7.6, 1.5, 44], [3.59, 2.3, 1.7, 5.4, 1.6, 36], [3.6, 3.55, .8, 6.6, 1.7, 50], [4.2, 3.7, 1.0, 7.6, 1.6, 46], [6.1, 4.6, 1.5, 7.2, 1.3, 42], [6.5, 4.75, .9, 6.4, .75, 40], [8.6, 5.5, .75, 5.7, .7, 38], [11, 6.7, 1.5, 6.5, .72, 40], [15, 8.2, 1.9, 7, .7, 40]];
    let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], u = clamp((t - a[0]) / (b[0] - a[0]), 0, 1), s = u * u * (3 - 2 * u), q = j => lerp(a[j], b[j], s), az = t > 15 ? 8.2 + (t - 15) * .4 : q(1), R = Math.min(8.5, q(3) * (port ? 1.16 : 1 + .16 * (this.view || 0))), S = this.shake * this.shake * .12;
    c.position.set(Math.sin(az) * R + rnd(-S, S), q(2) + (port ? .5 : 0) + rnd(-S, S), Math.cos(az) * R); c.lookAt(0, q(4), 0); this.key.position.set(Math.sin(az + .75) * 5.5, 7.5, Math.cos(az + .75) * 5.5); c.fov = (port ? Math.min(78, Math.atan(.37 / c.aspect) * 114.6) * q(5) / 41 : q(5)) + this.flash * 5; const w = innerWidth, h = innerHeight, k = this.view = lerp(this.view ?? 0, this.shown ? 1 : 0, 1 - Math.exp(-dt * 4)); if (k > .003) port ? c.setViewOffset(w, h, 0, h * .17 * k, w, h) : c.setViewOffset(w, h, w * (w < 1000 ? .22 : .17) * k, 0, w, h); else if (c.view) c.clearViewOffset(); c.updateProjectionMatrix();
  }
}
