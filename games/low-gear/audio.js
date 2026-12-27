// All sound is made here: a geared engine, passing traffic, layered crashes, weather and birds for each zone, and the soundtrack.
let ac, out, sfx, mus, amb, rev, tone_, buf = {}, E = {}, cars_ = [], AM = {}, step = 0, nextT = 0, lift = 0, zoneK = 0, birdT = 0, duck;
export const levels = { sound: .8, music: .5 };
const N = m => 440 * Math.pow(2, (m - 69) / 12), R = (a, b) => a + Math.random() * (b - a), now = () => ac.currentTime;
const gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; to && g.connect(to); return g; };
const filt = (type, f, q, to) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; to && b.connect(to); return b; };
const panner = (p, to) => { if (!ac.createStereoPanner) return gain(1, to); const n = ac.createStereoPanner(); n.pan.value = p; n.connect(to); return n; };
const osc = (t, f, to) => { const o = ac.createOscillator(); typeof t === 'string' ? o.type = t : o.setPeriodicWave(t); o.frequency.value = f; o.connect(to); return o; };
const set = (p, v, k = .05) => p.setTargetAtTime(v, now(), k);
/* gearbox: road speed -> gear and engine revs */
const GEARS = [0, 9, 18, 28, 39, 51, 78];
export function gearOf(v) { let g = 1; while (g < 6 && v > GEARS[g]) g++; const f = (v - GEARS[g - 1]) / (GEARS[g] - GEARS[g - 1]); return { gear: g, rpm: Math.min(1, (g === 1 ? .16 : .42) + f * (g === 1 ? .8 : .54)) }; }

/* pre-rendered one-shots: far richer than plain oscillators */
function render(sec, fn, ch = 1) { const r = ac.sampleRate, b = ac.createBuffer(ch, Math.ceil(sec * r), r); for (let c = 0; c < ch; c++) { const d = b.getChannelData(c); fn(d, r, c); let m = 1e-6; for (const x of d) m = Math.max(m, Math.abs(x)); for (let i = 0; i < d.length; i++) d[i] /= m; const e = Math.min(d.length, r * .01 | 0); for (let i = 0; i < e; i++) d[d.length - 1 - i] *= i / e; } return b; }
const partials = (d, r, list, from = 0) => { for (const [f, a, t, w = 0] of list) { const s = from * r | 0, p0 = Math.random() * 6; for (let i = s; i < d.length; i++) { const x = (i - s) / r, e = Math.exp(-x / t); if (e < .0008) break; d[i] += Math.sin(6.2832 * f * x * (1 - w * x) + p0) * a * e; } } };
function noiseHit(d, r, at, len, a, lp, hp = 0) { let y = 0, z = 0; const s = at * r | 0, n = len * r | 0, k = 1 - Math.exp(-6.2832 * lp / r), h = 1 - Math.exp(-6.2832 * Math.max(hp, 1) / r); for (let i = 0; i < n && s + i < d.length; i++) { y += k * ((Math.random() * 2 - 1) - y); z += h * (y - z); d[s + i] += (hp ? y - z : y) * a * Math.pow(1 - i / n, 2.4); } }
function build() {
  buf.noise = render(2.5, d => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }); buf.brown = render(3, d => { let y = 0; for (let i = 0; i < d.length; i++) { y = y * .985 + (Math.random() * 2 - 1) * .06; d[i] = y; } });
  buf.crash = [0, 1, 2].map(() => render(1.5, (d, r) => { noiseHit(d, r, 0, .06, 2.4, 9000); noiseHit(d, r, .004, .42, 1.7, 1500); for (let i = 0; i < 9; i++) noiseHit(d, r, R(.02, .4), R(.02, .08), R(.4, 1), R(1800, 6000), 500); partials(d, r, [[62, 1.5, .16, .9], [96, 1, .11, .6], ...Array.from({ length: 11 }, () => [R(210, 2300), R(.08, .32), R(.04, .3)])]); partials(d, r, Array.from({ length: 6 }, () => [R(700, 4200), R(.04, .11), R(.05, .3)]), R(.12, .3)); for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * 1.5); }));
  buf.glass = [0, 1].map(() => render(1.1, (d, r) => { noiseHit(d, r, 0, .05, 1.2, 12000, 3500); for (let i = 0; i < 26; i++) partials(d, r, [[R(2600, 8800), R(.08, .4), R(.015, .1)]], Math.pow(Math.random(), 1.6) * .7); }));
  buf.boom = render(3.2, (d, r) => { noiseHit(d, r, 0, .1, 2, 5000); noiseHit(d, r, 0, 3.1, 3, 170); noiseHit(d, r, .01, 1.4, 3, 900); partials(d, r, [[58, 1.1, .4, .28], [39, .7, .6]]); for (let i = 0; i < 16; i++) noiseHit(d, r, R(.1, 1.6), R(.02, .07), R(.1, .5), R(1500, 5000), 300); for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * 1.4); });
  buf.wood = render(.4, (d, r) => { noiseHit(d, r, 0, .05, 1, 3500); partials(d, r, [[190, 1, .05], [410, .7, .035], [890, .4, .02], [120, .9, .07]]); }); buf.hollow = render(.4, (d, r) => { noiseHit(d, r, 0, .03, .7, 2500); partials(d, r, [[150, 1, .08, 1], [330, .5, .05]]); });
  buf.hay = render(.5, (d, r) => { for (let i = 0; i < 24; i++) noiseHit(d, r, R(0, .24), R(.02, .06), R(.3, 1), R(1500, 7000), 900); noiseHit(d, r, 0, .15, 1.8, 300); }); buf.rock = render(.8, (d, r) => { noiseHit(d, r, 0, .09, 2, 2500); noiseHit(d, r, 0, .35, 2.4, 240); for (let i = 0; i < 14; i++) noiseHit(d, r, R(.05, .6), .03, R(.2, .6), R(1200, 3800), 400); });
  buf.clink = [0, 1, 2].map(() => render(.35, (d, r) => { noiseHit(d, r, 0, .012, .6, 7000); partials(d, r, Array.from({ length: 5 }, () => [R(900, 5200), R(.15, .6), R(.02, .09)])); }));
  buf.ir = render(1.9, (d, r) => { let y = 0; for (let i = 0; i < d.length; i++) { const t = i / r; y += (.55 - t * .2) * ((Math.random() * 2 - 1) - y); d[i] = y * Math.pow(1 - t / 1.9, 3.2) * (t < .012 ? t / .012 : 1); } }, 2);
  buf.kick = render(.3, (d, r) => { let p = 0; for (let i = 0; i < d.length; i++) { const t = i / r; p += 6.2832 * (44 + 150 * Math.exp(-t * 34)) / r; d[i] = Math.tanh(Math.sin(p) * 1.7) * Math.exp(-t * 11) + (t < .004 ? (Math.random() - .5) * .5 : 0); } });
  buf.snare = render(.26, (d, r) => { noiseHit(d, r, 0, .24, 1, 9000, 1100); partials(d, r, [[188, .6, .05, .8], [332, .32, .035]]); }); buf.hat = render(.09, (d, r) => noiseHit(d, r, 0, .085, 1, 16000, 7500));
}
/* iPhone and iPad silence web audio when the ringer switch or Silent Mode is on. Asking for a playback session (iOS 17 and later),
   and keeping a silent media element running (earlier versions), puts the game on the same channel as music and video. */
let quiet = null;
function unlock() {
  try { if (navigator.audioSession && navigator.audioSession.type !== 'playback') navigator.audioSession.type = 'playback'; } catch { }
  if (typeof document === 'undefined' || !/iP(hone|ad|od)|Macintosh/.test(navigator.userAgent) || !(navigator.maxTouchPoints > 1)) return;
  if (!quiet) { const n = 8000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); }; w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
    let t = ''; for (const x of b) t += String.fromCharCode(x); quiet = document.createElement('audio'); quiet.src = 'data:audio/wav;base64,' + btoa(t); quiet.loop = true; quiet.preload = 'auto'; quiet.setAttribute('playsinline', ''); quiet.setAttribute('x-webkit-airplay', 'deny'); quiet.disableRemotePlayback = true; }
  if (quiet.paused && !document.hidden) { const p = quiet.play(); p && p.catch(() => { }); }
}
export const state = () => ({ ctx: ac ? ac.state : 'none', session: navigator.audioSession ? navigator.audioSession.type : 'n/a', quiet: quiet ? !quiet.paused : null });
export function wake(ctx) {
  if (!ctx) unlock(); if (ac) { if (ac.state !== 'running' && ac.state !== 'closed' && !ctx) ac.resume().catch(() => {}); return; }
  try { ac = ctx || new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  build(); const lim = ac.createDynamicsCompressor(); lim.threshold.value = -10; lim.ratio.value = 9; lim.attack.value = .003; lim.release.value = .16; const soft = ac.createWaveShaper(); soft.curve = Float32Array.from({ length: 513 }, (_, i) => Math.tanh((i / 256 - 1) * 1.15) * .97); lim.connect(soft); soft.connect(ac.destination);
  const shelf = filt('highshelf', 2800, .7, lim), hp = filt('highpass', 34, .7, shelf), dip = filt('lowshelf', 110, .7, hp); shelf.gain.value = 6.5; dip.gain.value = -3.5; out = gain(.82, dip);
  tone_ = filt('lowpass', 19000, .4, out); sfx = gain(0, tone_); amb = gain(0, tone_); duck = gain(1, tone_); mus = gain(0, duck); const cv = ac.createConvolver(); cv.buffer = buf.ir; rev = gain(.5, cv); cv.connect(sfx); setLevels(true);
  // engine: a firing pulse rich in half-orders, its exhaust growl, induction hiss
  const w = (h) => { const re = new Float32Array(h.length + 1), im = new Float32Array(h.length + 1); h.forEach((a, i) => im[i + 1] = a); return ac.createPeriodicWave(re, im); };
  E.g = gain(0, sfx); const sh = ac.createWaveShaper(); sh.curve = Float32Array.from({ length: 257 }, (_, i) => { const x = i / 128 - 1; return Math.tanh(x * 2.6 + .25) - .245; }); E.f = filt('lowpass', 900, .8, E.g); E.b = filt('peaking', 240, 1.1, E.f); E.b.gain.value = 7; sh.connect(E.b); E.mix = gain(.5, sh);
  E.o = [[w([.4, 1, .3, .72, .2, .42, .16, .3, .1, .2, .08, .14]), 1, .75], [w([.2, .7, .15, .9, .1, .3, .1, .24]), 1.006, .5], ['sawtooth', .5, .22]].map(([t, k, a]) => { const o = osc(t, 40, gain(a, E.mix)); o.k = k; o.start(); return o; });
  E.lfoG = gain(3, null); const lf = osc('sine', 27, E.lfoG); lf.start(); E.lfoG.connect(E.o[0].frequency); E.lfo = lf; E.airG = gain(0, E.g); E.air = filt('bandpass', 900, .9, E.airG); loop(buf.noise, E.air);
  E.windG = gain(0, sfx); E.wind = filt('bandpass', 500, .6, E.windG); loop(buf.noise, E.wind); E.roadG = gain(0, sfx); E.road = filt('lowpass', 260, .7, E.roadG); loop(buf.brown, E.road);
  E.sqG = gain(0, sfx); E.sqG.connect(rev); E.sq = [filt('bandpass', 1050, 16, E.sqG), filt('bandpass', 1640, 20, E.sqG), filt('bandpass', 2500, 9, gain(.35, E.sqG))]; E.sq.forEach(f => loop(buf.noise, f)); const vb = osc('sine', 7.3, gain(38, E.sq[0].frequency)); vb.start();
  E.scG = gain(0, sfx); [[3100, 7], [4700, 9], [1500, 4]].forEach(([f, q]) => loop(buf.noise, filt('bandpass', f, q, E.scG)));
  for (let i = 0; i < 3; i++) { const p = panner(0, sfx), g = gain(0, p), f = filt('lowpass', 700, .5, g), o = osc('sawtooth', 70, gain(.35, f)); o.start(); const ng = gain(.9, f), nf = filt('bandpass', 420, .7, ng); loop(buf.brown, nf); cars_.push({ p, g, f, o, nf }); }
  // places
  const A = (k, b, type, f, q, rate = 1) => { const g = gain(0, amb), l = filt(type, f, q, g); loop(b, l, rate); AM[k] = { g, l }; }; A('gale', buf.noise, 'bandpass', 420, .8); A('leaves', buf.noise, 'bandpass', 3600, .5); A('sea', buf.brown, 'lowpass', 620, .3); A('rain', buf.noise, 'highpass', 4200, .4, .9); A('hum', buf.brown, 'lowpass', 170, .6);
  A('deep', buf.brown, 'lowpass', 210, 1.1, .5); A('fizz', buf.noise, 'bandpass', 2400, 3.5, .6); A('void', buf.brown, 'bandpass', 92, 2.2, .35);
  E.kitG = gain(0, sfx); E.kitN = filt('bandpass', 700, .8, E.kitG); loop(buf.noise, E.kitN); E.kitO = osc('triangle', 120, gain(.3, E.kitG)); E.kitO.start(); E.kitP = osc('sine', 240, gain(.16, E.kitG)); E.kitP.start();
  const crG = gain(0, amb), am = gain(0, crG), cr = osc('sine', 4350, am), lf2 = osc('square', 19, gain(.5, am.gain)); cr.start(); lf2.start(); AM.crick = { g: crG }; const sw = osc('sine', .11, gain(.35, AM.sea.g.gain)); AM.swell = sw; sw.start(); nextT = now() + .12;
}
const loop = (b, to, rate = 1) => { const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, Math.random() * b.duration); return s; };
export function setLevels(hard) { if (!ac) return; const f = (p, v) => hard ? p.value = v : set(p, v); f(sfx.gain, levels.sound); f(amb.gain, levels.sound); f(mus.gain, levels.music * .62); }
export function hush(on) { if (quiet) { if (on) quiet.pause(); else { const p = quiet.play(); p && p.catch(() => { }); } } if (!ac || !ac.suspend) return; (on ? ac.suspend() : ac.resume()).catch(() => {}); }
let lastGear = 1, cut = 0, kitV = 0, roadV = 0, windV = 0;
export function drive(v, on, slip, scr, rough, air, brake) {
  if (!ac) return; kitV = on ? v : 0; const g = gearOf(v), t = now(); if (g.gear !== lastGear) { cut = t + .11; lastGear = g.gear; } const shift = t < cut, load = shift ? .25 : brake ? .35 : 1;
  const rpm = (air ? Math.min(1.08, g.rpm + .18) : g.rpm) + (rough ? (Math.random() - .5) * .16 * rough : 0), f = 34 + rpm * 118;
  for (const o of E.o) o.frequency.setTargetAtTime(f * o.k, t, shift ? .02 : .045); E.lfo.frequency.setTargetAtTime(f / 4, t, .05); set(E.lfoG.gain, 1.5 + rough * 9); set(E.f.frequency, 380 + rpm * 1900 * load + (air ? 500 : 0), .04); set(E.b.frequency, 150 + rpm * 260); set(E.g.gain, on ? (.13 + rpm * .1) * (.5 + load * .5) * (rough > .5 && Math.random() < .3 ? .4 : 1) : 0, .035); set(E.airG.gain, on ? rpm * .22 * load : 0); set(E.air.frequency, 500 + rpm * 1900);
  windV = on ? Math.min(.26, v * v * .00016) * (air ? 1.5 : 1) : 0; if (!env_.map) set(E.windG.gain, windV, .12); set(E.wind.frequency, 260 + v * 26, .1); roadV = on && !air ? Math.min(.5, v * .014) : 0; if (!env_.map) set(E.roadG.gain, roadV, .04); set(E.road.frequency, 120 + v * 7);
  set(E.sqG.gain, on && !air ? Math.min(2.4, slip * 2.1 + (brake && v > 6 ? .8 : 0)) : 0, .04); set(E.sq[0].frequency, 900 + v * 7 + slip * 120, .06); set(E.sq[1].frequency, 1480 + v * 9, .06); set(E.scG.gain, on ? scr * .95 : 0, .025);
}
/* nearest cars with pan and doppler; ambience mix; slow motion muffles everything */
let env_ = { map: 0, zone: 0 }, callT = 0;
export function world(near, z, slow, lvl, env = env_) {
  env_ = env;
  if (!ac) return; cars_.forEach((c, i) => { const q = near[i], k = .06; if (!q) { set(c.g.gain, 0, .12); return; } if (c.p.pan) set(c.p.pan, q.pan, k); set(c.g.gain, Math.min(.6, q.g * (q.big ? .8 : .5)), k); set(c.o.frequency, (q.big ? 44 : 66) * q.pitch * (1 + q.v * .02), k); set(c.f.frequency, (q.big ? 520 : 800) * q.pitch, k); set(c.nf.frequency, 360 * q.pitch + q.v * 14, k); });
  const g = (k, v) => set(AM[k].g.gain, v * lvl, .6), t = now(), gu = .75 + .25 * Math.sin(t * .5) * Math.sin(t * .23 + 1), S = z['The Summit'] || 0, P = z['Pine Pass'] || 0, H = z['Harvest Valley'] || 0, T = z['Sunset Town'] || 0, C = z['Neon Coast'] || 0;
  const wet = env.map === 1, sky = env.map === 2, star = env.map === 3, storm = sky && env.zone === 2, v = kitV;
  g('deep', wet ? .8 : 0); g('fizz', wet ? .02 + .012 * Math.sin(t * .7) : 0); g('void', star ? 1.1 : 0); set(E.roadG.gain, env.map ? 0 : roadV, .08); if (env.map) { set(E.windG.gain, star ? 0 : windV * (wet ? .35 : 1.2), .12); }
  { const on = env.map && env.live ? 1 : 0; set(E.kitG.gain, on * (wet ? .05 + Math.min(.09, v * .002) : sky ? .07 + Math.min(.16, v * .0035) : .06 + Math.min(.13, v * .003)), .12); set(E.kitN.frequency, wet ? 260 + v * 6 : sky ? 1100 + v * 42 : 420 + v * 16, .1); set(E.kitO.frequency, wet ? 58 + v * 1.6 : sky ? 190 + v * 9 : 74 + v * 2.4, .1); set(E.kitP.frequency, wet ? 116 + v * 3.3 : sky ? 620 + v * 24 : 222 + v * 7.4, .1); }
  if (env.map && t > callT) { callT = t + (wet ? R(5, 11) : star ? R(2.5, 7) : R(1.2, 4)); if (wet) whale(R(-.8, .8), .1 * lvl); else if (star) blip(R(-.9, .9), .028 * lvl); else if (!storm) bird(R(-.9, .9), .035 * lvl); }
  g('gale', (S * .2 + P * .035 + H * .04 + (sky ? storm ? .3 : .13 : 0)) * gu); set(AM.gale.l.frequency, 330 + 260 * gu, .5); g('leaves', (P * .03 + H * .035) * gu); g('sea', C * .5 * (.55 + .45 * Math.sin(t * .55))); g('rain', C * .05 + (storm ? .12 : 0)); g('hum', T * .5 + C * .25); g('crick', H * .012 + C * .009);
  if (t > birdT && P + H * .6 + T * .3 > .3) { birdT = t + R(.5, 2.6); bird(R(-.9, .9), .05 * lvl); } set(tone_.frequency, slow ? 620 : wet ? 3400 : 19000, slow ? .03 : .18);
}
function whale(p, v) { const o = panner(p, amb), f = R(150, 260); for (let i = 0; i < 2 + Math.random() * 2; i++) { const a = f * R(.8, 1.5), t = now() + i * R(1.0, 1.5), q = ac.createOscillator(), g = gain(0, o), w = gain(.8, rev); q.type = 'sine'; q.frequency.setValueAtTime(a, t); q.frequency.linearRampToValueAtTime(a * R(1.2, 1.9), t + .5); q.frequency.linearRampToValueAtTime(a * R(.6, .95), t + 1.3); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .3); g.gain.linearRampToValueAtTime(0, t + 1.4); q.connect(g); g.connect(w); q.start(t); q.stop(t + 1.5); } }
function blip(p, v) { const o = panner(p, amb); for (let i = 0; i < 1 + Math.random() * 4; i++) sweep('sine', N(76 + SCALE[Math.random() * 7 | 0]), N(76 + SCALE[Math.random() * 7 | 0]), .07, v, i * .11, o, .6); }
function bird(p, v) { const o = panner(p, amb), n = 2 + (Math.random() * 5 | 0), f = R(2300, 4300), up = Math.random() < .5; for (let i = 0; i < n; i++) sweep('sine', f * (up ? 1 : 1.25), f * (up ? 1.3 : .95), R(.05, .1), v, i * R(.09, .14), o); }
function shot(b, v, o = {}) { if (!ac) return; const s = ac.createBufferSource(), g = gain(v, null), p = panner(o.pan || 0, sfx); s.buffer = Array.isArray(b) ? b[Math.random() * b.length | 0] : b; s.playbackRate.value = o.rate || R(.92, 1.08); s.connect(g); g.connect(p); if (o.rev) { const q = gain(o.rev, rev); g.connect(q); } if (o.to) g.connect(o.to); s.start(now() + (o.at || 0)); }
function sweep(type, f0, f1, d, v, at = 0, to, wet = 0) { if (!ac) return; const t = now() + at, o = osc(type, f0, (to = gain(0, to || sfx))), g = to; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + Math.min(.008, d * .2)); g.gain.exponentialRampToValueAtTime(.0008, t + d); if (wet) { const q = gain(wet, rev); g.connect(q); } o.start(t); o.stop(t + d + .02); }
function air(f0, f1, d, v, q, p0, p1, at = 0) { if (!ac) return; const t = now() + at, s = ac.createBufferSource(), b = filt('bandpass', f0, q), g = gain(0, null), p = panner(p0, sfx); s.buffer = buf.noise; s.connect(b); b.connect(g); g.connect(p); b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + d); if (p.pan) { p.pan.setValueAtTime(p0, t); p.pan.linearRampToValueAtTime(p1, t + d); } g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + d * .28); g.gain.exponentialRampToValueAtTime(.0008, t + d); s.start(t, Math.random()); s.stop(t + d); }
const bell = (n, v, at = 0, d = .5) => { sweep('sine', N(n), N(n), d, v, at, null, .5); sweep('sine', N(n) * 2.01, N(n) * 2, d * .45, v * .4, at); sweep('triangle', N(n) * 3.99, N(n) * 3.98, d * .16, v * .22, at); };
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
export const play = {
  crash(p = .5, pan = 0, kind) { p = Math.min(1, p); const m = { HAY: 'hay', BOULDER: 'rock', URCHIN: 'rock', HAILBALL: 'rock', METEOR: 'rock', CHEST: 'wood', CRATE: 'wood', BARREL: 'wood', BARRIER: 'wood', SIGN: 'clink' }[kind]; if (m) shot(buf[m], .55 + p * .5, { pan, rev: .25 }); shot(buf.crash, (m ? .25 : .38) + p * .75, { pan, rate: 1.22 - p * .42 + R(-.05, .05), rev: .3 + p * .35 }); if (p > .32) shot(buf.glass, .1 + p * .34, { pan: pan * .6, at: .03, rev: .4 }); if (p > .5) sweep('sine', 88, 28, .55, .75 * p); if (p > .2) for (let i = 0; i < p * 6; i++) shot(buf.clink, R(.05, .2), { pan: R(-.8, .8), at: R(.25, 1.1), rev: .3 }); },
  boom() { shot(buf.boom, 1.0, { rate: .95, rev: .5 }); shot(buf.crash, .8, { rate: .7, rev: .6 }); shot(buf.glass, .4, { at: .06, rev: .6 }); },
  knock() { shot(buf.hollow, .6, { rev: .12 }); }, clink(p) { shot(buf.clink, R(.05, .13), { pan: p, rev: .2 }); }, glass() { shot(buf.glass, .42, { rev: .35 }); },
  pop() { shot(buf.hollow, .32, { rate: 1.7 }); shot(buf.wood, .24, { rate: 1.3, at: .05 }); }, whoosh(p = 1, pan = 0) { air(520 + p * 700, 190, .16 + .3 * p, .75 * p, 1.1, pan * .5, pan); air(2600, 700, .22 * p + .1, .16 * p, .8, pan * .3, pan); },
  land(p) { shot(buf.hollow, .5 + p * .4, { rate: .55 }); sweep('sine', 80, 30, .2, .55 * p); shot(buf.clink, .1 * p, { at: .04 }); },
  screech(pan = 0, k = 1) { const r = R(.9, 1.15); air(1500 * r, 980 * r, R(.45, .75), .16 * k, 9, pan, pan * .8); air(2350 * r, 1700 * r, R(.35, .6), .07 * k, 12, pan, pan * .8, .02); },
  horn(far = 0) { const o = gain(1, sfx), f = filt('peaking', 950, 1.4, o); f.gain.value = 8; const l = filt('lowpass', far ? 1700 : 4200, .7, f), v = far ? .055 : .12, dn = far ? .93 : 1; o.connect(gain(far ? .9 : .3, rev)); for (const n of far ? [349, 440] : [370, 466, 554]) { sweep('sawtooth', n, n * dn, far ? .55 : .42, v, 0, l); sweep('square', n * 1.003, n * dn, far ? .55 : .42, v * .4, 0, l); } },
  fix() { [0, 4, 7, 12].forEach((n, i) => bell(76 + n, .15, i * .065)); for (const t of [0, .09, .18]) shot(buf.clink, .22, { at: t, rate: 1.3, rev: .3 }); }, near(c) { const n = SCALE[Math.min(c - 1, 9)]; bell(72 + n, .13, 0, .4); bell(79 + n, .09, .05, .4); },
  buy() { shot(buf.clink, .3, { rate: 1.5 }); [0, 7, 12, 16, 19].forEach((n, i) => bell(72 + n, .11, i * .055, .5)); air(700, 5200, .4, .14, 1, -.6, .6); }, tap() { shot(buf.wood, .16, { rate: 2.3 }); sweep('sine', 880, 660, .05, .07); }, go() { air(260, 3400, .42, .5, 1, -.8, .8); sweep('sawtooth', 70, 230, .4, .07, 0, filt('lowpass', 900, 2, sfx)); },
  flash() { shot(buf.wood, .4, { rate: 2.6 }); air(6000, 2500, .2, .3, 1, 0, 0); }, zone() { [0, 7, 14].forEach((n, i) => bell(67 + n, .1, i * .09, 1)); air(300, 2400, .9, .22, .8, -.7, .7); },
  /* through a gate: a plunge, a geyser, a launch, a wormhole; then the kit clunking into place */
  gate(to) {
    if (!ac) return; if (to === 1) { shot(buf.boom, .7, { rate: 1.5, rev: .8 }); air(1800, 160, 1.5, 1.1, .7, -.6, .6); air(5200, 700, .8, .5, .6, .5, -.5); sweep('sine', 170, 42, .8, .7); for (let i = 0; i < 22; i++) sweep('sine', R(280, 700), R(700, 1700), R(.05, .11), R(.03, .08), R(.2, 2.6), panner(R(-.9, .9), sfx), .4); }
    else if (to === 2) { shot(buf.boom, .55, { rate: 1.8, rev: .7 }); air(300, 6500, 1.3, 1, .6, -.7, .7); air(900, 9000, .9, .5, .7, .6, -.6, .15); [0, 4, 7, 11, 14, 19].forEach((n, i) => bell(69 + n, .11, .1 + i * .08, 1.1)); }
    else if (to === 3) { shot(buf.boom, 1, { rate: .7, rev: .8 }); air(120, 2600, 2.2, 1.1, .5, 0, 0); sweep('sawtooth', 46, 190, 1.8, .3, 0, filt('lowpass', 700, 1, sfx)); [0, 7, 14, 21].forEach((n, i) => bell(62 + n, .1, .5 + i * .16, 1.6)); }
    else { sweep('sine', 1400, 90, 1.3, .3, 0, null, .9); sweep('triangle', 90, 1200, 1.1, .16, .2, null, .9); air(6000, 300, 1.2, .8, .8, -1, 1); [0, 5, 9, 12, 17].forEach((n, i) => bell(72 + n, .1, .3 + i * .09, .9)); }
    for (let i = 0; i < 6; i++) { shot(buf.clink, .3, { at: .7 + i * .22, rate: .8 + i * .08, rev: .3 }); shot(buf.hollow, .34, { at: .7 + i * .22, rate: 1.1 + i * .07 }); } air(240, 1900, .5, .3, 2, -.3, .3, .6);
  },
  thunder(p, k = 1) { const d = R(.1, .7); shot(buf.boom, .7 * Math.max(.25, k), { pan: p, rate: R(.55, .8), at: d, rev: .7 }); shot(buf.crash, .16 * k, { pan: p, rate: .5, at: d, rev: .8 }); },
  charge() { sweep('sawtooth', 55, 420, 2.1, .16, 0, filt('lowpass', 1300, 3, sfx)); sweep('sine', 220, 1760, 2.1, .12, 0, null, .6); air(300, 7000, 2.1, .5, 1.2, -.8, .8); for (let i = 0; i < 9; i++) shot(buf.clink, .22, { at: i * .09, rate: 1 + i * .05, rev: .3 }); },
  snap(i = 1) { shot(buf.wood, .5, { rate: 1.3 + i * .03 }); shot(buf.clink, .34, { rate: 1 + i * .04, rev: .35 }); sweep('square', N(48 + SCALE[i % 10]), N(48 + SCALE[i % 10]), .06, .06); },
  boom2() { shot(buf.boom, .95, { rate: 1.15, rev: .8 }); air(9000, 400, 1.1, .7, .6, 0, 0); [0, 7, 12, 16, 19, 24].forEach((n, i) => bell(60 + n, .13, i * .03, 2)); },
  rev() { for (const [a, b, d, at] of [[60, 230, .32, 0], [230, 80, .3, .34], [80, 300, .4, .66], [300, 58, .9, 1.08]]) { const f = filt('lowpass', 1500, 1.4, sfx); sweep('sawtooth', a, b, d + .06, .3, at, f); sweep('sawtooth', a * .5, b * .5, d + .06, .22, at, f); sweep('square', a * 1.5, b * 1.5, d + .06, .06, at, f); } shot(buf.hollow, .4, { at: 1.1, rate: 1.6 }); },
  over() { lift = 0; [64, 60, 57, 52].forEach((n, i) => { sweep('triangle', N(n), N(n) * .98, .7, .16, .5 + i * .2, null, .7); }); }
};

/* soundtrack: 122 bpm. Layers arrive as you speed up; each zone shifts the key. */
const CH = [[0, 7, 12, 15, 19], [-4, 8, 12, 15, 20], [3, 10, 15, 19, 22], [-2, 10, 14, 17, 22]], KEYS = [45, 47, 50, 48, 45, 48, 50, 45, 43, 41, 50, 52, 45, 47, 48, 43, 45, 47, 41, 44], ARP = [1, 3, 2, 4, 3, 2, 4, 3, 1, 3, 2, 4, 3, 4, 2, 3], BASS = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0], LEAD = [19, -1, -1, 17, -1, 15, -1, -1, 12, -1, 15, -1, 17, -1, -1, -1, 22, -1, -1, 19, -1, 17, -1, 15, 17, -1, -1, -1, 15, -1, 12, -1];
function synth(type, n, t, d, v, cutoff, to, det = 0) { const f = filt('lowpass', cutoff, 1.2, null), g = gain(0, to); f.connect(g); f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * .35), t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .006); g.gain.setTargetAtTime(0, t + d * .55, d * .22); for (const q of det ? [-det, det] : [0]) { const o = osc(type, N(n), f); o.detune.value = q; o.start(t); o.stop(t + d * 1.9); } }
const drum = (b, t, v, to = mus) => { const s = ac.createBufferSource(); s.buffer = b; s.connect(gain(v, to)); s.start(t); };
export const key = z => { zoneK = z; };
let side_, echo;
export function music(playing, pace = 0) {
  if (!ac || (ac.state !== 'running' && !ac.startRendering)) return; if (!side_) { side_ = gain(1, mus); const d = ac.createDelay(1), fb = gain(.36, d); d.delayTime.value = 60 / 122 * .75; d.connect(fb); const lp = filt('lowpass', 2600, .5, mus); d.connect(lp); echo = gain(.34, d); }
  const s16 = 60 / 122 / 4; lift += ((playing ? Math.min(1, .3 + pace * .8) : 0) - lift) * .02; if (nextT < now() - .3) nextT = now() + .05; if (levels.music <= 0) { nextT = now() + .1; return; }
  while (nextT < now() + .14) {
    const i = step % 16, bar = step >> 4, c = CH[(bar >> 1) % 4], k = KEYS[zoneK % 20], t = nextT, sect = (bar >> 3) % 4;
    if (playing) {
      if (i % 4 === 0) { drum(buf.kick, t, .85); side_.gain.setValueAtTime(.32, t); side_.gain.linearRampToValueAtTime(1, t + s16 * 3.4); }
      if (i === 4 || i === 12) drum(buf.snare, t, .42); if (i % 2 === 0 || lift > .7) drum(buf.hat, t, i % 4 === 2 ? .3 : .11 + lift * .05); if (bar % 8 === 7 && i > 11) drum(buf.snare, t, .16 + (i - 11) * .06);
      if (BASS[i]) synth('sawtooth', k - 12 + c[0] + (i === 14 ? 12 : 0), t, s16 * 1.7, .34, 380 + lift * 900, side_, 7);
    }
    if (i % 8 === 0 && (!playing || i === 0)) for (const n of c.slice(1, 4)) synth('sawtooth', k + 12 + n, t, s16 * (playing ? 15 : 14), playing ? .035 : .05, playing ? 900 + lift * 1500 : 800, side_, 11);
    if (playing ? i % (lift > .55 ? 1 : 2) === 0 : i % 4 === 0) { const n = k + 24 + c[ARP[(i + bar * 3) % 16]]; synth('square', n, t, s16 * 1.2, playing ? .055 + lift * .02 : .045, 1500 + lift * 2600, side_); synth('square', n, t, s16, .05, 1800, echo); }
    if (playing && sect > 0 && lift > .4) { const n = LEAD[step % 32]; if (n >= 0) { synth('sawtooth', k + 24 + n, t, s16 * 2.4, .075, 2600, mus, 9); synth('triangle', k + 24 + n, t, s16 * 2, .07, 3000, echo); } }
    step++; nextT += s16;
  }
}
