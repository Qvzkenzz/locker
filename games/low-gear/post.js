// The final picture: HDR scene -> bloom -> sun rays -> one composite pass (speed blur, shockwave, colour grade, tone map, vignette).
import * as THREE from 'three';
const VS = 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }';
const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(tri); quad.frustumCulled = false; const quadScene = new THREE.Scene(); quadScene.add(quad);
const pass = (fs, u, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'precision highp float; varying vec2 v;\n' + fs, uniforms: Object.fromEntries(Object.entries(u).map(([k, value]) => [k, { value }])), depthTest: false, depthWrite: false, ...o });

export class Post {
  constructor(renderer) {
    this.r = renderer; this.quality = 2; this.mips = [];
    this.bright = pass('uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.); vec3 s=clamp(texture2D(t,v+o*px).rgb,vec3(0.),vec3(24.)); c+=s/(1.+max(s.r,max(s.g,s.b))*.12); } c*=.25; float l=max(c.r,max(c.g,c.b)); float k=clamp(l-.82,0.,.6); k=max(k*k/1.2,l-1.15)/max(l,1e-4); gl_FragColor=vec4(c*max(k,0.),1.); }', { t: null, px: new THREE.Vector2() });
    this.down = pass('uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=texture2D(t,v).rgb*4.; c+=texture2D(t,v+px*vec2(1.,1.)).rgb+texture2D(t,v+px*vec2(-1.,1.)).rgb+texture2D(t,v+px*vec2(1.,-1.)).rgb+texture2D(t,v-px).rgb; gl_FragColor=vec4(c*.125,1.); }', { t: null, px: new THREE.Vector2() });
    this.up = pass('uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c=vec3(0.); c+=texture2D(t,v+px*vec2(-1.,0.)*2.).rgb+texture2D(t,v+px*vec2(1.,0.)*2.).rgb+texture2D(t,v+px*vec2(0.,1.)*2.).rgb+texture2D(t,v-px*vec2(0.,1.)*2.).rgb; c+=2.*(texture2D(t,v+px).rgb+texture2D(t,v-px).rgb+texture2D(t,v+px*vec2(1.,-1.)).rgb+texture2D(t,v+px*vec2(-1.,1.)).rgb); gl_FragColor=vec4(c/12.*k,1.); }', { t: null, px: new THREE.Vector2(), k: 1 }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.rays = pass('uniform sampler2D t; uniform vec2 sun; void main(){ vec2 d=(sun-v)/18.; vec2 p=v+d*fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5); vec3 c=vec3(0.); float w=1.; for(int i=0;i<18;i++){ c+=min(texture2D(t,p).rgb,vec3(3.))*w; w*=.93; p+=d; } gl_FragColor=vec4(c/11.,1.); }', { t: null, sun: new THREE.Vector2() });
    const u = this.u = { t: null, b: null, y: null, res: new THREE.Vector2(1, 1), time: 0, bloom: .85, ray: 0, blur: 0, ca: 0, vig: .32, hurt: 0, flash: 0, speed: 0, shock: new THREE.Vector4(.5, .5, 9, 0), sh: new THREE.Color('#ffffff'), hi: new THREE.Color('#ffffff'), sat: 1.1, con: 1.06, expo: 1, focus: new THREE.Vector2(.5, .5) };
    this.comp = pass(`uniform sampler2D t,b,y; uniform vec2 res,focus; uniform float time,bloom,ray,blur,ca,vig,hurt,flash,speed,sat,con,expo; uniform vec4 shock; uniform vec3 sh,hi;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      vec3 neutral(vec3 c){ float x=min(c.r,min(c.g,c.b)); float o=x<.08?x-6.25*x*x:.04; c-=o; float p=max(c.r,max(c.g,c.b)); if(p<.76) return c; float d=.24; float n=1.-d*d/(p+d-.76); c*=n/p; float g=1.-1./(.15*(p-n)+1.); return mix(c,vec3(n),g); }
      void main(){
        vec2 a=vec2(res.x/res.y,1.), uv=v;
        vec2 q=(v-shock.xy)*a; float sd=length(q); float w=(sd-shock.z)/.07; float wave=exp(-w*w)*shock.w; uv-=normalize(q+1e-5)/a*wave*.045;   // shockwave bends the picture
        vec2 f=uv-focus; float e=dot(f*a,f*a); vec3 c;
        float ab=(ca+wave*.25)*e*.012+ca*.0006;
        if(blur>.004){ c=vec3(0.); float j=h(gl_FragCoord.xy)*.16; for(int i=0;i<6;i++){ float k=1.-blur*smoothstep(.09,.6,e)*(float(i)/6.+j)*.085; c+=texture2D(t,focus+f*k).rgb; } c/=6.; }
        else c=texture2D(t,uv).rgb;
        if(ab>.0002){ c.r=texture2D(t,uv+f*ab*2.).r; c.b=texture2D(t,uv-f*ab*2.).b; }
        c+=texture2D(b,uv).rgb*bloom+texture2D(y,uv).rgb*ray;
        if(speed>.01){ float an=atan(f.y*1.,f.x*a.x); float s=h(vec2(floor(an*110.),floor(time*21.))); float r=length(f*a); c+=vec3(.9,.95,1.)*step(1.-speed*.1,s)*smoothstep(.5,1.,r)*.13*speed; }
        c=clamp(c,vec3(0.),vec3(60.))*expo; c+=flash; c=neutral(max(c,0.));
        c=pow(c,vec3(1./2.2));                                                                    // grade in display space
        float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,sat); c=mix(c,c*c*(3.-2.*c),(con-1.)*2.2); c*=mix(sh,hi,smoothstep(.12,.8,l));
        float vg=smoothstep(.35,1.25,length((v-.5)*vec2(1.25,1.15)*1.25)); c*=1.-vg*vig; c=mix(c,vec3(.75,.04,.03),hurt*smoothstep(.5,1.2,length((v-.5)*1.6)));
        c+=(h(gl_FragCoord.xy+time)-.5)/200.; gl_FragColor=vec4(c,1.); }`, u);
  }
  size(w, h, pr, q) {
    this.quality = q; const W = Math.max(2, Math.round(w * pr)), H = Math.max(2, Math.round(h * pr)); this.dispose();
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.main = new THREE.WebGLRenderTarget(W, H, { ...o, samples: q > 0 ? 4 : 0 }); let a = W, b = H; const n = q > 1 ? 6 : q > 0 ? 5 : 3;
    for (let i = 0; i < n; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); if (q < 1 && !i) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); } this.mips.push(new THREE.WebGLRenderTarget(a, b, { ...o, depthBuffer: false })); }
    this.ray = new THREE.WebGLRenderTarget(Math.max(2, W >> 2), Math.max(2, H >> 2), { ...o, depthBuffer: false }); this.comp.uniforms.res.value.set(W, H);
  }
  dispose() { this.main && this.main.dispose(); this.ray && this.ray.dispose(); this.mips.forEach(m => m.dispose()); this.mips = []; }
  go(mat, to) { quad.material = mat; this.r.setRenderTarget(to); this.r.render(quadScene, quadCam); }
  render(scene, camera) {
    const r = this.r, U = this.comp.uniforms, m = this.mips; r.setRenderTarget(this.main); r.render(scene, camera); this.calls = r.info.render.calls; this.tris = r.info.render.triangles;
    const ac = r.autoClear; let u = this.bright.uniforms; u.t.value = this.main.texture; u.px.value.set(.5 / m[0].width, .5 / m[0].height); this.go(this.bright, m[0]);
    for (let i = 1; i < m.length; i++) { u = this.down.uniforms; u.t.value = m[i - 1].texture; u.px.value.set(1 / m[i - 1].width, 1 / m[i - 1].height); this.go(this.down, m[i]); }
    if (U.ray.value > .01 && this.quality > 0) { this.rays.uniforms.t.value = m[1].texture; this.go(this.rays, this.ray); }
    r.autoClear = false; for (let i = m.length - 1; i > 0; i--) { u = this.up.uniforms; u.t.value = m[i].texture; u.px.value.set(.5 / m[i].width, .5 / m[i].height); u.k.value = .82; this.go(this.up, m[i - 1]); } r.autoClear = ac;
    U.t.value = this.main.texture; U.b.value = m[0].texture; U.y.value = this.ray.texture; if (this.quality < 1) U.ray.value = 0; this.go(this.comp, null);
  }
}
