// Driver brains: every driver keeps looking around, predicts where things will be, and picks the safest way out.
import { clamp, lerp } from './world.js';

const T = 2.4, DT = .15, N = Math.round(T / DT);
/* how each kind of vehicle can move: sideways grip (m/s2), top sideways speed, braking */
const HANDLING = { LORRY: [4.4, 3.2, 6.8], BUS: [4.4, 3.2, 6.8], VAN: [7.6, 5.4, 8.6], PICKUP: [8.4, 6, 8.8], SUV: [9, 6.2, 9] }, CAR = [10.5, 7, 9.6];
export const handling = c => HANDLING[c.type] || CAR;
export const edge = c => 10.7 - c.hw - .22;   // as far over as this vehicle can go without touching the barrier

/* everyone has their own reactions, nerve and use of the mirrors */
export function temper(c) { const r = Math.random(); c.react = lerp(.05, .16, r) + (c.m > 3 ? .04 : 0); c.sharp = lerp(1, .84, r); c.mirror = Math.random() < .88; c.look = Math.random() * .1; c.lv = 0; c.ev = null; c.seen = 0; c.lean = 0; c.calm = 0; c.held = 0; }

/* gather everything that could hurt this driver, in road coordinates */
export function threats(c, all) {
  const out = [];
  for (const o of all) {
    if (o.ref === c) continue; const ds = o.s - c.s, a = Math.abs(ds); if (a > 95 || Math.abs(o.d - c.d) > 24 && !c.cross) continue;
    const rel = o.vs - (c.cross ? 0 : c.dir * c.v), closing = -ds * rel; if (a > 14 && closing <= 0 && !c.cross) continue;
    if (a > 14 && a / Math.max(.1, Math.abs(rel)) > T + .8 && !c.cross) continue; out.push(o);
  }
  return out;
}
/* drive one imagined plan forwards; returns how bad it gets */
const R = { cost: 0, t: 9, who: null };
function imagine(c, th, td, acc) {
  const [A, V, B] = handling(c), dir = c.dir; let s = c.s, d = c.d, v = c.v, lv = c.lv, soft = 0; R.t = 9; R.who = null; const cd = c.cd;
  for (let i = 1; i <= N; i++) {
    const t = i * DT; v = clamp(v + acc * DT, 0, Math.max(c.v, c.v0 * 1.35));
    if (c.cross) d += cd * v * DT; else { lv = sideways(lv, td - d, v, A * c.sharp, V, DT); d += lv * DT; s += dir * v * DT; }
    const hl = c.cross ? c.hw : c.hl, hw = c.cross ? c.hl : c.hw;
    for (const o of th) {
      if (v < .5 && Math.abs(o.vs) + Math.abs(o.vd) < .5) continue; const os = o.s + o.vs * t, q = Math.min(t, o.hold), od = clamp(o.d + o.vd * q, -o.lim, o.lim), gs = Math.abs(os - s) - hl - o.hl; if (gs > 2) continue; const gd = Math.abs(od - d) - hw - o.hw - o.fuzz * t;
      if (gs < .5 && gd < .14 && o.w < .2) soft += 14; else if (gs < .5 && gd < .14) { const hit = Math.abs(o.vs - (c.cross ? 0 : dir * v)) + Math.abs(o.vd - lv) * .6 + 3; R.t = t; R.who = o; R.cost = (900 + hit * hit * 1.6 * (1 - Math.min(.7, Math.max(0, -gd) < .4 ? .4 : 0))) * o.w * (1.55 - t / T) + soft; return R; }
      if (gd < .75) soft += (.75 - Math.max(0, gd)) * (2 - Math.max(0, gs)) * 2.2 * o.w;
    }
  }
  R.cost = soft; return R;
}
export function sideways(lv, e, v, A, V, dt) {   // steer towards a line the way a car can: limited grip, no moving sideways when parked
  const top = Math.min(V, v * lerp(.52, .34, clamp(v / 9, 0, 1))), want = Math.sign(e) * Math.min(top, Math.sqrt(1.5 * A * Math.abs(e)), Math.abs(e) * 5);
  return clamp(lv + clamp(want - lv, -A * dt, A * dt), -top, top);
}
/* look, think, choose. Sets c.ev = { d, a, hard } while dodging and clears it once it is safe */
export function think(c, all, lane, world) {
  const th = threats(c, all).filter(o => {   // ordinary queueing is not an emergency
    const [g, r, side] = c.cross ? [(o.d - c.d) * c.cd - c.hl - o.hw, c.v - o.vd * c.cd, 0] : [(o.s - c.s) * c.dir - c.hl - o.hl, c.v - o.vs * c.dir, Math.abs(o.vd)];
    if (g < -.3 && o.ref.dir && !o.ref.wreck && (o.ref.cross ? c.cross && o.ref.cd === c.cd && Math.abs(o.s - c.s) < 1 : !c.cross && o.ref.dir === c.dir && side < .6)) { const b = -g - 2 * (c.hl + (c.cross ? o.hw : o.hl)); if (b > .2) return r < 0 && r * r / (2 * b) > 7.5; }   // the driver behind is braking too
    if (g < -.3 || side > .6 || r > c.v + .5) return true; return r > 0 && r * r / (2 * Math.max(.4, g)) > (c.ev ? 3.6 : 5); });
  if (!th.length) { settle(c, 1); return; }
  const [, , B] = handling(c), base = { ...imagine(c, th, c.ev ? c.ev.d : lane, c.ev ? c.ev.a : c.a) }, danger = base.t < 9, who = base.who;
  if (!danger) { if (c.ev) { const back = imagine(c, th, lane, Math.min(0, c.a)); settle(c, back.t > 8 && back.cost < base.cost + 2.5 ? 1 : 0); } else settle(c, 1); return; }
  // things coming up from behind are only seen in the mirrors, and later
  if (who && !c.cross) { const behind = (who.s - c.s) * c.dir < -c.hl, late = behind ? (c.mirror ? 1.35 : .5) : 2.4; if (base.t > late && !c.ev) return; }
  if (!c.seen) { c.seen = c.react; return; } if (c.seen > .02 && !c.ev) return;   // reaction time
  let best = null, bc = 1e9; const E = edge(c), side = world.side * c.dir;   // side: +1 if this driver's own half is d < 0
  const accs = c.cross ? [-B, c.a, 3.2] : [0, -B, -B * .5, 1.8];
  if (c.cross) { for (const a of accs) { const q = imagine(c, th, 0, a), k = q.cost + Math.abs(a) * .5; if (k < bc) { bc = k; best = { d: 0, a }; } } }
  else for (let i = 0; i < 16; i++) {
    const d = i === 0 ? c.d : i === 1 ? lane : -E + 2 * E * (i - 2) / 13, over = Math.max(0, d * side + c.hw * .6);
    for (const a of accs) {
      const q = imagine(c, th, d, a); let k = q.cost + Math.abs(d - lane) * 2.4 + Math.abs(d - c.d) * 1.6 + (a < 0 ? -a * 1.1 : a * 3) + (over > 0 ? 26 + over * 12 : 0) + Math.max(0, Math.abs(d) - E + .5) * 8;
      if (c.ev) k += Math.min(14, Math.abs(d - c.ev.d) * 4) + Math.abs(a - c.ev.a) * .5; else if (Math.sign(d - c.d) === -Math.sign(c.lv) && Math.abs(c.lv) > 1) k += 8;
      if (k < bc) { bc = k; best = { d, a }; }
    }
  }
  const fresh = !c.ev; c.ev = { ...best, who: who && who.ref, t: base.t }; c.calm = 0; if (fresh) world.alarm(c, who, base.t);
}
function settle(c, ok) { if (!ok) { c.calm = 0; return; } if (c.ev) { if (++c.calm > 3) { c.ev = null; c.seen = 0; c.calm = 0; } } else c.seen = 0; }
/* a careful driver edges away from somebody drifting at them before it becomes a problem */
export function shy(c, lane, P, vd) { const g = (P.s - c.s) * c.dir, side = Math.sign(P.d - lane); if (g < 4 || g > 62 || Math.abs(P.d - lane) > 5.4) return lane; const near = clamp((5.4 - Math.abs(P.d - lane)) / 2 + Math.max(0, -vd * side) * .25, 0, 1); return clamp(lane - side * near * Math.min(.75, Math.max(.4, 2.3 - c.hw)), -edge(c), edge(c)); }
/* boxed in by something that will not move: find a way round it, own side first */
export function squeeze(c, all, lane, world) {
  const [, , B] = handling(c), E = edge(c), side = world.side * c.dir; let best = null, bc = 60;
  for (let d = -E; d <= E + .01; d += E / 12) {
    let ok = true; for (const o of all) { if (o.ref === c || o.w < .2) continue; const q = (o.s - c.s) * c.dir, still = Math.abs(o.vs) < 1; if (still ? q > -c.hl - o.hl && q < 26 && Math.abs(o.d - d) < c.hw + o.hw + .22 : q > -40 && q < 75 && Math.abs(o.d - d) < c.hw + o.hw + .5 && (o.vs * c.dir < 0 || q < 14)) { ok = false; break; } }
    if (!ok) continue; const k = Math.abs(d - c.d) + Math.abs(d - lane) * .6 + Math.max(0, d * side + c.hw) * 9; if (k < bc) { bc = k; best = d; }
  } return best;
}
