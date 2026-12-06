/* Source for js/safe3d.js. Build: npm i three@0.187 esbuild, then
   npx esbuild src/safe3d.js --bundle --format=esm --minify --target=es2019 --legal-comments=none --outfile=js/safe3d.js */
/* Locker · Daily Lock safe in real 3D (three.js, bundled into js/safe3d.js).
   A dark steel home safe with a three-spoke handle, a digital keypad and big hinges on the right.
   mountSafe(host, {onKey(k), onHandle()}) draws it into host and returns controls:
     setEntry(str)            what's typed so far, shown on the keypad screen
     press(k)                 push a key down (for typing on a keyboard)
     flash(text)              a short message on the screen, e.g. "4 DIGITS"
     setState({last, solved, done, code})   today's state, drawn without animation
     submit()                 zoom out and start turning the handle
     result({m, solved, lost, code}) -> Promise   play the outcome (resolves when the door starts to move or the handle jams)
     cancel()                 the try didn't go through
     destroy()
   k is '0'..'9', '*' (rub out) or '#' (try). */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const TAU = Math.PI * 2, DEG = Math.PI / 180;
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;          // in-out cubic
const easeOut = t => 1 - Math.pow(1 - t, 3);
const easeBack = t => { const c = 1.15, d = c + 1; return 1 + d * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };

function spring(x, k = 170, d = 18) { return { x, v: 0, t: x, k, d }; }
function step(s, dt) {
  // small sub-steps keep stiff springs steady even when a slow device drops frames
  const n = Math.ceil(dt / (1 / 240));
  for (let i = 0, h = dt / n; i < n; i++) { const a = (s.t - s.x) * s.k - s.v * s.d; s.v += a * h; s.x += s.v * h; }
  if (Math.abs(s.t - s.x) < 1e-4 && Math.abs(s.v) < 1e-4) { s.x = s.t; s.v = 0; return false; }
  return true;
}
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
function roundRect(s, x, y, w, h, r) {
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
function rr(x, X, Y, w, h, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); }
// a little seeded noise so every load looks the same
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export function mountSafe(host, opts = {}) {
  const canvas = document.createElement('canvas'); canvas.className = 'd3cv';
  canvas.setAttribute('aria-hidden', 'true');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
  catch (e) { return null; }
  host.append(canvas);
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04); scene.environment = envRT.texture; scene.environmentIntensity = 0.55;
  const FOV = 30;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 80);
  const disposables = [];
  const G = g => (disposables.push(g), g);

  /* ---------- surfaces ---------- */
  // powder coat: fine speckle for the bump and roughness
  const coat = canvasTex(256, 256, (x, w, h) => {
    const d = x.createImageData(w, h);
    for (let i = 0; i < d.data.length; i += 4) { const v = 150 + rnd() * 105; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    x.putImageData(d, 0, 0);
  }, false);
  coat.wrapS = coat.wrapT = THREE.RepeatWrapping; coat.repeat.set(5, 5);
  // brushed steel: long horizontal streaks
  const brush = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#c8c8c8'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const y = rnd() * h, v = 150 + rnd() * 105 | 0; x.fillStyle = `rgba(${v},${v},${v},.55)`; x.fillRect(rnd() * w - 60, y, 60 + rnd() * 200, 0.6 + rnd()); }
  }, false);
  brush.wrapS = brush.wrapT = THREE.RepeatWrapping;
  const M = {
    body: new THREE.MeshStandardMaterial({ color: 0x30332e, metalness: 0.38, roughness: 0.62, roughnessMap: coat, bumpMap: coat, bumpScale: 0.35 }),
    hinge: new THREE.MeshStandardMaterial({ color: 0x2b2e29, metalness: 0.45, roughness: 0.5, roughnessMap: coat, bumpMap: coat, bumpScale: 0.25 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 1, roughness: 0.3, roughnessMap: brush }),
    key: new THREE.MeshStandardMaterial({ color: 0xd4d7da, metalness: 1, roughness: 0.26, roughnessMap: brush }),
    dark: new THREE.MeshStandardMaterial({ color: 0x16181a, metalness: 0.3, roughness: 0.55 }),
    felt: new THREE.MeshStandardMaterial({ color: 0x1b1c1a, metalness: 0, roughness: 1, side: THREE.BackSide }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 }),
  };

  /* ---------- the body ---------- */
  const W = 2.6, H = 2.05, D = 2.0;             // outside
  const HW = 2.36, HH = 1.82;                   // doorway
  const FLOOR = -H / 2 - 0.03;
  const rig = new THREE.Group(); scene.add(rig);
  const safe = new THREE.Group(); rig.add(safe);
  const sh = m => { m.castShadow = true; m.receiveShadow = true; return m; };

  const outer = roundRect(new THREE.Shape(), -W / 2, -H / 2, W, H, 0.09);
  outer.holes.push(roundRect(new THREE.Path(), -HW / 2, -HH / 2, HW, HH, 0.035));
  const shellG = G(new THREE.ExtrudeGeometry(outer, { depth: D - 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 4, curveSegments: 8 }));
  shellG.translate(0, 0, -D / 2 + 0.03);
  safe.add(sh(new THREE.Mesh(shellG, M.body)));
  safe.add(at(sh(new THREE.Mesh(G(new RoundedBoxGeometry(W - 0.04, H - 0.04, 0.12, 3, 0.04)), M.body)), 0, 0, -D / 2 + 0.07));
  const cav = new THREE.Mesh(G(new THREE.BoxGeometry(HW - 0.01, HH - 0.01, D - 0.14)), M.felt); cav.position.z = 0.06; safe.add(cav);
  for (const x of [-1.05, 1.05]) for (const z of [-0.75, 0.75]) { const f = new THREE.Mesh(G(new THREE.CylinderGeometry(0.11, 0.12, 0.04, 20)), M.rubber); f.position.set(x, -H / 2 - 0.01, z); safe.add(f); }

  /* ---------- cash inside ---------- */
  const BL = 0.46, BT = 0.075, BW = 0.2;        // one bundle
  const noteDraw = (x, w, h, band) => {
    const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#cdd8bd'); g.addColorStop(1, '#aebd98'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#4f6f50'; x.lineWidth = 5; x.strokeRect(10, 10, w - 20, h - 20); x.lineWidth = 1.5; x.strokeRect(20, 20, w - 40, h - 40);
    x.strokeStyle = 'rgba(79,111,80,.35)'; for (let i = 0; i < 18; i++) { x.beginPath(); x.ellipse(w * 0.5, h * 0.5, 40 + i * 9, 26 + i * 5, 0, 0, TAU); x.stroke(); }
    x.fillStyle = '#c6d0b8'; x.beginPath(); x.ellipse(w * 0.5, h * 0.5, 54, 62, 0, 0, TAU); x.fill(); x.strokeStyle = '#4f6f50'; x.lineWidth = 3; x.stroke();
    x.fillStyle = '#3f5e41'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '900 70px Georgia, serif'; x.fillText('L', w * 0.5, h * 0.5 + 4);
    x.font = '800 40px Georgia, serif'; x.fillText('100', 62, 46); x.fillText('100', w - 62, h - 44);
    x.font = '700 20px Georgia, serif'; x.fillText('LOCKER RESERVE', w * 0.5, 38); x.fillText('ONE HUNDRED', w * 0.5, h - 36);
    if (band) {
      const bx = w * 0.42, bw = w * 0.16; x.fillStyle = '#e6cf8c'; x.fillRect(bx, 0, bw, h);
      x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(bx, 0, 2, h); x.fillRect(bx + bw - 2, 0, 2, h);
      x.save(); x.translate(w * 0.5, h * 0.5); x.rotate(-Math.PI / 2); x.fillStyle = '#6b4f12'; x.font = '800 26px system-ui, sans-serif'; x.fillText('$10,000', 0, 2); x.restore();
    }
  };
  const faceTex = canvasTex(512, 220, (x, w, h) => noteDraw(x, w, h, true));
  const billTex = canvasTex(512, 220, (x, w, h) => noteDraw(x, w, h, false));
  const edge = band => canvasTex(band ? 512 : 128, 64, (x, w, h) => {
    x.fillStyle = '#b9c6a4'; x.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { const v = rnd(); x.fillStyle = v > 0.6 ? 'rgba(60,85,55,.45)' : v > 0.3 ? 'rgba(235,240,225,.3)' : 'rgba(95,120,85,.3)'; x.fillRect(0, y, w, 1); }
    if (band) { x.fillStyle = '#d9bf73'; x.fillRect(w * 0.42, 0, w * 0.16, h); x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(w * 0.42, 0, 2, h); x.fillRect(w * 0.58 - 2, 0, 2, h); }
  });
  const edgeLong = edge(true), edgeShort = edge(false);
  const mC = (map) => new THREE.MeshStandardMaterial({ map, color: 0xd9e2cc, roughness: 0.8, metalness: 0 });
  const cashMats = [mC(edgeShort), mC(edgeShort), mC(faceTex), mC(faceTex), mC(edgeLong), mC(edgeLong)];
  const piles = [];
  const cols = [-0.8, -0.28, 0.24, 0.76], rows = [0.66, 0.42, 0.18, -0.06, -0.3, -0.54];
  cols.forEach((x, ci) => rows.forEach((z, ri) => {
    const n = Math.round(3 + ri * 1.6 + rnd() * 3 - (ci === 0 || ci === 3 ? 1 : 0));
    for (let k = 0; k < n; k++) piles.push([x + (rnd() - 0.5) * 0.03, -HH / 2 + 0.006 + BT / 2 + k * BT, z + (rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.07]);
  }));
  const cash = new THREE.InstancedMesh(G(new THREE.BoxGeometry(BL, BT, BW)), cashMats, piles.length);
  const o3 = new THREE.Object3D();
  piles.forEach(([x, y, z, r], i) => { o3.position.set(x, y, z); o3.rotation.set(0, r, 0); o3.updateMatrix(); cash.setMatrixAt(i, o3.matrix); });
  cash.receiveShadow = true; safe.add(cash);
  const inLight = new THREE.PointLight(0xffe2b0, 0, 3.6, 1.5); inLight.position.set(-0.2, HH / 2 - 0.25, 0.55); safe.add(inLight);

  /* ---------- the door, hung on the right ---------- */
  const DWd = HW - 0.03, DHd = HH - 0.03, DT = 0.2, DFZ = D / 2 + 0.03;   // door size, front face z
  const PX = W / 2 + 0.045, PZ = DFZ + 0.035;                              // hinge axis
  const pivot = new THREE.Group(); pivot.position.set(PX, 0, PZ); safe.add(pivot);
  const door = new THREE.Group(); door.position.set(-PX, 0, DFZ - PZ); pivot.add(door);   // door origin: centre of its front face
  door.add(at(sh(new THREE.Mesh(G(new RoundedBoxGeometry(DWd, DHd, DT, 3, 0.025)), M.body)), 0, 0, -DT / 2));
  door.add(at(sh(new THREE.Mesh(G(new RoundedBoxGeometry(DWd - 0.2, DHd - 0.2, 0.03, 2, 0.012)), M.body)), 0, 0, 0.002));
  // bolts on the opening (left) edge
  const bolts = new THREE.Group(); door.add(bolts);
  for (const y of [-0.55, 0, 0.55]) { const b = new THREE.Mesh(G(new THREE.CylinderGeometry(0.055, 0.055, 0.26, 20)), M.steel); b.rotation.z = Math.PI / 2; b.position.set(-DWd / 2 - 0.02, y, -DT / 2); bolts.add(b); }
  // hinges: a leaf on the door, a leaf on the body, a split knuckle on the axis
  for (const y of [-0.5, 0.5]) {
    door.add(at(sh(new THREE.Mesh(G(new RoundedBoxGeometry(0.34, 0.38, 0.05, 2, 0.012)), M.hinge)), DWd / 2 + 0.01, y, 0.02));
    const kd = sh(new THREE.Mesh(G(new THREE.CylinderGeometry(0.072, 0.072, 0.19, 28)), M.hinge)); kd.position.set(0, y + 0.098, 0); pivot.add(kd);
    const kb = sh(new THREE.Mesh(G(new THREE.CylinderGeometry(0.072, 0.072, 0.19, 28)), M.hinge)); kb.position.set(PX, y - 0.098, PZ); safe.add(kb);
    const pin = new THREE.Mesh(G(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 16)), M.steel); pin.position.set(PX, y + 0.21, PZ); safe.add(pin);
    safe.add(at(sh(new THREE.Mesh(G(new RoundedBoxGeometry(0.05, 0.38, 0.3, 2, 0.012)), M.hinge)), W / 2 + 0.015, y, D / 2 - 0.1));
  }

  // the handle: a hub with three tapered spokes
  const HX = -0.6, HY = 0.03;
  const rose = sh(new THREE.Mesh(G(new THREE.CylinderGeometry(0.15, 0.16, 0.03, 48)), M.steel)); rose.rotation.x = Math.PI / 2; rose.position.set(HX, HY, 0.03); door.add(rose);
  const handle = new THREE.Group(); handle.position.set(HX, HY, 0.05); door.add(handle);
  const hub = sh(new THREE.Mesh(G(new THREE.CylinderGeometry(0.105, 0.115, 0.19, 40)), M.steel)); hub.rotation.x = Math.PI / 2; hub.position.z = 0.09; handle.add(hub);
  const hubCap = new THREE.Mesh(G(new THREE.SphereGeometry(0.105, 32, 12, 0, TAU, 0, Math.PI / 2)), M.steel); hubCap.rotation.x = Math.PI / 2; hubCap.scale.y = 0.3; hubCap.position.z = 0.185; handle.add(hubCap);
  const spokeG = G(new THREE.CylinderGeometry(0.036, 0.048, 0.5, 24)), endG = G(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 24));
  for (const a of [15, 135, 255]) {
    const arm = new THREE.Group(); arm.rotation.z = a * DEG - Math.PI / 2; arm.position.z = 0.1; handle.add(arm);
    const tilt = new THREE.Group(); tilt.rotation.x = 0.2; arm.add(tilt);            // lean a little toward you
    const s = sh(new THREE.Mesh(spokeG, M.steel)); s.position.y = 0.29; tilt.add(s);
    const e = sh(new THREE.Mesh(endG, M.steel)); e.position.y = 0.55; tilt.add(e);
  }
  handle.traverse(o => { if (o.isMesh) o.userData.handle = true; });

  // brand plate
  const plateTex = canvasTex(512, 150, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#d7d9db'); g.addColorStop(1, '#a9adb1'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(255,255,255,${rnd() * 0.18})`; x.fillRect(0, rnd() * h, w, 1); }
    x.fillStyle = '#4a4d52'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '500 64px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'; if ('letterSpacing' in x) x.letterSpacing = '14px'; x.fillText('LOCKER', w / 2 + 7, 64);
    x.font = '600 18px system-ui, sans-serif'; if ('letterSpacing' in x) x.letterSpacing = '6px'; x.fillText('DAILY SECURITY SAFE', w / 2 + 3, 116);
  });
  const plate = new THREE.Mesh(G(new RoundedBoxGeometry(0.54, 0.16, 0.012, 2, 0.004)), [M.steel, M.steel, M.steel, M.steel, new THREE.MeshStandardMaterial({ map: plateTex, metalness: 0.8, roughness: 0.35 }), M.steel]);
  plate.position.set(-0.7, 0.62, 0.024); door.add(plate);

  /* ---------- keypad ---------- */
  const KX = 0.37, KY = -0.16, KZ = 0.03, LY = 0.29;
  const pad = new THREE.Group(); pad.position.set(KX, KY, KZ); door.add(pad);
  pad.add(sh(new THREE.Mesh(G(new RoundedBoxGeometry(0.56, 0.82, 0.05, 3, 0.02)), M.steel)));
  const lcdFrame = new THREE.Mesh(G(new RoundedBoxGeometry(0.46, 0.16, 0.012, 2, 0.006)), M.dark); lcdFrame.position.set(0, LY, 0.026); pad.add(lcdFrame);
  const lcdC = document.createElement('canvas'); lcdC.width = 512; lcdC.height = 160; const lx = lcdC.getContext('2d');
  const lcdT = new THREE.CanvasTexture(lcdC); lcdT.colorSpace = THREE.SRGBColorSpace; lcdT.anisotropy = 4;
  const lcdM = new THREE.MeshBasicMaterial({ map: lcdT, toneMapped: false });
  const lcd = new THREE.Mesh(G(new THREE.PlaneGeometry(0.43, 0.134)), lcdM); lcd.position.set(0, LY, 0.0335); pad.add(lcd);
  // 1-9, then DEL 0 CLR, then a wide green ENTER. Keys send '0'-'9', '*' (rub out one), 'C' (clear) and '#' (enter).
  const keyG = G(new RoundedBoxGeometry(0.118, 0.082, 0.032, 2, 0.012)), labG = G(new THREE.PlaneGeometry(0.1, 0.07));
  const entG = G(new RoundedBoxGeometry(0.408, 0.086, 0.034, 2, 0.014)), entLabG = G(new THREE.PlaneGeometry(0.3, 0.065));
  const entM = new THREE.MeshStandardMaterial({ color: 0x2e9a55, metalness: 0.35, roughness: 0.32 });
  const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', 'C', '#'], keys = {};
  const LAB = { '*': 'DEL', C: 'CLR', '#': 'ENTER' };
  KEYS.forEach((k, i) => {
    const ent = k === '#', c = i % 3, r = (i / 3) | 0;
    const g = new THREE.Group(); g.position.set(ent ? 0 : (c - 1) * 0.145, ent ? -0.29 : 0.145 - r * 0.103, 0.025); pad.add(g);
    const m = sh(new THREE.Mesh(ent ? entG : keyG, ent ? entM : M.key)); m.position.z = 0.016; m.userData.key = k; g.add(m);
    const word = LAB[k];
    const tx = canvasTex(ent ? 320 : 128, ent ? 70 : 90, (x, w, h) => {
      x.fillStyle = ent ? '#ffffff' : '#2b2e33'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = word ? `800 ${ent ? 44 : 30}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif` : '700 46px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      if ('letterSpacing' in x && word) x.letterSpacing = ent ? '6px' : '2px';
      x.fillText(word || k, w / 2 + (word ? (ent ? 3 : 1) : 0), h / 2 + 3);
    });
    const l = new THREE.Mesh(ent ? entLabG : labG, new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false })); l.position.z = 0.0335; l.userData.key = k; g.add(l);
    keys[k] = { g, s: spring(0, 900, 34) };
  });

  /* ---------- floor, light ---------- */
  // a small dim room: concrete floor, a back wall, haze in the distance
  const conc = canvasTex(512, 512, (x, w, h) => {
    x.fillStyle = '#7a7a78'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const v = 90 + rnd() * 90 | 0; x.fillStyle = `rgba(${v},${v},${v - 4},${0.08 + rnd() * 0.14})`; x.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3); }
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(40,40,38,${rnd() * 0.07})`; x.beginPath(); x.arc(rnd() * w, rnd() * h, 20 + rnd() * 80, 0, TAU); x.fill(); }
  });
  conc.wrapS = conc.wrapT = THREE.RepeatWrapping; conc.repeat.set(6, 6);
  const floorM = new THREE.MeshStandardMaterial({ map: conc, color: 0x5c5d5e, roughness: 0.9, metalness: 0 });
  const floor = new THREE.Mesh(G(new THREE.PlaneGeometry(40, 40)), floorM);
  floor.rotation.x = -Math.PI / 2; floor.position.y = FLOOR; floor.receiveShadow = true; rig.add(floor);
  const wallM = new THREE.MeshStandardMaterial({ map: conc, color: 0x3c3e42, roughness: 0.95 });
  const wall = new THREE.Mesh(G(new THREE.PlaneGeometry(40, 16)), wallM); wall.position.set(0, FLOOR + 8, -2.4); wall.receiveShadow = true; rig.add(wall);
  scene.background = new THREE.Color(0x0d0e10); scene.fog = new THREE.Fog(0x0d0e10, 9, 26);
  const aoTex = canvasTex(256, 256, (x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(0,0,0,.75)'); g.addColorStop(0.55, 'rgba(0,0,0,.3)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); });
  const ao = new THREE.Mesh(G(new THREE.PlaneGeometry(W * 1.35, D * 1.45)), new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false }));
  ao.rotation.x = -Math.PI / 2; ao.position.y = FLOOR + 0.002; rig.add(ao);

  scene.add(new THREE.HemisphereLight(0xe8eeff, 0x201c18, 0.35));
  const key = new THREE.SpotLight(0xfff1de, 0, 30, 0.55, 0.85, 1.2); key.position.set(-3.6, 6, 6.2); key.target.position.set(0, -0.2, 0.4);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.camera.near = 3; key.shadow.camera.far = 16;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xa9c4ff, 0); rim.position.set(5, 3.5, -4); scene.add(rim);
  const fill = new THREE.DirectionalLight(0xfff4e8, 0); fill.position.set(4, 0.6, 5); scene.add(fill);
  const KEYI = 115, RIMI = 1.6, FILLI = 0.45;

  /* ---------- the keypad screen ---------- */
  const LCD = { mode: 'off', entry: '', marks: null, digits: '', text: '', tint: '', until: 0, back: null, boot: 0 };
  let lcdKey = '';
  function drawLCD(t) {
    const blink = Math.floor(t * 2.2) % 2 === 0;
    const chk = LCD.mode === 'check' ? Math.floor(t * 6) % 4 : 0;
    const flick = LCD.mode === 'boot' ? (Math.sin(t * 90) > 0.2 ? 1 : 0) : 0;
    const k = [LCD.mode, LCD.entry, LCD.marks && LCD.marks.join(), LCD.digits, LCD.text, LCD.tint, blink, chk, flick].join('|');
    if (k === lcdKey) return; lcdKey = k;
    const w = 512, h = 160, x = lx;
    const base = LCD.mode === 'off' || (LCD.mode === 'boot' && !flick) ? ['#16201f', '#0f1716'] : LCD.tint === 'bad' ? ['#ff9a8c', '#e9705f'] : LCD.tint === 'ok' ? ['#a6f5b4', '#6fd98a'] : ['#a8e6e1', '#7ccfc9'];
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, base[0]); g.addColorStop(1, base[1]); x.fillStyle = g; x.fillRect(0, 0, w, h);
    const ink = LCD.tint === 'bad' ? '#4a0d06' : '#0f3433';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    const slot = i => 64 + i * 128;
    if (LCD.mode === 'entry' || (LCD.mode === 'boot' && flick)) {
      for (let i = 0; i < 4; i++) {
        const d = LCD.entry[i];
        x.fillStyle = 'rgba(15,52,51,.1)'; x.font = '700 104px ui-monospace, Menlo, Consolas, monospace'; x.fillText('8', slot(i), 86);
        if (d != null) { x.fillStyle = ink; x.fillText(d, slot(i), 86); }
        else if (i === LCD.entry.length && blink && LCD.mode === 'entry') { x.fillStyle = ink; x.fillRect(slot(i) - 30, 128, 60, 10); }
        else { x.fillStyle = 'rgba(15,52,51,.35)'; x.fillRect(slot(i) - 30, 128, 60, 6); }
      }
    } else if (LCD.mode === 'marks') {
      for (let i = 0; i < 4; i++) {
        const c = LCD.marks[i]; x.fillStyle = c === 'g' ? '#1fa64e' : c === 'a' ? '#f2b705' : 'rgba(15,52,51,.22)';
        rr(x, slot(i) - 54, 14, 108, 132, 16); x.fill();
        x.fillStyle = c ? '#ffffff' : ink; x.font = '700 100px ui-monospace, Menlo, Consolas, monospace'; x.fillText(LCD.digits[i] || '', slot(i), 86);
      }
    } else if (LCD.mode === 'check') {
      for (let i = 0; i < 4; i++) { x.fillStyle = i === chk ? ink : 'rgba(15,52,51,.25)'; x.beginPath(); x.arc(slot(i), 80, 16, 0, TAU); x.fill(); }
    } else if (LCD.mode === 'text') {
      x.fillStyle = ink; x.font = `700 ${LCD.text.length > 7 ? 74 : 92}px ui-monospace, Menlo, Consolas, monospace`; if ('letterSpacing' in x) x.letterSpacing = '4px';
      if (!(LCD.blink && !blink)) x.fillText(LCD.text, w / 2, 84); if ('letterSpacing' in x) x.letterSpacing = '0px';
    }
    // LCD pixel grid and a soft top shadow
    x.fillStyle = 'rgba(0,0,0,.05)'; for (let i = 0; i < w; i += 4) x.fillRect(i, 0, 1, h); for (let i = 0; i < h; i += 4) x.fillRect(0, i, w, 1);
    const s = x.createLinearGradient(0, 0, 0, 30); s.addColorStop(0, 'rgba(0,0,0,.3)'); s.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = s; x.fillRect(0, 0, w, 30);
    lcdT.needsUpdate = true;
  }
  const say = (mode, o = {}, ms = 0, then = null) => { Object.assign(LCD, { mode, tint: '', blink: false }, o); LCD.until = ms ? performance.now() + ms : 0; LCD.back = then; kick(); };
  const showIdle = () => {
    if (state.solved) say('text', { text: 'OPEN', tint: 'ok' });
    else if (state.done) say('text', { text: state.code ? 'CODE ' + state.code : 'LOCKED', tint: 'bad' });
    else if (LCD.entry || !state.last) say('entry');
    else say('marks', { marks: state.last.m, digits: state.last.g });
  };

  /* ---------- camera ---------- */
  const fitD = R => R / Math.sin(Math.atan(Math.tan(FOV / 2 * DEG) * Math.min(1, camera.aspect)));
  const sph = (t, az, el, d) => V(t.x + d * Math.sin(az) * Math.cos(el), t.y + d * Math.sin(el), t.z + d * Math.cos(az) * Math.cos(el));
  function shot(n) {
    if (n === 'keypad') { const t = V(KX, KY - 0.01, DFZ + 0.06); return { t, p: sph(t, 0.05, 0.05, fitD(camera.aspect < 0.8 ? 0.4 : 0.55)) }; }
    if (n === 'open') { const t = V(0.55, -0.3, 0.75); return { t, p: sph(t, -0.3, 0.24, fitD(camera.aspect < 0.8 ? 2.5 : 2.3)) }; }
    const t = V(0.02, -0.12, 0.25); return { t, p: sph(t, -0.3, 0.19, fitD(camera.aspect < 0.8 ? 1.85 : 1.62)) };      // 'front'
  }
  const cam = { mode: 'intro', t0: 0, dur: 2.7, from: null, to: 'front', after: null, p: V(), t: V() };
  function go(to, dur, after) {
    if (cam.mode === 'hold' && cam.to === to) { after && after(); return; }
    cam.from = { p: cam.p.clone(), t: cam.t.clone() }; cam.to = to; cam.mode = 'tween'; cam.t0 = performance.now(); cam.dur = RM.matches ? 0.25 : dur; cam.after = after || null; kick();
  }
  const finalShot = () => state.solved ? 'open' : state.done ? 'front' : 'keypad';
  function endIntro(fast) {
    if (cam.mode !== 'intro') return;
    if (LCD.mode === 'off' || LCD.mode === 'boot') showIdle();
    lights = 1; cam.mode = 'hold'; cam.to = 'front'; go(finalShot(), fast ? 0.7 : 1.35);
  }
  let lights = RM.matches ? 1 : 0;

  /* ---------- motion state ---------- */
  const state = { last: null, solved: false, done: false, code: null };
  const hS = spring(0, 30, 9);                  // handle turn (negative = clockwise as you look at it)
  const boltS = spring(0, 90, 15);
  let doorA = 0, doorT0 = 0, doorOpen = false, rattle = 0, nudge = 0, inGlow = 0, phase = 'idle', tSubmit = 0;
  const flyers = [];
  const timers = new Set();
  const later = (ms, f) => { const id = setTimeout(() => { timers.delete(id); if (!dead) f(); }, ms); timers.add(id); };
  let t0 = performance.now(), last = t0, raf = 0, visible = true, dead = false, mx = 0, my = 0, shadowDirty = true;

  function frame(now) {
    raf = 0; if (dead) return;
    if (!cam.t0) cam.t0 = now;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; const t = (now - t0) / 1000;
    let moving = false;

    // lights come up during the intro
    const lp = cam.mode === 'intro' ? clamp((now - cam.t0) / 900) : 1; lights = Math.max(lights, easeOut(lp));
    key.intensity = KEYI * lights; rim.intensity = RIMI * lights; fill.intensity = FILLI * lights;

    // keys, handle, bolts, door
    for (const k of KEYS) { const o = keys[k]; if (step(o.s, dt)) moving = true; o.g.position.z = 0.025 - o.s.x * 0.014; }
    if (step(hS, dt)) moving = true; handle.rotation.z = hS.x;
    if (step(boltS, dt)) moving = true; bolts.position.x = boltS.x * 0.13;
    if (doorOpen && doorA < 1) { const p = clamp((now - doorT0) / (RM.matches ? 300 : 2100)); doorA = RM.matches ? p : easeBack(p); if (p >= 1) doorA = 1; moving = true; }
    pivot.rotation.y = doorA * 1.66;
    if (rattle > 0) { rattle = Math.max(0, rattle - dt); pivot.rotation.y += Math.sin(t * 75) * 0.006 * (rattle / 0.45); moving = true; }
    if (nudge > 0) { nudge = Math.max(0, nudge - dt); safe.position.x = Math.sin(t * 60) * 0.012 * (nudge / 0.4); moving = true; } else safe.position.x = 0;
    if (doorOpen) { inGlow = Math.min(1, inGlow + dt * 0.8); inLight.intensity = (1.1 + Math.sin(t * 2.1) * 0.05) * easeOut(inGlow); }
    for (let i = flyers.length - 1; i >= 0; i--) {
      const f = flyers[i]; if (f.rest) continue; moving = true;
      f.v.y -= 3.2 * dt; f.v.multiplyScalar(1 - 1.3 * dt); f.m.position.addScaledVector(f.v, dt);
      f.m.rotation.x += f.rx * dt; f.m.rotation.y += Math.sin(t * f.fq + f.ph) * 3 * dt; f.m.rotation.z += f.rz * dt;
      if (f.m.position.y <= FLOOR + 0.004) { f.m.position.y = FLOOR + 0.004 + i * 0.0004; f.m.rotation.set(-Math.PI / 2, 0, f.m.rotation.z); f.rest = true; }
    }

    // the screen
    if (LCD.until && now > LCD.until) { LCD.until = 0; const b = LCD.back; LCD.back = null; b ? b() : showIdle(); }
    if (cam.mode === 'intro' && LCD.mode === 'off' && now - cam.t0 > 1500) say('boot');
    if (LCD.mode === 'boot' && now - cam.t0 > 2000) showIdle();
    drawLCD(t);

    // camera
    if (cam.mode === 'intro') {
      const p = clamp((now - cam.t0) / (cam.dur * 1000)), e = ease(p), f = shot('front');
      cam.t.copy(f.t); cam.p.copy(sph(f.t, lerp(-1.5, -0.3, e), lerp(0.03, 0.19, e), fitD(1.62) * lerp(1.8, 1, e)));
      if (p >= 1) endIntro(false);
    } else if (cam.mode === 'tween') {
      const p = clamp((now - cam.t0) / (cam.dur * 1000)), e = ease(p), s = shot(cam.to);
      cam.p.lerpVectors(cam.from.p, s.p, e); cam.t.lerpVectors(cam.from.t, s.t, e);
      // a slight arc so moves feel like a camera on a crane, not a zoom
      const lift = Math.sin(p * Math.PI) * 0.12 * cam.from.p.distanceTo(s.p); cam.p.y += lift * 0.35; cam.p.x -= lift * 0.25;
      if (p >= 1) { cam.mode = 'hold'; const a = cam.after; cam.after = null; a && a(); }
    } else { const s = shot(cam.to); cam.p.copy(s.p); cam.t.copy(s.t); }
    const sway = RM.matches ? 0 : (cam.to === 'keypad' && cam.mode === 'hold' ? 0.45 : 1) * cam.p.distanceTo(cam.t) * 0.006;
    const par = cam.to === 'keypad' ? 0 : 1;
    camera.position.set(cam.p.x + Math.sin(t * 0.47) * sway + mx * 0.25 * par, cam.p.y + Math.sin(t * 0.61 + 1) * sway * 0.7 - my * 0.12 * par, cam.p.z);
    camera.lookAt(cam.t);

    if (moving || shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = moving; }
    renderer.render(scene, camera);
    if (visible && !document.hidden) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf && !dead && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  function fit() {
    const w = host.clientWidth || 300, h = host.clientHeight || 300;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = FOV; camera.updateProjectionMatrix(); kick();
  }

  /* ---------- input ---------- */
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  const hitList = [];
  pad.traverse(o => { if (o.userData.key) hitList.push(o); }); handle.traverse(o => { if (o.isMesh) hitList.push(o); });
  const hit = e => {
    const r = canvas.getBoundingClientRect(); ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ptr, camera); const h = ray.intersectObjects(hitList, false)[0]; return h ? h.object.userData : null;
  };
  let down = null;
  canvas.addEventListener('pointerdown', e => {
    if (cam.mode === 'intro') { endIntro(true); return; }
    const u = hit(e);
    if (!u) { if (!state.done && phase === 'idle' && cam.to !== 'keypad' && cam.mode === 'hold') go('keypad', 0.9); return; }
    down = { u, x: e.clientX, y: e.clientY };
    if (u.key) { keys[u.key].s.t = 1; kick(); }
  });
  const release = () => { if (down && down.u.key) { keys[down.u.key].s.t = 0; kick(); } };
  canvas.addEventListener('pointerup', e => {
    if (!down) return; const { u, x, y } = down; release(); down = null;
    if (Math.hypot(e.clientX - x, e.clientY - y) > 18) return;
    if (u.key) opts.onKey && opts.onKey(u.key); else if (u.handle) opts.onHandle && opts.onHandle();
  });
  canvas.addEventListener('pointercancel', () => { release(); down = null; });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    canvas.style.cursor = !down && hit(e) ? 'pointer' : '';
    if (!RM.matches) { const r = canvas.getBoundingClientRect(); mx = (e.clientX - r.left) / r.width - 0.5; my = (e.clientY - r.top) / r.height - 0.5; }
  });
  canvas.addEventListener('pointerleave', () => { mx = my = 0; release(); down = null; });

  const ro = new ResizeObserver(fit); ro.observe(host);
  const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; kick(); }); io.observe(host);
  const vis = () => kick(); document.addEventListener('visibilitychange', vis);
  fit();
  cam.t0 = 0;
  if (RM.matches) { cam.mode = 'hold'; cam.to = 'keypad'; showIdle(); }
  kick();

  /* ---------- the open ---------- */
  function openDoor(instant) {
    if (doorOpen) return; doorOpen = true; boltS.t = 1; hS.k = 60; hS.d = 11; hS.t = -Math.PI / 2;
    if (instant) { boltS.x = 1; hS.x = hS.t; doorA = 1; inGlow = 1; shadowDirty = true; kick(); return; }
    later(650, () => { doorT0 = performance.now(); kick(); });
    later(1150, () => {      // a few notes flutter out onto the floor
      if (RM.matches) return;
      const bg = G(new THREE.PlaneGeometry(0.36, 0.155)), bm = new THREE.MeshStandardMaterial({ map: billTex, color: 0xc9d4b8, side: THREE.DoubleSide, roughness: 0.9 });
      for (let i = 0; i < 12; i++) {
        const m = new THREE.Mesh(bg, bm); m.castShadow = true;
        m.position.set(-0.5 + rnd() * 1.1, -0.2 + rnd() * 0.4, 0.5 + rnd() * 0.3); m.rotation.set(rnd() * TAU, rnd() * TAU, rnd() * TAU); safe.add(m);
        flyers.push({ m, v: V((rnd() - 0.6) * 1.6, 1.2 + rnd() * 1.4, 1.6 + rnd() * 1.6), rx: (rnd() - 0.5) * 6, rz: (rnd() - 0.5) * 4, fq: 4 + rnd() * 4, ph: rnd() * TAU });
      }
      kick();
    });
    kick();
  }

  /* ---------- controls ---------- */
  return {
    setEntry(s) {
      LCD.entry = s; if (phase === 'result' || phase === 'idle') { phase = 'idle'; LCD.until = 0; say('entry'); }
      if (!state.done && cam.mode === 'hold' && cam.to !== 'keypad' && phase === 'idle') go('keypad', 0.8);
      kick();
    },
    press(k) { const o = keys[k]; if (!o) return; o.s.t = 1; kick(); later(90, () => { o.s.t = 0; kick(); }); },
    flash(text) { if (phase !== 'idle' && phase !== 'result') return; phase = 'idle'; say('text', { text, tint: 'bad' }, 1100); nudge = RM.matches ? 0 : 0.25; kick(); },
    setState(s) {
      state.last = s.last || null; state.solved = !!s.solved; state.done = !!s.done; state.code = s.code || null;
      if (state.solved) openDoor(phase !== 'open');
      if (cam.mode !== 'intro' && phase === 'idle' && !LCD.until) showIdle();
      if (cam.mode === 'hold' && phase === 'idle') { const f = finalShot(); if (f !== 'keypad' || cam.to === 'open') go(f, 1.2); }
      kick();
    },
    submit() {
      if (cam.mode === 'intro') endIntro(true);
      phase = 'check'; tSubmit = performance.now(); say('check');
      go('front', 0.85);
      hS.k = 26; hS.d = 8; later(RM.matches ? 0 : 420, () => { if (phase === 'check') { hS.t = -0.55; kick(); } });
    },
    result(r) {
      return new Promise(res => {
        const wait = Math.max(0, tSubmit + (RM.matches ? 300 : 1150) - performance.now());
        later(wait, () => {
          if (r.solved) {
            phase = 'open'; say('marks', { marks: ['g', 'g', 'g', 'g'], digits: r.g || '', tint: 'ok' }, 900, () => say('text', { text: 'OPEN', tint: 'ok' }));
            state.solved = state.done = true;
            openDoor(false);
            go('open', 2.2);
            later(RM.matches ? 0 : 650, res);
          } else {
            phase = 'result';
            hS.k = 420; hS.d = 13; hS.t = 0; hS.v = 9;     // jams, then springs back
            rattle = RM.matches ? 0 : 0.45; nudge = RM.matches ? 0 : 0.35;
            if (r.lost) {
              state.done = true; state.code = r.code || null;
              say('text', { text: 'LOCKED', tint: 'bad', blink: true }, 2200, () => { phase = 'idle'; showIdle(); });
            } else {
              say('marks', { marks: r.m, digits: r.g || '' });
              later(1700, () => { if (phase === 'result' && !state.done) { phase = 'idle'; go('keypad', 1.0); } });
            }
            res();
          }
          kick();
        });
      });
    },
    cancel() { phase = 'idle'; hS.k = 200; hS.d = 16; hS.t = 0; say('text', { text: 'ERROR', tint: 'bad' }, 1200); if (!state.done) go('keypad', 0.8); },
    destroy() {
      dead = true; if (raf) cancelAnimationFrame(raf); timers.forEach(clearTimeout); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', vis);
      scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); });
      [coat, brush, conc, lcdT, faceTex, billTex, edgeLong, edgeShort, plateTex, aoTex].forEach(t => t.dispose());
      disposables.forEach(g => g.dispose()); envRT.dispose(); pmrem.dispose(); renderer.dispose(); canvas.remove();
    },
  };
}
