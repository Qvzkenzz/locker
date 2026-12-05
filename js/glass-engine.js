/* Liquid Glass engine (from the liquid-glass-ui skill, v3), adapted for Locker.
   One WebGL pass refracts a background texture through rounded glass shapes. Works in Chrome, Safari (iOS) and Firefox.
   Changes from the skill's engine:
   - 4 layers instead of 2: 0 = cards, 1 = buttons on cards, 2 = bars, 3 = selection lenses on bars.
     Shapes must be passed sorted by layer; each layer only loops over its own shapes (fast).
   - uClip: layers 0 and 1 (scrolling content) fade out over 12px above/below the bars, matching the DOM mask.
   - resize(maxDpr) so the page can lower resolution on slow devices.
   - opts.off shifts the background texture (the page's dot lattice scrolls with the page).
   - Glass(cv,n,{alpha:true}) draws only the glass and its shadow on a transparent canvas,
     so a small canvas can sit inside a floating bar (the nav) without covering the page.
   - Glass(cv,n,{alpha:true,over:true}) draws the glass as a see-through film (tint, rim light, highlights,
     the moving lens) over real page content, which CSS blurs and bends underneath. No background needed.
   Shape fields: {x,y,w,h,r, layer:0-3, frost:px, mag:>=1, tint:[r,g,b,a], lens:0..1, thick:~1}
*/
const LG=(()=>{
const reduce=typeof matchMedia!=='undefined'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t;

const FS=N=>`precision highp float;
#define MAXN ${N}
uniform sampler2D uBg,uBlur;uniform vec2 uRes,uBgSize,uLight,uShadow,uClip,uOff;uniform float uAlpha,uOver;uniform vec3 uTouch,uR;
uniform float uDpr,uK,uTouchR;uniform int uN;
uniform vec4 uS[MAXN];uniform vec4 uP[MAXN];uniform vec4 uT[MAXN];uniform vec4 uE[MAXN];
float sdBox(vec2 p,vec2 b,float r){r=min(r,min(b.x,b.y));vec2 q=abs(p)-b+r;vec2 m=max(q,0.);
 float l=r>=min(b.x,b.y)-.01?length(m):pow(pow(m.x,2.6)+pow(m.y,2.6),1./2.6);return l+min(max(q.x,q.y),0.)-r;}
void rng(float L,out int a,out int b){
 if(L<.5){a=0;b=int(uR.x);}else if(L<1.5){a=int(uR.x);b=int(uR.y);}else if(L<2.5){a=int(uR.y);b=int(uR.z);}else{a=int(uR.z);b=uN;}}
float field(vec2 p,float L){int a,b;rng(L,a,b);float d=1e5;
 for(int i=0;i<MAXN;i++){if(i>=b)break;if(i<a||uE[i].x<.003)continue;
 vec2 q=p-uS[i].xy,bb=uS[i].zw;float di=(abs(q.x)>bb.x+60.||abs(q.y)>bb.y+60.)?length(max(abs(q)-bb,0.)):sdBox(q,bb,uP[i].x);
 float h=clamp(.5+.5*(d-di)/uK,0.,1.);d=mix(d,di,h)-uK*h*(1.-h);}return d;}
vec3 bgAt(vec2 p){return texture2D(uBg,clamp((p+uOff)/uBgSize,0.,1.)).rgb;}
vec3 bgB(vec2 p){return texture2D(uBlur,clamp((p+uOff)/uBgSize,0.,1.)).rgb;}
vec3 blur(vec2 p,float r){vec3 c=vec3(0.);float w=0.;
 if(r>9.){for(int i=0;i<12;i++){float f=float(i),rr=sqrt((f+.5)/12.)*r*.6,a=f*2.39996,wi=exp(-1.2*rr*rr/(r*r*.36));c+=bgB(p+vec2(cos(a),sin(a))*rr)*wi;w+=wi;}return c/w;}
 for(int i=0;i<16;i++){float f=float(i),rr=sqrt((f+.5)/16.)*r,a=f*2.39996,wi=exp(-1.6*rr*rr/(r*r));
 c+=bgAt(p+vec2(cos(a),sin(a))*rr)*wi;w+=wi;}return c/w;}
vec4 glass(vec2 p,float L){
 float d=field(p,L);if(d>.5)return vec4(0.);
 int a,b;rng(L,a,b);
 float ws=0.;vec4 P=vec4(0.),T=vec4(0.),E=vec4(0.);vec2 C=vec2(0.);
 for(int i=0;i<MAXN;i++){if(i>=b)break;if(i<a||uE[i].x<.003)continue;
  vec2 q=p-uS[i].xy;float di=sdBox(q,uS[i].zw,uP[i].x);float w=exp(-max(di,0.)*.15)+1e-6;
  P+=uP[i]*w;T+=uT[i]*w;E+=uE[i]*w;C+=uS[i].xy*w;ws+=w;}
 P/=ws;T/=ws;E/=ws;C/=ws;float s=E.x;
 float bev=min(P.x*.9+4.,26.),t=clamp(-d/bev,0.,1.),u=1.-t;
 vec2 n=vec2(0.);if(u>0.){vec2 e=vec2(1.,0.);n=normalize(vec2(field(p+e,L)-field(p-e,L),field(p+e.yx,L)-field(p-e.yx,L))+1e-6);}
 float slope=u/sqrt(max(1.-u*u,.04));
 float bend=min(slope,5.)*bev*.3*s*max(E.y,.2);
 vec2 q=C+(p-C)/(1.+(P.z-1.)*s)-n*bend;
 vec3 col;float fr=P.y*s;
 if(fr>.6)col=blur(q,fr);
 else{vec2 ca=n*bend*.07;col=vec3(bgAt(q-ca).r,bgAt(q).g,bgAt(q+ca).b);}
 float lu=dot(col,vec3(.299,.587,.114));col=mix(vec3(lu),col,1.+.18*s);
 col=mix(col*1.03+.01,T.rgb,T.a*s);
 float fres=pow(u,3.)*.28*s*(1.-.7*smoothstep(.6,.95,T.a));
 if(fres>.004)col=mix(col,blur(p+n*bev*1.4,7.)*1.2+.04,fres);
 vec3 N=normalize(vec3(n*min(slope,6.)*.55,1.)),Ld=normalize(vec3(uLight,.75));
 float spec=pow(max(dot(N,Ld),0.),28.)*(1.-T.a*.4);
 float nl=dot(n,uLight),rim=1.-smoothstep(0.,1.6,-d);
 col+=s*(spec*.55+rim*(.10+.45*max(nl,0.)+.22*max(-nl,0.)));
 col*=1.-s*.10*u*u*max(-nl,0.);
 vec2 tv=p-uTouch.xy;col+=uTouch.z*exp(-dot(tv,tv)/(uTouchR*uTouchR))*vec3(.24,.24,.28)*(.55+.45*u)*s;
 return vec4(col,clamp(-d*uDpr+.5,0.,1.)*clamp(s*6.,0.,1.));}
/* overlay mode: only the glass itself (tint, rim light, highlights), premultiplied,
   for a canvas that sits over real page content which the browser blurs and bends underneath */
vec4 film(vec2 p,float L){
 float d=field(p,L);if(d>.5)return vec4(0.);
 int a,b;rng(L,a,b);
 float ws=0.;vec4 P=vec4(0.),T=vec4(0.),E=vec4(0.);
 for(int i=0;i<MAXN;i++){if(i>=b)break;if(i<a||uE[i].x<.003)continue;
  vec2 q=p-uS[i].xy;float di=sdBox(q,uS[i].zw,uP[i].x);float w=exp(-max(di,0.)*.15)+1e-6;
  P+=uP[i]*w;T+=uT[i]*w;E+=uE[i]*w;ws+=w;}
 P/=ws;T/=ws;E/=ws;float s=E.x;
 float bev=min(P.x*.9+4.,22.)*max(E.y,.6),u=1.-clamp(-d/bev,0.,1.);
 vec2 n=vec2(0.);if(u>0.){vec2 e=vec2(1.,0.);n=normalize(vec2(field(p+e,L)-field(p-e,L),field(p+e.yx,L)-field(p-e.yx,L))+1e-6);}
 float slope=u/sqrt(max(1.-u*u,.04));
 vec3 N=normalize(vec3(n*min(slope,6.)*.55,1.)),Ld=normalize(vec3(uLight,.75));
 float nl=dot(n,uLight),rim=1.-smoothstep(0.,1.4,-d);
 float spec=pow(max(dot(N,Ld),0.),26.);
 float fres=pow(u,2.4)*.42;
 float hl=s*clamp(spec*.5+rim*(.16+.55*max(nl,0.)+.2*max(-nl,0.))+fres*(.75-.45*T.a),0.,1.);
 float dk=s*.07*u*u*max(-nl,0.);
 vec2 tv=p-uTouch.xy;hl+=uTouch.z*exp(-dot(tv,tv)/(uTouchR*uTouchR))*.22*(.5+.5*u)*s;hl=clamp(hl,0.,1.);
 vec4 c=vec4(T.rgb*T.a,T.a)*s;
 c=c*(1.-hl)+vec4(hl);c=vec4(c.rgb*(1.-dk),c.a+dk*(1.-c.a));
 return c*clamp(-d*uDpr+.5,0.,1.);}
void main(){
 vec2 p=vec2(gl_FragCoord.x,uRes.y*uDpr-gl_FragCoord.y)/uDpr;
 if(uOver>.5){
  float sb=field(p-vec2(0.,10.),2.),sf=1.-smoothstep(-10.,56.,sb),sh=uShadow.y*sf*sf*smoothstep(-1.,1.5,field(p,2.));
  vec4 B=film(p,2.),D=film(p,3.),g=D+B*(1.-D.a);
  gl_FragColor=vec4(g.rgb,g.a+sh*(1.-g.a));return;}
 vec3 col=bgAt(p);
 if(uAlpha>.5){
  float sb=field(p-vec2(0.,9.),2.),sh=uShadow.y*(1.-smoothstep(-8.,24.,sb));
  vec4 C2=glass(p,2.);vec3 g=mix(col,C2.rgb,C2.a);vec4 D=glass(p,3.);g=mix(g,D.rgb,D.a);
  float ga=max(C2.a,D.a);gl_FragColor=vec4(g*ga,ga+sh*(1.-ga));return;}
 float fz=smoothstep(uClip.x-1.,uClip.x+12.,p.y)*(1.-smoothstep(uClip.y-12.,uClip.y+1.,p.y));
 float sa=fz>0.?field(p-vec2(0.,8.),0.):1e5,sb=field(p-vec2(0.,9.),2.);
 col*=1.-uShadow.x*fz*(1.-smoothstep(-10.,26.,sa))-uShadow.y*(1.-smoothstep(-8.,24.,sb));
 if(fz>0.){vec4 A=glass(p,0.);col=mix(col,A.rgb,A.a*fz);vec4 B=glass(p,1.);col=mix(col,B.rgb,B.a*fz);}
 vec4 C2=glass(p,2.);col=mix(col,C2.rgb,C2.a);
 vec4 D=glass(p,3.);col=mix(col,D.rgb,D.a);
 gl_FragColor=vec4(col,1.);}`;

function Glass(cv,want=48,opt={}){
 const A=!!opt.alpha;
 const gl=cv.getContext('webgl',{antialias:false,alpha:A,premultipliedAlpha:A,powerPreference:'high-performance'});
 if(!gl)return null;
 const N=Math.max(8,Math.min(want,Math.floor((gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS)-28)/4)));
 const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))console.error(gl.getShaderInfoLog(o));return o;};
 const pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FS(N)));gl.linkProgram(pr);
 if(!gl.getProgramParameter(pr,gl.LINK_STATUS)){console.error(gl.getProgramInfoLog(pr));return null;}
 gl.useProgram(pr);
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
 const U={};for(const k of['uOff','uAlpha','uOver','uBlur','uBg','uRes','uBgSize','uLight','uShadow','uClip','uTouch','uR','uDpr','uK','uTouchR','uN','uS','uP','uT','uE'])U[k]=gl.getUniformLocation(pr,k);
 const mkTex=()=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
  for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);return t;};
 const tex=mkTex(),btex=mkTex();
 const half=src=>{const c=document.createElement('canvas');c.width=Math.max(1,src.width>>1);c.height=Math.max(1,src.height>>1);const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(src,0,0,c.width,c.height);return c;};
 const S=new Float32Array(N*4),P=new Float32Array(N*4),T=new Float32Array(N*4),E=new Float32Array(N*4);
 let dpr=1,w=1,h=1,bw=1,bh=1;
 return{maxN:N,max:gl.getParameter(gl.MAX_TEXTURE_SIZE),gl,
  lost(){return gl.isContextLost();},
  get dpr(){return dpr;},
  resize(maxDpr=2){dpr=Math.min(devicePixelRatio||1,maxDpr);w=cv.clientWidth;h=cv.clientHeight;cv.width=Math.max(1,Math.round(w*dpr));cv.height=Math.max(1,Math.round(h*dpr));return[w,h];},
  setBg(c,cw,ch){gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);
   let b=c;for(let i=0;i<4;i++)b=half(b);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,btex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,b);gl.activeTexture(gl.TEXTURE0);bw=cw;bh=ch;},
  /* shapes must be sorted by layer (0..3) */
  draw(shapes,o){const n=Math.min(N,shapes.length);const ends=[0,0,0];
   for(let i=0;i<n;i++){const s=shapes[i],j=i*4,L=s.layer||0;S[j]=s.x;S[j+1]=s.y;S[j+2]=Math.max(.5,s.w/2);S[j+3]=Math.max(.5,s.h/2);
    P[j]=s.r;P[j+1]=s.frost||0;P[j+2]=s.mag||1;P[j+3]=L;const t=s.tint||[1,1,1,.04];T[j]=t[0];T[j+1]=t[1];T[j+2]=t[2];T[j+3]=t[3];
    E[j]=s.lens==null?1:s.lens;E[j+1]=s.thick==null?1:s.thick;
    for(let k=0;k<3;k++)if(L<=k)ends[k]=i+1;}
   for(let k=1;k<3;k++)ends[k]=Math.max(ends[k],ends[k-1]);
   gl.viewport(0,0,cv.width,cv.height);gl.uniform1i(U.uBg,0);gl.uniform1i(U.uBlur,1);gl.uniform2f(U.uRes,w,h);gl.uniform2f(U.uBgSize,bw,bh);
   gl.uniform1f(U.uDpr,dpr);gl.uniform1f(U.uK,o.K||8);gl.uniform1i(U.uN,n);gl.uniform3f(U.uR,ends[0],ends[1],ends[2]);
   gl.uniform2fv(U.uLight,o.light||[-.55,-.83]);gl.uniform2fv(U.uShadow,o.shadow||[.18,.22]);gl.uniform2fv(U.uClip,o.clip||[0,1e5]);
   gl.uniform2fv(U.uOff,o.off||[0,0]);gl.uniform1f(U.uAlpha,A?1:0);gl.uniform1f(U.uOver,opt.over?1:0);gl.uniform3fv(U.uTouch,o.touch||[0,0,0]);gl.uniform1f(U.uTouchR,o.touchR||40);
   gl.uniform4fv(U.uS,S);gl.uniform4fv(U.uP,P);gl.uniform4fv(U.uT,T);gl.uniform4fv(U.uE,E);gl.drawArrays(gl.TRIANGLES,0,3);}};
}

/* time-based spring (Apple-style response + damping fraction): same feel at 60 and 120 Hz */
class Sp{constructor(x,resp=.42,damp=.8){this.x=x;this.v=0;this.t=x;this.set(resp,damp);}
 set(r,z){if(reduce){r=Math.min(r,.25);z=1;}this.k=(2*Math.PI/r)**2;this.c=4*Math.PI*z/r;return this;}
 snap(v){this.x=this.t=v;this.v=0;return this;}
 get busy(){return Math.abs(this.t-this.x)>1e-3||Math.abs(this.v)>1e-3;}
 step(dt){if(!this.busy){this.x=this.t;this.v=0;return this.x;}const n=Math.max(1,Math.ceil(dt*240)),h=dt/n;for(let i=0;i<n;i++){this.v+=(this.k*(this.t-this.x)-this.c*this.v)*h;this.x+=this.v*h;}return this.x;}}
/* touch illumination that blooms from the fingertip */
const Touch=()=>({x:0,y:0,s:new Sp(0,.28,1),r:new Sp(20,.5,1),
 down(x,y){this.x=x;this.y=y;this.s.t=1;this.r.x=18;this.r.t=90;},move(x,y){this.x=x;this.y=y;},up(){this.s.t=0;this.r.t=140;},
 get busy(){return this.s.busy||this.s.x>.002;},
 get(dt){this.s.step(dt);this.r.step(dt);return[[this.x,this.y,Math.max(0,this.s.x)],this.r.x];}});
/* light that leans toward the pointer */
const Light=()=>({a:new Sp(-2.15,.9,1),point(x,W){this.a.t=-2.15+clamp(((x/W)-.5)*1.4,-.9,.9);},
 get busy(){return this.a.busy;},
 get(dt){this.a.step(dt);return[Math.cos(this.a.x),Math.sin(this.a.x)];}});
const rubber=(x,d)=>(1-1/(x*.55/d+1))*d;
return{Glass,Sp,Touch,Light,clamp,lerp,rubber,reduce};
})();
