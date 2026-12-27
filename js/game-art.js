/* Locker · game thumbnails.
   Each game gets a flat-colour tile with a repeating pattern (CSS, so it fills any width) and a hand-drawn
   illustration centred on top (SVG, so it stays sharp at every size). Bold ink outlines and solid offset
   shadows, no gradients. window.GameArt[key] is the markup that goes inside an .art box. */
(() => {
  'use strict';
  const K = '#17171c', W = '#ffffff', F = 'font-family="Geist,system-ui,sans-serif" font-weight="800"';
  /* a solid ink shadow under a shape, offset down and right */
  const sh = (m, d = 4) => `<g transform="translate(${d} ${d})">${m
    .replace(/fill="(?!none")[^"]*"/g, `fill="${K}"`).replace(/stroke="(?!none")[^"]*"/g, `stroke="${K}"`)
    .replace(/\sopacity="[^"]*"/g, '')}</g>${m}`;
  const tile = (bg, svg, size) => `background-color:${bg};background-image:url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${svg}</svg>`)}')`;
  const P = {
    dots: c => [`<circle cx="5" cy="5" r="2" fill="${c}"/><circle cx="17" cy="17" r="2" fill="${c}"/>`, 24],
    plus: c => [`<path d="M12 7v10M7 12h10" stroke="${c}" stroke-width="2.4" stroke-linecap="round"/>`, 28],
    stars: c => [`<path d="M8 3l1.4 3.6L13 8l-3.6 1.4L8 13l-1.4-3.6L3 8l3.6-1.4z" fill="${c}"/><circle cx="24" cy="22" r="1.6" fill="${c}"/>`, 32],
    lines: c => [`<path d="M-4 20L20 -4M8 32L32 8" stroke="${c}" stroke-width="3"/>`, 24],
    check: c => [`<rect width="16" height="16" fill="${c}"/><rect x="16" y="16" width="16" height="16" fill="${c}"/>`, 32],
    grid: c => [`<path d="M0 .5H24M.5 0V24" stroke="${c}" stroke-width="1.5"/>`, 24],
    zig: c => [`<path d="M0 14l6-6 6 6 6-6 6 6" fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round"/>`, 24],
    diamonds: c => [`<path d="M10 4l4 6-4 6-4-6z" fill="${c}"/>`, 20],
  };
  const art = (bg, pat, pc, body) => { const [svg, n] = P[pat](pc);
    return `<span class="gart" style="${tile(bg, svg, n)}"><svg class="gs" viewBox="0 0 240 140" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">${body}</svg></span>`; };
  /* a speech bubble with a tail at the bottom left (side 'l') or bottom right (side 'r') */
  const bubble = (x, y, w, h, r, side, fill) => {
    const t = side === 'l' ? `H${x + 36}L${x + 16} ${y + h + 18}L${x + 22} ${y + h}` : `H${x + w - 22}L${x + w - 16} ${y + h + 18}L${x + w - 36} ${y + h}`;
    const d = side === 'l'
      ? `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}${t}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
      : `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}${t}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
    return `<path d="${d}" fill="${fill}" stroke="${K}" stroke-width="3"/>`;
  };
  const spark = (x, y, s, c) => `<path d="M${x} ${y - s}C${x + s * .18} ${y - s * .18} ${x + s * .18} ${y - s * .18} ${x + s} ${y}C${x + s * .18} ${y + s * .18} ${x + s * .18} ${y + s * .18} ${x} ${y + s}C${x - s * .18} ${y + s * .18} ${x - s * .18} ${y + s * .18} ${x - s} ${y}C${x - s * .18} ${y - s * .18} ${x - s * .18} ${y - s * .18} ${x} ${y - s}Z" fill="${c}" stroke="${K}" stroke-width="2.2"/>`;
  const star5 = (x, y, r, c, sw = 2.5) => { let d = ''; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .45 : r; d += (i ? 'L' : 'M') + (x + Math.cos(a) * q).toFixed(1) + ' ' + (y + Math.sin(a) * q).toFixed(1); }
    return `<path d="${d}Z" fill="${c}" stroke="${K}" stroke-width="${sw}"/>`; };

  const A = {};

  /* ---------- party games ---------- */
  A['who-said-it'] = art('#ffd447', 'dots', '#f2c021',
    sh(`<g transform="rotate(-7 82 60)">${bubble(34, 28, 92, 60, 20, 'l', '#ff6f59')}</g>`) +
    `<g transform="rotate(-7 82 60)"><circle cx="62" cy="58" r="6" fill="${W}" stroke="${K}" stroke-width="2.5"/><circle cx="82" cy="58" r="6" fill="${W}" stroke="${K}" stroke-width="2.5"/><circle cx="102" cy="58" r="6" fill="${W}" stroke="${K}" stroke-width="2.5"/></g>` +
    sh(`<g transform="rotate(5 156 72)">${bubble(106, 40, 104, 70, 22, 'r', W)}</g>`) +
    `<g transform="rotate(5 156 72)"><text x="158" y="92" text-anchor="middle" font-size="48" ${F} fill="${K}">?</text></g>` +
    spark(206, 26, 11, W) + spark(28, 104, 8, W) + `<circle cx="190" cy="124" r="3.5" fill="${K}"/><circle cx="52" cy="18" r="3" fill="${K}"/>`);

  const person = (cx, col, card, sus) => {
    const y = sus ? -4 : 0;
    const body = `<path d="M${cx - 21} 240V${110 + y}a21 21 0 0 1 42 0V240z" fill="${col}" stroke="${K}" stroke-width="3"/>`;
    const head = `<circle cx="${cx}" cy="${80 + y}" r="18" fill="${col}" stroke="${K}" stroke-width="3"/>`;
    const eyes = sus
      ? `<path d="M${cx - 10} ${73 + y}l8 3M${cx + 10} ${73 + y}l-8 3" stroke="${K}" stroke-width="3"/><circle cx="${cx - 2}" cy="${81 + y}" r="3.2" fill="${K}"/><circle cx="${cx + 10}" cy="${81 + y}" r="3.2" fill="${K}"/><path d="M${cx - 6} ${91 + y}q6-3 12 0" fill="none" stroke="${K}" stroke-width="3"/>`
      : `<circle cx="${cx - 6}" cy="${79 + y}" r="3.2" fill="${K}"/><circle cx="${cx + 6}" cy="${79 + y}" r="3.2" fill="${K}"/><path d="M${cx - 6} ${88 + y}q6 5 12 0" fill="none" stroke="${K}" stroke-width="3"/>`;
    const tilt = sus ? 8 : (cx % 3) - 1 ? -6 : 5;
    const c = `<g transform="rotate(${tilt} ${cx} ${34 + y})"><rect x="${cx - 14}" y="${16 + y}" width="28" height="36" rx="5" fill="${W}" stroke="${K}" stroke-width="3"/>${card}</g>`;
    return sh(body + head, 3) + eyes + sh(c, 3);
  };
  const pizza = cx => `<path d="M${cx - 8} ${26}h16l-8 18z" fill="#ffc94d" stroke="${K}" stroke-width="2.2"/><circle cx="${cx - 2}" cy="30" r="2" fill="#ff5a5f"/><circle cx="${cx + 3}" cy="33" r="1.8" fill="#ff5a5f"/>`;
  A.imposter = art('#7b61ff', 'stars', '#8f78ff',
    person(48, '#7fe0c0', pizza(48)) + person(96, '#7cc4ff', pizza(96)) +
    person(144, '#ff5a5f', `<text x="144" y="47" text-anchor="middle" font-size="26" ${F} fill="#ff5a5f">?</text>`, true) +
    person(192, '#ffc2a1', pizza(192)));

  const pencil = `<g transform="rotate(-38 60 112)">` + sh(`<rect x="22" y="104" width="78" height="16" rx="2" fill="#ffc93c" stroke="${K}" stroke-width="3"/><rect x="10" y="104" width="14" height="16" rx="4" fill="#ff8fa3" stroke="${K}" stroke-width="3"/><rect x="22" y="104" width="9" height="16" fill="#c9ced6" stroke="${K}" stroke-width="3"/><path d="M100 104l18 8-18 8z" fill="#f5d6a8" stroke="${K}" stroke-width="3"/>`, 3) + `<path d="M112 109.5l6 2.5-6 2.5z" fill="${K}"/><path d="M34 112h62" stroke="#e0a91f" stroke-width="3"/></g>`;
  A['doodle-relay'] = art('#5ec8f2', 'lines', '#52bce6',
    sh(`<g transform="rotate(-6 74 72)"><rect x="34" y="24" width="80" height="92" rx="8" fill="${W}" stroke="${K}" stroke-width="3"/></g>`) +
    `<g transform="rotate(-6 74 72)"><circle cx="66" cy="56" r="12" fill="#ffd447" stroke="${K}" stroke-width="3"/><path d="M66 36v-6M66 82v-6M46 56h-6M92 56h-6M52 42l-4-4M84 74l-4-4M80 42l4-4M52 70l-4 4" stroke="${K}" stroke-width="3"/><path d="M44 100c10-6 20 4 30-2s18 2 28-2" fill="none" stroke="#4fae6a" stroke-width="4"/></g>` +
    sh(`<g transform="rotate(5 172 74)"><rect x="136" y="30" width="72" height="86" rx="8" fill="#fff6dc" stroke="${K}" stroke-width="3"/></g>`) +
    `<g transform="rotate(5 172 74)"><text x="172" y="66" text-anchor="middle" font-size="19" ${F} fill="${K}">a sun?</text><path d="M148 82h48M148 94h36" stroke="#d9c79c" stroke-width="4"/></g>` +
    `<path d="M98 22c18-16 42-16 56-2" fill="none" stroke="${K}" stroke-width="3.5"/><path d="M148 12l8 9-11 3" fill="none" stroke="${K}" stroke-width="3.5"/>` + pencil);

  A['fake-artist'] = art('#ff8fb1', 'plus', '#f77aa1',
    `<path d="M88 100l-14 40M152 100l14 40M120 100v40" stroke="${K}" stroke-width="9"/><path d="M88 100l-14 40M152 100l14 40M120 100v40" stroke="#c98b4e" stroke-width="4"/>` +
    sh(`<rect x="58" y="14" width="124" height="90" rx="6" fill="${W}" stroke="${K}" stroke-width="3"/>`) +
    `<path d="M86 60l34-28 34 28" fill="none" stroke="#3b82f6" stroke-width="5"/><path d="M94 58v34h52V58" fill="none" stroke="#22a06b" stroke-width="5"/><path d="M114 92V74h12v18" fill="none" stroke="#ff9f1c" stroke-width="5"/>` +
    `<path d="M70 30c8 10 0 18 10 24s4 18 14 20" fill="none" stroke="#ff3b5c" stroke-width="4.5" stroke-dasharray="7 6"/>` +
    sh(`<circle cx="190" cy="92" r="20" fill="#d8f1ff" stroke="${K}" stroke-width="5"/><path d="M204 106l18 18" stroke="${K}" stroke-width="9"/>`, 3) +
    `<path d="M182 82a10 10 0 0 1 10-4" fill="none" stroke="${W}" stroke-width="3.5"/>` +
    `<g transform="rotate(28 30 96)">${sh(`<rect x="24" y="60" width="10" height="44" rx="3" fill="#c98b4e" stroke="${K}" stroke-width="3"/><rect x="23" y="52" width="12" height="10" fill="#c9ced6" stroke="${K}" stroke-width="3"/><path d="M23 52c0-10 4-16 6-20 2 4 6 10 6 20z" fill="#ff3b5c" stroke="${K}" stroke-width="3"/>`, 3)}</g>`);

  /* ---------- arcade ---------- */
  A['low-gear'] = art('#8fd0ff', 'dots', '#7cc2f7',
    `<path d="M-400 300V44l400 4 640 92v160z" fill="#5fbf6a" stroke="${K}" stroke-width="3"/>` +
    `<path d="M-400 30L0 58l640 112v50L0 112l-400-60z" fill="#4a4d57" stroke="${K}" stroke-width="3"/>` +
    `<path d="M10 85l40 8M82 98l40 8M154 111l40 8" stroke="${W}" stroke-width="4"/>` +
    sh(`<circle cx="44" cy="54" r="18" fill="#9a8a7a" stroke="${K}" stroke-width="3"/>`, 2) +
    `<path d="M32 48l10 6M50 62l5-9" stroke="${K}" stroke-width="3"/><path d="M8 40h14M4 54h14" stroke="${W}" stroke-width="4"/>` +
    `<g transform="rotate(10 128 82)">` + sh(`<path d="M106 72l9-19h28l15 19z" fill="#cfeeff" stroke="${K}" stroke-width="3"/><rect x="94" y="70" width="76" height="22" rx="7" fill="#ffd23a" stroke="${K}" stroke-width="3"/>`) +
    sh(`<circle cx="110" cy="94" r="12" fill="${K}"/><circle cx="154" cy="94" r="12" fill="${K}"/>`, 2) +
    `<circle cx="110" cy="94" r="5" fill="#c9ced6"/><circle cx="154" cy="94" r="5" fill="#c9ced6"/></g>`);
  A['flip-out'] = art('#ff9f43', 'dots', '#f58c2a',
    `<circle cx="188" cy="34" r="22" fill="#ffe08a" stroke="${K}" stroke-width="3"/>` +
    `<path d="M-400 300V112h390c30-4 50-26 84-26 20 0 30 10 44 22 22-14 58-34 132-24h390V300z" fill="#3d3a63" stroke="${K}" stroke-width="3"/>` +
    `<path d="M52 86c6-3 14-4 22-4" fill="none" stroke="#5a5689" stroke-width="3"/>` +
    `<path d="M70 56a46 46 0 0 1 70-14" fill="none" stroke="${W}" stroke-width="4" stroke-dasharray="2 9"/><path d="M134 34l8 9-12 2" fill="none" stroke="${W}" stroke-width="4"/>` +
    `<g transform="rotate(-24 120 66)">` + sh(`<path d="M92 66l8-18h34l12 18z" fill="#7cd3ff" stroke="${K}" stroke-width="3"/><rect x="80" y="64" width="84" height="20" rx="6" fill="#ff4d4d" stroke="${K}" stroke-width="3"/><path d="M116 48v18" stroke="${K}" stroke-width="3"/>`) +
    sh(`<circle cx="96" cy="88" r="15" fill="${K}"/><circle cx="148" cy="88" r="15" fill="${K}"/>`, 2) +
    `<circle cx="96" cy="88" r="6" fill="#c9ced6"/><circle cx="148" cy="88" r="6" fill="#c9ced6"/><rect x="150" y="68" width="10" height="5" rx="2" fill="#ffe08a"/></g>` +
    `<path d="M40 52h18M30 64h22M44 76h12" stroke="${W}" stroke-width="4"/>`);

  const column = (x, y, h, top) => sh(`<rect x="${x}" y="${y}" width="40" height="${h}" fill="#f4ebd9" stroke="${K}" stroke-width="3"/><rect x="${x - 6}" y="${top ? y + h - 14 : y}" width="52" height="14" rx="3" fill="#e6d7b8" stroke="${K}" stroke-width="3"/>`, 3) +
    `<path d="M${x + 13} ${y + (top ? 0 : 18)}v${h - 22}M${x + 27} ${y + (top ? 0 : 18)}v${h - 22}" stroke="#d8c7a3" stroke-width="3"/>`;
  const cloud = (x, y, s) => `<path d="M${x} ${y}h${44 * s}a${10 * s} ${10 * s} 0 0 0 0-${20 * s}a${14 * s} ${14 * s} 0 0 0-${24 * s}-${8 * s}a${12 * s} ${12 * s} 0 0 0-${22 * s} ${8 * s}a${10 * s} ${10 * s} 0 0 0 ${2 * s} ${20 * s}z" fill="${W}" stroke="${K}" stroke-width="2.5"/>`;
  A.wingbeat = art('#7eddc0', 'dots', '#6dd0b1',
    cloud(18, 40, 1) + cloud(22, 128, .7) +
    column(168, -260, 302, true) + column(168, 98, 260, false) +
    `<path d="M30 88h26M22 100h30M34 76h16" stroke="${W}" stroke-width="4"/>` +
    sh(`<circle cx="100" cy="82" r="24" fill="#ffd447" stroke="${K}" stroke-width="3"/>`) +
    sh(`<path d="M98 84c-4-18-22-26-32-20 2 12 14 22 32 20z" fill="#ff9f43" stroke="${K}" stroke-width="3"/>`, 2) +
    `<circle cx="110" cy="74" r="8" fill="${W}" stroke="${K}" stroke-width="3"/><circle cx="113" cy="74" r="3.5" fill="${K}"/>` +
    `<path d="M122 82l16 5-16 6z" fill="#ff7a1a" stroke="${K}" stroke-width="3"/><path d="M90 96q8 4 16 0" fill="none" stroke="#e0b21e" stroke-width="3"/>`);

  A['one-more-year'] = art('#f7e7c6', 'dots', '#ecd6a8',
    `<path d="M40 22c-14 0-18 22-2 30" fill="none" stroke="${K}" stroke-width="2"/>` +
    `<path d="M38 52c4 12-6 26 2 44" fill="none" stroke="${K}" stroke-width="2"/>` +
    sh(`<ellipse cx="38" cy="30" rx="15" ry="18" fill="#5ec8f2" stroke="${K}" stroke-width="3"/><ellipse cx="62" cy="44" rx="13" ry="16" fill="#ff8fb1" stroke="${K}" stroke-width="3"/>`, 3) +
    `<path d="M32 22a8 8 0 0 1 6-6M57 37a6 6 0 0 1 5-5" fill="none" stroke="${W}" stroke-width="3"/><path d="M62 60c2 14-4 24 0 38" fill="none" stroke="${K}" stroke-width="2"/>` +
    sh(`<rect x="76" y="88" width="104" height="40" rx="8" fill="#ff8fb1" stroke="${K}" stroke-width="3"/><rect x="92" y="58" width="72" height="32" rx="8" fill="${W}" stroke="${K}" stroke-width="3"/>`) +
    `<path d="M76 100q8 10 16 0t16 0 16 0 16 0 16 0 16 0 8 0" fill="none" stroke="${W}" stroke-width="4"/><path d="M92 70q6 8 12 0t12 0 12 0 12 0 12 0 12 0" fill="none" stroke="#ff8fb1" stroke-width="4"/>` +
    `<rect x="122" y="34" width="12" height="26" rx="3" fill="#7cc4ff" stroke="${K}" stroke-width="3"/><path d="M122 44l12-6M122 54l12-6" stroke="${W}" stroke-width="2.5"/>` +
    `<path d="M128 32c-7-6-4-14 0-20 4 6 7 14 0 20z" fill="#ffb000" stroke="${K}" stroke-width="2.5"/>` +
    sh(`<circle cx="198" cy="46" r="24" fill="#7b61ff" stroke="${K}" stroke-width="3"/>`) +
    `<text x="198" y="55" text-anchor="middle" font-size="24" ${F} fill="${W}">+1</text>` +
    spark(170, 22, 8, '#ffd447') + spark(214, 98, 7, W));

  A.arcade98 = art('#27234a', 'stars', '#3a3570',
    sh(`<path d="M80 18h80v108H80z" fill="#7b61ff" stroke="${K}" stroke-width="3"/>`) +
    `<rect x="80" y="18" width="80" height="22" fill="#ffd447" stroke="${K}" stroke-width="3"/><text x="120" y="35" text-anchor="middle" font-size="16" ${F} fill="${K}">98</text>` +
    `<rect x="90" y="46" width="60" height="44" rx="4" fill="#0f0d24" stroke="${K}" stroke-width="3"/>` +
    [[112, 58], [116, 58], [108, 62], [112, 62], [116, 62], [120, 62], [104, 66], [108, 66], [112, 66], [116, 66], [120, 66], [124, 66], [104, 70], [112, 70], [116, 70], [124, 70], [100, 74], [128, 74]].map(([x, y]) => `<rect x="${x}" y="${y}" width="4" height="4" fill="#7cffb2"/>`).join('') +
    `<rect x="96" y="52" width="2" height="2" fill="${W}"/><rect x="140" y="56" width="2" height="2" fill="${W}"/><rect x="136" y="80" width="2" height="2" fill="${W}"/><rect x="114" y="82" width="4" height="4" fill="#ff5a8a"/>` +
    `<path d="M80 96h80l8 14H72z" fill="#ff4f8b" stroke="${K}" stroke-width="3"/>` +
    `<path d="M96 104v-10" stroke="${K}" stroke-width="3"/><circle cx="96" cy="92" r="5" fill="#ff3b3b" stroke="${K}" stroke-width="2.5"/><circle cx="130" cy="103" r="4" fill="#ffd447" stroke="${K}" stroke-width="2.5"/><circle cx="144" cy="103" r="4" fill="#5ec8f2" stroke="${K}" stroke-width="2.5"/>` +
    `<rect x="84" y="110" width="72" height="16" fill="#5a49d6" stroke="${K}" stroke-width="3"/><rect x="114" y="114" width="12" height="8" rx="1" fill="#0f0d24"/>` +
    sh(`<circle cx="190" cy="108" r="12" fill="#ffd447" stroke="${K}" stroke-width="3"/><circle cx="46" cy="92" r="10" fill="#ffd447" stroke="${K}" stroke-width="3"/>`, 3) +
    `<path d="M190 102v12M44 88v8" stroke="#d9a400" stroke-width="3"/>` + spark(46, 36, 8, W) + spark(198, 40, 10, '#7cffb2'));

  /* ---------- quick games ---------- */
  A.snake = art('#b5e655', 'check', '#a9dc45',
    sh(`<path d="M32 104c0-30 46-30 46 0s46 30 46 0-0-46 32-46h18" fill="none" stroke="${K}" stroke-width="26"/>`, 3) +
    `<path d="M32 104c0-30 46-30 46 0s46 30 46 0-0-46 32-46h18" fill="none" stroke="#2fa86b" stroke-width="19"/>` +
    `<path d="M32 104c0-30 46-30 46 0s46 30 46 0-0-46 32-46h18" fill="none" stroke="#5fcf8f" stroke-width="5" stroke-dasharray="2 14"/>` +
    sh(`<ellipse cx="178" cy="58" rx="20" ry="17" fill="#2fa86b" stroke="${K}" stroke-width="3"/>`, 3) +
    `<circle cx="182" cy="50" r="6" fill="${W}" stroke="${K}" stroke-width="2.5"/><circle cx="184" cy="50" r="2.8" fill="${K}"/><path d="M197 62h12l5-4M209 62l5 4" fill="none" stroke="#ff3b5c" stroke-width="3"/>` +
    sh(`<circle cx="210" cy="112" r="14" fill="#ff4d4d" stroke="${K}" stroke-width="3"/>`, 3) +
    `<path d="M210 98c0-6 2-9 5-11" fill="none" stroke="${K}" stroke-width="3"/><path d="M212 94c6-6 12-4 14 0-6 4-10 3-14 0z" fill="#4fae6a" stroke="${K}" stroke-width="2.5"/><path d="M204 106a7 7 0 0 1 5-3" fill="none" stroke="${W}" stroke-width="3"/>`);

  const num = (x, y, s, n, bg, fg, fs, rot) => `<g transform="rotate(${rot} ${x + s / 2} ${y + s / 2})">` + sh(`<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="${s * .18}" fill="${bg}" stroke="${K}" stroke-width="3"/>`) +
    `<text x="${x + s / 2}" y="${y + s / 2 + fs * .36}" text-anchor="middle" font-size="${fs}" ${F} fill="${fg}">${n}</text></g>`;
  A.g2048 = art('#f6c177', 'grid', '#ebb25f',
    num(26, 22, 40, '2', '#fff6e5', K, 22, -8) + num(30, 76, 40, '4', '#ffe0a8', K, 22, 6) + num(78, 52, 44, '8', '#ff9f43', W, 24, -4) +
    `<path d="M128 72h14m-6-7 7 7-7 7" fill="none" stroke="${K}" stroke-width="4"/>` +
    num(150, 26, 80, '2048', '#ffd447', K, 22, 4) + spark(226, 22, 9, W) + spark(150, 114, 7, W));

  const X = (x, y) => `<path d="M${x - 12} ${y - 12}l24 24M${x + 12} ${y - 12}l-24 24" stroke="${K}" stroke-width="11"/><path d="M${x - 12} ${y - 12}l24 24M${x + 12} ${y - 12}l-24 24" stroke="#ff5a5f" stroke-width="6"/>`;
  const O = (x, y) => `<circle cx="${x}" cy="${y}" r="12" fill="none" stroke="${K}" stroke-width="11"/><circle cx="${x}" cy="${y}" r="12" fill="none" stroke="#ffc93c" stroke-width="6"/>`;
  A.ttt = art('#9db7ff', 'dots', '#8ca8f5',
    sh(`<rect x="62" y="10" width="120" height="120" rx="18" fill="${W}" stroke="${K}" stroke-width="3"/>`) +
    `<path d="M102 22v96M142 22v96M74 50h96M74 90h96" stroke="#c8d4f5" stroke-width="5"/>` +
    X(82, 30) + O(122, 30) + X(122, 70) + O(162, 70) + O(82, 110) + X(162, 110) +
    `<path d="M74 22l96 96" stroke="${K}" stroke-width="5" opacity=".85"/>` + spark(206, 30, 10, '#ffc93c') + spark(36, 104, 8, W));

  const back = (x, y, r) => `<g transform="rotate(${r} ${x + 22} ${y + 32})">` + sh(`<rect x="${x}" y="${y}" width="44" height="64" rx="7" fill="#6c4fe0" stroke="${K}" stroke-width="3"/>`) +
    `<rect x="${x + 6}" y="${y + 6}" width="32" height="52" rx="4" fill="none" stroke="#9d85ff" stroke-width="2.5"/><path d="M${x + 22} ${y + 20}l8 12-8 12-8-12z" fill="#9d85ff"/></g>`;
  const face = (x, y, r) => `<g transform="rotate(${r} ${x + 22} ${y + 32})">` + sh(`<rect x="${x}" y="${y}" width="44" height="64" rx="7" fill="${W}" stroke="${K}" stroke-width="3"/>`) + star5(x + 22, y + 32, 15, '#ffc93c') + `</g>`;
  A.memory = art('#c9b6f2', 'diamonds', '#bba5ea',
    back(34, 46, -14) + face(80, 30, -5) + face(128, 30, 6) + back(174, 46, 14) +
    spark(120, 116, 9, '#ffc93c') + spark(30, 30, 7, W));

  A.react = art('#ff6b6b', 'zig', '#f45b5b',
    `<path d="M30 56h34M22 72h40M34 88h28" stroke="${W}" stroke-width="5"/>` +
    sh(`<rect x="112" y="10" width="20" height="14" rx="3" fill="#c9ced6" stroke="${K}" stroke-width="3"/><path d="M154 30l10-8 7 8-10 8z" fill="#c9ced6" stroke="${K}" stroke-width="3"/><circle cx="122" cy="74" r="46" fill="${W}" stroke="${K}" stroke-width="3"/>`) +
    `<circle cx="122" cy="74" r="38" fill="none" stroke="#ffe0e0" stroke-width="6"/>` +
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(i => { const a = i * Math.PI / 6, r1 = i % 3 ? 34 : 30; return `<path d="M${(122 + Math.cos(a) * r1).toFixed(1)} ${(74 + Math.sin(a) * r1).toFixed(1)}L${(122 + Math.cos(a) * 38).toFixed(1)} ${(74 + Math.sin(a) * 38).toFixed(1)}" stroke="${K}" stroke-width="${i % 3 ? 2 : 3.5}"/>`; }).join('') +
    `<path d="M122 74V46" stroke="${K}" stroke-width="4"/><path d="M122 74l18 12" stroke="#ff3b3b" stroke-width="4"/><circle cx="122" cy="74" r="5" fill="${K}"/>` +
    sh(`<path d="M190 18l-26 46h18l-12 42 34-56h-20l12-32z" fill="#ffd447" stroke="${K}" stroke-width="3"/>`) +
    sh(`<rect x="16" y="104" width="62" height="26" rx="13" fill="${K}"/>`, 3) + `<text x="47" y="122" text-anchor="middle" font-size="15" ${F} fill="#7cffb2">212ms</text>`);

  A['dough-empire'] = art('#3b6ea8', 'stars', '#4a7db8',
    `<path d="M120 70m-58 0a58 58 0 1 0 116 0a58 58 0 1 0-116 0" fill="#ffe9a8" opacity=".25"/>` +
    sh(`<circle cx="120" cy="70" r="44" fill="#d9a05b" stroke="${K}" stroke-width="3"/>`) +
    `<path d="M92 52a32 32 0 0 1 22-14" fill="none" stroke="#f2c88a" stroke-width="5"/>` +
    `<g fill="#4a2a12"><ellipse cx="104" cy="58" rx="7" ry="5.5"/><ellipse cx="136" cy="54" rx="5.5" ry="4.5"/><ellipse cx="140" cy="82" rx="7" ry="6"/><ellipse cx="108" cy="88" rx="6" ry="5"/><ellipse cx="122" cy="70" rx="4.5" ry="3.5"/><ellipse cx="90" cy="74" rx="3.5" ry="3"/></g>` +
    sh(`<path d="M176 92v40l9-8 6 14 7-3-6-14h13z" fill="${W}" stroke="${K}" stroke-width="3"/>`, 3) +
    sh(`<circle cx="46" cy="40" r="15" fill="#ffd447" stroke="${K}" stroke-width="3"/>`, 3) +
    `<g fill="#b9810f"><circle cx="41" cy="36" r="2.6"/><circle cx="51" cy="44" r="2.6"/><circle cx="49" cy="33" r="1.8"/></g>` +
    `<path d="M196 24l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="${W}"/><path d="M30 104l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="${W}"/>`);

  A['blast-block'] = art('#4a6bd0', 'grid', '#5578d8',
    sh(`<rect x="32" y="6" width="128" height="128" rx="10" fill="#22336f" stroke="${K}" stroke-width="3"/>`) +
    `<rect x="38" y="12" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="62" y="12" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="86" y="12" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="110" y="12" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="134" y="12" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="38" y="36" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="62" y="36" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="86" y="36" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="110" y="36" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="134" y="36" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="38" y="60" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="62" y="60" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="86" y="60" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="110" y="60" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="134" y="60" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="38" y="84" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="62" y="84" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="86" y="84" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="110" y="84" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="134" y="84" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="38" y="108" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="62" y="108" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="86" y="108" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="110" y="108" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="134" y="108" width="22" height="22" rx="4" fill="#2c3f86"/><rect x="38" y="108" width="22" height="22" rx="4" fill="#ff5a5a" stroke="${K}" stroke-width="2.5"/><path d="M42 114h9" stroke="${W}" stroke-width="2.5" opacity=".55"/><rect x="62" y="108" width="22" height="22" rx="4" fill="#ff5a5a" stroke="${K}" stroke-width="2.5"/><path d="M66 114h9" stroke="${W}" stroke-width="2.5" opacity=".55"/><rect x="86" y="108" width="22" height="22" rx="4" fill="#ffd447" stroke="${K}" stroke-width="2.5"/><path d="M90 114h9" stroke="${W}" stroke-width="2.5" opacity=".55"/><rect x="110" y="108" width="22" height="22" rx="4" fill="#ffd447" stroke="${K}" stroke-width="2.5"/><path d="M114 114h9" stroke="${W}" stroke-width="2.5" opacity=".55"/><rect x="134" y="108" width="22" height="22" rx="4" fill="#5ee07a" stroke="${K}" stroke-width="2.5"/><path d="M138 114h9" stroke="${W}" stroke-width="2.5" opacity=".55"/><rect x="134" y="84" width="22" height="22" rx="4" fill="#5ee07a" stroke="${K}" stroke-width="2.5"/><path d="M138 90h9" stroke="${W}" stroke-width="2.5" opacity=".55"/><rect x="38" y="84" width="22" height="22" rx="4" fill="#5ec8f2" stroke="${K}" stroke-width="2.5"/><path d="M42 90h9" stroke="${W}" stroke-width="2.5" opacity=".55"/><rect x="38" y="60" width="22" height="22" rx="4" fill="#5ec8f2" stroke="${K}" stroke-width="2.5"/><path d="M42 66h9" stroke="${W}" stroke-width="2.5" opacity=".55"/><rect x="110" y="60" width="22" height="22" rx="4" fill="#b07cff" stroke="${K}" stroke-width="2.5"/><path d="M114 66h9" stroke="${W}" stroke-width="2.5" opacity=".55"/><rect x="134" y="60" width="22" height="22" rx="4" fill="#b07cff" stroke="${K}" stroke-width="2.5"/><path d="M138 66h9" stroke="${W}" stroke-width="2.5" opacity=".55"/>` +
    `<rect x="38" y="84" width="118" height="22" rx="5" fill="${W}" opacity=".35"/>` +
    sh(`<rect x="170" y="52" width="22" height="22" rx="4" fill="#ff9f43" stroke="${K}" stroke-width="2.5"/><path d="M174 58h9" stroke="${W}" stroke-width="2.5" opacity=".55"/><rect x="194" y="52" width="22" height="22" rx="4" fill="#ff9f43" stroke="${K}" stroke-width="2.5"/><path d="M198 58h9" stroke="${W}" stroke-width="2.5" opacity=".55"/><rect x="194" y="76" width="22" height="22" rx="4" fill="#ff9f43" stroke="${K}" stroke-width="2.5"/><path d="M198 82h9" stroke="${W}" stroke-width="2.5" opacity=".55"/><rect x="194" y="100" width="22" height="22" rx="4" fill="#ff9f43" stroke="${K}" stroke-width="2.5"/><path d="M198 106h9" stroke="${W}" stroke-width="2.5" opacity=".55"/>`, 3) +
    `<path d="M208 20l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="${W}"/><path d="M176 128l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ffd447"/>`);

  window.GameArt = A;
})();
