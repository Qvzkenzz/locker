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
