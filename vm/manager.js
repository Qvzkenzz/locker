// Locker AI server manager.
// Runs on the AI server VM and gives each approved Locker user their own small, locked-down Linux sandbox
// (a Docker container, run with gVisor). Only the locker-ai function in Supabase talks to it, using a secret key.
// It never decides who is allowed: Supabase checks that first and tells it which user's sandbox to use.
//
// Each sandbox: limited CPU, memory, processes and disk, a non-root user, a read-only system, and one folder
// (/work) that is kept between sessions. Internet is on or off per person (a firewalled network either way).
// Sandboxes that sit unused are stopped to save memory.
//
// Websites: each sandbox can host one. Whatever listens on port 8080 inside it is shown at
// https://<name>.<SITES_DOMAIN>. The sandbox runs /work/start.sh when it starts (or, without one, serves the
// /work/site folder). A visit wakes a stopped sandbox. The manager asks Supabase which name belongs to whom,
// so suspended people or switched-off sites stop working within a minute.
//
// Settings come from environment variables (see /etc/locker-manager.env on the VM):
//   LOCKER_VM_KEY      the shared secret (required)
//   PORT               default 8787 (only listens on 127.0.0.1; Caddy puts HTTPS in front)
//   SANDBOX_RUNTIME    default "runsc" (gVisor). Set to "runc" only for local testing.
//   SANDBOX_IMAGE      default "locker-sandbox"
//   SANDBOX_CPUS       default "0.5"
//   SANDBOX_MEMORY     default "512m"
//   SANDBOX_DISK_MB    default 1024 (the /work folder's limit)
//   IDLE_MINUTES       default 20
//   SITES_DOMAIN       e.g. sites.getlocker.co.uk (leave empty to turn hosting off)
//   LOCKER_FN_URL      the locker-ai function's URL, used to look up who owns a site
"use strict";
const http = require("node:http");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const path = require("node:path");

const KEY = process.env.LOCKER_VM_KEY || "";
const PORT = +(process.env.PORT || 8787);
const HOST = process.env.HOST || "127.0.0.1";
const RUNTIME = process.env.SANDBOX_RUNTIME || "runsc";
const IMAGE = process.env.SANDBOX_IMAGE || "locker-sandbox";
const CPUS = process.env.SANDBOX_CPUS || "0.5";
const MEMORY = process.env.SANDBOX_MEMORY || "512m";
const DISK_MB = +(process.env.SANDBOX_DISK_MB || 1024);
// sandboxes with internet join this Docker network; setup.sh puts firewall rules on it
// (no private addresses, no email, no mining pools, capped traffic)
const NETWORK = process.env.SANDBOX_NETWORK || "lkweb";
// sandboxes without internet use this internal network: the manager can reach their website, nothing else can
const NETWORK_OFF = process.env.SANDBOX_NETWORK_OFF || "lkhost";
const SITES_DOMAIN = (process.env.SITES_DOMAIN || "").toLowerCase().replace(/^\.+|\.+$/g, "");
const FN_URL = process.env.LOCKER_FN_URL || "https://cknhpxaasursaavgwxnt.supabase.co/functions/v1/locker-ai";
const APP_PORT = 8080;
const CFG_VERSION = "3"; // bump to make old sandboxes be recreated with new settings (files are kept)
const IDLE_MS = +(process.env.IDLE_MINUTES || 20) * 60_000;
const MAX_OUT = 64 * 1024; // bytes of command output kept
const MAX_FILE = 512 * 1024; // biggest file the AI can write or read in one go
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

if (KEY.length < 32) { console.error("LOCKER_VM_KEY is missing or too short (needs 32+ characters)."); process.exit(1); }

const log = (...a) => console.log(new Date().toISOString(), ...a);
const lastUsed = new Map(); // container name -> time it was last used

// run a program (never through a shell on the VM), with an optional stdin, a time limit and an output cap
function run(cmd, args, { input = null, timeoutMs = 30_000, cap = MAX_OUT } = {}) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
    let out = Buffer.alloc(0), err = Buffer.alloc(0), cut = false, timedOut = false;
    const add = (buf, chunk) => {
      if (buf.length >= cap) { cut = true; return buf; }
      const room = cap - buf.length;
      if (chunk.length > room) { cut = true; chunk = chunk.subarray(0, room); }
      return Buffer.concat([buf, chunk]);
    };
    p.stdout.on("data", (c) => { out = add(out, c); });
    p.stderr.on("data", (c) => { err = add(err, c); });
    const t = setTimeout(() => { timedOut = true; p.kill("SIGKILL"); }, timeoutMs);
    p.on("error", (e) => { clearTimeout(t); resolve({ code: -1, out: "", err: String(e.message || e), cut, timedOut }); });
    p.on("close", (code) => { clearTimeout(t); resolve({ code: code ?? -1, out: out.toString("utf8"), err: err.toString("utf8"), cut, timedOut }); });
    if (input != null) p.stdin.end(input); else p.stdin.end();
  });
}
const docker = (args, opts) => run("docker", args, opts);

// one operation at a time per sandbox, so two messages can't both try to create it
const locks = new Map();
function withLock(name, fn) {
  const prev = locks.get(name) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  locks.set(name, next);
  next.finally(() => { if (locks.get(name) === next) locks.delete(name); }).catch(() => {});
  return next;
}

const names = (user) => ({ box: "lk-" + user, vol: "lkv-" + user });

async function inspect(box) {
  const r = await docker(["inspect", "-f", '{{.State.Running}} {{index .Config.Labels "locker.net"}} {{index .Config.Labels "locker.v"}} {{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}', box], { timeoutMs: 10_000 });
  if (r.code !== 0) return { s: "missing", net: false, v: "", ip: "" };
  const [run, net, v, ip] = r.out.trim().split(/\s+/);
  return { s: run === "true" ? "running" : "stopped", net: net === "on", v: v || "", ip: ip || "" };
}
const ips = new Map(); // container name -> its address, for showing its website
async function state(box) { return (await inspect(box)).s; }

// make sure the user's sandbox exists, is running, and has internet only if it should.
// Files live in the volume, so the container can be swapped when internet is switched on or off.
async function ensure(user, net = false) {
  const { box, vol } = names(user);
  let { s, net: has, v, ip } = await inspect(box);
  if (s !== "missing" && (has !== net || v !== CFG_VERSION)) {
    await docker(["rm", "-f", box], { timeoutMs: 30_000 });
    log(has !== net ? "internet " + (net ? "on" : "off") : "upgrade", box);
    s = "missing";
  }
  if (s === "running") { if (ip) ips.set(box, ip); lastUsed.set(box, Date.now()); return; }
  if (s === "stopped") {
    const r = await docker(["start", box], { timeoutMs: 30_000 });
    if (r.code !== 0) throw new Error("Couldn't start the server: " + r.err.trim().slice(0, 200));
  } else {
    const r = await docker([
      "run", "-d", "--name", box, "--hostname", "locker",
      "--runtime", RUNTIME,
      ...(net ? ["--network", NETWORK, "--dns", "1.1.1.1", "--dns", "8.8.8.8"] : ["--network", NETWORK_OFF]),
      // installed Python and npm packages go in /work so they're kept
      "-e", "PIP_BREAK_SYSTEM_PACKAGES=1", "-e", "PIP_USER=1", "-e", "PIP_NO_CACHE_DIR=1", "-e", "PYTHONUSERBASE=/work/.local",
      "-e", "npm_config_cache=/work/.npm-cache", "-e", "npm_config_update_notifier=false",
      "-e", "PORT=" + APP_PORT, "-e", "HOME=/home/pupil",
      "--cpus", CPUS, "--memory", MEMORY, "--memory-swap", MEMORY, "--pids-limit", "128",
      "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
      "--read-only",
      "--tmpfs", "/tmp:rw,nosuid,nodev,size=64m",
      "--tmpfs", "/home/pupil:rw,nosuid,nodev,size=32m,uid=1000,gid=1000",
      "-v", vol + ":/work",
      "--user", "1000:1000",
      "--label", "locker=1", "--label", "locker.user=" + user, "--label", "locker.net=" + (net ? "on" : "off"), "--label", "locker.v=" + CFG_VERSION,
      "--restart", "no",
      IMAGE, "/usr/local/bin/locker-init",
    ], { timeoutMs: 60_000 });
    if (r.code !== 0) throw new Error("Couldn't create the server: " + r.err.trim().slice(0, 200));
    log("created", box);
  }
  const fresh = await inspect(box);
  if (fresh.ip) ips.set(box, fresh.ip);
  lastUsed.set(box, Date.now());
}

async function diskMB(box) {
  const r = await docker(["exec", box, "du", "-sm", "/work"], { timeoutMs: 20_000 });
  return parseInt(r.out, 10) || 0;
}

// paths are always inside /work
function safePath(p, { allowRoot = false } = {}) {
  const s = String(p ?? "").trim() || ".";
  if (s.length > 300 || /[\0\n\r]/.test(s)) throw new Error("That file path isn't allowed.");
  const full = path.posix.normalize(path.posix.join("/work", s.replace(/^\/work(\/|$)/, "")));
  if (full === "/work" && allowRoot) return full;
  if (!full.startsWith("/work/")) throw new Error("Files must be inside the work folder.");
  return full;
}

const actions = {
  async exec(user, b) {
    const { box } = names(user);
    const command = String(b.command ?? "");
    if (!command.trim()) throw new Error("No command given.");
    if (command.length > 8000) throw new Error("That command is too long.");
    const secs = Math.min(Math.max(+b.timeout || 30, 1), 60);
    await ensure(user, b.net === true);
    // once the folder is over its limit, only deleting things is allowed
    if ((await diskMB(box)) > DISK_MB && !/^\s*rm\s/.test(command)) {
      return { code: 1, out: `The work folder is over its ${DISK_MB} MB limit. Delete some files (with rm) first.`, cut: false, timedOut: false };
    }
    const t0 = Date.now();
    const r = await docker(["exec", "-w", "/work", "-e", "HOME=/home/pupil", box, "timeout", "-k", "2", String(secs), "bash", "-lc", "umask 022; export PATH=/work/.local/bin:/work/node_modules/.bin:$PATH; " + command],
      { timeoutMs: (secs + 10) * 1000 });
    lastUsed.set(box, Date.now());
    const timedOut = r.timedOut || r.code === 124 || r.code === 137;
    let out = r.out + (r.err ? (r.out ? "\n" : "") + r.err : "");
    if (timedOut) out += `\n[Stopped after ${secs} seconds.]`;
    return { code: r.code, out, cut: r.cut, timedOut, ms: Date.now() - t0 };
  },
  async write(user, b) {
    const { box } = names(user);
    const file = safePath(b.path);
    const content = String(b.content ?? "");
    if (Buffer.byteLength(content) > MAX_FILE) throw new Error(`Files can be up to ${MAX_FILE / 1024} KB.`);
    await ensure(user, b.net === true);
    if ((await diskMB(box)) > DISK_MB) throw new Error(`The work folder is over its ${DISK_MB} MB limit. Delete some files first.`);
    const r = await docker(["exec", "-i", box, "sh", "-c", 'umask 022; mkdir -p "$(dirname "$1")" && cat > "$1"', "sh", file], { input: content, timeoutMs: 20_000 });
    lastUsed.set(box, Date.now());
    if (r.code !== 0) throw new Error("Couldn't save that file: " + r.err.trim().slice(0, 200));
    return { path: file, bytes: Buffer.byteLength(content) };
  },
  async read(user, b) {
    const { box } = names(user);
    const file = safePath(b.path);
    await ensure(user, b.net === true);
    const r = await docker(["exec", box, "head", "-c", String(MAX_FILE), "--", file], { timeoutMs: 20_000, cap: MAX_FILE });
    lastUsed.set(box, Date.now());
    if (r.code !== 0) throw new Error(r.err.trim().slice(0, 200) || "Couldn't read that file.");
    return { path: file, content: r.out, cut: r.cut };
  },
  async list(user, b) {
    const { box } = names(user);
    const dir = safePath(b.path, { allowRoot: true });
    await ensure(user, b.net === true);
    const r = await docker(["exec", box, "ls", "-la", "--", dir], { timeoutMs: 20_000 });
    lastUsed.set(box, Date.now());
    if (r.code !== 0) throw new Error(r.err.trim().slice(0, 200) || "Couldn't list that folder.");
    return { path: dir, out: r.out };
  },
  async info(user) {
    const { box } = names(user);
    const { s, net } = await inspect(box);
    if (s !== "running") return { state: s, diskLimitMB: DISK_MB, cpus: CPUS, memory: MEMORY, internet: net };
    const [mb, ps] = await Promise.all([diskMB(box), docker(["exec", box, "ps", "-eo", "pid,etime,comm", "--no-headers"], { timeoutMs: 10_000 })]);
    const web = await waitPort(ips.get(box) || (await inspect(box)).ip, 600);
    return { state: s, diskUsedMB: mb, diskLimitMB: DISK_MB, cpus: CPUS, memory: MEMORY, internet: net, website_running: web, processes: ps.out.trim().split("\n").filter(Boolean).slice(0, 40) };
  },
  // restarts the sandbox so /work/start.sh runs again (files are kept)
  async restart(user, b) {
    const { box } = names(user);
    await ensure(user, b.net === true);
    const r = await docker(["restart", "-t", "2", box], { timeoutMs: 40_000 });
    if (r.code !== 0) throw new Error("Couldn't restart: " + r.err.trim().slice(0, 200));
    const fresh = await inspect(box); if (fresh.ip) ips.set(box, fresh.ip);
    lastUsed.set(box, Date.now());
    const up = await waitPort(fresh.ip, 8000);
    return { restarted: true, website_running: up };
  },
  async stop(user) {
    const { box } = names(user);
    if ((await state(box)) === "running") await docker(["stop", "-t", "2", box], { timeoutMs: 30_000 });
    return { stopped: true };
  },
  // deletes the sandbox and everything in its work folder
  async wipe(user) {
    const { box, vol } = names(user);
    await docker(["rm", "-f", box], { timeoutMs: 30_000 });
    await docker(["volume", "rm", "-f", vol], { timeoutMs: 30_000 });
    lastUsed.delete(box);
    log("wiped", box);
    return { wiped: true };
  },
};

function authOk(req) {
  const h = String(req.headers.authorization || "");
  const given = Buffer.from(h.replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(KEY);
  return given.length === want.length && crypto.timingSafeEqual(given, want);
}
function send(res, status, body) {
  const s = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", "Content-Length": Buffer.byteLength(s) });
  res.end(s);
}

// ---------- websites ----------
const net_ = require("node:net");
function waitPort(ip, ms) {
  if (!ip) return Promise.resolve(false);
  const end = Date.now() + ms;
  return new Promise((resolve) => {
    const tryOnce = () => {
      const c = net_.connect({ host: ip, port: APP_PORT, timeout: 1000 });
      c.once("connect", () => { c.destroy(); resolve(true); });
      const again = () => { c.destroy(); if (Date.now() > end) resolve(false); else setTimeout(tryOnce, 300); };
      c.once("error", again); c.once("timeout", again);
    };
    tryOnce();
  });
}
// who owns <slug>: asks the locker-ai function (with the shared key), cached for a minute
const owners = new Map();
async function owner(slug) {
  const c = owners.get(slug);
  if (c && Date.now() - c.at < 60_000) return c.v;
  let v = null;
  try {
    const r = await fetch(FN_URL, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + KEY },
      body: JSON.stringify({ action: "site_check", slug }), signal: AbortSignal.timeout(8000) });
    const j = await r.json();
    if (j && j.ok && UUID.test(j.user)) v = { user: j.user, net: j.internet === true };
  } catch { if (c) return c.v; }
  owners.set(slug, { v, at: Date.now() });
  return v;
}
function siteSlug(host) {
  if (!SITES_DOMAIN) return null;
  const h = String(host || "").toLowerCase().split(":")[0];
  if (!h.endsWith("." + SITES_DOMAIN)) return null;
  const slug = h.slice(0, -SITES_DOMAIN.length - 1);
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug) ? slug : "";
}
function page(res, status, title, text) {
  const h = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>${title}</title><body style="font:16px system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;background:#f5f5f6;color:#111"><div style="max-width:420px;padding:24px;text-align:center"><h1 style="font-size:22px">${title}</h1><p style="color:#666">${text}</p><p style="color:#999;font-size:13px">Made with Locker AI</p></div>`;
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }); res.end(h);
}
// finds the site's sandbox, wakes it if needed, and returns its address
async function siteTarget(slug) {
  const o = await owner(slug);
  if (!o) return { err: [404, "No site here", "There isn’t a Locker site with this name, or it’s switched off."] };
  const { box } = names(o.user);
  await withLock(box, () => ensure(o.user, o.net));
  const ip = ips.get(box);
  if (!(await waitPort(ip, 10_000))) return { err: [503, "This site isn’t running", "Nothing is answering on this site right now. If it’s yours, ask your Locker AI to start it."] };
  lastUsed.set(box, Date.now());
  return { ip, box };
}
const HOP = ["connection", "keep-alive", "proxy-connection", "transfer-encoding", "upgrade", "te", "trailer"];
// prefix: set when the site is reached as <Locker site>/s/<name>/... (through Vercel) instead of
// its own <name>.<SITES_DOMAIN> address; the prefix is taken off before the app sees the request
async function serveSite(req, res, slug, prefix = "") {
  if (!slug) return page(res, 400, "Bad address", "That isn’t a valid site name.");
  let t;
  try { t = await siteTarget(slug); } catch { return page(res, 502, "Couldn’t open this site", "Try again in a moment."); }
  if (t.err) return page(res, ...t.err);
  const headers = { ...req.headers };
  for (const k of HOP) delete headers[k];
  headers["x-forwarded-for"] = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "");
  headers["x-forwarded-proto"] = "https";
  let path = req.url;
  // A /s/ site shares its address with Locker itself, so it runs sandboxed: the browser gives it no
  // access to Locker's logins, storage or cookies. Its own requests back to its server then count as
  // cross-site, so they're allowed with CORS.
  const SANDBOX = "sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads allow-pointer-lock";
  if (prefix && req.method === "OPTIONS") {
    res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": String(req.headers["access-control-request-headers"] || "content-type"), "Access-Control-Max-Age": "600" });
    return res.end();
  }
  if (prefix) {
    path = (req.url || "").slice(prefix.length) || "/";
    if (path[0] === "?") path = "/" + path;
    headers["accept-encoding"] = "identity"; // so HTML can be read and given a <base> tag
    headers["x-forwarded-prefix"] = prefix;
  }
  const up = http.request({ host: t.ip, port: APP_PORT, method: req.method, path, headers, timeout: 60_000 }, (r) => {
    const h = { ...r.headers }; for (const k of HOP) delete h[k];
    h["x-robots-tag"] = "noindex";
    if (prefix) {
      h["content-security-policy"] = SANDBOX; h["access-control-allow-origin"] = "*";
      delete h["set-cookie"]; delete h["service-worker-allowed"];
    }
    if (prefix && typeof h.location === "string" && h.location.startsWith("/") && !h.location.startsWith("//")) h.location = prefix + h.location;
    const html = prefix && /text\/html/i.test(String(h["content-type"] || "")) && !h["content-encoding"];
    if (!html) { res.writeHead(r.statusCode || 502, h); return r.pipe(res); }
    // relative links (style.css, game.js) must resolve under /s/<name>/, whatever the address bar shows
    const parts = []; let n = 0;
    r.on("data", (c) => { n += c.length; if (n <= 5_000_000) parts.push(c); });
    r.on("end", () => {
      let body = Buffer.concat(parts).toString("utf8");
      const tag = `<base href="${prefix}/">`;
      if (!/<base\s/i.test(body)) body = /<head[^>]*>/i.test(body) ? body.replace(/<head[^>]*>/i, (m) => m + tag) : tag + body;
      // a "Back to Locker" button, shown only when the page is open inside the installed Locker app
      // (which has no browser back button); in a normal browser tab it stays hidden
      const back = `<style>#lk-back{display:none}@media (display-mode:standalone),(display-mode:fullscreen),(display-mode:minimal-ui){#lk-back{display:flex}}</style>`
        + `<a id="lk-back" href="/#ai" target="_self" aria-label="Back to Locker" style="position:fixed;z-index:2147483647;left:max(12px,env(safe-area-inset-left));top:max(12px,env(safe-area-inset-top));align-items:center;gap:6px;padding:9px 14px 9px 11px;border-radius:999px;background:rgba(20,20,24,.82);color:#fff;font:600 14px/1 system-ui,-apple-system,sans-serif;text-decoration:none;box-shadow:0 4px 18px rgba(0,0,0,.3);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)">`
        + `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>Locker</a>`;
      body = /<\/body>/i.test(body) ? body.replace(/<\/body>(?![\s\S]*<\/body>)/i, back + "</body>") : body + back;
      delete h["content-length"];
      res.writeHead(r.statusCode || 502, h); res.end(body);
    });
    r.on("error", () => res.destroy());
  });
  up.on("timeout", () => up.destroy(new Error("timeout")));
  up.on("error", () => { if (!res.headersSent) page(res, 502, "This site didn’t answer", "It may have crashed. If it’s yours, ask your Locker AI to look at it."); else res.destroy(); });
  req.pipe(up);
}
// WebSockets (for multiplayer games and live apps)
async function upgradeSite(req, sock, head) {
  const slug = siteSlug(req.headers.host);
  if (!slug) return sock.destroy();
  let t; try { t = await siteTarget(slug); } catch { return sock.destroy(); }
  if (t.err) return sock.destroy();
  const up = net_.connect({ host: t.ip, port: APP_PORT }, () => {
    let raw = `${req.method} ${req.url} HTTP/1.1\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) raw += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
    up.write(raw + "\r\n"); if (head && head.length) up.write(head);
    up.pipe(sock); sock.pipe(up);
  });
  const keep = setInterval(() => lastUsed.set(t.box, Date.now()), 60_000);
  const end = () => { clearInterval(keep); up.destroy(); sock.destroy(); };
  up.on("error", end); sock.on("error", end); up.on("close", end); sock.on("close", end);
}

const server = http.createServer((req, res) => {
  const slug = siteSlug(req.headers.host);
  if (slug !== null) return serveSite(req, res, slug);
  // sites reached by path, e.g. getlocker.vercel.app/s/isla-m/ (Vercel forwards /s/... here)
  const sp = /^\/s\/([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?=\/|\?|$)/.exec(req.url || "");
  if (sp) return serveSite(req, res, sp[1], "/s/" + sp[1]);
  if (req.method === "GET" && req.url === "/health") return send(res, 200, { ok: true });
  // Caddy asks this before getting an HTTPS certificate for a site name
  if (req.method === "GET" && (req.url || "").startsWith("/tls-ok")) {
    const d = new URL(req.url, "http://x").searchParams.get("domain") || "";
    const sl = siteSlug(d);
    if (!sl) return send(res, 404, { ok: false });
    return owner(sl).then((o) => send(res, o ? 200 : 404, { ok: !!o }));
  }
  const m = /^\/v1\/(exec|write|read|list|info|stop|wipe|restart)$/.exec(req.url || "");
  if (req.method !== "POST" || !m) return send(res, 404, { error: "Not found" });
  if (!authOk(req)) return send(res, 401, { error: "Unauthorised" });
  let size = 0; const chunks = [];
  req.on("data", (c) => { size += c.length; if (size > 2 * MAX_FILE) { send(res, 413, { error: "Too big" }); req.destroy(); } else chunks.push(c); });
  req.on("end", async () => {
    if (res.headersSent) return;
    let b;
    try { b = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return send(res, 400, { error: "Bad JSON" }); }
    const user = String(b.user || "");
    if (!UUID.test(user)) return send(res, 400, { error: "Bad user" });
    const act = m[1];
    try {
      const out = await withLock("lk-" + user, () => actions[act](user, b));
      log(act, user.slice(0, 8), act === "exec" ? JSON.stringify(String(b.command).slice(0, 120)) : (b.path || ""));
      send(res, 200, { ok: true, ...out });
    } catch (e) {
      send(res, 200, { ok: false, error: String(e.message || e) });
    }
  });
});

// stop sandboxes nobody has used for a while (their files are kept)
setInterval(async () => {
  const r = await docker(["ps", "--filter", "label=locker=1", "--format", "{{.Names}}"], { timeoutMs: 20_000 });
  for (const box of r.out.split("\n").map((s) => s.trim()).filter(Boolean)) {
    if (!lastUsed.has(box)) { lastUsed.set(box, Date.now()); continue; }
    if (Date.now() - lastUsed.get(box) > IDLE_MS) {
      await withLock(box, () => docker(["stop", "-t", "2", box], { timeoutMs: 30_000 }));
      log("idle stop", box);
    }
  }
}, 60_000).unref();

server.on("upgrade", (req, sock, head) => { upgradeSite(req, sock, head).catch(() => sock.destroy()); });
server.listen(PORT, HOST, () => log(`Locker AI server manager on ${HOST}:${PORT} (runtime ${RUNTIME})`));
