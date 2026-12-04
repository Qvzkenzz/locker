/* Locker mockups: Liquid Glass layer.
   Every element with data-g="..." gets a real refracting glass shape drawn behind it on #lgc (see glass-engine.js).
   Layers come from where the element sits: bars and sidebars are layer 2, things on a bar or sidebar 3,
   things on a card 1, everything else in the page 0.
   Scrolling is done here (momentum + rubber band) so the glass and the page move in the same frame on every device.
   Without WebGL the page falls back to CSS frosted glass with normal scrolling (html.lg-off). */
(() => {
  'use strict';
  const root = document.documentElement;
  const cv = document.getElementById('lgc');
  const { Glass, Sp, Touch, Light, clamp, lerp, rubber, reduce } = LG;
  const darkMQ = matchMedia('(prefers-color-scheme: dark)');

  /* each design: wallpaper photo, light/dark glass, and a veil so text on the wallpaper stays readable */
  const CFG = {
    d1: { wall: 'img/wall-1.webp', tone: 'l', veil: [247, 247, 245, .38], pos: [.5, .55] },
    d2: { wall: 'img/wall-2.webp', tone: 'l', veil: [242, 238, 230, .55], pos: [.5, .5] },
    d3: { wall: 'img/wall-3.webp', tone: 'd', veil: [8, 8, 12, .4], pos: [.5, .5] },
    d4: { wall: 'img/wall-4.webp', tone: 'l', veil: [255, 244, 224, .5], pos: [.5, .5] },
    d5: { wall: 'img/wall-5.webp', tone: 'l', veil: [242, 242, 247, .4], pos: [.42, .5], soft: 5, dark: { tone: 'd', veil: [0, 0, 0, .56] } },
  };
  const cfgOf = sec => { const c = CFG[sec.id]; return c.dark && darkMQ.matches ? { ...c, ...c.dark } : c; };

  /* glass looks. l/d = tint on light/dark designs (l3/d3 when sitting on a bar or sidebar).
     press = scale while held. flex = gel stretch toward the finger. hov = extra tint on mouse hover */
  const PRE = {
    bar:   { frost: 3,   l: [.98, .98, .99, .56], d: [.06, .06, .08, .54], press: 1 },
    side:  { frost: 20,  l: [.99, .99, 1, .54],   d: [.07, .07, .09, .52], press: 1 },
    card:  { frost: 18,  l: [.99, .99, 1, .54],   d: [.08, .08, .1, .5],   press: 1.012, hov: .05 },
    tile:  { frost: 6,   l: [1, 1, 1, .4],        d: [.14, .14, .17, .55], l3: [1, 1, 1, .5], d3: [.2, .2, .24, .6], press: 1.05, flex: 1, hov: .12 },
    btn:   { frost: 3,   l: [1, 1, 1, .46],       d: [.16, .16, .19, .55], l3: [1, 1, 1, .56], d3: [.2, .2, .24, .62], press: 1.08, flex: 1, hov: .14, mag: 1.04 },
    field: { frost: 2,   l: [1, 1, 1, .54],       d: [0, 0, 0, .36],       l3: [1, 1, 1, .6], d3: [.16, .16, .19, .6], press: 1.012, hov: .06 },
    sel:   { frost: 1,   l: [1, 1, 1, .78],       d: [1, 1, 1, .24],       press: 1, ind: 1 },
  };
  const NAVS = '.s1-nav,.s1-tab,.n-tabs,.n-tab,.b-nav,.b-tab,.i-nav,.i-tab';

  const G = cv ? Glass(cv, 48) : null;
  root.classList.add('lgx', G ? 'lg-on' : 'lg-off');

  /* ---------------- per-element glass state ---------------- */
  const ST = new WeakMap();
  function layerOf(el, g) {
    if (g === 'bar' || g === 'side') return 2;
    const up = el.parentElement;
    if (up.closest('[data-bar],[data-g="side"]')) return 3;
    return up.closest('[data-g]') ? 1 : 0;
  }
  function S(el) {
    let s = ST.get(el);
    if (!s) {
      const g = el.dataset.g, p = PRE[g] || PRE.card;
      s = { el, p, L: layerOf(el, g), r: 0, ds: 1, start: 0, px: null, vx: 0,
        lens: new Sp(0, .55, 1), ps: new Sp(1, .32, .55), fx: new Sp(0, .36, .5), fy: new Sp(0, .36, .5),
        hold: new Sp(0, .3, .75), hov: new Sp(0, .22, 1),
        thick: el.dataset.thick ? +el.dataset.thick : 1,
        tint: el.dataset.tint ? el.dataset.tint.split(',').map(Number) : null };
      ST.set(el, s);
    }
    return s;
  }
  const tintOf = (s, tone) => s.tint || (s.L === 3 && s.p.l3 ? (tone === 'd' ? s.p.d3 : s.p.l3) : (tone === 'd' ? s.p.d : s.p.l));

  /* ---------------- CSS-only glass (no WebGL, or more shapes than this GPU can draw) ---------------- */
  function fallbackStyle(el, tone, on) {
    if (!on) { el.style.background = ''; el.style.backdropFilter = el.style.webkitBackdropFilter = ''; return; }
    const s = S(el), t = tintOf(s, tone);
    const a = Math.min(.94, t[3] + (s.tint ? .04 : .2));
    el.style.background = `rgba(${t[0] * 255 | 0},${t[1] * 255 | 0},${t[2] * 255 | 0},${a})`;
    el.style.backdropFilter = el.style.webkitBackdropFilter = `blur(${Math.max(10, s.p.frost * 1.5)}px) saturate(1.6)`;
  }

  /* ---------------- scrolling: momentum, rubber band, wheel, keys ---------------- */
  class Scroller {
    constructor(sec) {
      this.sec = sec; this.w = sec.querySelector('.scw'); this.c = sec.querySelector('.sc');
      this.y = 0; this.v = 0; this.tg = null; this.drag = false; this.m = 0; this.seen = -1e9;
      const bar = document.createElement('div'); bar.className = 'lg-sbar'; bar.setAttribute('aria-hidden', 'true'); bar.innerHTML = '<i></i>';
      sec.appendChild(bar); this.bar = bar; this.thumb = bar.firstChild;
      /* the browser may scroll the clipped wrapper itself (focus, find-in-page): hand that to our scroller */
      this.w.addEventListener('scroll', () => {
        const st = this.w.scrollTop; if (!st) return;
        this.w.scrollTop = 0; this.set(clamp(this.y + st, 0, this.measure())); wake(400);
      });
    }
    measure() { this.m = Math.max(0, this.c.offsetHeight - this.w.clientHeight); return this.m; }
    set(y) { this.y = y; this.c.style.transform = `translate3d(0,${-Math.round(y * 2) / 2}px,0)`; this.seen = performance.now(); }
    to(y, smooth = true) { y = clamp(y, 0, this.measure()); this.v = 0; if (smooth && !reduce) this.tg = y; else { this.tg = null; this.set(y); } }
    step(dt) {
      if (this.drag) return true;
      const m = this.measure();
      let moving = true;
      if (this.tg != null) {
        const ny = this.y + (this.tg - this.y) * (1 - Math.exp(-dt * 14));
        if (Math.abs(this.tg - ny) < .4) { this.set(this.tg); this.tg = null; } else this.set(ny);
      } else if (Math.abs(this.v) > 6) {
        const ny = this.y + this.v * dt;
        this.v *= Math.pow(.998, dt * 1000);
        if (ny < 0 || ny > m) this.v *= Math.exp(-dt * 24);
        this.set(ny);
      } else if (this.y < 0 || this.y > m) {
        const t = clamp(this.y, 0, m), ny = this.y + (t - this.y) * (1 - Math.exp(-dt * 12));
        this.v = 0; this.set(Math.abs(t - ny) < .3 ? t : ny);
      } else { this.v = 0; moving = false; }
      this.updateBar(m);
      return moving || this.bar.classList.contains('on');
    }
    updateBar(m) {
      const vis = performance.now() - this.seen < 800 && m > 4;
      if (vis !== this.bar.classList.contains('on')) this.bar.classList.toggle('on', vis);
      if (!vis) return;
      const track = this.bar.clientHeight, view = this.w.clientHeight, th = Math.max(36, track * view / (m + view));
      let y = this.y / m * (track - th), h = th;
      if (y < 0) { h = Math.max(14, th + y); y = 0; } else if (y > track - th) { h = Math.max(14, th - (y - (track - th))); y = track - h; }
      this.thumb.style.height = h + 'px'; this.thumb.style.transform = `translateY(${y}px)`;
    }
  }

  /* ---------------- state ---------------- */
  let cur = null, W = 1, H = 1, wakeUntil = 0, running = false, last = 0, pressed = null, holdS = null, hovS = null;
  let maxDpr = 2, slowFrames = 0;
  const T = Touch(), Lt = Light();
  const imgs = {};
  const bgc = document.createElement('canvas');

  function wake(ms) {
    if (!G) return;
    wakeUntil = Math.max(wakeUntil, performance.now() + ms);
    if (!running && !document.hidden) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  }

  function loadWall(sec) {
    if (imgs[sec.id]) return imgs[sec.id];
    const im = new Image(); im.decoding = 'async'; im.src = CFG[sec.id].wall;
    imgs[sec.id] = im;
    im.onload = () => { if (cur && cur.sec === sec) { paint(); if (cur.waiting) stagger(); wake(400); } };
    return im;
  }
  function paint() {
    if (!cur || !G) return;
    const c = cfgOf(cur.sec), im = imgs[cur.sec.id];
    const k = Math.min(G.dpr, 1.5);
    bgc.width = Math.max(1, Math.round(W * k)); bgc.height = Math.max(1, Math.round(H * k));
    const g = bgc.getContext('2d');
    g.fillStyle = `rgb(${c.veil[0]},${c.veil[1]},${c.veil[2]})`; g.fillRect(0, 0, bgc.width, bgc.height);
    if (im && im.complete && im.naturalWidth) {
      const s = Math.max(bgc.width / im.naturalWidth, bgc.height / im.naturalHeight);
      const dw = im.naturalWidth * s, dh = im.naturalHeight * s;
      g.imageSmoothingQuality = 'high';
      if (c.soft) {
        /* a softer wallpaper (iOS-style): shrink it and stretch it back, which blurs in every browser */
        const sm = document.createElement('canvas'), f = 1 / c.soft;
        sm.width = Math.max(1, Math.round(dw * f)); sm.height = Math.max(1, Math.round(dh * f));
        const sg = sm.getContext('2d'); sg.imageSmoothingQuality = 'high'; sg.drawImage(im, 0, 0, sm.width, sm.height);
        g.drawImage(sm, (bgc.width - dw) * c.pos[0], (bgc.height - dh) * c.pos[1], dw, dh);
      } else g.drawImage(im, (bgc.width - dw) * c.pos[0], (bgc.height - dh) * c.pos[1], dw, dh);
      g.fillStyle = `rgba(${c.veil[0]},${c.veil[1]},${c.veil[2]},${c.veil[3]})`; g.fillRect(0, 0, bgc.width, bgc.height);
    }
    G.setBg(bgc, W, H);
  }

  /* measure bars, radii and the visible content zone for the current design */
  function layout() {
    if (!cur) return;
    const sec = cur.sec, sr = sec.getBoundingClientRect();
    let ct = 0, cb = sr.height;
    sec.querySelectorAll('[data-bar]').forEach(b => {
      const r = b.getBoundingClientRect();
      if (!r.width || !r.height) return;
      if (b.dataset.bar === 'top') ct = Math.max(ct, r.bottom - sr.top);
      else cb = Math.min(cb, r.top - sr.top - 10);
    });
    cur.ct = Math.round(ct); cur.cb = Math.round(cb);
    sec.style.setProperty('--ct', cur.ct + 'px');
    sec.style.setProperty('--cbh', Math.max(0, Math.round(sr.height - cb)) + 'px');
    cur.tone = cfgOf(sec).tone;
    cur.items.forEach(s => {
      const br = getComputedStyle(s.el).borderTopLeftRadius;
      s.r = br.includes('%') ? 9999 : parseFloat(br) || 0;
      if (!G) fallbackStyle(s.el, cur.tone, true);
    });
    if (cur.sc) { cur.sc.measure(); cur.sc.to(cur.sc.y, false); }
    if (window.MK) MK.updateBar();
    wake(300);
  }

  /* glass materialises card by card, once the wallpaper is in */
  function stagger() {
    if (!cur) return;
    cur.waiting = false;
    const now = performance.now();
    let i = 0;
    cur.items.forEach(s => { s.start = now + (s.L >= 2 ? 0 : 60 + Math.min(i++, 14) * 38); });
    wake(2400);
  }

  /* ---------------- show a design ---------------- */
  function show(sec) {
    const prev = cur && cur.sec;
    const items = Array.from(sec.querySelectorAll('[data-g]')).map(S);
    cur = { sec, items, sc: G ? (sec._sc || (sec._sc = new Scroller(sec))) : null, ct: 0, cb: 1e5, tone: cfgOf(sec).tone, waiting: false };
    const c = cfgOf(sec);
    document.body.style.backgroundColor = `rgb(${c.veil[0]},${c.veil[1]},${c.veil[2]})`;
    sec.style.setProperty('--wall', `url("${c.wall}")`);
    sec.style.setProperty('--veil', `rgba(${c.veil[0]},${c.veil[1]},${c.veil[2]},${Math.max(.35, c.veil[3])})`);
    const im = loadWall(sec);
    if (prev !== sec) {
      if (cur.sc) cur.sc.to(0, false); else sec.querySelector('.scw').scrollTop = 0;
      items.forEach(s => {
        s.lens.snap(0); s.ps.snap(.94); s.px = null; s.start = 1e12;
        if (s.ds !== 1) { s.el.style.scale = ''; s.ds = 1; }
        if (s.el.classList.contains('lg-miss')) { s.el.classList.remove('lg-miss'); fallbackStyle(s.el, cur.tone, false); }
      });
      if (im.complete || !G) stagger();
      else { cur.waiting = true; const me = cur; setTimeout(() => { if (cur === me && me.waiting) stagger(); }, 700); }
    }
    layout();
    if (G) { paint(); wake(600); }
  }

  /* ---------------- frame ---------------- */
  const shapes = [];
  function frame(now) {
    const dt = Math.min(.05, Math.max(.001, (now - last) / 1000)); last = now;
    if (document.hidden || !cur) { running = false; return; }
    let busy = now < wakeUntil || !!pressed || T.busy || Lt.busy;
    if (cur.sc && cur.sc.step(dt)) { busy = true; if (window.MK) MK.updateBar(); }
    const cr = cv.getBoundingClientRect(), tone = cur.tone, ct = cur.ct, cb = cur.cb;
    shapes.length = 0;
    for (const s of cur.items) {
      const el = s.el, r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) { s.px = null; continue; }
      const x = r.left + r.width / 2 - cr.left, y = r.top + r.height / 2 - cr.top;
      let w = r.width / s.ds, h = r.height / s.ds;
      const L = s.L;
      if (y + h / 2 < -40 || y - h / 2 > H + 40 || x + w / 2 < -40 || x - w / 2 > W + 40 ||
          (L < 2 && (y + h / 2 < ct - 20 || y - h / 2 > cb + 20))) { s.px = null; continue; }
      const want = el.dataset.when ? (el.classList.contains(el.dataset.when) ? 1 : 0) : 1;
      const live = now >= s.start;
      s.lens.t = live ? want : 0;
      if (live && s !== pressed && s.ps.t !== 1) s.ps.t = 1;
      for (const k of ['lens', 'ps', 'fx', 'fy', 'hold', 'hov']) { const sp = s[k]; if (sp.busy) { busy = true; sp.step(dt); } }
      if (s.lens.x < .003 && s.lens.t === 0) { s.px = null; continue; }
      /* sliding selections stretch along their motion */
      let sq = 0;
      if (s.p.ind) {
        if (s.px != null) s.vx = lerp(s.vx, (x - s.px) / dt, .45); else s.vx = 0;
        s.px = x; sq = Math.min(.3, Math.abs(s.vx) * .0009);
        if (sq > .004) busy = true;
      }
      const k = clamp(s.hold.x, 0, 1.2), hv = s.hov.x;
      const sc = s.ps.x * (1 + .1 * k) * (1 + (s.p.flex ? .03 : 0) * hv);
      /* the element's content scales with its glass */
      if (s.p.flex) { const d = Math.abs(sc - 1) < .0005 ? 1 : sc; if (d !== s.ds) { el.style.scale = d === 1 ? '' : d.toFixed(4); s.ds = d; } }
      const fx = s.fx.x, fy = s.fy.x;
      w = w * sc * (1 + sq) + Math.abs(fx) * .9;
      h = h * sc * (1 - sq * .4) + Math.abs(fy) * .6 - Math.abs(fx) * .12;
      let t = tintOf(s, tone);
      if (k > .001 || hv > .001) t = [t[0], t[1], t[2], Math.min(.97, t[3] * (1 - .7 * clamp(k, 0, 1)) + (s.p.hov || 0) * hv)];
      shapes.push({ x: x + fx, y: y + fy, w, h, r: Math.min(s.r * sc, h / 2, w / 2), layer: L, frost: s.p.frost * (1 - .6 * clamp(k, 0, 1)),
        mag: (s.p.mag || 1) + .24 * k, tint: t, lens: clamp(s.lens.x, 0, 1), thick: s.thick * (1 + .3 * k), s });
    }
    /* more shapes than this GPU can draw: the smallest page shapes fall back to CSS frosted glass */
    if (shapes.length > G.maxN) {
      const keep = shapes.slice().sort((a, b) => (b.layer >= 2) - (a.layer >= 2) || b.w * b.h - a.w * a.h).slice(0, G.maxN);
      const ks = new Set(keep);
      for (const sh of shapes) { const miss = !ks.has(sh); if (miss !== sh.s.el.classList.contains('lg-miss')) { sh.s.el.classList.toggle('lg-miss', miss); fallbackStyle(sh.s.el, tone, miss); } }
      shapes.length = 0; shapes.push(...keep);
    } else for (const sh of shapes) if (sh.s.el.classList.contains('lg-miss')) { sh.s.el.classList.remove('lg-miss'); fallbackStyle(sh.s.el, tone, false); }
    shapes.sort((a, b) => a.layer - b.layer);
    const [touch, tr] = T.get(dt);
    G.draw(shapes, { K: 8, light: Lt.get(dt), touch, touchR: tr, clip: [ct, cb], shadow: tone === 'd' ? [.32, .36] : [.13, .2] });

    /* stay smooth: if frames are slow, lower the canvas resolution (text stays sharp, it's the DOM) */
    if (busy && dt > 1 / 40 && dt < .05) { if (++slowFrames > 40 && maxDpr > 1) { maxDpr = Math.max(1, maxDpr - .5); slowFrames = 0; resize(); } }
    else slowFrames = Math.max(0, slowFrames - 1);

    if (busy) requestAnimationFrame(frame); else running = false;
  }

  function resize() {
    if (!G) { layout(); return; }
    [W, H] = G.resize(maxDpr);
    paint(); layout(); wake(400);
  }

  /* ---------------- input ---------------- */
  const toCv = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function flexTo(s, x, y) {
    if (!s.p.flex) return;
    const r = s.el.getBoundingClientRect(), cr = cv.getBoundingClientRect();
    s.fx.t = clamp((x - (r.left + r.width / 2 - cr.left)) * .06, -8, 8);
    s.fy.t = clamp((y - (r.top + r.height / 2 - cr.top)) * .08, -5, 5);
  }
  function release() {
    if (pressed) { pressed.ps.t = 1; pressed.fx.t = 0; pressed.fy.t = 0; pressed = null; }
    if (holdS) { holdS.hold.t = 0; holdS = null; }
    T.up(); wake(900);
  }

  if (G) {
    let drag = null;
    document.addEventListener('pointerdown', e => {
      if (!cur || !cur.sec.contains(e.target)) return;
      const [x, y] = toCv(e);
      Lt.point(x, W);
      const g = e.target.closest('[data-g]');
      if (g && cur.sec.contains(g) && !e.target.closest('input,textarea')) {
        const s = S(g); pressed = s; s.ps.t = s.p.press; flexTo(s, x, y); T.down(x, y);
        const nav = e.target.closest(NAVS), ind = nav && nav.querySelector(':scope > [data-g="sel"]');
        if (ind) { holdS = S(ind); holdS.hold.t = 1; }
      }
      const sc = cur.sc;
      if (sc && e.pointerType !== 'mouse' && e.target.closest('.scw')) {
        drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, s0: sc.y, on: false, pts: [[e.timeStamp, e.clientY]] };
        sc.v = 0; sc.tg = null;
      }
      wake(700);
    }, true);
    document.addEventListener('pointermove', e => {
      if (!cur) return;
      const [x, y] = toCv(e);
      Lt.point(x, W);
      if (pressed) { flexTo(pressed, x, y); T.move(x, y); }
      if (drag && e.pointerId === drag.id) {
        const sc = cur.sc, dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
        if (!drag.on && Math.abs(dy) > 7 && Math.abs(dy) > Math.abs(dx)) {
          drag.on = true; sc.drag = true; drag.y0 = e.clientY; drag.s0 = sc.y;
          release();
        } else if (!drag.on && Math.abs(dx) > 10) drag = null;   // a sideways swipe belongs to a story row
        if (drag && drag.on) {
          let ny = drag.s0 - (e.clientY - drag.y0); const m = sc.measure(), hh = sc.w.clientHeight;
          if (ny < 0) ny = -rubber(-ny, hh); else if (ny > m) ny = m + rubber(ny - m, hh);
          sc.set(ny); sc.updateBar(m);
          drag.pts.push([e.timeStamp, e.clientY]); if (drag.pts.length > 6) drag.pts.shift();
          if (window.MK) MK.updateBar();
        }
      }
      wake(drag && drag.on ? 300 : 250);
    }, { passive: true });
    const up = e => {
      if (drag && e.pointerId === drag.id) {
        const sc = cur.sc;
        if (drag.on) {
          const p = drag.pts, a = p[0], b = p[p.length - 1], ms = Math.max(8, b[0] - a[0]);
          const fresh = e.timeStamp - b[0] < 80 && b[0] - a[0] < 160;
          sc.v = fresh && e.type === 'pointerup' ? clamp(-(b[1] - a[1]) / ms * 1000, -7000, 7000) : 0;
          sc.drag = false;
          /* the finger lifted after a scroll: that's not a tap */
          const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
          window.addEventListener('click', stop, { capture: true, once: true });
          setTimeout(() => window.removeEventListener('click', stop, true), 60);
        }
        drag = null;
      }
      release();
    };
    document.addEventListener('pointerup', up, true);
    document.addEventListener('pointercancel', up, true);

    /* mouse hover: glass brightens and buttons swell a little */
    document.addEventListener('pointerover', e => {
      if (e.pointerType !== 'mouse' || !cur) return;
      const g = e.target.closest && e.target.closest('[data-g]');
      const s = g && cur.sec.contains(g) && S(g).p.hov ? S(g) : null;
      if (s === hovS) return;
      if (hovS) hovS.hov.t = 0;
      hovS = s; if (s) s.hov.t = 1;
      wake(500);
    });
    document.documentElement.addEventListener('pointerleave', () => { if (hovS) { hovS.hov.t = 0; hovS = null; wake(500); } });

    addEventListener('wheel', e => {
      if (!cur || e.ctrlKey || !cur.sc) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;           // sideways: story rows scroll natively
      const t = e.target;
      if (!cur.sec.contains(t) && t !== document.body && t !== cv && t !== root) return;
      const side = t.closest && t.closest('[data-g="side"]');
      if (side && side.scrollHeight > side.clientHeight + 1) return;  // a sidebar taller than the screen scrolls itself
      e.preventDefault();
      const sc = cur.sc, unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? sc.w.clientHeight : 1, d = e.deltaY * unit;
      const mouse = e.deltaMode !== 0 || (Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 50 && e.deltaX === 0);
      const m = sc.measure();
      if (mouse) sc.tg = clamp((sc.tg != null ? sc.tg : sc.y) + d, 0, m);
      else { sc.tg = null; sc.v = 0; sc.set(clamp(sc.y + d, 0, m)); }
      wake(300);
    }, { passive: false });

    addEventListener('keydown', e => {
      if (!cur || !cur.sc || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target;
      if (t.closest && t.closest('input,textarea,[contenteditable]')) return;
      if (e.key === ' ' && t.closest && t.closest('button,a')) return;    // Space presses buttons
      const sc = cur.sc, page = (cur.cb - cur.ct) * .85, base = sc.tg != null ? sc.tg : sc.y;
      const map = { ArrowDown: 64, ArrowUp: -64, PageDown: page, PageUp: -page, ' ': e.shiftKey ? -page : page, Home: -1e6, End: 1e6 };
      if (!(e.key in map)) return;
      e.preventDefault(); sc.to(base + map[e.key]); wake(400);
    });

    /* keep keyboard focus visible inside the scroller */
    document.addEventListener('focusin', e => {
      if (!cur || !cur.sc || !cur.sc.c.contains(e.target)) return;
      const r = e.target.getBoundingClientRect(), sr = cur.sec.getBoundingClientRect();
      const top = r.top - sr.top, bot = r.bottom - sr.top;
      if (top < cur.ct + 12) cur.sc.to(cur.sc.y + top - cur.ct - 24);
      else if (bot > cur.cb - 12) cur.sc.to(cur.sc.y + bot - cur.cb + 24);
      wake(500);
    });

    /* anything that moves the page (hover lifts, sliding pills, entrances, sidebar scroll) wakes the renderer */
    document.addEventListener('transitionrun', () => wake(700));
    document.addEventListener('animationstart', e => { if (/^(rv|pop|grow)$/.test(e.animationName)) wake(1400); });
    document.addEventListener('scroll', () => wake(300), true);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(300); });
    if (darkMQ.addEventListener) darkMQ.addEventListener('change', () => { if (cur) { paint(); layout(); } });

    const ro = new ResizeObserver(() => wake(300));
    document.querySelectorAll('.sc').forEach(c => ro.observe(c));
    new ResizeObserver(() => {
      if (Math.abs(cv.clientWidth - W) > 1 || Math.abs(cv.clientHeight - H) > 1) resize();
    }).observe(cv);
    [W, H] = G.resize(maxDpr);
    if (W * H > 1.25e6) { maxDpr = 1.5; [W, H] = G.resize(maxDpr); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
    addEventListener('load', layout);
  } else {
    addEventListener('resize', layout);
    document.querySelectorAll('.scw').forEach(w => w.addEventListener('scroll', () => window.MK && MK.updateBar(), { passive: true }));
    if (darkMQ.addEventListener) darkMQ.addEventListener('change', () => cur && layout());
  }

  window.LGX = { show, layout, wake, get scroller() { return cur && cur.sc; } };
})();
