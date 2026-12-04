(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const secs = $$('.d');
  const btns = $$('.mk-sw button');
  const tag = $('#mk-tag');
  const meta = $('meta[name="theme-color"]');
  let cur = 0;

  // Links in a mockup go nowhere: stop them changing the page or the #hash.
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href="#"]');
    if (a) e.preventDefault();
  });

  /* ---------- sliding indicators ---------- */
  const IND = [
    ['.mk-sw', '.mk-ind', 'button'],
    ['.s1-nav', '.s1-ind', 'a'],
    ['.s1-tab', '.s1-tind', 'a'],
    ['.n-tabs', '.n-ind', 'a'],
    ['.b-nav', '.b-ind', 'a'],
    ['.n-tab', '.n-tind', 'a'],
    ['.b-tab', '.b-tind', 'a'],
    ['.i-nav', '.i-ind', 'a'],
    ['.i-tab', '.i-tind', 'a'],
  ];
  function place(wrap, instant) {
    const cfg = IND.find(c => wrap.matches(c[0]));
    if (!cfg) return;
    const ind = $(cfg[1], wrap);
    const on = wrap.querySelector(cfg[2] + '.on, ' + cfg[2] + '[aria-pressed="true"]');
    if (!ind || !on || !wrap.offsetParent && getComputedStyle(wrap).position !== 'fixed') return;
    if (!on.offsetWidth) return;
    const s = ind.style;
    if (instant) s.transition = 'none';
    s.width = on.offsetWidth + 'px';
    s.height = on.offsetHeight + 'px';
    s.transform = `translate(${on.offsetLeft}px,${on.offsetTop}px)`;
    if (instant) { void ind.offsetWidth; s.transition = ''; }
  }
  function placeAll(instant) {
    IND.forEach(c => $$(c[0]).forEach(w => place(w, instant)));
  }

  /* ---------- tabs / nav items: tap to select ---------- */
  const GROUPS = ['.s1-nav', '.s1-tab', '.p-nav', '.p-modes', '.n-tabs', '.n-tab', '.b-nav', '.b-tab', '.i-nav', '.i-tab'];
  document.addEventListener('click', e => {
    for (const g of GROUPS) {
      const wrap = e.target.closest(g);
      if (!wrap) continue;
      const item = e.target.closest('a,button');
      if (!item || item.parentElement !== wrap) return;
      $$(':scope > a, :scope > button', wrap).forEach(x => x.classList.toggle('on', x === item));
      place(wrap);
      return;
    }
  });

  /* ---------- switch designs ---------- */
  function show(n, first) {
    n = Math.min(secs.length, Math.max(1, n | 0));
    const sec = secs[n - 1];
    const changed = n !== cur;
    cur = n;
    secs.forEach(s => s.classList.toggle('on', s === sec));
    btns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === n - 1)));
    tag.textContent = sec.dataset.tag || '';
    document.title = `Locker · ${sec.dataset.name} · home mockup`;
    $$('.rv', sec).forEach((el, i) => { el.classList.remove('in'); el.style.setProperty('--i', Math.min(i, 12)); });
    meta.setAttribute('content', '#0B0B0C');   // the switcher bar at the top
    if (location.hash !== '#' + n) history.replaceState(null, '', '#' + n);
    if (window.LGX) LGX.show(sec, first);
    else if (changed && !first) window.scrollTo(0, 0);
    requestAnimationFrame(() => {
      placeAll(true);
      place($('.mk-sw'), first);
      updateBar();
    });
  }
  btns.forEach(b => b.addEventListener('click', () => show(+b.dataset.d)));
  addEventListener('hashchange', () => {
    const n = parseInt(location.hash.slice(1), 10);
    if (n >= 1 && n <= secs.length) show(n);
  });
  addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target;
    if (t.closest && t.closest('input,textarea,[contenteditable]')) return;
    if (/^[1-5]$/.test(e.key)) show(+e.key);
    else if (e.key === 'ArrowRight' && t === document.body) show(cur % secs.length + 1);
    else if (e.key === 'ArrowLeft' && t === document.body) show((cur + secs.length - 2) % secs.length + 1);
  });

  /* ---------- Native: large title collapses into the bar ---------- */
  const bar = $('.i-bar'), large = $('.i-large');
  function updateBar() {
    if (!bar || !large || !large.offsetParent) return;
    const limit = bar.getBoundingClientRect().bottom;
    bar.classList.toggle('stuck', large.getBoundingClientRect().bottom <= limit + 2);
  }
  addEventListener('scroll', updateBar, { passive: true });
  window.MK = { updateBar, placeAll };

  /* ---------- Night: typed suggestions in the AI box ---------- */
  const typer = $('.n-type');
  if (typer) {
    const words = typer.dataset.type.split('|');
    let w = 0, c = 0, del = false;
    const tick = () => {
      if (reduced.matches) { typer.textContent = words[0]; return setTimeout(tick, 1000); }
      if (!typer.offsetParent) return setTimeout(tick, 400);
      const word = words[w];
      if (!del) {
        c++;
        typer.textContent = word.slice(0, c);
        typer.scrollLeft = typer.scrollWidth;
        if (c === word.length) { del = true; return setTimeout(tick, 1700); }
        return setTimeout(tick, 42 + Math.random() * 40);
      }
      c--;
      typer.textContent = word.slice(0, c);
      typer.scrollLeft = typer.scrollWidth;
      if (c === 0) { del = false; w = (w + 1) % words.length; return setTimeout(tick, 350); }
      setTimeout(tick, 22);
    };
    tick();
  }

  /* ---------- Studio: rotating placeholder ideas ---------- */
  $$('textarea[data-cycle]').forEach(ta => {
    const list = ta.dataset.cycle.split('|');
    let i = 0;
    const base = ta.placeholder;
    setInterval(() => {
      if (reduced.matches || document.activeElement === ta || ta.value || !ta.offsetParent) return;
      i = (i + 1) % (list.length + 1);
      ta.placeholder = i === 0 ? base : `Try: “${list[i - 1]}”`;
    }, 3200);
  });

  /* ---------- keep indicators right on resize / font load ---------- */
  let raf = 0;
  addEventListener('resize', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { placeAll(true); updateBar(); if (window.LGX) LGX.layout(); });
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => placeAll(true));

  // When an entrance animation finishes, stop it so nothing can replay or fight hover effects.
  document.addEventListener('animationend', e => {
    if (e.animationName === 'rv') e.target.classList.add('in');
  });

  const start = parseInt(location.hash.slice(1), 10);
  show(start >= 1 && start <= secs.length ? start : 1, true);
})();
