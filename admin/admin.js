// Locker Control: a separate, real-time admin site for Locker.
// Everything here is enforced by the database: only accounts in locker_admins can read the message log,
// reports, bans and activity. Private messages are only visible when the sender had agreed to the
// 4 December 2026 terms before sending (see the locker_admin_message_log migration).
(() => {
'use strict';
const URL_ = 'https://cknhpxaasursaavgwxnt.supabase.co';
const KEY = 'sb_publishable_06-A9X41NotD12SfuMGnMA_od0WIAVu';
const MEDIA = 'locker-media', AVATARS = 'locker-avatars';
const sb = window.supabase.createClient(URL_, KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'locker-control-auth' }, realtime: { params: { eventsPerSecond: 20 } } });
const emailFor = u => `${u}@users.locker.invalid`;

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ago = t => { const s = Math.max(0, (Date.now() - t) / 1000); if (s < 45) return 'now'; if (s < 3600) return Math.round(s / 60) + 'm'; if (s < 86400) return Math.round(s / 3600) + 'h'; if (s < 604800) return Math.round(s / 86400) + 'd'; return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) };
const when = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const COLORS = ['#3155f6', '#0f9d76', '#d9480f', '#7b3fe4', '#c2255c', '#1c7ed6', '#2b8a3e', '#e8590c', '#5f3dc4', '#0b7285'];
const colorFor = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length] };

let me = null, view = 'overview';
const S = { warnings: new Map(), profiles: new Map(), log: new Map(), reports: new Map(), bans: new Map(), activity: new Map(), admins: new Set(), groups: {} };
const ui = { alertTab: 'lang', feedFilter: 'all', feedQ: '', feedLimit: 150, room: null, roomQ: '', peopleQ: '', showResolved: false, person: null, fresh: new Set() };

function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2600) }
function ask(title, text, ok = 'Confirm', danger = true) {
  return new Promise(res => { const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div role="dialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(text)}</p><div class="row"><button class="btn ghost" data-n>Cancel</button><button class="btn${danger ? ' danger' : ''}" data-y>${esc(ok)}</button></div></div>`;
    d.onclick = e => { if (e.target === d || e.target.closest('[data-n]')) { d.remove(); res(false) } else if (e.target.closest('[data-y]')) { d.remove(); res(true) } };
    document.body.append(d); $('[data-y]', d).focus() })
}
function prompt_(title, text, ok) {
  return new Promise(res => { const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div role="dialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(text)}</p><input class="inp" maxlength="300" placeholder="Reason (optional)"><div class="row"><button class="btn ghost" data-n>Cancel</button><button class="btn danger" data-y>${esc(ok)}</button></div></div>`;
    const inp = $('input', d); inp.onkeydown = e => { if (e.key === 'Enter') $('[data-y]', d).click() };
    d.onclick = e => { if (e.target === d || e.target.closest('[data-n]')) { d.remove(); res(null) } else if (e.target.closest('[data-y]')) { d.remove(); res(inp.value.trim()) } };
    document.body.append(d); inp.focus() })
}
async function account(body) {
  const { data: { session } } = await sb.auth.getSession();
  try { const r = await fetch(`${URL_}/functions/v1/locker-account`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: KEY, authorization: 'Bearer ' + (session ? session.access_token : KEY) }, body: JSON.stringify(body) }); return await r.json() }
  catch (e) { return { error: 'Can’t reach Locker. Check your connection.' } }
}

/* ---------- names, rooms, avatars ---------- */
const prof = id => S.profiles.get(id);
const uname = id => { const p = prof(id); return p ? '@' + p.username : '@deleted' };
const pname = (id, m) => { const p = prof(id); return p ? p.name : (m && m.sender_name) || 'Deleted account' };
function roomInfo(room) {
  if (room.startsWith('g:')) { const [school, year] = room.slice(2).split('|'); return { type: 'year', label: `${year} · ${school}`, short: `${year} year chat` } }
  if (room.startsWith('d:')) { const ids = room.split(':').slice(1); const l = ids.map(uname).join(' ↔ '); return { type: 'dm', label: l, short: l, ids } }
  if (room.startsWith('c:')) { const g = S.groups[room.slice(2)]; const l = g ? g.label : 'Group chat'; return { type: 'group', label: l, short: l } }
  return { type: 'other', label: room, short: room }
}
const avUrls = new Map();
function avatar(id, lg) {
  const p = prof(id), init = esc(((p && p.name) || '?').trim().charAt(0).toUpperCase());
  const u = avUrls.get(id);
  return `<span class="av${lg ? ' lg' : ''}" style="--c:${colorFor(id)}" data-av="${esc(id)}">${u ? `<img src="${esc(u)}" alt="">` : init}</span>`
}
async function loadAvatars(ids) {
  const need = ids.filter(id => { const p = prof(id); return p && p.avatar_path && !avUrls.has(id) });
  if (!need.length) return;
  need.forEach(id => avUrls.set(id, ''));
  const { data } = await sb.storage.from(AVATARS).createSignedUrls(need.map(id => prof(id).avatar_path), 3600);
  (data || []).forEach((d, i) => { if (d.signedUrl) { avUrls.set(need[i], d.signedUrl); $$(`[data-av="${need[i]}"]`).forEach(el => el.innerHTML = `<img src="${esc(d.signedUrl)}" alt="">`) } });
}
const deletedBy = m => !m.deleted_at ? '' : m.deleted_by && m.deleted_by === m.sender ? 'by them' : m.deleted_by && S.admins.has(m.deleted_by) ? 'by an admin' : m.deleted_by ? 'by someone else' : 'chat cleared / account removed';

/* ---------- message rendering ---------- */
function msgHtml(m, o = {}) {
  const ri = roomInfo(m.room), del = !!m.deleted_at, fresh = ui.fresh.has(m.id);
  let media = '';
  if (m.media_path) media = `<button class="media" data-media="${esc(m.media_path)}" data-kind="${esc(m.kind)}">${m.kind === 'voice' ? '▶ Voice note' : m.kind === 'video' ? '▶ Video' : '🖼 Photo'}</button>`;
  let body = esc(m.body || '');
  if (m.kind === 'poll' && m.media_meta && Array.isArray(m.media_meta.o)) body = `📊 ${body}<br><span class="mut">${m.media_meta.o.map(x => esc(typeof x === 'string' ? x : x && x.t || '')).join(' · ')}</span>`;
  if (m.kind === 'invite') body = `🎮 Game invite ${body ? '· ' + body : ''}`;
  return `<div class="m${del ? ' del' : ''}${fresh ? ' new' : ''}${o.click ? ' click' : ''}" data-m="${m.id}" data-room="${esc(m.room)}">${avatar(m.sender)}
    <div><div class="top"><b>${esc(pname(m.sender, m))}</b><span class="mut">${esc(m.sender_username ? '@' + m.sender_username : uname(m.sender))}</span>
      ${o.room === false ? '' : `<span class="tag rtag${ri.type !== 'year' ? ' dm' : ''}" title="${esc(ri.label)}">${esc(ri.short)}</span>`}
      ${del ? `<span class="tag del" title="Deleted ${esc(when(m.deleted_at))}">Deleted ${esc(deletedBy(m))}</span>` : ''}
      <span class="t" title="${esc(when(m.created_at))}">${esc(ago(Date.parse(m.created_at)))}</span></div>
      ${body ? `<div class="body">${body}</div>` : ''}${media}
      ${o.acts && !del ? `<div class="acts"><button class="btn ghost sm danger" data-delmsg="${m.id}">Delete message</button></div>` : ''}${o.extra || ''}</div></div>`
}
function sortedLog() { return [...S.log.values()].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id) }

/* ---------- views ---------- */
const VIEWS = {
  overview() {
    const log = sortedLog(), day = Date.now() - 864e5, now = Date.now();
    const online = [...S.activity.values()].filter(a => now - Date.parse(a.last_active) < 5 * 60e3).length;
    const today = log.filter(m => Date.parse(m.created_at) > day).length;
    const dels = log.filter(m => m.deleted_at).length;
    const open = [...S.reports.values()].filter(r => r.status === 'open');
    const active = [...S.activity.values()].sort((a, b) => b.last_active.localeCompare(a.last_active)).slice(0, 8);
    return `<div class="head"><div><h1>Overview</h1><p>Everything updates live as it happens.</p></div></div>
    <div class="stats">
      <div class="stat"><small>People</small><b>${S.profiles.size}</b></div>
      <div class="stat ok"><small>Online now</small><b>${online}</b></div>
      <div class="stat"><small>Messages today</small><b>${today}</b></div>
      <div class="stat"><small>Deleted messages</small><b>${dels}</b></div>
      <div class="stat${open.length ? ' warn' : ''}"><small>Open reports</small><b>${open.length}</b></div>
      <div class="stat"><small>Banned</small><b>${S.bans.size}</b></div>
      <div class="stat"><small>Waiting on warnings</small><b>${[...S.warnings.values()].filter(x => !x.acknowledged_at).length}</b></div>
    </div>
    <div class="grid2">
      <div class="panel"><h2>Latest messages <button class="lnk" data-go="feed">Open live feed →</button></h2><div class="msgs">${log.slice(0, 10).map(m => msgHtml(m, { click: true })).join('') || '<div class="empty">No messages yet.</div>'}</div></div>
      <div style="display:grid;gap:16px;align-content:start">
        <div class="panel"><h2>Open reports <button class="lnk" data-go="reports">All reports →</button></h2>${open.slice(0, 4).map(r => `<div class="rcard"><b>${esc(pname(r.reported))}</b> <span class="mut">${esc(uname(r.reported))}</span><div class="why">${esc(r.reason || 'No reason given')}</div><small class="mut">${esc(ago(Date.parse(r.created_at)))} · by ${esc(uname(r.reporter))}</small></div>`).join('') || '<div class="empty" style="padding:16px"><b>All clear</b>No open reports.</div>'}</div>
        <div class="panel"><h2>Recently active</h2>${active.map(a => `<div class="p" data-person="${esc(a.user_id)}">${avatar(a.user_id)}<div><b>${esc(pname(a.user_id))}</b><small>${esc(a.device || '')}</small></div><div class="meta">${now - Date.parse(a.last_active) < 5 * 60e3 ? '<span class="tag ok"><span class="dot"></span>Online</span>' : `<span class="tag">${esc(ago(Date.parse(a.last_active)))}</span>`}</div></div>`).join('') || '<div class="empty">Nobody yet.</div>'}</div>
      </div>
    </div>`
  },
  feed() {
    return `<div class="head"><div><h1>Live feed</h1><p>Every message as it’s sent, including ones that get deleted.</p></div></div>
    <p class="note">Private messages sent before someone agreed to the 4 December 2026 terms stay private and don’t appear here. Year chats have been switched off; old year chat messages still show.</p>
    <div class="bar"><input class="inp" id="fQ" placeholder="Search messages, names or usernames" value="${esc(ui.feedQ)}" autocomplete="off" spellcheck="false">
      <div class="chips" id="fChips">${[['all', 'All'], ['year', 'Year chats'], ['dm', 'Friends'], ['group', 'Groups'], ['deleted', 'Deleted'], ['media', 'Photos & voice']].map(([k, l]) => `<button class="chip${ui.feedFilter === k ? ' on' : ''}" data-f="${k}">${l}</button>`).join('')}</div></div>
    <div class="panel"><div class="msgs" id="fList"></div><div class="more" id="fMore"></div></div>`
  },
  chats() {
    return `<div class="head"><div><h1>Chats</h1><p>Read any conversation in full, deleted messages included.</p></div></div>
    <div class="split"><div class="panel rooms"><input class="inp" id="rQ" placeholder="Find a chat" value="${esc(ui.roomQ)}" style="margin-bottom:8px" autocomplete="off"><div id="rList"></div></div>
    <div class="panel thread" id="thread"></div></div>`
  },
  people() {
    return `<div class="head"><div><h1>People</h1><p>${S.profiles.size} accounts. Tap someone to see everything about them.</p></div></div>
    <div class="bar"><input class="inp" id="pQ" placeholder="Search by name, username or school" value="${esc(ui.peopleQ)}" autocomplete="off" spellcheck="false"></div>
    <div class="panel"><div class="people" id="pList"></div></div>`
  },
  reports() {
    return `<div class="head"><div><h1>Reports</h1><p>What people have flagged.</p></div><div class="chips"><button class="chip${ui.showResolved ? '' : ' on'}" data-rs="0">Open</button><button class="chip${ui.showResolved ? ' on' : ''}" data-rs="1">All</button></div></div>
    <div class="panel" id="repList"></div>`
  },
  alerts() {
    return `<div class="head"><div><h1>Alerts</h1><p>Things worth a look. Nothing here happens automatically: only an admin can take action.</p></div><div class="chips"><button class="chip${ui.alertTab === 'lang' ? ' on' : ''}" data-at="lang">Language</button><button class="chip${ui.alertTab === 'dodge' ? ' on' : ''}" data-at="dodge">Ban dodging</button></div></div>
    <div id="alBody"></div>`
  }
};

/* list fillers: redrawn on live changes without touching search boxes */
function fillFeed() {
  const el = $('#fList'); if (!el) return;
  const q = ui.feedQ.toLowerCase(), f = ui.feedFilter;
  const rows = sortedLog().filter(m => {
    const t = roomInfo(m.room).type;
    if (f === 'year' && t !== 'year') return false; if (f === 'dm' && t !== 'dm') return false; if (f === 'group' && t !== 'group') return false;
    if (f === 'deleted' && !m.deleted_at) return false; if (f === 'media' && !m.media_path) return false;
    if (q) { const p = prof(m.sender) || {}; return `${m.body} ${p.name || m.sender_name} ${p.username || m.sender_username} ${roomInfo(m.room).label}`.toLowerCase().includes(q) }
    return true
  });
  el.innerHTML = rows.slice(0, ui.feedLimit).map(m => msgHtml(m, { click: true })).join('') || '<div class="empty"><b>Nothing here</b>No messages match.</div>';
  $('#fMore').innerHTML = rows.length > ui.feedLimit ? `<button class="btn ghost sm" id="fMoreBtn">Show more (${rows.length - ui.feedLimit} left)</button>` : '';
  loadAvatars([...new Set(rows.slice(0, ui.feedLimit).map(m => m.sender))]);
}
function roomsList() {
  const map = new Map();
  for (const m of S.log.values()) { const r = map.get(m.room); if (!r) map.set(m.room, { room: m.room, n: 1, del: m.deleted_at ? 1 : 0, last: m }); else { r.n++; if (m.deleted_at) r.del++; if (m.created_at > r.last.created_at) r.last = m } }
  return [...map.values()].sort((a, b) => b.last.created_at.localeCompare(a.last.created_at))
}
function fillRooms() {
  const el = $('#rList'); if (!el) return;
  const q = ui.roomQ.toLowerCase();
  const rows = roomsList().filter(r => !q || roomInfo(r.room).label.toLowerCase().includes(q));
  if (!ui.room && rows.length) ui.room = rows[0].room;
  el.innerHTML = rows.map(r => { const ri = roomInfo(r.room); return `<button class="room${ui.room === r.room ? ' on' : ''}" data-room="${esc(r.room)}"><b><span>${esc(ri.label)}</span>${ri.type !== 'year' ? `<span class="tag dm">${ri.type === 'dm' ? 'Friends' : 'Group'}</span>` : ''}</b><small>${r.n} messages${r.del ? ` · ${r.del} deleted` : ''} · ${esc(ago(Date.parse(r.last.created_at)))}</small><small>${esc(pname(r.last.sender, r.last))}: ${esc(r.last.body || r.last.kind)}</small></button>` }).join('') || '<div class="empty">No chats.</div>';
  fillThread();
}
function fillThread() {
  const el = $('#thread'); if (!el) return;
  if (!ui.room) { el.innerHTML = '<div class="empty"><b>Pick a chat</b>Choose a conversation on the left.</div>'; return }
  const ri = roomInfo(ui.room);
  const msgs = [...S.log.values()].filter(m => m.room === ui.room).sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id);
  const box = $('.msgs', el), atBottom = !box || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  el.innerHTML = `<div class="thead"><h2>${esc(ri.label)}</h2><span class="tag">${msgs.length} messages</span><span class="sp"></span><button class="btn ghost sm danger" data-clear="${esc(ui.room)}">Clear chat</button></div>
    <div class="msgs">${msgs.map(m => msgHtml(m, { room: false, acts: true })).join('') || '<div class="empty">No messages.</div>'}</div>`;
  const nb = $('.msgs', el); if (atBottom) nb.scrollTop = nb.scrollHeight;
  loadAvatars([...new Set(msgs.map(m => m.sender))]);
}
function personStats(id) { let n = 0, d = 0; for (const m of S.log.values()) if (m.sender === id) { n++; if (m.deleted_at) d++ } return { n, d } }
function fillPeople() {
  const el = $('#pList'); if (!el) return;
  const q = ui.peopleQ.toLowerCase(), now = Date.now();
  const rows = [...S.profiles.values()].filter(p => !q || `${p.name} ${p.username} ${p.school} ${p.year}`.toLowerCase().includes(q))
    .sort((a, b) => ((S.activity.get(b.id) || {}).last_active || '').localeCompare((S.activity.get(a.id) || {}).last_active || '') || a.name.localeCompare(b.name));
  el.innerHTML = rows.map(p => { const a = S.activity.get(p.id), st = personStats(p.id), on = a && now - Date.parse(a.last_active) < 5 * 60e3;
    return `<div class="p" data-person="${esc(p.id)}">${avatar(p.id)}<div><b>${esc(p.name)}</b><small>@${esc(p.username)} · ${esc(p.year)} · ${esc(p.school)}</small></div>
    <div class="meta">${S.admins.has(p.id) ? '<span class="tag dm">Admin</span>' : ''}${S.bans.has(p.id) ? '<span class="tag ban">Banned</span>' : ''}${on ? '<span class="tag ok"><span class="dot"></span>Online</span>' : a ? `<span class="tag">${esc(ago(Date.parse(a.last_active)))}</span>` : ''}<span class="tag">${st.n} msgs${st.d ? ` · ${st.d} deleted` : ''}</span></div></div>` }).join('') || '<div class="empty">Nobody matches.</div>';
  loadAvatars(rows.slice(0, 80).map(p => p.id));
}
function fillReports() {
  const el = $('#repList'); if (!el) return;
  const rows = [...S.reports.values()].filter(r => ui.showResolved || r.status === 'open').sort((a, b) => b.created_at.localeCompare(a.created_at));
  el.innerHTML = rows.map(r => { const m = r.message_id && S.log.get(r.message_id);
    return `<div class="rcard${r.status !== 'open' ? ' done' : ''}" data-rep="${r.id}"><div class="top" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${avatar(r.reported)}<b>${esc(pname(r.reported))}</b><span class="mut">${esc(uname(r.reported))}</span>${S.bans.has(r.reported) ? '<span class="tag ban">Banned</span>' : ''}<span class="tag${r.status === 'open' ? ' del' : ''}">${esc(r.status)}</span><span class="mut" style="margin-left:auto;font-size:12px">${esc(when(r.created_at))} · reported by ${esc(uname(r.reporter))}</span></div>
      <div class="why"><b>Reason:</b> ${esc(r.reason || 'No reason given')}</div>
      ${r.message_text ? `<div class="q">${esc(r.message_text)}</div>` : ''}${r.media_path ? `<button class="media" data-media="${esc(r.media_path)}" data-kind="${esc(m ? m.kind : 'image')}">🖼 Reported media</button>` : ''}
      ${m && m.deleted_at ? `<p class="mut" style="font-size:13px">Message deleted ${esc(deletedBy(m))}.</p>` : ''}
      <div class="acts" style="margin-top:10px">${r.message_id && !(m && m.deleted_at) ? `<button class="btn ghost sm danger" data-ra="delmsg">Delete message</button>` : ''}${r.message_id && m ? `<button class="btn ghost sm" data-ra="ctx">See in chat</button>` : ''}${r.reported ? (S.bans.has(r.reported) ? '<button class="btn ghost sm" data-ra="unban">Unban</button>' : '<button class="btn ghost sm danger" data-ra="ban">Ban</button>') : ''}<button class="btn ghost sm" data-ra="person">Profile</button>${r.status === 'open' ? '<button class="btn sm" data-ra="resolve">Resolve</button>' : '<button class="btn ghost sm" data-ra="reopen">Reopen</button>'}</div></div>` }).join('') || '<div class="empty"><b>All clear</b>No reports to look at.</div>';
}
function fillLang() {
  const el = $('#alList'); if (!el) return;
  const rows = sortedLog().filter(m => m.flagged);
  el.innerHTML = rows.map(m => msgHtml(m, { click: true, extra: `<div class="acts"><button class="btn sm" data-warnmsg="${m.id}">Warn</button><button class="btn ghost sm" data-person="${esc(m.sender)}">Profile</button>${m.deleted_at ? '' : `<button class="btn ghost sm danger" data-delmsg="${m.id}">Delete message</button>`}</div>` })).join('') || '<div class="empty"><b>Nothing flagged</b>No bad language spotted in new messages.</div>';
  loadAvatars([...new Set(rows.map(m => m.sender))]);
}
function fillAlertTab() {
  const b = $('#alBody'); if (!b) return;
  if (ui.alertTab === 'lang') { b.innerHTML = `<p class="note">Messages with words on the bad-language list. This is only a flag: nobody is warned or banned unless you choose to. The list is strict, so read the message before acting.</p><div class="panel" id="alList"></div>`; fillLang() }
  else { b.innerHTML = `<p class="note">“Same device” is a strong sign it’s the same person. “Same network” can just mean the same school or home Wi-Fi, so check before acting.</p><div class="panel" id="alList"><div class="spin"></div></div>`; fillAlerts() }
}
async function fillAlerts() {
  const { data, error } = await sb.rpc('locker_admin_alerts'); const el = $('#alList'); if (!el) return;
  if (error) { el.innerHTML = '<div class="empty">Couldn’t load alerts.</div>'; return }
  el.innerHTML = (data || []).map(a => `<div class="rcard" data-uid="${esc(a.user_id)}"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">${avatar(a.user_id)}<b>${esc(pname(a.user_id))}</b><span class="mut">@${esc(a.username)}</span><span class="tag${a.how === 'dev' ? ' del' : ''}">${a.how === 'dev' ? 'Same device' : 'Same network'}</span><span class="mut" style="margin-left:auto;font-size:12px">seen ${esc(ago(Date.parse(a.seen)))}</span></div>
    <div class="why">Matches banned account <b>@${esc(a.banned_username)}</b></div><div class="acts">${S.bans.has(a.user_id) ? '<button class="btn ghost sm" data-aa="unban">Unban</button>' : '<button class="btn sm danger" data-aa="ban">Ban this account too</button>'}<button class="btn ghost sm" data-aa="person">Profile</button></div></div>`).join('') || '<div class="empty"><b>No alerts</b>Nobody has been spotted coming back after a ban.</div>';
}
function fillPerson() {
  const d = $('.drawer'); if (!d || !ui.person) return;
  const id = ui.person, p = prof(id);
  if (!p) { d.innerHTML = '<button class="ib x" data-close aria-label="Close">✕</button><div class="empty"><b>Account deleted</b></div>'; return }
  const a = S.activity.get(id), st = personStats(id), self = id === me, adm = S.admins.has(id);
  const msgs = [...S.log.values()].filter(m => m.sender === id).sort((x, y) => y.created_at.localeCompare(x.created_at)).slice(0, 200);
  const reps = [...S.reports.values()].filter(r => r.reported === id);
  d.innerHTML = `<button class="ib x" data-close aria-label="Close"><svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    <div class="prof">${avatar(id, true)}<div><h2>${esc(p.name)}</h2><span class="mut">@${esc(p.username)}</span> ${adm ? '<span class="tag dm">Admin</span>' : ''}${S.bans.has(id) ? '<span class="tag ban">Banned</span>' : ''}</div></div>
    <dl class="kv"><dt>School</dt><dd>${esc(p.school)} · ${esc(p.year)}</dd><dt>Joined</dt><dd>${esc(when(p.created_at))}</dd>
      <dt>Last active</dt><dd>${a ? esc(when(a.last_active)) : 'Not seen yet'}</dd><dt>Device</dt><dd>${esc((a && a.device) || '—')}</dd>
      <dt>Terms</dt><dd>${p.terms_accepted_at ? (Date.parse(p.terms_accepted_at) >= Date.parse('2026-12-04T00:00:00Z') ? `Agreed to new terms ${esc(when(p.terms_accepted_at))}` : 'Hasn’t agreed to the new terms yet (private messages hidden)') : 'Not agreed'}</dd>
      <dt>Warnings</dt><dd>${[...S.warnings.values()].filter(x => x.user_id === id).length}</dd><dt>Messages</dt><dd>${st.n} visible to you · ${st.d} deleted</dd><dt>Reports</dt><dd>${reps.length} against them</dd>
      ${S.bans.has(id) ? `<dt>Ban reason</dt><dd>${esc(S.bans.get(id).reason || '—')}</dd>` : ''}</dl>
    ${self || adm ? '<p class="note">You can’t take action on admin accounts here.</p>' : `<div class="acts" style="margin-bottom:18px">${S.bans.has(id) ? '<button class="btn sm" data-pa="unban">Unban</button>' : '<button class="btn sm danger" data-pa="ban">Ban</button>'}<button class="btn sm" data-pa="warn">Warn</button><button class="btn ghost sm" data-pa="pw">Reset password</button><button class="btn ghost sm" data-pa="avatar">Remove photo</button><button class="btn ghost sm danger" data-pa="msgs">Delete all messages</button><button class="btn ghost sm danger" data-pa="delete">Delete account</button></div>`}
    ${(() => { const ws = [...S.warnings.values()].filter(x => x.user_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at)); return ws.length ? `<div class="panel" style="margin-bottom:16px"><h2>Warnings · ${ws.length}</h2>${ws.map(x => `<div class="rcard"><div class="why">${esc(x.reason)}</div><small class="mut">${esc(when(x.created_at))} · ${x.acknowledged_at ? `<span class="tag ok">Agreed ${esc(ago(Date.parse(x.acknowledged_at)))}</span>` : '<span class="tag del">Waiting for them to agree</span>'}</small></div>`).join('')}</div>` : '' })()}
    <div class="panel"><h2>Their messages</h2><div class="msgs">${msgs.map(m => msgHtml(m, { click: true })).join('') || '<div class="empty">No messages you can see.</div>'}</div></div>`;
  loadAvatars([id]);
}
function openPerson(id) {
  closePerson(); ui.person = id;
  const s = document.createElement('div'); s.className = 'scrim'; s.onclick = closePerson;
  const d = document.createElement('aside'); d.className = 'drawer'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
  document.body.append(s, d); fillPerson(); const x = $('[data-close]', d); if (x) x.focus();
}
function closePerson() { ui.person = null; $$('.scrim,.drawer').forEach(e => e.remove()) }

function fillCurrent() { if (view === 'alerts' && ui.alertTab === 'lang') fillLang(); ({ feed: fillFeed, chats: fillRooms, people: fillPeople, reports: fillReports })[view]?.(); if (ui.person) fillPerson(); badge() }
function badge() { const n = [...S.reports.values()].filter(r => r.status === 'open').length, e = $('#nRep'); e.hidden = !n; e.textContent = n }

function go(v) {
  view = v; $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  const main = $('#main'); main.innerHTML = VIEWS[v](); window.scrollTo(0, 0);
  if (v === 'overview') loadAvatars([...new Set(sortedLog().slice(0, 10).map(m => m.sender).concat([...S.activity.keys()].slice(0, 8)))]);
  if (v === 'alerts') fillAlertTab(); else fillCurrent();
  if (window.gsap && !matchMedia('(prefers-reduced-motion: reduce)').matches) gsap.from(main.children, { y: 14, opacity: 0, duration: .5, stagger: .05, ease: 'power3.out', clearProps: 'all' });
  history.replaceState(null, '', '#' + v);
}
let redrawT = 0;
function redraw() { if (redrawT) return; redrawT = requestAnimationFrame(() => { redrawT = 0; if (view === 'overview') { const y = scrollY; $('#main').innerHTML = VIEWS.overview(); scrollTo(0, y); badge(); loadAvatars([...new Set(sortedLog().slice(0, 10).map(m => m.sender))]) } else fillCurrent() }) }

/* ---------- media ---------- */
async function openMedia(path, kind) {
  const { data, error } = await sb.storage.from(MEDIA).createSignedUrl(path, 600);
  if (error || !data) return toast('That file has been removed, or you can’t open it.');
  const lb = document.createElement('div'); lb.className = 'lb';
  lb.innerHTML = kind === 'voice' ? `<audio controls autoplay src="${esc(data.signedUrl)}"></audio>` : kind === 'video' ? `<video controls autoplay playsinline src="${esc(data.signedUrl)}"></video>` : `<img src="${esc(data.signedUrl)}" alt="Message photo">`;
  lb.onclick = e => { if (e.target === lb) lb.remove() }; document.body.append(lb);
}

/* ---------- actions ---------- */
async function deleteMessage(id) {
  const m = S.log.get(+id); if (!m) return;
  if (!await ask('Delete this message?', 'It will be removed from the chat for everyone. You’ll still see the copy here, marked as deleted.', 'Delete')) return false;
  const { error } = await sb.from('locker_messages').delete().eq('id', m.id);
  if (error) { toast('Couldn’t delete it.'); return false }
  if (m.media_path) await sb.storage.from(MEDIA).remove([m.media_path]).catch(() => { });
  toast('Message deleted'); return true
}
async function ban(id, preset) {
  const why = preset ?? await prompt_(`Ban ${pname(id)}?`, 'They’ll be signed out and blocked from Locker.', 'Ban'); if (why === null) return;
  const { error } = await sb.from('locker_bans').insert({ user_id: id, banned_by: me, reason: (why || '').slice(0, 300) || null });
  if (error) return toast('Couldn’t ban them.');
  S.bans.set(id, { user_id: id, reason: why }); toast('Banned'); fillCurrent()
}
async function warn(id, preset) {
  const why = await reasonBox(`Warn ${pname(id)}`, 'They’ll see this reason on their screen and can’t use Locker until they agree they won’t do it again.', 'Send warning', preset || '');
  if (!why) return;
  const { data, error } = await sb.from('locker_warnings').insert({ user_id: id, reason: why.slice(0, 500), created_by: me }).select().single();
  if (error) return toast('Couldn’t send the warning.');
  S.warnings.set(data.id, data); toast('Warning sent'); fillCurrent()
}
function reasonBox(title, text, ok, value) {
  return new Promise(res => { const d = document.createElement('div'); d.className = 'dlg';
    d.innerHTML = `<div role="dialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(text)}</p><textarea class="inp" rows="3" maxlength="500" style="padding:12px 14px;min-height:90px;resize:vertical" placeholder="What did they do? (required)">${esc(value)}</textarea><div class="row"><button class="btn ghost" data-n>Cancel</button><button class="btn" data-y disabled>${esc(ok)}</button></div></div>`;
    const ta = $('textarea', d), y = $('[data-y]', d); const chk = () => y.disabled = !ta.value.trim(); ta.oninput = chk; chk();
    d.onclick = e => { if (e.target === d || e.target.closest('[data-n]')) { d.remove(); res(null) } else if (e.target.closest('[data-y]')) { d.remove(); res(ta.value.trim()) } };
    document.body.append(d); ta.focus() })
}
async function unban(id) { const { error } = await sb.from('locker_bans').delete().eq('user_id', id); if (error) return toast('Couldn’t unban them.'); S.bans.delete(id); toast('Unbanned'); fillCurrent() }
async function personAction(a, id) {
  const n = pname(id);
  if (a === 'ban') return ban(id); if (a === 'unban') return unban(id);
  if (a === 'warn') return warn(id);
  if (a === 'pw') { if (!await ask(`Reset ${n}’s password?`, 'Their old password stops working. You’ll get a temporary one to give them in person.', 'Reset')) return;
    const r = await account({ action: 'admin_reset_password', userId: id }); if (r.error) return toast(r.error);
    const d = document.createElement('div'); d.className = 'dlg'; d.innerHTML = `<div><h3>New password for ${esc(n)}</h3><p>Tell them in person. They log in as <b>@${esc(prof(id).username)}</b> and can change it on their profile.</p><div class="pw">${esc(r.password)}</div><div class="row"><button class="btn ghost" data-copy>Copy</button><button class="btn" data-x>Done</button></div></div>`;
    d.onclick = e => { if (e.target.closest('[data-copy]')) navigator.clipboard.writeText(r.password).then(() => toast('Copied'), () => toast('Couldn’t copy')); if (e.target === d || e.target.closest('[data-x]')) d.remove() }; document.body.append(d); return }
  if (a === 'avatar') { if (!await ask(`Remove ${n}’s profile photo?`, 'Their photo will be deleted.', 'Remove')) return; const r = await account({ action: 'admin_remove_avatar', userId: id }); if (r.error) return toast(r.error); avUrls.delete(id); const p = prof(id); if (p) p.avatar_path = null; toast('Photo removed'); fillCurrent(); return }
  if (a === 'msgs') { if (!await ask(`Delete all of ${n}’s messages?`, 'They’ll disappear from every chat. Copies stay here, marked as deleted.', 'Delete all')) return; const r = await account({ action: 'admin_clear_user_messages', userId: id }); if (r.error) return toast(r.error); toast(`Deleted ${r.removed} messages`); return }
  if (a === 'delete') { if (!await ask(`Delete ${n}’s account?`, 'Their profile, friends, photos and voice notes are erased for good. The message log keeps a copy of what they sent.', 'Delete account')) return; const r = await account({ action: 'admin_delete_user', userId: id }); if (r.error) return toast(r.error); S.profiles.delete(id); closePerson(); toast('Account deleted'); fillCurrent() }
}

document.addEventListener('click', async e => {
  const t = e.target;
  const nav = t.closest('#nav button'); if (nav) return go(nav.dataset.v);
  const g = t.closest('[data-go]'); if (g) return go(g.dataset.go);
  if (t.closest('[data-close]')) return closePerson();
  const md = t.closest('[data-media]'); if (md) { e.stopPropagation(); return openMedia(md.dataset.media, md.dataset.kind) }
  const dm = t.closest('[data-delmsg]'); if (dm) { dm.disabled = true; await deleteMessage(dm.dataset.delmsg); dm.disabled = false; return }
  const cl = t.closest('[data-clear]'); if (cl) { if (!await ask('Clear this whole chat?', 'Every message in it is removed for everyone. Copies stay here, marked as deleted.', 'Clear chat')) return; const r = await account({ action: 'admin_clear_room', room: cl.dataset.clear }); toast(r.error || `Cleared ${r.removed} messages`); return }
  const at = t.closest('[data-at]'); if (at) { ui.alertTab = at.dataset.at; $$('[data-at]').forEach(c => c.classList.toggle('on', c === at)); return fillAlertTab() }
  const wm = t.closest('[data-warnmsg]'); if (wm) { const m = S.log.get(+wm.dataset.warnmsg); if (m) await warn(m.sender, `Inappropriate language: “${(m.body || '').slice(0, 200)}”`); return }
  const fc = t.closest('[data-f]'); if (fc) { ui.feedFilter = fc.dataset.f; ui.feedLimit = 150; $$('#fChips .chip').forEach(c => c.classList.toggle('on', c === fc)); return fillFeed() }
  if (t.closest('#fMoreBtn')) { ui.feedLimit += 150; return fillFeed() }
  const rs = t.closest('[data-rs]'); if (rs) { ui.showResolved = rs.dataset.rs === '1'; $$('[data-rs]').forEach(c => c.classList.toggle('on', c === rs)); return fillReports() }
  const rm = t.closest('.room[data-room]'); if (rm) { ui.room = rm.dataset.room; $$('.room').forEach(r => r.classList.toggle('on', r === rm)); return fillThread() }
  const pa = t.closest('[data-pa]'); if (pa) { pa.disabled = true; await personAction(pa.dataset.pa, ui.person); pa.disabled = false; return }
  const ra = t.closest('[data-ra]'); if (ra) { const r = S.reports.get(+ra.closest('[data-rep]').dataset.rep); if (!r) return; const a = ra.dataset.ra; ra.disabled = true;
    if (a === 'delmsg') { if (await deleteMessage(r.message_id)) { await sb.from('locker_reports').update({ status: 'resolved' }).eq('id', r.id); r.status = 'resolved' } }
    else if (a === 'ban') await ban(r.reported); else if (a === 'unban') await unban(r.reported);
    else if (a === 'person') openPerson(r.reported);
    else if (a === 'ctx') { const m = S.log.get(r.message_id); ui.room = m.room; go('chats'); setTimeout(() => { const el = $(`#thread [data-m="${m.id}"]`); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('new') } }, 60) }
    else { const st = a === 'resolve' ? 'resolved' : 'open'; const { error } = await sb.from('locker_reports').update({ status: st }).eq('id', r.id); if (error) toast('That didn’t work.'); else r.status = st }
    ra.disabled = false; fillCurrent(); return }
  const aa = t.closest('[data-aa]'); if (aa) { const id = aa.closest('[data-uid]').dataset.uid; if (aa.dataset.aa === 'person') return openPerson(id); aa.disabled = true; if (aa.dataset.aa === 'ban') await ban(id, 'Ban dodging'); else await unban(id); return fillAlerts() }
  const pp = t.closest('[data-person]'); if (pp) return openPerson(pp.dataset.person);
  const mm = t.closest('.m.click'); if (mm && !t.closest('button')) { ui.room = mm.dataset.room; closePerson(); go('chats'); setTimeout(() => { const el = $(`#thread [data-m="${mm.dataset.m}"]`); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('new') } }, 60) }
});
document.addEventListener('input', e => {
  const id = e.target.id; clearTimeout(document.inputT);
  document.inputT = setTimeout(() => { if (id === 'fQ') { ui.feedQ = e.target.value.trim(); ui.feedLimit = 150; fillFeed() } else if (id === 'rQ') { ui.roomQ = e.target.value.trim(); fillRooms() } else if (id === 'pQ') { ui.peopleQ = e.target.value.trim(); fillPeople() } }, 150)
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { const lb = $('.lb'); if (lb) return lb.remove(); if (ui.person) closePerson() } });

/* ---------- data + realtime ---------- */
async function loadAll() {
  const [p, l, r, b, a, ad, rooms, w] = await Promise.all([
    sb.from('locker_profiles').select('id,username,name,school,year,avatar_path,created_at,terms_accepted_at').limit(5000),
    sb.from('locker_message_log').select('*').order('created_at', { ascending: false }).limit(5000),
    sb.from('locker_reports').select('*').order('created_at', { ascending: false }).limit(1000),
    sb.from('locker_bans').select('*'),
    sb.from('locker_activity').select('*'),
    sb.from('locker_admins').select('user_id'),
    account({ action: 'admin_list_rooms' }),
    sb.from('locker_warnings').select('*').order('created_at', { ascending: false }).limit(2000)]);
  (p.data || []).forEach(x => S.profiles.set(x.id, x));
  (l.data || []).forEach(x => S.log.set(x.id, x));
  (r.data || []).forEach(x => S.reports.set(x.id, x));
  (b.data || []).forEach(x => S.bans.set(x.user_id, x));
  (a.data || []).forEach(x => S.activity.set(x.user_id, x));
  (ad.data || []).forEach(x => S.admins.add(x.user_id));
  (w.data || []).forEach(x => S.warnings.set(x.id, x));
  (rooms.rooms || []).forEach(x => { if (x.type === 'groupchat') S.groups[x.groupId] = { label: x.label, members: x.members } });
  if (l.error) toast('Couldn’t load the message log.');
}
function setLive(state) { const el = $('#live'); el.className = 'live ' + state; $('span', el).textContent = state === 'on' ? 'Live' : state === 'off' ? 'Reconnecting…' : 'Connecting'; }
let chan = null;
function subscribe() {
  if (chan) sb.removeChannel(chan);
  const up = (map, key) => ({ eventType, new: n, old: o }) => { if (eventType === 'DELETE') map.delete(o[key]); else map.set(n[key], { ...(map.get(n[key]) || {}), ...n }); redraw() };
  chan = sb.channel('control-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'locker_message_log' }, ({ eventType, new: n }) => {
      if (eventType === 'DELETE') return; const isNew = !S.log.has(n.id); S.log.set(n.id, n);
      if (isNew) { ui.fresh.add(n.id); setTimeout(() => ui.fresh.delete(n.id), 2000) }
      redraw() })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'locker_reports' }, ({ eventType, new: n, old: o }) => { if (eventType === 'INSERT') toast('New report'); up(S.reports, 'id')({ eventType, new: n, old: o }) })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'locker_bans' }, up(S.bans, 'user_id'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'locker_warnings' }, up(S.warnings, 'id'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'locker_activity' }, up(S.activity, 'user_id'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'locker_profiles' }, up(S.profiles, 'id'))
    .subscribe(s => setLive(s === 'SUBSCRIBED' ? 'on' : s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED' ? 'off' : ''));
}
// keep relative times ("5m") fresh and pick up anything missed while a tab slept
setInterval(() => { if (view === 'overview') redraw() }, 30000);
document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && me) { const { data } = await sb.from('locker_message_log').select('*').gte('created_at', new Date(Date.now() - 30 * 60e3).toISOString()); (data || []).forEach(x => S.log.set(x.id, x)); redraw() } });

/* ---------- sign in ---------- */
async function start(session) {
  const uid = session.user.id;
  const { data: adm, error } = await sb.from('locker_admins').select('user_id').eq('user_id', uid).maybeSingle();
  if (error || !adm) { await sb.auth.signOut(); showLogin(error ? 'Can’t reach Locker. Try again.' : 'This account isn’t an admin.'); return }
  me = uid;
  $('#login').hidden = true; $('#app').hidden = false; document.body.classList.remove('boot');
  $('#main').innerHTML = '<div class="spin"></div>';
  await loadAll();
  const p = prof(me); $('#meName').textContent = p ? '@' + p.username : '';
  subscribe();
  const h = location.hash.slice(1); go(VIEWS[h] ? h : 'overview');
}
function showLogin(err) { $('#app').hidden = true; $('#login').hidden = false; document.body.classList.remove('boot'); $('#lgErr').textContent = err || ''; setTimeout(() => $('#lgUser').focus(), 50) }
$('#lgForm').onsubmit = async e => {
  e.preventDefault(); const u = $('#lgUser').value.trim().toLowerCase().replace(/^@/, ''), pw = $('#lgPass').value, b = $('#lgGo');
  if (!/^[a-z0-9_]{3,16}$/.test(u)) return $('#lgErr').textContent = 'Enter your Locker username.';
  b.disabled = true; $('#lgErr').textContent = '';
  const { data, error } = await sb.auth.signInWithPassword({ email: emailFor(u), password: pw });
  b.disabled = false;
  if (error || !data.session) { $('#lgErr').textContent = 'Wrong username or password.'; $('.lgbox').animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 300 }); return }
  $('#lgPass').value = ''; start(data.session)
};
$('#out').onclick = async () => { if (chan) sb.removeChannel(chan); await sb.auth.signOut(); location.replace(location.pathname) };
$('#theme').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem('lc:theme', t) } catch (e) { } };
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && me) location.replace(location.pathname) });
(async () => { const { data: { session } } = await sb.auth.getSession(); if (session) start(session); else showLogin() })();
})();
