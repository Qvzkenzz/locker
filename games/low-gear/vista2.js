// The big view for maps 2 to 4: reefs, wrecks and drowned cities, islands in the sky, moons and ringed planets. Built from the same Blender models, set down large and far away.
export default function (H) {
  const { V, C, mix, h2, fbm, ridge, land, terrain, sow, bush, BASE, MOVERS, clamp, lerp, smooth, hash } = H;
  const all = [-1200, 1200, -240, 1650];
  /* places that stay clear of the road: n spots, either side near by, anywhere further on */
  const spots = (n, seed, f0, f1, fn, inner = 250) => { for (let i = 0; i < n; i++) { const f = lerp(f0, f1, hash(i * 2.37 + seed)), w = f < 760 ? inner + .5 * clamp(f, 0, 440) : lerp(420, 60, smooth(760, 1300, f)), sd = hash(i * 5.1 + seed) < .5 ? -1 : 1; fn(sd * (w + hash(i * 3.3 + seed) * (1150 - w)), f, hash(i * 7.7 + seed), i); } };
  const drift = (zone, type, n, o) => { for (let i = 0; i < n; i++) MOVERS.push({ zone, make: g => g.model(type, 0, 0, 0, o.s, 0, o.tint), move: (m, t) => { const a = hash(i * 7.7 + zone), u = ((a + t * o.v / 1800 * (i % 2 ? 1 : -1)) % 1 + 1) % 1; m.position.set(lerp(-1000, 1000, u), lerp(o.y0, o.y1, hash(i * 3.9)) + Math.sin(t * .3 + i) * (o.bob ?? 5), -lerp(o.f0, o.f1, hash(i * 5.3 + 2))); m.rotation.set(0, (i % 2 ? -1 : 1) * 1.5708, Math.sin(t * .4 + i) * .04); } }); };
  const whales = (zone, n, y) => { for (let i = 0; i < n; i++) MOVERS.push({ zone, make: g => { g.model('WHALE', 0, 0, 0, 5.5); g.model('WHALETAIL', 0, 1.6, 29, 5.5); }, move: (m, t) => { const a = hash(i * 9.1 + zone), u = (a + t * .004) % 1; m.position.set(lerp(-700, 700, i % 2 ? u : 1 - u), y + i * 40 + Math.sin(t * .25 + i * 2) * 14, -(520 + i * 190)); m.rotation.set(Math.cos(t * .25 + i * 2) * .06, i % 2 ? -1.5 : 1.5, 0); } }); };
  const CR = ['#ff6f86', '#ff9a52', '#ffd15c', '#d86ad0', '#6fd8c8'];
  return [
    { // Coral Shallows: rolling reefs, table corals the size of houses, whales passing
      k: 1.9, amp: 120, size: 330, sharp: 0, rise: 200, bay: 330, thick: 2.1, mist: .5, peaks: [[-560, 900, 240, 150], [620, 1080, 260, 170], [-120, 1500, 260, 120], [330, 1450, 90, 70]],
      build(K, o) {
        const s1 = C('#f0dcaa'), s2 = C('#dcc08a'), r1 = C('#c98a72'), r2 = C('#8f7fa0'); terrain(K, o, (x, h, f, up, r) => h < 16 ? mix(s1, s2, r) : up < .72 ? mix(r2, r1, r) : mix(r1, C(CR[h2(x / 60 | 0, f / 60 | 0) * 5 | 0]), .3 + r * .4));
        sow(o, 320, 3, all, (x, f, h, s) => h > 6 && s < 1.1, (x, y, z, r, i) => i % 3 ? K.model(i % 2 ? 'CORALB' : 'CORALA', x, y - 3, z, 13 + r * 14, r * 6, CR[i % 5]) : bush(K, x, y, z, 14 + r * 14, C(CR[i % 5]))); whales(5, 2, 40);
      } },
    { // Kelp Forest: a wall of giant kelp swaying off into green light
      k: 3.3, amp: 150, size: 380, sharp: 0, rise: 210, bay: 320, thick: 2.5, mist: .5, peaks: [[-620, 860, 280, 190], [600, 1000, 300, 200]],
      build(K, o) {
        const g1 = C('#7fa662'), g2 = C('#4f8658'), r1 = C('#6f7f6a'); terrain(K, o, (x, h, f, up, r) => up < .62 ? mix(r1, C('#55685c'), r) : mix(g1, g2, r));
        const k1 = C('#3f8f4c'), k2 = C('#8fbf4a'); sow(o, 1500, 5, all, (x, f, h, s) => h > 4 && s < 1.2 && fbm(x / 140 + 2, f / 140, 2) > .42, (x, y, z, r, i) => { const H_ = 90 + r * 130, c = mix(k1, k2, hash(i * 3.1)), n = 6; let px = x, pz = z; for (let j = 0; j < n; j++) { const a = j / n, qx = x + Math.sin(a * 4 + i) * 11 * a, qz = z + Math.cos(a * 3.4 + i) * 9 * a, y0 = y + H_ * a, y1 = y + H_ * (a + 1 / n), nx = x + Math.sin((a + 1 / n) * 4 + i) * 11 * (a + 1 / n), nz = z + Math.cos((a + 1 / n) * 3.4 + i) * 9 * (a + 1 / n); K.quad(V(qx - 1.3, y0, qz), V(qx + 1.3, y0, qz), V(nx + 1, y1, nz), V(nx - 1, y1, nz), c); const sd = j % 2 ? 1 : -1; K.tri(V(qx, y0 + 6, qz), V(qx + sd * 13, y0 + 15, qz + 3), V(qx + sd * 3, y0 + 17, qz), k2); K.tri(V(qx, y0 + 11, qz), V(qx - sd * 11, y0 + 20, qz - 3), V(qx - sd * 2, y0 + 21, qz), c); } }); whales(6, 1, 60);
      } },
    { // Shipwreck Graveyard: galleons lying on the slopes, masts against the blue
      k: 4.4, amp: 190, size: 420, sharp: .9, rise: 230, bay: 340, thick: 2.2, mist: .6, peaks: [[-700, 1020, 320, 260], [720, 1180, 340, 280], [60, 1700, 300, 180]],
      build(K, o) {
        const s1 = C('#cbbb92'), s2 = C('#a3946e'), r1 = C('#6d7f8c'), r2 = C('#4f6276'); terrain(K, o, (x, h, f, up, r) => up < .74 ? mix(r1, r2, r) : mix(s1, s2, r));
        [[-300, 620, 5.2, .6], [330, 700, 6.2, -1.1], [-430, 1060, 7.5, 2.2], [240, 1130, 7, .3], [-60, 1460, 9, 1.4], [560, 1010, 5.5, 2.6]].forEach(([x, f, s, r]) => K.model('WRECK', x, land(o, x, f) - 4, -f, s, r)); sow(o, 90, 9, all, (x, f, h, s) => h > 4 && s < .8, (x, y, z, r, i) => i % 2 ? K.model('MAST', x, y - 4, z, 7 + r * 5, r * 6) : K.model('ANCHOR', x, y - 3, z, 9 + r * 8, r * 6)); whales(7, 1, 70);
      } },
    { // Sunken City: a drowned capital, terraces of temples round a great pyramid, lights still on
      k: 5.2, amp: 90, size: 460, sharp: 0, rise: 240, bay: 380, thick: 1.7, mist: .5, peaks: [[-900, 1200, 420, 200], [960, 1300, 440, 220]],
      build(K, o) {
        const s1 = C('#9fb6b0'), s2 = C('#7f9ba4'), st = ['#cfdcd2', '#b8cbc6', '#a7bcc4'].map(C), rf = C('#5f94a8'); terrain(K, o, (x, h, f, up, r) => mix(s1, s2, r));
        [[-330, 640, 5, .5], [340, 720, 5.6, -.5], [-520, 1000, 7, .3], [520, 1080, 7.5, -.3], [-200, 1240, 6, .1]].forEach(([x, f, s, r]) => K.model('TEMPLE', x, land(o, x, f) - 2, -f, s, r));
        for (let i = 0; i < 6; i++) K.box(170, BASE - 6 + i * 26, -1420, 300 - i * 48, 27, 300 - i * 48, .4, st[i % 3], st[(i + 1) % 3], 1, .1 + i * .1); K.cone(170, BASE + 148, -1420, 20, 46, 4, C('#7fe8ff'), 2, .4 + .785);
        sow(o, 900, 4, [-820, 820, 560, 1500], (x, f, h, s) => h < 70 && s < .8 && Math.hypot(x - 170, f - 1420) > 190, (x, y, z, r, i) => { const H_ = 16 + hash(i * 1.9) * 56 * (i % 5 === 0 ? 2 : 1), w = 13 + r * 13; K.box(x, y - 5, z, w, H_, w, .3, st[i % 3], st[(i + 1) % 3], 1, r); if (i % 4 === 0) K.cone(x, y - 5 + H_, z, w * .62, w * .9, 8, rf); else if (i % 7 === 0) K.box(x, y + H_ - 5, z, 3, 26, 3, 0, st[0], null); }); sow(o, 60, 14, [-900, 900, 300, 1200], (x, f, h, s) => s < .8, (x, y, z, r) => K.model('COLUMN', x, y - 2, z, 9 + r * 6, r)); whales(8, 2, 60);
      } },
    { // Midnight Trench: black walls going down, everything alive is glowing
      k: 6.6, amp: 430, size: 360, sharp: 1.2, rise: 200, bay: 290, thick: 1.6, mist: .7, peaks: [[-480, 900, 260, 380], [500, 1060, 280, 420], [-80, 1720, 260, 300]],
      build(K, o) {
        const a = C('#2d3a74'), b = C('#1e2858'), g = ['#46e0ff', '#b06cff', '#5dffb0', '#ff7ad0'].map(C); terrain(K, o, (x, h, f, up, r) => mix(a, b, r)); sow(o, 2200, 6, all, (x, f, h) => h > 4 && fbm(x / 120, f / 120, 2) > .4, (x, y, z, r, i) => K.box(x, y, z, 2 + r * 3, 3 + r * 6, 2 + r * 3, r * 3, g[i % 4], null, 2)); sow(o, 40, 8, all, (x, f, h, s) => h < 160, (x, y, z, r) => K.model('SPIRE', x, y - 8, z, 7 + r * 7, r * 6)); sow(o, 26, 18, all, (x, f, h, s) => h < 90 && s < 1, (x, y, z, r) => K.model('VENT', x, y - 3, z, 12 + r * 10, r * 6));
        for (let i = 0; i < 14; i++) MOVERS.push({ zone: 9, make: q => q.model('JELLY', 0, 0, 0, 11 + hash(i) * 14), move: (m, t) => { m.position.set((hash(i * 3.3) - .5) * 1500, -40 + hash(i * 1.7) * 150 + Math.sin(t * .4 + i) * 16, -(380 + hash(i * 5.7) * 900)); m.scale.y = 1 + Math.sin(t * 1.3 + i) * .09; } }); whales(9, 1, 90);
      } },
    { // Floating Isles: a whole archipelago hanging over the cloud, falls pouring off the edges
      k: 1, thick: .55, mist: .7, build(K) {
        const G = ['#6fc25a', '#8fd468', '#4fa85a']; spots(30, 3, 240, 1700, (x, f, r, i) => K.model(i % 3 ? 'ISLE' : 'ISLEB', x, -70 + hash(i * 4.4) * 210 - (f < 600 ? 30 : 0), -f, 5 + r * 11, r * 6, G[i % 3])); [[-430, 900, 14, .7], [380, 1150, 17, -.6], [40, 1600, 24, .1]].forEach(([x, f, s, r], i) => K.model('SKYHOUSE', x, [40, 80, 60][i], -f, s, r, G[i])); spots(46, 11, 300, 1800, (x, f, r, i) => K.model('CLOUDPUFF', x, BASE + 6 + r * 60, -f, 16 + r * 26, r * 6, i % 2 ? '#ffffff' : '#e8f1ff', .8), 180); drift(10, 'AIRSHIP', 3, { s: 3.4, v: 6, y0: 20, y1: 150, f0: 600, f1: 1300 });
      } },
    { // Blossom Peaks: stone pillars in pink mist with pagodas on top
      k: 2.2, amp: -40, size: 300, sharp: 1, rise: 200, bay: 260, thick: .7, mist: 1, peaks: [[-430, 700, 120, 250], [470, 780, 130, 280], [-640, 1050, 170, 380], [640, 1180, 180, 420], [-230, 1240, 120, 230], [260, 1350, 140, 290], [-380, 1650, 200, 400], [60, 1840, 170, 330], [880, 860, 170, 340], [-900, 820, 170, 330], [-330, 380, 80, 130], [360, 330, 80, 120]],
      build(K, o) {
        const r1 = C('#b99aa8'), r2 = C('#8f7a94'), g1 = C('#a8c878'), pk = ['#ff9fc4', '#ffc3da', '#f58ab4'].map(C); terrain(K, o, (x, h, f, up, r) => up < .5 ? mix(r1, r2, r) : mix(g1, pk[r * 3 | 0], .5 + r * .4)); sow(o, 2600, 7, all, (x, f, h, s) => h > 20 && s < 2.4, (x, y, z, r, i) => i % 3 ? bush(K, x, y - 3, z, 10 + r * 9, pk[i % 3]) : bush(K, x, y - 3, z, 9 + r * 6, g1));
        for (const [x, f, s] of [[-430, 700, 4.5], [470, 780, 5], [-640, 1050, 6], [260, 1350, 6.5], [60, 1840, 8]]) K.model('PAGODA', x, land(o, x, f) - 46, -f, s, x > 0 ? -.6 : .6); spots(34, 21, 260, 1700, (x, f, r) => K.model('CLOUDPUFF', x, BASE + 4 + r * 70, -f, 16 + r * 24, r * 6, '#ffe6ee', .7), 180);
        for (let i = 0; i < 3; i++) MOVERS.push({ zone: 11, make: g => { for (let j = 0; j < 7; j++) g.model('BIRD', (j - 3) * 14, -Math.abs(j - 3) * 2, Math.abs(j - 3) * 12, 5); }, move: (m, t) => { const u = (hash(i * 4.4) + t * .008) % 1; m.position.set(lerp(-900, 900, u), 60 + i * 30 + Math.sin(t * .5 + i) * 6, -(600 + i * 260)); m.rotation.y = -1.57; } });
      } },
    { // Storm Front: towers of cloud with lightning standing in them
      k: 3.1, amp: -40, size: 300, sharp: 1.1, rise: 200, bay: 260, thick: .95, mist: 1, peaks: [[-560, 900, 170, 260], [600, 1040, 190, 300], [60, 1700, 220, 280]],
      build(K, o) {
        const r1 = C('#66708a'), r2 = C('#4a5370'); terrain(K, o, (x, h, f, up, r) => mix(r1, r2, r)); spots(26, 5, 320, 1700, (x, f, r, i) => K.model('STORMCLOUD', x, 60 + r * 150, -f, 9 + r * 16, r * 6)); spots(54, 15, 260, 1800, (x, f, r, i) => K.model('CLOUDPUFF', x, BASE + r * 130, -f, 20 + r * 40, r * 6, ['#7a849e', '#8d97b0', '#6a748e'][i % 3], 1.1), 170); K.model('LIGHTNINGROD', -560, land(o, -560, 900) - 5, -900, 7); K.model('LIGHTNINGROD', 600, land(o, 600, 1040) - 5, -1040, 8);
      } },
    { // Sky Harbour: docks and lighthouse homes riding at anchor, airships coming and going
      k: 4, thick: .7, mist: .9, build(K) {
        const G = ['#8fb85a', '#a8b85a', '#6fa05a']; spots(15, 6, 260, 1600, (x, f, r, i) => K.model('SKYDOCK', x, -70 + r * 130, -f, 5 + r * 6, r * 6)); spots(20, 26, 420, 1750, (x, f, r, i) => K.model('SKYHOUSE', x, -50 + r * 170, -f, 6 + r * 9, r * 6, G[i % 3])); spots(44, 13, 260, 1800, (x, f, r, i) => K.model('CLOUDPUFF', x, BASE + 4 + r * 60, -f, 16 + r * 28, r * 6, i % 2 ? '#ffd9bc' : '#ffeedd', .75), 170); K.model('LIGHTHOUSE', 30, -60, -1250, 9, 0); K.model('ISLE', 30, -62, -1250, 10, 1, G[0]);
        drift(13, 'AIRSHIP', 7, { s: 2.8, v: 9, y0: -10, y1: 190, f0: 420, f1: 1400 }); drift(13, 'WEATHERBALLOON', 6, { s: 9, v: 2, y0: -20, y1: 130, f0: 380, f1: 1000 });
      } },
    { // Aurora Heights: blue ice peaks out of a dark cloud sea, the northern lights over everything
      k: 5.5, amp: 150, size: 420, sharp: 1.25, rise: 230, bay: 300, thick: .5, mist: .9, peaks: [[-560, 1060, 320, 470], [560, 1240, 330, 500], [-80, 1840, 280, 360], [860, 760, 260, 360], [-880, 640, 260, 340]],
      build(K, o) {
        const s1 = C('#e6f0ff'), s2 = C('#bcd0f6'), r1 = C('#5f74a8'), r2 = C('#4a5c90'); terrain(K, o, (x, h, f, up, r) => up > .56 + (r - .5) * .14 ? mix(s1, s2, r) : mix(r1, r2, r)); sow(o, 54, 5, all, (x, f, h, s) => h > 8 && s < 1.3, (x, y, z, r) => K.model('ICESPIRE', x, y - 4, z, 9 + r * 12, r * 6)); K.model('OBSERVATORY', -270, Math.max(BASE + 20, land(o, -270, 940)), -940, 6.5, .5); spots(26, 17, 300, 1700, (x, f, r) => K.model('CLOUDPUFF', x, BASE + r * 30, -f, 18 + r * 26, r * 6, '#8ea6de', .6), 170);
      } },
    { // Moon Base: domes on a cratered plain with the blue planet over the hills
      k: 1.4, amp: 170, size: 430, sharp: 0, rise: 240, bay: 360, thick: .1, mist: .06, peaks: [[-620, 1000, 330, 190], [680, 1180, 350, 230], [-100, 1700, 300, 150], [320, 1080, 120, 70]],
      build(K, o) {
        const m1 = C('#c9ccd8'), m2 = C('#a0a4b4'), pit = C('#7c8092'); terrain(K, o, (x, h, f, up, r) => { const q = Math.hypot((x / 150 % 1 + 1) % 1 - .5, (f / 150 % 1 + 1) % 1 - .5); return q < .2 ? mix(pit, m2, r * .4) : mix(m1, m2, r); }); K.model('PLANETB', -520, 330, -2150, 33, .6); K.model('MOONROCK', 700, 420, -2200, 40, 1);
        [[-300, 640, 6, .6], [330, 760, 7, -.6], [-420, 980, 8, .4], [250, 1180, 8, -.3], [540, 940, 6, -.8]].forEach(([x, f, s, r]) => K.model('HABDOME', x, land(o, x, f) - 1, -f, s, r)); sow(o, 60, 12, all, (x, f, h, s) => s < .7, (x, y, z, r, i) => K.model(['CRATER', 'SOLARFIELD', 'MOONROCK', 'CRATER'][i % 4], x, y - 2, z, 6 + r * 8, r * 6)); K.model('BIGDISH', 440, land(o, 440, 620), -620, 11, .4); K.model('BIGDISH', -520, land(o, -520, 780), -780, 13, -.5); K.model('ROCKETSHIP', 120, land(o, 120, 1330) - 2, -1330, 9, 0); drift(15, 'SATELLITE', 4, { s: 9, v: 5, y0: 140, y1: 320, f0: 600, f1: 1400, bob: 8 });
      } },
    { // Red Canyon: mesa after mesa in banded rock, two moons
      k: 2.7, amp: 250, size: 460, sharp: .8, rise: 220, bay: 320, thick: .5, mist: .5, peaks: [],
      build(K, o) {
        const B = ['#a8452c', '#d0683c', '#e08a50', '#b85434', '#c9744a'].map(C), s = C('#d87848'); terrain(K, o, (x, h, f, up, r) => up > .86 && h < 40 ? mix(s, B[1], r) : mix(B[Math.floor((h + 30 + 6 * r) / 22) % 5], B[1], r * .3)); [[-420, 700, 8], [430, 820, 9], [-560, 1100, 12], [600, 1280, 14], [-160, 1500, 13], [260, 1680, 15], [-760, 620, 9], [800, 760, 10]].forEach(([x, f, k], i) => K.model('MESA', x, land(o, x, f) - 12, -f, k, i)); [[-250, 1000, 9], [330, 1130, 10]].forEach(([x, f, k], i) => K.model('MARSARCH', x, land(o, x, f) - 4, -f, k, i)); sow(o, 22, 5, all, (x, f, h, q) => q < .6, (x, y, z, r) => K.model('DRILLRIG', x, y, z, 5 + r * 4, r * 6)); K.model('PLANETA', 640, 430, -2300, 17, .5); K.model('MOONROCK', -560, 520, -2300, 26, 2);
      } },
    { // Ring Road: riding the rings of a giant, its whole face filling one side of the sky
      k: 1, thick: .06, mist: 0, lift: 10, build(K) {
        K.model('PLANETA', -980, 60, -2050, 66, .35); K.model('PLANETB', 760, 360, -2350, 13, 1); spots(120, 9, 160, 1900, (x, f, r, i) => { const a = i % 4 === 0; K.model(a ? 'ASTEROIDB' : 'ASTEROID', x * 1.1, -90 + hash(i * 6.6) * 150 * (a ? 1.4 : 1), -f, 2.5 + r * r * 13, r * 6); }, 200); K.model('SATELLITE', 380, 90, -800, 16, .4); drift(17, 'MINERPOD', 6, { s: 9, v: 12, y0: -40, y1: 130, f0: 380, f1: 900 });
      } },
    { // Crystal World: violet hills grown over with crystal
      k: 4.2, amp: 240, size: 400, sharp: 1, rise: 220, bay: 320, thick: .75, mist: .5, peaks: [[-560, 960, 280, 320], [580, 1120, 300, 350], [-40, 1760, 260, 230]],
      build(K, o) {
        const a = C('#6a4fb8'), b = C('#4c3890'), g = ['#c45cff', '#5dffb0', '#38d6ff'].map(C); terrain(K, o, (x, h, f, up, r) => mix(a, b, r)); sow(o, 100, 4, all, (x, f, h, s) => h > 4 && s < 1.6, (x, y, z, r, i) => K.model(i % 3 ? 'SPACECRYSTAL' : 'SPACECRYSTALB', x, y - 5, z, 8 + r * 16, r * 6)); sow(o, 46, 14, all, (x, f, h, s) => h < 120 && s < .9, (x, y, z, r) => K.model('GLOWSHROOM', x, y - 2, z, 9 + r * 9, r * 6)); sow(o, 900, 24, all, (x, f, h) => h > 3 && fbm(x / 110, f / 110, 2) > .5, (x, y, z, r, i) => K.box(x, y, z, 2 + r * 2, 3 + r * 5, 2 + r * 2, r * 3, g[i % 3], null, 2)); K.model('PLANETA', 720, 420, -2300, 21, .4); drift(18, 'UFO', 4, { s: 8, v: 14, y0: 20, y1: 170, f0: 500, f1: 1100 });
      } },
    { // Event Horizon: the last city, towers round the edge of a black hole
      k: 6, thick: .22, mist: .25, build(K) {
        const c1 = C('#2c2c58'), c2 = C('#20204a'), T = ['#3a3a78', '#2c2c64', '#4a3a80'].map(C), g = ['#ff5ac8', '#46d8ff', '#ffb04a', '#a060ff'].map(C); spots(44, 7, 260, 1700, (x, f, r, i) => { K.cone(x, BASE - 40 + r * 60, -f, 60 + r * 40, -(70 + r * 60), 7, i % 2 ? c1 : c2); K.cone(x, BASE - 40 + r * 60, -f, 60 + r * 40, 6, 7, c1, 0, 0, 56 + r * 38); K.model('SPACETOWER', x, BASE - 36 + r * 60, -f, 4 + r * 6, r * 3); for (let j = 0; j < 4; j++) { const a = j * 1.57 + r * 5, h = 40 + hash(i * 3 + j) * 110, w = 15 + hash(i + j * 7) * 10; K.box(x + Math.cos(a) * 40, BASE - 36 + r * 60, -f + Math.sin(a) * 40, w, h, w, r, T[(i + j) % 3], c2, 1, hash(i * 5 + j)); K.box(x + Math.cos(a) * 40, BASE - 36 + r * 60 + h, -f + Math.sin(a) * 40, w * 1.05, 2.4, w * 1.05, r, g[(i + j) % 4], null, 2); } });
        for (let i = 0; i < 40; i++) { const a = i / 40 * 6.2832, b = (i + 1) / 40 * 6.2832, P = (q, r) => V(420 + Math.cos(q) * r, 210 + Math.sin(q) * r * .34, -1700 + Math.sin(q) * r); K.quad(P(a, 250), P(b, 250), P(b, 290), P(a, 290), i % 2 ? c1 : T[0], 0); K.quad(P(a, 292), P(b, 292), P(b, 297), P(a, 297), g[i % 4], 2); } K.model('SPACETOWER', 420, 150, -1700, 5);
        drift(19, 'UFO', 7, { s: 7, v: 22, y0: -30, y1: 170, f0: 380, f1: 1100 }); drift(19, 'MINERPOD', 5, { s: 8, v: 18, y0: -40, y1: 100, f0: 360, f1: 800 });
      } }
  ];
}
