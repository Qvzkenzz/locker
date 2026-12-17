// Locker AI server manager.
// Runs on the AI server VM and gives each approved Locker user their own small, locked-down Linux sandbox
// (a Docker container, run with gVisor). Only the locker-ai function in Supabase talks to it, using a secret key.
// It never decides who is allowed: Supabase checks that first and tells it which user's sandbox to use.
//
// Each sandbox: no internet, limited CPU, memory, processes and disk, a non-root user, a read-only system,
// and one folder (/work) that is kept between sessions. Sandboxes that sit unused are stopped to save memory.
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
  const r = await docker(["inspect", "-f", '{{.State.Running}} {{index .Config.Labels "locker.net"}}', box], { timeoutMs: 10_000 });
  if (r.code !== 0) return { s: "missing", net: false };
  const [run, net] = r.out.trim().split(" ");
  return { s: run === "true" ? "running" : "stopped", net: net === "on" };
}
async function state(box) { return (await inspect(box)).s; }

// make sure the user's sandbox exists, is running, and has internet only if it should.
// Files live in the volume, so the container can be swapped when internet is switched on or off.
async function ensure(user, net = false) {
  const { box, vol } = names(user);
  let { s, net: has } = await inspect(box);
  if (s !== "missing" && has !== net) {
    await docker(["rm", "-f", box], { timeoutMs: 30_000 });
    log("internet", net ? "on" : "off", box);
    s = "missing";
  }
  if (s === "running") { lastUsed.set(box, Date.now()); return; }
  if (s === "stopped") {
    const r = await docker(["start", box], { timeoutMs: 30_000 });
    if (r.code !== 0) throw new Error("Couldn't start the server: " + r.err.trim().slice(0, 200));
  } else {
    const r = await docker([
      "run", "-d", "--name", box, "--hostname", "locker",
      "--runtime", RUNTIME,
      ...(net ? ["--network", NETWORK, "--dns", "1.1.1.1", "--dns", "8.8.8.8"] : ["--network", "none"]),
      // installed Python and npm packages go in /work so they're kept
      "-e", "PIP_BREAK_SYSTEM_PACKAGES=1", "-e", "PIP_USER=1", "-e", "PIP_NO_CACHE_DIR=1", "-e", "PYTHONUSERBASE=/work/.local",
      "-e", "npm_config_cache=/work/.npm-cache", "-e", "npm_config_update_notifier=false",
      "--cpus", CPUS, "--memory", MEMORY, "--memory-swap", MEMORY, "--pids-limit", "128",
      "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
      "--read-only",
      "--tmpfs", "/tmp:rw,nosuid,nodev,size=64m",
      "--tmpfs", "/home/pupil:rw,nosuid,nodev,size=32m,uid=1000,gid=1000",
      "-v", vol + ":/work",
      "--user", "1000:1000",
      "--label", "locker=1", "--label", "locker.user=" + user, "--label", "locker.net=" + (net ? "on" : "off"),
      "--restart", "no",
      IMAGE, "sleep", "infinity",
    ], { timeoutMs: 60_000 });
    if (r.code !== 0) throw new Error("Couldn't create the server: " + r.err.trim().slice(0, 200));
    log("created", box);
  }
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
    return { state: s, diskUsedMB: mb, diskLimitMB: DISK_MB, cpus: CPUS, memory: MEMORY, internet: net, processes: ps.out.trim().split("\n").filter(Boolean).slice(0, 40) };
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

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") return send(res, 200, { ok: true });
  const m = /^\/v1\/(exec|write|read|list|info|stop|wipe)$/.exec(req.url || "");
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

server.listen(PORT, HOST, () => log(`Locker AI server manager on ${HOST}:${PORT} (runtime ${RUNTIME})`));
