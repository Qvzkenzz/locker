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

let me = null, view = 'overview', isOwner = false;
const S = { site: null, schools: null, ai: null, warnings: new Map(), profiles: new Map(), log: new Map(), reports: new Map(), bans: new Map(), activity: new Map(), admins: new Set(), owners: new Set(), groups: {} };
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
const OWNER_VIEWS = ['servers', 'site']; // only the owner sees these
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
  servers() {
    return `<div class="head"><div><h1>AI servers</h1><p>People who applied for their Locker AI to get its own sandbox server. Up to 10 can be approved.</p></div><div class="chips" id="svCap"></div></div>
    <div class="panel" id="svList"><p class="mut" style="padding:14px 4px">Loading…</p></div>`
  },
  reports() {
    return `<div class="head"><div><h1>Reports</h1><p>What people have flagged.</p></div><div class="chips"><button class="chip${ui.showResolved ? '' : ' on'}" data-rs="0">Open</button><button class="chip${ui.showResolved ? ' on' : ''}" data-rs="1">All</button></div></div>
    <div class="panel" id="repList"></div>`
  },

  site() {
    const st = S.site;
    if (!st) return `<div class="head"><div><h1>Site controls</h1><p>Couldn’t load the site settings. Check your connection and reload.</p></div></div>`;
    const on = (k) => st[k] ? ' checked' : '';
    const tones = [['info', 'Info (blue)'], ['good', 'Good news (green)'], ['warn', 'Heads up (amber)'], ['alert', 'Urgent (red)']];
    const live = [st.lockdown_on && '<span class="tag ban">Lockdown on</span>', st.maintenance_on && '<span class="tag warn">Maintenance on</span>', st.signups_paused && '<span class="tag warn">Sign-ups paused</span>', st.notice_on && '<span class="tag ok">Notice showing</span>'].filter(Boolean).join(' ') || '<span class="tag ok"><span class="dot"></span>Everything normal</span>';
    return `<div class="head"><div><h1>Site controls</h1><p>Changes reach everyone on Locker straight away.</p></div><div>${live}</div></div>
    ${st.updated_at ? `<p class="note">Last changed ${esc(when(Date.parse(st.updated_at)))}${st.updated_by ? ' by ' + esc(uname(st.updated_by)) : ''}.</p>` : ''}
    <div class="sitegrid">
      <div class="panel sc upd"><h2>Update everyone now</h2><p class="mut">Pushes the latest version of Locker to everyone who has it open. Their screen blurs, shows “Updating Locker” and reloads in about 3 seconds. Nothing is lost except a message they’re halfway through typing.</p>
        <button class="btn" id="liveUpdate" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>Update everyone now</button>
        ${st.reload_at ? `<p class="note" style="margin:10px 0 0">Last sent ${esc(when(Date.parse(st.reload_at)))}.</p>` : ''}</div>
      <form class="panel sc" data-sc="notice"><h2>Site-wide notice</h2><p class="mut">A banner across the top of Locker for everyone, including the log-in page.</p>
        <label class="sw"><input type="checkbox" name="notice_on"${on('notice_on')}><i></i><span>Show the notice</span></label>
        <div class="field"><label>Message</label><textarea class="inp" name="notice_text" maxlength="400" rows="3" placeholder="e.g. Locker will be down for 10 minutes at 8pm tonight.">${esc(st.notice_text)}</textarea></div>
        <div class="field"><label>Style</label><select class="inp" name="notice_tone">${tones.map(([v, l]) => `<option value="${v}"${st.notice_tone === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="snprev tone-${esc(st.notice_tone)}" data-prev>${esc(st.notice_text || 'Your message will look like this.')}</div>
        <button class="btn">Save notice</button></form>
      <form class="panel sc" data-sc="maintenance"><h2>Maintenance mode</h2><p class="mut">Closes Locker for everyone except admins. People see your message on a full screen until you switch it off. New sign-ups are blocked too.</p>
        <label class="sw"><input type="checkbox" name="maintenance_on"${on('maintenance_on')}><i></i><span>Maintenance mode</span></label>
        <div class="field"><label>Message people see</label><textarea class="inp" name="maintenance_text" maxlength="400" rows="3" placeholder="Locker is having some upgrades. Back soon!">${esc(st.maintenance_text)}</textarea></div>
        <button class="btn">Save</button></form>
      <form class="panel sc" data-sc="lockdown"><h2>Lockdown mode</h2><p class="mut">An emergency freeze. People can still log in and read, but nobody except admins can send messages, post stories, add friends, make groups or vote in polls. Sign-ups stop too. A red banner explains why.</p>
        <label class="sw danger"><input type="checkbox" name="lockdown_on"${on('lockdown_on')}><i></i><span>Lockdown</span></label>
        <div class="field"><label>Reason shown to everyone</label><textarea class="inp" name="lockdown_text" maxlength="400" rows="3" placeholder="We’re dealing with a problem. Messaging is paused for now.">${esc(st.lockdown_text)}</textarea></div>
        <button class="btn">Save</button></form>
      <form class="panel sc" data-sc="signups"><h2>Pause sign-ups</h2><p class="mut">Stops new accounts being made. Everyone who already has an account carries on as normal.</p>
        <label class="sw"><input type="checkbox" name="signups_paused"${on('signups_paused')}><i></i><span>Pause sign-ups</span></label>
        <div class="field"><label>Message on the sign-up form</label><textarea class="inp" name="signups_text" maxlength="400" rows="2" placeholder="New accounts are paused for now. Check back soon.">${esc(st.signups_text)}</textarea></div>
        <button class="btn">Save</button></form>
      <form class="panel sc" data-sc="idle"><h2>Auto sign-out</h2><p class="mut">Signs people out of Locker and Locker Control after a stretch with no activity on that device (no taps, clicks, typing or scrolling).</p>
        <label class="sw"><input type="checkbox" name="idle_on"${on('idle_on')}><i></i><span>Sign out inactive people</span></label>
        <div class="field"><label>After this many hours with no activity</label><input class="inp" type="number" name="idle_hours" min="0.25" max="72" step="0.25" value="${esc(st.idle_hours)}"></div>
        <button class="btn">Save</button></form>
      <form class="panel sc" data-sc="ai"><h2>Locker AI</h2><p class="mut">The study buddy chatbot. Each pupil gets a daily number of messages, reset at midnight UK time. Admins have no limit.</p>
        <div class="sstats" id="aiStats">${aiStatsHtml()}</div>
        <label class="sw"><input type="checkbox" name="ai_on"${on('ai_on')}><i></i><span>Locker AI is on</span></label>
        <div class="field"><label>Messages per pupil per day</label><input class="inp" type="number" name="ai_daily" min="0" max="1000" step="1" value="${esc(st.ai_daily ?? 50)}"></div>
        <button class="btn">Save</button></form>
      <div class="panel sc"><h2>School list</h2><p class="mut">Every school in the UK, from the official government lists: Scotland (built in), England (Get Information About Schools), Wales and Northern Ireland (Department of Education).</p>
        <div class="sstats" id="schoolStats">${S.schools ? schoolStatsHtml() : '<span class="mut">Loading…</span>'}</div>
        <p class="mut" style="margin:10px 0">Year names follow the school: S1–S6 in Scotland, Year 7–13 in England and Wales, Year 8–14 in Northern Ireland.</p>
        <button class="btn ghost" id="schoolRefresh">Refresh from the government lists</button></div>
    </div>`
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
/* ---------- AI servers ---------- */
async function aiFn(body) {
  const { data: { session } } = await sb.auth.getSession();
  try { const r = await fetch(`${URL_}/functions/v1/locker-ai`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: KEY, authorization: 'Bearer ' + (session ? session.access_token : KEY) }, body: JSON.stringify(body) }); return await r.json() }
  catch (e) { return { error: 'Can’t reach Locker AI. Check your connection.' } }
}
const siteSlug = u => String(u || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63);
async function loadServers() {
  const { data, error } = await sb.from('locker_ai_servers').select('*').order('applied_at', { ascending: false });
  if (error) { toast('Couldn’t load AI servers.'); S.servers = S.servers || []; } else S.servers = data || [];
  const vm = await aiFn({ action: 'status' }); S.vmOn = !!vm.vm; S.sitesDomain = vm.sites || '';
  if (view === 'servers') fillServers();
}
function fillServers() {
  const el = $('#svList'); if (!el) return; if (!S.servers) { loadServers(); return }
  const order = { pending: 0, approved: 1, suspended: 2, rejected: 3 };
  const rows = [...S.servers].sort((a, b) => (order[a.status] - order[b.status]) || b.applied_at.localeCompare(a.applied_at));
  const used = rows.filter(r => r.status === 'approved').length;
  const cap = $('#svCap'); if (cap) cap.innerHTML = `<span class="tag${used >= 10 ? ' ban' : ' ok'}">${used} of 10 approved</span><span class="tag${S.vmOn ? ' ok' : ' ban'}">${S.vmOn ? 'Server computer connected' : 'Server computer not connected'}</span>`;
  const tag = st => `<span class="tag${st === 'approved' ? ' ok' : st === 'pending' ? ' del' : st === 'suspended' ? ' ban' : ''}">${({ pending: 'Waiting', approved: 'Approved', suspended: 'Paused', rejected: 'Rejected' })[st] || esc(st)}</span>`;
  el.innerHTML = rows.length ? rows.map(r => `<div class="rcard${r.status === 'rejected' ? ' done' : ''}" data-sv="${r.user_id}"><div class="top" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${avatar(r.user_id)}<b>${esc(pname(r.user_id))}</b><span class="mut">${esc(uname(r.user_id))}</span>${tag(r.status)}${r.status === 'approved' || r.status === 'suspended' ? `<span class="tag${r.internet ? ' ok' : ''}">${r.internet ? 'Internet on' : 'Internet off'}</span><span class="tag${r.site_on ? ' ok' : ''}">${r.site_on ? 'Website on' : 'Website off'}</span>` : ''}${S.bans.has(r.user_id) ? '<span class="tag ban">Banned</span>' : ''}<span class="mut" style="margin-left:auto;font-size:12px">Applied ${esc(when(r.applied_at))}${r.last_used_at ? ' · used ' + esc(when(r.last_used_at)) : ''}</span></div>
    <div class="q">${esc(r.reason || '')}</div>${r.admin_note ? `<p class="mut" style="font-size:13px;margin:0 0 8px">Note to them: ${esc(r.admin_note)}</p>` : ''}
    <div class="acts">${r.status !== 'approved' ? `<button class="btn sm" data-sa="approve"${used >= 10 ? ' disabled title="All 10 places are taken"' : ''}>Approve</button>` : ''}${r.status === 'pending' ? '<button class="btn ghost sm danger" data-sa="reject">Reject</button>' : ''}${r.status === 'approved' ? '<button class="btn ghost sm danger" data-sa="suspend">Pause</button>' : ''}
      <button class="btn ghost sm" data-sa="log">Activity</button>${r.status === 'approved' || r.status === 'suspended' ? `<button class="btn ghost sm${r.internet ? ' danger' : ''}" data-sa="net">${r.internet ? 'Turn internet off' : 'Turn internet on'}</button><button class="btn ghost sm${r.site_on ? ' danger' : ''}" data-sa="site">${r.site_on ? 'Turn website off' : 'Turn website on'}</button>${r.site_on && S.sitesDomain && prof(r.user_id) ? `<a class="btn ghost sm" target="_blank" rel="noopener" href="https://${esc(siteSlug(prof(r.user_id).username))}.${esc(S.sitesDomain)}">Open website</a>` : ''}` : ''}${r.status === 'approved' || r.status === 'suspended' ? '<button class="btn ghost sm" data-sa="info">Server info</button><button class="btn ghost sm" data-sa="stop">Stop</button><button class="btn ghost sm danger" data-sa="wipe">Wipe files</button>' : ''}<button class="btn ghost sm danger" data-sa="remove">Remove</button><button class="btn ghost sm" data-sa="person">Profile</button></div>
    <div class="svout" hidden></div></div>`).join('') : '<p class="mut" style="padding:14px 4px">No applications yet. People apply from Locker AI → More → My server.</p>';
  loadAvatars(rows.map(r => r.user_id));
}
async function serverAction(a, id, card) {
  const n = pname(id), out = $('.svout', card);
  const show = h => { out.hidden = false; out.innerHTML = h };
  if (a === 'person') return openPerson(id);
  if (a === 'approve' || a === 'reject' || a === 'suspend') {
    let note = null;
    if (a !== 'approve') { note = await reasonBox(a === 'reject' ? `Reject ${n}’s application?` : `Pause ${n}’s server?`, 'They’ll see this note. Their files are kept.', a === 'reject' ? 'Reject' : 'Pause', ''); if (note == null) return }
    else if (!await ask(`Approve ${n}?`, 'Their Locker AI gets its own sandbox server. You can pause or remove it any time.', 'Approve', false)) return;
    const { error } = await sb.rpc('locker_admin_ai_server', { p_user: id, p_status: a === 'approve' ? 'approved' : a === 'reject' ? 'rejected' : 'suspended', p_note: note });
    if (error) return toast(error.message || 'That didn’t work.');
    toast(a === 'approve' ? 'Approved' : a === 'reject' ? 'Rejected' : 'Paused'); return loadServers();
  }
  if (a === 'site') {
    const r0 = (S.servers || []).find(x => x.user_id === id); const on = !(r0 && r0.site_on);
    if (!await ask(on ? `Turn on ${n}’s website?` : `Turn off ${n}’s website?`, on ? 'Anyone with the link will be able to visit what their AI hosts.' : 'Nobody will be able to visit it (within a minute). Their files are kept.', on ? 'Turn on' : 'Turn off', !on)) return;
    const { error } = await sb.rpc('locker_admin_ai_server_site', { p_user: id, p_on: on });
    if (error) return toast(error.message || 'That didn’t work.');
    toast(on ? 'Website on' : 'Website off'); return loadServers();
  }
  if (a === 'net') {
    const r0 = (S.servers || []).find(x => x.user_id === id); const on = !(r0 && r0.internet);
    if (!await ask(on ? `Turn on internet for ${n}?` : `Turn off internet for ${n}?`, on ? 'Their AI will be able to download packages and use websites. It decides what’s OK and refuses harmful requests; email, private networks and heavy traffic stay blocked. Everything it runs is in Activity.' : 'Their AI won’t be able to download anything or reach websites. Their files are kept.', on ? 'Turn on' : 'Turn off', !on)) return;
    const { error } = await sb.rpc('locker_admin_ai_server_internet', { p_user: id, p_on: on });
    if (error) return toast(error.message || 'That didn’t work.');
    toast(on ? 'Internet on' : 'Internet off'); return loadServers();
  }
  if (a === 'log') {
    const r = await aiFn({ action: 'server_admin', op: 'log', user_id: id }); if (r.error) return toast(r.error);
    return show((r.log = r.log || []).length ? `<b>Last ${r.log.length} things their AI did</b><ol>${r.log.map(l => `<li class="${l.ok ? '' : 'bad'}"><span class="mut">${esc(when(l.at))}</span> <b>${esc(l.tool)}</b> ${esc(l.detail || '')}</li>`).join('')}</ol>` : '<span class="mut">Nothing yet.</span>');
  }
  if (a === 'wipe' && !await ask(`Wipe ${n}’s server?`, 'Every file on their server is deleted for good. They keep their place.', 'Wipe files')) return;
  if (a === 'remove' && !await ask(`Remove ${n}’s server?`, 'Their application and every file on their server are deleted. They can apply again.', 'Remove')) return;
  if (a === 'remove' && !S.vmOn) { const { error } = await sb.from('locker_ai_servers').delete().eq('user_id', id); if (error) return toast('That didn’t work.'); toast('Removed'); return loadServers() }
  const r = await aiFn({ action: 'server_admin', op: a, user_id: id }); if (r.error) return toast(r.error);
  if (a === 'info') return show(`<b>Server info</b><pre>${esc(JSON.stringify({ state: r.state, disk_used_mb: r.diskUsedMB, disk_limit_mb: r.diskLimitMB, cpus: r.cpus, memory: r.memory, internet: r.internet, processes: r.processes }, null, 2))}</pre>`);
  toast(a === 'stop' ? 'Stopped' : a === 'wipe' ? 'Files wiped' : 'Removed'); if (a === 'remove') loadServers();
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
    <div class="prof">${avatar(id, true)}<div><h2>${esc(p.name)}</h2><span class="mut">@${esc(p.username)}</span> ${adm ? `<span class="tag dm">${S.owners.has(id) ? 'Owner' : 'Admin'}</span>` : ''}${S.bans.has(id) ? '<span class="tag ban">Banned</span>' : ''}</div></div>
    <dl class="kv"><dt>School</dt><dd>${esc(p.school)} · ${esc(p.year)}</dd><dt>Joined</dt><dd>${esc(when(p.created_at))}</dd>
      <dt>Last active</dt><dd>${a ? esc(when(a.last_active)) : 'Not seen yet'}</dd><dt>Device</dt><dd>${esc((a && a.device) || '—')}</dd>
      <dt>Terms</dt><dd>${p.terms_accepted_at ? (Date.parse(p.terms_accepted_at) >= Date.parse('2026-12-04T00:00:00Z') ? `Agreed to new terms ${esc(when(p.terms_accepted_at))}` : 'Hasn’t agreed to the new terms yet (private messages hidden)') : 'Not agreed'}</dd>
      <dt>Warnings</dt><dd>${[...S.warnings.values()].filter(x => x.user_id === id).length}</dd><dt>Messages</dt><dd>${st.n} visible to you · ${st.d} deleted</dd><dt>Reports</dt><dd>${reps.length} against them</dd>
      ${S.bans.has(id) ? `<dt>Ban reason</dt><dd>${esc(S.bans.get(id).reason || '—')}</dd>` : ''}</dl>
    ${self || adm ? (isOwner && adm && !self && !S.owners.has(id) ? '<div class="acts" style="margin-bottom:18px"><button class="btn ghost sm danger" data-pa="unadmin">Remove admin</button></div>' : '<p class="note">You can’t take action on admin accounts here.</p>') : `<div class="acts" style="margin-bottom:18px">${isOwner && !S.bans.has(id) ? '<button class="btn sm" data-pa="mkadmin">Make admin</button>' : ''}${S.bans.has(id) ? '<button class="btn sm" data-pa="unban">Unban</button>' : '<button class="btn sm danger" data-pa="ban">Ban</button>'}<button class="btn sm" data-pa="warn">Warn</button><button class="btn ghost sm" data-pa="pw">Reset password</button><button class="btn ghost sm" data-pa="avatar">Remove photo</button><button class="btn ghost sm danger" data-pa="msgs">Delete all messages</button><button class="btn ghost sm" data-pa="merge">Merge accounts</button><button class="btn ghost sm danger" data-pa="delete">Delete account</button></div>`}${self || adm ? '<div class="acts" style="margin:-8px 0 18px"><button class="btn ghost sm" data-pa="merge">Merge a duplicate into this account</button></div>' : ''}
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

function fillCurrent() { if (view === 'alerts' && ui.alertTab === 'lang') fillLang(); ({ feed: fillFeed, chats: fillRooms, people: fillPeople, reports: fillReports, servers: fillServers })[view]?.(); if (ui.person) fillPerson(); badge() }
function badge() { const n = [...S.reports.values()].filter(r => r.status === 'open').length, e = $('#nRep'); e.hidden = !n; e.textContent = n }

function go(v) {
  if (!isOwner && OWNER_VIEWS.includes(v)) v = 'overview';
  view = v; $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  const main = $('#main'); main.innerHTML = VIEWS[v](); window.scrollTo(0, 0);
  if (v === 'overview') loadAvatars([...new Set(sortedLog().slice(0, 10).map(m => m.sender).concat([...S.activity.keys()].slice(0, 8)))]);
  if (v === 'servers') S.servers = null;
  if (v === 'alerts') fillAlertTab(); else fillCurrent();
  if (window.gsap && !matchMedia('(prefers-reduced-motion: reduce)').matches) gsap.from(main.children, { y: 14, opacity: 0, duration: .5, stagger: .05, ease: 'power3.out', clearProps: 'all' });
  history.replaceState(null, '', '#' + v);
}
let redrawT = 0;
function redraw() { if (redrawT) return; redrawT = requestAnimationFrame(() => { redrawT = 0; if (view === 'overview') { const y = scrollY; $('#main').innerHTML = VIEWS.overview(); scrollTo(0, y); badge(); loadAvatars([...new Set(sortedLog().slice(0, 10).map(m => m.sender))]) } else fillCurrent() }) }

/* ---------- media ---------- */
/* ---------- site controls ---------- */
const SC_FIELDS = { notice: ['notice_on', 'notice_text', 'notice_tone'], maintenance: ['maintenance_on', 'maintenance_text'], lockdown: ['lockdown_on', 'lockdown_text'], signups: ['signups_paused', 'signups_text'], idle: ['idle_on', 'idle_hours'], ai: ['ai_on', 'ai_daily'] };
function aiStatsHtml() { const a = S.ai; if (!a) return '<span class="mut">Checking…</span>'; return `<div><small>Connection</small><b>${a.ready ? 'Connected' : 'Not connected'}</b></div><div><small>Messages today</small><b>${a.msgs.toLocaleString('en-GB')}</b></div><div><small>People today</small><b>${a.people.toLocaleString('en-GB')}</b></div>` + (a.ready ? '' : `<p class="mut" style="grid-column:1/-1;margin:4px 0 0">To connect it, add a secret named <b>GEMINI_API_KEY</b> in Supabase under Edge Functions, then Secrets. It switches on by itself.</p>`) }
async function loadAiStats() {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
  const a = { ready: false, msgs: 0, people: 0 };
  try {
    const { data: { session } } = await sb.auth.getSession();
    const [st, use] = await Promise.all([
      fetch(URL_ + '/functions/v1/locker-ai', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + session.access_token, apikey: KEY }, body: JSON.stringify({ action: 'status' }) }).then(r => r.json()).catch(() => ({})),
      sb.from('locker_ai_usage').select('messages').eq('day', day)
    ]);
    a.ready = !!st.ready; const rows = use.data || []; a.people = rows.length; a.msgs = rows.reduce((n, r) => n + (r.messages || 0), 0);
  } catch (e) { }
  S.ai = a; const el = $('#aiStats'); if (el) el.innerHTML = aiStatsHtml();
}
function schoolStatsHtml() { const c = S.schools; return ['England', 'Wales', 'Northern Ireland'].map((n, i) => `<div><small>${n}</small><b>${(c[['E', 'W', 'N'][i]] || 0).toLocaleString('en-GB')}</b></div>`).join('') + `<div><small>Scotland</small><b>Built in</b></div>` }
async function loadSchoolStats() {
  try { const t = await (await fetch(URL_ + '/storage/v1/object/public/locker-public/schools/uk.txt', { cache: 'no-cache' })).text(); const c = { E: 0, W: 0, N: 0 }; for (const l of t.split('\n')) { const k = l.slice(l.lastIndexOf('|') + 1); if (k in c) c[k]++ } S.schools = c } catch (e) { S.schools = { E: 0, W: 0, N: 0 } }
  const el = $('#schoolStats'); if (el) el.innerHTML = schoolStatsHtml();
}
document.addEventListener('submit', async e => {
  const f = e.target.closest('form[data-sc]'); if (!f) return; e.preventDefault();
  const sec = f.dataset.sc, patch = {};
  for (const k of SC_FIELDS[sec]) { const el = f.elements[k]; patch[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value.trim() }
  if (sec === 'ai' && !(Number.isInteger(patch.ai_daily) && patch.ai_daily >= 0 && patch.ai_daily <= 1000)) return toast('Pick a whole number from 0 to 1000.');
  if (sec === 'idle' && !(patch.idle_hours >= 0.25 && patch.idle_hours <= 72)) return toast('Pick between 0.25 and 72 hours.');
  if (sec === 'lockdown' && patch.lockdown_on && !S.site.lockdown_on && !await ask('Turn on lockdown?', 'Nobody except admins will be able to post anything until you turn it off.', 'Lock down')) return;
  if (sec === 'maintenance' && patch.maintenance_on && !S.site.maintenance_on && !await ask('Turn on maintenance mode?', 'Locker closes for everyone except admins until you turn it off.', 'Close Locker')) return;
  const b = f.querySelector('button.btn'); b.disabled = true;
  const { data, error } = await sb.from('locker_settings').update(patch).eq('id', 1).select().maybeSingle();
  b.disabled = false;
  if (error || !data) return toast('Couldn’t save that. Try again.');
  S.site = data; toast('Saved. Everyone sees it now.'); go('site');
});
document.addEventListener('input', e => {
  const f = e.target.closest('form[data-sc="notice"]'); if (!f) return; const p = $('[data-prev]', f);
  p.className = 'snprev tone-' + f.elements.notice_tone.value; p.textContent = f.elements.notice_text.value.trim() || 'Your message will look like this.';
});
document.addEventListener('change', e => { if (e.target.name === 'notice_tone') e.target.dispatchEvent(new Event('input', { bubbles: true })) });
document.addEventListener('click', async e => {
  const b = e.target.closest('#liveUpdate'); if (!b || b.disabled) return;
  b.disabled = true; b.classList.add('going');
  // never go backwards, even if this computer's clock is behind, or open tabs would ignore it
  const at = new Date(Math.max(Date.now(), (Date.parse(S.site?.reload_at) || 0) + 1000)).toISOString();
  const { data, error } = await sb.from('locker_settings').update({ reload_at: at }).eq('id', 1).select().maybeSingle();
  setTimeout(() => { b.disabled = false; b.classList.remove('going') }, 3000);
  if (error || !data) return toast('Couldn’t send the update. Try again.');
  S.site = data; toast('Updating Locker for everyone now.');
  const pn = b.closest('.panel'); let n = pn.querySelector('.note'); if (!n) { n = document.createElement('p'); n.className = 'note'; n.style.margin = '10px 0 0'; pn.append(n) } n.textContent = 'Last sent just now.';
});
document.addEventListener('click', async e => {
  const b = e.target.closest('#schoolRefresh'); if (!b) return;
  if (!await ask('Refresh the school list?', 'Downloads the latest lists from the UK government. Takes about a minute.', 'Refresh', false)) return;
  b.disabled = true; const { data: { session } } = await sb.auth.getSession();
  try {
    for (const [n, label] of [['W', 'Wales'], ['N', 'Northern Ireland'], ['E', 'England'], ['ALL', 'the combined list']]) {
      b.textContent = 'Updating ' + label + '…';
      const r = await fetch(URL_ + '/functions/v1/locker-schools', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + session.access_token, apikey: KEY }, body: JSON.stringify({ action: 'build', nation: n }) });
      const j = await r.json().catch(() => ({})); if (!j.ok) throw new Error(j.err || j.error || 'failed');
    }
    toast('School list updated'); await loadSchoolStats();
  } catch (err) { toast('Couldn’t update the school list: ' + String(err.message || err).slice(0, 80)) }
  b.disabled = false; b.textContent = 'Refresh from the government lists';
});

/* ---------- auto sign-out after no activity ---------- */
const IDLE_KEY = 'lc:lastActive'; let idleW = 0;
const bumpIdle = () => { const n = Date.now(); if (n - idleW > 30e3) { idleW = n; try { localStorage.setItem(IDLE_KEY, String(n)) } catch (e) { } } };
['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(ev => addEventListener(ev, bumpIdle, { passive: true }));
function idleLimit() { const s = S.site; if (s && s.idle_on === false) return 0; return (s && +s.idle_hours > 0 ? +s.idle_hours : 6) * 36e5 }
function idleExpired() { const lim = idleLimit(); if (!lim) return false; const last = +(localStorage.getItem(IDLE_KEY) || 0); return !!last && Date.now() - last > lim }
async function idleCheck() { if (!me || !idleExpired()) return; try { localStorage.setItem('lc:idleOut', '1') } catch (e) { } if (chan) sb.removeChannel(chan); await sb.auth.signOut(); location.replace(location.pathname) }
setInterval(idleCheck, 60e3); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') idleCheck() });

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
/* ---------- merge two accounts ----------
   For someone with two accounts: everything on the duplicate (messages, friends, groups, photos, game saves,
   Daily Lock days, AI chats, warnings and bans) moves onto the account they keep, then the duplicate's login is deleted. */
function mergeDialog(startId) {
  let keep = null, old = startId; const isAdm = id => S.admins.has(id);
  // opened from an admin's drawer: that account is the one kept
  if (isAdm(startId) || startId === me) { keep = startId; old = null }
  const d = document.createElement('div'); d.className = 'dlg merge';
  const card = (id, role) => { const p = prof(id); return `<div class="mcard ${role}"><small>${role === 'keep' ? 'Keep this account' : 'Merge away (deleted after)'}</small><div class="mrow">${avatar(id)}<div><b>${esc(p.name)}</b><span class="mut">@${esc(p.username)} · ${esc(p.year)} · ${esc(p.school)}</span></div></div><span class="mut mstat">${personStats(id).n} messages${S.bans.has(id) ? ' · <span class="tag ban">Banned</span>' : ''}${isAdm(id) ? ' · <span class="tag dm">Admin</span>' : ''}</span></div>` };
  const pick = role => `<div class="mcard pick"><small>${role === 'keep' ? 'Which account do they keep?' : 'Which account is the duplicate?'}</small><input class="inp" id="mQ" placeholder="Search name or @username" autocomplete="off"><div class="mres" id="mRes"></div></div>`;
  const draw = () => {
    const ready = keep && old;
    d.innerHTML = `<div role="dialog" aria-modal="true"><h3>Merge accounts</h3><p>Use this when one person has two accounts. Everything on the duplicate moves to the account they keep, then the duplicate is deleted.</p>
      ${keep ? card(keep, 'keep') : pick('keep')}
      ${ready ? `<button class="btn ghost sm mswap" data-swap ${isAdm(keep) || keep === me ? 'disabled' : ''}>⇅ Swap which one is kept</button>` : '<div class="mgap"></div>'}
      ${old ? card(old, 'old') : (keep ? pick('old') : '')}
      ${ready ? `<ul class="mlist"><li>Messages, friends, group chats, photos, stories, game saves, Daily Lock days and AI chats move to <b>@${esc(prof(keep).username)}</b>.</li>
        <li><b>@${esc(prof(old).username)}</b> can’t be used any more. If they log in with it, Locker tells them it moved and gives them a button straight into <b>@${esc(prof(keep).username)}</b>, where they can set a new password without the old one.</li>
        <li>Warnings and reports carry over.${S.bans.has(old) ? ' <b>The duplicate is banned, so the kept account will be banned too.</b>' : ''}</li>
        <li>A chat between the two accounts is deleted. This can’t be undone.</li></ul>
        <label class="mconf"><span>Type <b>${esc(prof(old).username)}</b> to confirm</span><input class="inp" id="mConf" autocomplete="off" spellcheck="false"></label>` : ''}
      <div class="row"><button class="btn ghost" data-n>Cancel</button><button class="btn danger" data-mgo disabled>Merge accounts</button></div></div>`;
    loadAvatars([keep, old].filter(Boolean));
    const q = $('#mQ', d); if (q) { q.oninput = () => results(q.value); results(''); q.focus() }
    const c = $('#mConf', d); if (c) { c.oninput = () => { $('[data-mgo]', d).disabled = c.value.trim().toLowerCase().replace(/^@/, '') !== prof(old).username }; c.focus() }
  };
  const results = t => { const el = $('#mRes', d); if (!el) return; t = t.trim().toLowerCase().replace(/^@/, '');
    const other = keep || old, wantOld = !old, same = n => n.toLowerCase() === prof(other).name.toLowerCase() ? 0 : 1;
    const rows = [...S.profiles.values()].filter(p => p.id !== other && !(wantOld && (isAdm(p.id) || p.id === me)) && (!t || `${p.name} ${p.username}`.toLowerCase().includes(t)))
      .sort((a, b) => same(a.name) - same(b.name) || a.name.localeCompare(b.name)).slice(0, 8);
    el.innerHTML = rows.map(p => `<button class="mopt" data-pick="${esc(p.id)}">${avatar(p.id)}<span><b>${esc(p.name)}</b><small>@${esc(p.username)} · ${esc(p.year)} · ${esc(p.school)}</small></span></button>`).join('') || '<div class="empty">Nobody matches.</div>';
    loadAvatars(rows.map(p => p.id)) };
  d.onclick = async e => {
    if (e.target === d || e.target.closest('[data-n]')) return d.remove();
    const pk = e.target.closest('[data-pick]'); if (pk) { if (!old) old = pk.dataset.pick; else keep = pk.dataset.pick; return draw() }
    if (e.target.closest('[data-swap]')) { if (isAdm(old) || old === me) return toast('An admin account can’t be merged away.'); [keep, old] = [old, keep]; return draw() }
    const go = e.target.closest('[data-mgo]'); if (!go || go.disabled) return;
    go.disabled = true; go.textContent = 'Merging…';
    const r = await account({ action: 'admin_merge_users', keepId: keep, mergeId: old });
    if (r.error) { go.disabled = false; go.textContent = 'Merge accounts'; return toast(r.error) }
    const ku = prof(keep).username, ou = prof(old).username;
    S.profiles.delete(old); for (const m of S.log.values()) if (m.sender === old) m.sender = keep;
    d.remove(); closePerson(); openPerson(keep); fillCurrent();
    toast(`Merged @${ou} into @${ku} · ${r.messages} messages moved`);
  };
  document.body.append(d); draw();
}
async function personAction(a, id) {
  const n = pname(id);
  if (a === 'ban') return ban(id); if (a === 'unban') return unban(id);
  if (a === 'warn') return warn(id);
  if (a === 'mkadmin' || a === 'unadmin') {
    const on = a === 'mkadmin';
    if (!await ask(on ? `Make ${n} an admin?` : `Remove ${n} as an admin?`, on ? 'They’ll be able to read reports and resolve them, delete messages, warn people, remove photos and send announcements. They can’t ban people, delete or merge accounts, reset passwords, clear whole chats, run AI servers or change Locker’s settings.' : 'They’ll lose access to Locker Control and the Admin tab in Locker.', on ? 'Make admin' : 'Remove')) return;
    const { error } = await sb.rpc('locker_owner_set_admin', { p_user: id, p_on: on }); if (error) return toast(error.message || 'That didn’t work. Try again.');
    if (on) S.admins.add(id); else S.admins.delete(id);
    toast(on ? `${n} is an admin now` : `${n} is no longer an admin`); closePerson(); openPerson(id); redraw(); return;
  }
  if (a === 'merge') return mergeDialog(id);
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
  const sa = t.closest('[data-sa]'); if (sa) { const c = sa.closest('[data-sv]'); sa.disabled = true; await serverAction(sa.dataset.sa, c.dataset.sv, c); sa.disabled = false; return }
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
  const [p, l, r, b, a, ad, md, rooms, w, st] = await Promise.all([
    sb.from('locker_profiles').select('id,username,name,school,year,avatar_path,created_at,terms_accepted_at').limit(5000),
    sb.from('locker_message_log').select('*').order('created_at', { ascending: false }).limit(5000),
    sb.from('locker_reports').select('*').order('created_at', { ascending: false }).limit(1000),
    sb.from('locker_bans').select('*'),
    sb.from('locker_activity').select('*'),
    sb.from('locker_admins').select('user_id'),
    sb.from('locker_mods').select('user_id'),
    account({ action: 'admin_list_rooms' }),
    sb.from('locker_warnings').select('*').order('created_at', { ascending: false }).limit(2000),
    sb.from('locker_settings').select('*').eq('id', 1).maybeSingle()]);
  (p.data || []).forEach(x => S.profiles.set(x.id, x));
  (l.data || []).forEach(x => S.log.set(x.id, x));
  (r.data || []).forEach(x => S.reports.set(x.id, x));
  (b.data || []).forEach(x => S.bans.set(x.user_id, x));
  (a.data || []).forEach(x => S.activity.set(x.user_id, x));
  (ad.data || []).forEach(x => { S.admins.add(x.user_id); S.owners.add(x.user_id) });
  (md.data || []).forEach(x => S.admins.add(x.user_id));
  isOwner = S.owners.has(me); document.body.classList.toggle('notowner', !isOwner);
  (w.data || []).forEach(x => S.warnings.set(x.id, x));
  (rooms.rooms || []).forEach(x => { if (x.type === 'groupchat') S.groups[x.groupId] = { label: x.label, members: x.members } });
  S.site = st.data || null; loadSchoolStats(); loadAiStats();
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
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'locker_settings' }, ({ new: n }) => { S.site = n; if (view === 'site' && !document.activeElement?.closest('form[data-sc]')) go('site') })
    .subscribe(s => setLive(s === 'SUBSCRIBED' ? 'on' : s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED' ? 'off' : ''));
}
// keep relative times ("5m") fresh and pick up anything missed while a tab slept
setInterval(() => { if (view === 'overview') redraw() }, 30000);
document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && me) { const { data } = await sb.from('locker_message_log').select('*').gte('created_at', new Date(Date.now() - 30 * 60e3).toISOString()); (data || []).forEach(x => S.log.set(x.id, x)); redraw() } });

/* ---------- sign in ---------- */
async function start(session) {
  const uid = session.user.id;
  const [{ data: own, error }, { data: mod }] = await Promise.all([sb.from('locker_admins').select('user_id').eq('user_id', uid).maybeSingle(), sb.from('locker_mods').select('user_id').eq('user_id', uid).maybeSingle()]);
  const adm = own || mod;
  if (error || !adm) { await sb.auth.signOut(); showLogin(error ? 'Can’t reach Locker. Try again.' : 'This account isn’t an admin.'); return }
  me = uid;
  { const { data: st } = await sb.from('locker_settings').select('*').eq('id', 1).maybeSingle(); S.site = st || null }
  if (idleExpired()) { try { localStorage.setItem('lc:idleOut', '1') } catch (e) { } await sb.auth.signOut(); showLogin('You were signed out because you weren’t active for a while.'); return }
  bumpIdle();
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
  $('#lgPass').value = ''; try { localStorage.setItem(IDLE_KEY, String(Date.now())) } catch (e) { } start(data.session)
};
$('#out').onclick = async () => { if (chan) sb.removeChannel(chan); await sb.auth.signOut(); location.replace(location.pathname) };
$('#theme').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem('lc:theme', t) } catch (e) { } };
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && me) location.replace(location.pathname) });
(async () => { const { data: { session } } = await sb.auth.getSession(); let msg = ''; try { if (localStorage.getItem('lc:idleOut')) { msg = 'You were signed out because you weren’t active for a while.'; localStorage.removeItem('lc:idleOut') } } catch (e) { } if (session) start(session); else showLogin(msg) })();
})();
