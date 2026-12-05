/* Locker · Liquid Glass, on the nav only (sidebar on computers, floating pill bar on phones).
   The real page shows through the bar: CSS blurs and brightens what's behind it, and in Chromium browsers
   an SVG displacement map bends it at the rim like thick glass. On top, a small WebGL canvas
   (js/glass-engine.js, overlay mode) draws the glass itself: tint, rim light, specular highlights that
   lean toward the pointer, a glow under the finger, and the liquid lens that slides to the open tab,
   stretches as it moves and magnifies the icons it passes over.
   Everything else in the app keeps its normal look. Without WebGL, or on software rendering, the nav
   keeps its normal look too (html.lg-off). */
(() => {
  'use strict';
  const root = document.documentElement;
  const app = document.getElementById('app');
  const side = app && app.querySelector('.side');
  const force = /[?&]glass=1/.test(location.search);
  const off = () => { root.classList.remove('lg-on', 'lg-ref'); root.classList.add('lg-off'); };
  if (typeof LG === 'undefined' || !app || !side || /[?&]glass=0/.test(location.search)) { off(); return; }
  const { Glass, Sp, Touch, Light, clamp, lerp } = LG;

  /* ---------------- the canvas ---------------- */
  const ncv = document.createElement('canvas'); ncv.className = 'lgn'; ncv.setAttribute('aria-hidden', 'true');
  side.prepend(ncv);
  const N = Glass(ncv, 8, { alpha: true, over: true });
  const soft = (() => { try { const gl = N && N.gl, ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return !!(ext && /swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))); } catch (e) { return false; } })();
  if (!N || (soft && !force)) { ncv.remove(); off(); return; }
  { const one = document.createElement('canvas'); one.width = one.height = 1; N.setBg(one, 1, 1); }
  root.classList.add('lg-on');

  /* ---------------- refraction of the real page at the rim (Chromium only: other engines ignore
     SVG filters in backdrop-filter, so they get the blur without the bend) ---------------- */
  const ua = navigator.userAgent;
  const canBend = /Chrom(e|ium)\/\d+/.test(ua) && !/iPhone|iPad|iPod/.test(ua) && CSS.supports('backdrop-filter', 'url(#a) blur(1px)');
  const NS = 'http://www.w3.org/2000/svg';
  let fe = null, fimg = null, fmap = null, bendKey = '';
  if (canBend) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    svg.innerHTML = '<filter id="lgBend" x="0" y="0" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">' +
      '<feImage result="map" preserveAspectRatio="none"/><feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G"/></filter>';
    document.body.appendChild(svg);
    fe = svg.querySelector('filter'); fimg = svg.querySelector('feImage'); fmap = svg.querySelector('feDisplacementMap');
    root.classList.add('lg-ref');
  }
  /* a displacement map for a rounded box: flat in the middle, bending harder toward the rim */
  function bendMap(w, h, r) {
    const key = w + 'x' + h + 'x' + r; if (key === bendKey) return; bendKey = key;
    const k = 1, W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'), im = g.createImageData(W, H), d = im.data;
    const bx = w / 2, by = h / 2, rr = Math.min(r, bx, by), bev = Math.min(24, rr + 6, Math.min(bx, by));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const px = (x + .5) / k - bx, py = (y + .5) / k - by;
      const qx = Math.abs(px) - bx + rr, qy = Math.abs(py) - by + rr;
      const mx = Math.max(qx, 0), my = Math.max(qy, 0), ol = Math.hypot(mx, my);
      const sd = ol + Math.min(Math.max(qx, qy), 0) - rr;          // < 0 inside
      let nx = 0, ny = 0;
      if (ol > 0) { nx = mx / ol * Math.sign(px); ny = my / ol * Math.sign(py); }
      else if (qx > qy) nx = Math.sign(px); else ny = Math.sign(py);
      const t = clamp(1 + sd / bev, 0, 1), m = t * t * (3 - 2 * t);    // 0 in the middle, 1 at the rim
      const i = (y * W + x) * 4;
      d[i] = 128 + Math.round(-nx * m * 127); d[i + 1] = 128 + Math.round(-ny * m * 127); d[i + 2] = 128; d[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    for (const [a, v] of [['width', w], ['height', h]]) { fe.setAttribute(a, v); fimg.setAttribute(a, v); }
    fimg.setAttribute('x', 0); fimg.setAttribute('y', 0);
    fimg.setAttribute('href', c.toDataURL());
    fmap.setAttribute('scale', Math.round(Math.min(28, bev * 1.1)));
  }

  /* ---------------- looks ----------------
     bar: the glass body over the blurred page. lens: the selection, a darker drop of glass;
     while held or moving it clears and grows, like Apple's tab bar. */
  const PRE = {
    side: { l: [1, 1, 1, .62], d: [.09, .09, .1, .62] },
    bar:  { l: [1, 1, 1, .4],  d: [.07, .07, .08, .5] },
    me:   { l: [1, 1, 1, .5],  d: [1, 1, 1, .06] },
  };
  const LENS = { l: [.05, .05, .07, .065], d: [1, 1, 1, .12] };
  const tone = () => (root.dataset.theme === 'dark' ? 'd' : 'l');
  const radius = el => { const b = getComputedStyle(el).borderTopLeftRadius; return b.includes('%') ? 9999 : parseFloat(b) || 0; };

  const bar = { r: 26, on: new Sp(0, .55, 1) };
  const me = { el: null, r: 18, on: new Sp(0, .55, 1) };
  const L = { x: new Sp(0, .42, .72), y: new Sp(0, .42, .72), w: new Sp(0, .42, .8), h: new Sp(0, .42, .8),
    hold: new Sp(0, .3, .7), on: new Sp(0, .4, 1), init: false, px: 0, py: 0, vx: 0, vy: 0, r: 12 };
  const navs = [...side.querySelectorAll('.nav')];
  const icoS = new Map(navs.map(n => [n, 1]));
  function measure() {
    bar.r = radius(side);
    me.el = side.querySelector('.me'); if (me.el) me.r = radius(me.el);
    const on = side.querySelector('.nav.on'); if (on) L.r = radius(on);
    if (fe) { const r = side.getBoundingClientRect(); if (r.width > 2) bendMap(Math.round(r.width), Math.round(r.height), Math.min(bar.r, r.height / 2, r.width / 2)); }
  }

  /* ---------------- render loop (only runs while something moves) ---------------- */
  let wakeUntil = 0, running = false, last = 0, slow = 0, dead = false;
  const T = Touch(), Lt = Light();
  function wake(ms) {
    if (dead) return;
    wakeUntil = Math.max(wakeUntil, performance.now() + ms);
    if (!running && !document.hidden) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  }
  const box = (r, nr) => ({ x: r.left + r.width / 2 - nr.left, y: r.top + r.height / 2 - nr.top, w: r.width, h: r.height });
  const shapes = [];
  function frame(now) {
    const dt = Math.min(.05, Math.max(.001, (now - last) / 1000)); last = now;
    if (dead) return;
    if (document.hidden) { running = false; return; }
    const busy = paint(now, dt);
    /* stay smooth: a device that can't keep up gets the plain nav back */
    if (busy && dt > 1 / 30 && dt < .05) { if (++slow > 60 && !force) { shutdown(); return; } } else slow = Math.max(0, slow - 1);
    if (busy) requestAnimationFrame(frame); else running = false;
  }
  function paint(now, dt) {
    let busy = now < wakeUntil || T.busy || Lt.busy;
    const t = tone(), nr = ncv.getBoundingClientRect();
    shapes.length = 0;
    if (nr.width > 2) {
      const [tch, tr] = T.get(dt), light = Lt.get(dt);
      bar.on.t = 1; if (bar.on.busy) { busy = true; bar.on.step(dt); }
      const sr = side.getBoundingClientRect(), b = box(sr, nr), phone = innerWidth < 861;
      shapes.push({ ...b, r: Math.min(bar.r, b.h / 2, b.w / 2), layer: 2, tint: (phone ? PRE.bar : PRE.side)[t], lens: bar.on.x, thick: 1 });
      if (me.el) {
        const mr = me.el.getBoundingClientRect();
        if (mr.width > 1) { me.on.t = 1; if (me.on.busy) { busy = true; me.on.step(dt); } const m = box(mr, nr);
          shapes.push({ ...m, r: Math.min(me.r, m.h / 2), layer: 3, tint: PRE.me[t], lens: me.on.x, thick: .8 }); }
      }
      const on = side.querySelector('.nav.on');
      if (on) {
        const q = box(on.getBoundingClientRect(), nr);
        if (!L.init) { L.x.snap(q.x); L.y.snap(q.y); L.w.snap(q.w); L.h.snap(q.h); L.on.snap(0); L.init = true; L.px = q.x; L.py = q.y; }
        L.x.t = q.x; L.y.t = q.y; L.w.t = q.w; L.h.t = q.h; L.on.t = 1; L.r = radius(on);
      } else L.on.t = 0;
      for (const k of ['x', 'y', 'w', 'h', 'hold', 'on']) if (L[k].busy) { busy = true; L[k].step(dt); }
      let mv = 0;
      if (L.init && L.on.x > .003) {
        /* the lens stretches along its motion, like a drop of liquid, and clears up while it moves */
        L.vx = lerp(L.vx, (L.x.x - L.px) / dt, .45); L.vy = lerp(L.vy, (L.y.x - L.py) / dt, .45); L.px = L.x.x; L.py = L.y.x;
        const sx = Math.min(.26, Math.abs(L.vx) * .0007), sy = Math.min(.26, Math.abs(L.vy) * .0007);
        if (sx + sy > .004) busy = true;
        const k = clamp(L.hold.x, 0, 1.2); mv = clamp(Math.max(k, (sx + sy) * 5), 0, 1);
        const g = 1 + .12 * k + .06 * mv;
        const w = L.w.x * g * (1 + sx - sy * .3), h = L.h.x * g * (1 + sy - sx * .4);
        const base = LENS[t];
        shapes.push({ x: L.x.x, y: L.y.x, w, h, r: Math.min(L.r * g, w / 2, h / 2), layer: 3,
          tint: [base[0], base[1], base[2], base[3] * (1 - .7 * mv)], lens: clamp(L.on.x, 0, 1), thick: 1 + .5 * mv });
        /* icons under the moving lens swell, as if seen through it */
        const lx0 = L.x.x - w / 2 + nr.left, lx1 = L.x.x + w / 2 + nr.left, ly0 = L.y.x - h / 2 + nr.top, ly1 = L.y.x + h / 2 + nr.top;
        for (const n of navs) {
          const svg = n.firstElementChild; if (!svg) continue;
          const r = svg.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          const inside = cx > lx0 && cx < lx1 && cy > ly0 && cy < ly1 ? 1 : 0;
          const s = 1 + .16 * mv * inside, o = icoS.get(n);
          if (Math.abs(s - o) > .002) { icoS.set(n, s); svg.style.scale = s === 1 ? '' : s.toFixed(3); }
        }
      }
      if (!mv) for (const n of navs) if (icoS.get(n) !== 1) { icoS.set(n, 1); n.firstElementChild.style.scale = ''; }
      N.draw(shapes, { K: 7, light, touch: [tch[0] - nr.left, tch[1] - nr.top, tch[2]], touchR: tr, shadow: t === 'd' ? [0, .5] : [0, .16] });
    }
    return busy;
  }

  function shutdown() {
    dead = true; running = false;
    for (const n of navs) if (n.firstElementChild) n.firstElementChild.style.scale = '';
    ncv.remove(); off(); mo.disconnect();
  }

  /* ---------------- input ---------------- */
  const release = () => { L.hold.t = 0; T.up(); wake(900); };
  side.addEventListener('pointerdown', e => {
    Lt.point(e.clientX, innerWidth);
    if (e.target.closest('.nav')) { L.hold.t = 1; T.down(e.clientX, e.clientY); }
    wake(700);
  });
  document.addEventListener('pointermove', e => {
    Lt.point(e.clientX, innerWidth);
    if (T.busy) T.move(e.clientX, e.clientY);
    if (L.hold.t || Lt.busy) wake(e.pointerType === 'mouse' ? 250 : 400);
  }, { passive: true });
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);

  /* ---------------- anything that changes the nav wakes the renderer ---------------- */
  const mo = new MutationObserver(() => { measure(); wake(1200); });
  mo.observe(side, { subtree: true, attributes: true, attributeFilter: ['class'] });
  mo.observe(app, { attributes: true, attributeFilter: ['class'] });
  app.addEventListener('transitionrun', e => { if (side.contains(e.target) || e.target === app) wake(700); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(300); });
  new MutationObserver(() => wake(500)).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  /* resizing the canvas wipes it, and this runs after the frame was drawn: draw again right away, so the
     bar keeps its glass (edges included) the whole time the sidebar grows or shrinks */
  const fit = () => { N.resize(2); measure(); if (!dead && !document.hidden) paint(performance.now(), .001); wake(400); };
  new ResizeObserver(fit).observe(side);
  addEventListener('resize', fit);
  ncv.addEventListener('webglcontextlost', e => { e.preventDefault(); shutdown(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);

  fit();
  window.LGX = { wake, get on() { return !dead; } };
})();
