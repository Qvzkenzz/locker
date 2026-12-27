// Crash simulation. Rigid bodies with plastic crumple zones, solved 240 times a second.
// Space: x = across the road, y = up from the road surface, z = -distance down the hill. The road is flat here; slope and bends arrive as forces.
const NX = 4, NY = 4, NZ = 9, NN = NX * NY * NZ, id = (i, j, k) => i + NX * (j + NY * k);
const cl = (v, a, b) => v < a ? a : v > b ? b : v, G = 13;

/* ---------- shapes ---------- */
/* a car hull: a 4x4x9 lattice of points fitted to the real mesh, so bonnets, cabins and boots collide where you see them */
export function carShape(pos, o) {
  const { hl, hw, h, wheels, y0 = .2 } = o, dz = 2 * hl / (NZ - 1), T = new Float32Array(NZ), Wd = new Float32Array(NY * NZ).fill(0), rest = new Float32Array(NN * 3), n = pos.length / 3;
  for (let k = 0; k < NZ; k++) { const z = -hl + k * dz; let t = .5; for (let i = 0; i < n; i++) if (Math.abs(pos[i * 3 + 2] - z) < dz * .55 && Math.abs(pos[i * 3]) < hw) t = Math.max(t, pos[i * 3 + 1]); T[k] = Math.min(t, h); }
  for (let k = 0; k < NZ; k++) { const z = -hl + k * dz; for (let j = 0; j < NY; j++) { const y = y0 + (T[k] - y0) * j / (NY - 1); let w = 0; for (let i = 0; i < n; i++) if (Math.abs(pos[i * 3 + 2] - z) < dz * .75 && pos[i * 3 + 1] > y - .14 && pos[i * 3 + 1] < y + .45) w = Math.max(w, Math.abs(pos[i * 3])); Wd[j + NY * k] = cl(w, hw * .55, hw); for (let i = 0; i < NX; i++) rest.set([(-1 + 2 * i / (NX - 1)) * Wd[j + NY * k], y, z], id(i, j, k) * 3); } }
  const outer = []; for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) if (i === 0 || j === 0 || k === 0 || i === NX - 1 || j === NY - 1 || k === NZ - 1) outer.push(id(i, j, k));
  return { kind: 'car', hl, hw, h, y0, T, Wd, rest, outer, dz, wheels, r: Math.hypot(hl, hw, h * .5) + .1, com: o.com || .64, F: o.F || 185, soft: o.soft || 1 };
}
export function boxShape(hw, h, hl, com) { const pts = []; for (const x of [-1, 0, 1]) for (const y of [0, .5, 1]) for (const z of [-1, 0, 1]) if (x || z || y !== .5) pts.push(x * hw, y * h, z * hl); return { kind: 'box', hw, h, hl, pts: Float32Array.from(pts), r: Math.hypot(hw, h / 2, hl), com: com ?? h / 2, soft: 0 }; }
export function ballShape(r) { const pts = []; for (let i = 0; i < 26; i++) { const y = 1 - 2 * (i + .5) / 26, q = Math.sqrt(1 - y * y), a = i * 2.39996; pts.push(Math.cos(a) * q * r, y * r + r, Math.sin(a) * q * r); } return { kind: 'ball', rad: r, hw: r, hl: r, h: 2 * r, pts: Float32Array.from(pts), r, com: r, soft: 0 }; }

/* where a height profile sits at a given z */
const topAt = (S, z) => { const f = cl((z + S.hl) / S.dz, 0, NZ - 1.001), k = f | 0; return S.T[k] + (S.T[k + 1] - S.T[k]) * (f - k); };
const wideAt = (S, y, z) => { const f = cl((z + S.hl) / S.dz, 0, NZ - 1.001), k = f | 0, t = f - k, g = cl((y - S.y0) / (topAt(S, z) - S.y0), 0, .999) * (NY - 1), j = g | 0, u = g - j, W = S.Wd, a = W[j + NY * k] + (W[j + 1 + NY * k] - W[j + NY * k]) * u, b = W[j + NY * (k + 1)] + (W[j + 1 + NY * (k + 1)] - W[j + NY * (k + 1)]) * u; return a + (b - a) * t; };
/* displacement of the lattice at any point of the car */
export function bend(S, D, x, y, z, out) {
  const fz = cl((z + S.hl) / S.dz, 0, NZ - 1.001), k = fz | 0, tz = fz - k, fy = cl((y - S.y0) / (topAt(S, z) - S.y0), 0, .9999) * (NY - 1), j = fy | 0, ty = fy - j, fx = cl((x / S.hw + 1) / 2, 0, .9999) * (NX - 1), i = fx | 0, tx = fx - i; let a = 0, b = 0, c = 0;
  for (let q = 0; q < 8; q++) { const w = (q & 1 ? tx : 1 - tx) * (q & 2 ? ty : 1 - ty) * (q & 4 ? tz : 1 - tz); if (!w) continue; const o = id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2)) * 3; a += D[o] * w; b += D[o + 1] * w; c += D[o + 2] * w; }
  out[0] = a; out[1] = b; out[2] = c; return out;
}

/* ---------- bodies ---------- */
let uid = 0;
export class Body {
  constructor(shape, m, o = {}) {
    this.id = ++uid; this.shape = shape; this.m = m; this.im = 1 / m; const a = shape.hw * 2, b = shape.h, c = shape.hl * 2, k = m / 12 * (shape.kind === 'car' ? .92 : 1);
    this.ii = [1 / (k * (b * b + c * c)), 1 / (k * (a * a + c * c)), 1 / (k * (a * a + b * b) * (shape.kind === 'car' ? 1.25 : 1))];
    this.p = [0, shape.com, 0]; this.q = [0, 0, 0, 1]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.R = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]); this.J = new Float64Array(9);
    this.D = shape.kind === 'car' ? new Float32Array(NN * 3) : null; this.crushed = 0; this.dirty = false; this.dyn = false; this.active = false; this.quiet = 0; this.asleep = false; this.on = [1, 1, 1, 1]; this.air = 0; this.load = 0; this.since = 9; this.ghost = 0; this.ctl = null; this.steer = 0; this.lock = 1; this.mu = .93; this.kind = shape.kind; Object.assign(this, o); this.turn();
  }
  setPose(x, up, z, yaw) { const c = this.shape.com; this.p[0] = x; this.p[1] = up + c; this.p[2] = z; this.q[0] = this.q[2] = 0; this.q[1] = Math.sin(-yaw / 2); this.q[3] = Math.cos(yaw / 2); this.turn(); }
  turn() {
    const [x, y, z, w] = this.q, R = this.R; R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - z * w); R[2] = 2 * (x * z + y * w); R[3] = 2 * (x * y + z * w); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - x * w); R[6] = 2 * (x * z - y * w); R[7] = 2 * (y * z + x * w); R[8] = 1 - 2 * (x * x + y * y);
    const [a, b, c] = this.ii, J = this.J; for (let i = 0; i < 3; i++) for (let j = i; j < 3; j++) J[i * 3 + j] = J[j * 3 + i] = R[i * 3] * a * R[j * 3] + R[i * 3 + 1] * b * R[j * 3 + 1] + R[i * 3 + 2] * c * R[j * 3 + 2];
  }
  world(x, y, z, o) { const R = this.R, p = this.p; y -= this.shape.com; o[0] = p[0] + R[0] * x + R[1] * y + R[2] * z; o[1] = p[1] + R[3] * x + R[4] * y + R[5] * z; o[2] = p[2] + R[6] * x + R[7] * y + R[8] * z; return o; }
  local(x, y, z, o) { const R = this.R, p = this.p; x -= p[0]; y -= p[1]; z -= p[2]; o[0] = R[0] * x + R[3] * y + R[6] * z; o[1] = R[1] * x + R[4] * y + R[7] * z + this.shape.com; o[2] = R[2] * x + R[5] * y + R[8] * z; return o; }
  velAt(x, y, z, o) { const p = this.p, w = this.w, v = this.v; x -= p[0]; y -= p[1]; z -= p[2]; o[0] = v[0] + w[1] * z - w[2] * y; o[1] = v[1] + w[2] * x - w[0] * z; o[2] = v[2] + w[0] * y - w[1] * x; return o; }
  push(x, y, z, jx, jy, jz) { const p = this.p, J = this.J, v = this.v, w = this.w, im = this.im; v[0] += jx * im; v[1] += jy * im; v[2] += jz * im; x -= p[0]; y -= p[1]; z -= p[2]; const a = y * jz - z * jy, b = z * jx - x * jz, c = x * jy - y * jx; w[0] += J[0] * a + J[1] * b + J[2] * c; w[1] += J[3] * a + J[4] * b + J[5] * c; w[2] += J[6] * a + J[7] * b + J[8] * c; }
  get yaw() { return Math.atan2(-this.R[2], this.R[8]); }
  get up() { return this.R[4]; }
  get speed() { return Math.hypot(this.v[0], this.v[1], this.v[2]); }
  spin() { return Math.hypot(this.w[0], this.w[1], this.w[2]); }
  heal(k) { if (this.D) { for (let i = 0; i < this.D.length; i++) this.D[i] *= k; this.crushed *= k; this.dirty = true; } }
}
const effm = (b, rx, ry, rz, n) => { if (!b.im || !b.dyn) return 0; const J = b.J, a = ry * n[2] - rz * n[1], c = rz * n[0] - rx * n[2], d = rx * n[1] - ry * n[0]; return b.im + a * (J[0] * a + J[1] * c + J[2] * d) + c * (J[3] * a + J[4] * c + J[5] * d) + d * (J[6] * a + J[7] * c + J[8] * d); };

/* ---------- crumpling: metal pushed in stays in, and gets harder to push the further it goes ---------- */
const crushMax = (S, z, d) => { const e = Math.abs(z) / S.hl, c = S.hl > 3.5 ? .8 : 1; return (Math.abs(d[2]) > .6 ? .5 + .62 * e : Math.abs(d[1]) > .6 ? .46 : .5) * c; };
function crush(b, x, y, z, d, amt, rad) {
  const S = b.shape, D = b.D, R = S.rest, r2 = rad * rad; let mx = 0;
  for (let n = 0; n < NN; n++) { const o = n * 3, a = R[o] - x, c = (R[o + 1] - y) * .8, e = R[o + 2] - z, q = a * a + c * c + e * e; if (q > r2) continue; const w = (1 - q / r2) ** 2 * amt, m = crushMax(S, R[o + 2], d); D[o] += d[0] * w; D[o + 1] += d[1] * w * .8; D[o + 2] += d[2] * w; const L = Math.hypot(D[o], D[o + 1], D[o + 2]); if (L > m) { const f = m / L; D[o] *= f; D[o + 1] *= f; D[o + 2] *= f; } if (R[o + 1] + D[o + 1] < .13) D[o + 1] = .13 - R[o + 1]; mx = Math.max(mx, L); }
  // folded metal cannot pass through itself: push the next section back like a concertina
  const gap = S.dz * .24; if (Math.abs(d[2]) > .3) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { for (let k = 1; k < NZ - 2; k++) { const a = id(i, j, k - 1) * 3 + 2, c = id(i, j, k) * 3 + 2, q = R[a] + D[a] + gap - (R[c] + D[c]); if (q > 0) D[c] += q; } for (let k = NZ - 2; k > 1; k--) { const a = id(i, j, k + 1) * 3 + 2, c = id(i, j, k) * 3 + 2, q = R[c] + D[c] + gap - (R[a] + D[a]); if (q > 0) D[c] -= q; } }
  b.crushed = Math.max(b.crushed, Math.min(mx, 1.2)); b.dirty = true;
}
export const crushAt = (b, x, y, z) => { if (!b.D) return 0; bend(b.shape, b.D, x, y, z, t0); return Math.hypot(t0[0], t0[1], t0[2]); };

/* is point p (in b's own space) inside b? returns depth and the face it came through, judged by its motion */
const t0 = [0, 0, 0], t1 = [0, 0, 0], t2 = [0, 0, 0], hit = { d: 0, n: [0, 0, 0], l: [0, 0, 0] };
function inside(b, p, vr) {
  const S = b.shape;
  if (S.kind === 'ball') { const x = p[0], y = p[1] - S.rad, z = p[2], L = Math.hypot(x, y, z); if (L >= S.rad) return false; const q = L || 1; hit.d = S.rad - L; hit.n[0] = x / q; hit.n[1] = L ? y / q : 1; hit.n[2] = z / q; hit.l[0] = x; hit.l[1] = p[1]; hit.l[2] = z; return true; }
  let [x, y, z] = p, top, w, zf, zb; if (y < -.05 || y > S.h + .6 || Math.abs(x) > S.hw + .6 || Math.abs(z) > S.hl + .6) return false;
  if (S.kind === 'car') {
    // each side of the car is a surface that has been pushed in by its own amount, so a crumpled car collides exactly where the metal now is
    if (y < S.y0 - .12) return false; const bent = b.crushed > .01, zc = cl(z, -S.hl, S.hl), D = b.D; top = topAt(S, zc); if (!bent && (Math.abs(z) >= S.hl || y >= top)) return false; w = wideAt(S, Math.min(y, top), zc);
    zf = -S.hl; zb = S.hl; const f = cl((z + S.hl) / S.dz, 0, NZ - 1.001), yy = Math.min(y, top - .01); for (let k = f | 0; k >= 0; k--) if (S.T[k] < yy) { zf = -S.hl + (k + (yy - S.T[k]) / Math.max(.001, S.T[k + 1] - S.T[k])) * S.dz; break; } for (let k = (f | 0) + 1; k < NZ; k++) if (S.T[k] < yy) { zb = -S.hl + (k - (yy - S.T[k]) / Math.max(.001, S.T[k - 1] - S.T[k])) * S.dz; break; }
    let xr = w, xl = -w, Zf = zf, Zb = zb, tp = top; if (bent) { xr += bend(S, D, w, yy, zc, t1)[0]; xl += bend(S, D, -w, yy, zc, t1)[0]; Zf += bend(S, D, x, yy, zf, t1)[2]; Zb += bend(S, D, x, yy, zb, t1)[2]; tp += bend(S, D, x, top, zc, t1)[1]; }
    if (x >= xr || x <= xl || z <= Zf || z >= Zb || y >= tp) return false;
    let best = 1e9; const N = hit.n, l = hit.l, into = (nx, ny, nz) => Math.max(-(vr[0] * nx + vr[1] * ny + vr[2] * nz), .4), put = (d, pen, nx, ny, nz, lx, ly, lz) => { const q = d * pen / into(nx, ny, nz); if (q < best) { best = q; hit.d = d; N[0] = nx; N[1] = ny; N[2] = nz; l[0] = lx; l[1] = ly; l[2] = lz; } };
    put(xr - x, 1, 1, 0, 0, w, yy, zc); put(x - xl, 1, -1, 0, 0, -w, yy, zc); put(z - Zf, 1, 0, 0, -1, x, yy, zf); put(Zb - z, 1, 0, 0, 1, x, yy, zb); put(tp - y, 1.8, 0, 1, 0, x, top, zc); return true;
  } else { if (Math.abs(x) >= S.hw || y <= 0 || y >= S.h || Math.abs(z) >= S.hl) return false; top = S.h; w = S.hw; zf = -S.hl; zb = S.hl; }
  let best = 1e9; const N = hit.n, tryF = (d, nx, ny, nz, pen) => { d = Math.max(d, 0); const into = -(vr[0] * nx + vr[1] * ny + vr[2] * nz), t = d * pen / Math.max(into, .4); if (t < best) { best = t; hit.d = d; N[0] = nx; N[1] = ny; N[2] = nz; } };
  tryF(w - x, 1, 0, 0, 1); tryF(w + x, -1, 0, 0, 1); tryF(z - zf, 0, 0, -1, 1); tryF(zb - z, 0, 0, 1, 1); tryF(top - y, 0, 1, 0, 1.7); hit.l[0] = x; hit.l[1] = y; hit.l[2] = z; return true;
}

/* ---------- the simulation ---------- */
export class Crash {
  /* env: ground(x,z) height, rail(z) is there a barrier here, slope(z), bend(z), crest(z), wake(body, other) may this body go loose */
  constructor(env) { this.env = env; this.bodies = []; this.c = []; this.n = 0; this.events = []; this.steps = 0; }
  add(b) { this.bodies.push(b); return b; }
  remove(b) { const i = this.bodies.indexOf(b); if (i >= 0) this.bodies.splice(i, 1); }
  contact() { return this.c[this.n] ||= { a: null, b: null, p: [0, 0, 0], n: [0, 0, 0], t: [0, 0, 0], s: [0, 0, 0], ra: [0, 0, 0], rb: [0, 0, 0], la: [0, 0, 0], lb: [0, 0, 0] }; }
  step(dt) {
    this.events.length = 0; if (!(dt > 0)) return; const B = this.bodies, n = Math.max(1, Math.ceil(dt * 240 - 1e-6)), h = dt / n, pairs = [];
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const a = B[i], b = B[j]; if (!(a.dyn || b.dyn || a.active || b.active) || a.solo || b.solo || a.ghost > 0 && b.active || b.ghost > 0 && a.active) continue; if (a.asleep && b.asleep) continue; const r = a.shape.r + b.shape.r + .3 + Math.hypot(a.v[0] - b.v[0], a.v[2] - b.v[2]) * dt; if ((a.p[0] - b.p[0]) ** 2 + (a.p[2] - b.p[2]) ** 2 < r * r) pairs.push(a, b); }
    for (const b of B) { b.dv = 0; if (b.ghost > 0) b.ghost -= dt; }
    for (let i = 0; i < n; i++) this.sub(h, pairs);
    for (const b of B) if (b.dyn) { if (b.speed < .22 && b.spin() < .25) b.quiet += dt; else b.quiet = 0; if (b.quiet > .7 && !b.ctl) { b.asleep = true; b.v.fill(0); b.w.fill(0); } }
  }
  sub(h, pairs) {
    const B = this.bodies, E = this.env; this.n = 0; this.steps++;
    for (const b of B) { if (!b.dyn || b.asleep) continue; if (!isFinite(b.p[0] + b.p[1] + b.p[2] + b.v[0] + b.v[1] + b.v[2] + b.w[0] + b.w[1] + b.w[2])) { b.v.fill(0); b.w.fill(0); if (b.ok) { b.p = b.ok.p.slice(); b.q = b.ok.q.slice(); b.turn(); } } b.since += h; const v = b.v, z = b.p[2], vs = -v[2]; v[1] += (-G + cl(vs * vs * E.crest(z), -20, 9)) * h; v[2] -= 9.8 * E.slope(z) * h; v[0] -= E.bend(z) * vs * vs * h; const d = 1 - .28 * h; b.w[0] *= d; b.w[1] *= d; b.w[2] *= d; b.ctl && b.ctl(b, h); if (b.shape.wheels) this.tyres(b, h); }
    for (let i = 0; i < pairs.length; i += 2) this.pair(pairs[i], pairs[i + 1]);
    for (const b of B) if (b.dyn && !b.asleep) this.land(b);
    this.solve(h);
    for (const b of B) {
      const v = b.v, w = b.w, p = b.p; if (!b.dyn) { if (!b.asleep) { p[0] += v[0] * h; p[1] += v[1] * h; p[2] += v[2] * h; } continue; } if (b.asleep) continue;
      const L = Math.hypot(v[0], v[1], v[2]), Q = Math.hypot(w[0], w[1], w[2]); if (!(L < 1e4 && Q < 1e4)) { v.fill(0); w.fill(0); if (b.ok) { b.p = b.ok.p.slice(); b.q = b.ok.q.slice(); } b.turn(); continue; } if (L > 75) for (let i = 0; i < 3; i++) v[i] *= 75 / L; if (Q > 13) for (let i = 0; i < 3; i++) w[i] *= 13 / Q;
      p[0] += v[0] * h; p[1] += v[1] * h; p[2] += v[2] * h; const q = b.q, wx = w[0] * h / 2, wy = (w[1] + E.bend(p[2]) * -v[2]) * h / 2, wz = w[2] * h / 2, [x, y, z, s] = q; q[0] += wx * s + wy * z - wz * y; q[1] += wy * s + wz * x - wx * z; q[2] += wz * s + wx * y - wy * x; q[3] += -wx * x - wy * y - wz * z; const l = 1 / Math.hypot(q[0], q[1], q[2], q[3]); q[0] *= l; q[1] *= l; q[2] *= l; q[3] *= l; b.turn();
      const g = E.ground(p[0], p[2]) + .12; if (p[1] < g) { p[1] = g; if (v[1] < 0) v[1] = 0; } const lim = 12.6; if (Math.abs(p[0]) > lim) { p[0] = Math.sign(p[0]) * lim; if (v[0] * p[0] > 0) v[0] *= -.2; }
      if (!(this.steps & 63)) b.ok = { p: p.slice(), q: q.slice() };
    }
  }
  /* four sprung wheels; a wrecked car's are locked, the player's still steer and roll */
  tyres(b, h) {
    const W = b.shape.wheels, m4 = b.m / W.length, k = m4 * G / .05, c = 1.1 * Math.sqrt(k * m4); b.load = 0; if (b.R[4] < .3) return;
    for (let i = 0; i < W.length; i++) { if (!b.on[i]) continue; const w = W[i]; b.world(w[0], -.05, w[1], t0); const g = this.env.ground(t0[0], t0[2]), d = g - t0[1]; if (d <= 0 || d > .6) continue; b.velAt(t0[0], t0[1], t0[2], t1); const F = cl(k * Math.min(d, .16) + (d > .16 ? k * 3 * (d - .16) : 0) - c * t1[1], 0, m4 * G * 7); b.load++; b.push(t0[0], t0[1], t0[2], 0, F * h, 0);
      const a = w[1] < 0 ? b.steer * .3 : 0, ca = Math.cos(a), sa = Math.sin(a), R = b.R; let fx = -R[2] * ca + R[0] * sa, fz = -R[8] * ca + R[6] * sa; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l; const vf = t1[0] * fx + t1[2] * fz, vl = -t1[0] * fz + t1[2] * fx, N = F * h * b.mu; let jl = -vl * m4 * .85, jf = -vf * m4 * .85 * b.lock; jf = cl(jf, -N * .75 * Math.max(b.lock, .03), N * .75 * Math.max(b.lock, .03)); const q = Math.hypot(jl, jf); if (q > N) { jl *= N / q; jf *= N / q; } b.push(t0[0], t0[1], t0[2], fx * jf - fz * jl, 0, fz * jf + fx * jl); b.slip = Math.max(b.slip * .9 || 0, Math.abs(vl) + Math.abs(vf) * b.lock); }
  }
  pair(a, b) {
    if (a.asleep && b.asleep) return; const n0 = this.n; this.poke(a, b); this.poke(b, a); if (this.n - n0 > 1) this.agree(a, b, n0); const k = this.n - n0; if (!k) return; let fast = 0; for (let i = n0; i < this.n; i++) fast = Math.max(fast, this.c[i].app);
    if (!a.dyn && !a.asleep) this.env.wake(a, b, fast); if (!b.dyn && !b.asleep) this.env.wake(b, a, fast); if (a.asleep && fast > .3) { a.asleep = false; a.quiet = 0; } if (b.asleep && fast > .3) { b.asleep = false; b.quiet = 0; }
    if (!a.dyn && !b.dyn) { this.n = n0; return; } if (k > 26) { const s = this.c.slice(n0, this.n).sort((x, y) => y.d - x.d); for (let i = 0; i < k; i++) this.c[n0 + i] = s[i]; this.n = n0 + 26; }
    if (fast > 1.4) { if (a.dyn) a.since = 0; if (b.dyn) b.since = 0; } const N = Math.max(8, this.n - n0); for (let i = n0; i < this.n; i++) this.c[i].N = N;
  }
  /* two cars wedged into each other can be told to go both ways at once, which locks them together: keep only the contacts that push them apart the same way */
  agree(a, b, n0) {
    const C = this.c, M = [0, 0, 0]; for (let i = n0; i < this.n; i++) { const c = C[i], s = (c.a === a ? 1 : -1) * (c.d + .02); M[0] += c.n[0] * s; M[1] += c.n[1] * s; M[2] += c.n[2] * s; }
    const dx = a.p[0] - b.p[0], dz = a.p[2] - b.p[2], q = .05 / (Math.hypot(dx, dz) || 1); M[0] += dx * q; M[2] += dz * q; let n = n0;
    for (let i = n0; i < this.n; i++) { const c = C[i], s = c.a === a ? 1 : -1; if ((c.n[0] * M[0] + c.n[1] * M[1] + c.n[2] * M[2]) * s < 0) continue; if (i !== n) { C[i] = C[n]; C[n] = c; } n++; } this.n = n;
  }
  /* points of a that are inside b */
  poke(a, b) {
    const S = a.shape, car = S.kind === 'car', P = car ? S.rest : S.pts, L = car ? S.outer : null, n = L ? L.length : P.length / 3, r = b.shape.r + .05;
    for (let q = 0; q < n; q++) {
      const o = (L ? L[q] : q) * 3; let x = P[o], y = P[o + 1], z = P[o + 2]; if (car) { x += a.D[o]; y += a.D[o + 1]; z += a.D[o + 2]; } a.world(x, y, z, t0); const X = t0[0], Y = t0[1], Z = t0[2]; if ((X - b.p[0]) ** 2 + (Y - b.p[1]) ** 2 + (Z - b.p[2]) ** 2 > r * r) continue;
      b.local(X, Y, Z, t0); a.velAt(X, Y, Z, t2); b.velAt(X, Y, Z, t1); const R = b.R, u = t2[0] - t1[0], v = t2[1] - t1[1], w = t2[2] - t1[2], vr = [R[0] * u + R[3] * v + R[6] * w, R[1] * u + R[4] * v + R[7] * w, R[2] * u + R[5] * v + R[8] * w]; if (!inside(b, t0, vr)) continue;
      const N = hit.n, c = this.contact(); this.n++; c.a = a; c.b = b; c.p[0] = X; c.p[1] = Y; c.p[2] = Z; c.n[0] = R[0] * N[0] + R[1] * N[1] + R[2] * N[2]; c.n[1] = R[3] * N[0] + R[4] * N[1] + R[5] * N[2]; c.n[2] = R[6] * N[0] + R[7] * N[1] + R[8] * N[2]; c.d = Math.min(hit.d, .5); c.app = -(u * c.n[0] + v * c.n[1] + w * c.n[2]); c.la[0] = P[o]; c.la[1] = P[o + 1]; c.la[2] = P[o + 2]; c.lb[0] = hit.l[0]; c.lb[1] = hit.l[1]; c.lb[2] = hit.l[2]; c.type = 1; c.mu = .34; c.e = car && b.D ? .04 : .22;
    }
  }
  /* bodywork against the ground and the crash barriers */
  land(b) {
    const S = b.shape, car = S.kind === 'car', P = car ? S.rest : S.pts, L = car ? S.outer : null, n = L ? L.length : P.length / 3, E = this.env, n0 = this.n, low = b.p[1] - S.r < .4 || Math.abs(b.p[0]) > 10.95, rail = Math.abs(b.p[0]) + S.r > 10.85 && Math.abs(b.p[0]) < 11.05 && E.rail(b.p[2], b), side = Math.sign(b.p[0]); if (!low && !rail) return;
    const flat = car && b.R[4] > .93 && b.load >= 3 && b.crushed < .05;
    for (let q = 0; q < n; q++) {
      const o = (L ? L[q] : q) * 3; let x = P[o], y = P[o + 1], z = P[o + 2]; if (car) { x += b.D[o]; y += b.D[o + 1]; z += b.D[o + 2]; } b.world(x, y, z, t0); const X = t0[0], Y = t0[1], Z = t0[2]; let nx = 0, ny = 1, d = -1, type = 2;
      if (!flat) { const g = E.ground(X, Z); d = g - Y; if (d > 0 && Math.abs(X) > 9) { const e = (E.ground(X + .3, Z) - E.ground(X - .3, Z)) / .6, l = Math.hypot(1, e); nx = cl(-e, -.8, .8) / l; ny = Math.sqrt(1 - nx * nx); } }
      if (rail && X * side > 10.87 && Y < .82) { const dx = X * side - 10.87; if (dx > d) { d = dx; nx = -side; ny = 0; type = 3; } if (.82 - Y < dx * .5 && b.p[1] > 1.15) { d = .82 - Y; nx = 0; ny = 1; } }
      if (d <= 0) continue; const c = this.contact(); this.n++; b.velAt(X, Y, Z, t1); c.a = b; c.b = null; c.p[0] = X; c.p[1] = Y; c.p[2] = Z; c.n[0] = nx; c.n[1] = ny; c.n[2] = 0; c.d = Math.min(d, .4); c.app = -(t1[0] * nx + t1[1] * ny); c.la[0] = P[o]; c.la[1] = P[o + 1]; c.la[2] = P[o + 2]; c.type = type; c.mu = type === 3 ? .26 : b.fric || (car ? .6 : .6); c.e = car ? .12 : .34;
    }
    const k = this.n - n0; if (k > 14) { const s = this.c.slice(n0, this.n).sort((x, y) => y.d - x.d); for (let i = 0; i < k; i++) this.c[n0 + i] = s[i]; this.n = n0 + 14; } for (let i = n0; i < this.n; i++) { this.c[i].N = Math.max(6, this.n - n0); if (this.c[i].app > 2.5) b.since = 0; }
  }
  solve(h) {
    const C = this.c, n = this.n; if (!n) return;
    for (let i = 0; i < n; i++) {
      const c = C[i], { a, b, p, n: N } = c; for (let k = 0; k < 3; k++) { c.ra[k] = p[k] - a.p[k]; if (b) c.rb[k] = p[k] - b.p[k]; } const V = this.rel(c), vn = V[0] * N[0] + V[1] * N[1] + V[2] * N[2]; let tx = V[0] - vn * N[0], ty = V[1] - vn * N[1], tz = V[2] - vn * N[2], l = Math.hypot(tx, ty, tz); c.slide = l; if (l < 1e-4) { tx = N[1]; ty = -N[0]; tz = 0; l = Math.hypot(tx, ty) || (tx = 1, 1); } c.t[0] = tx / l; c.t[1] = ty / l; c.t[2] = tz / l; const t = c.t; c.s[0] = N[1] * t[2] - N[2] * t[1]; c.s[1] = N[2] * t[0] - N[0] * t[2]; c.s[2] = N[0] * t[1] - N[1] * t[0];
      const K = q => { const m = effm(a, c.ra[0], c.ra[1], c.ra[2], q) + (b ? effm(b, c.rb[0], c.rb[1], c.rb[2], q) : 0); return m > 1e-9 ? 1 / m : 0; }; c.mn = K(N); c.mt = K(c.t); c.ms = K(c.s); c.jn = c.jt = c.js = 0; c.goal = (vn < -1.6 ? -c.e * vn : 0) + cl((c.d - .012) * (c.type === 1 ? 14 : 26), 0, c.type === 1 ? 1.3 : 2.2);
      // the most this patch of metal can resist before it folds
      let F = 1e9; const lim = (q, L, sg) => { if (!q || !q.D || c.d < .002) return; const R = q.R, d = [sg * (R[0] * N[0] + R[3] * N[1] + R[6] * N[2]), sg * (R[1] * N[0] + R[4] * N[1] + R[7] * N[2]), sg * (R[2] * N[0] + R[5] * N[1] + R[8] * N[2])], u = crushAt(q, L[0], L[1], L[2]) / crushMax(q.shape, L[2], d), dir = Math.abs(d[2]) > .6 ? (Math.abs(L[2]) / q.shape.hl > .45 ? 1 : 2) : Math.abs(d[1]) > .6 ? .8 : .8; if (u < .97) F = Math.min(F, q.shape.F * dir * (1 + 5 * u * u * u) * h / c.N); };
      lim(a, c.la, 1); if (b) lim(b, c.lb, -1); c.F = F;
    }
    for (let it = 0; it < 9; it++) for (let i = 0; i < n; i++) {
      const c = C[i], N = c.n; let V = this.rel(c), j = (c.goal - (V[0] * N[0] + V[1] * N[1] + V[2] * N[2])) * c.mn; const o = c.jn; c.jn = cl(o + j, 0, c.F); j = c.jn - o; if (j) this.imp(c, N, j); if (c.jn <= 0 && !c.jt && !c.js) continue; const mx = c.mu * c.jn; V = this.rel(c); const ot = c.jt, os = c.js; let a = ot - (V[0] * c.t[0] + V[1] * c.t[1] + V[2] * c.t[2]) * c.mt, b = os - (V[0] * c.s[0] + V[1] * c.s[1] + V[2] * c.s[2]) * c.ms; const l = Math.hypot(a, b); if (l > mx) { a *= mx / l; b *= mx / l; } c.jt = a; c.js = b; if (a - ot) this.imp(c, c.t, a - ot); if (b - os) this.imp(c, c.s, b - os);
    }
    for (let i = 0; i < n; i++) {
      const c = C[i], { a, b, n: N } = c; let bent = 0; a.dv += c.jn * a.im; if (b) b.dv += c.jn * b.im;
      if (c.F < 1e8 && c.jn > c.F * .985) {
        const V = this.rel(c), vn = V[0] * N[0] + V[1] * N[1] + V[2] * N[2], q = cl(-vn * h + Math.min(c.d, .08) * .3, 0, .16); if (q > 1e-4) { bent = q; const sa = a.D ? a.shape.soft : 0, sb = b && b.D ? b.shape.soft : 0, T = sa + sb; if (sa) { const R = a.R; crush(a, c.la[0], c.la[1], c.la[2], [R[0] * N[0] + R[3] * N[1] + R[6] * N[2], R[1] * N[0] + R[4] * N[1] + R[7] * N[2], R[2] * N[0] + R[5] * N[1] + R[8] * N[2]], q * sa / T * .8, .62); } if (sb) { const R = b.R; crush(b, c.lb[0], c.lb[1], c.lb[2], [-(R[0] * N[0] + R[3] * N[1] + R[6] * N[2]), -(R[1] * N[0] + R[4] * N[1] + R[7] * N[2]), -(R[2] * N[0] + R[5] * N[1] + R[8] * N[2])], q * sb / T * .6, .72); } }
      }
      if (c.jn > .004 * (a.m > .3 ? 1 : .05)) this.note(c, bent);
    }
  }
  rel(c) { const o = t0, { a, b, ra, rb } = c, v = a.v, w = a.w; o[0] = v[0] + w[1] * ra[2] - w[2] * ra[1]; o[1] = v[1] + w[2] * ra[0] - w[0] * ra[2]; o[2] = v[2] + w[0] * ra[1] - w[1] * ra[0]; if (b) { const v = b.v, w = b.w; o[0] -= v[0] + w[1] * rb[2] - w[2] * rb[1]; o[1] -= v[1] + w[2] * rb[0] - w[0] * rb[2]; o[2] -= v[2] + w[0] * rb[1] - w[1] * rb[0]; } return o; }
  imp(c, n, j) { const p = c.p; if (c.a.dyn) c.a.push(p[0], p[1], p[2], n[0] * j, n[1] * j, n[2] * j); if (c.b && c.b.dyn) c.b.push(p[0], p[1], p[2], -n[0] * j, -n[1] * j, -n[2] * j); }
  /* gather what happened between each pair this frame, for damage, sparks and sound */
  note(c, bent) {
    let e = null; for (const q of this.events) if (q.a === c.a && q.b === c.b && q.type === c.type) { e = q; break; } if (!e) { e = { a: c.a, b: c.b, type: c.type, j: 0, p: [0, 0, 0], n: [0, 0, 0], slide: 0, app: 0, bent: 0, la: [0, 0, 0], lb: [0, 0, 0] }; this.events.push(e); }
    e.j += c.jn; for (let k = 0; k < 3; k++) { e.p[k] += c.p[k] * c.jn; e.n[k] += c.n[k] * c.jn; e.la[k] += c.la[k] * c.jn; e.lb[k] += c.lb[k] * c.jn; } e.slide = Math.max(e.slide, c.slide); e.app = Math.max(e.app, c.app); e.bent += bent;
  }
  blast(x, y, z, k, rad) { for (const b of this.bodies) { if (!b.dyn && !(b.m < .2)) { const d = Math.hypot(b.p[0] - x, b.p[2] - z); if (d < rad * .6) this.env.wake(b, null, 9); } if (!b.dyn) continue; const dx = b.p[0] - x, dy = b.p[1] - y + .6, dz = b.p[2] - z, d = Math.hypot(dx, dy, dz); if (d > rad || d < .01) continue; b.asleep = false; b.quiet = 0; const f = k * (1 - d / rad) / Math.pow(b.m, .8) * b.m; b.push(b.p[0] + (Math.random() - .5) * b.shape.hw, b.p[1] - .1, b.p[2] + (Math.random() - .5) * b.shape.hl * .7, dx / d * f, (Math.abs(dy / d) * .5 + .5) * f, dz / d * f); } }
}
export const LAT = { NX, NY, NZ, NN };
