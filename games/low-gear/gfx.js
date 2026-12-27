// Rendering helpers: model unpacking, shared materials, instanced scenery, particles, glows, sky and signs.
import * as THREE from 'three';
import * as M1 from './models.js';
import * as M2 from './models2.js';
import { rnd, hash } from './world.js';
import { bend, LAT } from './crash.js';

/* ---------- unpack the Blender models (with their baked soft shading) ---------- */
const COLORS = { ...M2.COLORS, ...M1.COLORS }, ROUGH = { ...M2.ROUGH, ...M1.ROUGH }, PARTS = { ...M1.PARTS, ...M2.PARTS }, RAW = [M1.DATA, M2.DATA].map(d => Uint8Array.from(atob(d), ch => ch.charCodeAt(0)).buffer);
const LIGHT = (mat, part) => mat === 'Head' ? 1 : mat === 'Tail' ? 2 : mat === 'Amber' ? (part === 'indL' ? 3 : part === 'indR' ? 4 : 0) : mat === 'Window' ? 5 : mat.startsWith('Glow') ? (part === 'bolt' ? 9 : 8) : (part === 'head' ? 1 : 0);
const GREEN = /TREE|PINE|PALM|BUSH|TUFT|BIRCH|FLOWERS|KELP|SEAGRASS|CORALFAN|BLOSSOM/, SHINE = { Paint: .2, Glass: .06, Chrome: .12, Rim: .22, Black: .5, Trim: .28 };
/* parts: which named pieces; own: leave each piece at its own origin; skip: materials to leave out */
export function geometry(name, parts = Object.keys(PARTS[name]), own = false, skip) {
  const p = [], col = [], m = [], idx = [], code = [], green = GREEN.test(name), raw = RAW[M1.PARTS[name] ? 0 : 1]; let base = 0;
  for (const k of parts) {
    const q = PARTS[name][k], v = new Int16Array(raw, q.v[0], q.v[1] * 3), ix = new Uint16Array(raw, q.i[0], q.i[1]), ao = new Uint8Array(raw, q.a, q.v[1]), map = skip ? new Int32Array(q.v[1]).fill(-1) : null; let n0 = 0, n1 = 0;
    for (const [mat, n] of q.m) {
      if (skip && skip.test(mat)) { n0 += n; continue; }
      const paint = mat === 'Paint' || mat === 'Leaf', c = paint ? [1, 1, 1] : COLORS[mat], lt = LIGHT(mat, name === 'STORMCLOUD' ? 'bolt' : k) || (green && !/Bark|White|Black|Wood|Abyss/.test(mat) ? 7 : 0), cd = mat === 'Paint' ? 1 : mat === 'Glass' ? 2 : /Tire|Rim|Chrome|Dark/.test(mat) ? 3 : lt && lt < 5 ? 4 : mat === 'Black' ? 5 : mat === 'White' || mat === 'Yellow' ? 6 : 0, sh = SHINE[mat] ?? ROUGH[mat];
      for (let i = 0; i < n; i++, n0++) { if (map) map[n0] = n1++; for (let a = 0; a < 3; a++) p.push(v[n0 * 3 + a] * q.s + (own ? 0 : q.o[a])); code.push(cd); col.push(c[0], c[1], c[2]); m.push(lt, sh, paint ? 1 : 0, ao[n0] / 255); }
    }
    if (map) { for (let i = 0; i < ix.length; i += 3) if (map[ix[i]] >= 0 && map[ix[i + 1]] >= 0 && map[ix[i + 2]] >= 0) idx.push(map[ix[i]] + base, map[ix[i + 1]] + base, map[ix[i + 2]] + base); base += n1; } else { for (const i of ix) idx.push(i + base); base += q.v[1]; }
  }
  return pack(p, col, m, idx, code);
}
function pack(p, col, m, idx, code) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aM', new THREE.Float32BufferAttribute(m, 4)); g.setIndex(idx); g.userData.code = Uint8Array.from(code); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
/* several models welded into one: list of [geometry, matrix] */
export function weld(list) {
  const p = [], col = [], m = [], idx = [], code = [], v = new THREE.Vector3(); let base = 0;
  for (const [g, M4] of list) { const a = g.attributes.position.array, n = a.length / 3, flip = M4 && M4.determinant() < 0, ix = g.index.array; for (let i = 0; i < n; i++) { v.set(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]); if (M4) v.applyMatrix4(M4); p.push(v.x, v.y, v.z); } for (const x of g.attributes.color.array) col.push(x); for (const x of g.attributes.aM.array) m.push(x); for (const x of g.userData.code) code.push(x); for (let i = 0; i < ix.length; i += 3) flip ? idx.push(ix[i] + base, ix[i + 2] + base, ix[i + 1] + base) : idx.push(ix[i] + base, ix[i + 1] + base, ix[i + 2] + base); base += n; }
  return pack(p, col, m, idx, code);
}
export const origin = (name, part) => PARTS[name][part].o;

/* ---------- one shader patch for everything: painted parts, lamps, windows, wind, cloud shadows, wet roads, sun-lit haze ---------- */
export const uNight = { value: 0 };
export const U = { uNight, uT: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uTop: { value: new THREE.Color() }, uWet: { value: 0 }, uSnow: { value: 0 }, uCloud: { value: .5 }, uSea: { value: 0 }, uStar: { value: 0 } };
export const SKY = `uniform float uNight,uT,uWet,uSnow,uCloud,uSea,uStar; uniform vec3 uSun,uSunC,uHor,uMid,uTop;
  float h2(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*37.7); }
  float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1.,0.)),f.x),mix(h2(i+vec2(0.,1.)),h2(i+1.),f.x),f.y); }
  float caus(vec2 p){ float t=uT*.5; vec2 w=vec2(ns(p*.7+t*.3),ns(p*.7+9.-t*.25))*1.6; float a=ns(p+w+vec2(t*.5,t*.3)),b=ns(p*1.35-w-vec2(t*.35,t*.5)+5.); return pow(max(0.,1.-abs(a-b)*2.1),7.); }   // sunlight folded by the waves above
  vec3 skyc(vec3 d){ float y=max(0.,d.y); vec3 c=mix(mix(uHor,uMid,smoothstep(0.,.21,y)),uTop,smoothstep(.1,.72,y)); float s=max(0.,dot(d,uSun)); return c+uSunC*(pow(s,6.)*.2+pow(s,40.)*.34)*(1.-uNight*.65); }`;
function patch(mat, u, kind = 'prop') {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aM; varying vec4 vM; varying vec3 vW; uniform float uT;\n' + (u.uPaint ? 'uniform vec3 uPaint;' : ''))
      .replace('#include <color_vertex>', `vM=aM; vColor=color;\n#ifdef USE_INSTANCING_COLOR\nif(aM.z>.5) vColor.rgb*=instanceColor.rgb;\n#endif\n${u.uPaint ? 'if(aM.z>.5) vColor*=uPaint;' : ''}`)
      .replace('#include <project_vertex>', `vec4 wp0=vec4(transformed,1.);
        #ifdef USE_INSTANCING
        vec3 ip=instanceMatrix[3].xyz; if(aM.x>6.5&&aM.x<7.5){ float k=max(0.,position.y); float g=sin(uT*1.3+ip.x*.13+ip.z*.17)+.45*sin(uT*3.1+ip.x*.7+position.y*1.3); transformed.xz+=vec2(.022,.013)*g*pow(k,1.25); }
        wp0=instanceMatrix*vec4(transformed,1.);
        #endif
        vW=(modelMatrix*wp0).xyz;
        #include <project_vertex>`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vM; varying vec3 vW;' + SKY + (u.uL ? 'uniform vec4 uL;' : ''))
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vM.y;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float far=length(vW-cameraPosition);
        ${kind === 'land' ? `float pud=0.; float grain=(1.-smoothstep(8.,46.,far));
        if(vM.z>.5){ float d=vM.y*10.; float lx=abs(mod(abs(d)-.1,4.8)-2.4); float tr=exp(-pow((lx-.95)/.3,2.)); // tyre-polished tracks, oil line, grain, old repairs
          float n=ns(vW.xz*.22)*.6+ns(vW.xz*.9)*.4; float asph=1.+(ns(vW.xz*26.)*.6+ns(vW.zx*61.)*.4-.5)*.34*grain+(n-.5)*.2;
          if(vM.z<1.5){ asph*=1.-tr*.12-.07*exp(-lx*lx*14.); float cr=abs(ns(vW.xz*.55+3.)-.5); asph*=1.-.3*smoothstep(.012,.0,cr)*step(.72,ns(vW.xz*.05))*grain; } else asph=mix(1.,asph,.6)*(.82+.18*smoothstep(.3,.5,ns(vW.xz*3.)));
          diffuseColor.rgb*=asph; pud=uWet*(.35+.65*smoothstep(.42,.62,ns(vW.xz*vec2(.13,.13))*.6+ns(vW.xz*.41)*.4)); diffuseColor.rgb*=1.-.5*pud; }
        else { float n=ns(vW.xz*.09)*.55+ns(vW.xz*.45)*.45; diffuseColor.rgb*=.86+.28*n; diffuseColor.rgb*=1.+(ns(vW.xz*9.)-.5)*.16*grain; }` : ''}`)
      .replace('#include <emissivemap_fragment>', `float lt=floor(vM.x+.5); vec3 ec=diffuseColor.rgb;
        ${u.uL ? 'if(lt==1.) totalEmissiveRadiance+=ec*uL.x*2.2; else if(lt==2.) totalEmissiveRadiance+=ec*uL.y*vec3(2.6,.4,.3); else if(lt==3.) totalEmissiveRadiance+=ec*uL.z*2.; else if(lt==4.) totalEmissiveRadiance+=ec*uL.w*2.;' : ''}
        if(lt==5.) totalEmissiveRadiance+=ec*vec3(1.,.86,.62)*(.05+uNight*2.4); else if(lt==6.) totalEmissiveRadiance+=ec*(.1+uNight*1.6); else if(lt==8.) totalEmissiveRadiance+=ec*(.75+uNight*1.35); else if(lt==9.){ if(h2(vec2(floor(uT*7.),floor(vW.x*.04)+floor(vW.z*.03)*7.))<.84) discard; totalEmissiveRadiance+=ec*4.; }${u.uL ? '' : ' else if(lt==1.) totalEmissiveRadiance+=ec*(.3+uNight*1.2);'}`)
      .replace('#include <aomap_fragment>', `
        vec3 V0=normalize(cameraPosition-vW), Nw=inverseTransformDirection(normal,viewMatrix); float ao=${kind === 'land' ? '1.' : 'vM.w'};
        float cl=ns(vW.xz*.0105+uT*vec2(.017,.026))*.62+ns(vW.xz*.027+uT*vec2(.03,.04))*.38; float cs=mix(1.,.58+.42*smoothstep(.34,.54,cl),uCloud);   // clouds sail over the land
        reflectedLight.indirectDiffuse*=mix(.28,1.,ao*ao); reflectedLight.directDiffuse*=cs*mix(.62,1.,ao); if(uSea>.01) reflectedLight.directDiffuse+=diffuseColor.rgb*uSunC*caus(vW.xz*.42+vW.y*.17)*uSea*(1.-uNight*.8)*(.25+.75*max(0.,Nw.y))*ao*.62;
        ${u.uL ? `reflectedLight.directSpecular*=cs*ao; reflectedLight.indirectSpecular*=mix(.2,1.,ao);
        float fr=pow(1.-saturate(dot(Nw,V0)),4.); reflectedLight.indirectSpecular+=skyc(reflect(-V0,Nw))*fr*.42*ao;` : ''}
        ${kind === 'prop' ? 'if(lt==7.){ reflectedLight.directDiffuse+=diffuseColor.rgb*uSunC*pow(saturate(dot(-V0,uSun)),2.5)*.5*cs*(.4+.6*ao); } reflectedLight.indirectDiffuse+=uHor*pow(1.-saturate(dot(Nw,V0)),3.)*.09*ao;' : ''}
        ${kind === 'land' ? `if(vM.z>.5){ vec3 n2=normalize(vec3(0.,1.,0.)+vec3(ns(vW.xz*6.+uT)-.5,0.,ns(vW.zx*6.-uT)-.5)*(.05+.03*pud)+(Nw-vec3(0.,1.,0.))*.8); vec3 rr=reflect(-V0,n2); rr.y=abs(rr.y); float F=.02+.98*pow(1.-saturate(dot(n2,V0)),4.); float s=max(0.,dot(rr,uSun));
          vec3 lit=skyc(rr)+uSunC*pow(s,180.)*5.*cs; reflectedLight.indirectDiffuse+=lit*F*mix(.16,.95,pud); }
        else if(uSnow>.01){ vec2 c0=floor(vW.xz*16.); float sp=h2(c0); float tw=pow(max(0.,sin(sp*91.+dot(V0,vec3(23.,31.,17.)))),24.); reflectedLight.directDiffuse+=vec3(1.4)*step(.985,h2(c0+7.))*tw*uSnow*(1.-smoothstep(5.,42.,far))*saturate(dot(Nw,uSun)*2.)*cs; reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.10,.17,.3)*uSnow*(1.-saturate(dot(Nw,uSun)))*.7; }` : ''}`)
      .replace('#include <fog_fragment>', `#ifdef USE_FOG
        vec3 vd=normalize(vW-cameraPosition); vec3 hz=vd; hz.y=0.; float s0=max(0.,dot(normalize(hz),normalize(vec3(uSun.x,uSun.y*.6,uSun.z)))); vec3 fc=uHor+uSunC*(pow(s0,6.)*.2+pow(s0,40.)*.2)*(1.-uNight*.65);
        float ff=smoothstep(fogNear,fogFar,vFogDepth)*.6; ff=max(ff,(1.-exp(-vFogDepth*.0015))*.5); ff=max(ff,uSea*(1.-exp(-vFogDepth*.0058))*.84);
        float gn=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); if(smoothstep(${kind === 'car' ? '232.,282.' : kind === 'land' ? '318.,382.' : '290.,362.'},vFogDepth)>gn*.98+.01) discard; gl_FragColor.rgb=mix(gl_FragColor.rgb,fc,ff);
        #endif`);
  };
  mat.customProgramCacheKey = () => kind + (u.uL ? 'v' : 's') + (u.uPaint ? 'p' : ''); return mat;
}
export const landMat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), {}, 'land');
export const propMat = patch(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), {}, 'prop');
export function vehicleMat(paint = '#e5352b') {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, metalness: .05, envMapIntensity: 1 });
  m.u = { uPaint: { value: new THREE.Color(paint) }, uL: { value: new THREE.Vector4() } }; return patch(m, m.u, 'car');
}

/* ---------- bodywork that can crumple ---------- */
/* split long edges so big flat panels have somewhere to fold (a midpoint depends only on its edge, so no cracks open up) */
export function fine(g, max = .34, rounds = 5) {
  let P = Array.from(g.attributes.position.array), C = Array.from(g.attributes.color.array), A = Array.from(g.attributes.aM.array), K = Array.from(g.userData.code), I = Array.from(g.index.array);
  for (let q = 0; q < rounds; q++) {
    const mid = new Map(), out = []; let any = false;
    const cut = (a, b) => { const d = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); if (d <= max) return -1; const k = a < b ? a * 1e6 + b : b * 1e6 + a; let m = mid.get(k); if (m === undefined) { m = P.length / 3; for (const [X, n] of [[P, 3], [C, 3], [A, 4]]) for (let j = 0; j < n; j++) X.push((X[a * n + j] + X[b * n + j]) / 2); K.push(K[a]); mid.set(k, m); any = true; } return m; };
    for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t], I[t + 1], I[t + 2]], x = cut(a, b), y = cut(b, c), z = cut(c, a), n = (x >= 0) + (y >= 0) + (z >= 0);
      if (!n) out.push(a, b, c); else if (n === 3) out.push(a, x, z, x, b, y, z, y, c, x, y, z); else if (n === 1) { if (x >= 0) out.push(a, x, c, x, b, c); else if (y >= 0) out.push(a, b, y, a, y, c); else out.push(a, b, z, z, b, c); } else { if (x < 0) out.push(z, y, c, a, b, y, a, y, z); else if (y < 0) out.push(a, x, z, x, b, c, x, c, z); else out.push(x, b, y, a, x, y, a, y, c); } }
    I = out; if (!any) break;
  }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); o.setAttribute('aM', new THREE.Float32BufferAttribute(A, 4)); o.setIndex(I); o.userData.code = Uint8Array.from(K); o.computeVertexNormals(); o.computeBoundingSphere(); return o;
}
const dv3 = [0, 0, 0], { NX, NY, NZ } = LAT;
/* ties mesh vertices to a crash body's lattice: metal follows the crush, folds, loses its paint; glass crazes; lamps go out */
export class Skin {
  constructor(parts, S) {   // parts: [{ g, o: [x, y, z] }]
    this.S = S; this.parts = parts.map(({ g, o }) => {
      const p = g.attributes.position.array.slice(), n = p.length / 3, cell = new Uint16Array(n), w = new Float32Array(n * 3), wr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const x = p[i * 3] + o[0], y = p[i * 3 + 1] + o[1], z = p[i * 3 + 2] + o[2], fz = Math.min(NZ - 1.001, Math.max(0, (z + S.hl) / S.dz)), k = fz | 0, tz = fz - k, top = S.T[k] + (S.T[k + 1] - S.T[k]) * tz, fy = Math.min(.9999, Math.max(0, (y - S.y0) / (top - S.y0))) * (NY - 1), fx = Math.min(.9999, Math.max(0, (x / S.hw + 1) / 2)) * (NX - 1); cell[i] = (fx | 0) + NX * ((fy | 0) + NY * k); w[i * 3] = fx % 1; w[i * 3 + 1] = fy % 1; w[i * 3 + 2] = tz; const q = Math.round(x * 50) * 7.13 + Math.round(y * 50) * 3.71 + Math.round(z * 50) * 11.3; for (let a = 0; a < 3; a++) wr[i * 3 + a] = hash(q + a * 5.3) - .5; }
      return { g, p, cell, w, wr, c: g.attributes.color.array.slice(), m: g.attributes.aM.array.slice(), code: g.userData.code, gone: null };
    });
  }
  /* push = how rough the folds are; paint = also refresh scrapes, glass and lamps */
  update(D, paint = true) {
    for (const q of this.parts) {
      const { g, p, cell, w, wr, c, m, code } = q, P = g.attributes.position.array, C = g.attributes.color.array, A = g.attributes.aM.array, n = cell.length; let any = false;
      for (let i = 0; i < n; i++) {
        const t = i * 3, b = cell[i], x = w[t], y = w[t + 1], z = w[t + 2]; let a0 = 0, a1 = 0, a2 = 0; for (let e = 0; e < 8; e++) { const v = (e & 1 ? x : 1 - x) * (e & 2 ? y : 1 - y) * (e & 4 ? z : 1 - z), o = (b + (e & 1) + (e & 2 ? NX : 0) + (e & 4 ? NX * NY : 0)) * 3; a0 += D[o] * v; a1 += D[o + 1] * v; a2 += D[o + 2] * v; }
        const L = Math.sqrt(a0 * a0 + a1 * a1 + a2 * a2), f = code[i] === 3 ? 0 : Math.min(.17, L * .36); if (L > .002) any = true;
        P[t] = p[t] + a0 + wr[t] * f; P[t + 1] = p[t + 1] + a1 + wr[t + 1] * f * 1.15; P[t + 2] = p[t + 2] + a2 + wr[t + 2] * f;
        if (paint) { const h = wr[t] + .5, k = i * 4; C[t] = c[t]; C[t + 1] = c[t + 1]; C[t + 2] = c[t + 2]; A[k] = m[k]; A[k + 1] = m[k + 1]; A[k + 3] = m[k + 3];
          if (L > .025) { const u = Math.min(1, L * 2.6), k1 = code[i]; if (k1 === 1) { const s = h < u * .55 ? .3 + h * .25 : 1 - u * .28; C[t] *= s; C[t + 1] *= s; C[t + 2] *= s; A[k + 1] = .2 + u * .5; A[k + 3] *= 1 - u * .25; } else if (k1 === 2) { const s = .3 + h * .55; C[t] = s; C[t + 1] = s * 1.05; C[t + 2] = s * 1.1; A[k + 1] = .55; } else if (k1 === 4 && L > .07) { A[k] = 0; C[t] = C[t + 1] = C[t + 2] = .035; } } }
      }
      if (any || q.was) { g.attributes.position.needsUpdate = true; if (paint) g.attributes.color.needsUpdate = g.attributes.aM.needsUpdate = true; } q.was = any;
      if (q.gone) for (const [a, x, y, z] of q.gone) for (const i of a) { P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; }
    }
  }
  /* tuck a set of vertices away (a wheel or bumper that has come off) */
  lose(test, x, y, z) { for (const q of this.parts) { const a = []; for (let i = 0; i < q.cell.length; i++) if (test(q.p[i * 3], q.p[i * 3 + 1], q.p[i * 3 + 2], q.code[i])) a.push(i); if (a.length) (q.gone ||= []).push([a, x, y, z]); } }
  reset() { for (const q of this.parts) { q.gone = null; q.g.attributes.position.array.set(q.p); q.g.attributes.color.array.set(q.c); q.g.attributes.aM.array.set(q.m); for (const k of ['position', 'color', 'aM']) q.g.attributes[k].needsUpdate = true; q.was = false; } }
}

/* ---------- instanced scenery ---------- */
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), T = new THREE.Vector3(), CC = new THREE.Color();
export class Scenery {
  constructor(scene) { this.scene = scene; this.t = {}; }
  mesh(type, n) {
    let e = this.t[type];
    if (!e || e.cap < n) {
      if (e) { this.scene.remove(e.m); e.m.dispose(); }
      const cap = Math.max(16, Math.ceil(n * 1.4)), m = new THREE.InstancedMesh(e ? e.m.geometry : geometry(type.replace('_FAR', '')), propMat, cap);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      m.frustumCulled = false; m.castShadow = !/_FAR|TURBINE|ROTOR|TUFT|FLOWERS|FESTOON|FERRISWHEEL|SEAGRASS|ISLE|CLOUD|ASTEROID|SATELLITE|SKYDOCK|SKYHOUSE|SHELL/.test(type); m.receiveShadow = !/TUFT|FLOWERS|ROTOR|SEAGRASS/.test(type); this.scene.add(m); e = this.t[type] = { m, cap };
    }
    return e.m;
  }
  fill(list) {
    const by = {}; for (const p of list) (by[p.far ? p.type + '_FAR' : p.type] ||= []).push(p);
    for (const k in this.t) if (!by[k]) { this.t[k].m.count = 0; this.t[k].m.visible = false; }
    for (const k in by) {
      const m = this.mesh(k, by[k].length); m.count = by[k].length; m.visible = true;
      by[k].forEach((p, i) => { M.compose(T.copy(p.pos), Q.setFromEuler(E.set(0, p.rot, 0)), S.setScalar(p.sc)); m.setMatrixAt(i, M); if (p.tint) m.setColorAt(i, CC.set(p.tint)); else m.setColorAt(i, CC.set('#ffffff')); });
      m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    }
  }
}

/* ---------- particles that dissolve instead of fading: smoke, dust, snow, fire, and flying chips ---------- */
const V4 = new THREE.Vector3(), tmpV = new THREE.Vector3();
export class Bits {
  constructor(scene, geo, cap, o = {}) {
    const soft = o.dissolve ? { transparent: true, depthWrite: false } : {}, m = o.fire ? new THREE.MeshBasicMaterial({ fog: false, ...soft }) : new THREE.MeshLambertMaterial({ flatShading: !o.dissolve, emissive: '#1d2026', ...soft });
    if (o.dissolve) { m.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aK; varying float vK; varying vec3 vL; varying float vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK=aK; vL=position*1.9+instanceMatrix[3].xyz*.02; transformed*=1.+.16*sin(position.x*5.+position.y*7.+position.z*6.); { vec3 q=(modelViewMatrix*instanceMatrix*vec4(transformed,1.)).xyz; vF=abs(dot(normalize(q),normalize(mat3(modelViewMatrix)*mat3(instanceMatrix)*normalize(position)))); }');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vK; varying vec3 vL; varying float vF; float hh(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);} float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z);}')
        .replace('#include <color_fragment>', `#include <color_fragment>\nfloat dn=n3(vL*2.)*.65+n3(vL*4.6)*.35, cut=smoothstep(.1,1.,vK); float al=smoothstep(cut-.2,cut+.3,dn)*smoothstep(.12,.95,vF); diffuseColor.a=al*${o.fire ? '.72*(1.-vK*.35)' : '.62*(1.-vK*.55)'}; if(al<.01) discard; ${o.fire ? 'diffuseColor.rgb*=mix(1.,.28,smoothstep(.0,.8,vK))*(.55+dn); diffuseColor.gb*=mix(vec2(1.),vec2(.42,.1),smoothstep(.05,.7,vK)); diffuseColor.rgb*=.35+1.1*smoothstep(.3,1.,vF)*dn*1.5; ' : 'diffuseColor.rgb*=.8+.35*dn;'}`);
    }; m.customProgramCacheKey = () => 'diss' + !!o.fire; }
    this.m = new THREE.InstancedMesh(o.dissolve ? geo.clone() : geo, m, cap); if (o.dissolve) this.m.renderOrder = 4; this.k = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1); if (o.dissolve) this.m.geometry.setAttribute('aK', this.k);
    this.m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); this.m.frustumCulled = false; this.m.count = 0; this.a = []; this.cap = cap; this.o = o; scene.add(this.m);
  }
  add(p) { if (this.a.length >= this.cap) this.a.shift(); p.t = 0; p.r = rnd(6.28); this.a.push(p); }
  tick(dt, eye) {
    let n = 0; const keep = [];
    for (const p of this.a) {
      p.t += dt; if (p.t > p.life) continue; keep.push(p); if (p.t < 0) continue;
      p.vel.y -= (p.g || 0) * dt; const dr = 1 - (p.drag || 0) * dt; p.vel.multiplyScalar(Math.max(0, dr)); p.pos.addScaledVector(p.vel, dt); if (p.floor !== undefined && p.pos.y < p.floor) { p.pos.y = p.floor; p.vel.y *= -.35; p.vel.x *= .7; p.vel.z *= .7; }
      const k = p.t / p.life, near = p.grow ? Math.min(1, Math.max(0, (p.pos.distanceTo(eye) - 2.4) / 3.5)) : 1, s = p.size * near * (p.grow ? .4 + (1 - Math.pow(1 - k, 2.2)) * p.grow : this.o.dissolve ? 1 : 1 - k * k * k);
      M.compose(p.pos, Q.setFromEuler(E.set(p.r + p.t * (p.spin || 1), p.r * 2 + p.t * (p.spin || 1) * .7, 0)), S.setScalar(s)); this.m.setMatrixAt(n, M); this.m.setColorAt(n, p.col); this.k.array[n] = k; n++;
    }
    this.a = keep; this.m.count = n; this.m.instanceMatrix.needsUpdate = this.m.instanceColor.needsUpdate = this.k.needsUpdate = true;
  }
}

/* ---------- soft light glows, rebuilt every frame (values above 1 feed the bloom) ---------- */
export class Glows {
  constructor(scene, cap = 460) {
    this.cap = cap; this.n = 0; const g = this.g = new THREE.BufferGeometry(); this.p = new Float32Array(cap * 3); this.c = new Float32Array(cap * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('col', new THREE.BufferAttribute(this.c, 4)); this.u = { h: { value: 800 } };
    this.m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.u,
      vertexShader: 'attribute vec4 col; varying vec3 v; uniform float h; void main(){ v=col.rgb; vec4 p=modelViewMatrix*vec4(position,1.); p.xyz*=1.-.3/max(1.,-p.z); gl_Position=projectionMatrix*p; gl_PointSize=min(col.a*h*projectionMatrix[1][1]*.5/-p.z,h*.4); }',
      fragmentShader: 'varying vec3 v; void main(){ float d=length(gl_PointCoord-.5)*2.; float a=max(0.,1.-d); a=a*a*a*.5+smoothstep(.3,.08,d)*1.5; gl_FragColor=vec4(v*a,1.); }' }));
    this.m.frustumCulled = false; this.m.renderOrder = 5; scene.add(this.m);
  }
  add(x, y, z, size, r, g, b, k = 1) { if (this.n >= this.cap) return; const i = this.n++; this.p.set([x, y, z], i * 3); this.c.set([r * k, g * k, b * k, size], i * 4); }
  flush() { this.g.setDrawRange(0, this.n); this.g.attributes.position.needsUpdate = true; this.g.attributes.col.needsUpdate = true; this.n = 0; }
}
/* flat patches on the road: light pools, headlight beams, reflections of lamps on wet tarmac, soft contact shadows */
const SHAPE = { pool: 'float a=max(0.,1.-length(u-.5)*2.); vec3 o=c*a*a;', beam: 'vec2 q=vec2((u.x-.5)*2.,u.y); float w=mix(.22,1.,q.y); float a=smoothstep(1.,.0,abs(q.x)/w)*smoothstep(0.,.12,q.y)*pow(clamp(1.-q.y,0.,1.),1.35)*(1.+2.*smoothstep(.35,.0,q.y)); vec3 o=c*a;',
  streak: 'vec2 q=(u-.5)*2.; float a=exp(-q.x*q.x*5.)*pow(max(0.,1.-abs(q.y)),1.6); a*=.86+.14*sin(u.y*37.+sin(u.y*91.)*1.4+c.g*9.); vec3 o=c*a*smoothstep(1.,.7,abs(q.x));', shade: 'vec2 q=abs(u-.5)*2.; float a=smoothstep(1.,.25,q.x)*smoothstep(1.,.45,q.y); vec3 o=vec3(1.-a*c.r);' };
export class Pools {
  constructor(scene, cap = 60, shape = 'pool') {
    const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); this.cap = cap; this.n = 0; const sh = shape === 'shade';
    this.m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, ...(sh ? { blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor } : { blending: THREE.AdditiveBlending }), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: 'varying vec2 u; varying vec3 c; void main(){u=uv; c=instanceColor; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 u; varying vec3 c; void main(){ ${SHAPE[shape]} gl_FragColor=vec4(o,1.); }` }), cap);
    this.m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); this.m.frustumCulled = false; this.m.renderOrder = sh ? 1 : 2; scene.add(this.m);
  }
  add(pos, yaw, pitch, w, l, col, k, roll = 0) { if (this.n >= this.cap) return; M.compose(pos, Q.setFromEuler(E.set(pitch, yaw, roll, 'YXZ')), S.set(w, 1, l)); E.order = 'XYZ'; this.m.setMatrixAt(this.n, M); this.m.setColorAt(this.n++, (col.isColor ? CC.copy(col) : CC.set(col)).multiplyScalar(k)); }
  flush() { this.m.count = this.n; this.n = 0; this.m.instanceMatrix.needsUpdate = true; this.m.instanceColor.needsUpdate = true; }
}

/* ---------- streamers: sparks, wind and light trails stretched along their own motion ---------- */
const strip = new THREE.BufferGeometry(); strip.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); strip.setIndex([0, 1, 2, 0, 2, 3]);
export class Streamers {
  constructor(scene, cap = 260) {
    const g = this.g = new THREE.InstancedBufferGeometry(); g.setIndex(strip.index); g.setAttribute('position', strip.attributes.position); this.cap = cap; this.a = [];
    for (const [k, n] of [['aP', 3], ['aV', 3], ['aC', 4]]) g.setAttribute(k, this[k] = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n));
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec3 aP,aV; attribute vec4 aC; varying vec3 c; varying vec2 u; void main(){ vec3 a=(modelViewMatrix*vec4(aP,1.)).xyz, b=(modelViewMatrix*vec4(aP-aV,1.)).xyz; b.z=min(b.z,-.5); a.z=min(a.z,-.5); vec2 d=a.xy/-a.z-b.xy/-b.z; d=length(d)>1e-5?normalize(d):vec2(0.,1.); vec3 p=mix(a,b,position.y); p.xy+=vec2(-d.y,d.x)*position.x*aC.a; u=position.xy; c=aC.rgb; gl_Position=projectionMatrix*vec4(p,1.); }',
      fragmentShader: 'varying vec3 c; varying vec2 u; void main(){ float a=max(0.,1.-u.x*u.x)*max(0.,1.-u.y)*max(0.,1.-u.y); gl_FragColor=vec4(c*a,1.); }' })); this.m.frustumCulled = false; this.m.renderOrder = 6; scene.add(this.m);
  }
  add(p) { if (this.a.length >= this.cap) this.a.shift(); p.t = 0; this.a.push(p); }
  tick(dt) {
    let n = 0; this.a = this.a.filter(p => (p.t += dt) < p.life);
    for (const p of this.a) { p.v.y -= (p.g ?? 16) * dt; p.p.addScaledVector(p.v, dt); if (p.floor !== undefined && p.p.y < p.floor) { p.p.y = p.floor; p.v.y *= -.45; } const f = 1 - p.t / p.life, k = (p.k || 1) * f; this.aP.array.set([p.p.x, p.p.y, p.p.z], n * 3); const s = p.len || .045; this.aV.array.set([p.v.x * s, p.v.y * s, p.v.z * s], n * 3); this.aC.array.set([p.c.r * k, p.c.g * k, p.c.b * k, p.w || .03], n * 4); n++; }
    this.g.instanceCount = n; this.aP.needsUpdate = this.aV.needsUpdate = this.aC.needsUpdate = true;
  }
}

/* ---------- rubber left on the road ---------- */
export class Skids {
  constructor(scene, cap = 420) {
    this.cap = cap; this.i = 0; this.last = {}; const g = this.g = new THREE.BufferGeometry(); this.p = new Float32Array(cap * 18); this.k = new Float32Array(cap * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('k', new THREE.BufferAttribute(this.k, 1));
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
      vertexShader: 'attribute float k; varying float v; void main(){ v=k; vec4 p=modelViewMatrix*vec4(position,1.); v*=1.-smoothstep(60.,130.,-p.z); gl_Position=projectionMatrix*p; }', fragmentShader: 'varying float v; void main(){ gl_FragColor=vec4(vec3(1.-v),1.); }' })); this.m.frustumCulled = false; this.m.renderOrder = 0; scene.add(this.m);
  }
  mark(id, a, b, k) {   // a and b are the two edges of the tyre
    const L = this.last[id]; if (k < .03) { this.last[id] = null; return; } if (L && L.a.distanceToSquared(a) < .16) return; if (L && L.a.distanceToSquared(a) < 30) { const i = this.i++ % this.cap; let o = i * 18; for (const v of [L.a, L.b, b, L.a, b, a]) { this.p[o++] = v.x; this.p[o++] = v.y; this.p[o++] = v.z; } this.k.set([L.k, L.k, k, L.k, k, k], i * 6); this.g.attributes.position.needsUpdate = this.g.attributes.k.needsUpdate = true; } this.last[id] = { a: a.clone(), b: b.clone(), k };
  }
  clear() { this.k.fill(0); this.g.attributes.k.needsUpdate = true; this.last = {}; }
}

/* ---------- weather, moved entirely on the graphics chip: snow, rain, leaves, fireflies ---------- */
export class Weather {
  constructor(scene, n = 520) {
    const g = new THREE.InstancedBufferGeometry(); g.setIndex(strip.index); g.setAttribute('position', strip.attributes.position); const r = new Float32Array(n * 4); for (let i = 0; i < r.length; i++) r[i] = Math.random(); g.setAttribute('aR', new THREE.InstancedBufferAttribute(r, 4)); g.instanceCount = n;
    this.u = { t: { value: 0 }, eye: { value: new THREE.Vector3() }, fall: { value: new THREE.Vector3(0, -2, 0) }, rel: { value: new THREE.Vector3() }, col: { value: new THREE.Color() }, a: { value: new THREE.Vector4(1, .03, 0, .4) } };   // a = amount, size, round(0)/leaf(1)/rain(2), wobble
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: `attribute vec4 aR; uniform float t; uniform vec3 eye,fall,rel; uniform vec4 a; varying vec2 u; varying float o; varying float r;
        void main(){ vec3 B=vec3(46.,20.,46.); vec3 w=aR.xyz*B+fall*t*(.7+.6*aR.w); w.x+=sin(t*(1.+aR.w)+aR.x*40.)*a.w; w.z+=cos(t*(.8+aR.y)+aR.z*40.)*a.w; w=mod(w-eye+B*.5,B)-B*.5; w+=eye; u=position.xy; r=aR.w;
        vec3 v=(fall*(.7+.6*aR.w)-rel)*(a.z>1.5?.022:.011); float L=length(v); float s=a.y*(.6+.9*aR.w); if(L<s*2.) v=normalize(v+vec3(0.,-1e-4,0.))*s*2.;
        vec3 p0=(viewMatrix*vec4(w,1.)).xyz,p1=(viewMatrix*vec4(w-v,1.)).xyz; vec2 d=normalize(p0.xy-p1.xy+vec2(1e-5)); vec3 p=mix(p0,p1,position.y); float fl=a.z>.5&&a.z<1.5?.35+.65*abs(sin(t*6.*(.5+aR.w)+aR.x*30.)):1.; p.xy+=vec2(-d.y,d.x)*position.x*s*fl;
        o=step(aR.w*.999,a.x)*smoothstep(1.2,4.,-p.z)*(1.-smoothstep(16.,23.,-p.z)); gl_Position=o>0.?projectionMatrix*vec4(p,1.):vec4(2.,2.,2.,1.); }`,
      fragmentShader: 'uniform vec3 col; uniform vec4 a; varying vec2 u; varying float o,r; void main(){ vec2 q=vec2(u.x,u.y*2.-1.); float k=a.z>1.5?max(0.,1.-u.x*u.x)*max(0.,1.-abs(q.y))*.55:smoothstep(1.,.55,length(q)); vec3 c=col*(a.z>.5&&a.z<1.5?.7+.6*r:1.); gl_FragColor=vec4(c,k*o*(a.z>1.5?.6:.92)); }' })); this.m.frustumCulled = false; this.m.renderOrder = 7; scene.add(this.m);
  }
}

/* ---------- sky, sun, moon, stars, aurora, the sea far below, mountains, clouds ---------- */
export function makeSky(scene) {
  const u = { ...U, water: { value: new THREE.Color('#2f7fb5') }, sea: { value: new THREE.Vector2(140, 0) }, under: { value: 0 }, disc: { value: 1 }, hole: { value: 0 } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(880, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: u,
    vertexShader: 'varying vec3 p; void main(){p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 p; uniform vec3 water; uniform vec2 sea; uniform float disc,under,hole; ${SKY}
      float fb(vec2 q){ return ns(q)*.5+ns(q*2.1+4.)*.27+ns(q*4.3+9.)*.15+ns(q*8.7)*.08; }
      vec3 deep(vec3 d){ vec3 c=skyc(d); float a=atan(d.x,-d.z), up=max(0.,d.y);                                                       // under water: a bright rippling ceiling, shafts of light, blue going down
        if(d.y>.05){ vec2 q=d.xz/(d.y+.1); c+=(uSunC*.4+uTop*.45)*caus(q*5.2)*smoothstep(.08,.55,d.y)*(1.-uNight*.8); }
        float sh=smoothstep(.46,.86,ns(vec2(a*6.+uT*.05,2.))*.55+ns(vec2(a*17.-uT*.07,5.))*.45)*smoothstep(-.12,.4,d.y); c+=uSunC*sh*.34*(1.-uNight*.82); float s=max(0.,dot(d,uSun)); c+=uSunC*pow(s,8.)*.35*(1.-uNight*.7);
        return mix(c,water*.5,smoothstep(.02,-.55,d.y)); }
      vec3 space(vec3 d){ vec3 m=vec3(d.x,abs(d.y),d.z); vec3 c=mix(uTop,skyc(m),d.y>0.?1.:exp(d.y*7.)); vec2 q=d.xz/(abs(d.y)+.75)+d.y*.6; float n=fb(q*1.5+uT*.003), n2=fb(q*2.9+7.); float band=exp(-pow(dot(d,normalize(vec3(.45,.72,-.35)))*2.6,2.));   // open space: nebula, a river of stars, nothing below
        float neb=smoothstep(.42,.82,n); c+=(uMid*1.9*neb+uHor*1.1*neb*smoothstep(.4,.8,n2))*(.45+band)+vec3(.2,.17,.26)*band*n2*n2;
        for(int k=0;k<2;k++){ float z=k==0?170.:300.; vec3 g=floor(d*z); float h=fract(sin(dot(g,vec3(12.98,78.23,37.7)))*43758.5); float tw=.7+.3*sin(uT*(1.+h*3.)+h*90.); c+=step(k==0?.9962:.991-band*.012,h)*tw*(k==0?vec3(1.5,1.55,1.8):mix(vec3(.75,.8,1.),vec3(1.,.8,.7),fract(h*331.)))*(.35+1.2*fract(h*771.)); }
        float s=max(0.,dot(d,uSun)); c+=smoothstep(.9988,.9993,s)*uSunC*5.*disc+uSunC*pow(s,700.)*1.4+uSunC*pow(s,60.)*.16;
        if(hole>.01){ vec3 H=normalize(vec3(-.3,.36,-1.)), X=normalize(cross(H,vec3(0.,1.,0.))), Y=cross(X,H); float ca=dot(d,H); if(ca>.4){ vec2 u=vec2(dot(d,X),dot(d,Y))/ca; float r=length(u); mat2 R=mat2(.94,-.342,.342,.94); vec2 v=R*u; v.y/=.2; float rr=length(v), an=atan(v.y,v.x);
          float fl=ns(vec2(an*2.6-uT*.9/(rr+.2),rr*16.))*.6+ns(vec2(an*6.-uT*1.5/(rr+.2),rr*30.))*.4; float di=smoothstep(.2,.26,rr)*(1.-smoothstep(.3,.72,rr)); vec3 dc=mix(vec3(1.9,1.25,.7),vec3(.95,.14,.55),smoothstep(.24,.56,rr))*(.12+1.25*fl*fl)*di; float front=step(v.y,0.);
          vec3 b=c; b+=dc*(1.-front); b*=smoothstep(.128,.136,r); b+=vec3(2.6,1.7,1.1)*exp(-abs(r-.142)*95.)*(.7+.5*ns(vec2(atan(u.y,u.x)*5.+uT*.4,1.))); b+=vec3(1.1,.4,.9)*exp(-max(0.,r-.14)*7.)*.3*smoothstep(.13,.15,r); b+=dc*front*.9; c=mix(c,b,hole); } }
        return c; }
      void main(){ vec3 d=normalize(p); if(uSea>.5){ gl_FragColor=vec4(deep(d),1.); return; } if(uStar>.5){ gl_FragColor=vec4(space(d),1.); return; }
      vec3 c=skyc(d); float s=max(0.,dot(d,uSun)); float y=max(0.,d.y);
      if(d.y>.02){ vec2 q=d.xz/(d.y+.16); float n=fb(q*vec2(.9,1.6)+uT*.006); float n2=fb(q*vec2(.9,1.6)+uSun.xz*.12+uT*.006); float k=smoothstep(.5,.78,n)*smoothstep(.02,.2,d.y);     // high thin cloud, lit on the sun side
        vec3 cc=mix(uHor*1.05,uSunC*.42+uHor*.6,clamp(.5+(n-n2)*4.,0.,1.)); c=mix(c,cc,k*mix(.62,.2,uNight)); }
      float md=smoothstep(mix(.9989,.99775,uNight),mix(.99925,.9983,uNight),s); vec3 mo=vec3(1.7,1.8,2.1)*(.75+.35*ns(d.xz*90.)); c+=md*mix(uSunC*6.*disc,mo,uNight)+uSunC*pow(s,900.)*mix(1.6,.4,uNight);
      if(uNight>.15&&d.y>0.){ vec3 g=floor(d*120.); float h=fract(sin(dot(g,vec3(12.98,78.23,37.7)))*43758.5); float tw=.6+.4*sin(uT*(1.+h*4.)+h*90.); c+=step(.9955,h)*smoothstep(.04,.35,y)*max(0.,uNight*1.3-.3)*tw*vec3(1.5,1.6,1.9)*(.35+1.1*fract(h*771.));
        float a=atan(d.x,-d.z); float w=ns(vec2(a*2.2+uT*.03,uT*.05))*.16+.2; float cu=ns(vec2(a*16.+uT*.12,1.))*.55+ns(vec2(a*41.-uT*.2,3.))*.45; float au=smoothstep(w-.015,w+.02,d.y)*exp(-(d.y-w)*6.5)*cu*cu; c+=au*smoothstep(.62,1.,uNight)*mix(vec3(.1,1.25,.7),vec3(.6,.25,1.3),smoothstep(w,w+.34,d.y))*1.05*smoothstep(1.9,.2,abs(a)); }
      if(d.y<0.){ float e=max(-d.y,.0008); vec2 q=d.xz/e*sea.x; float D=sea.x/e; q.y+=sea.y; vec3 hz=skyc(normalize(vec3(d.x,.004,d.z))); float az=dot(normalize(d.xz),normalize(uSun.xz));
        float w1=ns(q*vec2(.012,.05)+uT*.12), w2=ns(q*vec2(.05,.2)-uT*.3); float fr=pow(1.-min(1.,e),6.); float fine=1.-smoothstep(500.,2600.,D);
        vec3 se=mix(water,skyc(normalize(vec3(d.x,e*.7+.05,d.z))),.3+.45*fr); se*=.86+.2*w1+.12*(w2-.5)*fine; float gl=pow(max(0.,az),mix(26.,9.,uNight)); float rip=smoothstep(.52,.8,w2*.6+w1*.5); se+=uSunC*gl*(.12+1.5*rip*rip)*(1.-uNight*.35)*(.4+.6*fr);
        se=mix(se,se+vec3(.9,.95,1.)*.25*(1.-uNight*.8),step(.9,w2*w1*1.6)*fine);
        if(uNight>.5){ float A=atan(d.x,-d.z); float st=ns(vec2(A*210.,3.))*ns(vec2(A*520.,9.)+uT*.2); vec3 cc=mix(vec3(1.,.62,.3),mix(vec3(1.,.25,.6),vec3(.25,.8,1.),step(.5,ns(vec2(A*60.,5.)))),step(.45,ns(vec2(A*90.,1.)))); se+=cc*st*(.55+.6*w2)*(uNight-.5)*2.4*smoothstep(.0,.05,e)*exp(-e*9.)*smoothstep(1.1,.3,abs(A)); }
        vec2 cq=q*.0042; float cn=fb(cq+uT*.004), cn2=fb(cq+normalize(uSun.xz)*.16+uT*.004); vec3 cl=mix(uMid*.72+uHor*.16,uHor*.72+uSunC*.4,clamp(.42+(cn-cn2)*5.+cn*.35,0.,1.));                               // a sea of cloud below the summit
        se=mix(se,cl,under); float f=1.-exp(-max(0.,D-300.)*mix(.00034,.0005,under)); c=mix(se,hz,min(1.,f)); }
      gl_FragColor=vec4(c,1.); }` }));
  dome.renderOrder = -10; dome.frustumCulled = false; scene.add(dome);
  const cg = new THREE.IcosahedronGeometry(1, 2), cp = cg.attributes.position; for (let i = 0; i < cp.count; i++) { const y = cp.getY(i); if (y < -.22) cp.setY(i, -.22 + (y + .22) * .12); }
  const NC = 22, NB = 11, cl = new THREE.InstancedMesh(cg, new THREE.ShaderMaterial({ uniforms: { ...U, glow: { value: new THREE.Color() } }, vertexShader: 'varying vec3 n,w; varying float h; void main(){ n=normalize(mat3(instanceMatrix)*normal); vec4 q=modelMatrix*instanceMatrix*vec4(position,1.); h=position.y; w=q.xyz-cameraPosition; gl_Position=projectionMatrix*viewMatrix*q; }',
    fragmentShader: `varying vec3 n,w; varying float h; ${SKY} void main(){ vec3 d=normalize(w),N=normalize(mix(normalize(cross(dFdx(w),dFdy(w))),normalize(n),.55)); float l=dot(N,uSun)*.5+.5; float s=max(0.,dot(d,uSun)); vec3 sh=mix(uMid*.8,uHor*.8,.45), hi=mix(vec3(1.02),uHor,.25)*.5+uSunC*.42; vec3 c=mix(sh,hi,smoothstep(.3,.95,l*.8+h*.22)); c+=uSunC*pow(s,9.)*.3; c*=mix(1.,.34,uNight); vec3 a=skyc(d); gl_FragColor=vec4(mix(c,a,.2+.38*(1.-smoothstep(.08,.34,d.y))),1.); }` }), NC * NB);
  for (let i = 0; i < NC * NB; i++) { const k = i / NB | 0, j = i % NB, a = k * 2.399 + hash(k) * .5, R = 860 + hash(k + 9) * 330, B = 30 + hash(k + 2) * 34, u = j / (NB - 1) * 2 - 1, o = u * B * 3.1 * (.85 + hash(i) * .3), s = B * (1.05 - u * u * .72) * (.68 + hash(i * 3) * .5), dz = (hash(i * 5) - .5) * B * 1.5; M.compose(T.set(Math.sin(a) * (R + dz) + Math.cos(a) * o, 250 + hash(k + 4) * 240 + s * .12, Math.cos(a) * (R + dz) - Math.sin(a) * o), Q.setFromAxisAngle(V4.set(0, 1, 0), i), S.set(s * 1.1, s * (.8 + hash(i * 7) * .4), s)); cl.setMatrixAt(i, M); }
  cl.frustumCulled = false; cl.renderOrder = -5; scene.add(cl);
  return { u, dome, clouds: cl };
}
const clamp01 = x => Math.min(1, Math.max(0, x));

/* ---------- bubbles: clear, with a bright rim, wobbling as they rise ---------- */
export class Bubbles {
  constructor(scene, cap = 520) {
    this.cap = cap; this.a = []; const g = this.g = new THREE.BufferGeometry(); this.p = new Float32Array(cap * 3); this.k = new Float32Array(cap * 3); this.u = { h: { value: 800 }, col: { value: new THREE.Color('#e6fdff') } };
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('k', new THREE.BufferAttribute(this.k, 3));
    this.m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u,
      vertexShader: 'attribute vec3 k; varying vec2 v; uniform float h; void main(){ v=k.yz; vec4 p=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*p; gl_PointSize=min(k.x*h*projectionMatrix[1][1]*.5/max(.3,-p.z),h*.12); }',
      fragmentShader: 'varying vec2 v; uniform vec3 col; void main(){ vec2 q=gl_PointCoord*2.-1.; float d=length(q); if(d>1.) discard; float rim=smoothstep(.55,.93,d)*(1.-smoothstep(.93,1.,d)); float hi=smoothstep(.3,.12,length(q-vec2(-.36,-.38)))+.45*smoothstep(.2,.05,length(q-vec2(.4,.42))); float a=(rim*.7+hi*.95+.1)*v.x; gl_FragColor=vec4(col*(1.+hi*.5),a); }' }));
    this.m.frustumCulled = false; this.m.renderOrder = 5; scene.add(this.m);
  }
  add(pos, vel, size, life, rise = 1.6) { if (this.a.length >= this.cap) this.a.shift(); this.a.push({ pos, vel, size, life, rise, t: 0, w: Math.random() * 6.28, f: 3 + Math.random() * 4 }); }
  tick(dt) {
    let n = 0; this.a = this.a.filter(p => (p.t += dt) < p.life);
    for (const p of this.a) { const k = p.t / p.life; p.vel.multiplyScalar(Math.max(0, 1 - 2.2 * dt)); p.vel.y += p.rise * 2.2 * dt; p.pos.addScaledVector(p.vel, dt); const w = Math.sin(p.w + p.t * p.f) * .06; this.p[n * 3] = p.pos.x + w; this.p[n * 3 + 1] = p.pos.y; this.p[n * 3 + 2] = p.pos.z + w; this.k[n * 3] = p.size * 2 * Math.min(1, .35 + k * 4); this.k[n * 3 + 1] = Math.min(1, (1 - k) * 3); n++; }
    this.g.setDrawRange(0, n); this.m.visible = n > 0; this.g.attributes.position.needsUpdate = this.g.attributes.k.needsUpdate = true;
  }
}
/* ---------- the ways through: a sheet of sea to dive into, and curtains of light in the gates ---------- */
export function seaSheet() {
  const g = new THREE.PlaneGeometry(1500, 900, 1, 1); g.rotateX(-Math.PI / 2); g.translate(0, 0, -390); const u = { ...U, water: { value: new THREE.Color('#141c52') } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, uniforms: u, vertexShader: 'varying vec3 w,o; void main(){ o=position; vec4 q=modelMatrix*vec4(position,1.); w=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }',
    fragmentShader: `varying vec3 w,o; uniform vec3 water; ${SKY} void main(){ vec3 v=w-cameraPosition; float D=length(v); vec3 d=v/D; float fn=1.-smoothstep(60.,420.,D); vec2 q=w.xz; vec3 n=normalize(vec3((ns(q*.35+uT*.9)-.5)*.5+(ns(q*1.3-uT*1.3)-.5)*.35*fn,1.,(ns(q*.31-uT*.7+4.)-.5)*.5+(ns(q*1.1+uT*1.1+7.)-.5)*.35*fn));
      vec3 r=reflect(d,n); r.y=abs(r.y); float F=.04+.96*pow(1.-max(0.,dot(-d,n)),4.); vec3 c=mix(water*1.25+vec3(.0,.10,.13),skyc(r),F*.85); c+=uSunC*pow(max(0.,dot(r,uSun)),90.)*2.2; c+=vec3(.05,.42,.5)*caus(q*.16)*.8*fn;
      float e=length(vec2(max(0.,abs(o.x)-12.)*.35,max(0.,-o.z-2.)*.16)); float foam=smoothstep(.62,.9,ns(q*.8+uT*.4)*.55+ns(q*2.3-uT*.6)*.45+.32*exp(-e*1.1)); c=mix(c,vec3(.86,.97,1.)*(.75+.25*(1.-uNight)),foam*exp(-e*.42)*.9);
      vec3 hz=skyc(normalize(vec3(d.x,.01,d.z))); c=mix(c,hz,1.-exp(-max(0.,D-120.)*.0032)); float a=1.-smoothstep(470.,560.,D); gl_FragColor=vec4(c,a); }` }));
  m.frustumCulled = false; m.renderOrder = 1; m.visible = false; m.u = u; return m;
}
const CURTAIN = [`vec3 c=vec3(0.); a=0.;`,
  `float b=0.; for(int k=0;k<4;k++){ float z=5.+float(k)*4.; vec2 q=vec2(u.x*z*1.7+float(k)*3.7,u.y*z-uT*(2.2+float(k)*.7)); vec2 i=floor(q),f=fract(q)-.5; float h=h2(i); f-=vec2(h-.5,fract(h*7.3)-.5)*.5; float r=.1+.28*fract(h*13.); b+=smoothstep(r,r*.55,length(f))*.4+smoothstep(.06,.0,abs(length(f)-r))*.8; }
   float fl=ns(vec2(u.x*9.,u.y*3.-uT*2.4))*.6+ns(vec2(u.x*21.,u.y*7.-uT*4.))*.4; vec3 c=mix(vec3(.12,.75,1.),vec3(.9,1.,1.),smoothstep(.2,.9,fl*.8+u.y*.5))*(1.+b*1.3); a=.62+.38*fl;`,
  `vec2 q=(u-.5)*vec2(3.,1.7); float r=length(q),an=atan(q.y,q.x); float w=ns(vec2(an*2.+log(r+.02)*3.+uT*.5,r*3.-uT*.5))*.6+ns(vec2(an*5.-log(r+.02)*4.-uT*.8,r*7.-uT))*.4; vec3 c=mix(vec3(.05,.03,.2),vec3(.55,.3,1.),smoothstep(.35,.85,w)); c+=step(.986,h2(floor(u*vec2(220.,90.))))*vec3(1.8); c+=vec3(.9,.8,1.)*exp(-r*3.2)*1.4; a=.9;`,
  `vec2 q=(u-.5)*2.; float r=length(q),an=atan(q.y,q.x); float t=1./(r+.12); float w=ns(vec2(an*3.+t*1.6-uT*1.4,t*2.-uT*2.2))*.6+ns(vec2(an*8.-t*1.2+uT*1.1,t*4.-uT*3.4))*.4; vec3 c=mix(vec3(.1,.02,.35),vec3(.75,.35,1.),smoothstep(.3,.75,w)); c=mix(c,vec3(.3,.9,1.),smoothstep(.6,.9,w)); c+=vec3(.75,1.,.7)*smoothstep(.5,.0,r)*1.9; a=smoothstep(1.,.93,r);`];
export function curtain(kind, w, h, edge = true) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, fade: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 u; uniform float fade; ${SKY} void main(){ float a=1.; ${CURTAIN[kind]} ${edge ? 'a*=smoothstep(0.,.07,u.x)*smoothstep(1.,.93,u.x)*smoothstep(1.,.86,u.y);' : ''} gl_FragColor=vec4(c,a*fade); }` })); m.renderOrder = 3; return m;
}

/* ---------- road signs, drawn on canvas ---------- */
const texCache = {};
function tex(key, w, h, draw) {
  if (texCache[key]) return texCache[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return texCache[key] = t;
}
const FONT = '900 {}px Overpass, "Arial Black", sans-serif', font = n => FONT.replace('{}', n);
const RED = '#d8232a', INK = '#15171b', PLATE = '#fbfaf5';
function triangle(x, sym) {
  const T = (r, col) => { x.fillStyle = col; x.strokeStyle = col; x.lineJoin = 'round'; x.lineWidth = r; x.beginPath(); x.moveTo(128, 34); x.lineTo(234, 214); x.lineTo(22, 214); x.closePath(); x.stroke(); x.fill(); };
  T(40, '#fff'); T(32, RED); x.fillStyle = PLATE; x.beginPath(); x.moveTo(128, 62); x.lineTo(208, 200); x.lineTo(48, 200); x.closePath(); x.fill();
  x.fillStyle = x.strokeStyle = INK; x.lineWidth = 15; x.lineCap = 'butt'; sym(x);
}
const SYM = {
  hill: x => { x.beginPath(); x.moveTo(74, 146); x.lineTo(188, 196); x.lineTo(74, 196); x.fill(); x.font = font(34); x.textAlign = 'center'; x.fillText('25%', 146, 146); },
  bendR: x => { x.beginPath(); x.moveTo(110, 196); x.lineTo(110, 160); x.quadraticCurveTo(110, 130, 140, 130); x.lineTo(146, 130); x.stroke(); x.beginPath(); x.moveTo(144, 108); x.lineTo(174, 130); x.lineTo(144, 152); x.fill(); },
  bendL: x => { x.save(); x.translate(256, 0); x.scale(-1, 1); SYM.bendR(x); x.restore(); },
  lights: x => { ['#e02020', '#ffab1a', '#1fae5c'].forEach((c, i) => { x.fillStyle = c; x.beginPath(); x.arc(128, 114 + i * 32, 13.5, 0, 7); x.fill(); }); },
  works: x => { x.beginPath(); x.arc(118, 108, 11, 0, 7); x.fill(); x.lineWidth = 13; x.beginPath(); x.moveTo(114, 124); x.lineTo(104, 156); x.lineTo(82, 194); x.moveTo(104, 156); x.lineTo(122, 194); x.moveTo(112, 130); x.lineTo(144, 158); x.stroke(); x.lineWidth = 7; x.beginPath(); x.moveTo(126, 128); x.lineTo(160, 184); x.stroke(); x.beginPath(); x.moveTo(140, 196); x.lineTo(190, 196); x.lineTo(168, 170); x.fill(); },
  rocks: x => { x.beginPath(); x.moveTo(64, 196); x.lineTo(64, 170); x.lineTo(90, 120); x.lineTo(104, 160); x.lineTo(122, 196); x.fill(); for (const [a, b, r] of [[128, 136, 10], [146, 164, 12], [168, 186, 10], [122, 164, 7]]) { x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); } }
};
const roundRect = (x, a, b, w, h, r) => { x.beginPath(); x.roundRect(a, b, w, h, r); };
export function signFace(kind, text) {
  if (SYM[kind]) return plane(1.25, 1.25, tex(kind, 256, 256, x => triangle(x, SYM[kind])));
  if (kind === 'plate') return plane(3.6, 1.15, tex('p' + text, 512, 164, (x, w, h) => { x.fillStyle = PLATE; roundRect(x, 4, 4, w - 8, h - 8, 22); x.fill(); x.strokeStyle = INK; x.lineWidth = 8; roundRect(x, 14, 14, w - 28, h - 28, 15); x.stroke(); x.fillStyle = INK; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = font(text.length > 10 ? 58 : 74); x.fillText(text, w / 2, h / 2 + 7, w - 60); }));
  if (kind === 'arrow') return plane(2.1, 1.15, tex('arrow' + text, 256, 140, (x, w, h) => { x.fillStyle = INK; x.fillRect(0, 0, w, h); x.fillStyle = '#ffb52a'; if (text === 'R') { x.translate(w, 0); x.scale(-1, 1); } for (let i = 0; i < 12; i++) dot(x, 70 + i * 14.5, 70); for (let i = 1; i < 5; i++) for (const s of [-1, 1]) dot(x, 48 + i * 14, 70 + s * i * 13); dot(x, 48, 70); }), true);
  if (kind === 'ad') return plane(5.1, 2.7, tex('ad' + text, 512, 272, (x, w, h) => { const [a, b, bg, fg] = ADS[+text]; x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.textAlign = 'center'; x.font = font(84); x.fillText(a, w / 2, 130, w - 40); x.font = font(40); x.fillText(b, w / 2, 200, w - 40); x.fillRect(60, 222, w - 120, 8); }), true);
  if (kind === 'arch') return plane(12, 1.25, tex('arch', 1024, 108, (x, w, h) => { x.fillStyle = PLATE; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = font(92); x.fillText('KEEP IN LOW GEAR', w / 2, h / 2 + 8, w); }));
  if (kind === 'gate') return plane(13.5, .95, tex('gate' + text, 1024, 72, (x, w, h) => { x.fillStyle = PLATE; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = font(64); x.fillText(text, w / 2, h / 2 + 5, w); }), true);
}
export const ADS = [['BAGELS', 'open till the sea', '#ff4f6d', '#fff6e0'], ['SLOW DOWN', 'said no one here', '#1b2a78', '#7cf5ff'], ['BIG FISH', 'fresh, two miles down', '#0b7f86', '#ffe98a'], ['TYRES', 'you will need some', '#ffc928', '#1b1c20']];
const dot = (x, a, b) => { x.beginPath(); x.arc(a, b, 5.6, 0, 7); x.fill(); };
const QUADS = {};
function plane(w, h, map, bright) {
  const m = map.userData.face ||= bright ? new THREE.MeshBasicMaterial({ map }) : new THREE.MeshLambertMaterial({ map, transparent: true, alphaTest: .4, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: .28 });
  return new THREE.Mesh(QUADS[w + ',' + h] ||= new THREE.PlaneGeometry(w, h), m);
}
