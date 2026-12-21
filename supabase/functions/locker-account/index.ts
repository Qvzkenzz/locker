// Locker accounts: sign up with a username (no email), delete your own account, activity check-ins, group deletion and admin tools (including merging two accounts).
// verify_jwt is off because sign-up happens before there is a session; other actions check the JWT themselves.
// IP addresses are never stored: only a keyed one-way hash, used to limit sign-ups and spot banned people on new accounts.
// Sign-up is protected against bots by: a proof-of-work puzzle the browser must solve, a hidden honeypot field,
// a minimum time to fill in the form, per-network and per-device sign-up limits, and an inappropriate-name filter.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const YEARS = ["S1", "S2", "S3", "S4", "S5", "S6", "Year 7", "Year 8", "Year 9", "Year 10", "Year 11", "Year 12", "Year 13", "Year 14"];
const ADMIN_USERNAMES: string[] = []; // admin access is granted from Locker Control, never by claiming a username
const emailFor = (u: string) => `${u}@users.locker.invalid`;
const MEDIA = "locker-media";
const AVATARS = "locker-avatars";
const WORDS = ["blue","red","gold","mint","pink","grey","lime","jade","ruby","navy","tiger","otter","panda","eagle","shark","koala","llama","raven","bison","gecko"];
const UUID = /^[0-9a-f-]{36}$/;
const TERMS_DATE = "2026-12-04T00:00:00Z"; // current Terms of Service version (admin message review disclosed)
// bot protection settings
const POW_BITS = 16;               // about 65,000 hashes on average: around a second in a browser
const POW_MAX_AGE = 20 * 60e3;     // a puzzle is valid for 20 minutes
const MIN_FORM_MS = 3000;          // nobody fills in the sign-up form in under 3 seconds
const LIMITS = { netHour: 8, netDay: 20, devDay: 3 };

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function tempPassword() {
  const r = new Uint32Array(3);
  crypto.getRandomValues(r);
  return `${WORDS[r[0] % 10]}-${WORDS[10 + (r[1] % 10)]}-${1000 + (r[2] % 9000)}`;
}
let hmacKey: CryptoKey | null = null;
async function keyedHash(kind: string, value: string) {
  if (!hmacKey) hmacKey = await crypto.subtle.importKey("raw", new TextEncoder().encode("locker-fp:" + Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", hmacKey, new TextEncoder().encode(kind + ":" + value));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256(s: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
}
function leadingZeroBits(b: Uint8Array) {
  let n = 0;
  for (const x of b) { if (x === 0) { n += 8; continue; } n += Math.clz32(x) - 24; break; }
  return n;
}
function clientIp(req: Request) {
  const f = req.headers.get("x-forwarded-for") ?? "";
  return (f.split(",")[0] || req.headers.get("x-real-ip") || "").trim();
}
function deviceLabel(ua: string) {
  const kind = /iPad|Tablet/i.test(ua) ? "Tablet" : /Mobi|iPhone|Android/i.test(ua) ? "Phone" : "Computer";
  const os = /iPhone|iPad|iOS/i.test(ua) ? "iOS" : /Android/i.test(ua) ? "Android" : /Windows/i.test(ua) ? "Windows" : /Mac OS X|Macintosh/i.test(ua) ? "Mac" : /CrOS/i.test(ua) ? "Chromebook" : /Linux/i.test(ua) ? "Linux" : "";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "";
  return [kind, os, br].filter(Boolean).join(" · ").slice(0, 80);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  async function removeFolder(bucket: string, uid: string) {
    const store = admin.storage.from(bucket);
    for (let i = 0; i < 50; i++) {
      const { data } = await store.list(uid, { limit: 100 });
      if (!data || !data.length) break;
      await store.remove(data.map((f) => `${uid}/${f.name}`));
      if (data.length < 100) break;
    }
  }
  const removeAllFiles = (uid: string) => Promise.all([removeFolder(MEDIA, uid), removeFolder(AVATARS, uid)]);
  // old logins that were merged into this account
  async function deleteMergedLogins(uid: string) {
    const { data } = await admin.from("locker_merges").select("old_id").eq("keep_id", uid);
    for (const m of data ?? []) await admin.auth.admin.deleteUser(m.old_id);
  }
  // delete messages matching a filter, plus their photos/voice notes/videos
  async function clearMessages(filter: { room?: string; sender?: string }) {
    let removed = 0;
    for (let i = 0; i < 200; i++) {
      let q = admin.from("locker_messages").select("id,media_path,media_meta").limit(500);
      if (filter.room) q = q.eq("room", filter.room);
      if (filter.sender) q = q.eq("sender", filter.sender);
      const { data, error } = await q;
      if (error) throw error;
      if (!data || !data.length) break;
      const files = data.flatMap((m) => [m.media_path, (m.media_meta as Record<string, unknown> | null)?.poster]).filter((p): p is string => typeof p === "string" && !!p);
      if (files.length) await admin.storage.from(MEDIA).remove(files);
      const { error: derr } = await admin.from("locker_messages").delete().in("id", data.map((m) => m.id));
      if (derr) throw derr;
      removed += data.length;
      if (data.length < 500) break;
    }
    return removed;
  }
  async function caller() {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return null;
    const { data: { user } } = await admin.auth.getUser(token);
    return user ?? null;
  }
  async function isAdminId(id: string) {
    const { data } = await admin.from("locker_admins").select("user_id").eq("user_id", id).maybeSingle();
    return !!data;
  }
  async function requireAdmin(): Promise<{ uid?: string; err?: Response }> {
    const user = await caller();
    if (!user) return { err: json({ error: "Not signed in" }, 401) };
    if (!(await isAdminId(user.id))) return { err: json({ error: "Only admins can do that." }, 403) };
    return { uid: user.id };
  }
  async function recordFingerprints(uid: string, deviceId: string) {
    const now = new Date().toISOString();
    const rows: { user_id: string; kind: string; hash: string; last_seen: string }[] = [];
    const ip = clientIp(req);
    if (ip) rows.push({ user_id: uid, kind: "net", hash: await keyedHash("net", ip), last_seen: now });
    if (/^[A-Za-z0-9-]{16,64}$/.test(deviceId)) rows.push({ user_id: uid, kind: "dev", hash: await keyedHash("dev", deviceId), last_seen: now });
    if (rows.length) await admin.from("locker_fingerprints").upsert(rows, { onConflict: "user_id,kind,hash" });
    await admin.from("locker_activity").upsert({ user_id: uid, last_active: now, updated_at: now, device: deviceLabel(req.headers.get("user-agent") ?? "") });
  }
  async function recentSignups(kind: string, hash: string, ms: number) {
    const { count } = await admin.from("locker_signup_log").select("id", { count: "exact", head: true })
      .eq("kind", kind).eq("hash", hash).gt("at", new Date(Date.now() - ms).toISOString());
    return count ?? 0;
  }
  // checks the puzzle answer; returns an error message, or "" when it's fine
  async function checkPow(challenge: string, nonce: string): Promise<{ msg: string; retry?: boolean; wait?: number }> {
    const parts = challenge.split(".");
    if (parts.length !== 3 || !/^\d{13}$/.test(parts[0]) || !/^[0-9a-f]{32}$/.test(parts[1]) || !/^\d{1,12}$/.test(nonce)) return { msg: "bad", retry: true };
    const expect = (await keyedHash("pow", parts[0] + "." + parts[1])).slice(0, 32);
    if (!safeEqual(expect, parts[2])) return { msg: "bad", retry: true };
    const age = Date.now() - Number(parts[0]);
    if (age > POW_MAX_AGE) return { msg: "expired", retry: true };
    if (age < MIN_FORM_MS) return { msg: "fast", retry: true, wait: MIN_FORM_MS - age + 200 };
    if (leadingZeroBits(await sha256(challenge + ":" + nonce)) < POW_BITS) return { msg: "bad", retry: true };
    // each puzzle can be used once
    const { error } = await admin.from("locker_signup_log").insert({ kind: "pow", hash: parts[1] });
    if (error) return { msg: "used", retry: true };
    return { msg: "" };
  }
  async function nameProblem(t: string) {
    const { data } = await admin.rpc("locker_name_problem", { t });
    return (data as string | null) ?? null;
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }

  async function adminTarget(): Promise<{ target?: string; err?: Response }> {
    const { uid, err } = await requireAdmin();
    if (err) return { err };
    const target = String(body.userId ?? "");
    if (!UUID.test(target)) return { err: json({ error: "Bad request" }, 400) };
    if (target === uid) return { err: json({ error: "You can’t do that to your own account from here." }, 400) };
    if (await isAdminId(target)) return { err: json({ error: "You can’t do that to another admin." }, 403) };
    return { target };
  }

  // a fresh puzzle for the sign-up form
  if (body.action === "challenge") {
    const r = new Uint8Array(16);
    crypto.getRandomValues(r);
    const ts = String(Date.now()), rand = [...r].map((b) => b.toString(16).padStart(2, "0")).join("");
    const sig = (await keyedHash("pow", ts + "." + rand)).slice(0, 32);
    return json({ challenge: `${ts}.${rand}.${sig}`, bits: POW_BITS });
  }

  if (body.action === "signup") {
    const username = String(body.username ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const name = String(body.name ?? "").trim().slice(0, 60);
    const school = String(body.school ?? "").trim().slice(0, 120);
    const year = String(body.year ?? "");
    if (!/^[a-z0-9_]{3,16}$/.test(username)) return json({ error: "Username: 3–16 letters, numbers or _." }, 400);
    if (password.length < 6 || password.length > 72) return json({ error: "Password needs at least 6 characters." }, 400);
    if (!name) return json({ error: "Please enter your name." }, 400);
    if (school.length < 2) return json({ error: "Please choose your school." }, 400);
    if (!YEARS.includes(year)) return json({ error: "Please choose your year." }, 400);
    if (body.acceptTerms !== true) return json({ error: "Please agree to the Terms of Service." }, 400);

    // site controls from Locker Control: maintenance, lockdown or paused sign-ups stop new accounts
    {
      const { data: st } = await admin.from("locker_settings").select("maintenance_on,maintenance_text,lockdown_on,lockdown_text,signups_paused,signups_text").eq("id", 1).maybeSingle();
      if (st?.maintenance_on) return json({ error: st.maintenance_text || "Locker is down for maintenance. Try again later.", paused: true }, 403);
      if (st?.signups_paused || st?.lockdown_on) return json({ error: (st.signups_paused ? st.signups_text : st.lockdown_text) || "New accounts are paused right now. Try again later.", paused: true }, 403);
    }

    // bots: the hidden field must be empty, and the puzzle must be solved
    if (String(body.website ?? "") !== "") return json({ error: "Couldn’t create your account. Try again." }, 400);
    const pow = await checkPow(String(body.challenge ?? ""), String(body.nonce ?? ""));
    if (pow.msg) return json({ error: pow.msg === "fast" ? "Slow down a little and try again." : "Couldn’t check you’re a real person. Try again.", retry: pow.retry, wait: pow.wait }, 400);

    // names: nothing rude, and staff-sounding usernames are kept back
    const isAdmin = ADMIN_USERNAMES.includes(username);
    const up = await nameProblem(username);
    if (up === "inappropriate") return json({ error: "That username isn’t allowed. Please pick another one." }, 400);
    if (up === "reserved" && !isAdmin) return json({ error: "That username is reserved. Please pick another one." }, 400);
    if ((await nameProblem(name)) === "inappropriate") return json({ error: "Please use your real name, with nothing rude in it." }, 400);

    // limits: a few accounts per device, and a sensible number per network (schools share one)
    const ip = clientIp(req), deviceId = String(body.deviceId ?? "");
    const netHash = ip ? await keyedHash("net", ip) : "";
    const devHash = /^[A-Za-z0-9-]{16,64}$/.test(deviceId) ? await keyedHash("dev", deviceId) : "";
    if (netHash && ((await recentSignups("net", netHash, 36e5)) >= LIMITS.netHour || (await recentSignups("net", netHash, 864e5)) >= LIMITS.netDay))
      return json({ error: "Too many accounts have been made from this network. Try again later." }, 429);
    if (devHash && (await recentSignups("dev", devHash, 864e5)) >= LIMITS.devDay)
      return json({ error: "Too many accounts have been made on this device today. Try again tomorrow." }, 429);

    if (isAdmin) {
      const code = Deno.env.get("LOCKER_ADMIN_CODE") ?? "";
      const given = String(body.adminCode ?? "");
      if (!code) return json({ error: "That username is reserved.", needsCode: true }, 403);
      if (!given) return json({ error: "Enter your admin code to claim this username.", needsCode: true }, 403);
      if (!safeEqual(given, code)) return json({ error: "That admin code isn’t right.", needsCode: true }, 403);
    }

    const { data: taken } = await admin.from("locker_profiles").select("id").eq("username", username).maybeSingle();
    if (taken) return json({ error: "That username is taken." }, 409);

    const { data, error } = await admin.auth.admin.createUser({
      email: emailFor(username), password, email_confirm: true, user_metadata: { username },
    });
    if (error || !data.user) {
      const msg = /already|registered|exists/i.test(error?.message ?? "") ? "That username is taken." : "Couldn’t create your account. Try again.";
      return json({ error: msg }, 400);
    }
    const { error: perr } = await admin.from("locker_profiles").insert({ id: data.user.id, username, name, school, year, terms_accepted_at: new Date().toISOString() });
    if (perr) {
      await admin.auth.admin.deleteUser(data.user.id);
      return json({ error: perr.code === "23505" ? "That username is taken." : /inappropriate/.test(perr.message) ? "That name isn’t allowed. Please pick another one." : perr.code === "23514" && /year/.test(perr.message) ? "Sign-ups for schools outside Scotland open very soon. Please try again later." : "Couldn’t create your account. Try again." }, 400);
    }
    if (isAdmin) await admin.from("locker_admins").insert({ user_id: data.user.id });
    const log = [];
    if (netHash) log.push({ kind: "net", hash: netHash });
    if (devHash) log.push({ kind: "dev", hash: devHash });
    if (log.length) await admin.from("locker_signup_log").insert(log);
    await recordFingerprints(data.user.id, deviceId).catch(() => {});
    return json({ ok: true });
  }

  if (body.action === "checkin") {
    const user = await caller();
    if (!user) return json({ error: "Not signed in" }, 401);
    await recordFingerprints(user.id, String(body.deviceId ?? ""));
    // agreeing to the current terms: record it if they never agreed, or agreed to an older version
    if (body.acceptTerms === true) await admin.from("locker_profiles").update({ terms_accepted_at: new Date().toISOString() }).eq("id", user.id).or(`terms_accepted_at.is.null,terms_accepted_at.lt.${TERMS_DATE}`);
    return json({ ok: true });
  }

  if (body.action === "delete") {
    const user = await caller();
    if (!user) return json({ error: "Not signed in" }, 401);
    await removeAllFiles(user.id);
    await deleteMergedLogins(user.id);
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) return json({ error: "Couldn’t delete your account. Try again." }, 500);
    return json({ ok: true });
  }

  // a group's owner (or an admin) deletes a group chat, with all its messages and files
  if (body.action === "delete_group") {
    const user = await caller();
    if (!user) return json({ error: "Not signed in" }, 401);
    const gid = String(body.groupId ?? "");
    if (!UUID.test(gid)) return json({ error: "Bad request" }, 400);
    const { data: own } = await admin.from("locker_group_members").select("role").eq("group_id", gid).eq("user_id", user.id).maybeSingle();
    if (own?.role !== "owner" && !(await isAdminId(user.id))) return json({ error: "Only the group’s owner can delete it." }, 403);
    try { await clearMessages({ room: "c:" + gid }); } catch { return json({ error: "Couldn’t delete the group. Try again." }, 500); }
    await admin.from("locker_groups").delete().eq("id", gid);
    return json({ ok: true });
  }

  if (body.action === "admin_delete_user") {
    const { target, err } = await adminTarget();
    if (err) return err;
    await removeAllFiles(target!);
    await deleteMergedLogins(target!);
    const { error } = await admin.auth.admin.deleteUser(target!);
    if (error) return json({ error: "Couldn’t delete that account. Try again." }, 500);
    return json({ ok: true });
  }

  // an admin merges a duplicate account (mergeId) into the one the person keeps (keepId):
  // files move to the kept account's folders, the database moves everything over, and the old login now leads to the kept account
  if (body.action === "admin_merge_users") {
    const { uid, err } = await requireAdmin();
    if (err) return err;
    const keep = String(body.keepId ?? ""), old = String(body.mergeId ?? "");
    if (!UUID.test(keep) || !UUID.test(old) || keep === old) return json({ error: "Pick two different accounts." }, 400);
    if (old === uid) return json({ error: "You can’t merge away your own account." }, 400);
    if (await isAdminId(old)) return json({ error: "You can’t merge away an admin account." }, 403);
    const { data: ps } = await admin.from("locker_profiles").select("id,avatar_path").in("id", [keep, old]);
    const pk = ps?.find((p) => p.id === keep), po = ps?.find((p) => p.id === old);
    if (!pk || !po) return json({ error: "One of those accounts doesn’t exist any more." }, 404);

    // every file under a folder, including sub-folders
    async function listAll(bucket: string, prefix: string, depth = 0): Promise<string[]> {
      const out: string[] = [];
      for (let off = 0; off < 5000; off += 100) {
        const { data } = await admin.storage.from(bucket).list(prefix, { limit: 100, offset: off });
        if (!data || !data.length) break;
        for (const f of data) {
          if (f.id === null && depth < 3) out.push(...(await listAll(bucket, `${prefix}/${f.name}`, depth + 1)));
          else if (f.id !== null) out.push(`${prefix}/${f.name}`);
        }
        if (data.length < 100) break;
      }
      return out;
    }
    const moved: { bucket: string; from: string; to: string }[] = [];
    async function moveFolder(bucket: string) {
      for (const from of await listAll(bucket, old)) {
        const to = keep + from.slice(old.length);
        const { error } = await admin.storage.from(bucket).move(from, to);
        if (!error) moved.push({ bucket, from, to });
        else if (!/exists/i.test(error.message)) throw error;
      }
    }
    try {
      await moveFolder(MEDIA);
      await moveFolder("locker-ai");
      if (!pk.avatar_path && po.avatar_path) await moveFolder(AVATARS);
    } catch {
      for (const m of moved) await admin.storage.from(m.bucket).move(m.to, m.from);
      return json({ error: "Couldn’t move their photos. Nothing was changed. Try again." }, 500);
    }
    const { data: res, error } = await admin.rpc("locker_admin_merge_all", { p_keep: keep, p_old: old, p_by: uid });
    if (error) {
      for (const m of moved) await admin.storage.from(m.bucket).move(m.to, m.from);
      return json({ error: "Couldn’t merge those accounts. Nothing was changed. " + (error.message || "") }, 500);
    }
    // the old account is now empty. Its login is kept on purpose: logging in with it (or still being logged in)
    // shows "this account was merged" with a button into the kept account (see merged_login below)
    await removeFolder(AVATARS, old);
    return json({ ok: true, ...(res as object) });
  }

  // someone logged in to (or still logged in to) an account that an admin merged into another one:
  // tell them which account they have now, and hand them a one-time sign-in for it
  if (body.action === "merged_info" || body.action === "merged_login") {
    const user = await caller();
    if (!user) return json({ error: "Not signed in" }, 401);
    const { data: m } = await admin.from("locker_merges").select("old_username,keep_id").eq("old_id", user.id).maybeSingle();
    if (!m) return json({ error: "This account wasn’t merged." }, 404);
    const { data: kp } = await admin.from("locker_profiles").select("username,name").eq("id", m.keep_id).maybeSingle();
    if (!kp) return json({ error: "The account it was merged into has been deleted." }, 410);
    if (body.action === "merged_info") return json({ ok: true, oldUsername: m.old_username, username: kp.username, name: kp.name });
    const { data: ku } = await admin.auth.admin.getUserById(m.keep_id);
    const email = ku?.user?.email;
    if (!email) return json({ error: "Couldn’t log you in. Log in with your username and password instead." }, 500);
    const { data: link, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const hash = link?.properties?.hashed_token;
    if (error || !hash) return json({ error: "Couldn’t log you in. Log in with your username and password instead." }, 500);
    return json({ ok: true, tokenHash: hash, username: kp.username });
  }

  if (body.action === "admin_reset_password") {
    const { target, err } = await adminTarget();
    if (err) return err;
    const password = tempPassword();
    const { error } = await admin.auth.admin.updateUserById(target!, { password });
    if (error) return json({ error: "Couldn’t reset that password. Try again." }, 500);
    return json({ ok: true, password });
  }

  if (body.action === "admin_list_rooms") {
    const { err } = await requireAdmin();
    if (err) return err;
    const { data, error } = await admin.rpc("locker_room_stats");
    if (error) return json({ error: "Couldn’t load chats." }, 500);
    const ids = new Set<string>(), gids = new Set<string>();
    for (const r of data ?? []) {
      if (/^d:/.test(r.room)) r.room.split(":").slice(1).forEach((x: string) => ids.add(x));
      if (/^c:/.test(r.room)) gids.add(r.room.slice(2));
    }
    const names: Record<string, { username: string; name: string }> = {};
    if (ids.size) {
      const { data: ps } = await admin.from("locker_profiles").select("id,username,name").in("id", [...ids]);
      for (const p of ps ?? []) names[p.id] = { username: p.username, name: p.name };
    }
    const groups: Record<string, { name: string; members: number }> = {};
    if (gids.size) {
      const [{ data: gs }, { data: ms }] = await Promise.all([
        admin.from("locker_groups").select("id,name").in("id", [...gids]),
        admin.from("locker_group_members").select("group_id").in("group_id", [...gids])]);
      for (const g of gs ?? []) groups[g.id] = { name: g.name, members: 0 };
      for (const m of ms ?? []) if (groups[m.group_id]) groups[m.group_id].members++;
    }
    const rooms = (data ?? []).map((r: { room: string; messages: number; media: number; last_at: string }) => {
      if (r.room.startsWith("g:")) {
        const [school, year] = r.room.slice(2).split("|");
        return { ...r, type: "group", label: `${year} · ${school}` };
      }
      if (r.room.startsWith("c:")) {
        const g = groups[r.room.slice(2)];
        return { ...r, type: "groupchat", label: g ? g.name : "Deleted group", members: g?.members ?? 0, groupId: r.room.slice(2) };
      }
      const people = r.room.split(":").slice(1).map((id) => names[id] ?? { username: "deleted", name: "Deleted account" });
      return { ...r, type: "dm", label: people.map((p) => "@" + p.username).join(" ↔ "), people };
    });
    return json({ ok: true, rooms });
  }

  if (body.action === "admin_clear_room") {
    const { err } = await requireAdmin();
    if (err) return err;
    const room = String(body.room ?? "");
    if (!room || room.length > 200 || !/^(g:|d:|c:)/.test(room)) return json({ error: "Bad request" }, 400);
    try { return json({ ok: true, removed: await clearMessages({ room }) }); }
    catch { return json({ error: "Couldn’t clear that chat. Try again." }, 500); }
  }

  if (body.action === "admin_clear_user_messages") {
    const { target, err } = await adminTarget();
    if (err) return err;
    try { return json({ ok: true, removed: await clearMessages({ sender: target! }) }); }
    catch { return json({ error: "Couldn’t delete their messages. Try again." }, 500); }
  }

  if (body.action === "admin_remove_avatar") {
    const { target, err } = await adminTarget();
    if (err) return err;
    await removeFolder(AVATARS, target!);
    await admin.from("locker_profiles").update({ avatar_path: null }).eq("id", target!);
    return json({ ok: true });
  }

  return json({ error: "Unknown action" }, 400);
});
