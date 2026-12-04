# Locker

Chat with your year, add friends and play party games. A static site (no build step) backed by Supabase.

## UI and motion

- `css/app.css`: the design system (tokens at the top, Mono light theme and Midnight dark theme).
- `js/fx.js`: the motion layer. It is optional: if it fails to load, or someone has reduced motion turned on, the app works as normal.
  - [GSAP](https://github.com/greensock/GSAP) 3.15 with ScrollTrigger and SplitText for entrances, the rotating headline word and the unlock transition.
  - [Lenis](https://github.com/darkroomengineering/lenis) 1.3 for smooth scrolling, driven by GSAP's ticker.
  - Plain-JS ports of [React Bits](https://github.com/DavidHDev/react-bits) effects: DotGrid (the WebGL dot field on the sign-in screen), SpotlightCard, Magnet, ClickSpark, RotatingText, TiltedCard and GradualBlur.
- Vendored builds live in `js/vendor/`. `lenis.min.js` was built from the Lenis source with esbuild.

The pre-redesign version is kept on the `backup/before-redesign` branch.

## Admin site (Locker Control)

`admin/` is a separate site, deployed as its own Vercel project (root directory `admin`), and blocked on the main site by a redirect in `vercel.json`.
It reads `locker_message_log`, a copy of every message kept by database triggers, including messages that are later deleted.
Only accounts in `locker_admins` can read it, and private messages only show up if the sender had agreed to the 4 December 2026 terms before sending them. This is disclosed in the Terms and the privacy notice.
Existing users are asked to agree again the next time they open Locker.

### Warnings, bans and the admin account (5 December 2026)
- `locker_warnings`: admins warn someone from Locker Control. The person sees the reason full-screen and can't post until they agree (`locker_ack_warnings`, enforced by restrictive RLS policies).
- Bans show a full-screen notice with the reason, live.
- Year group chats are switched off (`room_ok` no longer allows `g:` rooms).
- Admin accounts are friends with everyone (triggers `befriend_staff`); the app hides that friend until the admin sends a message, and labels admin messages.
- New messages with words from the bad-language list are flagged in the log for the Alerts → Language tab. Nothing happens automatically.

### Whole-UK schools and site controls (4 December 2026)
- Schools: Scotland is built in (`js/schools.js`). England, Wales and Northern Ireland load on demand from Supabase Storage (`locker-public/schools/uk.txt`, ~26,000 schools), built by the `locker-schools` edge function from the official lists (planning.data.gov.uk / GIAS for England, gov.wales, education-ni.gov.uk). Locker Control → Site controls → "Refresh from the government lists" rebuilds it.
- Year names follow the school's nation: S1–S6, Year 7–13 (England, Wales), Year 8–14 (Northern Ireland). **Run `supabase/migrations/PENDING_uk_year_names.sql`** so the database accepts the new names.
- `locker_settings` (one row): site-wide notice, maintenance mode, lockdown mode, pause sign-ups, auto sign-out (default 6 hours). Admin-only updates (RLS), readable by everyone, live over realtime. Maintenance and lockdown are enforced in the database by `zz_freeze_guard` triggers (messages, stories, friendships, groups, members, poll votes) and sign-ups by `locker-account`.

## Locker AI (4 December 2026)

A study buddy chatbot in its own **AI** tab, powered by Google Gemini through the `locker-ai` edge function (`supabase/functions/locker-ai`). The key never reaches the browser.

**Connection:** it runs on Google Gemini. The key lives in the Supabase Vault as `gemini_api_key` (read only by the `locker-ai` function through `locker_ai_key()`); a `GEMINI_API_KEY` Edge Function secret, if added, takes priority. Optional secret `AI_MODEL` sets the models as a comma-separated list tried in order when one is busy (default `gemini-3.5-flash,gemini-3.5-flash-lite`).

- Six modes: Chat, Homework help (guides rather than giving answers), Quiz me (interactive quizzes with a score), Flashcards (flip cards), Writing coach and Explain simply.
- Knows the pupil's year and country, so it uses S1–S6 / National 5 / Highers in Scotland, KS3 / GCSE / A-level elsewhere.
- Streams answers live, shows a summary of its thinking, suggests follow-up questions, reads answers aloud, takes voice input and photos of homework.
- Chats are saved (pin, rename, search, delete) in `locker_ai_chats` / `locker_ai_messages`; photos in the private `locker-ai` bucket.
- Safety: age-appropriate system prompt, signposts Childline (0800 1111) and Shout (85258) for anything worrying, won't write coursework for them, respects bans, maintenance and lockdown.
- Locker Control → Site controls → **Locker AI**: on/off switch, messages per pupil per day (default 50), connection status and today's usage.
