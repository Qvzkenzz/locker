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
