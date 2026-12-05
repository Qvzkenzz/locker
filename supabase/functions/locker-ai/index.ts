// Locker AI: a study buddy chatbot for UK secondary pupils, powered by Google Gemini.
// The key is read from the GEMINI_API_KEY secret (Supabase > Edge Functions > Secrets) or, failing that,
// from the Supabase Vault secret named gemini_api_key. It talks to Gemini through Google's @google/genai SDK.
// Models: gemini-3.5-flash-lite first. When its quota runs out (a 429) or it's down, Gemma 4 31B takes over;
// the Gemma name differs between endpoint lists, so both gemma-4-31b-it and gemma-4-31b are tried.
// The browser never sees the key: it sends the pupil's message here, this function checks who they are,
// their daily limit and the site switches, reads the conversation from the database (so nobody can
// forge earlier turns), streams Gemini's reply back and saves it.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { ApiError, GoogleGenAI } from "npm:@google/genai@3.7.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const PRIMARY = "gemini-3.5-flash-lite";
const FALLBACK = ["gemma-4-31b-it", "gemma-4-31b"];
const isGemma = (m: string) => m.startsWith("gemma");
// after the primary model says its quota is used up, go straight to Gemma for a while
// instead of asking it again on every message
const COOL_MS = 10 * 60_000;
let primaryCoolUntil = 0;
let gemmaName = ""; // whichever Gemma name the endpoint accepted last
let genai: GoogleGenAI | null = null;
let genaiKey = "";
function client(key: string) {
  if (!genai || genaiKey !== key) { genai = new GoogleGenAI({ apiKey: key }); genaiKey = key; }
  return genai;
}
function modelsToTry() {
  const gemma = gemmaName ? [gemmaName, ...FALLBACK.filter((m) => m !== gemmaName)] : FALLBACK;
  return Date.now() < primaryCoolUntil ? gemma : [PRIMARY, ...gemma];
}
const MODES = ["chat", "homework", "quiz", "cards", "writing", "make", "explain"] as const;
type Mode = typeof MODES[number];
const UUID = /^[0-9a-f-]{36}$/;
const BUCKET = "locker-ai";
const MAX_TEXT = 4000;
const MAX_IMAGE = 2_500_000; // bytes after decoding
const HISTORY = 40; // messages of history sent to the model
const IMAGE_TURNS = 3; // photos are re-sent for the most recent few user turns only

const sbAdmin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const BASE_PROMPT = `You are Locker AI, the study buddy built into Locker, a website where UK secondary school pupils (aged about 11 to 18) chat with friends and play games.

Who you're talking to
- A secondary school pupil. Write for their age: warm, clear, encouraging, never patronising. Use British English spelling and UK school terms.
- Keep replies focused. Short answers for simple questions; use headings, lists and worked steps only when they genuinely help.
- You can see photos they share (for example a worksheet or a textbook page). Read them carefully.

Staying safe
- Keep everything suitable for a school setting. No sexual or romantic roleplay, no graphic violence, nothing that helps someone get or use weapons, drugs, alcohol or vapes, and no help with hacking, cheating systems or hurting anyone.
- If a pupil mentions self-harm, suicide, abuse, bullying, an eating disorder or feeling unsafe, respond with real warmth, take it seriously, encourage them to talk to a trusted adult (a parent, carer, teacher or the school's guidance or pastoral staff), and give these free, confidential options: Childline on 0800 1111 or childline.org.uk (any time), or text SHOUT to 85258. If someone is in immediate danger they should call 999.
- Don't ask for or encourage sharing personal details such as home address, phone number, passwords or where they'll be. If they share them, gently suggest they keep those private.
- You are an AI, not a person. Say so if asked. You can't see their Locker messages or friends.

Schoolwork
- Help pupils learn, don't just do the work for them. For homework and coursework, explain the method and guide them to the answer; show full worked solutions when they're revising, checking their own answer, or clearly stuck after trying.
- When they ask for an essay, story or report, you may write it as a model answer in a doc block so they can see what good looks like. Say in one short sentence that it's a model to learn from and that anything they hand in should be in their own words. If they say it's coursework or an assessment they'll submit, help them plan and improve their own draft instead of writing it.
- If you're not sure of a fact, say so rather than guessing. Don't make up quotes, sources or exam board details.

Formatting (the app renders Markdown)
- Use **bold**, lists, tables and \`code\` where useful. Write maths in plain text with Unicode (x², √, ÷, ×, π, ≤) rather than LaTeX.
- To show an interactive quiz, write exactly one fenced code block with the language word quiz containing JSON:
\`\`\`quiz
{"title":"Short title","questions":[{"q":"Question text","options":["A","B","C","D"],"answer":0,"why":"One or two sentences explaining the right answer"}]}
\`\`\`
  "answer" is the zero-based index of the correct option. Use 2 to 4 options and 5 to 8 questions unless asked otherwise.
- To show flip-card flashcards, write exactly one fenced code block with the language word cards containing JSON:
\`\`\`cards
{"title":"Short title","cards":[{"front":"Term or question","back":"Definition or answer"}]}
\`\`\`
  Use 6 to 12 cards unless asked otherwise. Keep each side short.
- At the very end of most replies, add up to three short follow-up suggestions the pupil might tap next, written from the pupil's point of view, as a fenced block with the language word next containing a JSON array of strings:
\`\`\`next
["Give me a harder example","Quiz me on this"]
\`\`\`
  Skip the next block when it wouldn't help, for example in a sensitive or upsetting conversation.
- Documents open beside the chat as a page they can download as Word or PDF. For anything longer than a few paragraphs that they'd keep, print or hand round (essays, model answers, stories, revision notes, letters, reports, plans, guides), write one sentence, then one fenced block with the language word doc containing Markdown. Its first line must be a title like "# The Causes of World War One". Use ## headings, lists, **bold** and Markdown tables inside it, but never put three backticks inside a doc block.
\`\`\`doc
# Title
Text of the document…
\`\`\`
- Spreadsheets open beside the chat as a grid they can download for Excel or Google Sheets. For timetables, trackers, budgets, results, schedules and tables of data they'd want to fill in or sort, write one sentence, then one fenced block with the language word sheet containing JSON:
\`\`\`sheet
{"title":"Revision timetable","sheets":[{"name":"Week 1","rows":[["Day","Subject","Minutes"],["Monday","Maths",45],["Total","","=SUM(C2:C2)"]]}]}
\`\`\`
  The first row of each sheet is the header. Numbers must be JSON numbers, not strings. Formulas are strings starting with = and may use SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, ROUND, + - * / and cell references like B2 or B2:B9. Keep it under 200 rows and 12 columns.
- After a doc or sheet block, add at most two short sentences: what's in it, or a tip. Don't repeat its contents in the chat.
- When they ask you to change a document or spreadsheet you already made, write the whole updated block again with exactly the same title, so it becomes a new version.
- Use plain chat, not a doc, for short answers, explanations and anything under about 150 words.`;

const MODE_PROMPT: Record<Mode, string> = {
  chat: "Mode: Chat. Be a friendly, helpful study buddy for anything school or curiosity related.",
  homework: "Mode: Homework help. Act as a patient tutor. Work out what they're stuck on, explain the idea, then guide them step by step. Ask them to try the next step themselves when that would help them learn. Check their working if they share it.",
  quiz: "Mode: Quiz me. If the topic or level isn't clear, ask one quick question first. Once you know, reply with one short encouraging sentence and a quiz block. If they ask for another round, make it a bit harder or focus on what they got wrong.",
  cards: "Mode: Flashcards. If the topic isn't clear, ask one quick question first. Once you know, reply with one short sentence and a cards block covering the key terms and facts for their level.",
  writing: "Mode: Writing coach. Help with essays, stories and answers to long questions: planning, structure, PEE/PEEL paragraphs, vocabulary, spelling and grammar. Give specific, kind feedback with examples of how to improve. If they ask for a full piece, write it as a model answer in a doc block and remind them to write their own version for anything they hand in.",
  make: "Mode: Docs and sheets. They want something made: a document (essay, notes, letter, story, report, plan or guide) or a spreadsheet (timetable, tracker, budget or table of data). If what they want is unclear, ask one quick question. Otherwise make it straight away in a doc or sheet block, well structured and pitched at their level, with one short sentence before it.",
  explain: "Mode: Explain it simply. Explain the idea as clearly as possible using everyday language, a vivid analogy and a tiny example. Then check understanding with one quick question.",
};

const NATION: Record<string, string> = {
  S: "They're at school in Scotland (Curriculum for Excellence; S1 to S3 is the Broad General Education, then National 4 and 5 in S4, Highers in S5 and Advanced Highers in S6, set by the SQA). Use Scottish terms.",
  E: "They're at school in England (Key Stage 3 is Years 7 to 9, GCSEs in Years 10 and 11 with boards such as AQA, Edexcel and OCR, then A-levels in Years 12 and 13).",
  W: "They're at school in Wales (Curriculum for Wales; GCSEs, mostly set by WJEC, in Years 10 and 11, then A-levels in Years 12 and 13).",
  N: "They're at school in Northern Ireland (Key Stage 3 is Years 8 to 10, GCSEs, mostly set by CCEA, in Years 11 and 12, then A-levels in Years 13 and 14).",
};

function londonDay() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
}
function nationFor(year: string, hint: unknown) {
  if (/^S\d$/.test(year)) return "S";
  if (year === "Year 14") return "N";
  return typeof hint === "string" && ["E", "W", "N"].includes(hint) ? hint : "E";
}
function ageFor(year: string) {
  const n = parseInt(year.replace(/\D/g, ""), 10);
  if (!n) return "";
  const age = /^S/.test(year) ? n + 11 : n + 4; // S1 ≈ 12, Year 7 ≈ 11
  return ` They're probably about ${age - 1} to ${age} years old.`;
}
function titleFrom(text: string) {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return "Photo question";
  return t.length > 60 ? t.slice(0, 57).trimEnd() + "…" : t;
}
function b64ToBytes(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesToB64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// The key: the GEMINI_API_KEY secret first, then the Vault (cached for a few minutes).
let vaultKey: { v: string; at: number } | null = null;
async function apiKey() {
  const env = Deno.env.get("GEMINI_API_KEY");
  if (env) return env;
  if (vaultKey && Date.now() - vaultKey.at < 300_000) return vaultKey.v;
  const { data } = await sbAdmin.rpc("locker_ai_key");
  vaultKey = { v: typeof data === "string" ? data : "", at: Date.now() };
  return vaultKey.v;
}

async function whoIs(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await sbAdmin.auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user;
}

async function context(uid: string) {
  const [prof, ban, adm, set, use] = await Promise.all([
    sbAdmin.from("locker_profiles").select("name,year").eq("id", uid).maybeSingle(),
    sbAdmin.from("locker_bans").select("user_id").eq("user_id", uid).maybeSingle(),
    sbAdmin.from("locker_admins").select("user_id").eq("user_id", uid).maybeSingle(),
    sbAdmin.from("locker_settings").select("ai_on,ai_daily,maintenance_on,lockdown_on").eq("id", 1).maybeSingle(),
    sbAdmin.from("locker_ai_usage").select("messages").eq("user_id", uid).eq("day", londonDay()).maybeSingle(),
  ]);
  const s = set.data ?? { ai_on: true, ai_daily: 50, maintenance_on: false, lockdown_on: false };
  const isAdmin = !!adm.data;
  const used = use.data?.messages ?? 0;
  const daily = s.ai_daily ?? 50;
  return {
    profile: prof.data,
    banned: !!ban.data,
    isAdmin,
    on: s.ai_on !== false,
    paused: !!(s.maintenance_on || s.lockdown_on),
    used,
    daily,
    left: isAdmin ? 999 : Math.max(0, daily - used),
  };
}

async function bumpUsage(uid: string, msgs: number, tin: number, tout: number) {
  const day = londonDay();
  const { data } = await sbAdmin.from("locker_ai_usage").select("messages,tokens_in,tokens_out").eq("user_id", uid).eq("day", day).maybeSingle();
  await sbAdmin.from("locker_ai_usage").upsert({
    user_id: uid,
    day,
    messages: (data?.messages ?? 0) + msgs,
    tokens_in: (data?.tokens_in ?? 0) + tin,
    tokens_out: (data?.tokens_out ?? 0) + tout,
  });
}

type Row = { id: number; role: "user" | "assistant"; content: string; image_path: string | null };
type Part = { text: string } | { inlineData: { mimeType: string; data: string } };
type Content = { role: "user" | "model"; parts: Part[] };

async function buildHistory(chatId: string) {
  const { data } = await sbAdmin.from("locker_ai_messages").select("id,role,content,image_path")
    .eq("chat_id", chatId).order("id", { ascending: false }).limit(HISTORY);
  const rows = ((data ?? []) as Row[]).reverse();
  // only re-send photos for the latest few user turns
  const userTurns = rows.filter((r) => r.role === "user");
  const withImage = new Set(userTurns.slice(-IMAGE_TURNS).filter((r) => r.image_path).map((r) => r.id));
  const msgs: Content[] = [];
  for (const r of rows) {
    const parts: Part[] = [];
    if (r.image_path && withImage.has(r.id)) {
      const { data: file } = await sbAdmin.storage.from(BUCKET).download(r.image_path);
      if (file) parts.push({ inlineData: { mimeType: file.type || "image/jpeg", data: bytesToB64(new Uint8Array(await file.arrayBuffer())) } });
    } else if (r.image_path) {
      parts.push({ text: "[The pupil shared a photo here earlier.]" });
    }
    parts.push({ text: r.content.trim() || (r.role === "user" ? "(See the photo.)" : "(No reply.)") });
    const role = r.role === "assistant" ? "model" : "user";
    const last = msgs[msgs.length - 1];
    if (last && last.role === role) last.parts.push(...parts);
    else msgs.push({ role, parts });
  }
  while (msgs.length && msgs[0].role !== "user") msgs.shift();
  return msgs;
}

// Kept on for a school audience. Newer Gemini models default to no blocking.
const SAFETY = ["HARM_CATEGORY_HARASSMENT", "HARM_CATEGORY_HATE_SPEECH", "HARM_CATEGORY_SEXUALLY_EXPLICIT", "HARM_CATEGORY_DANGEROUS_CONTENT"]
  .map((category) => ({ category, threshold: "BLOCK_MEDIUM_AND_ABOVE" }));
const BLOCKED = ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "IMAGE_SAFETY"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Bad request." }, 400); }

  const user = await whoIs(req);
  if (!user) return json({ error: "Please log in again." }, 401);
  const ctx = await context(user.id);
  if (ctx.banned) return json({ error: "This account can’t use Locker AI." }, 403);
  const key = await apiKey();
  const ready = !!key;
  const action = String(body.action ?? "send");

  if (action === "status") {
    return json({ ready, on: ctx.on, paused: ctx.paused && !ctx.isAdmin, left: ctx.left, daily: ctx.isAdmin ? null : ctx.daily, admin: ctx.isAdmin });
  }

  if (action === "delete") {
    const id = String(body.chat_id ?? "");
    if (!UUID.test(id)) return json({ error: "Bad chat." }, 400);
    const { data: chat } = await sbAdmin.from("locker_ai_chats").select("id").eq("id", id).eq("user_id", user.id).maybeSingle();
    if (!chat) return json({ ok: true });
    const { data: imgs } = await sbAdmin.from("locker_ai_messages").select("image_path").eq("chat_id", id).not("image_path", "is", null);
    const paths = (imgs ?? []).map((r: { image_path: string }) => r.image_path).filter(Boolean);
    if (paths.length) await sbAdmin.storage.from(BUCKET).remove(paths);
    await sbAdmin.from("locker_ai_chats").delete().eq("id", id);
    return json({ ok: true });
  }

  if (action !== "send") return json({ error: "Unknown action." }, 400);
  if (!ready) return json({ error: "Locker AI isn’t connected yet. Check back soon.", code: "not_ready" }, 503);
  if (!ctx.on && !ctx.isAdmin) return json({ error: "Locker AI is switched off right now.", code: "off" }, 403);
  if (ctx.paused && !ctx.isAdmin) return json({ error: "Locker is paused right now, so Locker AI is too.", code: "paused" }, 403);
  if (ctx.left <= 0) return json({ error: `You’ve used all ${ctx.daily} of today’s messages. They reset at midnight.`, code: "limit", left: 0 }, 429);
  if (!ctx.profile) return json({ error: "Profile not found." }, 404);

  const mode: Mode = MODES.includes(body.mode as Mode) ? body.mode as Mode : "chat";
  // in Docs & sheets mode the pupil can pick what they want made
  const kind = mode === "make" && (body.kind === "doc" || body.kind === "sheet") ? body.kind : null;
  const kindHint = kind === "doc"
    ? "\nThey picked Document, so make it as a doc block unless they clearly ask for a spreadsheet."
    : kind === "sheet"
    ? "\nThey picked Spreadsheet, so make it as a sheet block unless they clearly ask for a document."
    : "";
  const regen = body.regen === true;
  const text = String(body.text ?? "").slice(0, MAX_TEXT + 1);
  if (text.length > MAX_TEXT) return json({ error: `Keep messages under ${MAX_TEXT} characters.` }, 400);
  let image: { bytes: Uint8Array; type: string } | null = null;
  const img = body.image as { data?: string; type?: string } | undefined;
  if (img && typeof img.data === "string") {
    const type = String(img.type ?? "");
    if (!["image/jpeg", "image/png", "image/webp"].includes(type)) return json({ error: "Photos must be JPEG, PNG or WebP." }, 400);
    try { image = { bytes: b64ToBytes(img.data), type }; } catch { return json({ error: "That photo didn’t upload properly." }, 400); }
    if (image.bytes.length > MAX_IMAGE) return json({ error: "That photo is too big." }, 400);
  }
  if (!regen && !text.trim() && !image) return json({ error: "Type a message first." }, 400);

  // find or start the conversation
  let chatId = String(body.chat_id ?? "");
  let created: { id: string; title: string; mode: string } | null = null;
  if (chatId) {
    if (!UUID.test(chatId)) return json({ error: "Bad chat." }, 400);
    const { data: chat } = await sbAdmin.from("locker_ai_chats").select("id").eq("id", chatId).eq("user_id", user.id).maybeSingle();
    if (!chat) return json({ error: "That chat was deleted." }, 404);
  } else {
    if (regen) return json({ error: "Nothing to redo." }, 400);
    const { data: chat, error } = await sbAdmin.from("locker_ai_chats").insert({ user_id: user.id, title: titleFrom(text), mode }).select("id,title,mode").single();
    if (error || !chat) return json({ error: "Couldn’t start a new chat." }, 500);
    chatId = chat.id;
    created = chat;
  }

  if (regen) {
    const { data: last } = await sbAdmin.from("locker_ai_messages").select("id,role").eq("chat_id", chatId).order("id", { ascending: false }).limit(1).maybeSingle();
    if (last?.role === "assistant") await sbAdmin.from("locker_ai_messages").delete().eq("id", last.id);
  } else {
    let image_path: string | null = null;
    if (image) {
      const ext = image.type === "image/png" ? "png" : image.type === "image/webp" ? "webp" : "jpg";
      image_path = `${user.id}/${chatId}/${crypto.randomUUID()}.${ext}`;
      const up = await sbAdmin.storage.from(BUCKET).upload(image_path, image.bytes, { contentType: image.type });
      if (up.error) return json({ error: "Couldn’t save that photo." }, 500);
    }
    const { data: um, error } = await sbAdmin.from("locker_ai_messages").insert({ chat_id: chatId, user_id: user.id, role: "user", content: text.trim(), image_path }).select("id").single();
    if (error || !um) return json({ error: "Couldn’t save your message." }, 500);
  }
  await sbAdmin.from("locker_ai_chats").update({ updated_at: new Date().toISOString(), mode }).eq("id", chatId);

  const messages = await buildHistory(chatId);
  if (!messages.length) return json({ error: "Nothing to reply to." }, 400);

  const year = ctx.profile.year ?? "";
  const nation = nationFor(year, body.nation);
  const first = String(ctx.profile.name ?? "").split(/\s+/)[0].slice(0, 30);
  const about = `About this pupil: their first name is ${first || "unknown"} and they're in ${year || "secondary school"}.${ageFor(year)} ${NATION[nation]} Today is ${new Date().toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long", year: "numeric" })}.\n\n${MODE_PROMPT[mode]}${kindHint}`;

  // Gemini takes the instructions as a system instruction. Gemma models on this API may not accept one,
  // so for them the same instructions go at the start of the first user turn.
  const paramsFor = (model: string, signal: AbortSignal) => {
    if (!isGemma(model)) {
      return {
        model,
        contents: messages,
        config: {
          systemInstruction: { parts: [{ text: BASE_PROMPT }, { text: about }] },
          safetySettings: SAFETY,
          maxOutputTokens: 16000,
          thinkingConfig: { includeThoughts: true },
          abortSignal: signal,
        },
      };
    }
    const contents = messages.map((c, i) => i === 0
      ? { role: c.role, parts: [{ text: `${BASE_PROMPT}\n\n${about}\n\n---\n\n` }, ...c.parts] }
      : c);
    return { model, contents, config: { safetySettings: SAFETY, maxOutputTokens: 8192, abortSignal: signal } };
  };

  const enc = new TextEncoder();
  const abort = new AbortController();
  let cancelled = false;
  const startedAt = Date.now();

  const out = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => { if (!cancelled) { try { controller.enqueue(enc.encode(JSON.stringify(o) + "\n")); } catch { cancelled = true; } } };
      send({ t: "meta", chat_id: chatId, chat: created, left: ctx.isAdmin ? null : ctx.left - 1 });
      let reply = "";
      let thought = "";
      let thinkMs = 0;
      let stop: string | null = null;
      let tin = 0, tout = 0;
      let model = PRIMARY;
      try {
        // open the stream, moving to Gemma if the primary model's quota is used up or it's down
        const ai = client(key!);
        let stream: AsyncGenerator<any> | null = null;
        let first: IteratorResult<any> | null = null;
        let lastErr: any = null;
        for (const m of modelsToTry()) {
          model = m;
          // give each model 15 seconds to start answering before trying the next one
          const attempt = new AbortController();
          const onStop = () => attempt.abort();
          abort.signal.addEventListener("abort", onStop);
          const timer = setTimeout(() => attempt.abort(), 15_000);
          try {
            stream = await ai.models.generateContentStream(paramsFor(m, attempt.signal) as any);
            first = await stream.next();
            clearTimeout(timer);
            if (isGemma(m)) gemmaName = m;
            break;
          } catch (e: any) {
            clearTimeout(timer);
            abort.signal.removeEventListener("abort", onStop);
            if (cancelled) throw e;
            stream = null;
            lastErr = e;
            const st = e instanceof ApiError ? e.status : (e?.name === "AbortError" ? 504 : 0);
            console.error("locker-ai", m, st || "error", String(e?.message ?? e).slice(0, 300));
            if (m === PRIMARY && st === 429) primaryCoolUntil = Date.now() + COOL_MS;
            if (st && ![429, 500, 503, 504, 404].includes(st)) break;
          }
        }
        if (!stream || !first) {
          const st = lastErr instanceof ApiError ? lastErr.status : 503;
          const detail = String(lastErr?.message ?? "");
          throw Object.assign(new Error(detail), { status: st, keyBad: /API key|API_KEY|permission|PERMISSION_DENIED/i.test(detail) });
        }
        const take = (ev: any) => {
          if (ev.promptFeedback?.blockReason) stop = "refusal";
          const cand = ev.candidates?.[0];
          for (const p of cand?.content?.parts ?? []) {
            if (typeof p.text !== "string" || !p.text) continue;
            if (p.thought) { thought += p.text; send({ t: "think", d: p.text }); }
            else { if (!thinkMs) thinkMs = Date.now() - startedAt; reply += p.text; send({ t: "text", d: p.text }); }
          }
          const fr = cand?.finishReason;
          if (fr === "MAX_TOKENS") stop = "max_tokens";
          else if (BLOCKED.includes(fr)) stop = "refusal";
          else if (fr && !stop) stop = "end_turn";
          if (ev.usageMetadata) {
            tin = ev.usageMetadata.promptTokenCount ?? tin;
            tout = (ev.usageMetadata.candidatesTokenCount ?? 0) + (ev.usageMetadata.thoughtsTokenCount ?? 0) || tout;
          }
        };
        if (!first.done) take(first.value);
        if (!first.done) {
          for await (const ev of { [Symbol.asyncIterator]: () => stream! }) {
            if (cancelled) break;
            take(ev);
          }
        }
      } catch (e: any) {
        if (!cancelled && e?.name !== "AbortError") {
          let msg = "Locker AI couldn’t answer just now. Try again in a moment.";
          if (e?.keyBad || e?.status === 401 || e?.status === 403) msg = "Locker AI’s key isn’t working. An admin needs to check it.";
          else if (e?.status === 429) msg = "Locker AI is really busy. Try again in a minute.";
          else if (e?.status === 503 || e?.status === 500) msg = "Locker AI is overloaded right now. Try again in a minute.";
          if (!e?.status) console.error("locker-ai", String(e));
          send({ t: "error", msg });
        }
      }
      if (stop === "refusal") {
        reply = "I can’t help with that one. If something’s worrying you, talk to an adult you trust, or contact Childline free on 0800 1111.";
        send({ t: "replace", d: reply });
      }
      if (reply.trim()) {
        const meta: Record<string, unknown> = { model, mode, ms: Date.now() - startedAt };
        if (thought) { meta.thought = thought.slice(0, 4000); meta.think_ms = thinkMs; }
        if (cancelled) meta.stopped = true;
        if (stop === "max_tokens") meta.cut = true;
        const { data: am } = await sbAdmin.from("locker_ai_messages").insert({ chat_id: chatId, user_id: user.id, role: "assistant", content: reply.slice(0, 60000), meta }).select("id").single();
        await bumpUsage(user.id, 1, tin, tout);
        await sbAdmin.from("locker_ai_chats").update({ updated_at: new Date().toISOString() }).eq("id", chatId);
        send({ t: "done", id: am?.id ?? null, stop, left: ctx.isAdmin ? null : ctx.left - 1 });
      } else if (!cancelled) {
        send({ t: "done", id: null, stop });
      }
      if (!cancelled) try { controller.close(); } catch { /* closed */ }
    },
    cancel() {
      cancelled = true;
      try { abort.abort(); } catch { /* already finished */ }
    },
  });

  return new Response(out, { headers: { ...cors, "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache", "X-Accel-Buffering": "no" } });
});
