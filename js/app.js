
{
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const ico=(n,c='i')=>`<svg class="${c}"><use href="#i-${n}"/></svg>`;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mem={};
const store={
  get(k,d){try{const v=localStorage.getItem(k);if(v!=null)return JSON.parse(v)}catch(e){} return k in mem?mem[k]:d},
  set(k,v){mem[k]=v;try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}},
  del(k){delete mem[k];try{localStorage.removeItem(k)}catch(e){}}
};
let toastT;
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('on'),2200)}
function ask(title,msg,ok='Confirm'){return new Promise(r=>{const d=document.createElement('div');d.className='dlg';d.innerHTML=`<div><h3>${esc(title)}</h3><p>${esc(msg)}</p><div class="ctr"><button class="btn ghost sm" data-r="0">Cancel</button><button class="btn sm" data-r="1">${esc(ok)}</button></div></div>`;d.onclick=e=>{const b=e.target.closest('[data-r]');if(b||e.target===d){d.remove();r(b?.dataset.r==='1')}};document.body.append(d);d.querySelector('[data-r="1"]').focus()})}
const initials=n=>n.trim().split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase()||'?';

/* ---------- dot grid hero ---------- */
(()=>{const c=$('#dots');if(window.FX&&FX.dotGrid&&FX.dotGrid(c))return;const x=c.getContext('2d');let W,H,mx=-999,my=-999,t=0,run=true;
  const fit=()=>{const r=devicePixelRatio||1;W=c.clientWidth;H=c.clientHeight;c.width=W*r;c.height=H*r;x.setTransform(r,0,0,r,0,0)};
  new ResizeObserver(fit).observe(c);
  c.parentElement.addEventListener('pointermove',e=>{const b=c.getBoundingClientRect();mx=e.clientX-b.left;my=e.clientY-b.top});
  c.parentElement.addEventListener('pointerleave',()=>{mx=my=-999});
  const still=matchMedia('(prefers-reduced-motion:reduce)').matches;
  function f(){if(!run)return;t+=.012;x.clearRect(0,0,W,H);const g=26;
    for(let i=g/2;i<W;i+=g)for(let j=g/2;j<H;j+=g){const dx=i-mx,dy=j-my,d=Math.hypot(dx,dy),p=Math.max(0,1-d/170);
      const w=still?0:Math.sin(i*.02+j*.015+t*2)*.5+.5;const ox=d?dx/d*p*14:0,oy=d?dy/d*p*14:0;
      x.fillStyle=`rgba(${window.__dotInk||'0,0,0'},${.08+w*.08+p*.75})`;x.beginPath();x.arc(i+ox,j+oy,1+p*2.2,0,7);x.fill()}
    requestAnimationFrame(f)}
  f();window.__stopDots=()=>run=false;window.__startDots=()=>{if(!run){run=true;f()}};
})();

/* ---------- school search ---------- */
const NATIONS={S:'Scotland',E:'England',W:'Wales',N:'Northern Ireland'};
const YEARS_BY={S:['S1','S2','S3','S4','S5','S6'],E:['Year 7','Year 8','Year 9','Year 10','Year 11','Year 12','Year 13'],N:['Year 8','Year 9','Year 10','Year 11','Year 12','Year 13','Year 14']};YEARS_BY.W=YEARS_BY.E;
const mkSchool=l=>{const [n,p,s,c]=l.split('|');return {n,p:p||'',s:s==='1'?1:s==='2'?2:0,c:NATIONS[c]?c:'S',k:n.toLowerCase(),pk:(p||'').toLowerCase()}};
const SCHOOLS=(window.SCHOOLS_RAW||'').split('\n').filter(Boolean).map(mkSchool);
const schoolSet=new Set(),schoolNat=new Map();
const indexSchools=list=>list.forEach(x=>{schoolSet.add(x.n);(schoolNat.get(x.n)||schoolNat.set(x.n,new Set()).get(x.n)).add(x.c)});indexSchools(SCHOOLS);
// the rest of the UK (England, Wales, Northern Ireland) loads on demand from the official lists Locker keeps in storage
let ukSchools=null;
function loadUK(){if(ukSchools)return ukSchools;const C=window.LOCKER_CONFIG||{};if(!C.url)return Promise.resolve();
  ukSchools=fetch(C.url+'/storage/v1/object/public/locker-public/schools/uk.txt').then(r=>r.ok?r.text():Promise.reject()).then(t=>{const add=t.split('\n').filter(Boolean).map(mkSchool);SCHOOLS.push(...add);indexSchools(add);document.dispatchEvent(new Event('schools'))}).catch(()=>{ukSchools=null});return ukSchools}
// which nation a school is in; the year helps tell apart two schools with the same name
function nationOf(name,year){const set=schoolNat.get(name);if(!set||!set.size)return /^S\d$/.test(year||'')?'S':year?'E':'S';if(set.size===1)return [...set][0];
  if(/^S\d$/.test(year||'')&&set.has('S'))return 'S';if(year==='Year 14'&&set.has('N'))return 'N';return set.has('E')?'E':[...set].find(c=>c!=='S')||'S'}
const yearsFor=c=>YEARS_BY[c]||YEARS_BY.S;
const yearOpts=(c,sel)=>yearsFor(c).map(y=>`<option${y===sel?' selected':''}>${y}</option>`).join('');
function findSchools(q){q=q.toLowerCase().trim();if(!q)return [];const w=q.split(/\s+/),out=[];
  for(const x of SCHOOLS){if(w.every(t=>x.k.includes(t)||x.pk.includes(t)))out.push(x)}
  return out.map(x=>({x,r:(x.k.startsWith(q)?0:x.k.includes(q)?1:2)+(x.s===1?0:x.s===2?1:3)})).sort((a,b)=>a.r-b.r||a.x.k.localeCompare(b.x.k)).slice(0,8).map(o=>o.x)}
function combo(inp){const l=inp.nextElementSibling;let res=[],hi=-1;
  const hl=(t,q)=>{const i=t.toLowerCase().indexOf(q.toLowerCase().trim());return i<0||!q.trim()?esc(t):esc(t.slice(0,i))+'<mark>'+esc(t.slice(i,i+q.trim().length))+'</mark>'+esc(t.slice(i+q.trim().length))};
  /* the list fits in what the on-screen keyboard leaves visible: it opens upwards when there's more room
     above, and is never taller than the space it has */
  const fit=()=>{if(!l.classList.contains('on'))return;const vv=window.visualViewport,top=vv?vv.offsetTop:0,h=vv?vv.height:innerHeight,r=inp.getBoundingClientRect();
    const below=top+h-r.bottom-14,above=r.top-top-14,up=below<Math.min(300,l.scrollHeight)&&above>below;
    l.classList.toggle('up',up);l.style.maxHeight=Math.max(120,Math.min(300,up?above:below))+'px'};
  const open=o=>{l.classList.toggle('on',o);inp.setAttribute('aria-expanded',o);if(o)fit()};
  if(window.visualViewport){visualViewport.addEventListener('resize',fit);visualViewport.addEventListener('scroll',fit)}
  /* on touch screens, bring the box up the screen so the keyboard doesn't cover the results */
  inp.addEventListener('focus',()=>{if(!matchMedia('(pointer:coarse)').matches)return;setTimeout(()=>{if(document.activeElement!==inp)return;
    const vv=window.visualViewport,h=vv?vv.height:innerHeight,r=inp.getBoundingClientRect();if(r.top>h*.35){const y=scrollY+r.top-(vv?vv.offsetTop:0)-96;
      if(window.FX&&FX.lenis)FX.lenis.scrollTo(y,{duration:.5});else scrollTo({top:y,behavior:'smooth'})}setTimeout(fit,450)},350)});
  const draw=()=>{const q=inp.value;res=findSchools(q);hi=res.length?0:-1;
    l.innerHTML=res.length?res.map((x,i)=>`<button type="button" role="option" class="${i===hi?'hi':''}" data-i="${i}"><b>${hl(x.n,q)}</b><small>${esc(x.p)}${x.p?' · ':''}${NATIONS[x.c]}${x.s===0?' · Primary':''}</small></button>`).join(''):(q.trim()?'<p>No school found. Check the spelling.</p>':'');
    open(!!q.trim())};
  const mark=()=>l.querySelectorAll('button').forEach((b,i)=>{b.classList.toggle('hi',i===hi);if(i===hi)b.scrollIntoView({block:'nearest'})});
  const pick=i=>{if(!res[i])return;inp.value=res[i].n;inp.dataset.nation=res[i].c;open(false);inp.dispatchEvent(new Event('picked'))};
  inp.addEventListener('input',()=>{delete inp.dataset.nation;draw();inp.dispatchEvent(new Event('picked'))});
  loadUK();document.addEventListener('schools',()=>{if(document.activeElement===inp&&inp.value.trim())draw()});
  inp.addEventListener('focus',()=>{if(inp.value&&!schoolSet.has(inp.value))draw()});
  inp.addEventListener('keydown',e=>{if(!l.classList.contains('on'))return;if(e.key==='ArrowDown'){e.preventDefault();hi=Math.min(res.length-1,hi+1);mark()}else if(e.key==='ArrowUp'){e.preventDefault();hi=Math.max(0,hi-1);mark()}else if(e.key==='Enter'&&hi>-1){e.preventDefault();pick(hi)}else if(e.key==='Escape')open(false)});
  l.addEventListener('pointerdown',e=>{const b=e.target.closest('button');if(b){e.preventDefault();pick(+b.dataset.i)}});
  inp.addEventListener('blur',()=>setTimeout(()=>open(false),120));
}
/* ---------- backend ---------- */
const CFG=window.LOCKER_CONFIG||{};
const sb=window.supabase&&CFG.url?window.supabase.createClient(CFG.url,CFG.key,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'locker-auth'},realtime:{params:{eventsPerSecond:20}}}):null;
const emailFor=u=>`${u}@users.locker.invalid`;
let user=null,data=null,me=null,isAdmin=false,isOwner=false,isBanned=false;
const saveData=()=>{store.set('locker:data:'+me,data);if(gsReady)clearTimeout(saveData.t),saveData.t=setTimeout(gsPush,1500)};
const blank=()=>({best:{}});
/* ---------- game saves follow your account ----------
   Games save in this browser as usual. Locker copies those saves to the signed-in account
   (locker_game_saves) and puts them back on any device you log in on. The games themselves don't change. */
const GSYNC=['DoughEmpire_save','blast_block_v1','flip-out-save-v1','wingbeat.best','wingbeat.settings','omy_save','omy_ach','omy_careers','omy_graves','omy_ribbons','omy_mute','lowgear.v1'];
const LOWER_BEST=['memory','react'];   // quick games where a smaller score is better
let gsMeta={},gsReady=false,gsP=null,gsBusy=false,gsPlayOK=false;   // gsPlayOK: let games open even if the account's saves are slow to arrive
const gsKeys=()=>[...GSYNC,'quick'];
const gsLocal=k=>k==='quick'?'locker:data:'+me:k;
const lsGet=k=>{try{return localStorage.getItem(k)}catch(e){return null}};
const lsSet=(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}};
function mergeBest(a,b){const o={...(a||{})};for(const k in b||{}){const v=b[k];if(typeof v!=='number')continue;
  o[k]=typeof o[k]!=='number'?v:LOWER_BEST.includes(k)?Math.min(o[k],v):Math.max(o[k],v)}return o}
function gsPull(){if(gsP)return gsP;gsP=(async()=>{
  if(!sb||!me){gsReady=true;return}
  gsMeta=store.get('locker:gsync:'+me,{});const owner=lsGet('locker:gsync-owner');
  // the shared game slots hold someone else's progress: clear them before this person plays
  if(owner&&owner!==me)GSYNC.forEach(k=>lsSet(k,null));
  const {data:rows,error}=await sb.from('locker_game_saves').select('game,data');
  if(error){gsP=null;return}   // offline: keep playing locally, try again later
  const server={};(rows||[]).forEach(r=>server[r.game]=r.data);
  for(const k of gsKeys()){if(!(k in server))continue;const lk=gsLocal(k),local=lsGet(lk);
    if(k==='quick'){let a={},b={};try{a=JSON.parse(local||'{}')||{}}catch(e){}try{b=JSON.parse(server[k])||{}}catch(e){}
      data=Object.assign(blank(),a,{best:mergeBest(a.best,b.best)});saveData();gsMeta[k]=server[k];continue}
    const unsynced=local!=null&&gsMeta[k]!==undefined&&local!==gsMeta[k]&&owner===me;
    if(unsynced)continue;            // played here since the last upload: keep it, it goes up next
    if(local!==server[k])lsSet(lk,server[k]);gsMeta[k]=server[k]}
  lsSet('locker:gsync-owner',me);store.set('locker:gsync:'+me,gsMeta);gsReady=true;gsPush()})();return gsP}
async function gsPush(){if(!gsReady||gsBusy||!sb||!me)return;gsBusy=true;
  try{const rows=[];for(const k of gsKeys()){const v=lsGet(gsLocal(k));if(v==null||v===gsMeta[k]||v.length>262144)continue;rows.push({game:k,data:v})}
    if(rows.length){const {error}=await sb.from('locker_game_saves').upsert(rows,{onConflict:'user_id,game'});
      if(!error){rows.forEach(r=>gsMeta[r.game]=r.data);store.set('locker:gsync:'+me,gsMeta)}}}
  catch(e){}finally{gsBusy=false}}
setInterval(()=>{if(!me)return;if(gsReady)gsPush();else gsPull()},20000);   // uploads only once the account's saves have been fetched
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&me)gsPush()});
function deviceId(){let d=store.get('locker:device',null);if(!d||!/^[A-Za-z0-9-]{16,64}$/.test(d)){d=(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2));store.set('locker:device',d)}return d}
let checkinT=0;
async function checkin(extra){try{const {data:{session}}=await sb.auth.getSession();if(session)await callAccount({action:'checkin',deviceId:deviceId(),...(extra||{})},session.access_token)}catch(e){}}
function startCheckins(){checkin();clearInterval(checkinT);checkinT=setInterval(()=>{if(document.visibilityState==='visible')checkin()},10*60*1000)}
/* bot check: before signing up, the browser solves a small puzzle the server sets (about a second of work).
   It's invisible to people but makes creating lots of accounts with a script slow and expensive. */
let powJob=null;
const leadingZeroBits=b=>{let n=0;for(const x of b){if(x===0){n+=8;continue}n+=Math.clz32(x)-24;break}return n};
async function solvePow(c,bits){const enc=new TextEncoder();
  for(let base=0;base<1e8;base+=128){const tries=[];for(let i=0;i<128;i++)tries.push(crypto.subtle.digest('SHA-256',enc.encode(c+':'+(base+i))));
    const hs=await Promise.all(tries);for(let i=0;i<128;i++)if(leadingZeroBits(new Uint8Array(hs[i]))>=bits)return String(base+i)}throw 0}
function startPow(){if(!powJob)powJob=(async()=>{const r=await rawAccount({action:'challenge'});if(!r.challenge)throw 0;return {challenge:r.challenge,nonce:await solvePow(r.challenge,r.bits)}})().catch(e=>{powJob=null;throw e});return powJob}
async function callAccount(body,token){
  if(body.action==='signup'){
    let pow=null,r;
    for(let attempt=0;attempt<3;attempt++){
      if(!pow){try{pow=await startPow()}catch(e){return {error:'Couldn’t check you’re a real person. Check your connection and try again.'}}powJob=null}
      r=await rawAccount({...body,...pow,website:($('#uWeb')||{}).value||''},token);
      if(!r.retry)break;
      if(r.wait)await new Promise(x=>setTimeout(x,Math.min(r.wait,4000)));else pow=null}
    if(r.error)startPow().catch(()=>{});return r}
  return rawAccount(body,token);
}
async function rawAccount(body,token){
  try{const r=await fetch(CFG.url+'/functions/v1/locker-account',{method:'POST',headers:{'Content-Type':'application/json',apikey:CFG.key,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
    return await r.json()}catch(e){return {error:'Can’t reach Locker right now. Check your connection.'}}
}

function busy(btn,on,label){if(!btn)return;btn.disabled=on;if(on){btn.dataset.l=btn.innerHTML;btn.innerHTML=`<span class="bspin"></span>${label||''}`}else if(btn.dataset.l)btn.innerHTML=btn.dataset.l}

/* ---------- auth forms ---------- */
let mode='up';
// the year list follows the school's nation: S1–S6, Year 7–13 or Year 8–14
function linkYear(schoolInp,sel,keep){const upd=()=>{const v=schoolInp.value.trim(),c=schoolInp.dataset.nation||(schoolSet.has(v)?nationOf(v,keep&&keep()):null),cur=sel.value;
    if(!c){sel.disabled=true;sel.innerHTML='<option value="">Pick your school first</option>';return}
    sel.disabled=false;const ys=yearsFor(c);sel.innerHTML=`<option value="">${ys[0]}–${ys[ys.length-1].replace('Year ','')}</option>`+yearOpts(c,ys.includes(cur)?cur:'')};
  schoolInp.addEventListener('picked',upd);document.addEventListener('schools',upd);upd()}
function renderForm(){
  const w=$('#fwrap');
  w.innerHTML=mode==='up'?`
  <div class="fade-swap"><h2>Make your locker</h2><p class="sub">Takes about twenty seconds.</p>
  <form class="f" id="fUp" novalidate>
    <div class="field"><label for="uName">Full name</label><input class="inp" id="uName" autocomplete="name" placeholder="Alex Morgan" maxlength="60"></div>
    <div class="row2">
      <div class="field"><label for="uSchool">School</label><div class="combo"><input class="inp" id="uSchool" autocomplete="off" placeholder="Start typing your school" role="combobox" aria-expanded="false" aria-controls="uSchoolL" spellcheck="false"><div class="clist" id="uSchoolL" role="listbox"></div></div></div>
      <div class="field"><label for="uYear">Year</label><select class="inp" id="uYear" disabled><option value="">Pick your school first</option></select></div>
    </div>
    <div class="field"><label for="uUser">Username</label><input class="inp" id="uUser" autocomplete="username" placeholder="alexm" spellcheck="false" autocapitalize="off" maxlength="16"></div>
    <div class="field"><label for="uPass">Password</label><div class="pw"><input class="inp" id="uPass" type="password" autocomplete="new-password" placeholder="At least 6 characters" maxlength="72"><button type="button" class="eye" aria-label="Show password">${ico('eye')}</button></div><div class="meter" id="meter"><i></i><i></i><i></i><i></i></div></div>
    <input id="uWeb" name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
    <label class="agree"><input type="checkbox" id="uTerms"><span>I agree to the <button type="button" class="link" data-terms>Terms of Service</button> and how <button type="button" class="link" data-privacy>Locker uses my info</button>.</span></label>
    <div class="err" id="err" role="alert"></div>
    <button class="btn" id="fGo">Create account ${ico('right')}</button>
  </form></div>`:`
  <div class="fade-swap"><h2>Welcome back</h2><p class="sub">Log in to open your locker.</p>
  <form class="f" id="fIn" novalidate>
    <div class="field"><label for="iUser">Username</label><input class="inp" id="iUser" autocomplete="username" spellcheck="false" autocapitalize="off"></div>
    <div class="field"><label for="iPass">Password</label><div class="pw"><input class="inp" id="iPass" type="password" autocomplete="current-password"><button type="button" class="eye" aria-label="Show password">${ico('eye')}</button></div></div>
    <div class="err" id="err" role="alert"></div>
    <button class="btn" id="fGo">Log in ${ico('right')}</button>
    <p class="fine"><button type="button" class="link" data-terms>Terms of Service</button> · <button type="button" class="link" data-privacy>How Locker uses your info</button></p>
  </form></div>`;
  w.querySelectorAll('.eye').forEach(b=>b.onclick=()=>{const i=b.previousElementSibling;i.type=i.type==='password'?'text':'password'});
  const p=$('#uPass');
  if(p)p.oninput=()=>{const v=p.value;let s=0;if(v.length>=6)s++;if(v.length>=10)s++;if(/[A-Z]/.test(v)&&/[a-z]/.test(v))s++;if(/\d|[^\w]/.test(v))s++;$$('#meter i').forEach((e,i)=>e.classList.toggle('on',i<s))};
  const f=w.querySelector('form');f.onsubmit=e=>{e.preventDefault();mode==='up'?signUp():logIn()};if(mode==='up')startPow().catch(()=>{});
  if($('#uSchool')){combo($('#uSchool'));linkYear($('#uSchool'),$('#uYear'))}
  if(mode==='up')drawSignupPause();
  if(!sb)fail('Locker can’t connect right now. Please try again later.');
  if(matchMedia('(min-width:861px)').matches)w.querySelector('input').focus({preventScroll:true});
}
function fail(m){const e=$('#err');if(!e)return;e.textContent=m;const f=$('.fcard');f.classList.remove('shake');void f.offsetWidth;f.classList.add('shake')}
async function signUp(){
  const name=$('#uName').value.trim(),school=$('#uSchool').value.trim(),year=$('#uYear').value,u=$('#uUser').value.trim().toLowerCase(),p=$('#uPass').value;
  if(!name)return fail('Please enter your name.');
  if(!school)return fail('Please choose your school.');
  if(!schoolSet.has(school)){await loadUK();if(!schoolSet.has(school))return fail('Pick your school from the list.')}
  if(!year)return fail($('#uYear').disabled?'Pick your school from the list first.':'Please choose your year.');
  if(site.signups_paused||site.lockdown_on||site.maintenance_on)return fail(signupPauseText());
  if(!/^[a-z0-9_]{3,16}$/.test(u))return fail('Username: 3–16 letters, numbers or _.');
  if(p.length<6)return fail('Password needs at least 6 characters.');
  if(!$('#uTerms').checked)return fail('Please agree to the Terms of Service.');
  if(!sb)return fail('Locker can’t connect right now.');
  const code=$('#uCode')?$('#uCode').value.trim():'';
  const b=$('#fGo');busy(b,true,'Creating your locker…');$('#err').textContent='';
  const r=await callAccount({action:'signup',username:u,password:p,name,school,year,acceptTerms:true,deviceId:deviceId(),...(code?{adminCode:code}:{})});
  if(r.error){busy(b,false);
    if(r.needsCode&&!$('#uCode')){const f=document.createElement('div');f.className='field fade-swap';f.innerHTML=`<label for="uCode">Admin code</label><input class="inp" id="uCode" type="password" autocomplete="off" placeholder="The code you saved in Supabase">`;$('#err').before(f);$('#uCode').focus()}
    return fail(r.error)}
  const {error}=await sb.auth.signInWithPassword({email:emailFor(u),password:p});
  if(error){busy(b,false);return fail('Your account was made, but logging in failed. Try logging in.')}
  if(!await loadMe(true)){busy(b,false)}
}
async function logIn(){
  const u=$('#iUser').value.trim().toLowerCase(),p=$('#iPass').value;
  if(!u||!p)return fail('Enter your username and password.');
  if(!sb)return fail('Locker can’t connect right now.');
  const b=$('#fGo');busy(b,true,'Logging in…');$('#err').textContent='';
  const {error}=await sb.auth.signInWithPassword({email:emailFor(u),password:p});
  if(error){busy(b,false);return fail(/fetch|network/i.test(error.message)?'Can’t reach Locker. Check your connection.':'Wrong username or password.')}
  if(!await loadMe(true))busy(b,false);
}
$('#seg').onclick=e=>{const b=e.target.closest('button');if(!b||b.dataset.m===mode)return;mode=b.dataset.m;$$('#seg button').forEach(x=>x.classList.toggle('on',x===b));$('#seg').classList.toggle('r',mode==='in');renderForm()};

// The saved login can be cancelled on the server (logged out elsewhere, password changed, account merged)
// while this device still holds it. Check with the server and, if it's gone, log out cleanly.
async function sessionAlive(){
  try{const {error}=await sb.auth.getUser();if(!error)return true;
    if(error.status===401||error.status===403||/session|jwt|token/i.test(error.message||'')){
      const {error:e2}=await sb.auth.refreshSession();if(!e2){const r=await sb.auth.getUser();if(!r.error)return true}
      return false}
  }catch(e){}
  return true // offline or the server is slow: don't log anyone out for that
}
function loggedOutMsg(){
  if(mode!=='in'){mode='in';$$('#seg button').forEach(x=>x.classList.toggle('on',x.dataset.m==='in'));$('#seg').classList.toggle('r',true);renderForm()}
  setTimeout(()=>fail('You were logged out on this device. Log in again to carry on.'),50);
}
let lostShown=false;
async function sessionLost(){
  if(lostShown)return;lostShown=true;
  try{await sb.auth.signOut({scope:'local'})}catch(e){}
  try{sessionStorage.setItem('locker:lost','1')}catch(e){}
  location.replace(location.pathname);
}
async function loadMe(animate){
  const {data:{session}}=await sb.auth.getSession();
  if(!session)return false;
  if(!await sessionAlive()){try{await sb.auth.signOut({scope:'local'})}catch(e){}document.body.classList.remove('boot');loggedOutMsg();return false}
  const {data:p,error}=await sb.from('locker_profiles').select('*').eq('id',session.user.id).maybeSingle();
  if(!error&&!p&&await mergedCheck(session))return false;
  if(error||!p){if(!error){await sb.auth.signOut()}fail(error?'Can’t reach Locker. Check your connection.':'That account no longer exists.');document.body.classList.remove('boot');return false}
  const [adm,mod,ban]=await Promise.all([sb.from('locker_admins').select('user_id').eq('user_id',p.id).maybeSingle(),sb.from('locker_mods').select('user_id').eq('user_id',p.id).maybeSingle(),sb.from('locker_bans').select('reason,created_at').eq('user_id',p.id).maybeSingle()]);
  isOwner=!!(adm&&adm.data);isAdmin=isOwner||!!(mod&&mod.data);isBanned=!!(ban&&ban.data);
  if(isBanned){await sb.auth.signOut();document.body.classList.remove('boot');banGate(ban.data);return false}
  me=p.id;user={id:p.id,username:p.username,name:p.name,school:p.school,year:p.year,created:Date.parse(p.created_at),avatar_path:p.avatar_path||null};
  profiles[me]={id:p.id,username:p.username,name:p.name,school:p.school,year:p.year,avatar_path:p.avatar_path||null};
  data=Object.assign(blank(),store.get('locker:data:'+me,{}));
  gsP=null;gsReady=false;gsPull();
  bumpIdle();maintGate();enter(animate);preloadSafe3d();loadInbox();startCheckins();checkWarnings();startGuard();if(!p.terms_accepted_at||Date.parse(p.terms_accepted_at)<Date.parse(TERMS_DATE))setTimeout(()=>askTerms(!!p.terms_accepted_at),1200);return true;
}
function enter(animate){
  const swap=()=>{document.body.classList.remove('boot');$('#auth').style.display='none';$('#app').classList.add('show');window.__stopDots();fillMe();go(location.hash.slice(1)||'home');setTimeout(()=>chatInit(),200)};
  if(!animate)return swap();
  if(window.FX&&FX.unlock){if(FX.stopRotate)FX.stopRotate();return FX.unlock(swap)}
  const w=$('#wipe');w.classList.remove('go');void w.offsetWidth;w.classList.add('go');setTimeout(swap,500);setTimeout(()=>w.classList.remove('go'),1150);
}
async function logOut(){
  if(!await ask('Log out?','Your friends and messages stay saved.','Log out'))return;
  stopGame();closeGame();await new Promise(r=>setTimeout(r,80));try{await gsPush()}catch(e){}await pushLogout();
  const w=$('#wipe');w.classList.remove('go');void w.offsetWidth;w.classList.add('go');
  try{await sb.auth.signOut()}catch(e){}
  setTimeout(()=>location.replace(location.pathname),500);
}
function fillMe(){$('#meAv').innerHTML=avInner(me);$('#meAv').classList.toggle('pic',!!user.avatar_path);$('#meName').textContent=user.name;$('#meSub').textContent='@'+user.username}

/* ---------- privacy ---------- */
const PRIVACY=`<h3>Privacy Policy</h3><p class="mut">How Locker uses your info · Last updated 6 December 2026</p>
<p>This explains what Locker keeps about you, why, who can see it, how long it’s kept and what you can do about it. We’ve tried to keep it short and in plain English. If anything isn’t clear, ask an adult you trust to read it with you.</p>
<h4>1. Who runs Locker</h4><p>Locker is run by a student, not a company or a school. Your school doesn’t run Locker and can’t see your account. When this policy says “we”, it means the people who run Locker and its admins.</p>
<h4>2. What we keep</h4>
<p><b>Your account:</b> your name, username, school, year group and profile picture (if you add one). Your password is stored by our login provider as a one-way scramble (a “hash”): nobody at Locker, including admins, can see or unscramble it.</p>
<p><b>What you post:</b> messages, photos, videos, voice notes, polls, stories, group chats you make or join, and reports you send.</p>
<p><b>Your connections:</b> who you’re friends with, who you’ve blocked or muted, and which messages you’ve read.</p>
<p><b>Locker AI:</b> your AI chats and how many AI messages you’ve used today.</p>
<p><b>Games:</b> your Daily Lock results (so they can go on leaderboards), and your saved progress, settings and best scores in Locker’s games, so they follow you to any device you log in on.</p>
<p><b>Activity and device:</b> when you were last active, and the kind of device you use (for example “Phone · iOS · Safari”).</p>
<p><b>Safety codes:</b> a scrambled code made from your internet connection and a random ID saved in your browser. We use it only to spot banned people making new accounts and to stop bots making lots of accounts. We never store your IP address, and nobody, including admins, can turn the code back into it or into your location.</p>
<p><b>Notifications:</b> if you turn them on, your browser gives us a code so we can send you notifications. We don’t get your phone number or email.</p>
<p>We don’t ask for your email, phone number, address or date of birth, and we never use your location.</p>
<h4>3. Why we use it</h4><p>To run Locker (your account, chats, friends, AI and games), to keep people safe (reports, warnings, bans, stopping bullying and ban dodging), to stop spam and bots, and to fix problems. We rely on what UK data law calls “legitimate interests” to do this. We don’t sell your info, show adverts or share it with anyone for marketing.</p>
<h4>4. Who can see what</h4>
<p><b>Everyone on Locker:</b> people signed in to Locker can find you by name or username and see your profile picture, school and year. Leaderboards show names, schools and years.</p>
<p><b>People in a chat:</b> messages are seen by the people in that friend chat, group chat or year group chat. Stories are seen by your friends for 24 hours.</p>
<p><b>Admins:</b> to keep everyone safe, Locker’s admins can read all messages, including friend messages and group chats, and including messages after they’ve been deleted. This applies to messages sent after you agreed to the terms of 4 December 2026; private messages sent before that stay private. Admins can also see reports, warnings, when accounts were last active, device type, and alerts when a banned person seems to have made a new account. Admins can’t see your password or your AI chats in Locker.</p>
<p><b>Services that run Locker:</b> your info is stored by Supabase (our database and file storage) and the website is hosted by Vercel. When you use Locker AI, what you type is sent to Google’s Gemini AI to write a reply. Google may keep it for a while and, depending on the plan, use it to improve its AI. So don’t put names, addresses, phone numbers or anything private in AI chats. These companies may store data outside the UK, with legal protections in place.</p>
<p><b>When we have to:</b> if someone is in danger, or the law requires it, we may share information with the police or other authorities.</p>
<h4>5. How long we keep it</h4>
<p>Stories disappear after 24 hours. Everything else stays until you delete it or delete your account. When you delete your account, we erase your profile, picture, photos, videos and voice notes, friends, AI chats, game results and saves, activity and safety codes, and your messages disappear from chats.</p>
<p>A safety copy of the text of each message you sent is kept even after you delete it or your account, so admins can look into bullying or other problems reported later. The bot-protection log (scrambled codes, with no names attached) is kept so the sign-up limits work.</p>
<h4>6. Your rights</h4><p>Under UK data protection law you can ask for a copy of your info, ask us to correct it, ask us to delete it, or object to how we use it. You can delete your messages and your whole account yourself from your profile at any time. For anything else, message a Locker admin. If you’re not happy with how we handle your info, you can complain to the Information Commissioner’s Office (ico.org.uk).</p>
<h4>7. Under 13s</h4><p>If you’re under 13, a parent or carer must agree to you using Locker before you sign up. Parents or carers can ask us to delete their child’s account.</p>
<h4>8. Staying safe</h4><p>Don’t share your address, phone number or passwords. Tap a message to report it, or block someone. If anything worries you, tell an adult you trust. If someone is in danger, call 999.</p>
<h4>9. Changes</h4><p>If we change this policy in a way that matters, we’ll tell you in Locker and ask you to agree again where needed.</p>`;
function showPrivacy(){const d=document.createElement('div');d.className='dlg';
  d.innerHTML=`<div class="prose terms">${PRIVACY}<div class="ctr"><button class="btn sm" data-x>Got it</button></div></div>`;
  d.onclick=e=>{if(e.target===d||e.target.closest('[data-x]'))d.remove()};document.body.append(d);d.querySelector('[data-x]').focus()}
document.addEventListener('click',e=>{if(e.target.closest('[data-privacy]'))showPrivacy();else if(e.target.closest('[data-terms]'))showTerms()});
const TERMS_DATE='2026-12-04T00:00:00Z';
const TERMS=`<h3>Terms of Service</h3><p class="mut">Last updated 6 December 2026</p>
<p>These terms are the rules for using Locker. By making an account, you agree to them. Please read them, along with <button type="button" class="link" data-privacy>how Locker uses your info</button>.</p>
<h4>1. Who can use Locker</h4><p>Locker is for secondary school pupils in the UK (S1–S6 in Scotland, Years 7–13 in England and Wales, and Years 8–14 in Northern Ireland). Use your real name, school and year, and only make one account. If you’re under 13, a parent or carer must agree to you using Locker before you sign up.</p>
<h4>2. Your account</h4><p>Keep your password to yourself and don’t use the same password you use anywhere else. You’re responsible for what’s sent from your account. Don’t pretend to be someone else, use someone else’s account, or make extra accounts. Locker can’t see your password; if you forget it, an admin can give you a temporary one to log in with.</p>
<h4>3. Be decent</h4><p>Don’t bully, threaten or harass anyone, and don’t gang up on people in group chats. No racism, sexism, homophobia, transphobia, slurs or hate of any kind. Don’t share anyone’s personal info (address, phone number, photos of them without permission). Don’t send anything sexual, violent or illegal, and don’t spam.</p>
<h4>4. Photos, videos and voice notes</h4><p>Only share things you have the right to share. Never send photos or videos of other people without their permission, and never anything showing nudity. Sharing sexual images of anyone under 18 is a crime, even of yourself, and will be reported. If anything makes you uncomfortable, report it and tell an adult you trust.</p>
<h4>5. Stories, groups and polls</h4><p>Stories are seen by your friends for 24 hours. If you make a group chat, you can delete it, and everything in it goes with it. The same rules apply in groups, stories and polls as everywhere else.</p>
<h4>6. Locker AI</h4><p>Locker AI is a study helper. It can be wrong, so check important facts. Use it to learn, not to cheat: don’t hand in its work as your own. There’s a daily limit. What you type is sent to Google’s AI to write a reply, so don’t share personal details with it, and don’t try to make it say harmful things.</p>
<h4>7. Games</h4><p>Games are for fun. Your Daily Lock results appear on leaderboards with your name, school and year. Your game progress and best scores are saved to your account, so they follow you to other devices. Don’t cheat or use tricks to get onto leaderboards.</p>
<h4>8. Reports, warnings and bans</h4><p>Admins can see reported messages, photos, videos and voice notes, delete them, warn you, and ban accounts that break these rules. A warning must be agreed to before you can carry on. Admins can also see when accounts were last active, their device type, and alerts when a banned person seems to have made a new account. Making a new account to get round a ban isn’t allowed. Serious problems, like threats or someone being in danger, may be passed to a school, parents or the police.</p>
<h4>9. Admins can read messages</h4><p>To keep people safe, admins can read every message on Locker, including friend messages, group chats, photos, videos and voice notes, and including messages that have been deleted. A copy of each message’s text is kept for safety checks even after it’s deleted or the account is removed. This applies to messages sent after you agreed to the terms of 4 December 2026; private messages sent before that stay private.</p>
<h4>10. Don’t break Locker</h4><p>Don’t try to hack Locker, get into other people’s accounts, get round limits or bans, or use bots or scripts. If you find a security problem, tell an admin instead of using it.</p>
<h4>11. Your stuff</h4><p>What you post is still yours. You let Locker store it and show it to the people it’s meant for, so the app can work. You can delete your messages, and your whole account, at any time from your profile.</p>
<h4>12. Changes and availability</h4><p>Locker is run by a student and is provided as it is, for free. It may change, have bugs, go offline or close at any time, and we can’t promise nothing will ever be lost. If these terms change in a way that matters, we’ll ask you to agree again.</p>`;
function showTerms(){const d=document.createElement('div');d.className='dlg';d.innerHTML=`<div class="prose terms">${TERMS}<div class="ctr"><button class="btn sm" data-x>Close</button></div></div>`;
  d.onclick=e=>{if(e.target===d||e.target.closest('[data-x]'))d.remove()};document.body.append(d);d.querySelector('[data-x]').focus()}
function askTerms(changed){if(document.querySelector('.dlg.tos'))return;const d=document.createElement('div');d.className='dlg tos';
  const note=changed?`<div class="tnew"><b>Our terms have changed.</b> Admins can now read all messages, including private and deleted ones, to keep people safe. This only covers messages you send after agreeing. If you don’t want this, sign out, or agree and then delete your account from your profile (anything you send before deleting will be kept).</div>`:'';
  d.innerHTML=`<div class="prose terms">${note}${TERMS}<div class="ctr">${changed?'<button class="btn sm ghost" data-out>Sign out</button> ':''}<button class="btn sm" data-ok>I agree</button></div></div>`;
  const out=d.querySelector('[data-out]');if(out)out.onclick=async()=>{try{await sb.auth.signOut()}catch(e){}location.replace(location.pathname)};
  d.querySelector('[data-ok]').onclick=async()=>{d.remove();try{await sb.rpc('locker_accept_terms')}catch(e){}await checkin({acceptTerms:true})};document.body.append(d)}

/* ---------- navigation ---------- */
const views=['home','chat','ai','games','profile','play'];
function go(v){
  if(!views.includes(v))v='home';
  if(v!=='games')stopGame();
  $$('.view').forEach(e=>e.classList.toggle('on',e.id==='v-'+v));
  const btn=$(`.nav[data-v="${v==='play'?'games':v}"]`);$$('.nav').forEach(n=>n.classList.toggle('on',n===btn));
  $('#app').classList.toggle('full',v==='play'||v==='chat'||v==='ai');$('#app').classList.toggle('bare',v==='play');if(v!=='ai'&&window.LockerAI)LockerAI.leave();
  if(window.FX&&FX.navPill){$('#navpill').style.top='0';FX.navPill($('#navpill'),btn.offsetTop)}else{$('#navpill').style.transform=`translateY(${btn.offsetTop}px)`;$('#navpill').style.top='0'}
  if(v!=='play'&&$('#pFrame').innerHTML){if(onlineGameActive())showGameBar();else closeGame()}if(v==='play')hideGameBar();
  if(v==='play'&&!curParty)v='games';
  ({home:renderHome,chat:renderChat,ai:()=>window.LockerAI&&LockerAI.render(),games:showGameList,profile:renderProfile,play:renderPlay})[v]();
  if(v==='chat'&&curRoom)markRead(curRoom.k);if(typeof navBadge==='function')navBadge();
  if(location.hash.slice(1)!==v)history.replaceState(null,'','#'+v);
  if(window.FX&&FX.view)FX.view(v);else window.scrollTo({top:0});
}
$$('.nav').forEach(n=>n.onclick=()=>go(n.dataset.v));
addEventListener('hashchange',()=>{if(user)go(location.hash.slice(1))});
if(!window.FX||!FX.view)document.addEventListener('pointermove',e=>{const t=e.target.closest?.('.tile');if(t){const r=t.getBoundingClientRect();t.style.setProperty('--mx',e.clientX-r.left+'px');t.style.setProperty('--my',e.clientY-r.top+'px')}});
/* ---------- home (Midnight layout, white in light mode) ---------- */
let clockT;
const timeStr=()=>new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
function tickClocks(){if(document.hidden)return;const t=timeStr();$$('[data-clock]').forEach(e=>{if(e.textContent!==t)e.textContent=t})}
clockT=setInterval(tickClocks,1000);
function renderHome(){
  const h=new Date().getHours(),hi=h<5?'Still up':h<12?'Good morning':h<18?'Good afternoon':'Good evening';
  const first=esc(user.name.split(' ')[0]);
  const games=party.filter(g=>g.f!=='fake-artist').concat(party.filter(g=>g.f==='fake-artist')).slice(0,4);
  $('#v-home').innerHTML=`
    <header class="hmtop"><span class="logo hmlogo"><b></b>Locker</span>
      <div class="hmacts"><button class="hmbtn bell" id="hmBell" data-inbox aria-label="Notifications">${ico('bell')}</button><button class="hmme" data-go="profile" aria-label="Your profile">${avatar(me)}</button></div></header>
    <div class="hmhi"><p>${hi} · ${esc(user.year)} · ${esc(user.school)}</p><h1>Hey <span class="nm">${first}</span></h1></div>
    <div class="hmgrid">
      <div class="hmmain">
        <div id="hmStories" class="hmstories"></div>
        <div id="hmUnread"></div>
        <div id="hmDaily" class="hmdaily" data-dlcard></div>
        <div class="hmsec"><h2>Play together</h2><button class="lnk" data-go="games">All games</button></div>
        <div class="hmgames">${games.map((g,i)=>`<button class="hmg" style="--i:${i}" data-play="${g.f}"><span class="art">${g.a}</span><span class="t"><b>${esc(g.n)}</b><small>${esc(g.d)}</small></span></button>`).join('')}</div>
      </div>
      <aside class="hmside"><div class="hmsec"><h2>Online now</h2></div><div id="hmOnline"></div></aside>
    </div>`;
  $('#v-home').onclick=e=>{const T=e.target;let el;
    if(el=T.closest('[data-play]')){curParty=party.find(g=>g.f===el.dataset.play);return go('play')}
    if(T.closest('[data-inbox]'))return openInbox();
    if(T.closest('[data-daily]'))return openDaily();
    if(T.closest('[data-addstory]'))return addStorySheet();
    if(el=T.closest('[data-story]'))return openStories(el.dataset.story);
    if(el=T.closest('[data-room]'))return openRoomKey(el.dataset.room);
    if(el=T.closest('[data-msg]'))return openRoomKey(dKey(el.dataset.msg));
    if(T.closest('[data-yronline]')){go('chat');return chatReady&&onlineSheet()}
    if(el=T.closest('[data-go]')){go(el.dataset.go);if(el.hasAttribute('data-notif'))setTimeout(()=>{const p=$('#pNotif');if(p)p.scrollIntoView({behavior:'smooth',block:'start'})},350)}};
  homeLive();dlCard($('#hmDaily'));drawBell();
}
function roomName(k){return isC(k)?(groups[k.slice(2)]||{}).name||'Group':pname(k.slice(2).split(':').find(x=>x!==me))}
function homeLive(){
  if(!user||!$('#v-home').classList.contains('on')||!$('#hmUnread'))return;
  $('#hmStories').innerHTML=storyStrip();
  const ready=typeof chatReady!=='undefined'&&chatReady;
  let card;
  if(!ready)card=`<div class="hmun wait"><span class="ic">${ico('chat')}</span><span class="tx"><b>Loading your chats…</b><small>One sec</small></span></div>`;
  else{
    const un=myRooms().filter(k=>isUnread(k)&&!isMuted(k)).sort((a,b)=>(lastMsg[b]||{}).at-(lastMsg[a]||{}).at),rq=pendIn().length;
    if(un.length){const k=un[0];card=`<button class="hmun on" data-room="${esc(k)}"><span class="ic">${ico('chat')}<i>${un.length}</i></span><span class="tx"><b>${un.length} unread ${un.length===1?'chat':'chats'}</b><small>${esc(roomName(k))} · ${esc(preview(k)||'')}</small></span>${ico('arrow')}</button>`}
    else if(rq)card=`<button class="hmun on" data-go="chat"><span class="ic">${ico('useradd')}<i>${rq}</i></span><span class="tx"><b>${rq} friend ${rq===1?'request':'requests'}</b><small>Tap to see who wants to add you</small></span>${ico('arrow')}</button>`;
    else card=`<button class="hmun" data-go="chat"><span class="ic">${ico('check')}</span><span class="tx"><b>You’re all caught up</b><small>Message a friend or a group</small></span>${ico('arrow')}</button>`;
  }
  $('#hmUnread').innerHTML=card;
  let on='';
  if(!ready)on=`<p class="hmempty">Checking who’s around…</p>`;
  else{const fr=friendList().filter(id=>online.has(id)&&!blocks.has(id)).sort(byName),yr=yearOnline().length;
    on=fr.slice(0,6).map(id=>`<div class="hmo">${avatar(id)}<span class="tx"><b>${esc(pname(id))}</b><small>Online now</small></span><button class="hmmsg" data-msg="${esc(id)}">Message</button></div>`).join('')
      ||`<p class="hmempty">None of your friends are online right now.</p>`;
    on+=`<button class="hmyr" data-yronline><span class="dots">${yearOnline().slice(0,3).map(id=>avatar(id)).join('')}</span><span>${yr?`${yr} ${yr===1?'person':'people'} from ${esc(user.year)} online`:`Nobody else from ${esc(user.year)} is online`}</span>${ico('arrow')}</button>`}
  $('#hmOnline').innerHTML=on;
}

/* ---------- photos & voice notes ---------- */
const BUCKET='locker-media';
const urlCache={};          // path -> {u, exp}
const localUrl={};          // path or tmp id -> blob URL for things this device just sent
const revealed=new Set();   // blurred photos the viewer chose to show
const fmtDur=s=>{s=Math.max(0,Math.round(s||0));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const baseType=t=>String(t||'').split(';')[0].trim();
async function signPaths(paths){
  const now=Date.now(),need=[...new Set(paths)].filter(p=>p&&!localUrl[p]&&!(urlCache[p]&&urlCache[p].exp>now+60000));
  if(!need.length)return;
  for(let i=0;i<need.length;i+=50){
    const {data}=await sb.storage.from(BUCKET).createSignedUrls(need.slice(i,i+50),3600);
    (data||[]).forEach(d=>{if(d&&d.signedUrl&&!d.error)urlCache[d.path]={u:d.signedUrl,exp:now+3600e3}})
  }
}
const mediaSrc=p=>localUrl[p]||(urlCache[p]&&urlCache[p].u)||'';

/* --- photo: resize, strip location data (re-drawing on a canvas drops EXIF/GPS), compress --- */
function loadImgEl(file){return new Promise((res,rej)=>{const u=URL.createObjectURL(file),i=new Image();i.onload=()=>{res(i)};i.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('bad image'))};i.src=u})}
async function prepImage(file){
  if(!file||!/^image\//.test(file.type))throw new Error('type');
  if(file.size>40*1024*1024)throw new Error('big');
  let src;try{src=await createImageBitmap(file,{imageOrientation:'from-image'})}catch(e){src=await loadImgEl(file)}
  const sw=src.width||src.naturalWidth,sh=src.height||src.naturalHeight,k=Math.min(1,1600/Math.max(sw,sh));
  const w=Math.max(1,Math.round(sw*k)),h=Math.max(1,Math.round(sh*k));
  const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(src,0,0,w,h);
  if(src.close)src.close();
  let blob=await new Promise(r=>c.toBlob(r,'image/webp',.82));
  if(!blob||blob.type!=='image/webp')blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.85));
  if(!blob)throw new Error('encode');
  return {blob,w,h,type:blob.type};
}
async function uploadMedia(blob,type,ext){
  const path=`${me}/${(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2))}.${ext}`;
  const {error}=await sb.storage.from(BUCKET).upload(path,blob,{contentType:type,upsert:false,cacheControl:'31536000'});
  if(error)throw error;return path;
}
async function sendMedia(kind,blob,type,ext,meta,caption){
  if(!curRoom)return;
  if(curRoom.o&&!friendList().includes(curRoom.o))return toast('You can only message friends');
  const room=curRoom.k,tid='tmp'+(++tmpId),lu=URL.createObjectURL(blob);localUrl[tid]=lu;
  const tmp={id:tid,room,by:me,t:caption||'',at:Date.now(),pend:true,kind,path:tid,meta};
  msgs.push(tmp);drawMsgs();
  try{
    const path=await uploadMedia(blob,type,ext);localUrl[path]=lu;
    const {data,error}=await sb.from('locker_messages').insert({room,kind,body:caption||'',media_path:path,media_meta:meta}).select().single();
    if(error){sb.storage.from(BUCKET).remove([path]).catch(()=>{});throw error}
    const real=norm(data);lastMsg[room]=real;const ix=msgs.indexOf(tmp);
    if(ix>-1){if(msgs.some(x=>x.id===real.id))msgs.splice(ix,1);else msgs.splice(ix,1,real)}
    if(curRoom&&curRoom.k===room)drawMsgs();drawChat();
  }catch(e){const ix=msgs.indexOf(tmp);if(ix>-1)msgs.splice(ix,1);drawMsgs();
    dbFail(e,kind==='image'?'Your photo':'Your voice note')}
}
async function prepVideo(file){
  if(file.size>50*1024*1024)throw new Error('vbig');
  const url=URL.createObjectURL(file),v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';v.src=url;
  await new Promise((res,rej)=>{v.onloadedmetadata=res;v.onerror=()=>rej(new Error('vbad'));setTimeout(()=>rej(new Error('vbad')),15000)});
  if(!isFinite(v.duration)||v.duration>180){URL.revokeObjectURL(url);throw new Error('vlong')}
  try{v.currentTime=Math.min(.3,v.duration/2);await new Promise(r=>{v.onseeked=r;setTimeout(r,3000)})}catch(e){}
  const w=v.videoWidth||640,h=v.videoHeight||360,k=Math.min(1,640/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.round(w*k);c.height=Math.round(h*k);
  let poster=null;try{c.getContext('2d').drawImage(v,0,0,c.width,c.height);poster=await new Promise(r=>c.toBlob(r,'image/webp',.8));if(poster&&poster.type!=='image/webp')poster=await new Promise(r=>c.toBlob(r,'image/jpeg',.8))}catch(e){}
  const type=baseType(file.type)||(/\.mov$/i.test(file.name)?'video/quicktime':'video/mp4');
  return {blob:file,url,w,h,d:Math.round(v.duration*10)/10,poster,type,ext:type==='video/quicktime'?'mov':type==='video/webm'?'webm':'mp4'};
}
async function sendVideo(p,caption){
  if(!curRoom)return;if(curRoom.o&&!friendList().includes(curRoom.o))return toast('You can only message friends');
  const room=curRoom.k,tid='tmp'+(++tmpId);if(p.poster)localUrl[tid+'-p']=URL.createObjectURL(p.poster);
  const meta={w:p.w,h:p.h,d:p.d,poster:p.poster?tid+'-p':null};
  const tmp={id:tid,room,by:me,t:caption||'',at:Date.now(),pend:true,kind:'video',path:tid,meta};msgs.push(tmp);drawMsgs();
  try{const path=await uploadMedia(p.blob,p.type,p.ext);let poster=null;
    if(p.poster){poster=path.replace(/\.[a-z0-9]+$/,'')+'-poster.'+(p.poster.type==='image/webp'?'webp':'jpg');
      const {error}=await sb.storage.from(BUCKET).upload(poster,p.poster,{contentType:p.poster.type,upsert:false,cacheControl:'31536000'});if(error)poster=null;else localUrl[poster]=localUrl[tid+'-p']}
    localUrl[path]=p.url;
    const {data,error}=await sb.from('locker_messages').insert({room,kind:'video',body:caption||'',media_path:path,media_meta:{w:p.w,h:p.h,d:p.d,poster}}).select().single();
    if(error){sb.storage.from(BUCKET).remove([path,poster].filter(Boolean)).catch(()=>{});throw error}
    const real=norm(data);lastMsg[room]=real;const ix=msgs.indexOf(tmp);if(ix>-1){if(msgs.some(x=>x.id===real.id))msgs.splice(ix,1);else msgs.splice(ix,1,real)}
    if(curRoom&&curRoom.k===room)drawMsgs();drawChat();
  }catch(e){const ix=msgs.indexOf(tmp);if(ix>-1)msgs.splice(ix,1);drawMsgs();dbFail(e,'Your video')}
}
function photoSheet(file){
  if(file&&/^video\//.test(file.type))return videoSheet(file);
  const d=document.createElement('div');d.className='dlg pvs';
  d.innerHTML=`<div><div class="pvimg"><div class="spin"></div></div><form class="pvf"><input class="inp" maxlength="500" placeholder="Add a caption" autocomplete="off"><button type="button" class="ib" data-x aria-label="Cancel">${ico('x')}</button><button class="send" aria-label="Send photo" disabled>${ico('send')}</button></form><p class="pvnote">Location info is removed from photos before they’re sent.</p></div>`;
  document.body.append(d);let prepared=null;
  const close=()=>{d.remove();if(prepared&&prepared.url)URL.revokeObjectURL(prepared.url)};
  d.onclick=e=>{if(e.target===d||e.target.closest('[data-x]'))close()};
  prepImage(file).then(p=>{p.url=URL.createObjectURL(p.blob);prepared=p;
    d.querySelector('.pvimg').innerHTML=`<img src="${p.url}" alt="Photo to send">`;d.querySelector('.send').disabled=false;
    if(matchMedia('(min-width:861px)').matches)d.querySelector('input').focus()})
   .catch(e=>{close();toast(e.message==='big'?'That photo is too big.':e.message==='type'?'That file isn’t a photo.':'Couldn’t open that photo.')});
  d.querySelector('form').onsubmit=e=>{e.preventDefault();if(!prepared)return;const cap=d.querySelector('input').value.trim();
    const p=prepared;prepared=null;d.remove();URL.revokeObjectURL(p.url);
    sendMedia('image',p.blob,p.type,p.type==='image/webp'?'webp':'jpg',{w:p.w,h:p.h},cap)};
}
function videoSheet(file){
  const d=document.createElement('div');d.className='dlg pvs';
  d.innerHTML=`<div><div class="pvimg"><div class="spin"></div></div><form class="pvf"><input class="inp" maxlength="500" placeholder="Add a caption" autocomplete="off"><button type="button" class="ib" data-x aria-label="Cancel">${ico('x')}</button><button class="send" aria-label="Send video" disabled>${ico('send')}</button></form><p class="pvnote">Videos up to 3 minutes and 50 MB.</p></div>`;
  document.body.append(d);let prepared=null;
  const close=()=>{d.remove();if(prepared)URL.revokeObjectURL(prepared.url)};
  d.onclick=e=>{if(e.target===d||e.target.closest('[data-x]'))close()};
  prepVideo(file).then(p=>{prepared=p;d.querySelector('.pvimg').innerHTML=`<video src="${p.url}" controls playsinline muted></video>`;d.querySelector('.send').disabled=false})
   .catch(e=>{d.remove();toast(e.message==='vbig'?'That video is too big (50 MB max).':e.message==='vlong'?'That video is too long (3 minutes max).':'Couldn’t open that video.')});
  d.querySelector('form').onsubmit=e=>{e.preventDefault();if(!prepared)return;const p=prepared;prepared=null;d.remove();sendVideo(p,d.querySelector('input').value.trim())};
}
$('#cPhoto').onclick=attachMenu;
$('#cFile').onchange=()=>{const f=$('#cFile').files[0];if(f)photoSheet(f)};
const isMediaFile=f=>/^(image|video)\//.test(f.type);
// paste or drop a photo straight into the chat
$('#cText').addEventListener('paste',e=>{const f=[...(e.clipboardData&&e.clipboardData.files||[])].find(f=>/^image\//.test(f.type));if(f){e.preventDefault();photoSheet(f)}});
$('#chat').addEventListener('dragover',e=>{if(curRoom&&[...e.dataTransfer.types].includes('Files')){e.preventDefault();$('#chat').classList.add('drop')}});
$('#chat').addEventListener('dragleave',e=>{if(e.target===$('#chat')||!$('#chat').contains(e.relatedTarget))$('#chat').classList.remove('drop')});
$('#chat').addEventListener('drop',e=>{$('#chat').classList.remove('drop');const f=[...e.dataTransfer.files].find(f=>/^(image|video)\//.test(f.type));if(f&&curRoom){e.preventDefault();photoSheet(f)}});

/* --- photo viewer --- */
function lightbox(src,alt,video){
  const d=document.createElement('div');d.className='lb';
  d.innerHTML=`<button class="ib lbx" aria-label="Close">${ico('x')}</button><div class="lbin">${video?`<video src="${src}" controls playsinline preload="auto"></video>`:`<img src="${src}" alt="${esc(alt)}">`}</div>`;
  const close=()=>{const v=d.querySelector('video');if(v)v.pause();d.classList.add('out');setTimeout(()=>d.remove(),220);removeEventListener('keydown',k);document.documentElement.classList.remove('lbopen')};
  const k=e=>{if(e.key==='Escape')close()};addEventListener('keydown',k);
  d.onclick=e=>{if(!e.target.closest('img,video'))close()};document.body.append(d);document.documentElement.classList.add('lbopen');
  const v=d.querySelector('video');if(v){const p=v.play();if(p)p.catch(()=>{})}
  d.querySelector('.lbx').focus({preventScroll:true});
}

/* --- voice recording --- */
// Every voice note is converted to MP3 before sending, because MP3 plays on every phone, tablet and browser.
let lameP=null;
function loadLame(){return lameP||(lameP=new Promise((res,rej)=>{if(window.lamejs&&lamejs.Mp3Encoder)return res();const sc=document.createElement('script');sc.src='js/vendor/lame.min.js?v=1';sc.onload=()=>res();sc.onerror=()=>{lameP=null;rej(new Error('lame'))};document.head.append(sc)}))}
async function toMp3(blob){
  await loadLame();
  const AC=window.AudioContext||window.webkitAudioContext,ac=new AC(),data=await blob.arrayBuffer();
  const audio=await new Promise((res,rej)=>{const p=ac.decodeAudioData(data,res,rej);if(p&&p.then)p.then(res,rej)});try{ac.close()}catch(e){}
  const rate=22050,len=Math.max(1,Math.ceil(audio.duration*rate)),OAC=window.OfflineAudioContext||window.webkitOfflineAudioContext,oc=new OAC(1,len,rate);
  const src=oc.createBufferSource();src.buffer=audio;src.connect(oc.destination);src.start(0);
  const out=await new Promise((res,rej)=>{oc.oncomplete=e=>res(e.renderedBuffer);const p=oc.startRendering();if(p&&p.then)p.then(res,rej)});
  const f=out.getChannelData(0),pcm=new Int16Array(f.length);for(let i=0;i<f.length;i++){const v=Math.max(-1,Math.min(1,f[i]));pcm[i]=v<0?v*32768:v*32767}
  const enc=new lamejs.Mp3Encoder(1,rate,64),parts=[];
  for(let i=0;i<pcm.length;i+=1152){const d=enc.encodeBuffer(pcm.subarray(i,i+1152));if(d.length)parts.push(new Uint8Array(d))}
  const e=enc.flush();if(e.length)parts.push(new Uint8Array(e));
  const mp3=new Blob(parts,{type:'audio/mpeg'});if(mp3.size<200)throw new Error('empty');return mp3;
}
let rec=null;
const recSupported=()=>!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia&&window.MediaRecorder);
async function startRec(){
  if(rec||!curRoom)return;
  if(!recSupported())return toast('Voice notes aren’t supported in this browser');
  if(curRoom.o&&!friendList().includes(curRoom.o))return toast('You can only message friends');
  let stream;try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})}
  catch(e){return toast(e&&e.name==='NotAllowedError'?'Allow microphone access to send voice notes':'Couldn’t start the microphone')}
  const mime=['audio/mp4;codecs=mp4a.40.2','audio/mp4','audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(t))||'';
  let mr;try{mr=new MediaRecorder(stream,mime?{mimeType:mime,audioBitsPerSecond:48000}:undefined)}catch(e){stream.getTracks().forEach(t=>t.stop());return toast('Couldn’t start recording')}
  const chunks=[];mr.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};
  let ctx=null,an=null,buf=null;
  try{ctx=new (window.AudioContext||window.webkitAudioContext)();const s=ctx.createMediaStreamSource(stream);an=ctx.createAnalyser();an.fftSize=1024;s.connect(an);buf=new Uint8Array(an.fftSize)}catch(e){}
  rec={mr,stream,chunks,ctx,an,buf,t0:performance.now(),levels:[],room:curRoom.k,raf:0};
  mr.start(250);
  $('#cForm').classList.add('hide');$('#cRec').classList.add('on');setTyping(false);
  const cv=$('#cRecWave'),g=cv.getContext('2d');
  const loop=()=>{if(!rec)return;const el=(performance.now()-rec.t0)/1000;$('#cRecT').textContent=fmtDur(el);
    let lv=.04;if(an){an.getByteTimeDomainData(buf);let s=0;for(let i=0;i<buf.length;i++){const v=(buf[i]-128)/128;s+=v*v}lv=Math.min(1,Math.sqrt(s/buf.length)*3.2)}
    rec.levels.push(lv);
    const W=cv.clientWidth,H=cv.clientHeight,r=devicePixelRatio||1;if(cv.width!==W*r){cv.width=W*r;cv.height=H*r}
    g.setTransform(r,0,0,r,0,0);g.clearRect(0,0,W,H);g.fillStyle=getComputedStyle(cv).color;
    const bw=3,gap=2,n=Math.floor(W/(bw+gap)),L=rec.levels;
    for(let i=0;i<n;i++){const v=L[L.length-n+i];if(v==null)continue;const bh=Math.max(3,v*(H-4));g.beginPath();g.roundRect(i*(bw+gap),(H-bh)/2,bw,bh,1.5);g.fill()}
    if(el>=120){stopRec(true);return}
    rec.raf=requestAnimationFrame(loop)};
  loop();
}
function stopRec(send){
  if(!rec)return;const r=rec;rec=null;cancelAnimationFrame(r.raf);
  const dur=(performance.now()-r.t0)/1000;
  $('#cRec').classList.remove('on');$('#cForm').classList.remove('hide');
  r.mr.onstop=()=>{r.stream.getTracks().forEach(t=>t.stop());if(r.ctx)r.ctx.close().catch(()=>{});
    if(!send)return;
    if(dur<0.7)return toast('Hold on a bit longer to record a voice note');
    const type=baseType(r.mr.mimeType)||'audio/webm',blob=new Blob(r.chunks,{type});
    if(blob.size>6*1024*1024)return toast('That voice note is too long');
    const N=36,L=r.levels,peaks=[];for(let i=0;i<N;i++){const a=Math.floor(i*L.length/N),b=Math.max(a+1,Math.floor((i+1)*L.length/N));let m=0;for(let j=a;j<b;j++)m=Math.max(m,L[j]||0);peaks.push(m)}
    const top=Math.max(.15,...peaks);
    if(!curRoom||curRoom.k!==r.room)return toast('Voice note cancelled');
    const meta={d:Math.round(dur*10)/10,p:peaks.map(v=>Math.round(v/top*100)/100)};
    toMp3(blob).then(mp3=>sendMedia('voice',mp3,'audio/mpeg','mp3',meta,''))
      .catch(()=>sendMedia('voice',blob,type,type.includes('mp4')?'m4a':type.includes('ogg')?'ogg':'webm',meta,''));
  };
  try{r.mr.stop()}catch(e){r.mr.onstop()}
}
$('#cMic').onclick=startRec;
$('#cRecX').onclick=()=>stopRec(false);
$('#cRecGo').onclick=()=>stopRec(true);
addEventListener('keydown',e=>{if(rec&&e.key==='Escape')stopRec(false)});

/* --- voice playback (one at a time) --- */
const player=new Audio();player.preload='none';let playing=null,speed=1,vraf=0;
function voiceEls(id){return $$(`.mvoice[data-v="${CSS.escape(String(id))}"]`)}
function paintVoice(id){const m=msgs.find(x=>String(x.id)===String(id));if(!m)return;
  const d=(m.meta&&m.meta.d)||player.duration||0,act=playing===String(id),p=act&&d?Math.min(1,player.currentTime/d):0;
  voiceEls(id).forEach(el=>{el.classList.toggle('play',act&&!player.paused);el.style.setProperty('--p',p);
    const bars=el.querySelectorAll('.vw i'),k=Math.round(p*bars.length);bars.forEach((b,i)=>b.classList.toggle('on',i<k));
    el.querySelector('.vt').textContent=fmtDur(act&&player.currentTime>0?player.currentTime:d);el.querySelector('.vs').textContent=speed+'×'})}
function tickVoice(){if(playing)paintVoice(playing);if(playing&&!player.paused)vraf=requestAnimationFrame(tickVoice)}
function toggleVoice(id){const m=msgs.find(x=>String(x.id)===String(id));if(!m)return Promise.resolve();
  if(playing===String(id)){if(player.paused){player.play().catch(()=>{})}else player.pause();return Promise.resolve()}
  if(playing){const old=playing;playing=null;player.pause();paintVoice(old)}
  const src=mediaSrc(m.path);
  if(!src){toast('Loading voice note… tap play again');return signPaths([m.path]).then(()=>{if(!mediaSrc(m.path))toast('Couldn’t load that voice note')})}
  playing=String(id);player.src=src;player.playbackRate=speed;
  const p=player.play();paintVoice(id);
  return Promise.resolve(p).catch(e=>{playing=null;paintVoice(id);toast(e&&e.name==='NotSupportedError'?'This voice note’s format won’t play on this device':'Couldn’t play that voice note')})}
player.onplay=()=>{cancelAnimationFrame(vraf);player.playbackRate=speed;tickVoice()};
player.onerror=()=>{if(!playing)return;const id=playing;playing=null;paintVoice(id);toast('This voice note’s format won’t play on this device')};
player.onpause=()=>{if(playing)paintVoice(playing)};
player.onended=()=>{const id=playing;playing=null;if(id)paintVoice(id)};
function seekVoice(id,frac){if(playing!==String(id)){toggleVoice(id).then(()=>{const f=()=>{player.currentTime=frac*(player.duration||0)};if(player.readyState>0)f();else player.addEventListener('loadedmetadata',f,{once:true})});return}
  const d=player.duration||0;if(d)player.currentTime=frac*d;paintVoice(id)}
function cycleSpeed(){speed=speed===1?1.5:speed===1.5?2:1;player.playbackRate=speed;$$('.mvoice .vs').forEach(e=>e.textContent=speed+'×')}

/* --- bubble markup --- */
function mediaBody(m,blurIt){
  if(m.kind==='poll')return pollBody(m);
  if(m.kind==='invite')return inviteBody(m);
  if(m.kind==='image'){const w=(m.meta&&m.meta.w)||4,h=(m.meta&&m.meta.h)||3,src=mediaSrc(m.path);
    return `<div class="mimg${blurIt?' blur':''}${m.pend?' up':''}" data-img="${esc(m.id)}" style="aspect-ratio:${w}/${h}">${src?`<img src="${esc(src)}" alt="Photo from ${esc(pname(m.by))}" loading="lazy" decoding="async">`:''}${blurIt?`<button class="reveal" data-reveal="${esc(m.id)}">${ico('eye')}Tap to view</button>`:''}${m.pend?'<span class="spin"></span>':''}</div>${m.t?`<p>${esc(m.t)}</p>`:''}`}
  if(m.kind==='video'){const w=(m.meta&&m.meta.w)||16,h=(m.meta&&m.meta.h)||9,ps=m.meta&&m.meta.poster?mediaSrc(m.meta.poster):'';
    return `<div class="mimg mvid${blurIt?' blur':''}${m.pend?' up':''}" data-vid="${esc(m.id)}" style="aspect-ratio:${w}/${h}">${ps?`<img src="${esc(ps)}" alt="Video from ${esc(pname(m.by))}" loading="lazy" decoding="async">`:''}${blurIt?`<button class="reveal" data-reveal="${esc(m.id)}">${ico('eye')}Tap to view</button>`:m.pend?'<span class="spin"></span>':`<span class="vplay">${ico('play')}</span>`}<span class="vdur">${fmtDur(m.meta&&m.meta.d)}</span></div>${m.t?`<p>${esc(m.t)}</p>`:''}`}
  if(m.kind==='voice'){const peaks=(m.meta&&Array.isArray(m.meta.p)?m.meta.p:[]).slice(0,48),d=m.meta&&m.meta.d;
    const act=playing===String(m.id);
    return `<div class="mvoice${act&&!player.paused?' play':''}${m.pend?' up':''}" data-v="${esc(m.id)}"><button class="vp" data-vplay="${esc(m.id)}" aria-label="Play voice note">${m.pend?'<span class="spin"></span>':`<svg class="i ip"><use href="#i-play"/></svg><svg class="i ipa"><use href="#i-pause"/></svg>`}</button><div class="vw" data-vseek="${esc(m.id)}">${(peaks.length?peaks:Array(36).fill(.3)).map(v=>`<i style="height:${Math.round(14+Math.max(0,Math.min(1,+v||0))*86)}%"></i>`).join('')}</div><span class="vt">${fmtDur(d)}</span><button class="vs" data-vspeed aria-label="Playback speed">${speed}×</button></div>`}
  const sr=m.meta&&m.meta.sr?`<span class="sref">${ico('story')}${m.by===me?'You replied to their story':'Replied to your story'}${m.meta.sb?' · “'+esc(String(m.meta.sb).slice(0,40))+'”':''}</span>`:'';
  return `${sr}<p tabindex="0">${esc(m.t)}</p>`;
}

/* ---------- chat ---------- */
let chatReady=false,chatInitP=null,chatErr='',profiles={},friends=[],blocks=new Set(),curRoom=null,msgs=[],seen=new Set(),ctab='chats',
  lastMsg={},online=new Set(),typingIn={},pres=null,dbChan=null,typingT=0,typingOff,loadingRoom=false,roomTimer,roomToken=0,yrCount=0,tmpId=0,groups={},gmembers={},reads={},sentRead={},myNotifyYear=false;
const gKey=()=>'g:'+user.school+'|'+user.year;
const dKey=o=>'d:'+[me,o].sort().join(':');
const isG=k=>k.startsWith('g:');
const cKey=id=>'c:'+id,isC=k=>k.startsWith('c:');
const myRooms=()=>[...allFriends().map(dKey),...Object.keys(groups).map(cKey)];
function closeRoom(){curRoom=null;msgs=[];$('#chat').classList.remove('open','focus');drawChat();drawNoRoom()}
function drawNoRoom(){$('#chat').classList.add('noroom');$('#cHead').innerHTML='';$('#cMsgs').innerHTML=`<div class="mempty"><b>Pick a chat</b>Choose a friend or group to start talking.</div>`}
const pr=id=>profiles[id]||{};
const pname=id=>pr(id).name||'Someone';
const norm=m=>({ca:m.created_at,id:m.id,room:m.room,by:m.sender,t:m.body||'',at:Date.parse(m.created_at),kind:m.kind||'text',path:m.media_path||null,meta:m.media_meta||null});
async function ensureProfiles(ids){const need=[...new Set(ids)].filter(id=>id&&!profiles[id]);if(!need.length)return;
  const {data}=await sb.from('locker_profiles').select('id,username,name,school,year,avatar_path').in('id',need.slice(0,200));(data||[]).forEach(p=>profiles[p.id]=p)}
const otherOf=f=>f.requester===me?f.addressee:f.requester;
let staff=new Set();
const isStaff=id=>staff.has(id);
const staffTag=id=>isStaff(id)?' <span class="stafftag">Admin</span>':'';
function allFriends(){return friends.filter(f=>f.status==='accepted').map(otherOf).filter(id=>!blocks.has(id))}
// admin accounts are friends with everyone, but only show up once they've messaged you
function friendList(){return allFriends().filter(id=>!isStaff(id)||isStaff(me)||!!lastMsg[dKey(id)])}
const pendIn=()=>friends.filter(f=>f.status==='pending'&&f.addressee===me&&!blocks.has(f.requester));
const pendOut=()=>friends.filter(f=>f.status==='pending'&&f.requester===me);
function relation(id){if(blocks.has(id))return 'blocked';if(friendList().includes(id))return 'friend';if(pendOut().some(r=>r.addressee===id))return 'sent';if(pendIn().some(r=>r.requester===id))return 'got';return ''}
async function checkBanned(){const {data}=await sb.from('locker_bans').select('reason,created_at').eq('user_id',me).maybeSingle();if(!data)return false;isBanned=true;
  try{await sb.auth.signOut()}catch(e){}banGate(data);return true}
const fmtDay=t=>new Date(t).toLocaleDateString([],{day:'numeric',month:'long',year:'numeric'});
// full-screen notice when an account is banned, with the reason an admin gave
function banGate(b){$$('.gate').forEach(x=>x.remove());const d=document.createElement('div');d.className='gate ban';d.setAttribute('role','alertdialog');d.setAttribute('aria-modal','true');
  d.innerHTML=`<div><span class="gic">${ico('block')}</span><h2>You’ve been banned from Locker</h2><p class="gwhy"><b>Reason</b>${b&&b.reason?esc(b.reason):'An admin didn’t give a reason.'}</p>${b&&b.created_at?`<p class="gmut">Banned on ${esc(fmtDay(b.created_at))}</p>`:''}<p class="gmut">If you think this is a mistake, speak to the person who runs Locker.</p><button class="btn" data-x>OK</button></div>`;
  d.querySelector('[data-x]').onclick=()=>location.replace(location.pathname);document.body.append(d);d.querySelector('[data-x]').focus()}
// accounts an admin merged into another one: the old login says where everything went, with a button into the kept account
async function mergedCheck(session){let r;try{r=await callAccount({action:'merged_info'},session.access_token)}catch(e){return false}
  if(!r||!r.ok)return false;document.body.classList.remove('boot');mergedGate(r);return true}
function mergedGate(r){$$('.gate').forEach(x=>x.remove());const d=document.createElement('div');d.className='gate merged';d.setAttribute('role','alertdialog');d.setAttribute('aria-modal','true');
  const o='@'+esc(r.oldUsername),n='@'+esc(r.username);
  d.innerHTML=`<div><span class="gic">${ico('user')}</span><h2>This account has moved</h2><p class="gmut">An admin joined <b>${o}</b> into <b>${n}</b>${r.name?` (${esc(r.name)})`:''}. Your friends, chats, streaks and game saves from ${o} are all on ${n} now.</p><p class="gmut">${o} can’t be used any more. Carry on as ${n}: you won’t need its password, and you can set a new one after.</p><div class="err" role="alert"></div><div class="gbtns"><button class="btn ghost" data-out>Log out</button><button class="btn" data-mcont>Continue as ${n}</button></div></div>`;
  const go=d.querySelector('[data-mcont]'),err=d.querySelector('.err'),label=go.textContent;
  d.querySelector('[data-out]').onclick=async()=>{try{await sb.auth.signOut()}catch(e){}location.replace(location.pathname)};
  go.onclick=async()=>{go.disabled=true;go.textContent='Logging in…';err.textContent='';
    const {data:{session}}=await sb.auth.getSession();const x=await callAccount({action:'merged_login'},session&&session.access_token);
    if(!x||!x.ok){go.disabled=false;go.textContent=label;err.textContent=(x&&x.error)||'That didn’t work. Try again.';return}
    try{await sb.auth.signOut()}catch(e){}
    let v=await sb.auth.verifyOtp({token_hash:x.tokenHash,type:'email'});
    if(v.error)v=await sb.auth.verifyOtp({token_hash:x.tokenHash,type:'magiclink'});
    const uid=v.data&&(v.data.user||(v.data.session&&v.data.session.user));
    if(v.error||!uid){err.textContent=`Couldn’t log you in. Log in as ${'@'+r.username} with its username and password.`;go.textContent='Back to log in';go.disabled=false;go.onclick=()=>location.replace(location.pathname);return}
    store.set('locker:freepw:'+uid.id,Date.now()+20*36e5);d.remove();
    if(await loadMe(true))setTimeout(freePwPrompt,1600);else location.replace(location.pathname)};
  document.body.append(d);go.focus()}
// right after moving over from a merged account, they can set this account's password without knowing the old one
const freePw=()=>!!me&&store.get('locker:freepw:'+me,0)>Date.now();
function freePwPrompt(){if(!freePw())return;const d=document.createElement('div');d.className='dlg';
  d.innerHTML=`<div><h3>Set a password for @${esc(user.username)}</h3><p>You don’t need its old password. Pick a new one so you can log in to @${esc(user.username)} next time.</p><form><div class="field"><input class="inp" type="password" autocomplete="new-password" placeholder="At least 6 characters" maxlength="72" aria-label="New password"></div><div class="err" role="alert"></div><div class="ctr"><button type="button" class="btn ghost sm" data-later>Later</button><button class="btn sm">Save password</button></div></form></div>`;
  const f=d.querySelector('form'),inp=f.querySelector('input'),er=f.querySelector('.err');
  d.querySelector('[data-later]').onclick=()=>{d.remove();toast('You can set it any time on your Profile page today')};
  f.onsubmit=async e=>{e.preventDefault();er.textContent='';const r=await setFreePw(inp.value,f.querySelector('.btn:not(.ghost)'));if(r)return er.textContent=r;d.remove()};
  document.body.append(d);inp.focus()}
async function setFreePw(nw,b){if(nw.length<6)return 'New password needs 6+ characters.';
  busy(b,true,'Saving…');const {error}=await sb.auth.updateUser({password:nw});busy(b,false);
  if(error)return /same/i.test(error.message)?'Pick a different password.':/reauth|nonce/i.test(error.message)?'For safety, ask an admin to reset your password instead.':'Couldn’t update your password. Try again.';
  store.del('locker:freepw:'+me);toast('Password updated');return ''}
// warnings: Locker stays locked until the person agrees not to do it again
async function checkWarnings(){const {data}=await sb.from('locker_warnings').select('id,reason,created_at').eq('user_id',me).is('acknowledged_at',null).order('created_at');if(data&&data.length)warnGate(data)}
function warnGate(ws){$$('.gate.warn').forEach(x=>x.remove());const d=document.createElement('div');d.className='gate warn';d.setAttribute('role','alertdialog');d.setAttribute('aria-modal','true');
  d.innerHTML=`<div><span class="gic">${ico('flag')}</span><h2>You’ve been given a warning</h2><p class="gmut">An admin has warned you about something you did on Locker.</p>${ws.map(w=>`<p class="gwhy"><b>Reason · ${esc(fmtDay(w.created_at))}</b>${esc(w.reason)}</p>`).join('')}
    <label class="gchk"><input type="checkbox"><span>I understand, and I won’t do it again.</span></label><p class="gmut">If it happens again, your account could be banned.</p>
    <div class="gbtns"><button class="btn ghost" data-out>Log out</button><button class="btn" data-ok disabled>I agree</button></div></div>`;
  const cb=d.querySelector('input'),ok=d.querySelector('[data-ok]');cb.onchange=()=>ok.disabled=!cb.checked;
  ok.onclick=async()=>{ok.disabled=true;const {error}=await sb.rpc('locker_ack_warnings');if(error){ok.disabled=false;return toast('That didn’t work. Check your connection and try again.')}d.remove();toast('Thanks. You can use Locker again.')};
  d.querySelector('[data-out]').onclick=async()=>{try{await sb.auth.signOut()}catch(e){}location.replace(location.pathname)};
  document.body.append(d)}
// hears about bans and warnings straight away, even while someone is using Locker
let guardChan=null;
function startGuard(){if(guardChan)return;guardChan=sb.channel('locker-guard-'+me)
  .on('postgres_changes',{event:'INSERT',schema:'public',table:'locker_bans',filter:'user_id=eq.'+me},()=>checkBanned())
  .on('postgres_changes',{event:'INSERT',schema:'public',table:'locker_warnings',filter:'user_id=eq.'+me},()=>checkWarnings())
  .on('postgres_changes',{event:'INSERT',schema:'public',table:'locker_merges',filter:'old_id=eq.'+me},()=>location.reload())
  .subscribe();
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&me&&!isBanned){checkBanned().then(b=>{if(!b)checkWarnings()});
    sb.from('locker_profiles').select('id').eq('id',me).maybeSingle().then(r=>{if(!r.error&&!r.data)location.reload()})}})}
function dbFail(e,what){const m=(e&&e.message)||'';if(/paused right now/i.test(m))toast(site.lockdown_on?'Locker is in lockdown, so nothing new can be posted right now.':'Locker is paused right now. Try again later.');else if(/inappropriate/i.test(m))toast('That name isn’t allowed. Please pick something else.');else if(/slow down/i.test(m))toast(/message|photo|video|voice|poll|invite|reply|picture/i.test(what||'')||!what?'You’re sending messages too fast. Wait a moment.':'You’re doing that too much. Try again later.');else if(e&&(e.code==='42501'||/row-level security/i.test(m))){checkBanned().then(b=>{if(!b)toast((what||'That')+' didn’t go through. Try again.')})}else if(!navigator.onLine)toast('You’re offline. Check your connection.');else toast((what||'That')+' didn’t go through. Try again.')}
async function loadFriends(){sb.rpc('locker_staff_ids').then(r=>{if(r.data){staff=new Set(r.data.map(x=>typeof x==='string'?x:x.locker_staff_ids));drawChat()}});const {data,error}=await sb.from('locker_friendships').select('*');if(error)throw error;friends=data||[];await ensureProfiles(friends.flatMap(f=>[f.requester,f.addressee]))}
async function loadBlocks(){const {data}=await sb.from('locker_blocks').select('blocked');blocks=new Set((data||[]).map(b=>b.blocked))}
async function loadLast(){const rooms=myRooms();const {data}=await sb.rpc('locker_last_messages',{rooms});
  lastMsg={};(data||[]).forEach(m=>{if(!blocks.has(m.sender))lastMsg[m.room]=norm(m)});await ensureProfiles((data||[]).map(m=>m.sender))}
async function loadYear(){const {count}=await sb.from('locker_profiles').select('id',{count:'exact',head:true}).eq('school',user.school).eq('year',user.year);yrCount=count||0}
function refreshChat(){drawChat();navBadge();if($('.add'))drawAdd()}
function chatInit(){
  if(chatInitP)return chatInitP;
  return chatInitP=(async()=>{
    await Promise.all([loadFriends(),loadBlocks(),loadYear(),loadGroups(),loadMyReads(),loadMutes(),sb.from('locker_profiles').select('notify_year').eq('id',me).maybeSingle().then(r=>{myNotifyYear=!!(r.data&&r.data.notify_year)})]);await loadLast();
    chatReady=true;chatErr='';
    dbChan=sb.channel('locker-db')
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'locker_messages'},p=>onNewMsg(p.new))
      .on('postgres_changes',{event:'DELETE',schema:'public',table:'locker_messages'},p=>onDelMsg(p.old))
      .on('postgres_changes',{event:'*',schema:'public',table:'locker_friendships'},async()=>{await loadFriends();await loadLast();refreshChat()})
      .on('postgres_changes',{event:'*',schema:'public',table:'locker_groups'},p=>{const r=p.new&&p.new.id?p.new:p.old;if(p.eventType!=='DELETE'||(r&&groups[r.id]))groupsChanged()})
      .on('postgres_changes',{event:'*',schema:'public',table:'locker_group_members'},p=>{const r=p.eventType==='DELETE'?p.old:p.new;if(!r||r.user_id===me||groups[r.group_id])groupsChanged()})
      .on('postgres_changes',{event:'*',schema:'public',table:'locker_reads'},p=>onRead(p.new))
      .on('postgres_changes',{event:'*',schema:'public',table:'locker_poll_votes'},p=>onVote(p.eventType,p.eventType==='DELETE'?p.old:p.new))
      .on('postgres_changes',{event:'*',schema:'public',table:'locker_mutes'},()=>loadMutes().then(refreshChat))
      .on('postgres_changes',{event:'*',schema:'public',table:'locker_stories'},p=>{if(p.eventType!=='DELETE'||Object.values(stories).flat().some(x=>p.old&&x.id===p.old.id))storiesChanged()})
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'locker_story_views'},p=>{const s=curStory();if(s&&p.new&&p.new.story_id===s.id&&s.user_id===me)storyViewers(s,true)})
      .subscribe();
    pres=sb.channel('locker-presence',{config:{presence:{key:me},broadcast:{self:false}}});
    let healT=0;
    pres.on('presence',{event:'sync'},async()=>{const st=pres.presenceState(),on=new Set(Object.keys(st));
      if(showOnline&&!st[me]&&!healT)healT=setTimeout(()=>{healT=0;pres.track({on:1}).catch(()=>{})},1500);
      const changed=[...on].sort().join()!==[...online].sort().join();online=on;
      if(changed){await ensureProfiles([...on]);drawChat();if($('.onl'))drawOnlineSheet()}})
      .on('broadcast',{event:'typing'},({payload:p})=>{if(!p||p.u===me||typeof p.u!=='string')return;
        if(typeof p.r==='string')typingIn[p.u]={r:p.r,until:Date.now()+6000};else delete typingIn[p.u];drawTyping()})
      .subscribe(s=>{if(s==='SUBSCRIBED'&&showOnline)pres.track({on:1}).catch(()=>{})});
    if($('#v-chat').classList.contains('on')){if(curRoom)openRoom(curRoom,true);else closeRoom()}
    refreshChat();openPendingRoom();pushBoot();loadStories();
  })().catch(e=>{chatInitP=null;chatErr='err';drawChat()});
}
async function onNewMsg(raw){
  if(!raw||blocks.has(raw.sender))return;const m=norm(raw);delete typingIn[m.by];drawTyping();await ensureProfiles([m.by]);
  lastMsg[m.room]=m;
  if(curRoom&&curRoom.k===m.room&&!msgs.some(x=>x.id===m.id)){
    const tmp=m.by===me&&msgs.find(x=>x.pend&&x.t===m.t&&(x.kind||'text')===m.kind);if(tmp&&localUrl[tmp.id]&&m.path)localUrl[m.path]=localUrl[tmp.id];if(tmp)msgs.splice(msgs.indexOf(tmp),1,m);else msgs.push(m);
    if(chatVisible())markRead(m.room);drawMsgs()}
  else if(m.by!==me)inAppBanner(m);
  drawChat();navBadge();
}
function onDelMsg(old){if(!old)return;const i=msgs.findIndex(x=>x.id===old.id);if(i>-1){msgs.splice(i,1);drawMsgs()}
  Object.keys(lastMsg).forEach(k=>{if(lastMsg[k]&&lastMsg[k].id===old.id)loadLast().then(drawChat)})}
function renderChat(){
  if(!chatReady){chatInit();drawChat();return}
  if(!curRoom||curRoom.g)closeRoom();else{drawChat();drawMsgs()}
}
async function openRoom(room,quiet){
  curRoom=room;$('#chat').classList.remove('noroom');msgs=[];seen=new Set();loadingRoom=true;loadReads(room.k);const tok=++roomToken;markRead(room.k);navBadge();setTyping(false);drawTyping();
  if(!quiet)$('#chat').classList.add('open');
  drawChat();drawMsgs();
  clearTimeout(roomTimer);roomTimer=setTimeout(()=>{if(loadingRoom&&tok===roomToken){loadingRoom=false;drawMsgs('slow')}},10000);
  const {data,error}=await sb.from('locker_messages').select('*').eq('room',room.k).order('created_at',{ascending:false}).limit(100);
  if(tok!==roomToken)return;
  loadingRoom=false;clearTimeout(roomTimer);
  if(error){drawMsgs('err');return}
  await ensureProfiles(data.map(m=>m.sender));
  const fresh=data.reverse().map(norm).filter(m=>!blocks.has(m.by));
  const extra=msgs.filter(m=>!fresh.some(f=>f.id===m.id));msgs=[...fresh,...extra];
  drawMsgs();
  if(matchMedia('(min-width:861px)').matches)setTimeout(()=>$('#cText').focus({preventScroll:true}),60);
}
const avInner=id=>{const p=pr(id).avatar_path;return esc(initials(pname(id)))+(p?`<img data-avp="${esc(p)}" alt="">`:'')};
const avatar=(id,cls='')=>`<div class="avw${online.has(id)?' live':''}"><div class="av ${cls}${pr(id).avatar_path?' pic':''}">${avInner(id)}</div><i class="dot"></i></div>`;
const readKey=()=>'locker:read:'+me;
const isUnread=k=>{const l=lastMsg[k];return !!l&&l.by!==me&&l.at>(store.get(readKey(),{})[k]||0)};
function markRead(k){const r=store.get(readKey(),{});r[k]=Date.now();store.set(readKey(),r);pushRead(k)}
function ago(t){const d=(Date.now()-t)/6e4;return d<1?'now':d<60?Math.floor(d)+'m':d<1440?Math.floor(d/60)+'h':new Date(t).toLocaleDateString([],{day:'numeric',month:'short'})}
function preview(k){const l=lastMsg[k];if(!l)return null;const body=l.kind==='poll'?'Poll: '+l.t:l.kind==='invite'?'Game invite · '+gameOf(l.meta&&l.meta.g).n:l.kind==='image'?'Photo'+(l.t?' · '+l.t:''):l.kind==='video'?'Video'+(l.t?' · '+l.t:''):l.kind==='voice'?'Voice note · '+fmtDur(l.meta&&l.meta.d):l.t;return (l.by===me?'You: ':isG(k)||isC(k)?pname(l.by).split(' ')[0]+': ':'')+body}
const chatVisible=()=>$('#v-chat').classList.contains('on')&&document.visibilityState==='visible';
function navBadge(){const c=!!user&&chatReady?pendIn().length+myRooms().filter(k=>isUnread(k)&&!isMuted(k)&&!(curRoom&&curRoom.k===k&&chatVisible())).length:0;$('#navBadge').classList.toggle('on',c>0);setUnreadCount(c);drawBell()}
let typingTick=0;
/* ---------- notification inbox (the bell on Home) and admin announcements ----------
   The bell lists announcements, friend requests and unread chats. Its red count is everything new since you last
   opened it (announcements) plus anything still waiting (requests, unread chats). Announcements come from
   locker_announcements, which only lets each person see the ones sent to everyone or to their year. */
let inbox={ann:[],seen:0,ready:false},annChan=null;
const annNew=()=>inbox.ann.filter(a=>Date.parse(a.created_at)>inbox.seen);
function bellItems(){const ready=!!user&&typeof chatReady!=='undefined'&&chatReady;
  return {rq:ready?pendIn():[],un:ready?myRooms().filter(k=>isUnread(k)&&!isMuted(k)).sort((a,b)=>(lastMsg[b]||{}).at-(lastMsg[a]||{}).at):[]}}
function bellCount(){const {rq,un}=bellItems();return annNew().length+rq.length+un.length}
function drawBell(){const b=$('#hmBell');if(!b)return;const n=bellCount();let i=b.querySelector('i');
  if(!i){i=document.createElement('i');b.append(i)}i.textContent=n>99?'99+':n;b.classList.toggle('has',n>0);b.setAttribute('aria-label',n?`Notifications, ${n} new`:'Notifications')}
async function loadInbox(){if(!sb||!me)return;
  const since=new Date(Date.now()-30*864e5).toISOString();
  const [a,st]=await Promise.all([sb.from('locker_announcements').select('*').gte('created_at',since).order('created_at',{ascending:false}).limit(30),
    sb.from('locker_inbox_state').select('seen_at').maybeSingle()]);
  inbox.ann=a.data||[];inbox.seen=st.data?Date.parse(st.data.seen_at):Date.now()-3*864e5;inbox.ready=true;drawBell();
  // something was announced while you were away (in the last 3 days): show the newest one once
  const fresh=annNew().filter(x=>Date.now()-Date.parse(x.created_at)<3*864e5)[0];if(fresh)setTimeout(()=>annPop(fresh),1500);
  if(!annChan)annChan=sb.channel('locker-ann-'+me)
    .on('postgres_changes',{event:'INSERT',schema:'public',table:'locker_announcements'},p=>{const x=p.new;if(!x||inbox.ann.some(y=>y.id===x.id))return;inbox.ann.unshift(x);drawBell();refreshInbox();if(x.created_by!==me)annPop(x)})
    .on('postgres_changes',{event:'DELETE',schema:'public',table:'locker_announcements'},p=>{inbox.ann=inbox.ann.filter(y=>y.id!==(p.old&&p.old.id));drawBell();refreshInbox()})
    .subscribe()}
function markInboxSeen(){inbox.seen=Date.now();drawBell();if(sb&&me)sb.from('locker_inbox_state').upsert({user_id:me,seen_at:new Date().toISOString()}).then(()=>{},()=>{})}
const annWho=a=>a.audience==='all'?'Everyone':a.audience.replace(/^year:/,'');
function annPop(a){if(!user||$('#annPop')||document.querySelector('.gate'))return;
  const d=document.createElement('div');d.className='dlg annpop';d.id='annPop';d.setAttribute('role','alertdialog');d.setAttribute('aria-modal','true');
  d.innerHTML=`<div><span class="annic">${ico('bell')}</span><small class="annby">Announcement from Locker · ${esc(ago(Date.parse(a.created_at)))}</small><h3>${esc(a.title)}</h3><p class="annbody">${esc(a.body)}</p><div class="ctr"><button class="btn" data-x>Got it</button></div></div>`;
  d.onclick=e=>{if(e.target.closest('[data-x]')){d.remove();markInboxSeen()}};document.body.append(d);d.querySelector('[data-x]').focus()}
let inboxEl=null;
function inboxHtml(){const {rq,un}=bellItems(),newIds=new Set(annNew().map(a=>a.id));
  const row=(attrs,icon,title,sub,when,isNew)=>`<button class="inrow${isNew?' new':''}" ${attrs}><span class="inic">${icon}</span><span class="intx"><b>${title}</b><small>${sub}</small></span>${when?`<span class="inwhen">${esc(when)}</span>`:''}</button>`;
  let h='';
  if(inbox.ann.length)h+=`<div class="inlab">Announcements</div>`+inbox.ann.map(a=>`<div class="inann${newIds.has(a.id)?' new':''}"><span class="inic">${ico('bell')}</span><div class="intx"><b>${esc(a.title)}</b><p>${esc(a.body)}</p><small>${esc(ago(Date.parse(a.created_at)))}${isAdmin?' · To '+esc(annWho(a)):''}</small></div>${isAdmin?`<button class="ib" data-anndel="${a.id}" aria-label="Delete announcement">${ico('trash')}</button>`:''}</div>`).join('');
  if(rq.length)h+=`<div class="inlab">Friend requests</div>`+rq.map(f=>row(`data-go="chat"`,avatar(f.requester),`${esc(pname(f.requester))}`,'Wants to be your friend',ago(Date.parse(f.created_at)),true)).join('');
  if(un.length)h+=`<div class="inlab">Unread chats</div>`+un.map(k=>row(`data-room="${esc(k)}"`,isC(k)?ico('chat'):avatar(k.slice(2).split(':').find(x=>x!==me)),esc(roomName(k)),esc(preview(k)||'New message'),lastMsg[k]?ago(lastMsg[k].at):'',true)).join('');
  if(!h)h=`<div class="inempty">${ico('check')}<b>You’re all caught up</b><small>New messages, friend requests and announcements show up here.</small></div>`;
  return h}
function refreshInbox(){if(inboxEl&&inboxEl.isConnected)inboxEl.querySelector('.inlist').innerHTML=inboxHtml()}
function openInbox(){if(inboxEl&&inboxEl.isConnected)return;
  inboxEl=sheetUp(`<h3>Notifications</h3><div class="inlist">${inboxHtml()}</div><div class="ctr"><button class="btn ghost sm" data-nset>${ico('bell')} Notification settings</button><button class="btn sm" data-x>Done</button></div>`,'inbox');
  markInboxSeen();
  inboxEl.onclick=async e=>{const d=inboxEl;if(closeOn(d,e))return;let el;
    if(el=e.target.closest('[data-anndel]')){if(!await ask('Delete this announcement?','It disappears for everyone.','Delete'))return;
      const {error}=await sb.from('locker_announcements').delete().eq('id',+el.dataset.anndel);if(error)return toast('Couldn’t delete it. Try again.');inbox.ann=inbox.ann.filter(a=>a.id!==+el.dataset.anndel);refreshInbox();drawBell();return}
    if(el=e.target.closest('[data-room]')){d.remove();return openRoomKey(el.dataset.room)}
    if(e.target.closest('[data-go]')){d.remove();return go('chat')}
    if(e.target.closest('[data-nset]')){d.remove();go('profile');setTimeout(()=>{const p=$('#pNotif');if(p)p.scrollIntoView({behavior:'smooth',block:'start'})},350)}}}
function drawTyping(){const t=$('#cTyping');if(!curRoom){t.classList.remove('on');return}
  const now=Date.now();Object.keys(typingIn).forEach(id=>{if(typingIn[id].until<now)delete typingIn[id]});
  clearTimeout(typingTick);if(Object.keys(typingIn).length)typingTick=setTimeout(drawTyping,1000);
  const who=Object.entries(typingIn).filter(([id,v])=>v.r===curRoom.k&&id!==me&&!blocks.has(id)).map(([id])=>pname(id).split(' ')[0]);
  t.classList.toggle('on',who.length>0);if(who.length)t.querySelector('em').textContent=who.length>2?'Several people are typing':who.join(' and ')+(who.length>1?' are':' is')+' typing'}
function setTyping(on){if(!pres)return;pres.send({type:'broadcast',event:'typing',payload:{u:me,r:on&&curRoom?curRoom.k:null}}).catch(()=>{})}
function drawChat(){homeLive();
  if(!user||!$('#v-chat').classList.contains('on'))return;
  $('#chSub').textContent=`${user.year} at ${user.school}`;
  const st=$('#cState');
  if(!chatReady){st.classList.add('on');st.innerHTML=chatErr?`<div><h3>Chat couldn’t load</h3><p>Check your connection, then try again.</p><button class="btn sm" id="cRetry" style="margin-top:14px">Try again</button></div>`:`<div><div class="spin"></div><p>Connecting…</p></div>`;
    if($('#cRetry'))$('#cRetry').onclick=()=>{chatErr='';drawChat();chatInit()};return}
  st.classList.remove('on');
  const fr=friendList(),pi=pendIn(),po=pendOut();
  $('#cBadge').textContent=pi.length;$('#cBadge').classList.toggle('on',pi.length>0);
  $$('#cTabs button').forEach(b=>b.classList.toggle('on',b.dataset.t===ctab));
  let h='';
  if(ctab==='chats'){
    h+=storyStrip()+pushBar()+onlineStrip();
    h+=``;if(0)h+=`<div class="clab">Year group</div><button class="ci ${gOn?'on':''} ${!gOn&&isUnread(gk)?'unread':''}" data-room="g"><div class="avw"><div class="av g">${esc(user.year)}</div></div><div><b>${esc(user.year)} general</b><small>${gl?esc(preview(gk)):`${yrCount} ${yrCount===1?'person':'people'} from your school`}</small></div><div class="meta">${gl?ago(gl.at):''}${muteIco(gk)}<i class="un"></i></div></button>`;
    const gids=Object.keys(groups),lg=id=>(lastMsg[cKey(id)]||{}).at||Date.parse(groups[id].created_at)||0;
    h+=`<div class="clab row">Groups · ${gids.length}<button class="clnew" id="cNewGroup">${ico('plus')}New group</button></div>`;
    h+=gids.length?gids.sort((a,b)=>lg(b)-lg(a)).map((id,i)=>{const k=cKey(id),on=curRoom&&curRoom.grp===id,l=lastMsg[k],n=(gmembers[id]||[]).length;
      return `<button class="ci ${on?'on':''} ${!on&&isUnread(k)?'unread':''}" style="animation-delay:${i*30}ms" data-grp="${esc(id)}">${grpAv(id)}<div><b>${esc(groups[id].name)}</b><small>${l?esc(preview(k)):n+' '+(n===1?'member':'members')}</small></div><div class="meta">${l?ago(l.at):''}${muteIco(k)}<i class="un"></i></div></button>`}).join('')
      :`<p class="cempty">Make a group chat with your friends.</p>`;
    h+=`<div class="clab">Friends · ${fr.length}</div>`;
    const la=id=>(lastMsg[dKey(id)]||{}).at||0;
    h+=fr.length?fr.sort((a,b)=>la(b)-la(a)||pname(a).localeCompare(pname(b))).map((id,i)=>{const k=dKey(id),on=curRoom&&curRoom.o===id,l=lastMsg[k];
      return `<button class="ci ${on?'on':''} ${!on&&isUnread(k)?'unread':''}" style="animation-delay:${i*30}ms" data-f="${esc(id)}">${avatar(id)}<div><b>${esc(pname(id))}${staffTag(id)}</b><small>${l?esc(preview(k)):online.has(id)?'Online now':'@'+esc(pr(id).username||'')+(pr(id).year?' · '+esc(pr(id).year):'')}</small></div><div class="meta">${l?ago(l.at):''}${muteIco(k)}<i class="un"></i></div></button>`}).join('')
      :`<p class="cempty">No friends yet. Tap Add friend to find people.</p>`;
  }else{
    h+=`<div class="clab">Received · ${pi.length}</div>`+(pi.length?pi.map(r=>`<div class="rq">${avatar(r.requester)}<div><b>${esc(pname(r.requester))}</b><small>@${esc(pr(r.requester).username||'')} · ${esc(pr(r.requester).year||'')} · ${esc(pr(r.requester).school||'')}</small></div><button class="ib" data-no="${r.id}" aria-label="Decline">${ico('x')}</button><button class="ib ok" data-yes="${r.id}" aria-label="Accept">${ico('check')}</button></div>`).join(''):`<p class="cempty">No requests right now.</p>`);
    h+=`<div class="clab">Sent · ${po.length}</div>`+(po.length?po.map(r=>`<div class="rq">${avatar(r.addressee)}<div><b>${esc(pname(r.addressee))}</b><small>Waiting for them to accept</small></div><button class="ib" data-no="${r.id}" aria-label="Cancel request">${ico('x')}</button></div>`).join(''):`<p class="cempty">You haven’t sent any requests.</p>`);
  }
  $('#cList').innerHTML=h;
  if(!curRoom)return;
  const g=curRoom.g,o=curRoom.o,grp=curRoom.grp;
  if((o&&!fr.includes(o))||(grp&&!groups[grp])){if(grp)toast('You’re not in that group any more');closeRoom();return}
  let av,title,sub;
  if(g){const n=yearOnline().length+(online.has(me)?1:0);av=`<div class="avw"><div class="av g">${esc(user.year)}</div></div>`;title=esc(user.year)+' general';sub=`${esc(user.school)} · <button class="lnk" id="cOnline">${n} online</button>`}
  else if(grp){const mem=gmembers[grp]||[],n=mem.filter(m=>m.user_id!==me&&online.has(m.user_id)).length;av=grpAv(grp);title=esc(groups[grp].name);sub=`<button class="lnk" id="cGInfo">${mem.length} ${mem.length===1?'member':'members'}${n?' · '+n+' online':''}</button>`}
  else{av=avatar(o);title=esc(pname(o))+staffTag(o);sub=online.has(o)?'Online':'@'+esc(pr(o).username||'')+(pr(o).school?' · '+esc(pr(o).school):'')}
  $('#cHead').innerHTML=`<button class="ib back" id="cBack" aria-label="Back">${ico('left')}</button>${av}<div><b>${title}${isMuted(curRoom.k)?' '+ico('belloff','i hm'):''}</b><small>${sub}</small></div>${isOwner?`<button class="ib" id="cClear" aria-label="Admin: clear this chat">${ico('shield')}</button>`:''}<button class="ib" id="cWho" aria-label="${g?'Chat options':grp?'Group info':'Friend options'}">${ico('dots')}</button>`;
  $('#cBack').onclick=e=>{e.stopPropagation();const c=$('#chat');if(innerWidth>860&&c.classList.contains('focus'))c.classList.remove('focus');else c.classList.remove('open')};
  if($('#cWho'))$('#cWho').onclick=()=>g?yearSheet():grp?groupSheet(grp):personSheet(o);
  if($('#cOnline'))$('#cOnline').onclick=onlineSheet;
  if($('#cGInfo'))$('#cGInfo').onclick=()=>groupSheet(grp);
  if($('#cClear'))$('#cClear').onclick=()=>adminClearRoom(curRoom.k,g?`${user.year} general`:grp?`the group ${groups[grp].name}`:`your chat with ${pname(o)}`);
}
function drawMsgs(state){
  if(!curRoom)return;const box=$('#cMsgs');
  if(state==='err'){box.innerHTML='<div class="mempty"><b>Couldn’t load messages</b>Check your connection and open the chat again.</div>';return}
  if(loadingRoom&&!msgs.length){box.innerHTML='<div class="mempty"><div class="spin"></div></div>';return}
  if(!msgs.length){box.innerHTML=`<div class="mempty"><b>${state==='slow'?'Still connecting…':'No messages yet'}</b>${state==='slow'?'Messages may take a moment to show up.':curRoom.g?`Say hi to everyone in ${esc(user.year)}.`:curRoom.grp?'Say hi to the group.':`Say hi to ${esc(pname(curRoom.o))}.`}</div>`;return}
  const near=!box.querySelector('.m')||box.scrollHeight-box.scrollTop-box.clientHeight<140;
  let h='',prev=null;const day=t=>new Date(t).toDateString(),today=day(Date.now()),yday=day(Date.now()-864e5);
  msgs.forEach((m,i)=>{const mine=m.by===me,nx=msgs[i+1],newDay=!prev||day(prev.at)!==day(m.at);
    const f=newDay||prev.by!==m.by||m.at-prev.at>300000,l=!nx||nx.by!==m.by||nx.at-m.at>300000||day(nx.at)!==day(m.at);
    if(newDay)h+=`<div class="day">${day(m.at)===today?'Today':day(m.at)===yday?'Yesterday':new Date(m.at).toLocaleDateString([],{weekday:'short',day:'numeric',month:'short'})}</div>`;
    const media=m.kind&&m.kind!=='text',blurIt=(m.kind==='image'||m.kind==='video')&&!mine&&curRoom.g&&!friendList().includes(m.by)&&!revealed.has(String(m.id));
    h+=`<div class="m${mine?' me':''}${f?' f':''}${l?' l':''}${seen.has(m.id)?'':' new'}${m.pend?' pend':''}${media?' media k-'+m.kind:''}" data-mid="${esc(m.id)}">${!mine&&f&&(curRoom.g||curRoom.grp)?`<small><button class="who" data-who="${esc(m.by)}">${esc(pname(m.by))}</button></small>`:''}<div class="mb">${mediaBody(m,blurIt)}${!m.pend?`<button class="mo" data-mopt="${esc(m.id)}" aria-label="Message options">${ico('dots')}</button>`:''}</div>${l?`<time>${m.pend?'Sending…':new Date(m.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time>`:''}</div>`;prev=m});
  const sn=seenText();h+=`<div class="seen${sn?' on':''}" id="cSeen">${esc(sn)}</div>`;
  const keep=box.scrollTop;box.innerHTML=h;msgs.forEach(m=>seen.add(m.id));
  if(near||msgs[msgs.length-1].by===me)box.scrollTop=box.scrollHeight;else box.scrollTop=keep;
  box.querySelectorAll('.mimg img').forEach(img=>{if(!img.complete)img.addEventListener('load',()=>{if(near)box.scrollTop=box.scrollHeight},{once:true})});
  if(playing)paintVoice(playing);
  loadVotes(msgs.filter(m=>m.kind==='poll'&&!(m.id in votes)).map(m=>m.id));
  const want=msgs.filter(m=>m.path&&!m.pend).flatMap(m=>[m.path,m.meta&&m.meta.poster]).filter(p=>p&&!mediaSrc(p));
  if(want.length){const before=want.filter(p=>!mediaSrc(p)).length;signPaths(want).then(()=>{if(curRoom&&want.some(p=>mediaSrc(p))&&before)drawMsgs()}).catch(()=>{})}
}
$('#cForm').onsubmit=async e=>{e.preventDefault();const i=$('#cText'),t=i.value.trim();if(!t||!chatReady||!curRoom)return;
  if(curRoom.o&&!friendList().includes(curRoom.o))return toast('You can only message friends');
  const room=curRoom.k,tmp={id:'tmp'+(++tmpId),room,by:me,t:t.slice(0,500),at:Date.now(),pend:true};
  i.value='';$('#cForm').classList.remove('has');setTyping(false);typingT=0;msgs.push(tmp);drawMsgs();
  const {data,error}=await sb.from('locker_messages').insert({room,body:tmp.t}).select().single();
  const ix=msgs.indexOf(tmp);
  if(error){if(ix>-1)msgs.splice(ix,1);drawMsgs();if(!i.value)i.value=t;return dbFail(error,'Your message')}
  const real=norm(data);lastMsg[room]=real;
  if(ix>-1){if(msgs.some(x=>x.id===real.id))msgs.splice(ix,1);else msgs.splice(ix,1,real)}
  if(curRoom&&curRoom.k===room)drawMsgs();drawChat()};
$('#cText').addEventListener('input',()=>{$('#cForm').classList.toggle('has',!!$('#cText').value.trim());const now=Date.now();if(!$('#cText').value.trim()){setTyping(false);typingT=0;return}if(now-typingT>2000){typingT=now;setTyping(true)}clearTimeout(typingOff);typingOff=setTimeout(()=>{setTyping(false);typingT=0},5000)});
document.addEventListener('visibilitychange',()=>{if(curRoom&&chatVisible()){markRead(curRoom.k);drawChat();navBadge()}});
$('#chExit').onclick=()=>go('home');
$('#cTabs').onclick=e=>{const b=e.target.closest('button');if(b){ctab=b.dataset.t;drawChat()}};
$('#cList').onclick=async e=>{const g=e.target.closest('[data-room]'),f=e.target.closest('[data-f]'),y=e.target.closest('[data-yes]'),n=e.target.closest('[data-no]');
  if(e.target.closest('#cNewGroup'))return newGroupSheet();
  if(e.target.closest('[data-addstory]'))return addStorySheet();
  const so=e.target.closest('[data-story]');if(so)return openStories(so.dataset.story);
  const gr=e.target.closest('[data-grp]'),ol=e.target.closest('[data-ol]');
  if(ol){const id=ol.dataset.ol;return friendList().includes(id)?openRoom({k:dKey(id),o:id}):personSheet(id)}
  if(e.target.closest('#nbOn'))return enablePush().then(drawChat);
  if(e.target.closest('#nbX')){store.set('locker:pushask:'+me,1);return drawChat()}
  if(gr)openRoom({k:cKey(gr.dataset.grp),grp:gr.dataset.grp});
  else if(f)openRoom({k:dKey(f.dataset.f),o:f.dataset.f});
  else if(y){y.disabled=true;const {error}=await sb.from('locker_friendships').update({status:'accepted'}).eq('id',+y.dataset.yes);if(error){y.disabled=false;return dbFail(error,'Accepting')}toast('Friend added');await loadFriends();await loadLast();refreshChat()}
  else if(n){n.disabled=true;const {error}=await sb.from('locker_friendships').delete().eq('id',+n.dataset.no);if(error){n.disabled=false;return dbFail(error,'That')}await loadFriends();refreshChat()}};
async function deleteMsg(m,asAdmin){if(!await ask(asAdmin?'Delete this message as admin?':'Delete message?','It will be removed for everyone.','Delete'))return;
  const {error}=await sb.from('locker_messages').delete().eq('id',m.id);if(error)return dbFail(error,'Deleting');
  const files=[m.path,m.meta&&m.meta.poster].filter(p=>p&&!/^tmp/.test(p));if(files.length)sb.storage.from(BUCKET).remove(files).catch(()=>{});
  onDelMsg({id:m.id});if(asAdmin)toast('Message deleted')}
function msgOptions(m){if(!m||m.pend)return;if(m.by===me)deleteMsg(m,false);else personSheet(m.by,m)}
const msgOf=el=>msgs.find(x=>String(x.id)===String(el));
$('#cMsgs').onclick=e=>{const T=e.target;let el;
  if(el=T.closest('[data-pv]'))return vote(el.dataset.pv,+el.dataset.i);
  if(el=T.closest('[data-pwho]'))return votersSheet(el.dataset.pwho);
  if(el=T.closest('[data-inv]')){const m=msgOf(el.dataset.inv);if(m)playGame(m.meta.g,(m.by===me?'host-':'join-')+m.meta.c);return}
  if(T.closest('.poll,.inv'))return;
  if(el=T.closest('[data-who]'))return personSheet(el.dataset.who);
  if(el=T.closest('[data-reveal]')){revealed.add(el.dataset.reveal);return drawMsgs()}
  if(el=T.closest('[data-mopt]'))return msgOptions(msgOf(el.dataset.mopt));
  if(el=T.closest('[data-vplay]'))return toggleVoice(el.dataset.vplay);
  if(el=T.closest('[data-vspeed]'))return cycleSpeed();
  if(el=T.closest('[data-vseek]')){const r=el.getBoundingClientRect();return seekVoice(el.dataset.vseek,Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)))}
  if(el=T.closest('[data-vid]')){if(el.classList.contains('blur'))return;const m=msgOf(el.dataset.vid);if(!m)return;const src=mediaSrc(m.path);
    if(src)lightbox(src,'Video from '+pname(m.by),true);else{toast('Loading video…');signPaths([m.path]).then(()=>{const s=mediaSrc(m.path);if(s)lightbox(s,'Video from '+pname(m.by),true);else toast('Couldn’t load that video')})}return}
  if(el=T.closest('[data-img]')){const m=msgOf(el.dataset.img),img=el.querySelector('img');if(m&&img&&!el.classList.contains('blur'))lightbox(img.src,'Photo from '+pname(m.by));return}
  const b=T.closest('.m p');if(!b)return;msgOptions(msgOf(b.closest('.m').dataset.mid))};
$('#cMsgs').addEventListener('contextmenu',e=>{const b=e.target.closest('.m');if(!b)return;const m=msgOf(b.dataset.mid);if(m&&m.kind&&m.kind!=='text'){e.preventDefault();msgOptions(m)}});
async function sendReq(id,btn){const got=pendIn().find(r=>r.requester===id);
  const {error}=got?await sb.from('locker_friendships').update({status:'accepted'}).eq('id',got.id):await sb.from('locker_friendships').insert({addressee:id});
  if(error){if(btn)btn.disabled=false;return error.code==='23505'?toast('You’ve already got a request with them'):dbFail(error,'Your request')}
  toast(got?'Friend added':'Request sent');await loadFriends();await loadLast();refreshChat()}
async function removeFriend(id){if(!await ask('Remove friend?',`You and ${pname(id)} won’t be able to message each other until one of you adds the other again.`,'Remove'))return;
  const rows=friends.filter(f=>otherOf(f)===id);for(const r of rows)await sb.from('locker_friendships').delete().eq('id',r.id);
  await loadFriends();closeRoom();refreshChat();toast('Friend removed')}
async function blockUser(id){if(!await ask(`Block ${pname(id)}?`,'You won’t see their messages, and they can’t send you friend requests. They aren’t told.','Block'))return;
  const {error}=await sb.from('locker_blocks').insert({blocked:id});if(error&&error.code!=='23505')return dbFail(error,'Blocking');
  for(const r of friends.filter(f=>otherOf(f)===id))await sb.from('locker_friendships').delete().eq('id',r.id);
  blocks.add(id);msgs=msgs.filter(m=>m.by!==id);await loadFriends();await loadLast();
  if(curRoom&&curRoom.o===id)closeRoom();else drawMsgs();refreshChat();toast('Blocked')}
function reportUser(id,m){const d=document.createElement('div');d.className='dlg';
  d.innerHTML=`<div><h3>Report ${esc(pname(id))}</h3><p>${m?'This message will be sent to the people who run Locker.':'Tell us what happened. Reports go to the people who run Locker.'}</p>${m?`<blockquote class="quote">${m.kind==='video'?'Video'+(m.t?': '+esc(m.t):''):m.kind==='image'?'Photo'+(m.t?': '+esc(m.t):''):m.kind==='voice'?'Voice note ('+fmtDur(m.meta&&m.meta.d)+')':esc(m.t)}</blockquote>`:''}<textarea class="inp ta" maxlength="500" placeholder="What’s wrong? (optional)"></textarea><div class="ctr" style="margin-top:14px"><button class="btn ghost sm" data-x>Cancel</button><button class="btn sm" data-go>Send report</button></div></div>`;
  d.onclick=async e=>{if(e.target===d||e.target.closest('[data-x]'))return d.remove();const g=e.target.closest('[data-go]');if(!g)return;g.disabled=true;
    const label=m?(m.kind==='image'?'[Photo] ':m.kind==='voice'?'[Voice note] ':m.kind==='video'?'[Video] ':'')+(m.t||''):null;
    const {error}=await sb.from('locker_reports').insert({reported:id,message_id:m&&typeof m.id==='number'?m.id:null,message_text:label,media_path:m&&m.path||null,reason:d.querySelector('textarea').value.trim()||null});
    if(error){g.disabled=false;return dbFail(error,'Your report')}d.remove();toast('Report sent. Thanks for telling us.')};
  document.body.append(d)}
function personSheet(id,m){const p=pr(id),r=relation(id);const d=document.createElement('div');d.className='dlg sheet';
  d.innerHTML=`<div><div class="ps">${avatar(id)}<div><b>${esc(p.name||'Someone')}</b><small>@${esc(p.username||'')} · ${esc(p.year||'')} · ${esc(p.school||'')}</small></div></div>
  <div class="acts">${r==='friend'?`<button data-a="msg">${ico('chat')}Message</button><button data-a="mute">${ico(isMuted(dKey(id))?'bell':'belloff')}${isMuted(dKey(id))?'Unmute or change':'Mute chat'}</button><button data-a="unfriend">${ico('x')}Remove friend</button>`:r==='sent'?`<button disabled>${ico('check')}Request sent</button>`:`<button data-a="add">${ico('useradd')}${r==='got'?'Accept friend request':'Add friend'}</button>`}
  ${m?`<button data-a="rmsg">${ico('flag')}Report this message</button>`:`<button data-a="rep">${ico('flag')}Report</button>`}<button data-a="block" class="danger">${ico('block')}Block</button></div>
  ${isAdmin?`<div class="acts adm"><small>${ico('shield')}Admin</small>${m?`<button data-a="adel" class="danger">${ico('trash')}Delete this message</button>`:''}${isOwner?`<button data-a="aclear" class="danger">${ico('trash')}Delete all their messages</button>`:''}${p.avatar_path&&isOwner?`<button data-a="aavatar">${ico('x')}Remove their profile picture</button>`:''}</div>`:''}
  <div class="ctr"><button class="btn ghost sm" data-x>Close</button></div></div>`;
  d.onclick=e=>{if(e.target===d||e.target.closest('[data-x]'))return d.remove();const a=e.target.closest('[data-a]');if(!a)return;d.remove();
    ({mute:()=>muteSheet(dKey(id),pname(id)),msg:()=>openRoom({k:dKey(id),o:id}),unfriend:()=>removeFriend(id),add:()=>sendReq(id),rmsg:()=>reportUser(id,m),rep:()=>reportUser(id),block:()=>blockUser(id),
      adel:()=>deleteMsg(m,true),aclear:()=>adminClearUser(id),aavatar:()=>adminRemoveAvatar(id)})[a.dataset.a]()};
  document.body.append(d)}
let addT,addQ='',addRes=[];
async function searchPeople(q){addQ=q;let qb=sb.from('locker_profiles').select('id,username,name,school,year,avatar_path').neq('id',me).limit(30);
  const clean=q.replace(/[^\p{L}\p{N} _'-]/gu,'').trim();
  qb=clean?qb.or(`username.ilike.%${clean}%,name.ilike.%${clean}%`):qb.eq('school',user.school).eq('year',user.year).order('name');
  const {data,error}=await qb;if(addQ!==q)return;addRes=error?null:(data||[]).filter(p=>!blocks.has(p.id)&&!isStaff(p.id));(data||[]).forEach(p=>profiles[p.id]=p);drawAdd()}
function drawAdd(){const d=$('.add');if(!d)return;const q=d.querySelector('input').value.trim();
  const list=(addRes||[]).slice().sort((a,b)=>((b.school===user.school)*2+(b.year===user.year))-((a.school===user.school)*2+(a.year===user.year)));
  d.querySelector('.alist').innerHTML=addRes===null?`<p class="cempty">Search isn’t working right now. Try again.</p>`:list.length?list.map(p=>{const r=relation(p.id);return `<div class="rq">${avatar(p.id)}<div><b>${esc(p.name)}</b><small>@${esc(p.username)} · ${esc(p.year)} · ${esc(p.school)}</small></div>${r==='friend'?'<span>Friends</span>':r==='sent'?'<span>Requested</span>':`<button class="btn" data-add="${esc(p.id)}">${r==='got'?'Accept':'Add'}</button>`}</div>`}).join(''):`<p class="cempty">${q?'Nobody found. Check the name or username.':'Nobody else from your year has joined yet. Search by name or username to find others.'}</p>`;
}
$('#chAdd').onclick=()=>{
  if(!chatReady)return toast('Still connecting…');
  const d=document.createElement('div');d.className='dlg add';addRes=[];
  d.innerHTML=`<div><h3>Add a friend</h3><p>Search for anyone on Locker by name or username.</p><input class="inp" placeholder="Name or username" autocomplete="off" spellcheck="false" autocapitalize="off" maxlength="40"><div class="alist"><div class="mempty" style="padding:20px"><div class="spin"></div></div></div><div class="ctr" style="margin-top:12px"><button class="btn ghost sm" data-close>Done</button></div></div>`;
  d.onclick=e=>{const a=e.target.closest('[data-add]');if(a){a.disabled=true;sendReq(a.dataset.add,a);return}if(e.target===d||e.target.closest('[data-close]'))d.remove()};
  const inp=d.querySelector('input');inp.oninput=()=>{clearTimeout(addT);addT=setTimeout(()=>searchPeople(inp.value.trim()),250)};
  document.body.append(d);searchPeople('');inp.focus();
};

/* ---------- groups, seen receipts, who's online, notifications ---------- */
let showOnline=store.get('locker:showonline',true),grpT=0,banT=0,swReg=null,pushSt='',pushSynced=false;
let pendingRoom=(()=>{try{const q=new URLSearchParams(location.search),r=q.get('room');if(r){history.replaceState(null,'',location.pathname+location.hash)}return r}catch(e){return null}})();
const grpAv=id=>`<div class="avw"><div class="av g grp">${esc(initials(groups[id]?groups[id].name:'Group'))}</div></div>`;
const yearOnline=()=>[...online].filter(id=>id!==me&&!blocks.has(id)&&pr(id).school===user.school&&pr(id).year===user.year);
const byName=(a,b)=>pname(a).localeCompare(pname(b));

/* groups */
async function loadGroups(){
  const {data:mem,error}=await sb.from('locker_group_members').select('group_id,user_id,role,joined_at');if(error)throw error;
  const mine=[...new Set((mem||[]).filter(m=>m.user_id===me).map(m=>m.group_id))],g={},gm={};
  if(mine.length){const {data:gs,error:e2}=await sb.from('locker_groups').select('id,name,created_by,created_at').in('id',mine);if(e2)throw e2;(gs||[]).forEach(x=>g[x.id]=x)}
  (mem||[]).forEach(m=>{if(g[m.group_id])(gm[m.group_id]=gm[m.group_id]||[]).push(m)});
  groups=g;gmembers=gm;await ensureProfiles((mem||[]).map(m=>m.user_id));
}
function groupsChanged(){clearTimeout(grpT);grpT=setTimeout(async()=>{try{await loadGroups();await loadLast()}catch(e){return}refreshChat();const d=$('.gsheet');if(d)drawGroupSheet(d)},250)}
function pickList(ids){return `<div class="picks">${ids.sort(byName).map(id=>`<label class="pick">${avatar(id)}<div><b>${esc(pname(id))}</b><small>@${esc(pr(id).username||'')}</small></div><input type="checkbox" value="${esc(id)}"><i class="tick">${ico('check')}</i></label>`).join('')}</div>`}
const picked=d=>[...d.querySelectorAll('.picks input:checked')].map(i=>i.value);
function newGroupSheet(){
  const fr=friendList();if(!fr.length)return toast('Add some friends first, then make a group with them');
  const d=document.createElement('div');d.className='dlg sheet';
  d.innerHTML=`<div><h3>New group</h3><p>Pick friends to chat with together. Groups can have up to 30 people.</p><input class="inp" maxlength="40" placeholder="Group name" id="gnName" autocomplete="off">${pickList(fr)}<div class="ctr" style="margin-top:14px"><button class="btn ghost sm" data-x>Cancel</button><button class="btn sm" data-go disabled>Create</button></div></div>`;
  const go=d.querySelector('[data-go]'),nm=d.querySelector('#gnName');
  const upd=()=>{const n=picked(d).length;go.disabled=!nm.value.trim()||!n||n>29;go.textContent=n?`Create · ${n+1} people`:'Create'};
  d.addEventListener('input',upd);d.addEventListener('change',upd);
  d.onclick=async e=>{if(e.target===d||e.target.closest('[data-x]'))return d.remove();if(!e.target.closest('[data-go]')||go.disabled)return;
    busy(go,true,'Creating…');const gid=await createGroup(nm.value.trim().slice(0,40),picked(d).slice(0,29));busy(go,false);upd();
    if(!gid)return;d.remove();openRoom({k:cKey(gid),grp:gid})};
  document.body.append(d);nm.focus();
}
async function addMembers(gid,ids){
  if(!ids.length)return 0;const rows=ids.map(u=>({group_id:gid,user_id:u,role:'member'}));
  const {error}=await sb.from('locker_group_members').insert(rows);if(!error)return 0;
  let failed=0,full=false;for(const r of rows){const {error:e}=await sb.from('locker_group_members').insert(r);if(e&&e.code!=='23505'){failed++;if(/group full/i.test(e.message||''))full=true}}
  if(full)toast('Groups can have up to 30 people');return failed;
}
async function createGroup(name,ids){
  const {data:g,error}=await sb.from('locker_groups').insert({name}).select('id').single();if(error){dbFail(error,'Making the group');return null}
  const {error:e1}=await sb.from('locker_group_members').insert({group_id:g.id,user_id:me,role:'owner'});if(e1){dbFail(e1,'Making the group');return null}
  const failed=await addMembers(g.id,ids);
  try{await loadGroups();await loadLast()}catch(e){}refreshChat();
  toast(failed?`Group made, but ${failed} ${failed===1?'person':'people'} couldn’t be added`:'Group made');return g.id;
}
function addToGroupSheet(gid){
  const have=new Set((gmembers[gid]||[]).map(m=>m.user_id)),fr=friendList().filter(id=>!have.has(id)),space=30-have.size;
  if(space<=0)return toast('This group is full (30 people)');if(!fr.length)return toast('All your friends are already in this group');
  const d=document.createElement('div');d.className='dlg sheet';
  d.innerHTML=`<div><h3>Add friends</h3><p>Add to ${esc(groups[gid].name)}. ${space} ${space===1?'space':'spaces'} left.</p>${pickList(fr)}<div class="ctr" style="margin-top:14px"><button class="btn ghost sm" data-x>Cancel</button><button class="btn sm" data-go disabled>Add</button></div></div>`;
  const go=d.querySelector('[data-go]');d.addEventListener('change',()=>{const n=picked(d).length;go.disabled=!n||n>space;go.textContent=n?`Add ${n}`:'Add'});
  d.onclick=async e=>{if(e.target===d||e.target.closest('[data-x]'))return d.remove();if(!e.target.closest('[data-go]')||go.disabled)return;
    const ids=picked(d);busy(go,true,'Adding…');const failed=await addMembers(gid,ids);busy(go,false);d.remove();
    toast(failed?`${ids.length-failed} added, ${failed} couldn’t be added`:ids.length===1?'Added to the group':`${ids.length} people added`);groupsChanged()};
  document.body.append(d);
}
function promptText(title,msg,val,ok,max){return new Promise(r=>{const d=document.createElement('div');d.className='dlg';
  d.innerHTML=`<div><h3>${esc(title)}</h3>${msg?`<p>${esc(msg)}</p>`:''}<input class="inp" maxlength="${max||40}" value="${esc(val||'')}" autocomplete="off"><div class="ctr" style="margin-top:14px"><button class="btn ghost sm" data-r="0">Cancel</button><button class="btn sm" data-r="1">${esc(ok||'Save')}</button></div></div>`;
  const inp=d.querySelector('input'),done=v=>{d.remove();r(v)};
  d.onclick=e=>{const b=e.target.closest('[data-r]');if(e.target===d||b&&b.dataset.r==='0')return done(null);if(b)done(inp.value.trim()||null)};
  inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();done(inp.value.trim()||null)}};document.body.append(d);inp.focus();inp.select()})}
function groupSheet(gid){if(!groups[gid])return;const d=document.createElement('div');d.className='dlg sheet gsheet';d.dataset.gid=gid;document.body.append(d);drawGroupSheet(d);
  d.onclick=async e=>{const T=e.target,g=groups[gid];if(T===d||T.closest('[data-x]'))return d.remove();if(!g)return d.remove();let el;
    if(el=T.closest('[data-who]')){d.remove();return personSheet(el.dataset.who)}
    if(el=T.closest('[data-kick]')){const id=el.dataset.kick;if(!await ask(`Remove ${pname(id)}?`,`They’ll be taken out of ${g.name}.`,'Remove'))return;
      const {error}=await sb.from('locker_group_members').delete().eq('group_id',gid).eq('user_id',id);if(error)return dbFail(error,'Removing them');toast('Removed from the group');return groupsChanged()}
    if(!(el=T.closest('[data-a]')))return;const a=el.dataset.a;
    if(a==='rename'){const n=await promptText('Rename group','',g.name,'Save',40);if(!n||n===g.name)return;
      const {error}=await sb.from('locker_groups').update({name:n.slice(0,40)}).eq('id',gid);if(error)return dbFail(error,'Renaming');g.name=n.slice(0,40);drawGroupSheet(d);refreshChat();toast('Group renamed')}
    else if(a==='add'){d.remove();addToGroupSheet(gid)}
    else if(a==='mute'){d.remove();muteSheet(cKey(gid),g.name)}
    else if(a==='leave'){d.remove();leaveGroup(gid)}
    else if(a==='del'){d.remove();deleteGroup(gid,g.name)}}}
function drawGroupSheet(d){const gid=d.dataset.gid,g=groups[gid];if(!g)return d.remove();
  const mem=(gmembers[gid]||[]).slice().sort((a,b)=>(b.user_id===me)-(a.user_id===me)||(b.role==='owner')-(a.role==='owner')||byName(a.user_id,b.user_id)),owner=mem.some(m=>m.user_id===me&&m.role==='owner');
  d.innerHTML=`<div><div class="ps">${grpAv(gid)}<div><b>${esc(g.name)}</b><small>${mem.length} ${mem.length===1?'member':'members'} · made ${new Date(g.created_at).toLocaleDateString([],{day:'numeric',month:'short',year:'numeric'})}</small></div></div>
  <div class="acts"><button data-a="mute">${ico(isMuted(cKey(gid))?'bell':'belloff')}${isMuted(cKey(gid))?'Muted '+esc(muteLeft(cKey(gid))):'Mute group'}</button>${mem.length<30?`<button data-a="add">${ico('useradd')}Add friends</button>`:''}${owner?`<button data-a="rename">${ico('note')}Rename group</button>`:''}<button data-a="leave" class="danger">${ico('out')}Leave group</button>${owner||isAdmin?`<button data-a="del" class="danger">${ico('trash')}Delete group${owner?'':' (admin)'}</button>`:''}</div>
  <div class="clab">Members</div><div class="mlist">${mem.map(m=>`<div class="rq">${avatar(m.user_id)}<div><b>${m.user_id===me?'You':esc(pname(m.user_id))}${m.role==='owner'?' <span class="badge">Owner</span>':''}</b><small>${online.has(m.user_id)?'Online':'@'+esc(pr(m.user_id).username||'')}</small></div>${m.user_id!==me?`<button class="ib" data-who="${esc(m.user_id)}" aria-label="More about ${esc(pname(m.user_id))}">${ico('dots')}</button>`:''}${owner&&m.user_id!==me?`<button class="ib" data-kick="${esc(m.user_id)}" aria-label="Remove ${esc(pname(m.user_id))} from the group">${ico('x')}</button>`:''}</div>`).join('')}</div>
  <div class="ctr"><button class="btn ghost sm" data-x>Close</button></div></div>`}
function leaveRoomIf(gid){if(curRoom&&curRoom.grp===gid)closeRoom()}
async function leaveGroup(gid){const g=groups[gid];if(!g)return;const mem=gmembers[gid]||[],owner=mem.some(m=>m.user_id===me&&m.role==='owner');
  if(!await ask(`Leave ${g.name}?`,mem.length<=1?'You’re the last person here, so the group and its messages will be deleted.':owner?'You won’t get its messages any more. Someone else in the group will become the owner.':'You won’t get its messages any more. A friend in the group can add you back.','Leave'))return;
  const {error}=await sb.from('locker_group_members').delete().eq('group_id',gid).eq('user_id',me);if(error)return dbFail(error,'Leaving');
  leaveRoomIf(gid);delete groups[gid];delete gmembers[gid];refreshChat();toast('You left the group');groupsChanged()}
async function deleteGroup(gid,name){if(!await ask(`Delete ${name}?`,'The group and all of its messages, photos, voice notes and videos will be deleted for everyone.','Delete'))return false;
  const {data:{session}}=await sb.auth.getSession();const r=await callAccount({action:'delete_group',groupId:gid},session&&session.access_token);
  if(r.error){toast(r.error);return false}leaveRoomIf(gid);delete groups[gid];delete gmembers[gid];refreshChat();toast('Group deleted');groupsChanged();return true}

/* seen receipts */
async function loadMyReads(){const {data}=await sb.from('locker_reads').select('room,last_read_at').eq('user_id',me).limit(500);const r=store.get(readKey(),{});
  (data||[]).forEach(x=>{const t=Date.parse(x.last_read_at);sentRead[x.room]=x.last_read_at;if(!(r[x.room]>=t))r[x.room]=t});store.set(readKey(),r)}
async function loadReads(k){const {data}=await sb.from('locker_reads').select('user_id,last_read_at').eq('room',k).order('last_read_at',{ascending:false}).limit(300);
  if(!curRoom||curRoom.k!==k)return;const r={};(data||[]).forEach(x=>r[x.user_id]=Date.parse(x.last_read_at));reads[k]=r;await ensureProfiles(Object.keys(r));drawSeen()}
function pushRead(k){if(!sb||!me)return;const l=lastMsg[k];if(!l||!l.ca||typeof l.id!=='number')return;if(sentRead[k]&&Date.parse(sentRead[k])>=Date.parse(l.ca))return;
  const prev=sentRead[k];sentRead[k]=l.ca;sb.from('locker_reads').upsert({user_id:me,room:k,last_read_at:l.ca},{onConflict:'user_id,room'}).then(({error})=>{if(error)sentRead[k]=prev})}
function onRead(row){if(!row||!row.room||!row.user_id)return;const t=Date.parse(row.last_read_at);
  if(row.user_id===me){sentRead[row.room]=row.last_read_at;const r=store.get(readKey(),{});if(!(r[row.room]>=t)){r[row.room]=t;store.set(readKey(),r);drawChat();navBadge()}return}
  (reads[row.room]=reads[row.room]||{})[row.user_id]=t;if(curRoom&&curRoom.k===row.room)ensureProfiles([row.user_id]).then(drawSeen)}
function seenText(){if(!curRoom||!msgs.length)return '';const last=msgs[msgs.length-1];if(last.by!==me||last.pend)return '';
  const r=reads[curRoom.k]||{},who=Object.keys(r).filter(id=>id!==me&&r[id]>=last.at&&!blocks.has(id));
  if(curRoom.o)return who.includes(curRoom.o)?'Seen':'';
  if(!who.length)return '';
  if(curRoom.grp&&who.length>1&&who.length>=(gmembers[curRoom.grp]||[]).length-1)return 'Seen by everyone';
  const n=who.sort((a,b)=>r[a]-r[b]).map(id=>pname(id).split(' ')[0]);
  return 'Seen by '+(n.length<=3?n.join(', '):n.slice(0,3).join(', ')+' and '+(n.length-3)+' more')}
function drawSeen(){const el=$('#cSeen');if(!el)return;const t=seenText();if(el.textContent!==t){el.textContent=t;el.classList.toggle('on',!!t)}}

/* who's online */
function onlineStrip(){const fr=friendList(),ids=[...online].filter(id=>id!==me&&!blocks.has(id)&&(fr.includes(id)||(pr(id).school===user.school&&pr(id).year===user.year)));
  if(!ids.length)return '';ids.sort((a,b)=>fr.includes(b)-fr.includes(a)||byName(a,b));
  return `<div class="clab">Online now · ${ids.length}</div><div class="olstrip">${ids.slice(0,30).map(id=>`<button data-ol="${esc(id)}" title="${esc(pname(id))}">${avatar(id)}<span>${esc(pname(id).split(' ')[0])}</span></button>`).join('')}</div>`}
function onlineSheet(){const d=document.createElement('div');d.className='dlg sheet onl';
  d.innerHTML=`<div><h3>Online in ${esc(user.year)}</h3><p>People from ${esc(user.school)} on Locker right now.</p><div class="mlist"></div><div class="ctr"><button class="btn ghost sm" data-x>Close</button></div></div>`;
  d.onclick=e=>{if(e.target===d||e.target.closest('[data-x]'))return d.remove();const w=e.target.closest('[data-who]');if(w){d.remove();personSheet(w.dataset.who)}};document.body.append(d);drawOnlineSheet()}
function drawOnlineSheet(){const box=$('.onl .mlist');if(!box)return;const ids=yearOnline().sort(byName),fr=friendList();
  box.innerHTML=(online.has(me)?`<div class="rq">${avatar(me)}<div><b>You</b><small>Online</small></div></div>`:'')+
    ids.map(id=>`<button class="rq" data-who="${esc(id)}">${avatar(id)}<div><b>${esc(pname(id))}</b><small>@${esc(pr(id).username||'')}${fr.includes(id)?' · Friend':''}</small></div></button>`).join('')+
    (ids.length?'':`<p class="cempty">Nobody else from your year is online right now.</p>`)+(showOnline?'':`<p class="cempty">You’re hidden, so nobody can see you’re online. You can change this in Profile.</p>`)}
function setShowOnline(v){showOnline=v;store.set('locker:showonline',v);if(pres){if(v)pres.track({on:1}).catch(()=>{});else pres.untrack().catch(()=>{})}
  toast(v?'People can see when you’re online':'You’ll appear offline')}

/* unread count, in-app banners, opening a chat from a notification */
const baseTitle=document.title;
const muteIco=k=>isMuted(k)?ico('belloff','i mi'):'';
function setUnreadCount(c){document.title=(c?`(${c>99?'99+':c}) `:'')+baseTitle;
  try{const p=c?navigator.setAppBadge&&navigator.setAppBadge(c):navigator.clearAppBadge&&navigator.clearAppBadge();if(p&&p.catch)p.catch(()=>{})}catch(e){}}
function inAppBanner(m){if(document.visibilityState!=='visible'||!user)return;const k=m.room;if(isMuted(k))return;
  if(isG(k))return;if(isC(k)&&!groups[k.slice(2)])return;
  const title=isC(k)?`${pname(m.by)} in ${groups[k.slice(2)].name}`:isG(k)?`${pname(m.by)} in ${user.year} general`:pname(m.by);
  const body=m.kind==='poll'?'Poll: '+m.t:m.kind==='invite'?'Wants to play '+gameOf(m.meta&&m.meta.g).n:m.kind==='image'?'Sent a photo':m.kind==='video'?'Sent a video':m.kind==='voice'?'Sent a voice note':m.t;
  let b=$('#nBanner');if(!b){b=document.createElement('button');b.id='nBanner';b.className='nban';b.setAttribute('aria-live','polite');document.body.append(b)}
  b.innerHTML=`${avatar(m.by)}<div><b>${esc(title)}</b><small>${esc(body)}</small></div>`;
  b.classList.remove('on');void b.offsetWidth;b.classList.add('on');clearTimeout(banT);banT=setTimeout(()=>b.classList.remove('on'),4500);
  b.onclick=()=>{b.classList.remove('on');openRoomKey(k)}}
function openRoomKey(k){if(!k||!user)return;let r=null;
  if(isC(k)&&groups[k.slice(2)])r={k,grp:k.slice(2)};
  else if(k.startsWith('d:')){const o=k.slice(2).split(':').find(x=>x!==me);if(o&&friendList().includes(o))r={k,o}}
  if(!$('#v-chat').classList.contains('on'))go('chat');if(r&&chatReady)openRoom(r)}
function openPendingRoom(){if(pendingRoom){const k=pendingRoom;pendingRoom=null;openRoomKey(k)}}
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',e=>{const d=e.data||{};if(d.type==='open'&&typeof d.room==='string'){if(chatReady)openRoomKey(d.room);else pendingRoom=d.room}});

/* push notifications */
const isIOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const isStandalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const pushSupported=()=>window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
function b64u(s){const b=atob((s+'='.repeat((4-s.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from(b,c=>c.charCodeAt(0))}
function registerSW(){if(swReg)return Promise.resolve(swReg);if(!('serviceWorker' in navigator)||!window.isSecureContext)return Promise.resolve(null);
  return navigator.serviceWorker.register('sw.js').then(r=>swReg=r).catch(()=>null)}
async function callPush(body){let token=null;try{const {data:{session}}=await sb.auth.getSession();token=session&&session.access_token}catch(e){}
  try{const r=await fetch(CFG.url+'/functions/v1/locker-push',{method:'POST',headers:{'Content-Type':'application/json',apikey:CFG.key,...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});return await r.json()}
  catch(e){return {error:'Can’t reach Locker right now. Check your connection.'}}}
async function getPushState(){
  if(!pushSupported())return pushSt=isIOS&&!isStandalone()?'ios':'unsupported';
  if(Notification.permission==='denied')return pushSt='denied';
  const r=await registerSW();if(!r)return pushSt='unsupported';
  const s=await r.pushManager.getSubscription().catch(()=>null);return pushSt=s&&Notification.permission==='granted'?'on':'off'}
async function enablePush(){
  if(!pushSupported()){if(isIOS&&!isStandalone())showIosHint();else toast('This browser can’t show notifications');return false}
  let perm;try{perm=await Notification.requestPermission()}catch(e){perm=Notification.permission}
  if(perm!=='granted'){toast(perm==='denied'?'Notifications are blocked. Allow them for this site in your browser settings.':'Notifications weren’t turned on');await getPushState();return false}
  try{if(!await registerSW())throw 0;const r=await navigator.serviceWorker.ready;let sub=await r.pushManager.getSubscription();
    if(!sub){const k=await callPush({action:'key'});if(!k.key)throw k.error||0;sub=await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64u(k.key)})}
    const res=await callPush({action:'subscribe',sub:sub.toJSON()});if(res.error)throw res.error}
  catch(e){toast(typeof e==='string'?e:'Couldn’t turn on notifications. Try again.');await getPushState();return false}
  pushSt='on';pushSynced=true;toast('Notifications are on');return true}
async function disablePush(){const r=await registerSW(),sub=r&&await r.pushManager.getSubscription().catch(()=>null);
  if(sub){await callPush({action:'unsubscribe',endpoint:sub.endpoint});await sub.unsubscribe().catch(()=>{})}pushSt='off';toast('Notifications are off')}
// stop this device getting someone's notifications after they log out
function pushLogout(){return Promise.race([new Promise(r=>setTimeout(r,3000)),(async()=>{try{if(!('serviceWorker' in navigator))return;const r=await navigator.serviceWorker.getRegistration();const sub=r&&await r.pushManager.getSubscription();
  if(sub){await callPush({action:'unsubscribe',endpoint:sub.endpoint});await sub.unsubscribe()}}catch(e){}})()])}
function pushBoot(){registerSW().then(getPushState).then(async st=>{
  // keep this device linked to whoever is logged in
  if(st==='on'&&!pushSynced){pushSynced=true;const s=await swReg.pushManager.getSubscription().catch(()=>null);if(s)callPush({action:'subscribe',sub:s.toJSON()})}
  drawChat()}).catch(()=>{})}
function pushBar(){if(!pushSt||!['off','ios'].includes(pushSt)||store.get('locker:pushask:'+me,0))return '';
  return `<div class="nbar">${ico('bell')}<div><b>Turn on notifications</b><small>${pushSt==='ios'?'Add Locker to your Home Screen to get them':'Know when friends message you'}</small></div><button class="btn sm" id="nbOn">${pushSt==='ios'?'Show me':'Turn on'}</button><button class="ib" id="nbX" aria-label="Not now">${ico('x')}</button></div>`}
function showIosHint(){const d=document.createElement('div');d.className='dlg';
  d.innerHTML=`<div><h3>Notifications on iPhone and iPad</h3><p>Apple only lets websites send notifications once they’re on your Home Screen.</p><ol class="steps"><li>In Safari, tap the Share button ${ico('up')}</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b></li><li>Open Locker from your Home Screen and log in</li><li>Go to Profile and turn on notifications</li></ol><div class="ctr"><button class="btn sm" data-x>Got it</button></div></div>`;
  d.onclick=e=>{if(e.target===d||e.target.closest('[data-x]'))d.remove()};document.body.append(d)}
async function drawNotifPanel(){const box=$('#pNotif');if(!box)return;
  const sw=(id,on,label)=>`<button class="tgl" id="${id}" role="switch" aria-checked="${!!on}" aria-label="${label}"><i></i></button>`;
  box.innerHTML=themePicker()+`<h3>Notifications</h3>
    <div class="trow"><div><b>Message notifications</b><small id="nPushSub">Checking…</small></div>${sw('nPush',pushSt==='on','Message notifications')}</div>
    <h3 style="margin-top:22px">Online status</h3>
    <div class="trow"><div><b>Show when I’m online</b><small>When this is off, nobody can see when you’re on Locker</small></div>${sw('nOnline',showOnline,'Show when I’m online')}</div>`;
  $('#pTheme').onclick=e=>{const b=e.target.closest('[data-th]');if(b)setTheme(b.dataset.th)};
  $('#nOnline').onclick=e=>{setShowOnline(!showOnline);e.currentTarget.setAttribute('aria-checked',showOnline);drawChat()};
  if($('#nYear'))$('#nYear').onclick=async e=>{const b=e.currentTarget,v=!myNotifyYear;b.setAttribute('aria-checked',v);b.disabled=true;
    const {error}=await sb.from('locker_profiles').update({notify_year:v}).eq('id',me);b.disabled=false;
    if(error){b.setAttribute('aria-checked',!v);return dbFail(error,'Saving')}myNotifyYear=v;toast(v?'You’ll be told about year chat messages':'Year chat notifications off')};
  const st=await getPushState(),btn=$('#nPush');if(!btn)return;
  $('#nPushSub').textContent={on:'On for this device',off:'Get a notification when someone messages you',denied:'Blocked in your browser settings. Allow notifications for this site, then come back.',unsupported:'This browser can’t show notifications',ios:'On iPhone and iPad, add Locker to your Home Screen first'}[st];
  btn.setAttribute('aria-checked',st==='on');btn.disabled=st==='denied'||st==='unsupported';
  btn.onclick=async()=>{if(st==='ios')return showIosHint();btn.disabled=true;if(st==='on')await disablePush();else await enablePush();drawNotifPanel();drawChat()}}

/* ---------- mute, polls, game invites, stories ---------- */
let mutes={},votes={},votesLoading=new Set(),stories={},storyViewed=new Set(),storyT=0,storiesCleaned=false;
const ONLINE_GAMES=['who-said-it','imposter','doodle-relay'];
const gameOf=f=>(typeof party!=='undefined'&&party.find(g=>g.f===f))||{n:'a game',f,a:''};
Object.defineProperty(window,'__lockerName',{get:()=>user?String(user.name).trim().split(/\s+/)[0].slice(0,16):'',configurable:true});
function sheetUp(html,cls){const d=document.createElement('div');d.className='dlg sheet '+(cls||'');d.innerHTML=`<div>${html}</div>`;document.body.append(d);return d}
const closeOn=(d,e)=>{if(e.target===d||e.target.closest('[data-x]')){d.remove();return true}return false};

/* ---- mute ---- */
async function loadMutes(){const {data}=await sb.from('locker_mutes').select('room,until');mutes={};(data||[]).forEach(m=>mutes[m.room]=m.until)}
const isMuted=k=>k in mutes&&(mutes[k]===null||Date.parse(mutes[k])>Date.now());
function muteLeft(k){const u=mutes[k];if(u===null)return 'until you turn it back on';const ms=Date.parse(u)-Date.now(),h=Math.round(ms/36e5);
  return ms<36e5?'for '+Math.max(1,Math.round(ms/6e4))+' min':h<48?'for '+h+' hour'+(h===1?'':'s'):'until '+new Date(u).toLocaleDateString([],{weekday:'short',day:'numeric',month:'short'})}
async function setMute(k,ms){
  if(ms===false){const old=mutes[k];delete mutes[k];refreshChat();const {error}=await sb.from('locker_mutes').delete().eq('room',k);if(error){mutes[k]=old;refreshChat();return dbFail(error,'Unmuting')}return toast('Unmuted')}
  const until=ms?new Date(Date.now()+ms).toISOString():null,old=mutes[k];mutes[k]=until;refreshChat();
  const {error}=await sb.from('locker_mutes').upsert({user_id:me,room:k,until},{onConflict:'user_id,room'});
  if(error){if(old===undefined)delete mutes[k];else mutes[k]=old;refreshChat();return dbFail(error,'Muting')}toast('Muted '+muteLeft(k))}
function muteSheet(k,label){const on=isMuted(k);
  const d=sheetUp(`<h3>${on?'Muted':'Mute'} ${esc(label)}</h3><p>${on?`Muted ${esc(muteLeft(k))}. You won’t get notifications from this chat, and it won’t count towards your unread messages.`:'You won’t get notifications from this chat. You can still read it any time.'}</p>
    <div class="acts">${on?`<button data-m="off">${ico('bell')}Unmute</button>`:''}${[['1 hour',36e5],['8 hours',288e5],['1 week',6048e5],['Until I turn it back on',0]].map(([l,v])=>`<button data-m="${v}">${ico('belloff')}${on?'Mute ':''}${l}</button>`).join('')}</div>
    <div class="ctr"><button class="btn ghost sm" data-x>Cancel</button></div>`);
  d.onclick=e=>{if(closeOn(d,e))return;const b=e.target.closest('[data-m]');if(!b)return;d.remove();setMute(k,b.dataset.m==='off'?false:+b.dataset.m)}}
function yearSheet(){const k=gKey(),n=yearOnline().length+(online.has(me)?1:0);
  const d=sheetUp(`<div class="ps"><div class="avw"><div class="av g">${esc(user.year)}</div></div><div><b>${esc(user.year)} general</b><small>${esc(user.school)} · ${yrCount} ${yrCount===1?'person':'people'}</small></div></div>
    <div class="acts"><button data-a="online">${ico('user')}Who’s online · ${n}</button><button data-a="mute">${ico(isMuted(k)?'bell':'belloff')}${isMuted(k)?'Unmute or change':'Mute this chat'}</button></div><div class="ctr"><button class="btn ghost sm" data-x>Close</button></div>`);
  d.onclick=e=>{if(closeOn(d,e))return;const a=e.target.closest('[data-a]');if(!a)return;d.remove();a.dataset.a==='online'?onlineSheet():muteSheet(k,user.year+' general')}}

/* ---- sending polls and invites ---- */
async function sendSpecial(kind,body,meta){
  if(!curRoom||!chatReady)return null;if(curRoom.o&&!friendList().includes(curRoom.o)){toast('You can only message friends');return null}
  const room=curRoom.k,tmp={id:'tmp'+(++tmpId),room,by:me,t:body,at:Date.now(),kind,meta,pend:true};msgs.push(tmp);drawMsgs();
  const {data,error}=await sb.from('locker_messages').insert({room,kind,body,media_meta:meta}).select().single();
  const ix=msgs.indexOf(tmp);if(error){if(ix>-1)msgs.splice(ix,1);drawMsgs();dbFail(error,kind==='poll'?'Your poll':'Your invite');return null}
  const real=norm(data);lastMsg[room]=real;if(ix>-1){if(msgs.some(x=>x.id===real.id))msgs.splice(ix,1);else msgs.splice(ix,1,real)}
  if(curRoom&&curRoom.k===room)drawMsgs();drawChat();return real}
function attachMenu(){if(!chatReady||!curRoom)return;
  const d=sheetUp(`<h3>Share</h3><div class="attach"><button data-at="media"><span>${ico('image')}</span><b>Photo or video</b><small>From your device</small></button><button data-at="poll"><span>${ico('poll')}</span><b>Poll</b><small>Ask everyone</small></button><button data-at="game"><span>${ico('game')}</span><b>Game invite</b><small>Play together</small></button></div><div class="ctr"><button class="btn ghost sm" data-x>Cancel</button></div>`,'atsheet');
  d.onclick=e=>{if(closeOn(d,e))return;const b=e.target.closest('[data-at]');if(!b)return;d.remove();
    if(b.dataset.at==='media'){$('#cFile').value='';$('#cFile').click()}else if(b.dataset.at==='poll')pollSheet();else inviteSheet()}}

/* ---- polls ---- */
function pollSheet(){
  const d=sheetUp(`<h3>New poll</h3><input class="inp" id="plQ" maxlength="200" placeholder="Ask a question" autocomplete="off"><div class="popts" id="plO"></div>
    <button class="lnk addopt" id="plAdd">${ico('plus')}Add an option</button>
    <div class="trow"><div><b>Let people pick more than one</b></div><button class="tgl" id="plM" role="switch" aria-checked="false" aria-label="Allow more than one answer"><i></i></button></div>
    <div class="ctr" style="margin-top:12px"><button class="btn ghost sm" data-x>Cancel</button><button class="btn sm" id="plGo" disabled>Send poll</button></div>`,'pollsheet');
  const box=d.querySelector('#plO'),add=n=>{const i=box.children.length;const w=document.createElement('div');w.className='popt';w.innerHTML=`<input class="inp" maxlength="60" placeholder="Option ${i+1}" autocomplete="off"><button class="ib" data-rm aria-label="Remove option">${ico('x')}</button>`;box.append(w);if(n)w.querySelector('input').focus();upd()};
  const opts=()=>[...box.querySelectorAll('input')].map(i=>i.value.trim()).filter(Boolean);
  const upd=()=>{const n=box.children.length;d.querySelector('#plAdd').hidden=n>=6;box.querySelectorAll('[data-rm]').forEach(b=>b.hidden=n<=2);
    const o=opts();d.querySelector('#plGo').disabled=!d.querySelector('#plQ').value.trim()||o.length<2||new Set(o.map(x=>x.toLowerCase())).size!==o.length};
  add();add();d.addEventListener('input',upd);d.querySelector('#plQ').focus();
  box.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();const ins=[...box.querySelectorAll('input')],i=ins.indexOf(e.target);if(i===ins.length-1&&ins.length<6)add(true);else if(ins[i+1])ins[i+1].focus()}});
  d.onclick=async e=>{if(closeOn(d,e))return;const T=e.target;
    if(T.closest('#plAdd'))return add(true);
    const rm=T.closest('[data-rm]');if(rm){rm.parentElement.remove();[...box.querySelectorAll('input')].forEach((x,i)=>x.placeholder='Option '+(i+1));return upd()}
    const m=T.closest('#plM');if(m)return m.setAttribute('aria-checked',m.getAttribute('aria-checked')!=='true');
    if(T.closest('#plGo')&&!d.querySelector('#plGo').disabled){const q=d.querySelector('#plQ').value.trim().slice(0,200),o=opts().slice(0,6).map(x=>x.slice(0,60));
      d.remove();await sendSpecial('poll',q,{o,m:d.querySelector('#plM').getAttribute('aria-checked')==='true'})}}}
function pollState(m){const o=(m.meta&&Array.isArray(m.meta.o)?m.meta.o:[]).slice(0,6).map(x=>String(x).slice(0,60)),v=votes[m.id]||{},by=o.map((_,i)=>(v[i]||[]).filter(u=>!blocks.has(u)));
  const voters=new Set(by.flat());return {o,by,voters,multi:!!(m.meta&&m.meta.m)}}
function pollBody(m){const {o,by,voters,multi}=pollState(m),n=voters.size,top=Math.max(0,...by.map(x=>x.length));
  return `<div class="poll${m.pend?' up':''}" data-poll="${esc(m.id)}"><div class="pq">${ico('poll')}<div><b>${esc(m.t)}</b><small>${multi?'Pick as many as you like':'Pick one'}</small></div></div>
    ${o.map((x,i)=>{const c=by[i].length,pct=n?Math.round(c/n*100):0,mine=by[i].includes(me);
      return `<button class="po${mine?' on':''}${c&&c===top?' top1':''}" data-pv="${esc(m.id)}" data-i="${i}" style="--p:${pct}%" ${m.pend?'disabled':''}><i class="pk">${ico('check')}</i><span class="pt">${esc(x)}</span><span class="pc">${n?pct+'%':''}</span><i class="pbar"></i></button>`}).join('')}
    <button class="pwho" data-pwho="${esc(m.id)}" ${n?'':'disabled'}>${n?`${n} ${n===1?'vote':'votes'} · see who voted`:'No votes yet'}</button></div>`}
function drawPoll(id){const m=msgs.find(x=>String(x.id)===String(id)),el=$(`#cMsgs .poll[data-poll="${CSS.escape(String(id))}"]`);if(m&&el)el.outerHTML=pollBody(m)}
async function loadVotes(ids){ids=ids.filter(id=>typeof id==='number'&&!votesLoading.has(id));if(!ids.length)return;ids.forEach(id=>votesLoading.add(id));
  const {data,error}=await sb.from('locker_poll_votes').select('message_id,user_id,opt').in('message_id',ids);if(error){ids.forEach(id=>votesLoading.delete(id));return}
  ids.forEach(id=>votes[id]={});(data||[]).forEach(r=>{(votes[r.message_id][r.opt]=votes[r.message_id][r.opt]||[]).push(r.user_id)});
  await ensureProfiles((data||[]).map(r=>r.user_id));ids.forEach(drawPoll)}
function onVote(ev,row){if(!row||!(row.message_id in votes))return;const v=votes[row.message_id],l=v[row.opt]=v[row.opt]||[];
  if(ev==='DELETE'){const i=l.indexOf(row.user_id);if(i>-1)l.splice(i,1)}else if(!l.includes(row.user_id)){l.push(row.user_id);ensureProfiles([row.user_id])}drawPoll(row.message_id)}
async function vote(mid,i){const m=msgs.find(x=>String(x.id)===String(mid));if(!m||m.pend)return;const {by,multi}=pollState(m);
  let mine=by.map((l,k)=>l.includes(me)?k:-1).filter(k=>k>-1);mine=multi?(mine.includes(i)?mine.filter(k=>k!==i):[...mine,i]):(mine.includes(i)?[]:[i]);
  const before=JSON.parse(JSON.stringify(votes[m.id]||{}));const v=votes[m.id]=votes[m.id]||{};
  Object.keys(v).forEach(k=>v[k]=v[k].filter(u=>u!==me));mine.forEach(k=>(v[k]=v[k]||[]).push(me));drawPoll(m.id);
  const {error}=await sb.rpc('locker_poll_vote',{mid:m.id,opts:mine});if(error){votes[m.id]=before;drawPoll(m.id);dbFail(error,'Your vote')}}
function votersSheet(mid){const m=msgs.find(x=>String(x.id)===String(mid));if(!m)return;const {o,by}=pollState(m);
  const d=sheetUp(`<h3>${esc(m.t)}</h3><div class="mlist">${o.map((x,i)=>`<div class="clab">${esc(x)} · ${by[i].length}</div>${by[i].map(u=>`<div class="rq">${avatar(u)}<div><b>${u===me?'You':esc(pname(u))}</b><small>@${esc(pr(u).username||'')}</small></div></div>`).join('')||'<p class="cempty">No votes</p>'}`).join('')}</div><div class="ctr"><button class="btn ghost sm" data-x>Close</button></div>`);
  d.onclick=e=>closeOn(d,e)}

/* ---- game invites ---- */
const roomCode=()=>Array.from({length:4},()=>'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.getRandomValues(new Uint8Array(1))[0]%23]).join('');
function inviteSheet(){
  const d=sheetUp(`<h3>Invite to a game</h3><p>Everyone in this chat gets a button to join your room. You’ll be the host.</p><div class="ginv">${ONLINE_GAMES.map(f=>{const g=gameOf(f);return `<button data-g="${f}"><div class="art">${g.a||''}</div><div><b>${esc(g.n)}</b><small>${esc(g.d||'')}</small></div>${ico('arrow')}</button>`}).join('')}</div><div class="ctr"><button class="btn ghost sm" data-x>Cancel</button></div>`,'invsheet');
  d.onclick=async e=>{if(closeOn(d,e))return;const b=e.target.closest('[data-g]');if(!b)return;d.remove();const code=roomCode();
    const m=await sendSpecial('invite','',{g:b.dataset.g,c:code});if(m){toast('Invite sent. Starting your room…');setTimeout(()=>playGame(b.dataset.g,'host-'+code),500)}}}
const inviteLive=m=>Date.now()-m.at<6*36e5;
function inviteBody(m){const f=m.meta&&m.meta.g,c=m.meta&&m.meta.c,g=gameOf(f),mine=m.by===me,live=inviteLive(m)&&ONLINE_GAMES.includes(f)&&/^[A-Z]{4}$/.test(c||'');
  return `<div class="inv${m.pend?' up':''}${live?'':' over'}"><div class="art">${g.a||''}</div><div class="ib2"><small>${mine?'You invited this chat to play':esc(pname(m.by).split(' ')[0])+' wants to play'}</small><b>${esc(g.n)}</b><span class="code">Room ${esc(c||'')}</span></div>
    <button class="btn sm" data-inv="${esc(m.id)}" ${live&&!m.pend?'':'disabled'}>${!live?'Ended':mine?'Rejoin':'Join'}</button></div>`}
function playGame(f,hash){const g=gameOf(f);if(!g||!g.n)return;window.__playHash=hash||'';curParty=g;go('play')}

/* ---- stories ---- */
const BGS=['#000','#fff','#e9e9e9','linear-gradient(160deg,#000,#444)','linear-gradient(160deg,#fff,#cfcfcf)','#1f1f1f','linear-gradient(200deg,#2b2b2b,#000 60%)','repeating-linear-gradient(45deg,#000 0 14px,#151515 14px 28px)'];
const bgInk=i=>[1,2,4].includes(i)?'#000':'#fff';
async function loadStories(){
  const {data,error}=await sb.from('locker_stories').select('id,user_id,kind,media_path,body,bg,created_at,expires_at').order('created_at').limit(500);if(error)return;
  const fr=new Set(friendList()),s={};(data||[]).forEach(x=>{if((x.user_id===me||fr.has(x.user_id))&&!blocks.has(x.user_id))(s[x.user_id]=s[x.user_id]||[]).push({...x,at:Date.parse(x.created_at)})});
  stories=s;const ids=Object.values(s).flat().filter(x=>x.user_id!==me).map(x=>x.id);
  if(ids.length){const {data:v}=await sb.from('locker_story_views').select('story_id').eq('viewer',me).in('story_id',ids.slice(0,300));(v||[]).forEach(r=>storyViewed.add(r.story_id))}
  await ensureProfiles(Object.keys(s));drawChat();if(!storiesCleaned){storiesCleaned=true;cleanOldStoryFiles()}}
function storiesChanged(){clearTimeout(storyT);storyT=setTimeout(loadStories,400)}
async function cleanOldStoryFiles(){try{const {data}=await sb.storage.from(BUCKET).list(me,{search:'story-',limit:100});const old=(data||[]).filter(f=>{const t=+(f.name.match(/^story-(\d+)/)||[])[1];return t&&t<Date.now()-25*36e5}).map(f=>`${me}/${f.name}`);if(old.length)await sb.storage.from(BUCKET).remove(old)}catch(e){}}
const hasUnseen=u=>(stories[u]||[]).some(x=>!storyViewed.has(x.id));
function storyOrder(){return Object.keys(stories).filter(u=>u!==me&&stories[u].length).sort((a,b)=>hasUnseen(b)-hasUnseen(a)||stories[b].at(-1).at-stories[a].at(-1).at)}
function storyStrip(){const mine=(stories[me]||[]).length;
  return `<div class="stories"><div class="st me${mine?' has':''}"><button data-story="${esc(me)}" aria-label="${mine?'View your story':'Add to your story'}">${avatar(me)}</button><button class="stadd" data-addstory aria-label="Add to your story">${ico('plus')}</button><span>Your story</span></div>${storyOrder().map((u,i)=>`<div class="st${hasUnseen(u)?' new':''}" style="animation-delay:${i*40}ms"><button data-story="${esc(u)}" aria-label="${esc(pname(u))}’s story">${avatar(u)}</button><span>${esc(pname(u).split(' ')[0])}</span></div>`).join('')}</div>`}
function addStorySheet(){
  const d=sheetUp(`<h3>Add to your story</h3><p>Your friends can see it for 24 hours.</p><div class="attach two"><button data-s="photo"><span>${ico('image')}</span><b>Photo</b><small>From your device</small></button><button data-s="text"><span>${ico('note')}</span><b>Text</b><small>Write something</small></button></div><input type="file" accept="image/*" hidden id="sFile"><div class="ctr"><button class="btn ghost sm" data-x>Cancel</button></div>`,'atsheet');
  const f=d.querySelector('#sFile');f.onchange=async()=>{const file=f.files[0];d.remove();if(!file)return;let p;try{p=await prepImage(file)}catch(e){return toast('Couldn’t open that picture.')}storyEditor({photo:p})};
  d.onclick=e=>{if(closeOn(d,e))return;const b=e.target.closest('[data-s]');if(!b)return;if(b.dataset.s==='photo')f.click();else{d.remove();storyEditor({})}}}
function storyEditor({photo}){let bg=0;const url=photo?URL.createObjectURL(photo.blob):'';
  const v=document.createElement('div');v.className='sv sed';
  v.innerHTML=`<div class="sframe"><div class="scontent" id="seC">${photo?`<img src="${url}" alt="">`:''}<textarea id="seT" maxlength="200" placeholder="${photo?'Add a caption…':'Type something…'}" rows="${photo?2:4}" class="${photo?'cap':'big'}"></textarea></div>
    <div class="stop"><button class="sx" data-x aria-label="Cancel">${ico('x')}</button>${photo?'':`<div class="bgs">${BGS.map((b,i)=>`<button data-bg="${i}" style="background:${b}" aria-label="Background ${i+1}" ${i===0?'class="on"':''}></button>`).join('')}</div>`}</div>
    <div class="sbot"><button class="btn sshare" id="seGo">${avInner(me)?`<span class="av sm${user.avatar_path?' pic':''}">${avInner(me)}</span>`:''}Share to your story</button></div></div>`;
  document.body.append(v);document.body.classList.add('noscroll');const t=v.querySelector('#seT'),c=v.querySelector('#seC');
  const paint=()=>{if(!photo){c.style.background=BGS[bg];c.style.color=bgInk(bg);t.style.fontSize=(t.value.length>90?22:t.value.length>40?28:36)+'px'}};paint();t.oninput=paint;setTimeout(()=>t.focus(),300);
  const close=()=>{v.remove();document.body.classList.remove('noscroll');if(url)URL.revokeObjectURL(url)};
  v.onclick=async e=>{const T=e.target;if(T.closest('[data-x]'))return close();const b=T.closest('[data-bg]');if(b){bg=+b.dataset.bg;v.querySelectorAll('[data-bg]').forEach(x=>x.classList.toggle('on',x===b));paint();return t.focus()}
    if(T.closest('#seGo')){const body=t.value.trim().slice(0,200);if(!photo&&!body)return toast('Type something first');const go=v.querySelector('#seGo');busy(go,true,'Sharing…');
      let path=null;if(photo){path=`${me}/story-${Date.now()}.${photo.type==='image/webp'?'webp':'jpg'}`;const up=await sb.storage.from(BUCKET).upload(path,photo.blob,{contentType:photo.type,upsert:false,cacheControl:'86400'});
        if(up.error){busy(go,false);return dbFail(up.error,'Your story')}localUrl[path]=url}
      const {error}=await sb.from('locker_stories').insert({kind:photo?'image':'text',media_path:path,body,bg:photo?0:bg});
      if(error){busy(go,false);if(path)sb.storage.from(BUCKET).remove([path]).catch(()=>{});return /too many/.test(error.message||'')?toast('You can have up to 30 stories at once'):dbFail(error,'Your story')}
      v.remove();document.body.classList.remove('noscroll');toast('Added to your story');await loadStories()}}}
let SV=null;
function openStories(u){const order=u===me?[me]:storyOrder();let ui=order.indexOf(u);if(ui<0||!(stories[u]||[]).length)return u===me?addStorySheet():null;
  const list=stories[u],si=u===me?0:Math.max(0,list.findIndex(x=>!storyViewed.has(x.id)));
  const v=document.createElement('div');v.className='sv';v.tabIndex=-1;document.body.append(v);document.body.classList.add('noscroll');
  SV={v,order,ui,si,t0:0,el:0,paused:false,dur:6000,raf:0};v.addEventListener('keydown',e=>{if(e.key==='Escape')closeStory();else if(e.key==='ArrowRight')storyStep(1);else if(e.key==='ArrowLeft')storyStep(-1)});
  let downT=0,held=false;
  v.addEventListener('pointerdown',e=>{if(e.target.closest('button,input,.sbot,.stop'))return;held=false;downT=setTimeout(()=>{held=true;SV&&(SV.paused=true,v.classList.add('held'))},220)});
  v.addEventListener('pointerup',e=>{clearTimeout(downT);if(!SV)return;if(held){SV.paused=false;v.classList.remove('held');held=false;return}
    if(e.target.closest('button,input,.sbot,.stop'))return;const r=v.querySelector('.sframe').getBoundingClientRect();storyStep(e.clientX<r.left+r.width*.33?-1:1)});
  v.onclick=storyClick;showStory();v.focus();SV.raf=requestAnimationFrame(storyTick)}
function closeStory(){if(!SV)return;cancelAnimationFrame(SV.raf);SV.v.remove();SV=null;document.body.classList.remove('noscroll');drawChat()}
function curStory(){return SV&&(stories[SV.order[SV.ui]]||[])[SV.si]}
function storyStep(dir){if(!SV)return;const list=stories[SV.order[SV.ui]]||[];SV.si+=dir;
  if(SV.si>=list.length){SV.ui++;SV.si=0;if(SV.ui>=SV.order.length)return closeStory()}
  else if(SV.si<0){if(SV.ui===0){SV.si=0}else{SV.ui--;SV.si=Math.max(0,(stories[SV.order[SV.ui]]||[]).length-1)}}
  showStory()}
function storyTick(ts){if(!SV)return;const s=curStory();if(!s)return closeStory();
  if(!SV.paused&&SV.ready){if(!SV.last)SV.last=ts;SV.el+=ts-SV.last}SV.last=ts;
  const bar=SV.v.querySelector('.sprog i.cur b');if(bar)bar.style.transform=`scaleX(${Math.min(1,SV.el/SV.dur)})`;
  if(SV.el>=SV.dur){storyStep(1);if(!SV)return}SV.raf=requestAnimationFrame(storyTick)}
function showStory(){const s=curStory();if(!s)return closeStory();const u=s.user_id,list=stories[u],own=u===me;SV.el=0;SV.last=0;SV.ready=s.kind!=='image';
  const src=s.media_path?(localUrl[s.media_path]||mediaSrc(s.media_path)):'';
  SV.v.innerHTML=`<div class="sframe"><div class="scontent${s.kind==='text'?' txt':''}" style="${s.kind==='text'?`background:${BGS[s.bg]||BGS[0]};color:${bgInk(s.bg)}`:''}">${s.kind==='image'?(src?`<img src="${esc(src)}" alt="Story photo">`:'<span class="spin"></span>'):''}${s.body?`<p class="${s.kind==='image'?'cap':'big'}" style="${s.kind==='text'?`font-size:${s.body.length>90?22:s.body.length>40?28:36}px`:''}">${esc(s.body)}</p>`:''}</div>
    <div class="stop"><div class="sprog">${list.map((x,i)=>`<i class="${i<SV.si?'done':i===SV.si?'cur':''}"><b></b></i>`).join('')}</div>
      <div class="shead">${avatar(u)}<div><b>${own?'Your story':esc(pname(u))}</b><small>${ago(s.at)} ago</small></div><button class="sx" data-sopt aria-label="Story options">${ico('dots')}</button><button class="sx" data-sclose aria-label="Close">${ico('x')}</button></div></div>
    <div class="sbot">${own?`<button class="sviews" data-sviews>${ico('eye')}<span id="svN">Seen by …</span></button><button class="btn sm sadd" data-sadd>${ico('plus')}Add</button>`
      :`<form class="sreply" id="srF"><input maxlength="300" placeholder="Reply to ${esc(pname(u).split(' ')[0])}…" enterkeyhint="send"><button type="button" class="sx" data-heart aria-label="Send a heart">${ico('heart')}</button></form>`}</div></div>`;
  if(s.kind==='image'){const img=SV.v.querySelector('.scontent img');if(img){img.complete?SV.ready=true:img.onload=()=>{if(SV)SV.ready=true};img.onerror=()=>{if(SV)SV.ready=true}}
    else signPaths([s.media_path]).then(()=>{if(curStory()===s)showStory()}).catch(()=>{if(SV)SV.ready=true})}
  const f=SV.v.querySelector('#srF');if(f){const inp=f.querySelector('input');inp.onfocus=()=>{SV.paused=true};inp.onblur=()=>{if(SV)SV.paused=false};f.onsubmit=e=>{e.preventDefault();const t=inp.value.trim();if(t){inp.value='';inp.blur();storyReply(s,t)}}}
  if(own)storyViewers(s,true);else if(!storyViewed.has(s.id)){storyViewed.add(s.id);sb.from('locker_story_views').insert({story_id:s.id}).then(()=>{})}
  const next=list[SV.si+1]||(stories[SV.order[SV.ui+1]]||[])[0];if(next&&next.media_path&&!mediaSrc(next.media_path)&&!localUrl[next.media_path])signPaths([next.media_path]).catch(()=>{})}
async function storyReply(s,t){const k=dKey(s.user_id);if(!friendList().includes(s.user_id))return toast('You can only reply to friends');
  const {error}=await sb.from('locker_messages').insert({room:k,body:t.slice(0,500),media_meta:{sr:s.id,sk:s.kind,sb:(s.body||'').slice(0,60)}});if(error)return dbFail(error,'Your reply');toast('Reply sent')}
async function storyViewers(s,countOnly){const {data}=await sb.from('locker_story_views').select('viewer,viewed_at').eq('story_id',s.id).order('viewed_at',{ascending:false}).limit(300);
  const ids=(data||[]).map(x=>x.viewer);await ensureProfiles(ids);
  if(countOnly){const el=SV&&SV.v.querySelector('#svN');if(el&&curStory()===s)el.textContent=ids.length?`Seen by ${ids.length}`:'No views yet';return}
  if(SV)SV.paused=true;const d=sheetUp(`<h3>Seen by ${ids.length}</h3><div class="mlist">${(data||[]).map(x=>`<div class="rq">${avatar(x.viewer)}<div><b>${esc(pname(x.viewer))}</b><small>${ago(Date.parse(x.viewed_at))} ago</small></div></div>`).join('')||'<p class="cempty">Nobody has seen this yet.</p>'}</div><div class="ctr"><button class="btn ghost sm" data-x>Close</button></div>`,'top');
  d.onclick=e=>{if(closeOn(d,e)&&SV)SV.paused=false}}
async function storyClick(e){const T=e.target,s=curStory();if(!s)return;
  if(T.closest('[data-sclose]'))return closeStory();
  if(T.closest('[data-sadd]')){closeStory();return addStorySheet()}
  if(T.closest('[data-sviews]'))return storyViewers(s);
  if(T.closest('[data-heart]')){T.closest('[data-heart]').classList.add('pop');return storyReply(s,'❤️')}
  if(T.closest('[data-sopt]')){SV.paused=true;const own=s.user_id===me;
    const d=sheetUp(`<div class="acts">${own||isAdmin?`<button data-a="del" class="danger">${ico('trash')}Delete ${own?'this story':'story (admin)'}</button>`:''}${own?'':`<button data-a="rep">${ico('flag')}Report</button><button data-a="msg">${ico('chat')}Message ${esc(pname(s.user_id).split(' ')[0])}</button>`}</div><div class="ctr"><button class="btn ghost sm" data-x>Cancel</button></div>`,'top');
    d.onclick=async ev=>{if(closeOn(d,ev)){if(SV)SV.paused=false;return}const a=ev.target.closest('[data-a]');if(!a)return;d.remove();
      if(a.dataset.a==='del'){if(!await ask('Delete this story?','It will be removed for everyone.','Delete')){if(SV)SV.paused=false;return}
        const {error}=await sb.from('locker_stories').delete().eq('id',s.id);if(error){if(SV)SV.paused=false;return dbFail(error,'Deleting')}
        if(s.media_path)sb.storage.from(BUCKET).remove([s.media_path]).catch(()=>{});const l=stories[s.user_id];l.splice(l.indexOf(s),1);if(!l.length)delete stories[s.user_id];
        toast('Story deleted');if(!curStory()){if(SV&&SV.si>0){SV.si--;showStory()}else closeStory()}else showStory()}
      else if(a.dataset.a==='rep'){if(SV)SV.paused=false;const {error}=await sb.from('locker_reports').insert({reported:s.user_id,message_text:'[Story] '+(s.body||''),media_path:s.media_path||null,reason:'Reported from their story'});
        if(error)return dbFail(error,'Your report');toast('Report sent. Thanks for telling us.')}
      else if(a.dataset.a==='msg'){closeStory();openRoomKey(dKey(s.user_id))}};return}}

/* ---- light (Mono) / dark (Midnight) ---- */
let themePref=store.get('locker:theme','light');
const darkMQ=matchMedia('(prefers-color-scheme: dark)');
function applyTheme(animate){const d=themePref==='dark'||(themePref==='system'&&darkMQ.matches),root=document.documentElement;
  if(animate){root.classList.add('theming');clearTimeout(applyTheme.t);applyTheme.t=setTimeout(()=>root.classList.remove('theming'),650)}
  root.dataset.theme=d?'dark':'light';window.__dotInk=d?'244,244,245':'0,0,0';const m=document.querySelector('meta[name=theme-color]');if(m)m.content=d?'#09090b':'#f5f5f6';
  const q=$('#themeQuick');if(q){q.innerHTML=ico(d?'sun':'moon');q.setAttribute('aria-label',d?'Switch to light mode':'Switch to dark mode')}
  $$('#pTheme [data-th]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.th===themePref))}
function setTheme(p){themePref=p;store.set('locker:theme',p);applyTheme(true)}
if(darkMQ.addEventListener)darkMQ.addEventListener('change',()=>{if(themePref==='system')applyTheme(true)});
applyTheme(false);
/* chat: tap into an open conversation and the friends list slides away (iPad and computers) */
$('#chat').addEventListener('pointerdown',e=>{const c=$('#chat');if(innerWidth<=860||!curRoom||c.classList.contains('focus')||c.classList.contains('noroom'))return;
  const cv=e.target.closest('.cv');if(!cv||e.target.closest('#cBack'))return;c.classList.add('focus')});
/* collapse the sidebar to icons + picture (iPad and computers); remembered on this device */
{const tog=$('#sideTog'),app=$('#app');
 const lbl=()=>{const m=app.classList.contains('mini');tog.setAttribute('aria-label',m?'Expand sidebar':'Collapse sidebar');tog.setAttribute('aria-expanded',String(!m));tog.title=m?'Expand sidebar':'Collapse sidebar';
   $$('.side .nav').forEach(n=>{if(m)n.title=n.querySelector('span').textContent;else n.removeAttribute('title')})};
 let mini=false;try{mini=localStorage.getItem('locker-side-mini')==='1'}catch(e){}
 if(mini){app.style.transition='none';app.classList.add('mini');requestAnimationFrame(()=>requestAnimationFrame(()=>app.style.transition=''))}
 lbl();
 tog.onclick=()=>{const m=app.classList.toggle('mini');try{localStorage.setItem('locker-side-mini',m?'1':'0')}catch(e){}lbl();if(window.LGX)LGX.wake(900)};}
$('#themeQuick').onclick=()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');
function themePicker(){return `<h3>Appearance</h3><div class="themes" id="pTheme" role="group" aria-label="Appearance">${[['light','Mono','sun','l'],['dark','Midnight','moon','d'],['system','Auto','','a']].map(([k,n,i,c])=>`<button type="button" data-th="${k}" aria-pressed="${themePref===k}"><span class="tp ${c}"><i></i><i></i></span><span>${i?ico(i):''}${n}</span></button>`).join('')}</div>`}

/* ---- online games keep running in the background ---- */
// Leaving the game screen used to close the game, so a host who went back to the chat to wait for friends
// lost their room. Now an online game stays connected, with a bar to get back to it.
const onlineGameActive=()=>Object.keys(roomCache).length>0&&!!$('#pFrame iframe');
function closeGame(){const had=!!$('#pFrame').innerHTML;
  // ask the game to save right now: phones don't always tell a frame it's being closed, and its away-time counts from this save
  try{const w=$('#pFrame iframe')?.contentWindow;if(w)w.dispatchEvent(new Event('pagehide'))}catch(e){}
  $('#pFrame').innerHTML='';leaveGameRooms();hideGameBar();if(had)setTimeout(gsPush,50)}
function showGameBar(){if(!curParty)return;let b=$('#gameBar');
  if(!b){b=document.createElement('div');b.id='gameBar';b.className='gbar';b.setAttribute('role','status');document.body.append(b)}
  b.innerHTML=`<span class="gdot" aria-hidden="true"></span><span class="gt"><b>${esc(curParty.n)}</b><small>Still in your room. Friends can join.</small></span><button class="btn sm" data-gb="back">Back to game</button><button class="ib" data-gb="leave" aria-label="Leave the game">${ico('x')}</button>`;
  b.onclick=async e=>{const x=e.target.closest('[data-gb]');if(!x)return;
    if(x.dataset.gb==='back')return go('play');
    if(await ask(`Leave ${curParty.n}?`,'You’ll leave the room. If you’re the host, the game ends for everyone.','Leave'))closeGame()};
  requestAnimationFrame(()=>b.classList.add('on'));document.body.classList.add('hasgbar')}
function hideGameBar(){const b=$('#gameBar');if(b){b.classList.remove('on');setTimeout(()=>{if(!b.classList.contains('on'))b.remove()},400)}document.body.classList.remove('hasgbar')}

/* ---------- online rooms for party games (Supabase Realtime) ----------
   The party games were written for claude.ai's `room` API. This gives them the same
   calls (join, emit, on, presence, peers, onPeers, connected, onConnection, leave),
   powered by Supabase Realtime, so online play works on the website. */
const PEER=Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-4);
const roomCache={};
function makeRoom(name){
  const ch=sb.channel('lockergame:'+name,{config:{broadcast:{self:true},presence:{key:PEER}}});
  let mine={},isUp=false,snap=Object.freeze([]),closed=false;
  // Presence is how the games share state. The server drops updates sent too close together, so quick changes
  // are grouped and the latest one is always sent, retried until the server says ok.
  let trackT=0,tracking=false,dirty=false,sentKey='';
  const flush=()=>{trackT=0;if(!isUp||closed)return;if(tracking){dirty=true;return}
    const body={...mine},key=JSON.stringify(body);if(key===sentKey&&!dirty)return;tracking=true;dirty=false;
    Promise.resolve(ch.track(body)).then(res=>{tracking=false;if(res==='ok'||res===undefined)sentKey=key;else dirty=true;
      if(dirty||JSON.stringify(mine)!==sentKey)schedule(res==='ok'||res===undefined?150:700)}).catch(()=>{tracking=false;dirty=true;schedule(900)})};
  const schedule=ms=>{if(trackT)return;trackT=setTimeout(flush,ms)};
  const keepAlive=setInterval(()=>{if(isUp&&!tracking&&JSON.stringify(mine)!==sentKey)schedule(0)},2500);
  // broadcasts that the server turns away are sent again
  const send=(payload,tries=0)=>Promise.resolve(ch.send({type:'broadcast',event:'m',payload})).then(res=>{
    if(res&&res!=='ok'&&tries<5)return new Promise(ok=>setTimeout(ok,250*(tries+1))).then(()=>send(payload,tries+1))}).catch(()=>{});
  const peerCbs=new Set(),conCbs=new Set(),topicCbs={};
  const meP=()=>({peer:PEER,by:me,isMe:true,sameTab:true,kind:'viewer',guest:false,presence:Object.freeze({...mine}),updatedAt:Date.now()});
  function rebuild(){const st=ch.presenceState();const arr=Object.entries(st).map(([k,v])=>{const p={...(v[v.length-1]||{})};delete p.presence_ref;
      return Object.freeze({peer:k,by:null,isMe:k===PEER,sameTab:k===PEER,kind:'viewer',guest:false,presence:Object.freeze(p),updatedAt:Date.now()})});
    if(!arr.some(p=>p.sameTab))arr.push(Object.freeze(meP()));return Object.freeze(arr)}
  ch.on('presence',{event:'sync'},()=>{const before=snap;snap=rebuild();
    const joined=snap.filter(p=>!before.some(b=>b.peer===p.peer)),left=before.filter(b=>!snap.some(p=>p.peer===b.peer));
    const updated=snap.filter(p=>before.some(b=>b.peer===p.peer&&JSON.stringify(b.presence)!==JSON.stringify(p.presence)));
    peerCbs.forEach(f=>{try{f({peers:snap,joined,left,updated})}catch(e){console.error(e)}})});
  ch.on('broadcast',{event:'m'},({payload})=>{if(!payload)return;const set=topicCbs[payload.t];if(!set)return;
    const msg=Object.freeze({topic:payload.t,data:payload.d,peer:payload.p,by:null,isMe:payload.p===PEER,sameTab:payload.p===PEER,kind:'viewer',guest:false});
    set.forEach(f=>{try{f(msg)}catch(e){console.error(e)}})});
  const ready=new Promise((res,rej)=>{const t=setTimeout(()=>rej({code:'upstream_error',message:'No answer'}),10000);
    ch.subscribe(st=>{const up=st==='SUBSCRIBED';if(up!==isUp){isUp=up;conCbs.forEach(f=>f(up))}
      if(up){clearTimeout(t);snap=rebuild();sentKey='';schedule(0);res()}})});
  const api={
    name,
    emit:(topic,data)=>isUp?send({t:topic,d:data,p:PEER}):Promise.resolve(),
    on(topic,fn){if(typeof fn!=='function')throw new TypeError('handler must be a function');(topicCbs[topic]=topicCbs[topic]||new Set()).add(fn);return()=>topicCbs[topic].delete(fn)},
    async presence(patch){Object.entries(patch||{}).forEach(([k,v])=>{if(v===null)delete mine[k];else mine[k]=v});schedule(40)},
    peers:()=>snap,
    onPeers(fn){peerCbs.add(fn);setTimeout(()=>{if(peerCbs.has(fn))fn({peers:snap,joined:snap,left:[],updated:[]})});return()=>peerCbs.delete(fn)},
    connected:()=>isUp,
    onConnection(fn){conCbs.add(fn);setTimeout(()=>{if(conCbs.has(fn))fn(isUp)});return()=>conCbs.delete(fn)},
    async leave(){if(closed)return;closed=true;clearTimeout(trackT);clearInterval(keepAlive);delete roomCache[name];peerCbs.clear();conCbs.clear();await sb.removeChannel(ch)},
    async join(n){if(!/^[a-z0-9][a-z0-9_.-]{0,47}$/.test(n))throw {code:'invalid_argument',message:'Bad room name'};
      if(roomCache[n])return roomCache[n].p;const r=makeRoom(n);roomCache[n]={r,p:r.__ready.then(()=>r,e=>{delete roomCache[n];r.leave().catch(()=>{});throw e})};return roomCache[n].p},
    canSendToClaudeSession:async()=>'off',
    sendToClaudeSession:async()=>{throw {code:'claude_unavailable'}}
  };
  Object.defineProperty(api,'__ready',{value:ready});
  return api;
}
let lobbyRoom=null;
window.__lockerUse=n=>{if(n!=='room'||!sb||!me)return Promise.resolve(null);if(!lobbyRoom){lobbyRoom=makeRoom('lobby');lobbyRoom.__ready.catch(()=>{})}return Promise.resolve(lobbyRoom)};
function leaveGameRooms(){Object.values(roomCache).forEach(c=>c.r.leave().catch(()=>{}))}

/* ---------- games ---------- */
let cleanup=null;
function stopGame(){if(cleanup){cleanup();cleanup=null}}
const best=(k,v,lower)=>{const b=data.best[k];if(v==null)return b;if(b==null||(lower?v<b:v>b)){data.best[k]=v;saveData();return true}return false};
const arts={
 snake:`<svg viewBox="0 0 200 96"><path d="M30 70h40V30h50v30h40" fill="none" stroke="currentColor" stroke-width="10" stroke-linejoin="round"/><rect x="164" y="54" width="12" height="12" rx="2" fill="currentColor"/><circle cx="180" cy="30" r="5" fill="currentColor"/></svg>`,
 g2048:`<svg viewBox="0 0 200 96">${[0,1,2,3].map(i=>`<rect x="${42+i*30}" y="20" width="26" height="26" rx="5" fill="currentColor" opacity="${.15+i*.28}"/><rect x="${42+i*30}" y="50" width="26" height="26" rx="5" fill="currentColor" opacity="${.85-i*.22}"/>`).join('')}</svg>`,
 ttt:`<svg viewBox="0 0 200 96" stroke="currentColor" stroke-width="3" fill="none"><path d="M85 14v68M115 14v68M60 38h80M60 60h80"/><path d="M66 18l12 14M78 18 66 32" stroke-width="4"/><circle cx="100" cy="49" r="7" stroke-width="4"/><path d="M122 64l12 14M134 64l-12 14" stroke-width="4"/></svg>`,
 memory:`<svg viewBox="0 0 200 96">${[0,1,2,3].map(i=>`<rect x="${40+i*32}" y="${i%2?28:20}" width="26" height="40" rx="5" fill="${i==1?'currentColor':'none'}" stroke="currentColor" stroke-width="2.5" transform="rotate(${i*4-6} ${53+i*32} 48)"/>`).join('')}</svg>`,
 react:`<svg viewBox="0 0 200 96" fill="none" stroke="currentColor" stroke-width="3"><circle cx="100" cy="50" r="30"/><circle cx="100" cy="50" r="16" fill="currentColor"/><path d="M100 10v8M100 82v8M60 50h8M132 50h8"/></svg>`
};
const games=[
 {k:'snake',n:'Snake',d:'Eat, grow, don’t bite yourself',f:snake},
 {k:'g2048',n:'2048',d:'Slide and merge to reach 2048',f:g2048},
 {k:'ttt',n:'Tic-Tac-Toe',d:'Beat the computer, if you can',f:ttt},
 {k:'memory',n:'Memory',d:'Match all eight pairs',f:memory},
 {k:'react',n:'Reaction',d:'How fast are your reflexes?',f:reaction}
];
const bestLabel={snake:v=>v,g2048:v=>v,ttt:v=>v+' wins',memory:v=>v+' moves',react:v=>v+' ms'};
const party=[
 {n:'Who Said It?',f:'who-said-it',d:'Guess who wrote each answer',a:`<svg viewBox="0 0 200 96" fill="none" stroke="currentColor" stroke-width="3"><path d="M62 24h50a8 8 0 0 1 8 8v20a8 8 0 0 1-8 8H84l-12 10V60H62a8 8 0 0 1-8-8V32a8 8 0 0 1 8-8z"/><path d="M128 40h14a6 6 0 0 1 6 6v14a6 6 0 0 1-6 6h-4v8l-9-8h-1" /><path d="M80 37c0-5 4-8 8-8s8 3 8 7c0 5-8 6-8 11M88 52v1" stroke-width="3.5"/></svg>`},
 {n:'The Imposter',f:'imposter',d:'One of you doesn’t know the word',a:`<svg viewBox="0 0 200 96">${[0,1,2,3].map(i=>`<g transform="translate(${46+i*30} ${i==2?26:30})"><circle cx="11" cy="12" r="9" fill="${i==2?'currentColor':'none'}" stroke="currentColor" stroke-width="2.5"/><path d="M-1 52c0-14 5-24 12-24s12 10 12 24z" fill="${i==2?'currentColor':'none'}" stroke="currentColor" stroke-width="2.5"/></g>`).join('')}</svg>`},
 {n:'Doodle Relay',f:'doodle-relay',d:'Draw, guess, pass it on',a:`<svg viewBox="0 0 200 96" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><rect x="40" y="18" width="52" height="60" rx="6"/><path d="M50 60c6-14 12-22 18-12s10 6 14-6"/><path d="M100 48h14m-5-5 5 5-5 5"/><rect x="122" y="18" width="40" height="60" rx="6"/><path d="M130 36h24M130 46h18M130 56h22"/></svg>`},
 {n:'Fake Artist',f:'fake-artist',d:'One line each. Spot the faker',a:`<svg viewBox="0 0 200 96" fill="none" stroke="currentColor" stroke-linecap="round"><path d="M50 64c14-30 30-40 44-30" stroke-width="3"/><path d="M94 34c10 8 20 24 40 20" stroke-width="3" stroke-dasharray="6 6"/><path d="M134 54c10-2 14-14 18-22" stroke-width="5"/><circle cx="100" cy="72" r="3" fill="currentColor"/></svg>`}
];
const arcade=[
 {n:'Low Gear',f:'low-gear',d:'Downhill dodging through four worlds',a:''},
 {n:'Flip Out',f:'flip-out',d:'Drive, flip and don’t crash',a:`<svg viewBox="0 0 200 96" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M14 84c40 0 52-30 92-30s54 22 80 22"/><g transform="rotate(-14 96 46)"><path d="M70 48h50l-6-14H92z" fill="currentColor"/><path d="M64 48h62v8H64z"/><circle cx="78" cy="60" r="8" fill="currentColor"/><circle cx="114" cy="60" r="8" fill="currentColor"/></g></svg>`},
 {n:'Wingbeat',f:'wingbeat',d:'Flap through the gaps',a:`<svg viewBox="0 0 200 96" fill="none" stroke="currentColor" stroke-width="3"><rect x="128" y="-4" width="22" height="34" rx="3" fill="currentColor"/><rect x="128" y="62" width="22" height="40" rx="3" fill="currentColor"/><circle cx="82" cy="48" r="13"/><circle cx="87" cy="44" r="2.5" fill="currentColor"/><path d="M95 50l9 2-9 3"/><path d="M70 50c-8-6-10 4-2 6"/><path d="M36 58c10-4 16-10 26-12" stroke-dasharray="4 6"/></svg>`},
 {n:'One More Year',f:'one-more-year',d:'Live a whole life, one year at a time',a:`<svg viewBox="0 0 200 96" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><rect x="62" y="16" width="76" height="66" rx="8"/><path d="M62 34h76M80 10v12M120 10v12"/><path d="M100 72s-16-9-16-20a8 8 0 0 1 16-3 8 8 0 0 1 16 3c0 11-16 20-16 20z" fill="currentColor"/></svg>`},
 {n:'Dough Empire',f:'dough-empire',d:'Bake your way to a cookie empire',a:`<svg viewBox="0 0 200 96" fill="none" stroke="currentColor" stroke-width="3"><circle cx="100" cy="48" r="32"/><g fill="currentColor" stroke="none"><circle cx="88" cy="38" r="4"/><circle cx="112" cy="36" r="3"/><circle cx="114" cy="58" r="4"/><circle cx="90" cy="60" r="3.5"/><circle cx="101" cy="48" r="2.5"/></g><path d="M150 50v26l6-5 4 9 5-2-4-9h9z" stroke-linejoin="round"/></svg>`},
 {n:'Blast Block',f:'blast-block',d:'Fit the blocks, clear the lines',a:`<svg viewBox="0 0 200 96" fill="none" stroke="currentColor" stroke-width="3"><rect x="64" y="12" width="72" height="72" rx="6"/><g fill="currentColor" stroke="none"><rect x="70" y="66" width="12" height="12" rx="2"/><rect x="84" y="66" width="12" height="12" rx="2"/><rect x="98" y="66" width="12" height="12" rx="2"/><rect x="118" y="52" width="12" height="12" rx="2"/><rect x="118" y="66" width="12" height="12" rx="2"/></g><path d="M150 30h12v12h12v12h-24z" stroke-linejoin="round"/></svg>`},
 /* Arcade98 is hidden for now: its games aren't in the repo yet. Put this line back to show it:
 {n:'Arcade98 Games',f:'arcade98',d:'Your retro arcade collection',a:`<svg viewBox="0 0 200 96" fill="none" stroke="currentColor" stroke-width="3"><rect x="70" y="12" width="60" height="72" rx="6"/><rect x="80" y="22" width="40" height="28" rx="2"/><circle cx="90" cy="66" r="5"/><circle cx="110" cy="62" r="3" fill="currentColor"/><circle cx="118" cy="70" r="3" fill="currentColor"/></svg>`} */
];
/* full-colour thumbnails from js/game-art.js; the line drawings above stay as a fallback */
const GA=k=>(window.GameArt||{})[k]||'';
for(const g of [...party,...arcade])g.a=GA(g.f)||g.a;for(const k in arts)arts[k]=GA(k)||arts[k];
let curParty=null;
function renderPlay(){const g=curParty;$('#pTitle').textContent=g.n;
  if(!gsReady&&!gsPlayOK&&me){$('#pFrame').innerHTML='';Promise.race([gsPull(),new Promise(r=>setTimeout(r,4000))]).then(()=>{gsPlayOK=true;if(curParty===g&&$('#v-play')?.classList.contains('on'))renderPlay()});return}
  const h=window.__playHash||'';window.__playHash='';if(h||$('#pFrame iframe')?.dataset.f!==g.f){if($('#pFrame').innerHTML)closeGame();$('#pFrame').innerHTML=`<iframe data-f="${g.f}" src="games/${g.f}.html${h?'#'+h:''}" title="${esc(g.n)}" allow="fullscreen; autoplay"></iframe>`}}
$('#pBack').onclick=()=>go('games');
$('#pFull').onclick=()=>{const f=$('#pFrame iframe');if(!f)return;const r=f.requestFullscreen||f.webkitRequestFullscreen;if(r)Promise.resolve(r.call(f)).catch(()=>toast('Full screen isn’t available here'));else toast('Full screen isn’t available here')};
function showGameList(){
  stopGame();$('#gStage').classList.remove('on');$('#gList').style.display='';
  let gd=$('#gDaily');if(!gd){gd=document.createElement('div');gd.id='gDaily';gd.className='gdaily';gd.dataset.dlcard='';$('#gList .lead').after(gd);gd.onclick=e=>{if(e.target.closest('[data-daily]'))openGame(DAILYG)}}
  dlCard(gd);
  $('#gGrid').innerHTML=games.map((g,i)=>{const b=best(g.k);return `<button class="tile gcard" style="--i:${i}" data-g="${i}"><div class="art">${arts[g.k]}</div><div><h3>${g.n}</h3><p>${g.d}${b!=null?` · Best ${bestLabel[g.k](b)}`:''}</p></div></button>`}).join('');
  $$('#gGrid [data-g]').forEach(b=>b.onclick=()=>openGame(games[b.dataset.g]));
  const card=(list,off,tag)=>list.map((g,i)=>`<button class="tile gcard" style="--i:${i+off}" data-${tag}="${i}"><div class="art">${g.a}</div>${ico('arrow','i arr')}<div><h3>${g.n}</h3><p>${g.d}</p></div></button>`).join('');
  $('#gMine').innerHTML=card(party,0,'p');$('#gArcade').innerHTML=card(arcade,4,'a');
  $$('#gMine [data-p]').forEach(b=>b.onclick=()=>{curParty=party[b.dataset.p];go('play')});
  $$('#gArcade [data-a]').forEach(b=>b.onclick=()=>{curParty=arcade[b.dataset.a];go('play')});
}
function openGame(g){stopGame();$('#gList').style.display='none';$('#gStage').classList.remove('on');void $('#gStage').offsetWidth;$('#gStage').classList.add('on');$('#gTitle').innerHTML=`<span class="qico" aria-hidden="true">${arts[g.k]||''}</span>${esc(g.n)}`;$('#gBody').innerHTML='';g.f($('#gBody'));window.scrollTo({top:0})}
$('#gBack').onclick=showGameList;
const colors=()=>{const s=getComputedStyle(document.body);return {ink:s.color,bg:s.backgroundColor}};
function swipe(el,cb){let sx,sy;el.addEventListener('touchstart',e=>{sx=e.touches[0].clientX;sy=e.touches[0].clientY},{passive:true});el.addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-sx,dy=e.changedTouches[0].clientY-sy;if(Math.max(Math.abs(dx),Math.abs(dy))<24)return;cb(Math.abs(dx)>Math.abs(dy)?(dx>0?'R':'L'):(dy>0?'D':'U'))})}
const keyDir=e=>({ArrowUp:'U',ArrowDown:'D',ArrowLeft:'L',ArrowRight:'R',w:'U',s:'D',a:'L',d:'R',W:'U',S:'D',A:'L',D:'R'})[e.key];

/* ---------- quick games ----------
   Each game sits in a coloured board (.qstage) with chunky score pills on top. Shared bits below:
   number bumps, little bursts, confetti and the pop-up card used for start, win and game over. */
const RM=matchMedia('(prefers-reduced-motion: reduce)');
const QO='#17171a';
const qDark=()=>document.documentElement.dataset.theme==='dark';
const CONF=['#ff4d6d','#ffd21f','#22c55e','#3b82f6','#a06bff','#ff9f43'];
const qpad=`<div class="qpad"><span></span><button data-d="U" aria-label="Up">${ico('up')}</button><span></span><button data-d="L" aria-label="Left">${ico('left')}</button><button data-d="D" aria-label="Down">${ico('down')}</button><button data-d="R" aria-label="Right">${ico('right')}</button></div>`;
function qShell(k,stats,tools,body,foot=''){return `<div class="qg" data-q="${k}"><div class="qhud">${stats.map(([l,id,v])=>`<div class="qs"><small>${l}</small><b id="${id}">${v}</b></div>`).join('')}${tools||''}</div><div class="qstage">${body}<div class="qfx"></div></div>${foot}</div>`}
function qSet(id,v){const b=document.getElementById(id);if(!b||b.textContent===String(v))return;b.textContent=v;b.classList.remove('bump');void b.offsetWidth;b.classList.add('bump')}
function qPlus(id,txt){const b=document.getElementById(id);if(!b||RM.matches)return;const s=document.createElement('i');s.className='qplus';s.textContent=txt;b.parentNode.append(s);setTimeout(()=>s.remove(),800)}
function qAt(fx,e){const a=fx.getBoundingClientRect(),r=e.getBoundingClientRect();return [r.left-a.left+r.width/2,r.top-a.top+r.height/2]}
function qFloat(fx,x,y,txt){if(RM.matches)return;const s=document.createElement('i');s.className='qf';s.textContent=txt;s.style.cssText=`left:${x}px;top:${y}px`;fx.append(s);setTimeout(()=>s.remove(),800)}
function qBurst(fx,x,y,cols,n=14,spread=60){if(RM.matches)return;for(let i=0;i<n;i++){const s=document.createElement('i'),a=Math.random()*6.283,d=spread*(.45+Math.random()*.75);s.className='qp';s.style.cssText=`left:${x}px;top:${y}px;--dx:${Math.cos(a)*d|0}px;--dy:${Math.sin(a)*d|0}px;--r:${Math.random()*540|0}deg;background:${cols[i%cols.length]}`;fx.append(s);setTimeout(()=>s.remove(),900)}}
function qConfetti(fx,n=70){if(RM.matches)return;const h=fx.clientHeight+30,w=fx.clientWidth;for(let i=0;i<n;i++){const s=document.createElement('i'),t=1.3+Math.random()*1.1;s.className='qc';s.style.cssText=`left:${Math.random()*w|0}px;--h:${h}px;--dx:${(Math.random()-.5)*140|0}px;--r:${(Math.random()-.5)*900|0}deg;--t:${t.toFixed(2)}s;--d:${(Math.random()*.35).toFixed(2)}s;background:${CONF[i%CONF.length]}${Math.random()<.3?';border-radius:50%;height:8px':''}`;fx.append(s);setTimeout(()=>s.remove(),(t+.5)*1000)}}
function qBanner(st,o,on){st.querySelectorAll('.qban:not(.out)').forEach(d=>{d.classList.add('out');setTimeout(()=>d.remove(),220)});if(!o)return;const d=document.createElement('div');d.className='qban';d.innerHTML=`<div class="qbc">${o.t?`<b>${o.t}</b>`:''}${o.s?`<p>${o.s}</p>`:''}${o.b?`<button class="qbtn">${o.b}</button>`:''}</div>`;st.insertBefore(d,st.querySelector('.qfx'));if(o.b){const b=d.querySelector('.qbtn');b.onclick=e=>{e.stopPropagation();on&&on()};setTimeout(()=>{if(d.isConnected&&matchMedia('(pointer:fine)').matches)b.focus({preventScroll:true})},60)}return d}
function qShake(e){e.classList.remove('qshk');void e.offsetWidth;e.classList.add('qshk')}
const backOut=t=>{const c=1.70158;return 1+(c+1)*(t-1)**3+c*(t-1)**2};

function snake(el){
  el.innerHTML=qShell('snake',[['Score','sc',0],['Best','sb',best('snake')??0]],'','<canvas class="qcv" id="cv" aria-label="Snake board"></canvas>',`${qpad}<p class="hint">Arrow keys, WASD, swipe or the buttons</p>`);
  const st=el.querySelector('.qstage'),fx=st.querySelector('.qfx'),cv=$('#cv'),x=cv.getContext('2d');
  const N=17,W=440,S=W/N,dpr=Math.min(2,window.devicePixelRatio||1);cv.width=cv.height=W*dpr;x.scale(dpr,dpr);
  const V={U:[0,-1],D:[0,1],L:[-1,0],R:[1,0]},opp={U:'D',D:'U',L:'R',R:'L'};
  let body,oldTail,dir,q,food,foodT,score,state='ready',acc=0,last=0,raf,parts=[],dead=0;
  const tick=()=>Math.max(70,135-score*3);
  function reset(){body=[[8,8],[7,8],[6,8]];oldTail=[6,8];dir='R';q=[];score=0;acc=0;qSet('sc',0);place()}
  function place(){do{food=[Math.random()*N|0,Math.random()*N|0]}while(body.some(b=>b[0]==food[0]&&b[1]==food[1]));foodT=performance.now()}
  function step(){
    if(q.length)dir=q.shift();
    const h=[body[0][0]+V[dir][0],body[0][1]+V[dir][1]],eat=h[0]==food[0]&&h[1]==food[1],nb=[h,...body];if(!eat)nb.pop();
    if(h[0]<0||h[1]<0||h[0]>=N||h[1]>=N||nb.slice(1).some(b=>b[0]==h[0]&&b[1]==h[1]))return over();
    oldTail=body[body.length-1];body=nb;
    if(eat){score++;qSet('sc',score);const k=cv.clientWidth/W;
      for(let i=0;i<16;i++){const a=Math.random()*6.283,v=70+Math.random()*130;parts.push({x:(food[0]+.5)*S,y:(food[1]+.5)*S,vx:Math.cos(a)*v,vy:Math.sin(a)*v-40,l:1,c:CONF[i%CONF.length]})}
      qFloat(fx,cv.offsetLeft+(food[0]+.5)*S*k,cv.offsetTop+(food[1]+.2)*S*k,'+1');place()}
  }
  function over(){state='over';dead=performance.now();qShake(st);const nb=best('snake',score)&&score>0;qSet('sb',best('snake')??0);if(nb)setTimeout(()=>qConfetti(fx),200);
    setTimeout(()=>{if(state==='over')qBanner(st,{t:nb?'New best!':'Game over',s:`You scored ${score}${nb?'':`. Your best is ${best('snake')??0}`}.`,b:'Play again'},()=>input('R'))},500)}
  function input(d){
    if(state!=='run'){if(state==='over'&&performance.now()-dead<500)return;if(state==='over')reset();state='run';dir=d==='L'?'R':d;q=[];acc=0;qBanner(st);return}
    const ld=q.length?q[q.length-1]:dir;if(d!==ld&&d!==opp[ld]&&q.length<3)q.push(d)}
  const lerp=(a,b,k)=>[(a[0]+(b[0]-a[0])*k+.5)*S,(a[1]+(b[1]-a[1])*k+.5)*S];
  function draw(now){
    const dk=qDark(),k=state==='run'?Math.min(1,acc/tick()):1;
    x.fillStyle=dk?'#1c3823':'#c9f2a8';x.fillRect(0,0,W,W);x.fillStyle=dk?'#21412a':'#b9ea93';
    for(let i=0;i<N;i++)for(let j=0;j<N;j++)if((i+j)%2)x.fillRect(i*S,j*S,S,S);
    // apple
    const ax=(food[0]+.5)*S,ay=(food[1]+.5)*S+Math.sin(now/260)*1.6,p=Math.min(1,(now-foodT)/320),sc=p<1?Math.max(0,backOut(p)):1;
    x.save();x.translate(ax,ay);x.fillStyle='rgba(0,0,0,.13)';x.beginPath();x.ellipse(0,S*.4-Math.sin(now/260)*1.6,S*.28*sc,S*.08*sc,0,0,7);x.fill();x.scale(sc,sc);
    x.lineWidth=2;x.lineJoin='round';x.strokeStyle=QO;x.fillStyle='#ff4d6d';x.beginPath();x.arc(0,S*.05,S*.38,0,7);x.fill();x.stroke();
    x.fillStyle='rgba(255,255,255,.75)';x.beginPath();x.ellipse(-S*.12,-S*.06,S*.07,S*.05,-.6,0,7);x.fill();
    x.beginPath();x.moveTo(0,-S*.24);x.quadraticCurveTo(S*.02,-S*.36,S*.07,-S*.42);x.stroke();
    x.fillStyle='#22c55e';x.beginPath();x.ellipse(S*.17,-S*.33,S*.13,S*.065,-.5,0,7);x.fill();x.stroke();x.restore();
    // snake: the head and the tail slide between squares, the rest follows the squares it fills
    const pts=[lerp(body[1]||body[0],body[0],k),...body.slice(1).map(c=>[(c[0]+.5)*S,(c[1]+.5)*S]),lerp(oldTail,body[body.length-1],k)];
    x.lineCap=x.lineJoin='round';const path=()=>{x.beginPath();x.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++)x.lineTo(pts[i][0],pts[i][1])};
    path();x.strokeStyle=QO;x.lineWidth=S*.72+4;x.stroke();path();x.strokeStyle=state==='over'?'#7fbf8f':'#22c55e';x.lineWidth=S*.72;x.stroke();
    path();x.strokeStyle=state==='over'?'#b5dcbf':'#86efac';x.lineWidth=S*.2;x.stroke();
    const [hx,hy]=pts[0],v=V[dir],pp=[-v[1],v[0]];
    x.fillStyle=state==='over'?'#7fbf8f':'#22c55e';x.strokeStyle=QO;x.lineWidth=2;x.beginPath();x.arc(hx,hy,S*.45,0,7);x.fill();x.stroke();
    if(state==='run'&&now%1700<240){const tx=hx+v[0]*S*.45,ty=hy+v[1]*S*.45;x.strokeStyle='#ff4d6d';x.lineWidth=2.5;x.beginPath();x.moveTo(tx,ty);x.lineTo(tx+v[0]*S*.22,ty+v[1]*S*.22);
      x.moveTo(tx+v[0]*S*.22,ty+v[1]*S*.22);x.lineTo(tx+v[0]*S*.32+pp[0]*S*.08,ty+v[1]*S*.32+pp[1]*S*.08);x.moveTo(tx+v[0]*S*.22,ty+v[1]*S*.22);x.lineTo(tx+v[0]*S*.32-pp[0]*S*.08,ty+v[1]*S*.32-pp[1]*S*.08);x.stroke()}
    for(const s of [-1,1]){const ex=hx+v[0]*S*.12+pp[0]*S*.2*s,ey=hy+v[1]*S*.12+pp[1]*S*.2*s;x.lineWidth=2;x.strokeStyle=QO;
      if(state==='over'){const r=S*.09;x.beginPath();x.moveTo(ex-r,ey-r);x.lineTo(ex+r,ey+r);x.moveTo(ex+r,ey-r);x.lineTo(ex-r,ey+r);x.stroke();continue}
      x.fillStyle='#fff';x.beginPath();x.arc(ex,ey,S*.14,0,7);x.fill();x.stroke();x.fillStyle=QO;x.beginPath();x.arc(ex+v[0]*S*.05,ey+v[1]*S*.05,S*.07,0,7);x.fill()}
    for(const q of parts){x.globalAlpha=Math.max(0,q.l);x.fillStyle=q.c;x.beginPath();x.arc(q.x,q.y,2+3*q.l,0,7);x.fill()}x.globalAlpha=1;
  }
  function loop(now){raf=requestAnimationFrame(loop);const dt=Math.min(.05,(now-(last||now))/1000);last=now;
    if(state==='run'){acc+=dt*1000;let g=0;while(state==='run'&&acc>=tick()&&g++<3){acc-=tick();step()}}
    parts=parts.filter(p=>(p.l-=dt*1.6)>0);for(const p of parts){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=420*dt}
    draw(now)}
  const kd=e=>{const d=keyDir(e);if(d){e.preventDefault();input(d)}else if((e.key==='Enter'||e.key===' ')&&state!=='run'&&!e.target.closest('button')){e.preventDefault();input('R')}};
  document.addEventListener('keydown',kd);swipe(cv,input);el.querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>input(b.dataset.d));
  reset();qBanner(st,{t:'Snake',s:'Eat the apples and grow. Don’t hit the walls or your own tail.',b:'Play'},()=>input('R'));
  raf=requestAnimationFrame(loop);cleanup=()=>{cancelAnimationFrame(raf);document.removeEventListener('keydown',kd)};
}

function g2048(el){
  el.innerHTML=qShell('g2048',[['Score','sc',0],['Best','sb',best('g2048')??0]],'<button class="qbtn sm alt" id="nr">New game</button>','<div class="q48" id="bd"></div>','<p class="hint">Arrow keys, WASD or swipe</p>');
  const st=el.querySelector('.qstage'),fx=st.querySelector('.qfx'),bd=$('#bd');let g,score,id,over,won;
  const pos=(r,c)=>`left:calc(${c}*((100% - 30px)/4 + 10px));top:calc(${r}*((100% - 30px)/4 + 10px))`;
  const cls=v=>'q48t v'+(v>2048?'big':v)+(v>=1024?' d4':v>=128?' d3':'');
  function add(){const e=[];g.forEach((r,i)=>r.forEach((t,j)=>!t&&e.push([i,j])));if(!e.length)return;const [i,j]=e[Math.random()*e.length|0];g[i][j]={v:Math.random()<.9?2:4,id:++id,n:1}}
  function reset(){g=[...Array(4)].map(()=>Array(4).fill(null));score=0;id=0;over=false;won=false;qSet('sc',0);qBanner(st);bd.innerHTML='';add();add();draw()}
  function draw(){
    if(!bd.querySelector('.q48c')){let h='';for(let r=0;r<4;r++)for(let c=0;c<4;c++)h+=`<div class="q48c" style="${pos(r,c)}"></div>`;bd.innerHTML=h}
    const ex=new Map([...bd.querySelectorAll('.q48t:not(.gh)')].map(e=>[e.dataset.id,e])),keep=new Set(),pops=[];
    g.forEach((row,r)=>row.forEach((t,c)=>{if(!t)return;keep.add(''+t.id);let e=ex.get(''+t.id);if(!e){e=document.createElement('div');e.dataset.id=t.id;bd.append(e)}
      e.style.cssText=pos(r,c);
      if(t.g){const gh=ex.get(''+t.g);if(gh){gh.classList.add('gh');gh.style.cssText=pos(r,c);setTimeout(()=>gh.remove(),130)}keep.add(''+t.g);
        const v=t.v;setTimeout(()=>{e.className=cls(v)+' mg';e.textContent=v;if(v>=32)pops.push(e)},110)}
      else{e.className=cls(t.v)+(t.n?' n':'');e.textContent=t.v}
      t.n=0;t.g=0}));
    ex.forEach((e,k)=>{if(!keep.has(k))e.remove()});
    setTimeout(()=>pops.forEach(e=>{if(!e.isConnected)return;const [x0,y0]=qAt(fx,e),v=+e.textContent;qBurst(fx,x0,y0,CONF,v>=256?18:10,v>=256?70:46)}),120)
  }
  function move(d){if(over)return;let moved=false,gain=0;const rot=m=>m[0].map((_,i)=>m.map(r=>r[i]).reverse()),n=({L:0,U:1,R:2,D:3})[d];
    let m=g;for(let i=0;i<n;i++)m=rot(m);
    m=m.map(row=>{const a=row.filter(Boolean),out=[];for(let i=0;i<a.length;i++){if(a[i+1]&&a[i+1].v===a[i].v){const v=a[i].v*2;gain+=v;out.push({v,id:a[i].id,g:a[i+1].id});i++}else out.push(a[i])}while(out.length<4)out.push(null);if(out.some((x,i)=>x!==row[i]))moved=true;return out});
    for(let i=0;i<(4-n)%4;i++)m=rot(m);
    if(!moved)return;g=m;score+=gain;add();draw();qSet('sc',score);if(gain)qPlus('sc','+'+gain);
    if(best('g2048',score))qSet('sb',best('g2048'));
    if(!won&&g.flat().some(x=>x&&x.v>=2048)){won=true;setTimeout(()=>{qConfetti(fx,90);qBanner(st,{t:'You made 2048!',s:'Amazing. Keep going for an even bigger tile?',b:'Keep going'},()=>qBanner(st))},250)}
    if(stuck()){over=true;setTimeout(()=>{qShake(bd);qBanner(st,{t:'No moves left',s:`Final score ${score}. Your best is ${best('g2048')??0}.`,b:'Try again'},reset)},350)}}
  function stuck(){for(let r=0;r<4;r++)for(let c=0;c<4;c++){const v=g[r][c]?.v;if(!v)return false;if(c<3&&g[r][c+1]?.v===v)return false;if(r<3&&g[r+1][c]?.v===v)return false}return true}
  const kd=e=>{const d=keyDir(e);if(d){e.preventDefault();move(d)}};document.addEventListener('keydown',kd);swipe(bd,move);$('#nr').onclick=reset;
  reset();cleanup=()=>document.removeEventListener('keydown',kd);
}

function ttt(el){
  let hard=true,b,done,busy,round=0,wins=0,score={you:0,cpu:0,draw:0};
  el.innerHTML=qShell('ttt',[['You','tY',0],['Draws','tD',0],['Computer','tC',0]],'','<div class="qttt" id="bd"></div><div class="qmsg" id="sm"></div>',`<div class="qrow"><div class="qseg" role="group" aria-label="Difficulty"><button data-h="0">Easy</button><button data-h="1" class="on">Impossible</button></div><button class="qbtn sm" id="nr">New round</button></div>`);
  const st=el.querySelector('.qstage'),fx=st.querySelector('.qfx'),bd=$('#bd');
  const MX='<svg viewBox="0 0 100 100" class="qmx"><path d="M28 28 72 72"/><path d="M72 28 28 72"/></svg>',MO='<svg viewBox="0 0 100 100" class="qmo"><circle cx="50" cy="50" r="25" transform="rotate(-90 50 50)"/></svg>';
  const L=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  const win=s=>{for(const l of L)if(s[l[0]]&&s[l[0]]===s[l[1]]&&s[l[0]]===s[l[2]])return l;return null};
  function mm(s,p){const w=win(s);if(w)return s[w[0]]==='O'?10:-10;if(s.every(Boolean))return 0;let bst=p==='O'?-99:99;s.forEach((v,i)=>{if(v)return;s[i]=p;const r=mm(s,p==='O'?'X':'O');s[i]=null;bst=p==='O'?Math.max(bst,r):Math.min(bst,r)});return bst}
  const msg=h=>{$('#sm').innerHTML=h};
  function put(i,p){b[i]=p;const c=bd.children[i];c.innerHTML=p==='X'?MX:MO;c.disabled=true}
  function cpu(){const e=b.map((v,i)=>v?null:i).filter(v=>v!=null);let pick;if(!hard&&Math.random()<.6)pick=e[Math.random()*e.length|0];else{let bs=-99;e.forEach(i=>{b[i]='O';const s=mm(b,'X');b[i]=null;if(s>bs){bs=s;pick=i}})}put(pick,'O')}
  function line(w){const o=bd.getBoundingClientRect(),c=i=>{const r=bd.children[i].getBoundingClientRect();return [r.left-o.left+r.width/2,r.top-o.top+r.height/2]};
    let [x1,y1]=c(w[0]),[x2,y2]=c(w[2]);const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy),ux=dx/len,uy=dy/len,ext=o.width*.09;x1-=ux*ext;y1-=uy*ext;x2+=ux*ext;y2+=uy*ext;
    bd.insertAdjacentHTML('beforeend',`<svg class="qline" viewBox="0 0 ${o.width|0} ${o.height|0}" aria-hidden="true"><line x1="${x1|0}" y1="${y1|0}" x2="${x2|0}" y2="${y2|0}" style="--len:${(len+ext*2)|0}"/></svg>`)}
  function stats(){qSet('tY',score.you);qSet('tC',score.cpu);qSet('tD',score.draw)}
  function check(){const w=win(b);
    if(w){done=true;const you=b[w[0]]==='X';score[you?'you':'cpu']++;if(you){wins++;best('ttt',wins)}
      [...bd.children].forEach(c=>c.disabled=true);w.forEach((i,k)=>{bd.children[i].classList.add('w');bd.children[i].style.setProperty('--k',k)});line(w);stats();
      if(you){msg('You win!');setTimeout(()=>qConfetti(fx),300)}else{msg('The computer wins. Try again?');setTimeout(()=>qShake(bd),350)}return true}
    if(b.every(Boolean)){done=true;score.draw++;stats();msg('It’s a draw.');bd.classList.add('drawn');return true}return false}
  function reset(){round++;b=Array(9).fill(null);done=false;busy=false;bd.classList.remove('drawn');bd.innerHTML=b.map((_,i)=>`<button data-i="${i}" style="--i:${i}" aria-label="Square ${i+1}"></button>`).join('');msg('Your move. You’re <b class="cx">✕</b>')}
  bd.onclick=e=>{const t=e.target.closest('button');if(!t||done||busy||b[t.dataset.i])return;put(+t.dataset.i,'X');if(check())return;busy=true;const r=round;
    msg('Thinking<span class="qdots"><i></i><i></i><i></i></span>');setTimeout(()=>{if(r!==round||done)return;cpu();busy=false;if(!check())msg('Your turn')},560)};
  el.querySelectorAll('[data-h]').forEach(c=>c.onclick=()=>{hard=c.dataset.h==='1';el.querySelectorAll('[data-h]').forEach(x=>x.classList.toggle('on',x===c));reset()});
  $('#nr').onclick=reset;reset();
}

const MEM_IC=[
 ['#ffd21f','<path d="M50 12l11.2 22.7 25 3.6-18.1 17.7 4.3 24.9L50 69.1 27.6 80.9l4.3-24.9L13.8 38.3l25-3.6z"/>'],
 ['#ff4d6d','<path d="M50 84S14 63 14 38a17 17 0 0 1 36-7 17 17 0 0 1 36 7c0 25-36 46-36 46z"/>'],
 ['#3b82f6','<circle cx="50" cy="50" r="31"/><circle cx="50" cy="50" r="13" fill="#fff"/>'],
 ['#22c55e','<path d="M50 15 85 80H15z"/>'],
 ['#a06bff','<path d="M50 11l33 39-33 39-33-39z"/>'],
 ['#ff9f43','<path d="M60 14a36 36 0 1 0 26 52A29 29 0 0 1 60 14z"/>'],
 ['#14b8a6','<path d="M57 9 22 56h25l-6 35 37-50H53z"/>'],
 ['#ff6bd6','<circle cx="50" cy="27" r="15"/><circle cx="72" cy="43" r="15"/><circle cx="64" cy="69" r="15"/><circle cx="36" cy="69" r="15"/><circle cx="28" cy="43" r="15"/><circle cx="50" cy="50" r="12" fill="#ffd21f"/>']
];
function memory(el){
  let cards,open,moves,found,lock;
  el.innerHTML=qShell('memory',[['Moves','mv',0],['Pairs','pr','0/8'],['Best','sb',best('memory')??'–']],'','<div class="qmem" id="bd"></div>','<button class="qbtn sm" id="nr">Shuffle</button>');
  const st=el.querySelector('.qstage'),fx=st.querySelector('.qfx'),bd=$('#bd');
  const icon=k=>`<svg viewBox="0 0 100 100" fill="${MEM_IC[k][0]}" stroke="${QO}" stroke-width="5" stroke-linejoin="round" aria-hidden="true">${MEM_IC[k][1]}</svg>`;
  function reset(){cards=[0,1,2,3,4,5,6,7,0,1,2,3,4,5,6,7];for(let i=cards.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[cards[i],cards[j]]=[cards[j],cards[i]]}
    open=[];moves=0;found=0;lock=false;qSet('mv',0);qSet('pr','0/8');qBanner(st);
    bd.innerHTML=cards.map((c,i)=>`<button class="qmc" style="--i:${i}" data-i="${i}" aria-label="Card ${i+1}"><span class="fr"></span><span class="bk">${icon(c)}</span></button>`).join('')}
  bd.onclick=e=>{const t=e.target.closest('.qmc');if(!t||lock||t.classList.contains('f')||t.classList.contains('d'))return;t.classList.add('f');open.push(t);
    if(open.length<2)return;moves++;qSet('mv',moves);const [a,b]=open;lock=true;
    if(cards[a.dataset.i]===cards[b.dataset.i]){setTimeout(()=>{a.classList.add('d');b.classList.add('d');const col=[MEM_IC[cards[a.dataset.i]][0],'#fff',QO];for(const c of [a,b]){const [x0,y0]=qAt(fx,c);qBurst(fx,x0,y0,col,12,50)}
        open=[];lock=false;found++;qSet('pr',found+'/8');
        if(found===8){const nb=best('memory',moves,true);qSet('sb',best('memory'));setTimeout(()=>{qConfetti(fx,90);qBanner(st,{t:nb?'New best!':'All pairs found!',s:`You did it in ${moves} moves.${nb?'':` Your best is ${best('memory')}.`}`,b:'Play again'},reset)},450)}},420)}
    else{setTimeout(()=>{a.classList.add('no');b.classList.add('no')},520);setTimeout(()=>{a.classList.remove('f','no');b.classList.remove('f','no');open=[];lock=false},1000)}};
  $('#nr').onclick=reset;reset();
}

function reaction(el){
  let state='idle',t0,to,tries=[];
  el.innerHTML=qShell('react',[['Last','rl','–'],['Average','ra','–'],['Best','sb',best('react')!=null?best('react')+' ms':'–']],'','<button class="qrx" id="rz"></button><div class="rhist" id="rh" aria-label="Your last five tries"></div>','<p class="hint">Click, tap or press Space</p>');
  const st=el.querySelector('.qstage'),fx=st.querySelector('.qfx'),z=$('#rz');
  const RATE=ms=>ms<200?'Lightning fast':ms<250?'Super quick':ms<300?'Quick':ms<380?'Not bad':'Keep practising';
  const I={bolt:'<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',wait:'<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',tap:'<path d="M9 11V5a2 2 0 0 1 4 0v5m0-1a2 2 0 0 1 4 0v2m0-1a2 2 0 0 1 4 1v4a7 7 0 0 1-7 7h-1a7 7 0 0 1-6-3l-3-5a2 2 0 0 1 3-2l2 2"/>',oops:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.5"/>'};
  function set(c,ic,big,small){z.className='qrx '+c;z.innerHTML=`<svg class="ric" viewBox="0 0 24 24" aria-hidden="true">${I[ic]}</svg><span class="rbig">${big}</span><small>${small}</small>`}
  function hist(){const t=tries.slice(-5),mx=Math.max(400,...t),bm=Math.min(...t);$('#rh').innerHTML=t.map((ms,i)=>`<div class="rb${ms===bm?' best':''}" style="--h:${(22+78*ms/mx).toFixed(1)}%;--i:${i}"><span>${ms}</span></div>`).join('')}
  function ripple(e){if(RM.matches)return;const r=z.getBoundingClientRect(),s=document.createElement('i');s.className='rip';s.style.cssText=`left:${e&&e.clientX!=null?e.clientX-r.left:r.width/2}px;top:${e&&e.clientY!=null?e.clientY-r.top:r.height/2}px`;z.append(s);setTimeout(()=>s.remove(),650)}
  function hit(e){
    if(state==='idle'||state==='res'||state==='early'){state='wait';set('wait','wait','Wait for green…','Don’t tap yet');to=setTimeout(()=>{state='go';set('go','tap','Tap!','Now!');t0=performance.now()},1400+Math.random()*2600)}
    else if(state==='wait'){clearTimeout(to);state='early';set('early','oops','Too early!','Tap to try again');qShake(z)}
    else if(state==='go'){const ms=Math.round(performance.now()-t0);tries.push(ms);state='res';const nb=best('react',ms,true);
      qSet('rl',ms+' ms');qSet('ra',Math.round(tries.reduce((a,b)=>a+b)/tries.length)+' ms');qSet('sb',best('react')+' ms');
      set('res','bolt',ms+' ms',(nb&&tries.length>1?'New best! ':'')+RATE(ms)+'. Tap to go again');hist();if(nb&&tries.length>1)qConfetti(fx,60)}
    ripple(e)}
  z.addEventListener('pointerdown',e=>{if(e.button>0)return;hit(e)});
  const kd=e=>{if(e.code==='Space'||e.key===' '){e.preventDefault();if(!e.repeat)hit()}};document.addEventListener('keydown',kd);
  set('idle','bolt','Tap to start','When the box turns green, tap as fast as you can');
  cleanup=()=>{clearTimeout(to);document.removeEventListener('keydown',kd)};
}

/* ---------- admin (kenzturner) ----------
   Everything here is also enforced by the database: only accounts in locker_admins can read reports,
   ban people, delete other people's messages or open reported photos and voice notes. */
let adminTab='reports',adminShowResolved=false,adminBans=new Map(),adminList=new Map(),adminUserQ='',adminUserT;
async function adminLoadBans(){const [{data},a,m]=await Promise.all([sb.from('locker_bans').select('*'),sb.from('locker_admins').select('user_id'),sb.from('locker_mods').select('user_id')]);adminBans=new Map((data||[]).map(b=>[b.user_id,b]));adminList=new Map([...((m&&m.data)||[]).map(x=>[x.user_id,{owner:false}]),...((a&&a.data)||[]).map(x=>[x.user_id,{owner:true}])])}
const roleBadge=id=>{const a=adminList.get(id);return a?`<span class="badge solid">${a.owner?'Owner':'Admin'}</span>`:''};
async function renderAdmin(box){
  box.innerHTML=`<div class="astats" id="aStats">${['People','Joined this week','Open reports','Banned'].map(l=>`<div class="stat"><small>${l}</small><b>–</b></div>`).join('')}</div>
  <div class="atabs" role="tablist"><button data-at="reports" class="${adminTab==='reports'?'on':''}">Reports</button><button data-at="alerts" class="${adminTab==='alerts'?'on':''}">Alerts</button>${isOwner?`<button data-at="chats" class="${adminTab==='chats'?'on':''}">Chats</button>`:''}<button data-at="people" class="${adminTab==='people'?'on':''}">People</button><button data-at="announce" class="${adminTab==='announce'?'on':''}">Announce</button></div>
  <div id="aBody"><div class="mempty" style="padding:30px"><div class="spin"></div></div></div>`;
  box.querySelector('.atabs').onclick=e=>{const b=e.target.closest('[data-at]');if(!b)return;adminTab=b.dataset.at;renderAdmin(box)};
  if(!isOwner&&adminTab==='chats')adminTab='reports';
  await adminLoadBans();adminStats();
  adminTab==='reports'?adminReports():adminTab==='alerts'?adminAlerts():adminTab==='chats'?adminChats():adminTab==='announce'?adminAnnounce():adminPeople();
}
async function adminStats(){
  const week=new Date(Date.now()-7*864e5).toISOString();
  const [a,b,c]=await Promise.all([
    sb.from('locker_profiles').select('id',{count:'exact',head:true}),
    sb.from('locker_profiles').select('id',{count:'exact',head:true}).gte('created_at',week),
    sb.from('locker_reports').select('id',{count:'exact',head:true}).eq('status','open')]);
  const v=[a.count,b.count,c.count,adminBans.size],el=$('#aStats');if(!el)return;
  el.querySelectorAll('b').forEach((x,i)=>x.textContent=v[i]??'–');
}
const banBadge=id=>adminBans.has(id)?'<span class="badge">Banned</span>':'';
async function adminReports(){
  const body=$('#aBody');if(!body)return;
  let q=sb.from('locker_reports').select('*').order('created_at',{ascending:false}).limit(100);
  if(!adminShowResolved)q=q.eq('status','open');
  const {data,error}=await q;if(!$('#aBody')||adminTab!=='reports')return;
  if(error){body.innerHTML='<p class="cempty">Couldn’t load reports.</p>';return}
  await ensureProfiles(data.flatMap(r=>[r.reporter,r.reported]));
  await signPaths(data.map(r=>r.media_path).filter(Boolean)).catch(()=>{});
  if(!$('#aBody')||adminTab!=='reports')return;
  body.innerHTML=`<label class="tog"><input type="checkbox" id="aRes" ${adminShowResolved?'checked':''}> Show resolved reports</label>`+
   (data.length?data.map(r=>{const src=r.media_path&&mediaSrc(r.media_path),isImg=/\.(webp|jpe?g|png)$/i.test(r.media_path||''),isVid=/\.(mp4|mov|webm)$/i.test(r.media_path||'')&&/^\[Video\]/.test(r.message_text||'');
    return `<div class="rcard${r.status==='resolved'?' done':''}" data-r="${r.id}">
      <div class="rtop">${avatar(r.reported)}<div><b>${esc(r.reported?pname(r.reported):'Deleted account')} ${r.reported?banBadge(r.reported):''}</b><small>${r.reported?'@'+esc(pr(r.reported).username||'')+' · '+esc(pr(r.reported).year||'')+' · '+esc(pr(r.reported).school||''):''}</small></div><time>${ago(Date.parse(r.created_at))}</time></div>
      ${r.message_text||r.media_path?`<div class="rmsg">${src&&isImg?`<img src="${esc(src)}" alt="Reported photo">`:''}${src&&isVid?`<video controls playsinline preload="metadata" src="${esc(src)}"></video>`:''}${src&&!isImg&&!isVid?`<audio controls preload="none" src="${esc(src)}"></audio>`:''}${r.message_text?`<p>${esc(r.message_text)}</p>`:''}${r.media_path&&!src?'<p class="mut">The photo or voice note has been deleted.</p>':''}</div>`:''}
      <p class="rwhy"><b>Reported by ${esc(r.reporter?pname(r.reporter):'a deleted account')}</b>${r.reason?' · '+esc(r.reason):''}</p>
      <div class="racts">${r.message_id?`<button class="btn ghost sm" data-ra="delmsg">${ico('trash')}Delete message</button>`:''}${r.reported&&isOwner?(adminBans.has(r.reported)?`<button class="btn ghost sm" data-ra="unban">Unban</button>`:`<button class="btn ghost sm" data-ra="ban">${ico('block')}Ban</button>`):''}${r.status==='open'?`<button class="btn sm" data-ra="resolve">${ico('check')}Resolve</button>`:`<button class="btn ghost sm" data-ra="reopen">Reopen</button>`}</div></div>`}).join('')
   :`<div class="mempty" style="padding:30px 10px"><b>No ${adminShowResolved?'':'open '}reports</b>When someone reports a message or person, it shows up here.</div>`);
  $('#aRes').onchange=e=>{adminShowResolved=e.target.checked;adminReports()};
  body.querySelectorAll('[data-ra]').forEach(b=>b.onclick=async()=>{const r=data.find(x=>String(x.id)===b.closest('[data-r]').dataset.r);b.disabled=true;
    const a=b.dataset.ra;let ok=true;
    if(a==='delmsg'){if(!await ask('Delete this message?','It will be removed for everyone in that chat.','Delete')){b.disabled=false;return}
      const {error}=await sb.from('locker_messages').delete().eq('id',r.message_id);if(error)ok=false;else{if(r.media_path)await sb.storage.from(BUCKET).remove([r.media_path]).catch(()=>{});await sb.from('locker_reports').update({status:'resolved'}).eq('id',r.id);toast('Message deleted')}}
    else if(a==='ban')ok=await adminBan(r.reported,r.reason);
    else if(a==='unban')ok=await adminUnban(r.reported);
    else{const {error}=await sb.from('locker_reports').update({status:a==='resolve'?'resolved':'open'}).eq('id',r.id);ok=!error}
    if(!ok){b.disabled=false;return toast('That didn’t work. Try again.')}
    await adminLoadBans();adminStats();adminReports()});
}
async function adminBan(id,why){
  if(!await ask(`Ban ${pname(id)}?`,'They won’t be able to log in, send messages or add friends until you unban them.','Ban'))return true;
  const {error}=await sb.from('locker_bans').insert({user_id:id,banned_by:me,reason:(why||'').slice(0,300)||null});
  if(error&&error.code!=='23505')return false;toast('Banned');return true}
async function adminUnban(id){const {error}=await sb.from('locker_bans').delete().eq('user_id',id);if(error)return false;toast('Unbanned');return true}
async function adminPeople(){
  const body=$('#aBody');if(!body)return;
  body.innerHTML=`<input class="inp" id="aQ" placeholder="Search by name or username" autocomplete="off" spellcheck="false" value="${esc(adminUserQ)}" style="margin-bottom:10px"><div id="aList"><div class="mempty" style="padding:20px"><div class="spin"></div></div></div>`;
  const inp=$('#aQ');inp.oninput=()=>{clearTimeout(adminUserT);adminUserT=setTimeout(()=>{adminUserQ=inp.value.trim();adminPeopleList()},250)};
  adminPeopleList();
}
async function adminPeopleList(){
  const q=adminUserQ.replace(/[^\p{L}\p{N} _'-]/gu,'').trim();
  let qb=sb.from('locker_profiles').select('id,username,name,school,year,avatar_path,created_at').order('created_at',{ascending:false}).limit(50);
  if(q)qb=qb.or(`username.ilike.%${q}%,name.ilike.%${q}%,school.ilike.%${q}%`);
  const {data,error}=await qb;const list=$('#aList');if(!list)return;
  if(error){list.innerHTML='<p class="cempty">Couldn’t load people.</p>';return}
  data.forEach(p=>profiles[p.id]=p);
  const ov={};if(data.length){const r=await sb.rpc('locker_admin_overview',{ids:data.map(p=>p.id)});(r.data||[]).forEach(o=>ov[o.user_id]=o)}
  if(!$('#aList'))return;
  const info=p=>{const o=ov[p.id]||{},links=Array.isArray(o.linked)?o.linked:[];
    return `<div class="uinfo"><span>${o.last_active?(t=>t==='now'?'Active now':/^\d+[mh]$/.test(t)?'Active '+t+' ago':'Active '+t)(ago(Date.parse(o.last_active))):'Not seen yet'}</span>${o.device?`<span>${esc(o.device)}</span>`:''}<span>${o.messages??0} messages</span><span>${o.reports??0} reports</span></div>${links.length?`<div class="warnline">${ico('shield')}Possible ban dodge: ${links.map(l=>`@${esc(l.username)} (${l.how==='dev'?'same device':'same network, could be shared Wi-Fi'})`).join(', ')}</div>`:''}`};
  list.innerHTML=data.length?data.map(p=>`<div class="rq" data-u="${esc(p.id)}">${avatar(p.id)}<div><b>${esc(p.name)} ${banBadge(p.id)}${roleBadge(p.id)}${p.id===me?'<span class="badge">You</span>':''}</b><small>@${esc(p.username)} · ${esc(p.year)} · ${esc(p.school)} · joined ${ago(Date.parse(p.created_at))}</small>${info(p)}</div>${p.id===me||!isOwner||(adminList.get(p.id)||{}).owner?'':adminList.has(p.id)?`<div class="uacts"><button class="btn ghost sm" data-pa="unadmin">Remove admin</button></div>`:`<div class="uacts">${adminBans.has(p.id)?`<button class="btn ghost sm" data-pa="unban">Unban</button>`:`<button class="btn ghost sm" data-pa="ban">Ban</button><button class="btn ghost sm" data-pa="mkadmin">${ico('shield')}Make admin</button>`}<button class="ib" data-pa="pw" aria-label="Reset password">${ico('key')}</button><button class="ib" data-pa="msgs" aria-label="Delete all their messages">${ico('chat')}</button><button class="ib" data-pa="del" aria-label="Delete account">${ico('trash')}</button></div>`}</div>`).join(''):'<p class="cempty">Nobody found.</p>';
  list.querySelectorAll('[data-pa]').forEach(b=>b.onclick=async()=>{const id=b.closest('[data-u]').dataset.u,a=b.dataset.pa;b.disabled=true;let ok=true;
    if(a==='msgs'){b.disabled=false;return adminClearUser(id)}
    if(a==='mkadmin'||a==='unadmin'){const on=a==='mkadmin';
      if(!await ask(on?`Make ${pname(id)} an admin?`:`Remove ${pname(id)} as an admin?`,on?'They’ll be able to see reports, resolve them, delete messages, warn people and send announcements. They can’t ban people, delete or merge accounts, reset passwords, or change Locker’s settings.':'They’ll lose access to the Admin tab and Locker Control.',on?'Make admin':'Remove')){b.disabled=false;return}
      const {error}=await sb.rpc('locker_owner_set_admin',{p_user:id,p_on:on});if(error){b.disabled=false;return toast(error.message||'That didn’t work. Try again.')}
      toast(on?'They’re an admin now':'Admin removed');await adminLoadBans();return adminPeopleList()}
    if(a==='pw'){if(!await ask(`Reset ${pname(id)}’s password?`,'Their old password stops working and they’ll be logged out. You’ll get a temporary password to give them.','Reset')){b.disabled=false;return}
      const {data:{session}}=await sb.auth.getSession();const r=await callAccount({action:'admin_reset_password',userId:id},session&&session.access_token);b.disabled=false;
      if(r.error)return toast(r.error);
      const d=document.createElement('div');d.className='dlg';d.innerHTML=`<div><h3>New password for ${esc(pname(id))}</h3><p>Tell them this in person. They can change it on their Profile page after logging in as <b>@${esc(pr(id).username||'')}</b>.</p><div class="tmppw">${esc(r.password)}</div><div class="ctr"><button class="btn ghost sm" data-copy>Copy</button><button class="btn sm" data-x>Done</button></div></div>`;
      d.onclick=e=>{if(e.target.closest('[data-copy]'))navigator.clipboard.writeText(r.password).then(()=>toast('Copied'),()=>toast('Couldn’t copy'));if(e.target===d||e.target.closest('[data-x]'))d.remove()};document.body.append(d);return}
    if(a==='ban')ok=await adminBan(id);else if(a==='unban')ok=await adminUnban(id);
    else{if(!await ask(`Delete ${pname(id)}’s account?`,'Their profile, friends, messages, photos and voice notes will be erased for good.','Delete')){b.disabled=false;return}
      const {data:{session}}=await sb.auth.getSession();const r=await callAccount({action:'admin_delete_user',userId:id},session&&session.access_token);
      if(r.error){ok=false;toast(r.error)}else{delete profiles[id];toast('Account deleted')}}
    if(!ok){b.disabled=false;return}
    await adminLoadBans();adminStats();adminPeopleList()});
}

function adminAnnounce(){const body=$('#aBody');if(!body)return;
  const years=[...new Set(Object.values(YEARS_BY).flat())];
  body.innerHTML=`<div class="annform"><p class="cempty" style="text-align:left;padding:0 0 10px">Sends a notification that pops up for everyone you choose, straight away if they’re using Locker, or next time they open it. It also stays in their notifications for 30 days.</p>
    <div class="field"><label for="anT">Title</label><input class="inp" id="anT" maxlength="80" placeholder="e.g. New game added!"></div>
    <div class="field"><label for="anB">Message</label><textarea class="inp" id="anB" maxlength="1000" rows="4" placeholder="What do you want to tell people?"></textarea></div>
    <div class="field"><label for="anA">Send to</label><select class="inp" id="anA"><option value="all">Everyone</option>${years.map(y=>`<option value="year:${esc(y)}">${esc(y)} only</option>`).join('')}</select></div>
    <div class="ctr"><button class="btn" id="anGo">${ico('bell')} Send announcement</button></div></div>
    <div class="inlab" style="margin-top:18px">Sent in the last 30 days</div><div id="anList" class="inlist"></div>`;
  const list=()=>{const l=$('#anList');if(!l)return;l.innerHTML=inbox.ann.length?inbox.ann.map(a=>`<div class="inann"><span class="inic">${ico('bell')}</span><div class="intx"><b>${esc(a.title)}</b><p>${esc(a.body)}</p><small>${esc(ago(Date.parse(a.created_at)))} · To ${esc(annWho(a))}</small></div><button class="ib" data-anndel="${a.id}" aria-label="Delete announcement">${ico('trash')}</button></div>`).join(''):'<p class="cempty">Nothing sent yet.</p>'};list();
  $('#anList').onclick=async e=>{const el=e.target.closest('[data-anndel]');if(!el)return;if(!await ask('Delete this announcement?','It disappears for everyone.','Delete'))return;
    const {error}=await sb.from('locker_announcements').delete().eq('id',+el.dataset.anndel);if(error)return toast('Couldn’t delete it. Try again.');inbox.ann=inbox.ann.filter(a=>a.id!==+el.dataset.anndel);list();drawBell()};
  $('#anGo').onclick=async()=>{const t=$('#anT').value.trim(),b=$('#anB').value.trim(),a=$('#anA').value,btn=$('#anGo');
    if(!t||!b)return toast('Add a title and a message.');
    if(!await ask('Send this announcement?',`It will pop up for ${a==='all'?'everyone on Locker':a.slice(5)+' straight away'}.`,'Send'))return;
    btn.disabled=true;const {data,error}=await sb.from('locker_announcements').insert({title:t,body:b,audience:a}).select().single();btn.disabled=false;
    if(error)return toast('Couldn’t send it. Try again.');
    if(!inbox.ann.some(y=>y.id===data.id))inbox.ann.unshift(data);$('#anT').value='';$('#anB').value='';list();drawBell();toast('Announcement sent')}}
async function adminAlerts(){
  const body=$('#aBody');if(!body)return;
  const {data,error}=await sb.rpc('locker_admin_alerts');if(!$('#aBody')||adminTab!=='alerts')return;
  if(error){body.innerHTML='<p class="cempty">Couldn’t load alerts.</p>';return}
  await ensureProfiles(data.map(a=>a.user_id));
  body.innerHTML=`<p class="mut" style="margin:0">Accounts that used the same device or internet connection as a banned account. “Same device” is a strong sign it’s the same person. “Same network” can just mean the same school or home Wi-Fi, so check before acting.</p>`+
   (data.length?data.map(a=>`<div class="rcard" data-u="${esc(a.user_id)}"><div class="rtop">${avatar(a.user_id)}<div><b>${esc(pname(a.user_id))} ${banBadge(a.user_id)}</b><small>@${esc(a.username)} · seen ${ago(Date.parse(a.seen))}</small></div><span class="badge${a.how==='dev'?' solid':''}">${a.how==='dev'?'Same device':'Same network'}</span></div>
     <p class="rwhy"><b>Matches banned account @${esc(a.banned_username)}</b></p>
     ${isOwner?`<div class="racts">${adminBans.has(a.user_id)?'<button class="btn ghost sm" data-aa="unban">Unban</button>':`<button class="btn sm" data-aa="ban">${ico('block')}Ban this account too</button>`}</div>`:''}</div>`).join('')
   :'<div class="mempty" style="padding:30px 10px"><b>No alerts</b>Nobody has been spotted coming back after a ban.</div>');
  body.querySelectorAll('[data-aa]').forEach(b=>b.onclick=async()=>{const id=b.closest('[data-u]').dataset.u;b.disabled=true;
    const ok=b.dataset.aa==='ban'?await adminBan(id,'Ban dodging'):await adminUnban(id);if(!ok){b.disabled=false;return toast('That didn’t work. Try again.')}
    await adminLoadBans();adminStats();adminAlerts()});
}

async function adminCall(body){const {data:{session}}=await sb.auth.getSession();return callAccount(body,session&&session.access_token)}
async function adminClearRoom(room,label){
  if(!await ask(`Delete every message in ${label}?`,'All messages, photos, voice notes and videos in this chat will be erased for everyone. This can’t be undone.','Delete all'))return false;
  toast('Deleting…');const r=await adminCall({action:'admin_clear_room',room});if(r.error){toast(r.error);return false}
  toast(`Deleted ${r.removed} message${r.removed===1?'':'s'}`);
  if(curRoom&&curRoom.k===room){msgs=[];drawMsgs()}delete lastMsg[room];if(chatReady){loadLast().then(()=>{drawChat();navBadge()})}return true}
async function adminClearUser(id){
  if(!await ask(`Delete all of ${pname(id)}’s messages?`,'Every message, photo, voice note and video they’ve sent, in every chat, will be erased. Their account stays.','Delete all'))return;
  toast('Deleting…');const r=await adminCall({action:'admin_clear_user_messages',userId:id});if(r.error)return toast(r.error);
  toast(`Deleted ${r.removed} message${r.removed===1?'':'s'}`);msgs=msgs.filter(m=>m.by!==id);drawMsgs();if(chatReady)loadLast().then(()=>drawChat())}
async function adminRemoveAvatar(id){
  if(!await ask(`Remove ${pname(id)}’s profile picture?`,'Their picture will be deleted. They can upload a new one.','Remove'))return;
  const r=await adminCall({action:'admin_remove_avatar',userId:id});if(r.error)return toast(r.error);
  if(profiles[id])profiles[id]={...profiles[id],avatar_path:null};toast('Profile picture removed');drawChat();drawMsgs()}
async function adminChats(){
  const body=$('#aBody');if(!body)return;
  const r=await adminCall({action:'admin_list_rooms'});if(!$('#aBody')||adminTab!=='chats')return;
  if(r.error){body.innerHTML=`<p class="cempty">${esc(r.error)}</p>`;return}
  const rooms=r.rooms||[];
  body.innerHTML=`<p class="mut" style="margin:0">Every chat with messages in it. You can see how busy a chat is, not what’s in it. Delete a whole chat if it’s being misused.</p>`+
   (rooms.length?rooms.map((c,i)=>`<div class="rcard" data-i="${i}"><div class="rtop"><div class="av g">${c.type==='group'?esc(c.label.split(' ·')[0]):c.type==='groupchat'?esc(initials(c.label)):ico('chat')}</div><div><b>${esc(c.label)}</b><small>${c.type==='group'?'Year chat':c.type==='groupchat'?`Group chat · ${c.members} member${c.members===1?'':'s'}`:'Private chat'} · ${c.messages} message${c.messages===1?'':'s'}${c.media?` · ${c.media} photo/voice/video`:''}</small></div><time>${ago(Date.parse(c.last_at))}</time></div>
     <div class="racts">${isOwner?`<button class="btn ghost sm" data-ca="clear">${ico('trash')}Delete all messages</button>`:''}${c.type==='groupchat'&&c.members?`<button class="btn ghost sm" data-ca="delgroup">${ico('trash')}Delete group</button>`:''}</div></div>`).join('')
   :'<div class="mempty" style="padding:30px 10px"><b>No chats yet</b>Chats show up here once people send messages.</div>');
  body.querySelectorAll('[data-ca]').forEach(b=>b.onclick=async()=>{const c=rooms[+b.closest('[data-i]').dataset.i];b.disabled=true;
    if(b.dataset.ca==='delgroup'){if(await deleteGroup(c.groupId,c.label))adminChats();else b.disabled=false;return}
    if(await adminClearRoom(c.room,c.type==='group'?c.label+' year chat':c.type==='groupchat'?'the group '+c.label:'the chat '+c.label))adminChats();else b.disabled=false});
}

/* ---------- profile ---------- */
let profTab='account';
function renderProfile(){
  if(!isAdmin)profTab='account';
  $('#v-profile').innerHTML=`<h1 class="ttl">Profile</h1><p class="lead">Member since ${new Date(user.created).toLocaleDateString([],{day:'numeric',month:'long',year:'numeric'})}</p>
  <div class="pcard"><button class="avbtn" id="pAvBtn" aria-label="Change profile picture"><div class="av${user.avatar_path?' pic':''}">${avInner(me)}</div><span>${ico('image')}</span></button><input type="file" id="pAvFile" accept="image/*" hidden><div style="flex:1"><h2>${esc(user.name)}${isAdmin?' <span class="badge solid">Admin</span>':''}</h2><p>@${esc(user.username)} · ${esc(user.school)} · ${esc(user.year)}</p></div><button class="btn ghost" id="pOut">${ico('out')} Log out</button></div>
  ${isAdmin?`<div class="ptabs" id="pTabs"><button data-pt="account" class="${profTab==='account'?'on':''}">Account</button><button data-pt="admin" class="${profTab==='admin'?'on':''}">${ico('shield')}Admin</button></div>`:''}
  <div id="pAdmin"${profTab==='admin'?'':' hidden'}></div>
  <div class="pgrid"${profTab==='account'?'':' hidden'}>
    <div class="panel"><h3>Profile picture</h3><div class="avrow"><div class="av big${user.avatar_path?' pic':''}">${avInner(me)}</div><div class="row-btns"><button class="btn" id="pAvUp">${ico('image')}${user.avatar_path?'Change':'Upload'} picture</button>${user.avatar_path?'<button class="btn ghost" id="pAvRm">Remove</button>':''}</div></div><p class="mut" style="margin:10px 0 22px;font-size:13px">Everyone on Locker can see it. Keep it appropriate. Admins can remove pictures that break the rules.</p>
      <h3>Your details</h3><form id="pD"><div class="field"><label for="pN">Full name</label><input class="inp" id="pN" maxlength="60" value="${esc(user.name)}"></div><div class="field"><label for="pS">School</label><div class="combo"><input class="inp" id="pS" value="${esc(user.school)}" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="pSL" spellcheck="false"><div class="clist" id="pSL" role="listbox"></div></div></div><div class="field"><label for="pY">Year</label><select class="inp" id="pY">${yearOpts(nationOf(user.school,user.year),user.year)}</select></div><button class="btn" id="pDGo">Save changes</button></form></div>
    <div class="panel"><h3>Change password</h3><form id="pP">${freePw()?'<p class="pmut">You moved here from a merged account, so you don’t need the current password today.</p>':`<div class="field"><label for="pO">Current password</label><input class="inp" id="pO" type="password" autocomplete="current-password"></div>`}<div class="field"><label for="pW">New password</label><input class="inp" id="pW" type="password" autocomplete="new-password" placeholder="At least 6 characters" maxlength="72"></div><div class="err" id="pE" role="alert"></div><button class="btn" id="pPGo">Update password</button></form></div>
    <div class="panel" id="pNotif"></div>
    <div class="panel"><h3>Blocked people</h3><div id="pB"><p class="cempty" style="padding:0">Loading…</p></div>
      <h3 style="margin-top:26px">Privacy</h3><p class="mut" style="margin:0 0 12px">See what Locker keeps and who can see it.</p><div class="row-btns"><button class="btn ghost" data-privacy>How Locker uses your info</button><button class="btn ghost" data-terms>Terms of Service</button></div>
      <h3 style="margin-top:26px">Danger zone</h3><button class="btn ghost" id="pDel">${ico('trash')} Delete account</button></div>
  </div>`;
  $('#pOut').onclick=logOut;combo($('#pS'));if(schoolNat.has(user.school))$('#pS').dataset.nation=nationOf(user.school,user.year);linkYear($('#pS'),$('#pY'),()=>user.year);drawBlocked();drawNotifPanel();
  const pick=()=>{$('#pAvFile').value='';$('#pAvFile').click()};$('#pAvBtn').onclick=pick;$('#pAvUp').onclick=pick;
  $('#pAvFile').onchange=()=>{const f=$('#pAvFile').files[0];if(f)setAvatar(f)};
  if($('#pAvRm'))$('#pAvRm').onclick=async()=>{if(!await ask('Remove your profile picture?','Your initials will show instead.','Remove'))return;
    const old=user.avatar_path;const {error}=await sb.from('locker_profiles').update({avatar_path:null}).eq('id',me);if(error)return dbFail(error,'Removing it');
    if(old)sb.storage.from('locker-avatars').remove([old]).catch(()=>{});user.avatar_path=null;profiles[me].avatar_path=null;fillMe();renderProfile();toast('Picture removed')};
  if($('#pTabs'))$('#pTabs').onclick=e=>{const b=e.target.closest('[data-pt]');if(!b||b.dataset.pt===profTab)return;profTab=b.dataset.pt;renderProfile()};
  if(profTab==='admin')renderAdmin($('#pAdmin'));
  $('#pD').onsubmit=async e=>{e.preventDefault();const n=$('#pN').value.trim(),s=$('#pS').value.trim(),y=$('#pY').value;
    if(!n||!s)return toast('Name and school can’t be empty');if(!schoolSet.has(s)){await loadUK();if(!schoolSet.has(s))return toast('Pick your school from the list')}if(!y)return toast('Pick your year');
    const b=$('#pDGo');busy(b,true,'Saving…');
    const {error}=await sb.from('locker_profiles').update({name:n,school:s,year:y}).eq('id',me);
    busy(b,false);if(error)return dbFail(error,'Saving');
    const moved=s!==user.school||y!==user.year;Object.assign(user,{name:n,school:s,year:y});profiles[me]={...(profiles[me]||{}),id:me,username:user.username,name:n,school:s,year:y};
    fillMe();renderProfile();toast('Details saved');
    if(moved&&chatReady){curRoom=null;await Promise.all([loadLast(),loadYear()]);navBadge()}};
  $('#pP').onsubmit=async e=>{e.preventDefault();const nw=$('#pW').value;$('#pE').textContent='';
    if(freePw()){const m=await setFreePw(nw,$('#pPGo'));if(m)return $('#pE').textContent=m;return renderProfile()}
    const o=$('#pO').value;
    if(nw.length<6)return $('#pE').textContent='New password needs 6+ characters.';
    const b=$('#pPGo');busy(b,true,'Updating…');
    const chk=await sb.auth.signInWithPassword({email:emailFor(user.username),password:o});
    if(chk.error){busy(b,false);return $('#pE').textContent='Current password is wrong.'}
    const {error}=await sb.auth.updateUser({password:nw});busy(b,false);
    if(error)return $('#pE').textContent=/same/i.test(error.message)?'Pick a different password.':'Couldn’t update your password. Try again.';
    e.target.reset();toast('Password updated')};
  $('#pDel').onclick=async()=>{if(!await ask('Delete your account?','Your profile, friends and messages will be erased for good. This can’t be undone.','Delete'))return;
    const {data:{session}}=await sb.auth.getSession();const r=await callAccount({action:'delete'},session&&session.access_token);
    if(r.error)return toast(r.error);
    store.del('locker:data:'+me);store.del('locker:read:'+me);try{await sb.auth.signOut()}catch(e){}location.replace(location.pathname)};
}
async function drawBlocked(){const box=$('#pB');if(!box)return;
  const {data,error}=await sb.from('locker_blocks').select('blocked');if(!$('#pB'))return;
  if(error)return box.innerHTML='<p class="cempty" style="padding:0">Couldn’t load this right now.</p>';
  const ids=(data||[]).map(b=>b.blocked);await ensureProfiles(ids);
  box.innerHTML=ids.length?ids.map(id=>`<div class="rq" style="padding:6px 0">${avatar(id)}<div><b>${esc(pname(id))}</b><small>@${esc(pr(id).username||'')}</small></div><button class="btn ghost sm" data-unblock="${esc(id)}">Unblock</button></div>`).join(''):'<p class="cempty" style="padding:0">You haven’t blocked anyone.</p>';
  box.querySelectorAll('[data-unblock]').forEach(b=>b.onclick=async()=>{b.disabled=true;const {error}=await sb.from('locker_blocks').delete().eq('blocker',me).eq('blocked',b.dataset.unblock);
    if(error){b.disabled=false;return dbFail(error,'Unblocking')}blocks.delete(b.dataset.unblock);toast('Unblocked');drawBlocked();if(chatReady){await loadLast();refreshChat()}})}

/* ---------- profile pictures ---------- */
const avCache={};
async function setAvatar(file){
  let p;try{p=await prepImage(file)}catch(e){return toast('Couldn’t open that picture.')}
  // square, centred crop at 400px
  const img=await createImageBitmap(p.blob),s=Math.min(img.width,img.height),c=document.createElement('canvas');c.width=c.height=400;
  c.getContext('2d').drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,0,0,400,400);
  let blob=await new Promise(r=>c.toBlob(r,'image/webp',.85));if(!blob||blob.type!=='image/webp')blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.88));
  toast('Uploading…');
  const path=`${me}/avatar-${Date.now().toString(36)}.${blob.type==='image/webp'?'webp':'jpg'}`;
  const up=await sb.storage.from('locker-avatars').upload(path,blob,{contentType:blob.type,upsert:false,cacheControl:'31536000'});if(up.error)return dbFail(up.error,'Your picture');
  const {error}=await sb.from('locker_profiles').update({avatar_path:path}).eq('id',me);if(error){sb.storage.from('locker-avatars').remove([path]).catch(()=>{});return dbFail(error,'Your picture')}
  const old=user.avatar_path;if(old)sb.storage.from('locker-avatars').remove([old]).catch(()=>{});
  avCache[path]={u:URL.createObjectURL(blob),exp:Date.now()+864e5};user.avatar_path=path;profiles[me].avatar_path=path;fillMe();renderProfile();toast('Profile picture updated')}
// fill in any avatar <img> on the page, signing their URLs in batches
let avT=0;
function hydrateAvatars(){clearTimeout(avT);avT=setTimeout(async()=>{
  const imgs=[...document.querySelectorAll('img[data-avp]:not([src])')];if(!imgs.length||!sb)return;
  const now=Date.now(),need=[...new Set(imgs.map(i=>i.dataset.avp))].filter(p=>!(avCache[p]&&avCache[p].exp>now+6e4));
  for(let i=0;i<need.length;i+=100){const {data}=await sb.storage.from('locker-avatars').createSignedUrls(need.slice(i,i+100),3600);(data||[]).forEach(d=>{if(d&&d.signedUrl&&!d.error)avCache[d.path]={u:d.signedUrl,exp:now+3600e3}})}
  document.querySelectorAll('img[data-avp]:not([src])').forEach(i=>{const c=avCache[i.dataset.avp];if(c){i.onload=()=>i.classList.add('ok');i.onerror=()=>i.remove();i.src=c.u}});
},40)}
new MutationObserver(hydrateAvatars).observe(document.body,{childList:true,subtree:true});

/* ---------- site controls (set from Locker Control) ---------- */
let site={},siteChan=null,maintBypass=false;
const TONE_ICO={info:'bell',good:'check',warn:'flag',alert:'shield'};
function signupPauseText(){return site.maintenance_on?(site.maintenance_text||'Locker is down for maintenance. Try again later.'):((site.signups_paused?site.signups_text:site.lockdown_text)||'New accounts are paused right now. Try again later.')}
function drawSignupPause(){const f=$('#fUp');if(!f)return;let n=$('#upPause');const on=!!(site.signups_paused||site.lockdown_on||site.maintenance_on),b=$('#fGo');
  if(!on){if(n)n.remove();if(b&&!b.querySelector('.bspin'))b.disabled=false;return}
  if(!n){n=document.createElement('p');n.id='upPause';n.className='uppause';n.setAttribute('role','status');f.prepend(n)}n.textContent=signupPauseText();if(b)b.disabled=true}
const noteKey=t=>'locker:note:'+[...t].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,7).toString(36);
function drawSiteBar(){let bar=$('#siteBar');const items=[];
  if(site.lockdown_on)items.push({tone:'alert',lock:true,txt:site.lockdown_text||'Posting is paused for now. You can still read your messages.'});
  if(site.notice_on&&site.notice_text&&!store.get(noteKey(site.notice_text),false))items.push({tone:site.notice_tone||'info',txt:site.notice_text});
  if(!items.length){if(bar)bar.remove();return}
  if(!bar){bar=document.createElement('div');bar.id='siteBar';bar.setAttribute('role','status');bar.setAttribute('aria-live','polite');document.body.append(bar)
    bar.onclick=e=>{const x=e.target.closest('[data-nx]');if(x){store.set(noteKey(site.notice_text||''),true);drawSiteBar();return}const m=e.target.closest('[data-min]');if(m){bar.classList.toggle('min');return}}}
  bar.innerHTML=items.map(i=>`<div class="sbar tone-${esc(i.tone)}${i.lock?' lock':''}"><span class="sbi">${ico(i.lock?'shield':TONE_ICO[i.tone]||'bell')}</span><p>${i.lock?'<b>Lockdown</b> ':''}${esc(i.txt)}</p>${i.lock?`<button class="sbx" data-min aria-label="Make smaller">${ico('down')}</button>`:`<button class="sbx" data-nx aria-label="Hide this notice">${ico('x')}</button>`}</div>`).join('')}
function maintGate(){const on=!!site.maintenance_on&&!(user&&isAdmin)&&!(maintBypass&&!user);let g=$('.gate.maint');
  if(!on){if(g)g.remove();return}
  if(!g){g=document.createElement('div');g.className='gate maint';g.setAttribute('role','alertdialog');g.setAttribute('aria-modal','true');document.body.append(g);
    g.onclick=async e=>{if(e.target.closest('[data-adm]')){maintBypass=true;maintGate();return}if(e.target.closest('[data-out]')){try{await sb.auth.signOut()}catch(_){}location.replace(location.pathname)}}}
  g.innerHTML=`<div><span class="gic">${ico('tool')}</span><h2>Locker is down for maintenance</h2>${site.maintenance_text?`<p class="gwhy"><b>Message</b>${esc(site.maintenance_text)}</p>`:''}<p class="gmut">This page opens again by itself as soon as Locker is back. Your messages and friends are safe.</p><div class="gbtns">${user?'<button class="btn ghost" data-out>Log out</button>':'<button class="btn ghost" data-adm>Admin log in</button>'}</div></div>`}
/* Live update: Locker Control's "Update everyone now" button sets reload_at. Every open tab blurs, shows
   "Updating Locker" with a spinning arrow, and reloads into the new version (about 3 seconds in all). */
let reloadSeen;
function updShade(){const d=document.createElement('div');d.className='lkupd';d.setAttribute('role','status');d.setAttribute('aria-live','polite');
  d.innerHTML='<div class="lkc"><svg class="lkr" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg><b>Updating Locker</b><small>Back in a moment</small></div>';document.body.append(d);return d}
function checkReload(s){const r=s&&s.reload_at?Date.parse(s.reload_at)||0:0;if(reloadSeen===undefined){reloadSeen=r;return}if(r<=reloadSeen)return;reloadSeen=r;
  if(document.querySelector('.lkupd'))return;try{sessionStorage.setItem('lk-upd','1')}catch(_){}
  if(document.visibilityState==='hidden')return location.reload();
  document.activeElement?.blur?.();updShade();setTimeout(()=>location.reload(),2200)}
(()=>{let f;try{f=sessionStorage.getItem('lk-upd');sessionStorage.removeItem('lk-upd')}catch(_){}if(!f)return;
  const d=updShade();d.classList.add('back');const done=()=>setTimeout(()=>{d.classList.add('out');setTimeout(()=>d.remove(),600)},350);
  if(document.readyState==='complete')done();else addEventListener('load',done,{once:true})})();
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&sb&&siteChan)sb.from('locker_settings').select('*').eq('id',1).maybeSingle().then(({data})=>{if(data)applySite(data)},()=>{})});
function applySite(s){const was=!!site.maintenance_on;site=s||{};checkReload(s);drawSiteBar();maintGate();drawSignupPause();document.body.classList.toggle('lockdown',!!site.lockdown_on);
  if(was&&!site.maintenance_on&&user&&!chatReady)location.reload();idleCheck()}
async function loadSite(){if(!sb)return;try{const {data}=await sb.from('locker_settings').select('*').eq('id',1).maybeSingle();if(data)applySite(data)}catch(e){}
  if(!siteChan)siteChan=sb.channel('locker-site').on('postgres_changes',{event:'UPDATE',schema:'public',table:'locker_settings'},p=>applySite(p.new)).subscribe()}
/* auto sign-out after a stretch with no activity on this device (6 hours unless changed in Locker Control) */
const IDLE_KEY='locker:lastActive';let idleW=0;
function bumpIdle(){const n=Date.now();if(n-idleW>30e3){idleW=n;store.set(IDLE_KEY,n)}}
['pointerdown','keydown','wheel','touchstart'].forEach(ev=>addEventListener(ev,bumpIdle,{passive:true}));
function idleLimit(){if(site.idle_on===false)return 0;return (+site.idle_hours>0?+site.idle_hours:6)*36e5}
function idleExpired(){const lim=idleLimit(),last=+store.get(IDLE_KEY,0)||0;return !!lim&&!!last&&Date.now()-last>lim}
async function idleCheck(){if(!user||!idleExpired())return;store.set('locker:idleOut',1);try{await pushLogout()}catch(e){}try{await sb.auth.signOut()}catch(e){}location.replace(location.pathname)}
setInterval(idleCheck,60e3);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')idleCheck()});

/* ---------- boot ---------- */
renderForm();
(async()=>{
  if(!sb){document.body.classList.remove('boot');return}
  await loadSite();
  if(store.get('locker:idleOut',0)){store.set('locker:idleOut',0);setTimeout(()=>{if(!user)fail('You were logged out because you weren’t active for a while. Log in again to carry on.')},400)}
  {const {data:{session}}=await sb.auth.getSession();if(session&&idleExpired()){store.set(IDLE_KEY,0);try{await sb.auth.signOut()}catch(e){}if(mode!=='in'){mode='in';$$('#seg button').forEach(x=>x.classList.toggle('on',x.dataset.m==='in'));$('#seg').classList.toggle('r',true);renderForm()}fail('You were logged out because you weren’t active for a while. Log in again to carry on.')}}
  {let lost=false;try{lost=sessionStorage.getItem('locker:lost')==='1';sessionStorage.setItem('locker:lost','0')}catch(e){}if(lost)setTimeout(()=>{if(!user)loggedOutMsg()},400)}
  let ok=false;try{ok=await loadMe(false)}catch(e){}
  if(!ok)document.body.classList.remove('boot');
  sb.auth.onAuthStateChange(ev=>{if(ev==='SIGNED_OUT'&&user)location.replace(location.pathname)});
})();
addEventListener('online',()=>{if(user&&chatReady&&curRoom)openRoom(curRoom,true)});

/* ---------- Daily Lock: one safe, one secret 4-digit code a day, the same for everyone ----------
   The code only lives on the server (locker_daily_* in Supabase), so nobody can peek. Tap a dial to
   turn it up one (swipe down to turn it back), pull the handle to try. The lamps on the door light
   green for a right number in the right spot and amber for a right number in the wrong spot. */
const DL={st:null,at:0,loading:null};
const ukDay=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const ukLeft=()=>{const p=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'numeric',minute:'numeric',second:'numeric',hourCycle:'h23'}).formatToParts(new Date()),g=t=>+((p.find(x=>x.type===t)||{}).value||0);return Math.max(60,86400-(g('hour')*3600+g('minute')*60+g('second')))};
const dlLeft=()=>{const s=ukLeft(),h=s/3600|0,m=Math.floor(s%3600/60);return h?`${h}h ${m}m`:`${Math.max(1,m)}m`};
const dlClock=ms=>{const s=Math.max(0,Math.floor((ms||0)/1000));return `${s/60|0}:${String(s%60).padStart(2,'0')}`};
// today's safe: the server decides what day it is, so a just-loaded state counts even if this device's clock is wrong
const dlToday=()=>!!DL.st&&(DL.st.day===ukDay()||Date.now()-DL.at<60000);
async function dlLoad(start){const {data,error}=await sb.rpc('locker_daily_state',{start:!!start});if(error)throw error;DL.st=data;DL.at=Date.now();return data}
const SAFE_ART=open=>`<svg class="dlsvg" viewBox="0 0 120 100" aria-hidden="true"><rect x="16" y="6" width="88" height="82" rx="15" fill="#34405a" stroke="#17171a" stroke-width="4"/>${open
  ?`<rect x="26" y="16" width="68" height="62" rx="9" fill="#ffcf33" stroke="#17171a" stroke-width="3"/><circle cx="52" cy="58" r="8" fill="#ffe680" stroke="#17171a" stroke-width="3"/><circle cx="68" cy="54" r="8" fill="#ffe680" stroke="#17171a" stroke-width="3"/><circle cx="60" cy="44" r="8" fill="#ffe680" stroke="#17171a" stroke-width="3"/><path d="M26 16 4 24v46l22 8z" fill="#55688f" stroke="#17171a" stroke-width="3" stroke-linejoin="round"/>`
  :`<rect x="25" y="15" width="70" height="64" rx="10" fill="#55688f" stroke="#17171a" stroke-width="3"/><circle cx="60" cy="47" r="18" fill="#ffcf33" stroke="#17171a" stroke-width="3.5"/><circle cx="60" cy="47" r="6" fill="#17171a"/><path d="M60 29v7M60 58v7M42 47h7M71 47h7" stroke="#17171a" stroke-width="3" stroke-linecap="round"/><circle cx="34" cy="24" r="2.5" fill="#17171a"/><circle cx="86" cy="24" r="2.5" fill="#17171a"/><circle cx="34" cy="70" r="2.5" fill="#17171a"/><circle cx="86" cy="70" r="2.5" fill="#17171a"/>`}<rect x="26" y="87" width="16" height="9" rx="3" fill="#17171a"/><rect x="78" y="87" width="16" height="9" rx="3" fill="#17171a"/></svg>`;
const FLAME='<svg class="dlfl" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-4-1-6 1-9z" fill="#ff7a1a" stroke="#17171a" stroke-width="1.8" stroke-linejoin="round"/></svg>';
arts.daily=`<span class="gart" style="background:#ffe48a">${SAFE_ART(false)}</span>`;
const DAILYG={k:'daily',n:'Daily Lock',f:dailyGame};
function openDaily(){if(!$('#v-games').classList.contains('on'))go('games');openGame(DAILYG)}

/* the card on the homepage and at the top of Games */
function dlCard(el){if(!el)return;
  const s=dlToday()?DL.st:null;
  if(!s||Date.now()-DL.at>60000){
    if(!DL.loading)DL.loading=dlLoad(false).then(()=>{DL.loading=null;$$('[data-dlcard]').forEach(dlCard)}).catch(()=>{DL.loading=null;$$('[data-dlcard]').forEach(c=>{if(!dlToday())c.innerHTML=''})});
    if(!s){el.innerHTML=`<div class="hmdl wait"><span class="dlart">${SAFE_ART(false)}</span><span class="tx"><small>Daily Lock</small><b>Getting today’s safe…</b></span></div>`;return}
  }
  const n=s.guesses.length,left=s.max-n;let cls,title,sub,cta;
  if(s.solved){cls='won';title=`Cracked in ${n} ${n===1?'try':'tries'}!`;sub=`${dlClock(s.elapsed)}${s.rank?` · #${s.rank} at your school`:''} · New safe in ${dlLeft()}`;cta='Results'}
  else if(s.done){cls='lost';title='Locked out today';sub=`The code was ${s.code} · New safe in ${dlLeft()}`;cta='See it'}
  else if(n){cls='go';title=`${left} ${left===1?'try':'tries'} left. Keep going`;sub=`You’re ${n} ${n===1?'try':'tries'} in. Don’t lose your streak`;cta='Carry on'}
  else{cls='new';title='Crack today’s safe';sub=s.played?`${s.played} at your school ${s.played===1?'has':'have'} cracked it`:'Be the first at your school to crack it';cta='Play'}
  el.innerHTML=`<button class="hmdl ${cls}" data-daily type="button"><span class="dlart">${SAFE_ART(s.solved)}${cls==='new'||cls==='go'?'<i class="dlping"></i>':''}</span><span class="tx"><small>Daily Lock #${s.no}${s.streak&&!(s.done&&!s.solved)?` <span class="dlstk">${FLAME}${s.streak}</span>`:''}</small><b>${title}</b><span class="sub">${esc(sub)}</span></span><span class="go">${cta}${ico('arrow')}</span></button>`;
}

/* the 3D safe is a big file (three.js), so it downloads in the background after login and is ready when Daily Lock opens */
let safe3dP=null,can3dV=null;
const can3d=()=>{if(can3dV===null){if(/[?&]safe3d=0/.test(location.search))return can3dV=false;
  try{const c=document.createElement('canvas');can3dV=!!(window.WebGLRenderingContext&&(c.getContext('webgl2')||c.getContext('webgl')))}catch(e){can3dV=false}}return can3dV};
function loadSafe3d(){if(!safe3dP)safe3dP=import(new URL('js/safe3d.js?v=3',document.baseURI).href).catch(e=>{safe3dP=null;throw e});return safe3dP}
function preloadSafe3d(){if(!can3d())return;const go=()=>loadSafe3d().catch(()=>{});window.requestIdleCallback?requestIdleCallback(go,{timeout:5000}):setTimeout(go,2500)}
function dailyGame(el){
  const strip=[0,1,2,3,4,5,6,7,8,9,0].map(d=>`<i>${d}</i>`).join('');
  const handle=`<svg viewBox="0 0 100 100" aria-hidden="true"><g class="dspin">${[0,45,90,135].map(a=>`<g transform="rotate(${a} 50 50)"><path d="M50 6v88" stroke="#17171a" stroke-width="11" stroke-linecap="round"/><path d="M50 6v88" stroke="#ffcf33" stroke-width="5.5" stroke-linecap="round"/></g>`).join('')}${[0,45,90,135,180,225,270,315].map(a=>`<circle cx="${50+44*Math.sin(a*Math.PI/180)}" cy="${50-44*Math.cos(a*Math.PI/180)}" r="6" fill="#ffcf33" stroke="#17171a" stroke-width="3.5"/>`).join('')}<circle cx="50" cy="50" r="18" fill="#ffcf33" stroke="#17171a" stroke-width="4"/><circle cx="50" cy="50" r="7" fill="#17171a"/></g></svg>`;
  el.innerHTML=qShell('daily',[['Tries left','dLeft','8'],['Time','dTime','0:00'],['Streak','dStr','0']],'',
    `<div class="d3" id="d3"></div><div class="dleg" aria-hidden="true"><span><i class="g"></i>Right spot</span><span><i class="a"></i>Wrong spot</span><span><i class="x"></i>Not in it</span></div><div class="dsafe" id="dSafe">
      <div class="dvault" aria-hidden="true"><div class="dloot">${[0,1,2,3,4,5].map(i=>`<i style="--i:${i}"></i>`).join('')}</div><b>Cracked!</b></div>
      <div class="ddoor" id="dDoor">
        <span class="dhinge h1"></span><span class="dhinge h2"></span>
        <div class="dlamps" id="dLamps" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
        <div class="dwin">${[0,1,2,3].map(i=>`<button class="dwheel" data-w="${i}" type="button"><span class="dstrip" style="--i:0">${strip}</span></button>`).join('')}</div>
        <button class="dhandle" id="dHandle" type="button" aria-label="Pull the handle to try this code">${handle}</button>
        <span class="dplate">LOCKER</span>
      </div>
      <div class="dfeet" aria-hidden="true"><i></i><i></i></div>
    </div>`,
    `<button class="qbtn dgo" id="dGo" type="button">${ico('key')}Try this code</button>
    <p class="hint" id="dTip">Tap a number to turn it up one. Swipe down on it to go back. The code never repeats a number.</p>
    <div class="dres" id="dRes" hidden></div>
    <div class="dpanel"><div class="dph"><b>Today’s best</b><div class="qseg" id="dSeg"><button class="on" data-s="school" type="button">School</button><button data-s="year" type="button">${esc(user.year)}</button></div></div><ol class="dboard" id="dBoard"></ol></div>`);
  const st=el.querySelector('.qstage'),fx=st.querySelector('.qfx'),door=$('#dDoor'),safe=$('#dSafe'),wheels=[...el.querySelectorAll('.dwheel')];
  const wv=[1,2,3,4],snapT=[0,0,0,0];let s=dlToday()?DL.st:null,busy=false,cur=0,scope='school',tk=0,alive=true,S3=null,entry='';
  /* the real 3D safe (js/safe3d.js, three.js); the flat safe stays if a device can't draw it */
  const sync3=()=>{if(!S3||!s)return;S3.setState({last:s.guesses[s.guesses.length-1]||null,solved:s.solved,done:s.done,code:s.code})};
  let wait3=false;
  const flat=()=>{wait3=false;st.classList.remove('is3d','d3wait');st.parentElement.classList.remove('dl3d');if(s&&$('#dTip'))$('#dTip').textContent=tipText()};
  if(can3d()){wait3=true;st.classList.add('is3d','d3wait');st.parentElement.classList.add('dl3d');
    loadSafe3d().then(mod=>{if(!alive)return;S3=mod.mountSafe($('#d3'),{onKey:k=>pad(k),onHandle:()=>tryCode()});if(!S3)return flat();wait3=false;st.classList.remove('d3wait');sync3();
      if(s&&$('#dTip'))$('#dTip').textContent=tipText()}).catch(e=>{console.warn('3D safe off:',e&&e.message);if(alive)flat()})}
  const tipText=()=>`${S3?'Type the code on the keypad and press ENTER.':'Tap a number to turn it up one. Swipe down on it to go back.'}${s&&s.repeats?' Numbers can repeat.':' The code never repeats a number.'}`;
  /* the 3D safe's keypad: 0-9 type, * rubs out, # tries */
  function pad(k){if(busy||!s||s.done)return;
    if(k==='#')return tryCode();
    if(k==='*'||k==='C'){if(!entry)return;entry=k==='C'?'':entry.slice(0,-1);S3.setEntry(entry);buzz(5);return}
    if(entry.length>=4){S3.flash('4 DIGITS');buzz([10,30,10]);return}
    entry+=k;S3.setEntry(entry);buzz(6)}
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const buzz=n=>{try{navigator.vibrate&&navigator.vibrate(n)}catch(e){}};

  /* dials: a strip 0-9 plus a second 0, so 9 -> 0 keeps rolling the same way, then snaps back */
  function snapNow(i){if(snapT[i]){clearTimeout(snapT[i]);snapT[i]=0;const sp=wheels[i].firstElementChild;sp.style.transition='none';sp.style.setProperty('--i',wv[i]);void sp.offsetWidth;sp.style.transition=''}}
  function paint(i,dir){snapNow(i);const sp=wheels[i].firstElementChild,v=wv[i];
    if(dir===1&&v===0){sp.style.setProperty('--i',10);snapT[i]=setTimeout(()=>snapNow(i),280)}
    else if(dir===-1&&v===9){sp.style.transition='none';sp.style.setProperty('--i',10);void sp.offsetWidth;sp.style.transition='';sp.style.setProperty('--i',9)}
    else sp.style.setProperty('--i',v);
    wheels[i].setAttribute('aria-label',`Number ${i+1} is ${v}. Tap to turn it up one`)}
  function turn(i,dir){if(busy||!s||s.done)return;wv[i]=(wv[i]+dir+10)%10;paint(i,dir);buzz(6);
    const w=wheels[i];w.classList.remove('tick');void w.offsetWidth;w.classList.add('tick')}
  function setAll(code,roll){[...String(code)].forEach((d,i)=>{const n=+d;if(roll&&n!==wv[i]){wv[i]=n;paint(i,1)}else{wv[i]=n;paint(i,0)}})}
  let ptr=0;
  wheels.forEach((w,i)=>{let y0=null,id=null;
    w.addEventListener('pointerdown',e=>{ptr=Date.now();y0=e.clientY;id=e.pointerId;try{w.setPointerCapture(id)}catch(_){}});
    w.addEventListener('pointerup',e=>{if(y0==null)return;const dy=e.clientY-y0;y0=null;if(dy>16)turn(i,-1);else if(dy<-16||Math.abs(dy)<12)turn(i,1)});
    w.addEventListener('pointercancel',()=>{y0=null});
    w.addEventListener('click',e=>{if(e.detail===0)turn(i,1)});
    w.addEventListener('keydown',e=>{if(e.key==='ArrowUp'){e.preventDefault();turn(i,1)}else if(e.key==='ArrowDown'){e.preventDefault();turn(i,-1)}});
    w.addEventListener('focus',()=>{if(Date.now()-ptr>400)cur=i})});

  /* lamps, tries, notes, result */
  function lamps(m,anim){const L=[...$('#dLamps').children];
    if(!anim){L.forEach((l,k)=>l.className=m?m[k]||'':'');return Promise.resolve()}
    L.forEach(l=>l.className='');return (async()=>{for(let k=0;k<4;k++){await wait(170);const c=m[k];L[k].className=c?c+' on':'off'}})()}
  function stats(){qSet('dLeft',s.solved||!s.done?s.max-s.guesses.length:0);qSet('dStr',s.done&&!s.solved?0:s.streak||0);clock()}
  function clock(){const t=$('#dTime');if(!t)return;const ms=s.elapsed==null?0:s.elapsed+(s.done?0:Date.now()-DL.at);const v=dlClock(ms);if(t.textContent!==v)t.textContent=v}
  function result(){const r=$('#dRes'),n=s.guesses.length;if(!s.done){r.hidden=true;return}
    r.hidden=false;r.className='dres '+(s.solved?'won':'lost');
    r.innerHTML=s.solved
      ?`<b>Cracked it in ${n} ${n===1?'try':'tries'}!</b><p>${dlClock(s.elapsed)}${s.rank?` · #${s.rank} at your school`:''}${s.streak>1?` · ${s.streak} day streak`:''}</p><div class="qrow"><button class="qbtn sm" id="dShare" type="button">Share</button></div><small>New safe in ${dlLeft()}</small>`
      :`<b>Locked out!</b><p>The code was <span class="dcode">${[...s.code].map(d=>`<i>${d}</i>`).join('')}</span></p><div class="qrow"><button class="qbtn sm alt" id="dShare" type="button">Share</button></div><small>New safe in ${dlLeft()}. Your streak starts again tomorrow.</small>`;
    $('#dShare').onclick=share}
  async function share(){const n=s.guesses.length,rows=s.guesses.map(x=>x.m.map(c=>({g:'🟩',a:'🟨'})[c]||'⬜').join('')).join('\n');
    const txt=`Locker Daily Lock #${s.no}\n${s.solved?`Cracked in ${n}/${s.max} · ${dlClock(s.elapsed)}`:`Locked out ${s.max}/${s.max}`}\n${rows}`;
    try{if(navigator.share){await navigator.share({text:txt});return}}catch(e){if(e&&e.name==='AbortError')return}
    try{await navigator.clipboard.writeText(txt);toast('Copied. Paste it to your friends')}catch(e){toast('Couldn’t copy that here')}}
  function render(){
    if(!s)return;stats();result();
    const last=s.guesses[s.guesses.length-1];lamps(last&&last.m,false);$('#dTip').textContent=tipText();
    if(s.done&&s.code)setAll(s.code,false);else if(last)setAll(last.g,false);else setAll('1234',false);
    door.classList.add('still');safe.classList.toggle('open',!!s.solved);safe.classList.toggle('lost',!!(s.done&&!s.solved));void door.offsetWidth;door.classList.remove('still');
    $('#dGo').disabled=!!s.done;$('#dTip').hidden=!!s.done;$('#dHandle').disabled=!!s.done;sync3();
    wheels.forEach(w=>w.disabled=!!s.done)}
  async function board(sc){scope=sc;const ol=$('#dBoard');if(!ol)return;ol.innerHTML='<li class="dbe">Loading…</li>';
    const {data,error}=await sb.rpc('locker_daily_board',{scope:sc});if(!alive||scope!==sc||!$('#dBoard'))return;
    if(error){ol.innerHTML='<li class="dbe">Couldn’t load the leaderboard.</li>';return}
    ol.innerHTML=(data||[]).length?data.map((r,i)=>`<li class="${r.id===me?'me':''}"><span class="rk">${i<3?`<i class="m${i}">${i+1}</i>`:i+1}</span><div class="av${r.avatar_path?' pic':''}">${esc(initials(r.name))}${r.avatar_path?`<img data-avp="${esc(r.avatar_path)}" alt="">`:''}</div><span class="nm"><b>${esc(r.name)}${r.id===me?' (you)':''}</b><small>@${esc(r.username)}${sc==='school'?' · '+esc(r.year):''}</small></span><span class="sc"><b>${r.tries} ${r.tries===1?'try':'tries'}</b><small>${dlClock(r.ms)}</small></span></li>`).join('')
      :`<li class="dbe">Nobody’s cracked it yet${sc==='year'?' in your year':''}. Be the first!</li>`}
  $('#dSeg').onclick=e=>{const b=e.target.closest('[data-s]');if(!b||b.dataset.s===scope)return;$$('#dSeg button').forEach(x=>x.classList.toggle('on',x===b));board(b.dataset.s)};

  async function tryCode(){if(busy||!s||s.done||wait3)return;
    for(let i=0;i<4;i++)snapNow(i);
    const g=S3?entry:wv.join('');
    if(S3&&g.length<4){S3.flash(g?'4 DIGITS':'TYPE CODE');buzz([10,30,10]);return}
    if(s.guesses.some(x=>x.g===g)){if(S3)S3.flash('TRIED');else qShake(door);toast('You’ve already tried that code');return}
    busy=true;cur=0;safe.classList.add('trying');if(S3)S3.submit();buzz(12);const t0=performance.now(),day=s.day;
    let res;try{const {data,error}=await sb.rpc('locker_daily_guess',{g});if(error)throw error;res=data}
    catch(e){busy=false;safe.classList.remove('trying');if(S3)S3.cancel();return toast('That didn’t go through. Check your connection and try again.')}
    if(!S3)await wait(Math.max(0,700-(performance.now()-t0)));if(!alive)return;
    safe.classList.remove('trying');DL.st=s=res;DL.at=Date.now();
    const last=s.guesses[s.guesses.length-1];
    if(s.day!==day||!last||last.g!==g){busy=false;entry='';render();return}
    if(S3){entry='';setAll(g,false);await S3.result({g,m:last.m,solved:s.solved,lost:s.done&&!s.solved,code:s.code});if(!alive)return;lamps(last.m,false)}
    else await lamps(last.m,true);if(!alive)return;
    stats();
    if(s.solved){safe.classList.add('open');buzz([20,40,60]);await wait(380);if(!alive)return;qConfetti(fx,110);
      const [x,y]=qAt(fx,S3?$('#d3'):door);qBurst(fx,x,y,['#ffcf33','#ffe680','#ff9f43'],22,120);result();board(scope);$('#dGo').disabled=true;$('#dTip').hidden=true;wheels.forEach(w=>w.disabled=true);$('#dHandle').disabled=true}
    else if(s.done){safe.classList.add('lost');if(!S3)qShake(door);buzz([40,60,40]);await wait(500);if(!alive)return;setAll(s.code,true);result();$('#dGo').disabled=true;$('#dTip').hidden=true;wheels.forEach(w=>w.disabled=true);$('#dHandle').disabled=true}
    else{if(!S3)qShake(door);const [x,y]=qAt(fx,S3?$('#d3'):$('#dLamps'));if(last.m.some(Boolean))qBurst(fx,x,y,['#22c55e','#ffb020'],8,50)}
    busy=false;$$('[data-dlcard]').forEach(dlCard)}
  $('#dGo').onclick=tryCode;$('#dHandle').onclick=tryCode;

  const kd=e=>{if(!alive||wait3||e.target.closest('input,textarea,[contenteditable]'))return;
    if(S3&&/^[0-9]$/.test(e.key)){e.preventDefault();if(busy||!s||s.done)return;S3.press(e.key);pad(e.key)}
    else if(S3&&e.key==='Backspace'){e.preventDefault();if(busy||!s||s.done)return;S3.press('*');pad('*')}
    else if(/^[0-9]$/.test(e.key)){if(busy||!s||s.done)return;const n=+e.key;if(n!==wv[cur]){wv[cur]=n;paint(cur,1);wheels[cur].classList.remove('tick');void wheels[cur].offsetWidth;wheels[cur].classList.add('tick')}cur=(cur+1)%4;e.preventDefault()}
    else if(e.key==='Enter'&&!e.target.closest('button')){e.preventDefault();if(S3&&!busy&&s&&!s.done)S3.press('#');tryCode()}
    else if(e.key==='Backspace'){cur=(cur+3)%4;e.preventDefault()}};
  document.addEventListener('keydown',kd);
  tk=setInterval(()=>{if(s&&!s.done)clock()},500);
  cleanup=()=>{alive=false;if(S3){S3.destroy();S3=null}clearInterval(tk);document.removeEventListener('keydown',kd);snapT.forEach(clearTimeout)};

  if(s)render();else{qSet('dLeft','–');safe.classList.add('loading')}
  dlLoad(true).then(d=>{if(!alive)return;const first=!s;if(busy)return;s=d;safe.classList.remove('loading');if(first)render();else stats();$$('[data-dlcard]').forEach(dlCard)})
    .catch(()=>{if(!alive)return;safe.classList.remove('loading');toast('Couldn’t open today’s safe. Check your connection.')});
  board('school');
}

/* ---------- bridge for js/ai.js ---------- */
window.LockerApp={sessionLost,sb,CFG,esc,ico,toast,ask,promptText,store,go,avatar:id=>avatar(id),get user(){return user},get admin(){return isAdmin},get owner(){return isOwner},nation(){return user?nationOf(user.school,user.year):'S'}};
}

/* ---------- testing is over: the old test address points people to the real site ---------- */
(function(){
  if(location.hostname!=='lockertester321.vercel.app')return;
  const go='https://getlocker.vercel.app/';
  const show=()=>{if(document.getElementById('movedBox'))return;
    const d=document.createElement('div');d.id='movedBox';d.className='moved';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-labelledby','movedT');
    d.innerHTML=`<div class="movedc"><div class="movedi" aria-hidden="true">🎉</div><h2 id="movedT">Testing is over</h2><p>Thanks for helping test Locker! The real site is now live at <b>getlocker.vercel.app</b>. Your account, chats and streaks are all there. Just sign in with the same username and password.</p><a class="movedb" href="${go}">Go to the new site</a></div>`;
    document.body.append(d);setTimeout(()=>d.querySelector('.movedb').focus(),50)};
  if(document.body)show();else document.addEventListener('DOMContentLoaded',show);
})();
