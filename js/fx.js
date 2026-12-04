/* Locker motion layer.
   GSAP (+ ScrollTrigger, SplitText) for choreography, Lenis for smooth scrolling, and plain-JS ports of
   React Bits effects: DotGrid (WebGL), SpotlightCard, Magnet, ClickSpark, RotatingText and TiltedCard.
   Everything here is optional polish: if a library fails to load, or the person prefers reduced motion,
   app.js keeps working exactly as before. */
(()=>{
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine=matchMedia('(hover: hover) and (pointer: fine)').matches;
const G=window.gsap;
const FX=window.FX={};
if(!G){return}
const ST=window.ScrollTrigger,Split=window.SplitText;
G.registerPlugin(...[ST,Split].filter(Boolean));
document.documentElement.classList.add('fx');
if(reduce)document.documentElement.classList.add('fx-still');
const css=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/* ---------------- Lenis smooth scroll, driven by GSAP's ticker ---------------- */
let lenis=null;
if(window.Lenis&&!reduce){
  lenis=new Lenis({lerp:.12,smoothWheel:true,syncTouch:false,allowNestedScroll:true,
    // dialogs, lightboxes, stories and scrollable lists keep their own native scrolling
    prevent:n=>!!(n.closest&&n.closest('.dlg,.lb,.sv,.clist,.msgs,.clist2,.terms,.alist,.mlist,.picks,.stories,.olstrip'))});
  if(ST)lenis.on('scroll',ST.update);
  G.ticker.add(t=>lenis.raf(t*1000));G.ticker.lagSmoothing(0);
}
FX.lenis=lenis;
FX.top=()=>{if(lenis)lenis.scrollTo(0,{immediate:true,force:true});else scrollTo(0,0)};

/* ---------------- React Bits · DotGrid (WebGL2 spring lattice) ---------------- */
const VERT=`#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner;layout(location=1) in vec4 aMotion;layout(location=2) in vec2 aState;
uniform vec2 uResolution;uniform float uSize;uniform float uSwell;uniform float uStretch;uniform float uGlow;
out vec2 vLocal;out vec2 vPoint;out float vLength;out float vRadius;out float vEnergy;
void main(){float energy=aState.x;float radius=.5*uSize*aState.y*(1.+uSwell*energy);float speed=length(aMotion.zw);
float angle=speed>.001?atan(aMotion.w,aMotion.z):0.;float axis=floor(angle/1.5707963+.5)*1.5707963;angle=axis+(angle-axis)*smoothstep(8.,70.,speed);
vec2 dir=vec2(cos(angle),sin(angle));float halfLength=min(uSize*2.,speed*uStretch*.02);float pad=radius*(1.+uGlow*energy*2.5)+2.;
vec2 local=aCorner*vec2(halfLength+pad,pad);vec2 point=aMotion.xy+dir*local.x+vec2(-dir.y,dir.x)*local.y;
vLocal=local;vPoint=point;vLength=halfLength;vRadius=radius;vEnergy=energy;vec2 clip=point/uResolution*2.-1.;gl_Position=vec4(clip.x,-clip.y,0.,1.);}`;
const FRAG=`#version 300 es
precision highp float;
in vec2 vLocal;in vec2 vPoint;in float vLength;in float vRadius;in float vEnergy;
uniform vec2 uResolution;uniform vec3 uBase;uniform vec3 uActive;uniform float uGlow;uniform float uOpacity;uniform float uFade;
out vec4 outColor;
float ss(float t){t=clamp(t,0.,1.);return t*t*t*(t*(t*6.-15.)+10.);}
void main(){float d=length(vec2(max(abs(vLocal.x)-vLength,0.),vLocal.y))-vRadius;float aa=max(fwidth(d),.0001);
float body=clamp(.5-d/aa,0.,1.);float halo=uGlow*vEnergy*.5*exp(-max(d,0.)/max(vRadius*1.3,.6));float alpha=body+(1.-body)*halo;
vec3 color=mix(uBase,uActive,clamp(vEnergy*1.2,0.,1.));float fade=1.;
if(uFade>0.){vec2 edge=min(vPoint,uResolution-vPoint)/(uFade*.4*min(uResolution.x,uResolution.y));fade=ss(edge.x)*ss(edge.y);}
alpha*=uOpacity*fade;outColor=vec4(color*alpha,alpha);}`;
const hex=c=>{const m=/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c).trim());if(!m)return [.5,.5,.5];const h=m[1].length===3?m[1].replace(/./g,x=>x+x):m[1];return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255)};
const smoother=t=>{const x=Math.min(1,Math.max(0,t));return x*x*x*(x*(x*6-15)+10)};
const backOut=t=>{const s=1.9,x=t-1;return 1+x*x*((s+1)*x+s)};
FX.dotGrid=(canvas,o={})=>{
  const gl=canvas&&canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false});
  if(!gl)return false;
  const S=Object.assign({dotSize:3.2,gap:22,proximity:150,strength:1,bounce:.6,tension:.4,returnDuration:.8,shockRadius:340,shockStrength:5,swell:.9,stretch:.5,glow:.55,fade:.55,opacity:1},o);
  const colors=()=>{S.base=hex(css('--dot-base')||'#d4d4d8');S.active=hex(css('--dot-active')||'#3155f6')};colors();
  const sh=(t,src)=>{const s=gl.createShader(t);gl.shaderSource(s,src);gl.compileShader(s);return s};
  const pg=gl.createProgram();gl.attachShader(pg,sh(gl.VERTEX_SHADER,VERT));gl.attachShader(pg,sh(gl.FRAGMENT_SHADER,FRAG));gl.linkProgram(pg);
  if(!gl.getProgramParameter(pg,gl.LINK_STATUS))return false;
  const U={};['uResolution','uSize','uSwell','uStretch','uGlow','uBase','uActive','uOpacity','uFade'].forEach(n=>U[n]=gl.getUniformLocation(pg,n));
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);
  const cb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,cb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  const ib=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,ib);
  gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.FLOAT,false,24,0);gl.vertexAttribDivisor(1,1);
  gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,2,gl.FLOAT,false,24,16);gl.vertexAttribDivisor(2,1);gl.bindVertexArray(null);
  const view={width:0,height:0},grid={count:0,cols:1,rows:1,cell:1,cx:0,cy:0,reach:1};
  let rest,off,vel,force,next,wave,energy,inst;
  const ptr={x:0,y:0,vx:0,vy:0,time:0,inside:false,presence:0},shocks=[];
  let introStart=reduce?null:-1,visible=true,paused=false,raf=0,last=0;
  const rebuild=()=>{const cell=Math.max(2,S.dotSize+S.gap),cols=Math.max(1,Math.floor((view.width+S.gap)/cell)),rows=Math.max(1,Math.floor((view.height+S.gap)/cell));
    const sx=(view.width-(cols*cell-S.gap))/2+S.dotSize/2,sy=(view.height-(rows*cell-S.gap))/2+S.dotSize/2,n=cols*rows;
    rest=new Float32Array(n*2);off=new Float32Array(n*2);vel=new Float32Array(n*2);force=new Float32Array(n*2);next=new Float32Array(n*2);wave=new Float32Array(n*4);energy=new Float32Array(n);inst=new Float32Array(n*6);
    for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){const i=(r*cols+c)*2;rest[i]=sx+c*cell;rest[i+1]=sy+r*cell}
    Object.assign(grid,{count:n,cols,rows,cell,cx:view.width/2,cy:view.height/2,reach:Math.hypot(view.width,view.height)/2});
    gl.bindBuffer(gl.ARRAY_BUFFER,ib);gl.bufferData(gl.ARRAY_BUFFER,inst.byteLength,gl.DYNAMIC_DRAW)};
  const resize=()=>{const r=canvas.getBoundingClientRect(),ratio=Math.min(devicePixelRatio||1,2);view.width=Math.max(1,Math.round(r.width));view.height=Math.max(1,Math.round(r.height));
    canvas.width=Math.round(view.width*ratio);canvas.height=Math.round(view.height*ratio);rebuild();render(performance.now())};
  const step=(dt,now)=>{const motion=reduce?0:1,zeta=1-.85*Math.min(1,Math.max(0,S.bounce)),omega=4/(zeta*Math.max(.2,S.returnDuration)),k=omega*omega,damp=2*zeta*omega;
    const R=Math.max(1,S.proximity),speed=Math.hypot(ptr.vx,ptr.vy),drive=ptr.inside?6500*Math.tanh(speed/900)*S.strength*motion:0;
    const dx0=speed>.001?ptr.vx/speed:0,dy0=speed>.001?ptr.vy/speed:0,width=grid.cell*1.4,travel=650;
    const act=shocks.map(s=>{const front=(now-s.start)/1000*travel;return {...s,front,amp:smoother(1-front/Math.max(1,S.shockRadius))*S.shockStrength*grid.cell*.24*motion}});
    const coup=(Math.max(0,S.tension)*900)**2/(grid.cell*grid.cell),visc=Math.sqrt(coup)*.06,lim=Math.sqrt(k+8*coup)+damp+8*visc;
    const steps=Math.min(24,Math.max(1,Math.ceil(dt/Math.min(1/120,1.2/lim)))),h=dt/steps;
    for(let i=0;i<grid.count;i++){const j=i*2,rx=rest[j],ry=rest[j+1];let ax=0,ay=0;
      if(drive>0){const ex=rx+off[j]-ptr.x,ey=ry+off[j+1]-ptr.y,d=Math.hypot(ex,ey);if(d<R){const w=smoother(1-d/R)*drive,nx=d>.001?ex/d:0,ny=d>.001?ey/d:0;ax+=w*(dx0+nx*.6);ay+=w*(dy0+ny*.6)}}
      let wx=0,wy=0,wvx=0,wvy=0;
      for(const s of act){if(s.amp<=0)continue;const ex=rx-s.x,ey=ry-s.y,d=Math.hypot(ex,ey),u=(d-s.front)/width;
        if(Math.abs(u)<3&&d>.001){const nx=ex/d,ny=ey/d,p=Math.exp(-u*u),push=s.amp*p,rate=s.amp*2*u*p/width*travel;wx+=nx*push;wy+=ny*push;wvx+=nx*rate;wvy+=ny*rate;ax+=nx*push*k*.35;ay+=ny*push*k*.35}}
      force[j]=ax;force[j+1]=ay;const t=i*4;wave[t]=wx;wave[t+1]=wy;wave[t+2]=wvx;wave[t+3]=wvy}
    const {cols,rows}=grid,stride=cols*2;
    for(let n=0;n<steps;n++){for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){const j=(r*cols+c)*2;
        let ax=force[j]-k*off[j]-damp*vel[j],ay=force[j+1]-k*off[j+1]-damp*vel[j+1];
        if(coup>0){let lx=-4*off[j],ly=-4*off[j+1],mx=-4*vel[j],my=-4*vel[j+1];
          if(c>0){lx+=off[j-2];ly+=off[j-1];mx+=vel[j-2];my+=vel[j-1]}
          if(c<cols-1){lx+=off[j+2];ly+=off[j+3];mx+=vel[j+2];my+=vel[j+3]}
          if(r>0){lx+=off[j-stride];ly+=off[j-stride+1];mx+=vel[j-stride];my+=vel[j-stride+1]}
          if(r<rows-1){lx+=off[j+stride];ly+=off[j+stride+1];mx+=vel[j+stride];my+=vel[j+stride+1]}
          ax+=coup*lx+visc*mx;ay+=coup*ly+visc*my}
        next[j]=vel[j]+ax*h;next[j+1]=vel[j+1]+ay*h}
      for(let i=0;i<off.length;i++){vel[i]=next[i];off[i]+=vel[i]*h}}
    for(let i=0;i<grid.count;i++){const j=i*2,t=i*4;energy[i]=Math.min(1,Math.hypot(vel[j]+wave[t+2],vel[j+1]+wave[t+3])/380*.85+Math.hypot(off[j]+wave[t],off[j+1]+wave[t+1])/(grid.cell*2.2)*.35)}
    for(let i=shocks.length-1;i>=0;i--)if(act[i].front>S.shockRadius+width*3)shocks.splice(i,1);
    const dec=1-Math.exp(-dt/.08);ptr.vx-=ptr.vx*dec;ptr.vy-=ptr.vy*dec;
    ptr.presence+=((ptr.inside?1:0)-ptr.presence)*(1-Math.exp(-dt/.2))};
  const render=now=>{const R=Math.max(1,S.proximity),age=introStart===null?Infinity:introStart<0?0:(now-introStart)/1000,front=age*grid.reach*1.25,band=grid.cell*4;
    for(let i=0;i<grid.count;i++){const j=i*2,s=i*4,x=rest[j]+off[j]+wave[s],y=rest[j+1]+off[j+1]+wave[s+1];let g=energy[i];
      if(ptr.presence>.001){const d=Math.hypot(x-ptr.x,y-ptr.y);if(d<R)g=Math.max(g,smoother(1-d/R)*.4*ptr.presence)}
      let sc=1;if(introStart!==null){const d=Math.hypot(rest[j]-grid.cx,rest[j+1]-grid.cy),a=Math.min(1,Math.max(0,(front-d)/band));sc=a>=1?1:Math.max(0,backOut(a));g=Math.max(g,Math.sin(a*Math.PI)*.6)}
      const t=i*6;inst[t]=x;inst[t+1]=y;inst[t+2]=vel[j]+wave[s+2];inst[t+3]=vel[j+1]+wave[s+3];inst[t+4]=g;inst[t+5]=sc}
    gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.useProgram(pg);
    gl.uniform2f(U.uResolution,view.width,view.height);gl.uniform1f(U.uSize,S.dotSize);gl.uniform1f(U.uSwell,reduce?0:S.swell);gl.uniform1f(U.uStretch,reduce?0:S.stretch);gl.uniform1f(U.uGlow,S.glow);
    gl.uniform3f(U.uBase,...S.base);gl.uniform3f(U.uActive,...S.active);gl.uniform1f(U.uOpacity,S.opacity);gl.uniform1f(U.uFade,S.fade);
    gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,ib);gl.bufferSubData(gl.ARRAY_BUFFER,0,inst);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,grid.count);gl.bindVertexArray(null)};
  const settled=now=>{if(shocks.length)return false;if(introStart!==null){if(introStart<0||(now-introStart)/1000<1.6)return false;introStart=null}
    if(Math.abs(ptr.vx)+Math.abs(ptr.vy)>1)return false;if(Math.abs((ptr.inside?1:0)-ptr.presence)>.002)return false;
    for(let i=0;i<off.length;i++)if(Math.abs(off[i])>.02||Math.abs(vel[i])>.5)return false;return true};
  const frame=now=>{raf=0;if(paused||!visible)return;if(introStart!==null&&introStart<0)introStart=now;const dt=Math.min(.05,(now-last)/1000||0);last=now;step(dt,now);render(now);if(!settled(now))raf=requestAnimationFrame(frame)};
  const wake=()=>{if(raf||paused||!visible)return;last=performance.now();raf=requestAnimationFrame(frame)};
  const loc=e=>{const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
  addEventListener('pointermove',e=>{if(paused)return;const [x,y]=loc(e),inside=x>=0&&y>=0&&x<=view.width&&y<=view.height,t=e.timeStamp||performance.now();
    if(inside&&ptr.inside&&ptr.time){const el=Math.max(4,t-ptr.time)/1000;ptr.vx+=((x-ptr.x)/el-ptr.vx)*.6;ptr.vy+=((y-ptr.y)/el-ptr.vy)*.6}else{ptr.vx=0;ptr.vy=0}
    ptr.x=x;ptr.y=y;ptr.time=t;if(inside!==ptr.inside||inside){ptr.inside=inside;wake()}},{passive:true});
  addEventListener('pointerdown',e=>{if(paused||reduce||e.target.closest('input,select,textarea,button,a,.fcard'))return;const [x,y]=loc(e);if(x<0||y<0||x>view.width||y>view.height)return;shocks.push({x,y,start:performance.now()});if(shocks.length>6)shocks.shift();wake()},{passive:true});
  const leave=()=>{ptr.inside=false;ptr.time=0;wake()};
  addEventListener('pointerout',e=>{if(!e.relatedTarget)leave()});addEventListener('blur',leave);
  new ResizeObserver(()=>{resize();wake()}).observe(canvas);
  new IntersectionObserver(([en])=>{visible=en.isIntersecting;if(visible)wake()}).observe(canvas);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(raf);raf=0}else wake()});
  new MutationObserver(()=>{colors();render(performance.now());wake()}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  resize();wake();
  window.__stopDots=()=>{paused=true;cancelAnimationFrame(raf);raf=0};
  window.__startDots=()=>{if(paused){paused=false;wake()}};
  return true;
};

/* ---------------- React Bits · RotatingText (auth headline) ---------------- */
function rotating(el){
  const words=(el.dataset.words||'').split(',').map(s=>s.trim()).filter(Boolean);if(words.length<2||reduce)return;
  let i=Math.max(0,words.indexOf(el.textContent.trim()));
  const show=w=>{el.innerHTML=[...w].map(c=>`<span class="rc">${c===' '?'&nbsp;':c}</span>`).join('');return el.querySelectorAll('.rc')};
  let cur=show(words[i]);
  const cycle=()=>{const nxt=words[i=(i+1)%words.length];
    const from=el.offsetWidth;
    G.to(cur,{yPercent:-120,opacity:0,duration:.42,ease:'power3.in',stagger:.022,onComplete:()=>{
      cur=show(nxt);const to=el.offsetWidth;
      G.fromTo(el,{width:from},{width:to,duration:.5,ease:'expo.out',clearProps:'width'});
      G.from(cur,{yPercent:120,opacity:0,duration:.7,ease:'expo.out',stagger:.028})}})};
  let t=setInterval(cycle,2600);
  document.addEventListener('visibilitychange',()=>{clearInterval(t);if(!document.hidden)t=setInterval(cycle,2600)});
  FX.stopRotate=()=>clearInterval(t);
}

/* ---------------- auth intro ---------------- */
FX.authIntro=()=>{
  const hero=document.querySelector('.hero');if(!hero)return;
  const rot=hero.querySelector('.rot');
  if(reduce){return}
  const tl=G.timeline({defaults:{ease:'expo.out'},onComplete:()=>rot&&rotating(rot)});
  tl.from('.hero .logo',{y:-16,opacity:0,duration:.9})
    .from('.hero h1 .w>i',{yPercent:115,rotate:4,duration:1.15,stagger:.07},.1)
    .from('.hero .lede',{y:16,opacity:0,filter:'blur(8px)',duration:1},.45)
    .from('.hero .feats>*',{y:14,opacity:0,duration:.8,stagger:.07},.6)
    .from('.fcard',{y:30,opacity:0,scale:.98,filter:'blur(10px)',duration:1.1,clearProps:'filter,transform'},.2);
};

/* ---------------- unlock transition (replaces the old wipe) ---------------- */
FX.unlock=(swap)=>{
  const w=document.getElementById('wipe');
  if(!w||reduce){swap();return}
  w.innerHTML='<div class="unl"><svg viewBox="0 0 64 64" aria-hidden="true"><path class="sh" d="M20 30v-8a12 12 0 0 1 24 0v8"/><rect x="12" y="30" width="40" height="26" rx="8"/><circle class="kh" cx="32" cy="43" r="3.5"/></svg><b>Unlocking your locker</b></div>';
  w.classList.add('fxw');
  const tl=G.timeline({defaults:{ease:'expo.inOut'},onComplete:()=>{w.classList.remove('fxw');w.innerHTML='';G.set(w,{clearProps:'all'})}});
  tl.fromTo(w,{clipPath:'inset(100% 0% 0% 0%)'},{clipPath:'inset(0% 0% 0% 0%)',duration:.7})
    .from(w.querySelector('.unl'),{y:30,opacity:0,duration:.6,ease:'expo.out'},'-=.25')
    .to(w.querySelector('.sh'),{y:-7,duration:.45,ease:'back.out(3)'},'+=.05')
    .to(w.querySelector('.kh'),{rotate:90,transformOrigin:'50% 50%',duration:.35,ease:'power2.out'},'<')
    .add(()=>{swap()})
    .set(w,{clipPath:'circle(150% at 50% 50%)'},'+=.15')
    .to(w.querySelector('.unl'),{scale:.9,opacity:0,duration:.35,ease:'power2.in'})
    .to(w,{clipPath:'circle(0% at 50% 50%)',duration:.9,ease:'expo.inOut'},'-=.15');
};

/* ---------------- view entrance choreography ---------------- */
let viewCtx=null;
FX.view=(v)=>{
  FX.top();
  if(viewCtx){viewCtx.revert();viewCtx=null}
  if(reduce)return;
  const root=document.getElementById('v-'+v);if(!root)return;
  viewCtx=G.context(()=>{
    if(v==='home'){
      const h=root.querySelector('.hmhi h1');
      if(h&&Split){const s=Split.create(h,{type:'chars',mask:'chars'});G.from(s.chars,{yPercent:110,duration:1,ease:'expo.out',stagger:.035,onComplete:()=>s.revert()})}
      G.from(root.querySelectorAll('.hmhi p, .hmtop .hmacts>*'),{y:12,opacity:0,duration:.8,ease:'expo.out',stagger:.06});
      G.from(root.querySelectorAll('#hmStories, #hmUnread, .hmsec, .hmside'),{y:24,opacity:0,duration:.9,ease:'expo.out',stagger:.07,delay:.12,clearProps:'transform,opacity'});
      G.from(root.querySelectorAll('.hmg'),{y:40,opacity:0,duration:1,ease:'expo.out',stagger:.07,delay:.25,clearProps:'opacity'});
    }else if(v==='games'){
      const t=root.querySelector('#gList .ttl');
      if(t&&Split){const s=Split.create(t,{type:'chars',mask:'chars'});G.from(s.chars,{yPercent:110,duration:.9,ease:'expo.out',stagger:.04,onComplete:()=>s.revert()})}
      G.from(root.querySelectorAll('#gList>.ttl+.lead'),{y:12,opacity:0,duration:.8,ease:'expo.out',delay:.1});
      if(ST){
        root.querySelectorAll('#gList .sttl').forEach(h=>G.from([h,h.nextElementSibling],{y:26,opacity:0,duration:.9,ease:'expo.out',stagger:.06,scrollTrigger:{trigger:h,start:'top 92%',once:true}}));
        G.set(root.querySelectorAll('.gcard'),{opacity:0,y:50});
        ST.batch(root.querySelectorAll('.gcard'),{start:'top 95%',once:true,onEnter:b=>G.to(b,{opacity:1,y:0,duration:1,ease:'expo.out',stagger:.08,overwrite:true})});
        ST.refresh();
      }
    }else if(v==='profile'){
      const t=root.querySelector('.ttl');
      if(t&&Split){const s=Split.create(t,{type:'chars',mask:'chars'});G.from(s.chars,{yPercent:110,duration:.9,ease:'expo.out',stagger:.04,onComplete:()=>s.revert()})}
      G.from(root.querySelectorAll('.lead, .pcard, .ptabs'),{y:20,opacity:0,duration:.9,ease:'expo.out',stagger:.06,clearProps:'transform,opacity'});
      if(ST){G.set(root.querySelectorAll('.pgrid>.panel'),{opacity:0,y:40});
        ST.batch(root.querySelectorAll('.pgrid>.panel'),{start:'top 96%',once:true,onEnter:b=>G.to(b,{opacity:1,y:0,duration:1,ease:'expo.out',stagger:.08,overwrite:true,clearProps:'transform'})});ST.refresh()}
    }
  },root);
};

/* ---------------- React Bits · SpotlightCard (shared pointer light) ---------------- */
const SPOT='.spot,.tile,.hmg,.hmun,.hmside,.panel,.pcard,.fcard,.attach button,.ginv button,.inv,.poll';
if(fine&&!reduce){
  let lit=null,px=0,py=0,queued=false;
  const paint=()=>{queued=false;const el=document.elementFromPoint(px,py),c=el&&el.closest&&el.closest(SPOT);
    if(lit&&lit!==c){lit.classList.remove('lit');lit=null}
    if(c){const r=c.getBoundingClientRect();c.style.setProperty('--mx',(px-r.left).toFixed(1)+'px');c.style.setProperty('--my',(py-r.top).toFixed(1)+'px');if(!lit){c.classList.add('lit');lit=c}}};
  addEventListener('pointermove',e=>{px=e.clientX;py=e.clientY;if(!queued){queued=true;requestAnimationFrame(paint)}},{passive:true});
  document.addEventListener('pointerleave',()=>{if(lit){lit.classList.remove('lit');lit=null}});
}

/* ---------------- React Bits · Magnet + TiltedCard ---------------- */
if(fine&&!reduce){
  const MAG='.fcard .f>.btn,.hmbtn,.hmme,.themebtn,.pcard .btn.ghost,.gbar .btn',TILT='.hmg,.gcard';
  const mags=new Map();let tilted=null;
  const magOf=el=>{let m=mags.get(el);if(!m){m={x:G.quickTo(el,'x',{duration:.6,ease:'elastic.out(1,.45)'}),y:G.quickTo(el,'y',{duration:.6,ease:'elastic.out(1,.45)'}),on:false};mags.set(el,m)}return m};
  addEventListener('pointermove',e=>{
    // magnets: pull toward the pointer within a padding around the element
    document.querySelectorAll(MAG).forEach(el=>{const r=el.getBoundingClientRect();if(!r.width)return;const pad=Math.min(70,r.width*.6),cx=r.left+r.width/2,cy=r.top+r.height/2,dx=e.clientX-cx,dy=e.clientY-cy;
      const inside=Math.abs(dx)<r.width/2+pad&&Math.abs(dy)<r.height/2+pad,m=magOf(el);
      if(inside){m.on=true;const k=el.offsetWidth>120?.12:.3;m.x(dx*k);m.y(dy*k)}else if(m.on){m.on=false;m.x(0);m.y(0)}});
    // tilt: the hovered game card leans toward the pointer
    const c=e.target.closest&&e.target.closest(TILT);
    if(tilted&&tilted!==c){G.to(tilted,{rotationX:0,rotationY:0,y:0,duration:.8,ease:'expo.out'});tilted=null}
    if(c){const r=c.getBoundingClientRect(),nx=(e.clientX-r.left)/r.width-.5,ny=(e.clientY-r.top)/r.height-.5;tilted=c;
      G.to(c,{rotationY:nx*9,rotationX:-ny*9,y:-6,transformPerspective:900,duration:.6,ease:'power3.out',overwrite:'auto'})}
  },{passive:true});
}

/* ---------------- React Bits · ClickSpark ---------------- */
if(!reduce){
  const cv=document.createElement('canvas');cv.className='sparks';cv.setAttribute('aria-hidden','true');document.body.append(cv);
  const x=cv.getContext('2d');let bursts=[],raf=0,dpr=1;
  const fit=()=>{dpr=Math.min(devicePixelRatio||1,2);cv.width=innerWidth*dpr;cv.height=innerHeight*dpr;x.setTransform(dpr,0,0,dpr,0,0)};fit();addEventListener('resize',fit);
  const SPARK='.btn,.send,.nav,.hmg,.gcard,.hmun,.cic,.hmbtn,.themebtn,.seg button,.ctabs button,.ptabs button,.chip,.tgl,.po';
  const tick=now=>{x.clearRect(0,0,innerWidth,innerHeight);
    bursts=bursts.filter(b=>{const p=(now-b.t)/420;if(p>=1)return false;const e=1-Math.pow(1-p,3);x.strokeStyle=b.c;x.lineWidth=2;x.lineCap='round';x.globalAlpha=1-p*.6;
      for(let i=0;i<8;i++){const a=i/8*Math.PI*2+b.r,d=e*26+6,len=10*(1-e);x.beginPath();x.moveTo(b.x+Math.cos(a)*d,b.y+Math.sin(a)*d);x.lineTo(b.x+Math.cos(a)*(d+len),b.y+Math.sin(a)*(d+len));x.stroke()}
      return true});
    x.globalAlpha=1;raf=bursts.length?requestAnimationFrame(tick):0};
  addEventListener('pointerdown',e=>{const t=e.target.closest&&e.target.closest(SPARK);if(!t||t.disabled)return;
    bursts.push({x:e.clientX,y:e.clientY,t:performance.now(),r:Math.random()*.8,c:css('--spark')||'#3155f6'});if(bursts.length>12)bursts.shift();if(!raf)raf=requestAnimationFrame(tick)},{passive:true});
}

/* ---------------- small press feedback on the nav pill ---------------- */
FX.navPill=(pill,y)=>{if(reduce||!pill){if(pill)pill.style.transform=`translateY(${y}px)`;return}
  G.to(pill,{y,duration:.55,ease:'expo.out',overwrite:true});
  G.fromTo(pill,{scaleX:.94},{scaleX:1,duration:.6,ease:'elastic.out(1,.5)'})};

/* ---------------- start ---------------- */
// play the sign-in intro once the boot spinner is gone and the sign-in screen is really showing
let introDone=false;
const tryIntro=()=>{if(introDone||document.body.classList.contains('boot'))return;const a=document.getElementById('auth');
  introDone=true;if(a&&a.style.display!=='none')FX.authIntro()};
new MutationObserver(tryIntro).observe(document.body,{attributes:true,attributeFilter:['class']});
})();
