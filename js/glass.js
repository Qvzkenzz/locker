/* Locker · Liquid Glass.
   Real refracting glass (js/glass-engine.js) for the app's cards, bars and buttons, in the app's own
   monochrome: white glass in Mono (light), black glass in Midnight (dark).

   Two canvases:
   - .lgc sits behind the page inside #app and holds the glass for cards and buttons. It lives in page
     space (it scrolls with the page, a little taller than the screen), so on phones the glass stays glued
     to its card even while the browser scrolls on its own thread.
   - .lgn sits inside the nav (sidebar on computers, floating pill bar on phones) and draws the bar and
     the sliding selection lens on a transparent canvas.
   Both refract the page's dot lattice, which is also drawn in CSS behind everything so the two always line up.
   Without WebGL, on software rendering, or if the device can't keep up, the app keeps its normal look (html.lg-off). */
(() => {
  'use strict';
  const root = document.documentElement;
  const app = document.getElementById('app');
  const side = app && app.querySelector('.side');
  const force = /[?&]glass=1/.test(location.search);
  const off = () => { root.classList.remove('lg-on'); root.classList.add('lg-off'); };
  if (typeof LG === 'undefined' || !app || !side || /[?&]glass=0/.test(location.search)) { off(); return; }
  const { Glass, Sp, Touch, Light, clamp, lerp } = LG;

  /* ---------------- canvases ---------------- */
  const wrap = document.createElement('div'); wrap.className = 'lgw'; wrap.setAttribute('aria-hidden', 'true');
  const cv = document.createElement('canvas'); cv.className = 'lgc'; wrap.appendChild(cv);
  const ncv = document.createElement('canvas'); ncv.className = 'lgn'; ncv.setAttribute('aria-hidden', 'true');
  app.prepend(wrap); side.prepend(ncv);
  const G = Glass(cv, 40), N = G && Glass(ncv, 8, { alpha: true });
  const soft = (() => { try { const gl = G && G.gl, ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return !!(ext && /swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))); } catch (e) { return false; } })();
  if (!G || !N || (soft && !force)) { wrap.remove(); ncv.remove(); off(); return; }
  root.classList.add('lg-on');

  /* ---------------- looks ----------------
     l / d = tint in light / dark (l1/d1 when sitting on a glass card, l3/d3 on the nav).
     press = scale while held, flex = gel stretch toward the finger, hov = extra tint on mouse hover */
  const INK_L = [.05, .05, .06, .9], INK_D = [.96, .96, .97, .92];
  const PRE = {
    side:  { frost: 0, l: [1, 1, 1, .46],  d: [.06, .06, .07, .58] },
    bar:   { frost: 0,  l: [1, 1, 1, .52],  d: [.07, .07, .08, .6] },
    card:  { frost: 0,  l: [1, 1, 1, .44],  d: [.07, .07, .08, .56], press: 1.006, hov: .04 },
    tile:  { frost: 0,  l: [1, 1, 1, .4],   d: [.09, .09, .1, .58], l3: [1, 1, 1, .5], d3: [.16, .16, .18, .6], press: 1.03, flex: 1, hov: .1 },
    btn:   { frost: 0,  l: [1, 1, 1, .5],   d: [.13, .13, .15, .62], l1: [1, 1, 1, .68], d1: [.2, .2, .23, .66], press: 1.08, flex: 1, hov: .12, mag: 1.04 },
    ink:   { frost: 0,  l: INK_L, d: INK_D, press: 1.08, flex: 1, mag: 1.04 },
    field: { frost: 0,  l: [1, 1, 1, .54],  d: [.1, .1, .12, .6], l1: [1, 1, 1, .7], d1: [.15, .15, .17, .64], press: 1.01, hov: .05 },
    sel:   { frost: 0,  l: INK_L, d: INK_D, ind: 1 },
  };
  /* what becomes glass. min = only on screens at least this wide (on phones these are flat) */
  const RULES = [
    ['.hmun', 'tile'], ['.hmg', 'tile'], ['.hmside', 'card', 861], ['.hmbtn', 'btn'], ['.hmmsg', 'btn'],
    ['#gList .gcard', 'tile'], ['#gList .tile .arr', 'btn'],
    ['.pcard', 'card'], ['#v-profile .panel', 'card'],
    ['.ctop', 'bar'], ['#chAdd', 'ink'], ['.cl', 'card', 861], ['.cvh', 'bar'],
    ['#cText', 'field'], ['.cin .cic', 'btn'], ['.cin .send', 'ink'], ['.rec .cic', 'btn'], ['.rec .send', 'ink'],
    ['.aih', 'card', 861], ['.aicomp', 'field'], ['.ai.home .aitop .ib', 'btn'],
  ];
  const P = 20;                       // dot lattice spacing (matches css/glass.css)
  const tone = () => (root.dataset.theme === 'dark' ? 'd' : 'l');

  /* ---------------- per-element state ---------------- */
  const ST = new WeakMap();
  const mkS = (el, p, L) => ({ el, p, L, r: 0, ds: 1, seen: false, start: 0, px: null, vx: 0,
    lens: new Sp(0, .55, 1), ps: new Sp(1, .32, .55), fx: new Sp(0, .36, .5), fy: new Sp(0, .36, .5),
    hold: new Sp(0, .3, .75), hov: new Sp(0, .22, 1) });
  const tintOf = (s, t) => { const p = s.p, k = s.L === 1 ? '1' : s.L === 3 ? '3' : '';
    return (k && p[t + k]) || p[t]; };
  const radius = el => { const b = getComputedStyle(el).borderTopLeftRadius; return b.includes('%') ? 9999 : parseFloat(b) || 0; };

  /* glass inside a scrolling panel melts away at the panel's edges instead of floating over the header */
  const clipOf = (el, r) => {
    const sc = el.closest('.aiscroll'); if (!sc) return 1;
    const q = sc.getBoundingClientRect(), h = Math.max(1, Math.min(32, r.height));
    return clamp(Math.min((r.bottom - q.top) / h, (q.bottom - r.top) / h), 0, 1);
  };
  let items = [];
  function scan() {
    const wide = innerWidth >= 861, seen = new Set(), next = [];
    for (const [sel, g, min] of RULES) {
      if (min && !wide) continue;
      for (const el of app.querySelectorAll(sel)) {
        if (seen.has(el) || side.contains(el)) continue;
        seen.add(el); el.dataset.g = g;
      }
    }
    for (const el of app.querySelectorAll('[data-g]')) {
      if (!seen.has(el)) { delete el.dataset.g; if (el.style.scale) el.style.scale = ''; ST.delete(el); continue; }
      const up = el.parentElement && el.parentElement.closest('[data-g]');
      let s = ST.get(el);
      const L = up ? 1 : 0;
      if (!s || s.p !== PRE[el.dataset.g] || s.L !== L) { s = mkS(el, PRE[el.dataset.g], L); ST.set(el, s); }
      s.r = radius(el);
      next.push(s);
    }
    items = next;
    measureNav();
    wake(600);
  }

  /* ---------------- nav: the bar, the lens that slides to the open tab, and the "me" tile ---------------- */
  const nav = { bar: mkS(side, PRE.side, 2), me: null, lens: { x: new Sp(0, .42, .74), y: new Sp(0, .42, .74), w: new Sp(0, .42, .8), h: new Sp(0, .42, .8),
    hold: new Sp(0, .3, .75), on: new Sp(0, .4, 1), init: false, px: 0, py: 0, vx: 0, vy: 0, r: 12 } };
  nav.bar.lens.snap(1); nav.bar.seen = true;
  function measureNav() {
    const phone = innerWidth < 861;
    nav.bar.p = phone ? PRE.bar : PRE.side; nav.bar.r = radius(side);
    const me = side.querySelector('.me');
    if (me && !nav.me) { nav.me = mkS(me, PRE.tile, 3); nav.me.lens.snap(1); nav.me.seen = true; }
    if (nav.me) nav.me.r = radius(me);
    const on = side.querySelector('.nav.on'); if (on) nav.lens.r = radius(on);
  }

  /* ---------------- background: the dot lattice ---------------- */
  const bgc = document.createElement('canvas'), nbgc = document.createElement('canvas');
  function lattice(c, w, h, k) {
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d'), cs = getComputedStyle(root);
    g.fillStyle = cs.getPropertyValue('--bg').trim() || '#f5f5f6'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = cs.getPropertyValue('--lgdot').trim() || '#d4d4d8';
    g.setTransform(k, 0, 0, k, 0, 0);
    g.beginPath();
    for (let y = P / 2; y < h + P; y += P) for (let x = P / 2; x < w + P; x += P) { g.moveTo(x + 1.45, y); g.arc(x, y, 1.45, 0, 6.2832); }
    g.fill();
  }
  let W = 1, CH = 1, H = 1, over = 0, NW = 1, NH = 1, maxDpr = Math.min(2, root.classList.contains('lite') ? 1 : 1.75), Tc = -1;
  function paint() { lattice(bgc, W, CH + P, Math.min(G.dpr, 1.5)); G.setBg(bgc, W, CH + P); }
  function npaint() { lattice(nbgc, NW + P, NH + P, Math.min(N.dpr, 2)); N.setBg(nbgc, NW + P, NH + P); }
  function resize() {
    H = innerHeight; over = Math.round(H * .3); CH = H + 2 * over;
    cv.style.height = CH + 'px';
    [W] = G.resize(maxDpr);
    paint(); Tc = -1;
    [NW, NH] = N.resize(2); npaint();
    measureNav(); for (const s of items) s.r = radius(s.el);
    wake(400);
  }

  /* ---------------- render loop (only runs while something moves) ---------------- */
  let wakeUntil = 0, running = false, last = 0, pressed = null, hovS = null, slow = 0, dead = false;
  const T = Touch(), Lt = Light(); let tvx = 0, tvy = 0;
  function wake(ms) {
    if (dead) return;
    wakeUntil = Math.max(wakeUntil, performance.now() + ms);
    if (!running && !document.hidden) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  }
  const opac = el => { let o = +getComputedStyle(el).opacity; for (let n = el.parentElement; n && n !== app; n = n.parentElement) { const v = n.style.opacity; if (v !== '') o *= +v; } return o; };
  const step = (s, dt) => { let b = false; for (const k of ['lens', 'ps', 'fx', 'fy', 'hold', 'hov']) { const sp = s[k]; if (sp.busy) { b = true; sp.step(dt); } } return b; };

  /* one glass shape from an element's box, with press, gel flex, hover and long-press */
  function shapeOf(s, r, ox, oy, t, dt, lensMul) {
    const k = clamp(s.hold.x, 0, 1.2), hv = s.hov.x;
    const sc = s.ps.x * (1 + .1 * k) * (1 + (s.p.flex ? .03 : 0) * hv);
    if (s.p.flex) { const d = Math.abs(sc - 1) < .0005 ? 1 : sc; if (d !== s.ds) { s.el.style.scale = d === 1 ? '' : d.toFixed(4); s.ds = d; } }
    let w = r.width / s.ds, h = r.height / s.ds;
    const fx = s.fx.x, fy = s.fy.x;
    w = w * sc + Math.abs(fx) * .9; h = h * sc + Math.abs(fy) * .6 - Math.abs(fx) * .12;
    let tt = tintOf(s, t);
    if (k > .001 || hv > .001) tt = [tt[0], tt[1], tt[2], clamp(tt[3] * (1 - .6 * clamp(k, 0, 1)) + (s.p.hov || 0) * hv, 0, .97)];
    return { x: r.left + r.width / 2 - ox + fx, y: r.top + r.height / 2 - oy + fy, w, h, r: Math.min(s.r * sc, h / 2, w / 2), layer: s.L,
      frost: s.p.frost * (1 - .6 * clamp(k, 0, 1)), mag: (s.p.mag || 1) + .24 * k, tint: tt, lens: clamp(s.lens.x * lensMul, 0, 1), thick: 1 + .3 * k, s };
  }

  const shapes = [], nshapes = [];
  function frame(now) {
    const dt = Math.min(.05, Math.max(.001, (now - last) / 1000)); last = now;
    if (dead) return;
    if (document.hidden || !app.classList.contains('show')) { running = false; return; }
    let busy = now < wakeUntil || !!pressed || T.busy || Lt.busy;
    const t = tone(), ar = app.getBoundingClientRect();

    /* the page canvas follows the screen through the page, with room to spare above and below */
    const want = clamp(Math.round(-ar.top - over), 0, Math.max(0, Math.round(ar.height) - CH));
    if (want !== Tc) { Tc = want; cv.style.transform = `translate3d(0,${Tc}px,0)`; }
    const ox = ar.left, oy = ar.top + Tc;
    const [tch, tr] = T.get(dt), light = Lt.get(dt);

    shapes.length = 0;
    let i = 0;
    for (const s of items) {
      const el = s.el, r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) { s.seen = false; continue; }
      const y = r.top - oy;
      if (y + r.height < -30 || y > CH + 30) continue;
      if (!s.seen) { s.seen = true; s.lens.snap(0); s.lens.t = 1; s.start = now + Math.min(i++, 12) * 40; s.ps.snap(.96); }
      if (now < s.start) { busy = true; continue; }
      if (s !== pressed && s.ps.t !== 1) s.ps.t = 1;
      if (step(s, dt)) busy = true;
      const o = opac(el) * clipOf(el, r); if (o < .01) continue;
      shapes.push(shapeOf(s, r, ox, oy, t, dt, o));
    }
    /* more shapes than this GPU can draw: the smallest fall back to CSS frosted glass */
    if (shapes.length > G.maxN) {
      const keep = new Set(shapes.slice().sort((a, b) => b.w * b.h - a.w * a.h).slice(0, G.maxN));
      for (const sh of shapes) sh.s.el.classList.toggle('lg-miss', !keep.has(sh));
      const k = shapes.filter(sh => keep.has(sh)); shapes.length = 0; shapes.push(...k);
    } else for (const sh of shapes) if (sh.s.el.classList.contains('lg-miss')) sh.s.el.classList.remove('lg-miss');
    shapes.sort((a, b) => a.layer - b.layer);
    G.draw(shapes, { K: 7, light, touch: [tch[0] - ox, tch[1] - oy, tch[2]], touchR: tr, off: [0, Tc % P], shadow: t === 'd' ? [.34, 0] : [.11, 0] });

    /* the nav */
    const nr = ncv.getBoundingClientRect();
    nshapes.length = 0;
    if (nr.width > 2) {
      const sr = side.getBoundingClientRect();
      if (step(nav.bar, dt)) busy = true;
      nshapes.push(shapeOf(nav.bar, sr, nr.left, nr.top, t, dt, 1));
      if (nav.me) { const mr = nav.me.el.getBoundingClientRect(); if (mr.width > 1) { if (step(nav.me, dt)) busy = true; nshapes.push(shapeOf(nav.me, mr, nr.left, nr.top, t, dt, 1)); } }
      const on = side.querySelector('.nav.on'), L = nav.lens;
      if (on) {
        const q = on.getBoundingClientRect(), cx = q.left + q.width / 2 - nr.left, cy = q.top + q.height / 2 - nr.top;
        if (!L.init) { L.x.snap(cx); L.y.snap(cy); L.w.snap(q.width); L.h.snap(q.height); L.on.snap(0); L.init = true; }
        L.x.t = cx; L.y.t = cy; L.w.t = q.width; L.h.t = q.height; L.on.t = 1;
      } else L.on.t = 0;
      for (const k of ['x', 'y', 'w', 'h', 'hold', 'on']) if (L[k].busy) { busy = true; L[k].step(dt); }
      if (L.init && L.on.x > .003) {
        /* the lens stretches along its motion, like a drop of liquid */
        L.vx = lerp(L.vx, (L.x.x - L.px) / dt, .45); L.vy = lerp(L.vy, (L.y.x - L.py) / dt, .45); L.px = L.x.x; L.py = L.y.x;
        const sx = Math.min(.28, Math.abs(L.vx) * .0008), sy = Math.min(.28, Math.abs(L.vy) * .0008);
        if (sx + sy > .004) busy = true;
        const k = clamp(L.hold.x, 0, 1.2), g = 1 + .08 * k;
        const w = L.w.x * g * (1 + sx - sy * .3), h = L.h.x * g * (1 + sy - sx * .4);
        const base = t === 'd' ? INK_D : INK_L;
        nshapes.push({ x: L.x.x, y: L.y.x, w, h, r: Math.min(L.r * g, w / 2, h / 2), layer: 3, frost: 1, mag: 1 + .22 * k,
          tint: [base[0], base[1], base[2], base[3] * (1 - .38 * clamp(k, 0, 1))], lens: clamp(L.on.x, 0, 1), thick: 1 + .3 * k });
      }
      const noff = [(((nr.left - ar.left) % P) + P) % P, (((nr.top - ar.top) % P) + P) % P];
      N.draw(nshapes, { K: 7, light, touch: [tch[0] - nr.left, tch[1] - nr.top, tch[2]], touchR: tr, off: noff, shadow: t === 'd' ? [0, .5] : [0, .2] });
    }

    /* stay smooth: if frames are slow, lower the glass resolution (text is DOM, it stays sharp);
       if even that can't keep up, go back to the plain look */
    if (busy && dt > 1 / 40 && dt < .05) {
      if (++slow > 45) { slow = 0; if (maxDpr > 1) { maxDpr = Math.max(1, maxDpr - .5); resize(); } else if (!force) { shutdown(); return; } }
    } else slow = Math.max(0, slow - 1);
    if (busy) requestAnimationFrame(frame); else running = false;
  }

  function shutdown() {
    dead = true; running = false;
    for (const s of items) { s.el.style.scale = ''; s.el.classList.remove('lg-miss'); delete s.el.dataset.g; }
    wrap.remove(); ncv.remove(); off(); mo.disconnect();
  }

  /* ---------------- input ---------------- */
  function flexTo(s, x, y) {
    if (!s.p.flex) return;
    const r = s.el.getBoundingClientRect();
    s.fx.t = clamp((x - (r.left + r.width / 2)) * .06, -8, 8);
    s.fy.t = clamp((y - (r.top + r.height / 2)) * .08, -5, 5);
  }
  function release() {
    if (pressed) { pressed.ps.t = 1; pressed.fx.t = 0; pressed.fy.t = 0; pressed = null; }
    nav.lens.hold.t = 0; T.up(); wake(900);
  }
  document.addEventListener('pointerdown', e => {
    if (!app.contains(e.target)) return;
    Lt.point(e.clientX, innerWidth);
    const n = e.target.closest('.nav');
    if (n && side.contains(n)) { nav.lens.hold.t = 1; T.down(e.clientX, e.clientY); }
    const g = e.target.closest('[data-g]');
    if (g && !e.target.closest('input,textarea')) { const s = ST.get(g); if (s && s.p.press) { pressed = s; s.ps.t = s.p.press; flexTo(s, e.clientX, e.clientY); T.down(e.clientX, e.clientY); } }
    wake(700);
  }, true);
  document.addEventListener('pointermove', e => {
    Lt.point(e.clientX, innerWidth);
    if (pressed) {
      flexTo(pressed, e.clientX, e.clientY); T.move(e.clientX, e.clientY);
      /* a finger that starts scrolling isn't pressing any more */
      if (e.pointerType !== 'mouse') { const r = pressed.el.getBoundingClientRect(); if (e.clientY < r.top - 12 || e.clientY > r.bottom + 12) release(); }
    }
    wake(e.pointerType === 'mouse' ? 250 : 400);
  }, { passive: true });
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);
  document.addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse') return;
    const g = e.target.closest && e.target.closest('[data-g]'), s = g && ST.get(g);
    const h = s && s.p.hov ? s : null;
    if (h === hovS) return;
    if (hovS) hovS.hov.t = 0;
    hovS = h; if (h) h.hov.t = 1;
    wake(500);
  });
  root.addEventListener('pointerleave', () => { if (hovS) { hovS.hov.t = 0; hovS = null; wake(500); } });

  /* ---------------- anything that moves the page wakes the renderer ---------------- */
  addEventListener('scroll', () => wake(250), { passive: true });
  document.addEventListener('scroll', () => wake(250), { capture: true, passive: true });
  app.addEventListener('transitionrun', () => wake(700));
  app.addEventListener('animationstart', () => wake(900));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(300); });
  let scanQ = false;
  const mo = new MutationObserver(list => {
    let rescan = false, ms = 120;
    for (const m of list) {
      if (m.type === 'childList') { if (m.target !== wrap && !(m.target === side && [...m.addedNodes].includes(ncv))) rescan = true; }
      else if (m.attributeName === 'class') ms = 1400;   // views, tabs and open/closed states
    }
    if (rescan && !scanQ) { scanQ = true; requestAnimationFrame(() => { scanQ = false; scan(); }); }
    wake(ms);
  });
  mo.observe(app, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style'] });
  new MutationObserver(() => { paint(); npaint(); measureNav(); wake(700); }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  let rq = 0;
  addEventListener('resize', () => { cancelAnimationFrame(rq); rq = requestAnimationFrame(() => { resize(); scan(); }); });
  new ResizeObserver(() => { if (Math.abs(cv.clientWidth - W) > 1) resize(); }).observe(wrap);
  new ResizeObserver(() => { if (Math.abs(ncv.clientWidth - NW) > 1 || Math.abs(ncv.clientHeight - NH) > 1) { [NW, NH] = N.resize(2); npaint(); wake(300); } }).observe(ncv);
  for (const c of [cv, ncv]) c.addEventListener('webglcontextlost', e => { e.preventDefault(); shutdown(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { scan(); });

  resize(); scan();
  window.LGX = { wake, scan, get on() { return !dead; } };
})();
