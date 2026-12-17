/* Locker AI: the study buddy chat. Talks to the locker-ai edge function, which holds the Gemini key. */
(()=>{
const A=window.LockerApp;if(!A||!A.sb)return;
const {sb,CFG,esc,toast,ask,promptText}=A;
const $=s=>document.querySelector(s);
const ico=n=>`<svg class="i"><use href="#i-${n}"/></svg>`;
const FN=CFG.url+'/functions/v1/locker-ai';
const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;

const MODES=[
  {k:'chat',label:'Chat',icon:'spark',ph:['Ask me anything…','What’s on your mind?','Stuck on something? Ask away']},
  {k:'homework',label:'Homework help',icon:'book',ph:['Paste a homework question…','Snap a photo of the question…','What are you stuck on?']},
  {k:'quiz',label:'Quiz me',icon:'target',ph:['Quiz me on the water cycle…','Test me on French verbs…','Quiz me on World War One…']},
  {k:'cards',label:'Flashcards',icon:'cards',ph:['Flashcards for cell biology…','Make cards for key quotes in Macbeth…','Cards for Spanish food words…']},
  {k:'writing',label:'Writing coach',icon:'pen',ph:['Paste a paragraph for feedback…','Help me plan a persuasive essay…','How do I start a story?']},
  {k:'make',label:'Docs & sheets',icon:'note',ph:['Write a model essay on…','Make a revision timetable spreadsheet…','Write revision notes on…']},
  {k:'server',label:'My server',icon:'tool',ph:['Build me a website about…','Make a multiplayer game where…','Make an app that…','Write a Python program that…']},
  {k:'explain',label:'Explain simply',icon:'bulb',ph:['Explain photosynthesis simply…','What actually is inflation?','Explain algebra like I’m new to it…']},
];
const modeOf=k=>MODES.find(m=>m.k===k)||MODES[0];

/* ---------- level-aware suggestions ---------- */
function level(){
  const y=(A.user&&A.user.year)||'',n=parseInt(y.replace(/\D/g,''),10)||0,nat=A.nation();
  if(nat==='S')return n<=3?'S'+(n||1):n===4?'National 5':n===5?'Higher':'Advanced Higher';
  if(nat==='N')return n<=10?'KS3':n<=12?'GCSE':'A-level';
  return n<=9?'KS3':n<=11?'GCSE':'A-level';
}
function sugs(mode){
  const L=level();
  const S={
    chat:[['Plan my week','Make me a realistic revision timetable for this week'],['Study tips','What are the best ways to revise so it actually sticks?'],['Fun fact','Tell me something surprising about space'],['Feeling stressed','I’m stressed about exams. Any tips?']],
    homework:[['Maths',`Help me solve 3x + 7 = 22 step by step (${L} level)`],['Science',`How do I balance chemical equations? I’m doing ${L}`],['History','Help me answer: why did the First World War start?'],['Photo','I’ll send a photo of my homework question']],
    quiz:[['Biology',`Quiz me on cells for ${L}`],['History',`Quiz me on the Cold War, ${L} level`],['Maths',`Quiz me on fractions and percentages`],['Geography',`Quiz me on rivers and flooding for ${L}`]],
    cards:[['Chemistry',`Flashcards for the periodic table, ${L}`],['French','Flashcards for common French verbs'],['English',`Key terms for poetry analysis, ${L}`],['Physics',`Flashcards for forces and motion`]],
    writing:[['Essay plan','Help me plan an essay on whether social media is good for teenagers'],['Feedback','I’ll paste a paragraph, tell me how to improve it'],['Story',`Give me ideas for a creative writing opening (${L})`],['PEEL','How do I write a good PEEL paragraph?']],
    make:[['Essay',`Write a model essay on how ambition destroys Macbeth, ${L} level`],['Spreadsheet','Make a 2 week revision timetable spreadsheet for 5 subjects'],['Notes',`Write one page of revision notes on photosynthesis for ${L}`],['Letter','Write a formal letter to my council asking for a new skate park']],
    explain:[['Science','Explain how vaccines work simply'],['Maths','Explain what an equation actually is'],['Money','Explain how tax works simply'],['Tech','Explain how the internet works']],
  };
  return S[mode]||S.chat;
}

/* ---------- state ---------- */
let inited=false,chats=[],cur=null,msgs=[],mode=A.store.get('locker:aiMode','make'),kind=A.store.get('locker:aiKind','doc'),made=null,madeAll=false,madeSeq=0,status=null,busy=null,img=null,search='',speaking=null,phT=0,phI=0,stick=true,loadSeq=0;

/* ---------- markdown ---------- */
const safeUrl=u=>/^https?:\/\//i.test(u)?u:'#';
function inline(s){
  const codes=[];
  s=s.replace(/`([^`\n]+)`/g,(_,c)=>{codes.push(c);return '\u0000'+(codes.length-1)+'\u0000'});
  s=esc(s);
  s=s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g,(_,t,u)=>`<a href="${esc(safeUrl(u.replace(/&amp;/g,'&')))}" target="_blank" rel="noopener noreferrer">${t}</a>`)
     .replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/__([^_]+)__/g,'<strong>$1</strong>')
     .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g,'$1<em>$2</em>').replace(/(^|[^_\w])_([^_\n]+)_(?!\w)/g,'$1<em>$2</em>')
     .replace(/~~([^~]+)~~/g,'<del>$1</del>');
  return s.replace(/\u0000(\d+)\u0000/g,(_,i)=>`<code>${esc(codes[+i])}</code>`);
}
function blocks(src){
  const L=src.split('\n');let h='',i=0;
  const isTable=k=>/^\s*\|.*\|\s*$/.test(L[k]||'')&&/^\s*\|?\s*:?-{2,}/.test(L[k+1]||'');
  while(i<L.length){
    const l=L[i];
    if(!l.trim()){i++;continue}
    let m;
    if((m=l.match(/^(#{1,4})\s+(.*)/))){h+=`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`;i++;continue}
    if(/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(l)){h+='<hr>';i++;continue}
    if(isTable(i)){
      const row=r=>r.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim());
      const head=row(L[i]);i+=2;const body=[];while(i<L.length&&/^\s*\|/.test(L[i]))body.push(row(L[i++]));
      h+=`<div class="tbl"><table><thead><tr>${head.map(c=>`<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body.map(r=>`<tr>${r.map(c=>`<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;continue}
    if(/^>\s?/.test(l)){const q=[];while(i<L.length&&/^>\s?/.test(L[i]))q.push(L[i++].replace(/^>\s?/,''));h+=`<blockquote>${blocks(q.join('\n'))}</blockquote>`;continue}
    if(/^\s*([-*+]|\d+[.)])\s+/.test(l)){
      const ordered=/^\s*\d+[.)]\s+/.test(l),start=ordered?parseInt(l,10):1;const items=[];
      while(i<L.length&&(/^\s*([-*+]|\d+[.)])\s+/.test(L[i])||(/^\s{2,}\S/.test(L[i])&&items.length))){
        const t=L[i];
        if(/^\s{2,}/.test(t)&&items.length&&!/^\s{0,1}([-*+]|\d+[.)])\s+/.test(t))items[items.length-1].sub.push(t.replace(/^\s{2,4}/,''));
        else items.push({t:t.replace(/^\s*([-*+]|\d+[.)])\s+/,''),sub:[]});
        i++;
      }
      const tag=ordered?'ol':'ul';
      h+=`<${tag}${ordered&&start>1?` start="${start}"`:''}>${items.map(it=>`<li>${inline(it.t)}${it.sub.length?blocks(it.sub.join('\n')):''}</li>`).join('')}</${tag}>`;continue}
    const p=[];while(i<L.length&&L[i].trim()&&!/^(#{1,4}\s|>|\s*([-*+]|\d+[.)])\s+)/.test(L[i])&&!isTable(i))p.push(L[i++]);
    if(!p.length){p.push(L[i++])}
    h+=`<p>${p.map(inline).join('<br>')}</p>`;
  }
  return h;
}
let widgetSeq=0;
const F=window.LockerFiles;
/* ---------- documents and spreadsheets: a card in the chat, the work itself in the side panel ---------- */
const DL='<svg class="i"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>';
function artOf(k,src){
  if(k==='doc'){const t=F.docTitle(src);return {k,src,title:t,key:'doc:'+t.toLowerCase(),sub:`Document · ${F.words(src)} words`}}
  let d=null;try{d=F.sheetData(JSON.parse(src))}catch(e){}
  if(!d)return null;
  const rows=d.sheets.reduce((a,s)=>a+s.rows.length,0);
  return {k,src,title:d.title,key:'sheet:'+d.title.toLowerCase(),sub:`Spreadsheet · ${d.sheets.length>1?d.sheets.length+' sheets · ':''}${rows} rows`};
}
const thumb=k=>k==='doc'?'<span class="ath"><i></i><i></i><i></i><i></i><i></i><i></i></span>':'<span class="ath sh"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>';
/* the last few words being written, shown on the card while a document or spreadsheet streams in */
function liveTail(p){
  let t='';
  if(p.lang==='doc')t=p.s.replace(/^\s*#\s+.*$/m,'').replace(/^\s*\|?[-:| ]+\|?\s*$/gm,'').replace(/[#*_`>|]+/g,' ').replace(/^\s*[-+]\s+/gm,'').replace(/\s+/g,' ').trim();
  else{const cells=[...p.s.matchAll(/"((?:[^"\\]|\\.)*)"|(-?\d+(?:\.\d+)?)(?=\s*[,\]])/g)].map(m=>m[1]!=null?m[1]:m[2]).filter(x=>!/^(title|sheets|name|rows)$/.test(x));t=cells.slice(-14).join(' · ')}
  if(!t)return '';
  return `<span class="atail"><span>${esc(t.length>160?'…'+t.slice(-160).replace(/^\S*\s/,''):t)}</span></span>`;
}
function artChip(p,live){
  if(p.open&&live){
    const t=p.lang==='doc'?(p.s.match(/^\s*#\s+(.+)/m)||[])[1]:null,w=p.lang==='doc'?F.words(p.s):0;
    return `<div class="aart live" data-k="${p.lang}" data-src="${esc(p.s)}">${thumb(p.lang)}<div><b>${esc(t?t.replace(/[*_`]/g,''):p.lang==='doc'?'Writing your document':'Building your spreadsheet')}</b>${liveTail(p)}<small class="ashine">${p.lang==='doc'?(w?`Writing… ${w} words`:'Writing…'):'Filling in the cells…'}</small></div></div>`;
  }
  const a=artOf(p.lang,p.s);
  if(!a)return `<div class="aart bad">${thumb(p.lang)}<div><b>That didn’t come out right</b><small>Ask me to try again</small></div></div>`;
  return `<button type="button" class="aart" data-k="${a.k}" data-key="${esc(a.key)}" data-src="${esc(a.src)}">${thumb(a.k)}<div><b>${esc(a.title)}</b><small>${esc(a.sub)}</small></div><span class="aop">Open</span></button>`;
}
const cv={on:false,a:null,live:false,sheet:0,sel:null};
function cvInit(){
  const s=document.createElement('section');s.className='aicv';s.id='aiCv';s.setAttribute('aria-label','Document');s.hidden=true;
  s.innerHTML=`<header class="cvbar"><div class="cvt"><b></b><span class="cvtag"></span></div>
    <div class="cvver"><button type="button" data-cv="prev" aria-label="Previous version">${ico('left')}</button><span></span><button type="button" data-cv="next" aria-label="Next version">${ico('right')}</button></div>
    <button type="button" class="cvb" data-cv="copy">${ico('copy')}<span>Copy</span></button>
    <div class="cvdl"><button type="button" class="cvb ink" data-cv="dl" aria-haspopup="menu" aria-expanded="false">${DL}<span>Download</span></button><div class="cvmenu" role="menu" hidden></div></div>
    <button type="button" class="ib" data-cv="x" aria-label="Close">${ico('x')}</button></header>
    <div class="cvfx" hidden><span class="cvref"></span><em>fx</em><code></code></div>
    <div class="cvbody"></div><footer class="cvfoot"></footer>`;
  el.ai.append(s);cv.el=s;cv.body=s.querySelector('.cvbody');
  s.addEventListener('click',onCv);
  document.addEventListener('click',e=>{if(!e.target.closest('.cvdl'))menu(false)});
  addEventListener('keydown',e=>{if(e.key==='Escape'&&cv.on&&$('#v-ai.on')){if(!s.querySelector('.cvmenu').hidden)menu(false);else closeArt()}});
}
function versions(){return cv.a&&cv.a.key?[...el.aiThread.querySelectorAll('.aart[data-key]')].filter(b=>b.dataset.key===cv.a.key):[]}
function openArt(a,opts={}){
  if(!cv.el)cvInit();
  const same=cv.a&&cv.a.key===a.key&&cv.a.k===a.k;
  cv.a=a;cv.live=!!opts.live;if(!same){cv.sheet=0;cv.sel=null}
  if(!cv.on){cv.on=true;cv.el.hidden=false;el.ai.classList.add('cvon');document.documentElement.classList.add('cvopen');cv.body.scrollTop=0;requestAnimationFrame(()=>cv.el.classList.add('in'))}
  drawArt();
  el.aiThread.querySelectorAll('.aart.on').forEach(b=>b.classList.remove('on'));
  if(opts.btn)opts.btn.classList.add('on');
}
function closeArt(){
  if(!cv.on)return;cv.on=false;cv.live=false;cv.el.classList.remove('in');el.ai.classList.remove('cvon');document.documentElement.classList.remove('cvopen');menu(false);
  el.aiThread.querySelectorAll('.aart.on').forEach(b=>b.classList.remove('on'));
  if(innerWidth>860||reduce)cv.el.hidden=true;else setTimeout(()=>{if(!cv.on)cv.el.hidden=true},420);
}
function drawArt(){
  const a=cv.a,s=cv.el;if(!a)return;
  s.classList.toggle('issheet',a.k==='sheet');s.classList.toggle('live',cv.live);s.setAttribute('aria-label',a.k==='doc'?'Document':'Spreadsheet');
  s.querySelector('.cvt b').textContent=a.title;s.querySelector('.cvtag').textContent=a.k==='doc'?'DOC':'SHEET';
  const vs=versions(),vi=vs.findIndex(b=>b.dataset.src===a.src),ver=s.querySelector('.cvver');
  ver.hidden=cv.live||vs.length<2;if(!ver.hidden){ver.querySelector('span').textContent=`v${vi+1} of ${vs.length}`;ver.querySelector('[data-cv="prev"]').disabled=vi<=0;ver.querySelector('[data-cv="next"]').disabled=vi>=vs.length-1}
  s.querySelectorAll('[data-cv="copy"],[data-cv="dl"]').forEach(b=>b.disabled=cv.live);
  const fx=s.querySelector('.cvfx'),foot=s.querySelector('.cvfoot');
  if(a.k==='doc'){
    fx.hidden=true;
    cv.body.innerHTML=`<div class="cvpage"><article class="cvpaper">${blocks(a.src)}</article></div>`;
    const w=F.words(a.src);foot.innerHTML=`<span>${w} words · ${Math.max(1,Math.round(w/220))} min read</span>`;
    if(cv.live&&cv.stick!==false)cv.body.scrollTop=cv.body.scrollHeight;
    return;
  }
  let d=null;try{d=F.sheetData(JSON.parse(a.src))}catch(e){}
  if(!d){fx.hidden=true;foot.innerHTML='';cv.body.innerHTML=`<div class="cvwait"><div class="spin"></div><b>Building your spreadsheet…</b></div>`;return}
  cv.d=d;cv.sheet=Math.min(cv.sheet,d.sheets.length-1);
  const sh=d.sheets[cv.sheet],ev=F.evaluator(sh.rows),w=Math.max(...sh.rows.map(r=>r.length));
  const show=(v,c,r)=>{if(typeof v==='string'&&v.startsWith('=')){const o=ev(c,r);return typeof o==='number'?(Number.isFinite(o)?fmt(o):'#ERR'):esc(o)}return esc(v)};
  cv.body.innerHTML=`<div class="cvgrid"><table><thead><tr><th></th>${Array.from({length:w},(_,c)=>`<th>${F.colName(c)}</th>`).join('')}</tr></thead><tbody>${sh.rows.map((r,ri)=>`<tr${ri===0?' class="h"':''}><th>${ri+1}</th>${Array.from({length:w},(_,c)=>{const v=r[c]??'';return `<td data-c="${c}" data-r="${ri}"${F.isNum(v)||(typeof v==='string'&&v.startsWith('='))?' class="n"':''}>${show(v,c,ri)}</td>`}).join('')}</tr>`).join('')}</tbody></table></div>`;
  fx.hidden=false;selCell(cv.sel||[0,0]);
  foot.innerHTML=(d.sheets.length>1?`<div class="cvtabs">${d.sheets.map((t,i)=>`<button type="button" data-tab="${i}"${i===cv.sheet?' class="on"':''}>${esc(t.name)}</button>`).join('')}</div>`:'')+`<span>${sh.rows.length} rows · ${w} columns</span>`;
}
const fmt=n=>Math.abs(n)>=1e6||Number.isInteger(n)?String(n):String(Math.round(n*100)/100);
function selCell([c,r]){
  cv.sel=[c,r];const fx=cv.el.querySelector('.cvfx'),sh=cv.d.sheets[cv.sheet],v=(sh.rows[r]||[])[c]??'';
  fx.querySelector('.cvref').textContent=F.colName(c)+(r+1);fx.querySelector('code').textContent=v;
  cv.body.querySelectorAll('td.sel').forEach(t=>t.classList.remove('sel'));cv.body.querySelector(`td[data-c="${c}"][data-r="${r}"]`)?.classList.add('sel');
}
function menu(open){
  if(!cv.el)return;const m=cv.el.querySelector('.cvmenu'),b=cv.el.querySelector('[data-cv="dl"]');
  if(open==null)open=m.hidden;
  if(open){const doc=cv.a.k==='doc';
    m.innerHTML=(doc?[['docx','DOCX','Word document','Opens in Word, Pages or Google Docs'],['pdf','PDF','PDF','Ready to print or hand in'],['md','MD','Markdown','Plain text with headings']]
      :[['xlsx','XLSX','Excel workbook','Opens in Excel, Numbers or Google Sheets'],['csv','CSV','CSV','This sheet as plain values'],['pdf','PDF','PDF','Ready to print']])
      .map(([k,t,n,s])=>`<button type="button" role="menuitem" data-fmt="${k}"><span class="fi f-${k}">${t}</span><div><b>${n}</b><small>${s}</small></div></button>`).join('');}
  m.hidden=!open;b.setAttribute('aria-expanded',open)
}
function exportArt(fmtK){
  const a=cv.a,name=F.safeName(a.title);
  try{
    if(a.k==='doc'){
      if(fmtK==='docx')F.save(F.docx(a.src),name+'.docx');
      else if(fmtK==='md')F.save(new Blob([a.src],{type:'text/markdown'}),name+'.md');
      else F.printHtml(a.title,blocks(a.src));
    }else{
      const d=cv.d;if(!d)return;
      if(fmtK==='xlsx')F.save(F.xlsx(d),name+'.xlsx');
      else{const sh=d.sheets[cv.sheet],ev=F.evaluator(sh.rows);
        if(fmtK==='csv')F.save(new Blob(['\ufeff'+F.csv(sh,ev)],{type:'text/csv'}),F.safeName(d.sheets.length>1?a.title+' - '+sh.name:a.title)+'.csv');
        else F.printHtml(a.title,`<h1>${esc(a.title)}</h1>`+d.sheets.map(s=>{const e=F.evaluator(s.rows);return (d.sheets.length>1?`<h2>${esc(s.name)}</h2>`:'')+`<table>${s.rows.map((r,ri)=>`<tr>${r.map((v,ci)=>{const o=typeof v==='string'&&v.startsWith('=')?e(ci,ri):v;const t=ri===0?'th':'td';return `<${t}${F.isNum(o)?' class="n"':''}>${esc(typeof o==='number'?fmt(o):o)}</${t}>`}).join('')}</tr>`).join('')}</table>`}).join(''));}
    }
    toast(fmtK==='pdf'?'Choose “Save as PDF” to keep a copy':'Downloaded');
  }catch(e){toast('Couldn’t make that file. Try again.')}
}
function onCv(e){
  const t=e.target;
  const f=t.closest('[data-fmt]');if(f){menu(false);exportArt(f.dataset.fmt);return}
  const tab=t.closest('[data-tab]');if(tab){cv.sheet=+tab.dataset.tab;cv.sel=null;drawArt();return}
  const td=t.closest('td[data-c]');if(td){selCell([+td.dataset.c,+td.dataset.r]);return}
  const b=t.closest('[data-cv]');if(!b)return;const k=b.dataset.cv;
  if(k==='x')closeArt();
  else if(k==='dl')menu();
  else if(k==='copy'){
    if(cv.a.k==='doc')copy(F.docText(cv.a.src),b);
    else if(cv.d){const sh=cv.d.sheets[cv.sheet],ev=F.evaluator(sh.rows);copy(sh.rows.map((r,ri)=>r.map((v,ci)=>{const o=typeof v==='string'&&v.startsWith('=')?ev(ci,ri):v;return typeof o==='number'?fmt(o):String(o).replace(/[\t\n]/g,' ')}).join('\t')).join('\n'),b)}
  }
  else if(k==='prev'||k==='next'){const vs=versions(),i=vs.findIndex(x=>x.dataset.src===cv.a.src),n=vs[i+(k==='next'?1:-1)];if(n){openArt(artOf(n.dataset.k,n.dataset.src),{btn:n});n.scrollIntoView({block:'nearest',behavior:reduce?'auto':'smooth'})}}
}
// Split a reply into text, code, quiz, cards and follow-up parts. While streaming, an unclosed fence counts as "in progress".
function parse(src){
  const parts=[];const re=/```([\w-]*)[^\n]*\n([\s\S]*?)(```|$)/g;let last=0,m;
  while((m=re.exec(src))){
    if(m.index>last)parts.push({k:'md',s:src.slice(last,m.index)});
    parts.push({k:'code',lang:m[1].toLowerCase(),s:m[2].replace(/\n$/,''),open:!m[3]});
    last=re.lastIndex;if(!m[3])break;
  }
  if(last<src.length)parts.push({k:'md',s:src.slice(last)});
  return parts;
}
function render(src,live){
  let h='',next=null;
  for(const p of parse(src)){
    if(p.k==='md'){h+=blocks(p.s);continue}
    if(p.lang==='doc'||p.lang==='sheet'){h+=artChip(p,live);continue}
    if(['quiz','cards','next'].includes(p.lang)){
      if(p.lang==='next'){if(!p.open)try{const a=JSON.parse(p.s);if(Array.isArray(a))next=a.filter(x=>typeof x==='string').slice(0,3)}catch(e){}continue}
      if(p.open&&live){h+=`<div class="abuild"><div class="orb sm think"><i></i><b></b></div><span class="ashine">${p.lang==='quiz'?'Building your quiz…':'Making your flashcards…'}</span></div>`;continue}
      let d=null;try{d=JSON.parse(p.s)}catch(e){}
      if(p.lang==='quiz'&&d&&Array.isArray(d.questions)&&d.questions.length){h+=`<div class="aquiz" data-w="${++widgetSeq}" data-json="${esc(JSON.stringify(d))}"></div>`;continue}
      if(p.lang==='cards'&&d&&Array.isArray(d.cards)&&d.cards.length){h+=`<div class="adeck" data-w="${++widgetSeq}" data-json="${esc(JSON.stringify(d))}"></div>`;continue}
    }
    h+=`<div class="acode"><header><span>${esc(p.lang||'code')}</span><button type="button" data-copycode>${ico('copy')}<span>Copy</span></button></header><pre><code>${esc(p.s)}</code></pre></div>`;
  }
  return {h,next};
}
const plain=src=>src.replace(/```next[\s\S]*?(```|$)/g,'').replace(/```doc[^\n]*\n([\s\S]*?)(```|$)/g,(_,d)=>'\n'+F.docText(d)+'\n').replace(/```sheet[\s\S]*?(```|$)/g,'').replace(/```(quiz|cards)[\s\S]*?(```|$)/g,'').replace(/```[\w-]*\n?/g,'').replace(/[*_#>`]/g,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/\n{3,}/g,'\n\n').trim();

/* ---------- streaming text: words blur in ---------- */
function wrapFresh(el,marks){
  const now=performance.now(),recent=marks.filter(m=>now-m.t<550);if(!recent.length)return;
  const first=recent[0].pos;let pos=0;
  const walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);const nodes=[];while(walk.nextNode())nodes.push(walk.currentNode);
  for(const n of nodes){
    const len=n.data.length,end=pos+len;
    if(end>first&&!n.parentElement.closest('.acode,.abuild')){
      const frag=document.createDocumentFragment();let at=0;
      for(let r=0;r<recent.length;r++){
        const s=Math.max(recent[r].pos-pos,at,0),e=Math.min((r+1<recent.length?recent[r+1].pos:Infinity)-pos,len);
        if(e<=s)continue;
        if(s>at)frag.append(n.data.slice(at,s));
        const sp=document.createElement('span');sp.className='fw';sp.style.animationDelay=-(now-recent[r].t)+'ms';sp.textContent=n.data.slice(s,e);frag.append(sp);at=e;
      }
      if(at<len)frag.append(n.data.slice(at));
      n.replaceWith(frag);
    }
    pos=end;
  }
}

/* ---------- DOM ---------- */
const el={};
function init(){
  if(inited)return;inited=true;
  ['ai','aiHist','aiList','aiUse','aiSearch','aiThread','aiScroll','aiModes','aiForm','aiText','aiPh','aiVan','aiSend','aiAttach','aiFile','aiPrev','aiMic','aiTitle','aiSub','aiDown','aiBack'].forEach(k=>el[k]=document.getElementById(k));
  const drop=document.createElement('div');drop.className='aidrop';drop.textContent='Drop a photo to ask about it';el.ai.querySelector('.aimain').append(drop);
  if(innerWidth>860&&A.store.get('locker:aiHist',true)===false)el.ai.classList.add('nohist');
  $('#aiExit').onclick=()=>A.go('home');
  $('#aiMe').onclick=()=>A.go('profile');
  $('#aiNew').onclick=$('#aiNewH').onclick=()=>{newChat();closeDrawer();el.aiText.focus()};
  $('#aiHistBtn').onclick=()=>{if(innerWidth<=860){el.ai.classList.add('drawer')}else{const h=el.ai.classList.toggle('nohist');A.store.set('locker:aiHist',!h)}};
  $('#aiHistX').onclick=closeDrawer;el.aiBack.onclick=closeDrawer;
  el.aiSearch.oninput=()=>{search=el.aiSearch.value.trim().toLowerCase();drawList()};
  el.aiList.onclick=onListClick;
  // modes
  el.aiModes.innerHTML='<div class="aimpill" id="aiPill"></div>'+MODES.map(m=>`<button type="button" class="aimode" role="tab" data-m="${m.k}">${ico(m.icon)}<span>${m.label}</span></button>`).join('');
  el.aiModes.onclick=e=>{const b=e.target.closest('[data-m]');if(!b)return;setMode(b.dataset.m,false,null);el.aiText.focus()};
  homeInit();
  addEventListener('resize',()=>placePill(false));
  // composer
  el.aiText.addEventListener('input',onType);
  el.aiText.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!matchMedia('(hover:none)').matches){e.preventDefault();el.aiForm.requestSubmit()}});
  el.aiText.addEventListener('paste',e=>{const f=[...(e.clipboardData?.files||[])].find(f=>/^image\//.test(f.type));if(f){e.preventDefault();addImage(f)}});
  el.aiForm.onsubmit=e=>{e.preventDefault();if(busy)return stop();send()};
  el.aiAttach.onclick=()=>el.aiFile.click();
  el.aiFile.onchange=()=>{const f=el.aiFile.files[0];el.aiFile.value='';if(f)addImage(f)};
  const main=el.ai.querySelector('.aimain');let dragN=0;
  main.addEventListener('dragenter',e=>{if([...e.dataTransfer.items].some(i=>i.kind==='file')){dragN++;el.ai.classList.add('dragging')}});
  main.addEventListener('dragleave',()=>{if(--dragN<=0){dragN=0;el.ai.classList.remove('dragging')}});
  main.addEventListener('dragover',e=>e.preventDefault());
  main.addEventListener('drop',e=>{e.preventDefault();dragN=0;el.ai.classList.remove('dragging');const f=[...e.dataTransfer.files].find(f=>/^image\//.test(f.type));if(f)addImage(f)});
  setupMic();
  // thread
  let lastTop=0;
  el.aiScroll.addEventListener('scroll',()=>{const s=el.aiScroll,near=s.scrollHeight-s.scrollTop-s.clientHeight<80;if(near)stick=true;else if(s.scrollTop<lastTop-2)stick=false;lastTop=s.scrollTop;el.aiDown.classList.toggle('on',!stick&&msgs.length>0);el.ai.classList.toggle('scrolled',s.scrollTop>4)},{passive:true});
  el.aiDown.onclick=()=>{stick=true;toBottom(true)};
  el.aiThread.addEventListener('click',onThreadClick);
  el.aiThread.addEventListener('pointermove',e=>{const c=e.target.closest('.aisug');if(c){const r=c.getBoundingClientRect();c.style.setProperty('--mx',e.clientX-r.left+'px');c.style.setProperty('--my',e.clientY-r.top+'px')}});
  addEventListener('keydown',e=>{if(e.key==='Escape'&&busy&&$('#v-ai.on'))stop()});
  new ResizeObserver(()=>el.ai.style.setProperty('--dockH',el.ai.querySelector('.aidock').offsetHeight+'px')).observe(el.ai.querySelector('.aidock'));
}
function closeDrawer(){if(el.ai)el.ai.classList.remove('drawer')}
function placePill(anim=true){
  const b=el.aiModes.querySelector(`[data-m="${mode}"]`),p=$('#aiPill');if(!b||!p)return;
  if(!anim)p.style.transition='none';p.style.width=b.offsetWidth+'px';p.style.transform=`translateX(${b.offsetLeft}px)`;
  if(!anim){void p.offsetWidth;p.style.transition=''}
}
function setMode(k,quiet,kd){
  mode=modeOf(k).k;if(kd!==undefined||mode!=='make')kind=mode==='make'&&KIND[kd]?kd:mode==='make'?kind:null;
  if(!quiet){A.store.set('locker:aiMode',mode);A.store.set('locker:aiKind',kind)}
  drawTogs();
  el.aiModes.querySelectorAll('.aimode').forEach(b=>{const on=b.dataset.m===mode;b.classList.toggle('on',on);b.setAttribute('aria-selected',on)});
  placePill(true);const b=el.aiModes.querySelector('.on');if(b&&b.scrollIntoView)b.scrollIntoView({block:'nearest',inline:'center',behavior:reduce?'auto':'smooth'});
  phI=0;cyclePh(true);
  if(!msgs.length&&noteKey()!==shownNote)drawThread();
  if(mode==='server'&&!quiet)loadStatus();
}
/* ---------- My server: apply for one, then the AI gets its own sandbox to work in ---------- */
function srvCard(){
  const sv=status.server,st=sv?sv.status:'none';
  const pill=(t,c)=>`<span class="srvpill ${c}">${t}</span>`;
  if(st==='approved'&&status.vm)return `<div class="srvcard ok"><div class="srvh">${ico('tool')}<b>Your server is ready</b>${pill(sv.internet?'Online':'Offline',sv.internet?'on':'wait')}</div>
    <p>Your AI has its own small Linux computer. Ask it to build websites, apps and games (even multiplayer ones), write and run Python or JavaScript${sv.internet?', use code libraries from the internet':''}, or try out any idea. Everything you make stays there between chats.</p>
    ${[[siteHere(sv.site_url_alt),'Your website'],[sv.site_url,sv.site_url_alt?'Also at':'Your website']].filter(x=>x[0]).map(([u,t])=>`<a class="srvsite" href="${esc(u)}"${standalone()&&u.startsWith(location.origin+'/s/')?'':' target="_blank" rel="noopener"'}>${ico('globe')}<span><b>${t}</b><small>${esc(u.replace(/^https:\/\//,''))}</small></span>${ico('ext')}</a>`).join('')}
    <p class="srvfine">${sv.internet?'Internet is on, so it can install packages and use websites and web APIs. It’ll say no to anything harmful, and some things are always blocked.':'Internet is switched off for your server, so it can’t download things or visit websites.'} Admins can see everything it runs.</p></div>`;
  if(st==='approved')return `<div class="srvcard"><div class="srvh">${ico('tool')}<b>You’ve been approved</b>${pill('Setting up','wait')}</div><p>Your server isn’t switched on yet. It’ll work here as soon as an admin connects the server computer.</p></div>`;
  if(st==='pending')return `<div class="srvcard"><div class="srvh">${ico('tool')}<b>Application sent</b>${pill('Waiting','wait')}</div><p>An admin will look at it soon. You’ll be able to use your server here once it’s approved.</p></div>`;
  if(st==='suspended')return `<div class="srvcard bad"><div class="srvh">${ico('tool')}<b>Your server is paused</b>${pill('Paused','off')}</div><p>An admin has paused your server.${sv.admin_note?' Their note: '+esc(sv.admin_note):''}</p></div>`;
  const rej=st==='rejected'?`<p class="srvrej"><b>Your last application wasn’t approved.</b>${sv.admin_note?' '+esc(sv.admin_note):''} You can apply again a week after it was looked at.</p>`:'';
  return `<div class="srvcard"><div class="srvh">${ico('tool')}<b>Get your AI its own server</b></div>
    <p>Approved people get a small private Linux computer that their Locker AI can use: it can write code, run it, fix it and save files, all for you. Only a few places are available.</p>
    ${rej}<label class="srvlbl" for="srvWhy">What would you use it for?</label>
    <textarea id="srvWhy" maxlength="600" rows="3" placeholder="For example: learning Python by building a quiz game, and making a website for my school club."></textarea>
    <div class="srvrow"><small>At least 20 characters. Admins read every application.</small><button type="button" class="btn sm" data-srvapply>Apply</button></div></div>`;
}
async function srvApply(btn){
  const ta=document.getElementById('srvWhy'),why=(ta&&ta.value||'').trim();
  if(why.length<20){toast('Tell us a bit more: at least 20 characters.');ta&&ta.focus();return}
  btn.disabled=true;
  const {error}=await sb.rpc('locker_ai_server_apply',{p_reason:why});
  if(error){btn.disabled=false;toast(error.message||'Couldn’t send that. Try again.');return}
  toast('Application sent');await loadStatus();drawThread();
}
const TOOLNAME={run_command:'Running a command',write_file:'Saving a file',read_file:'Reading a file',list_files:'Looking at files',server_info:'Checking the server'};
const toolsHtml=list=>`<details class="atools"><summary>${ico('tool')}<span>Used my server · ${list.length} step${list.length===1?'':'s'}</span>${ico('down')}</summary><ol>${list.map(t=>`<li class="${t.ok?'':'bad'}">${esc(t.l)}</li>`).join('')}</ol></details>`;

/* rotating placeholders (Aceternity Placeholders and Vanish Input) */
function cyclePh(now){
  clearInterval(phT);const list=mode==='make'&&KIND[kind]?KIND[kind].ph:modeOf(mode).ph;
  const show=()=>{for(const old of el.aiPh.querySelectorAll('span:not(.out)')){old.classList.add('out');setTimeout(()=>old.remove(),500)}
    const s=document.createElement('span');s.textContent=list[phI++%list.length];el.aiPh.append(s)};
  el.aiPh.innerHTML='';show();if(!reduce)phT=setInterval(()=>{if(!document.hidden&&$('#v-ai.on'))show()},3200);
}
function onType(){
  const t=el.aiText;t.style.height='auto';t.style.height=Math.min(t.scrollHeight,200)+'px';
  t.parentElement.classList.toggle('typed',!!t.value);syncSend();
}
function syncSend(){el.aiSend.disabled=!busy&&(!el.aiText.value.trim()&&!img||!canSend());el.aiSend.setAttribute('aria-label',busy?'Stop':'Send')}
// /s/ sites work on every Locker address, so link to the one this app is open on: in the installed
// app that keeps the site inside the app, where it gets a "back to Locker" button
const siteHere=u=>u&&/^https:\/\/[^/]+\/s\//.test(u)&&/(^|\.)(getlocker\.co\.uk|vercel\.app)$/.test(location.hostname)?location.origin+u.replace(/^https:\/\/[^/]+/,''):u;
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const srvOk=()=>!!status&&!!status.server&&status.server.status==='approved'&&!!status.vm;
const canSend=()=>!!status&&status.ready&&status.on!==false&&!status.paused&&status.left!==0&&(mode!=='server'||srvOk());

function vanish(text){
  if(reduce||!text)return;
  const c=el.aiVan,ctx=c.getContext('2d'),dpr=devicePixelRatio||1,W=c.clientWidth,H=c.clientHeight;if(!W||!H)return;
  c.width=W*dpr;c.height=H*dpr;ctx.scale(dpr,dpr);
  const cs=getComputedStyle(el.aiText);ctx.font=`${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;ctx.fillStyle=cs.color;ctx.textBaseline='top';
  const line=text.split('\n')[0].slice(0,80);ctx.fillText(line,6,10);
  const data=ctx.getImageData(0,0,W*dpr,H*dpr).data,pts=[];
  for(let y=0;y<H*dpr;y+=2)for(let x=0;x<W*dpr;x+=2){const i=(y*W*dpr+x)*4;if(data[i+3]>120)pts.push({x:x/dpr,y:y/dpr,r:1,a:1,c:`rgba(${data[i]},${data[i+1]},${data[i+2]},`})}
  const maxX=Math.max(...pts.map(p=>p.x),1);let sweep=maxX;
  const tick=()=>{ctx.clearRect(0,0,W,H);sweep-=9;let alive=0;
    for(const p of pts){if(p.x>sweep){p.x+=Math.random()*2.2;p.y+=(Math.random()-.5)*2.4;p.r=Math.max(0,p.r-.03);p.a-=.035}
      if(p.a>0&&p.r>0){alive++;ctx.fillStyle=p.c+p.a+')';ctx.fillRect(p.x,p.y,p.r*1.6,p.r*1.6)}}
    if(alive)requestAnimationFrame(tick);else ctx.clearRect(0,0,W,H)};
  requestAnimationFrame(tick);
}

/* ---------- photos ---------- */
function addImage(f){
  if(!/^image\//.test(f.type))return toast('That isn’t a photo.');
  if(f.size>25e6)return toast('That photo is too big.');
  const url=URL.createObjectURL(f),im=new Image();
  im.onload=()=>{const max=1568,s=Math.min(1,max/Math.max(im.width,im.height)),w=Math.round(im.width*s),h=Math.round(im.height*s);
    const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(im,0,0,w,h);URL.revokeObjectURL(url);
    const du=c.toDataURL('image/jpeg',.85);img={data:du.split(',')[1],type:'image/jpeg',url:du};drawPrev();syncSend();el.aiText.focus()};
  im.onerror=()=>{URL.revokeObjectURL(url);toast('Couldn’t open that photo.')};im.src=url;
}
function drawPrev(){el.aiPrev.innerHTML=img?`<figure><img src="${img.url}" alt="Photo to send"><button type="button" aria-label="Remove photo">${ico('x')}</button></figure>`:'';const b=el.aiPrev.querySelector('button');if(b)b.onclick=()=>{img=null;drawPrev();syncSend()}}

/* ---------- voice in (speech to text) and out (read aloud) ---------- */
function setupMic(){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR)return;
  el.aiMic.hidden=false;let rec=null,base='';
  el.aiMic.onclick=()=>{
    if(rec){rec.stop();return}
    rec=new SR();rec.lang='en-GB';rec.interimResults=true;rec.continuous=false;base=el.aiText.value?el.aiText.value.replace(/\s*$/,' '):'';
    rec.onresult=e=>{let t='';for(const r of e.results)t+=r[0].transcript;el.aiText.value=base+t;onType()};
    rec.onend=()=>{rec=null;el.aiMic.classList.remove('rec');el.aiMic.setAttribute('aria-label','Speak your message')};
    rec.onerror=e=>{if(e.error==='not-allowed')toast('Allow the microphone to talk to Locker AI.')};
    rec.start();el.aiMic.classList.add('rec');el.aiMic.setAttribute('aria-label','Stop listening');
  };
}
function speak(m,btn){
  if(!('speechSynthesis' in window))return toast('Reading aloud isn’t supported on this device.');
  speechSynthesis.cancel();
  if(speaking===m){speaking=null;document.querySelectorAll('[data-act="speak"].on').forEach(b=>b.classList.remove('on'));return}
  const u=new SpeechSynthesisUtterance(plain(m.content).slice(0,6000));u.lang='en-GB';
  const v=speechSynthesis.getVoices().find(v=>/en-GB/i.test(v.lang));if(v)u.voice=v;u.rate=1.02;
  u.onend=u.onerror=()=>{if(speaking===m){speaking=null;btn.classList.remove('on')}};
  document.querySelectorAll('[data-act="speak"].on').forEach(b=>b.classList.remove('on'));speaking=m;btn.classList.add('on');speechSynthesis.speak(u);
}

/* ---------- server ---------- */
async function token(){const {data:{session}}=await sb.auth.getSession();return session&&session.access_token}
async function call(body,signal){
  const go=t=>fetch(FN,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+t,apikey:CFG.key},body:JSON.stringify(body),signal});
  const t=await token();if(!t){A.sessionLost&&A.sessionLost();throw Object.assign(new Error('Please log in again.'),{code:'auth'})}
  let r=await go(t);
  if(r.status===401){ // the saved login may have run out: get a fresh one and try once more
    let t2=null;try{const {data,error}=await A.sb.auth.refreshSession();if(!error)t2=data&&data.session&&data.session.access_token}catch(e){}
    if(t2)r=await go(t2);
    if(r.status===401){A.sessionLost&&A.sessionLost();throw Object.assign(new Error('Please log in again.'),{code:'auth'})}
  }
  return r;
}
async function loadStatus(){
  try{const r=await call({action:'status'});status=await r.json();if(!r.ok)status={ready:r.status!==503,error:status.error}}catch(e){if(e&&e.code==='auth')return;status=status||{ready:false,offline:true}}
  drawUse();syncSend();el.ai.classList.toggle('locked',!canSend()&&!!status);if(!msgs.length&&noteKey()!==shownNote)drawThread();
}
async function loadChats(){
  const {data,error}=await sb.from('locker_ai_chats').select('id,title,mode,pinned,updated_at').order('updated_at',{ascending:false}).limit(200);
  if(!error)chats=data||[];drawList();
}
function drawUse(){
  const s=status;if(!s){el.aiUse.innerHTML='';return}
  if(s.daily==null||s.admin){el.aiUse.innerHTML=s.ready?'<b>Admin</b> · no daily limit':'';el.aiUse.hidden=!s.ready;return}
  el.aiUse.hidden=false;const left=Math.max(0,s.left??0),pct=s.daily?left/s.daily*100:0;
  el.aiUse.innerHTML=`<b>${left}</b> of ${s.daily} messages left today<div class="bar"><i style="width:${pct}%"></i></div>`;
}

/* ---------- history list ---------- */
function group(c){
  if(c.pinned)return 'Pinned';
  const d=new Date(c.updated_at),now=new Date(),day=86400e3,start=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
  if(d>=start)return 'Today';if(d>=start-day)return 'Yesterday';if(d>=start-6*day)return 'Previous 7 days';if(d>=start-29*day)return 'Previous 30 days';return 'Older';
}
function drawList(){
  const list=chats.filter(c=>!search||c.title.toLowerCase().includes(search));
  if(!list.length){el.aiList.innerHTML=`<div class="aihe">${search?'No chats match that.':'Your chats will appear here.'}</div>`;return}
  const order=['Pinned','Today','Yesterday','Previous 7 days','Previous 30 days','Older'],g={};
  list.forEach(c=>(g[group(c)]=g[group(c)]||[]).push(c));
  el.aiList.innerHTML=order.filter(k=>g[k]).map(k=>`<div class="aihg">${k}</div>`+g[k].map(c=>`<button class="aihi${cur&&cur.id===c.id?' on':''}" data-id="${c.id}">${ico(modeOf(c.mode).icon).replace('class="i"','class="i mi"')}<span>${esc(c.title)}</span><span class="ha"><i role="button" tabindex="0" data-a="pin" class="${c.pinned?'pinned':''}" aria-label="${c.pinned?'Unpin':'Pin'}">${ico('pin')}</i><i role="button" tabindex="0" data-a="ren" aria-label="Rename">${ico('pen')}</i><i role="button" tabindex="0" data-a="del" aria-label="Delete">${ico('trash')}</i></span></button>`).join('')).join('');
}
async function onListClick(e){
  const row=e.target.closest('.aihi');if(!row)return;const c=chats.find(x=>x.id===row.dataset.id);if(!c)return;
  const a=e.target.closest('[data-a]');
  if(!a){closeDrawer();return openChat(c)}
  e.stopPropagation();
  if(a.dataset.a==='pin'){c.pinned=!c.pinned;drawList();const {error}=await sb.from('locker_ai_chats').update({pinned:c.pinned}).eq('id',c.id);if(error){c.pinned=!c.pinned;drawList();toast('Couldn’t pin that.')}}
  else if(a.dataset.a==='ren'){const t=await promptText('Rename chat','',c.title,'Save',80);if(!t||t===c.title)return;const old=c.title;c.title=t.slice(0,80);drawList();if(cur&&cur.id===c.id)drawHead();const {error}=await sb.from('locker_ai_chats').update({title:c.title}).eq('id',c.id);if(error){c.title=old;drawList();toast('Couldn’t rename that.')}}
  else if(a.dataset.a==='del'){if(!await ask('Delete this chat?','It’s gone for good, including any photos in it.','Delete'))return;
    chats=chats.filter(x=>x!==c);drawList();if(cur&&cur.id===c.id)newChat();
    try{await call({action:'delete',chat_id:c.id});made=made&&made.filter(x=>x.chat!==c.id);if(!msgs.length)drawMade()}catch(err){toast('Couldn’t delete that. Try again.');loadChats()}}
}

/* ---------- conversation ---------- */
function openLive(lv){const k=lv.dataset.k,src=lv.dataset.src;openArt({k,src,title:k==='doc'?F.docTitle(src):'New spreadsheet',key:null},{live:true})}
function newChat(){if(busy)stop();closeArt();++loadSeq;cur=null;msgs=[];drawHead();drawList();drawThread()}
async function openChat(c){closeArt();
  if(busy)stop();const seq=++loadSeq;cur=c;msgs=[];setHome(false);setMode(c.mode,true,null);drawHead();drawList();
  el.aiThread.innerHTML='<div class="aihello" style="min-height:40vh"><div class="orb think" style="--s:44px"><i></i><b></b></div></div>';
  const {data,error}=await sb.from('locker_ai_messages').select('id,role,content,image_path,meta').eq('chat_id',c.id).order('id',{ascending:true}).limit(400);
  if(seq!==loadSeq)return;
  if(error){el.aiThread.innerHTML='<div class="aihe">Couldn’t load this chat.</div>';return}
  msgs=data||[];
  const paths=msgs.filter(m=>m.image_path).map(m=>m.image_path);
  if(paths.length){const {data:urls}=await sb.storage.from('locker-ai').createSignedUrls(paths,3600);(urls||[]).forEach(u=>{const m=msgs.find(x=>x.image_path===u.path);if(m)m.img=u.signedUrl})}
  if(seq!==loadSeq)return;
  drawThread();stick=true;toBottom(false);
}
function drawHead(){el.aiTitle.textContent=cur?cur.title:'Locker AI';el.aiSub.textContent=cur?modeOf(mode).label:'Your study buddy'}

let shownNote='';
const noteKey=()=>(!status?'':status.offline?'offline':!status.ready?'ready':status.on===false?'off':status.paused?'paused':status.left===0?'limit':'')+(mode==='server'?'|srv:'+(status&&status.server?status.server.status:'none')+(status&&status.vm?'+vm':''):'');
function hello(){shownNote=noteKey();
  let note='';
  if(status&&!status.ready&&!status.offline)note=`<div class="ainote"><b>Locker AI is nearly ready.</b> It switches on as soon as an admin connects it. Check back soon.</div>`;
  else if(status&&status.offline)note=`<div class="ainote"><b>Can’t reach Locker AI.</b> Check your connection and try again.</div>`;
  else if(status&&status.on===false)note=`<div class="ainote"><b>Locker AI is switched off right now.</b> Check back later.</div>`;
  else if(status&&status.paused)note=`<div class="ainote"><b>Locker is paused right now</b>, so Locker AI is too.</div>`;
  else if(status&&status.left===0)note=`<div class="ainote"><b>You’ve used all of today’s messages.</b> They reset at midnight. You can still read your old chats and everything you’ve made.</div>`;
  if(mode==='server'&&status&&status.ready)note+=srvCard();
  const d=new Date(),h=d.getHours(),part=h<5?'night':h<12?'morning':h<17?'afternoon':h<22?'evening':'night';
  const when=part==='morning'?'this morning':part==='afternoon'?'this afternoon':'tonight';
  const yr=((A.user&&A.user.year)||'').trim();
  const words=(t,dl)=>t.split(' ').map((w,i)=>`<span class="bw" style="animation-delay:${dl+i*.06}s">${w}</span>`).join(' ');
  return `<div class="wb">
    <p class="wbk">${d.toLocaleDateString('en-GB',{weekday:'long'})} ${part}${yr?` · ${esc(yr)}`:''}</p>
    <h1>${words('What are we',0)}<br><em class="bw" style="animation-delay:.18s">making</em> ${words(when+'?',.24)}</h1>
    ${note}
    <div class="wbslot" id="aiSlot"></div>
    <p class="wbfine">Locker AI can make mistakes, so check anything important. Don’t share private details.</p>
    <div class="wbsec"><h2>Start something</h2></div>
    <div class="wbmake">${STARTS.map((t,i)=>`<button type="button" class="wbmk" data-start="${i}" style="animation-delay:${.2+i*.05}s"><span class="pv ${t.pv}">${t.draw}</span><b>${t.name}</b><small>${t.sub}</small></button>`).join('')}</div>
    <div id="aiMade"></div>
  </div>`;
}
function msgHtml(m,i){
  if(m.role==='user')return `<div class="amsg u" data-i="${i}"><div class="uwrap">${m.img?`<img src="${esc(m.img)}" alt="Photo you sent" data-zoom>`:''}${m.content?`<div class="ubub">${esc(m.content)}</div>`:''}</div></div>`;
  const last=i===msgs.length-1,meta=m.meta||{};
  if(m.err)return `<div class="amsg a${last?' last':''}" data-i="${i}"><div class="orb sm"><i></i><b></b></div><div class="abody"><div class="aerr"><span style="flex:1">${esc(m.err)}</span>${m.retry?'<button class="btn sm ghost" data-act="retry">Try again</button>':''}</div></div></div>`;
  const r=render(m.content||'',false);
  const thought=meta.thought?`<div class="athought"><button type="button" data-act="thought">${meta.think_ms?`Thought for ${Math.max(1,Math.round(meta.think_ms/1000))}s`:'How I thought about it'}<svg class="i"><use href="#i-down"/></svg></button><div>${esc(meta.thought)}</div></div>`:'';
  return `<div class="amsg a${last?' last':''}" data-i="${i}"><div class="orb sm"><i></i><b></b></div><div class="abody">${thought}${Array.isArray(meta.tools)&&meta.tools.length?toolsHtml(meta.tools):''}<div class="atext">${r.h}</div>${meta.stopped?'<div class="astop">You stopped this reply.</div>':''}${meta.cut?'<div class="astop">This reply was cut short. Ask me to carry on.</div>':''}
    <div class="aacts"><button type="button" data-act="copy" aria-label="Copy">${ico('copy')}</button><button type="button" data-act="speak" aria-label="Read aloud">${ico('speak')}</button>${last&&canSend()?`<button type="button" data-act="regen" aria-label="Try a different answer">${ico('reload')}</button>`:''}</div>
    ${last&&r.next&&r.next.length&&canSend()?`<div class="anext">${r.next.map(n=>`<button type="button" data-sug="${esc(n)}">${esc(n)}</button>`).join('')}</div>`:''}</div></div>`;
}
/* ---------- the AI home screen ("What are we making tonight?") ---------- */
const KIND={
  doc:{label:'Document',icon:'tdoc',ph:['A model answer on the causes of World War One, about 500 words…','One page of revision notes on the water cycle…','A formal letter to my council about a new skate park…']},
  sheet:{label:'Spreadsheet',icon:'tsheet',ph:['A two week revision timetable for my exams…','A budget for a school trip to Edinburgh…','A tracker for the books I read this term…']},
};
const STARTS=[
  {name:'Essay',sub:'Model answers to learn from',pv:'doc',draw:'<span class="pg"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>',k:'doc',text:'Write a model essay on '},
  {name:'Spreadsheet',sub:'Timetables, budgets, data',pv:'sheet',draw:'<span class="gr">'+'<i></i>'.repeat(20)+'</span>',k:'sheet',text:'Make a spreadsheet for '},
  {name:'Revision notes',sub:'One page per topic',pv:'notes',draw:'<span class="nt">Plants use light, water and CO₂ to make glucose…</span>',k:'doc',text:'Write one page of revision notes on '},
  {name:'Letter',sub:'Formal or persuasive',pv:'letter',draw:'<svg class="env" viewBox="0 0 70 46" aria-hidden="true"><rect x=".75" y=".75" width="68.5" height="44.5" rx="3"/><path d="M1.5 2 35 26 68.5 2"/></svg>',k:'doc',text:'Write a formal letter to '},
  {name:'Presentation',sub:'Slide by slide plan',pv:'slides',draw:'<span class="sl"><i></i><i></i><i></i><i></i></span>',k:'doc',text:'Plan a presentation, slide by slide, on '},
];
const TICO={tdoc:'<svg class="i" viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/></svg>',tsheet:'<svg class="i" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/></svg>'};
const MORE=['cards','homework','writing','explain','server'];
function homeInit(){
  const f=el.aiForm,row=f.querySelector('.airow');
  const t=document.createElement('div');t.className='aitogs';t.id='aiTogs';t.setAttribute('role','group');t.setAttribute('aria-label','What to make');
  row.insertBefore(t,el.aiMic);el.aiTogs=t;
  el.aiAttach.insertAdjacentHTML('beforeend','<span class="tl">Photo</span>');
  el.aiSend.insertAdjacentHTML('afterbegin','<span class="lbl"></span>');
  t.addEventListener('click',onTog);
  document.addEventListener('click',e=>{if(!e.target.closest('.aimorew'))moreMenu(false)});
  el.aiThread.addEventListener('click',onHomeClick);
  el.aiDock=el.ai.querySelector('.aidock');el.aiFine=el.aiDock.querySelector('.aifine');
  drawTogs();
}
function togBtn(k,label,icon,on,extra=''){return `<button type="button" class="tog${on?' on':''}" data-tog="${k}" aria-pressed="${on}"${extra}>${icon}<span>${label}</span></button>`}
function drawTogs(){
  if(!el.aiTogs)return;
  const mk=mode==='make',cur=MORE.includes(mode)?modeOf(mode):null;
  el.aiTogs.innerHTML=togBtn('doc','Document',TICO.tdoc,mk&&kind==='doc')+togBtn('sheet','Spreadsheet',TICO.tsheet,mk&&kind==='sheet')+togBtn('quiz','Quiz',ico('target'),mode==='quiz')
    +`<div class="aimorew">${cur?togBtn('more',cur.label,ico(cur.icon),true,' aria-haspopup="menu" aria-expanded="false"'):togBtn('more','More',ico('dots'),false,' aria-haspopup="menu" aria-expanded="false" aria-label="More kinds of help"')}
      <div class="aimore" role="menu" hidden>${MORE.map(k=>{const m=modeOf(k);return `<button type="button" role="menuitemradio" aria-checked="${mode===k}" data-tog="${k}">${ico(m.icon)}<span>${m.label}</span>${mode===k?ico('check'):''}</button>`}).join('')}${mode!=='chat'?`<button type="button" role="menuitem" data-tog="chat">${ico('spark')}<span>Just chat</span></button>`:''}</div></div>`;
  const l=el.aiSend.querySelector('.lbl');if(l)l.textContent=mk?'Make it':mode==='quiz'?'Quiz me':mode==='cards'?'Make cards':'Ask';
}
function moreMenu(open){
  const m=el.aiTogs&&el.aiTogs.querySelector('.aimore'),b=el.aiTogs&&el.aiTogs.querySelector('[data-tog="more"]');if(!m||!b)return;
  if(open==null)open=m.hidden;m.hidden=!open;b.setAttribute('aria-expanded',open);
}
function onTog(e){
  const b=e.target.closest('[data-tog]');if(!b)return;const k=b.dataset.tog;
  if(k==='more'){moreMenu();return}
  moreMenu(false);
  if(k==='doc'||k==='sheet'){const on=mode==='make'&&kind===k;setMode(on?'chat':'make',false,on?null:k)}
  else if(k==='quiz')setMode(mode==='quiz'?'chat':'quiz',false,null);
  else setMode(mode===k&&k!=='chat'?'chat':k,false,null);
  el.aiText.focus({preventScroll:true});
}
function onHomeClick(e){
  const st=e.target.closest('[data-start]');
  if(st){const t=STARTS[+st.dataset.start];setMode('make',false,t.k);el.aiText.value=t.text;onType();el.aiText.focus();el.aiText.setSelectionRange(t.text.length,t.text.length);
    el.aiForm.scrollIntoView({block:'nearest',behavior:reduce?'auto':'smooth'});return}
  const mm=e.target.closest('[data-made]');if(mm){const it=made&&made[+mm.dataset.made];if(it)openMade(it);return}
  if(e.target.closest('[data-madeall]')){madeAll=!madeAll;drawMade();return}
  const sa=e.target.closest('[data-srvapply]');if(sa){srvApply(sa);return}
}
/* the composer lives in the page on the home screen and in the dock during a chat */
function dockForm(){
  if(!el.aiDock||el.aiForm.parentElement===el.aiDock)return;
  const f=document.activeElement===el.aiText;el.aiDock.insertBefore(el.aiForm,el.aiFine);if(f)el.aiText.focus({preventScroll:true});
}
function setHome(on){
  if(!el.aiDock)return;
  el.ai.classList.toggle('home',on);moreMenu(false);
  if(!on){dockForm();return}
  const slot=document.getElementById('aiSlot');if(!slot||el.aiForm.parentElement===slot)return;
  const f=document.activeElement===el.aiText;slot.append(el.aiForm);if(f)el.aiText.focus({preventScroll:true});
}
/* everything they've made: the newest version of each document and spreadsheet */
async function loadMade(){
  const seq=++madeSeq;
  const q=k=>sb.from('locker_ai_messages').select('id,chat_id,content,created_at').eq('role','assistant').like('content','%```'+k+'%').order('id',{ascending:false}).limit(12);
  try{
    const [a,b]=await Promise.all([q('doc'),q('sheet')]);if(seq!==madeSeq)return;
    if(a.error&&b.error)throw a.error;
    const rows=[...(a.data||[]),...(b.data||[])].sort((x,y)=>y.id-x.id),seen=new Set(),out=[];
    for(const r of rows){
      const re=/```(doc|sheet)[^\n]*\n([\s\S]*?)```/g,found=[];let m;while((m=re.exec(r.content||'')))found.push(m);
      for(const m of found.reverse()){const it=artOf(m[1],m[2]);if(!it)continue;const key=r.chat_id+'|'+it.key;if(seen.has(key))continue;seen.add(key);out.push(Object.assign(it,{chat:r.chat_id,at:r.created_at}))}
    }
    made=out.slice(0,16);
  }catch(e){if(seq!==madeSeq)return;made=made||[]}
  drawMade();
}
function when(at){
  const d=new Date(at);if(isNaN(d))return '';const now=new Date(),day=864e5,start=new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime();
  if(d>=start)return 'Today';if(d>=start-day)return 'Yesterday';if(d>=start-6*day)return d.toLocaleDateString('en-GB',{weekday:'long'});
  return d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:d.getFullYear()===now.getFullYear()?undefined:'numeric'});
}
function madePrev(it){
  if(it.k==='doc'){const body=F.docText(it.src).replace(/^\s*[^\n]*\n/,'').replace(/\s+/g,' ').trim().slice(0,260);return `<span class="pg"><strong>${esc(it.title)}</strong>${esc(body)}</span>`}
  let d=null;try{d=F.sheetData(JSON.parse(it.src))}catch(e){}if(!d)return '<span class="pg sh"></span>';
  const sh=d.sheets[0],ev=F.evaluator(sh.rows);
  return `<span class="pg sh"><table>${sh.rows.slice(0,7).map((r,ri)=>`<tr>${[0,1,2].map(c=>{const v=r[c]??'',o=typeof v==='string'&&v.startsWith('=')?ev(c,ri):v;return `<td>${esc(typeof o==='number'?fmt(o):o)}</td>`}).join('')}</tr>`).join('')}</table></span>`;
}
function drawMade(){
  const box=document.getElementById('aiMade');if(!box)return;
  if(!made||!made.length){box.innerHTML='';return}
  const show=madeAll?made:made.slice(0,4);
  box.innerHTML=`<div class="wbsec"><h2>You made</h2>${made.length>4?`<button type="button" data-madeall>${madeAll?'Show less':`See all ${made.length}`}</button>`:''}</div>
    <div class="wbfiles">${show.map((it,i)=>`<button type="button" class="wbf" data-made="${i}">${madePrev(it)}<b>${esc(it.title)}</b><small><i>${it.k==='doc'?'DOC':'SHEET'}</i>${esc(when(it.at))}</small></button>`).join('')}</div>`;
}
async function openMade(it){
  const c=chats.find(x=>x.id===it.chat)||{id:it.chat,title:it.title,mode:'make',pinned:false,updated_at:it.at};
  await openChat(c);if(!cur||cur.id!==c.id)return;
  const b=[...el.aiThread.querySelectorAll('button.aart')].reverse().find(x=>x.dataset.key===it.key)||[...el.aiThread.querySelectorAll('button.aart')].pop();
  if(b){openArt(artOf(b.dataset.k,b.dataset.src),{btn:b});b.scrollIntoView({block:'center'})}
}
function drawThread(){
  if(!el.aiThread)return;
  el.ai.classList.toggle('talking',msgs.length>0);
  const home=!msgs.length;
  if(!home)setHome(false);else dockForm();
  el.aiThread.innerHTML=home?hello():msgs.map(msgHtml).join('');
  if(home){setHome(true);drawMade()}
  mountWidgets(el.aiThread);
  el.aiDown.classList.remove('on');
}
function toBottom(smooth){const s=el.aiScroll;if(smooth&&!reduce)s.scrollTo({top:s.scrollHeight,behavior:'smooth'});else s.scrollTop=s.scrollHeight}

async function onThreadClick(e){
  const sg=e.target.closest('[data-sug]');if(sg&&!busy){if(!canSend())return;el.aiText.value=sg.dataset.sug;onType();if(/photo of my homework/i.test(sg.dataset.sug)){el.aiText.value='';onType();el.aiFile.click();return}send();return}
  const ar=e.target.closest('button.aart');if(ar){const a=artOf(ar.dataset.k,ar.dataset.src);if(a){if(cv.on&&cv.a&&cv.a.src===a.src&&innerWidth>860)closeArt();else openArt(a,{btn:ar})}return}
  const lv=e.target.closest('.aart.live');if(lv){openLive(lv);return}
  const cc=e.target.closest('[data-copycode]');if(cc){copy(cc.closest('.acode').querySelector('code').textContent,cc);return}
  const z=e.target.closest('[data-zoom]');if(z){window.open(z.src,'_blank','noopener');return}
  const b=e.target.closest('[data-act]');if(!b)return;
  const row=b.closest('[data-i]'),m=row&&msgs[+row.dataset.i];
  const act=b.dataset.act;
  if(act==='thought')b.parentElement.classList.toggle('open');
  else if(act==='copy'&&m)copy(plain(m.content),b);
  else if(act==='speak'&&m)speak(m,b);
  else if(act==='regen'&&!busy)regen();
  else if(act==='retry'&&!busy)retry(m);
}
async function copy(t,b){try{await navigator.clipboard.writeText(t);const o=b.innerHTML;b.innerHTML=ico('check')+(b.querySelector('span')?'<span>Copied</span>':'');setTimeout(()=>b.innerHTML=o,1400)}catch(e){toast('Couldn’t copy that.')}}

/* ---------- sending and streaming ---------- */
function send(){
  const text=el.aiText.value.trim();if(!text&&!img)return;if(!canSend())return loadStatus();
  vanish(el.aiText.value);el.aiText.parentElement.classList.add('typed');setTimeout(()=>{if(!el.aiText.value)el.aiText.parentElement.classList.remove('typed')},1300);
  const um={role:'user',content:text,img:img&&img.url};msgs.push(um);
  const payload={action:'send',chat_id:cur?cur.id:null,text,mode,nation:A.nation()};if(mode==='make'&&kind)payload.kind=kind;if(img)payload.image={data:img.data,type:img.type};
  el.aiText.value='';el.aiText.style.height='auto';syncSend();img=null;drawPrev();
  if(msgs.length===1)drawThread();else{retire();el.aiThread.insertAdjacentHTML('beforeend',msgHtml(um,msgs.length-1))}
  stick=true;toBottom(true);
  stream(payload,payload);
}
function retire(){const old=el.aiThread.querySelector('.amsg.last');if(!old)return;old.classList.remove('last');old.querySelector('[data-act="regen"]')?.remove();old.querySelector('.anext')?.remove()}
function regen(){
  if(!cur||!canSend())return;const last=msgs[msgs.length-1];if(!last||last.role!=='assistant')return;
  if(speaking===last){speechSynthesis.cancel();speaking=null}
  msgs.pop();el.aiThread.querySelector('.amsg.last')?.remove();
  const p={action:'send',chat_id:cur.id,regen:true,mode,nation:A.nation()};if(mode==='make'&&kind)p.kind=kind;stream(p,p);
}
function retry(m){
  const i=msgs.indexOf(m);msgs.splice(i,1);el.aiThread.querySelector(`[data-i="${i}"]`)?.remove();
  if(m.saved&&cur)stream({action:'send',chat_id:cur.id,regen:true,mode,nation:A.nation()},null);
  else if(m.resend)stream({...m.resend,chat_id:cur?cur.id:m.resend.chat_id},m.resend);
}
function stop(){if(busy&&busy.ctrl)busy.ctrl.abort()}

async function stream(payload,resend){
  const ctrl=new AbortController(),seq=loadSeq,here=()=>seq===loadSeq;
  const am={role:'assistant',content:'',meta:{}};msgs.push(am);const idx=msgs.length-1;
  el.aiThread.insertAdjacentHTML('beforeend',`<div class="amsg a last" data-i="${idx}"><div class="orb sm think"><i></i><b></b></div><div class="abody"><div class="athink"><span class="ashine">Thinking<span class="secs"></span></span><div class="atick"></div></div><ol class="alivetools" hidden></ol><div class="atext live"></div></div></div>`);
  const row=el.aiThread.lastElementChild,txt=row.querySelector('.atext'),thinkEl=row.querySelector('.athink'),secs=row.querySelector('.secs'),tick=row.querySelector('.atick'),ltools=row.querySelector('.alivetools');
  busy={ctrl};el.ai.classList.add('busy');syncSend();el.ai.classList.add('talking');
  const t0=performance.now(),marks=[];let thought='',lastLen=0,raf=0,gotText=false,saved=false,finished=false;
  /* the reply arrives in bursts; let it out at a steady pace so it reads as if it's being written live.
     got = everything received, am.content = what's on screen. The backlog drains faster when it's long. */
  let got='',drip=0,flush=false,drained=null;
  const tickR=()=>{drip=0;if(!here())return;const back=got.length-am.content.length;
    if(back<=0){if(drained){drained();drained=null}return}
    let end=am.content.length+Math.max(flush?8:2,Math.ceil(back/(flush?4:16)));
    if(end<got.length){const sp=got.slice(end,end+12).search(/\s/);if(sp>=0)end+=sp}
    am.content=got.slice(0,Math.min(end,got.length));if(raf){cancelAnimationFrame(raf);raf=0}paint();drip=requestAnimationFrame(tickR)};
  const pump=()=>{if(reduce||document.hidden){am.content=got;schedule();return}if(!drip)drip=requestAnimationFrame(tickR)};
  const secT=setInterval(()=>{const s=Math.round((performance.now()-t0)/1000);if(s>=2)secs.textContent=` · ${s}s`},500);
  let autoOpened=false;
  const paint=()=>{raf=0;const r=render(am.content,true);txt.innerHTML=r.h;
    const lv=txt.querySelector('.aart.live');
    if(lv&&!autoOpened&&(innerWidth>860||!cv.on)){autoOpened=true;if(innerWidth>860)openLive(lv)}
    else if(lv&&cv.on&&cv.live)openLive(lv);
    else if(!lv&&cv.on&&cv.live){const d=[...txt.querySelectorAll('button.aart')].pop();if(d)openArt(artOf(d.dataset.k,d.dataset.src))}const L=txt.textContent.length;if(L>lastLen){marks.push({pos:lastLen,t:performance.now()});lastLen=L}while(marks.length&&performance.now()-marks[0].t>600)marks.shift();if(!reduce)wrapFresh(txt,marks);if(stick)toBottom(false)};
  const schedule=()=>{if(!raf)raf=requestAnimationFrame(paint)};
  const fail=(msg,canRetry=true)=>{am.err=msg;am.retry=canRetry;am.saved=saved;am.resend=saved?null:resend};
  try{
    const res=await call(payload,ctrl.signal);
    if(!res.ok){const j=await res.json().catch(()=>({}));if(j.code==='no_server'||j.code==='no_vm')loadStatus();
      if(j.code==='limit'||j.code==='not_ready'||j.code==='off'||j.code==='paused'){status=Object.assign(status||{},{left:j.code==='limit'?0:status?.left,ready:j.code!=='not_ready',on:j.code!=='off',paused:j.code==='paused'});drawUse()}
      fail(j.error||'Locker AI couldn’t answer just now.',!['limit','not_ready','off','paused','no_server','no_vm'].includes(j.code)&&res.status!==400);
      if(res.status===404&&cur){chats=chats.filter(c=>c.id!==cur.id);cur=null;drawList()}
    }else{
      saved=true;const rd=res.body.getReader(),dec=new TextDecoder();let buf='';
      for(;;){const {value,done}=await rd.read();if(done)break;buf+=dec.decode(value,{stream:true});let n;
        while((n=buf.indexOf('\n'))>=0){const line=buf.slice(0,n);buf=buf.slice(n+1);if(!line.trim())continue;let ev;try{ev=JSON.parse(line)}catch(e){continue}
          if(!here()&&ev.t!=='meta'&&ev.t!=='done')continue;
          if(ev.t==='meta'){if(!here()){if(ev.chat){chats.unshift({...ev.chat,pinned:false,updated_at:new Date().toISOString()});drawList()}}else if(ev.chat){cur={...ev.chat,pinned:false,updated_at:new Date().toISOString()};chats.unshift(cur);drawHead();drawList()}else if(cur){cur.updated_at=new Date().toISOString();chats=[cur,...chats.filter(c=>c.id!==cur.id)];drawList()}if(status&&ev.left!=null){status.left=ev.left;drawUse()}}
          else if(ev.t==='think'){thought+=ev.d;const lines=thought.trim().split('\n').filter(Boolean);tick.textContent=(lines[lines.length-1]||'').slice(-140)}
          else if(ev.t==='text'){if(!gotText){gotText=true;am.meta.think_ms=performance.now()-t0;thinkEl.remove();row.querySelector('.orb').classList.remove('think')}got+=ev.d;pump()}
          else if(ev.t==='replace'){got=am.content=ev.d;schedule()}
          else if(ev.t==='tool'){ltools.hidden=false;ltools.insertAdjacentHTML('beforeend',`<li class="run"><span class="ashine">${esc(TOOLNAME[ev.n]||'Working')}…</span></li>`);if(stick)toBottom(false)}
          else if(ev.t==='tool_done'){(am.meta.tools=am.meta.tools||[]).push({l:ev.l,ok:ev.ok});const li=ltools.querySelector('li.run:last-of-type');if(li){li.className=ev.ok?'':'bad';li.textContent=ev.l}}
          else if(ev.t==='error'){fail(ev.msg)}
          else if(ev.t==='done'){finished=true;if(ev.id)am.id=ev.id;if(ev.stop==='max_tokens')am.meta.cut=true;if(status&&ev.left!=null){status.left=ev.left;drawUse()}}
        }
      }
    }
  }catch(e){
    if(e.name==='AbortError'){am.meta.stopped=true;if(got.length>am.content.length)am.content=got;got='';if(!am.content.trim())am.content='_Stopped._'}
    else fail(e.code==='auth'?e.message:'Lost connection to Locker AI. Check your internet and try again.');
  }
  clearInterval(secT);
  /* let the last of the reply finish writing out (quickly) before the message settles */
  if(got.length>am.content.length&&here()&&!reduce&&!document.hidden){flush=true;
    await new Promise(r=>{drained=r;pump();setTimeout(r,2500)})}
  if(drip)cancelAnimationFrame(drip);drip=0;if(got.length>am.content.length)am.content=got;
  if(raf)cancelAnimationFrame(raf);
  if(!am.err&&!am.content.trim()&&!finished)fail('Locker AI didn’t answer. Try again.');
  if(!am.err&&!am.content.trim())fail('Locker AI didn’t have an answer for that. Try asking another way.');
  if(thought)am.meta.thought=thought;
  busy=null;el.ai.classList.remove('busy');
  if(!here()){syncSend();return}
  // swap the live row for the finished one (actions, widgets, follow-ups)
  const tmp=document.createElement('div');tmp.innerHTML=msgHtml(am,idx);const fin=tmp.firstElementChild;fin.style.animation='none';
  row.replaceWith(fin);mountWidgets(fin);syncSend();if(fin.querySelector('button.aart'))loadMade();
  if(cv.on&&cv.live){const done=[...fin.querySelectorAll('button.aart')].pop();if(done)openArt(artOf(done.dataset.k,done.dataset.src),{btn:done});else closeArt()}
  if(stick)toBottom(true);
  if(status&&status.left===0&&status.daily!=null)drawThread();
}

/* ---------- quiz widget ---------- */
function mountWidgets(root){
  root.querySelectorAll('.aquiz:not([data-on])').forEach(quiz);
  root.querySelectorAll('.adeck:not([data-on])').forEach(deck);
}
function quiz(w){
  w.dataset.on=1;const d=JSON.parse(w.dataset.json);const qs=d.questions.filter(q=>q&&q.q&&Array.isArray(q.options)&&q.options.length>=2).slice(0,20);
  let i=0,score=0,picked=null;const keys='ABCD';
  const draw=()=>{
    if(i>=qs.length){const pct=Math.round(score/qs.length*100);
      const msg=pct===100?['Perfect score!','You absolutely smashed it.']:pct>=70?['Great work!','You really know this.']:pct>=40?['Good effort!','A bit more practice and you’ve got it.']:['Keep going!','Every mistake is something new learned.'];
      w.innerHTML=`<div class="qhead"><b>${esc(d.title||'Quiz')}</b><small>Done</small></div><div class="qdone"><div class="qring" style="--p:0"><b>${score}/${qs.length}</b></div><h3>${msg[0]}</h3><p>${msg[1]}</p><div class="qfoot"><button class="btn ghost sm" data-q="again">Try again</button>${canSend()?`<button class="btn sm" data-q="harder">Harder round</button>${score<qs.length?'<button class="btn ghost sm" data-q="review">Go over my mistakes</button>':''}`:''}</div></div>`;
      const ring=w.querySelector('.qring');let p=0;const tgt=pct;const step=()=>{p=Math.min(tgt,p+Math.max(1,(tgt-p)*.12));ring.style.setProperty('--p',p);if(p<tgt)requestAnimationFrame(step)};reduce?ring.style.setProperty('--p',tgt):requestAnimationFrame(step);
      if(pct===100)confetti(w);return}
    const q=qs[i];picked=null;
    w.innerHTML=`<div class="qhead"><b>${esc(d.title||'Quiz')}</b><small>${i+1} / ${qs.length}</small></div><div class="qbar"><i style="width:${i/qs.length*100}%"></i></div>
      <div class="qq">${inline(String(q.q))}</div><div class="qopts">${q.options.slice(0,4).map((o,k)=>`<button class="qopt" data-o="${k}"><kbd>${keys[k]}</kbd><span>${inline(String(o))}</span></button>`).join('')}</div><div class="qmore"></div>`;
  };
  w.wrong=[];
  w.addEventListener('click',e=>{
    const o=e.target.closest('[data-o]');
    if(o&&picked==null){const q=qs[i],k=+o.dataset.o,right=+q.answer;picked=k;if(k===right)score++;else w.wrong.push(q.q);
      w.querySelectorAll('.qopt').forEach((b,j)=>{b.disabled=true;if(j===right)b.classList.add('right');else if(j===k)b.classList.add('wrong');else b.classList.add('dim')});
      w.querySelector('.qbar i').style.width=(i+1)/qs.length*100+'%';
      w.querySelector('.qmore').innerHTML=`${q.why?`<div class="qwhy"><b>${k===right?'Correct!':'Not quite.'}</b>${inline(String(q.why))}</div>`:''}<div class="qfoot"><button class="btn sm" data-q="next">${i+1<qs.length?'Next question':'See my score'}</button></div>`;
      w.querySelector('[data-q="next"]').focus({preventScroll:true});return}
    const b=e.target.closest('[data-q]');if(!b)return;
    if(b.dataset.q==='next'){i++;draw()}
    else if(b.dataset.q==='again'){i=0;score=0;w.wrong=[];draw()}
    else if(b.dataset.q==='harder'&&!busy){setMode('quiz');el.aiText.value=`That was fun. Give me a harder round on ${d.title||'the same topic'}.`;onType();send()}
    else if(b.dataset.q==='review'&&!busy){setMode('homework');el.aiText.value=`I got these quiz questions wrong. Can you help me understand them?\n- ${w.wrong.join('\n- ')}`;onType();send()}
  });
  w.addEventListener('keydown',e=>{const k='abcd'.indexOf(e.key.toLowerCase());if(k>=0&&picked==null){const b=w.querySelector(`[data-o="${k}"]`);if(b)b.click()}});
  w.tabIndex=0;draw();
}
function confetti(host){
  if(reduce)return;const c=document.createElement('canvas');c.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none';host.append(c);
  const r=host.getBoundingClientRect(),dpr=devicePixelRatio||1;c.width=r.width*dpr;c.height=r.height*dpr;const x=c.getContext('2d');x.scale(dpr,dpr);
  const cs=getComputedStyle(document.documentElement),cols=['--ai1','--ai2','--ai3','--ai4'].map(v=>cs.getPropertyValue(v).trim()||'#3155f6');
  const ps=Array.from({length:90},()=>({x:r.width/2,y:r.height*.35,vx:(Math.random()-.5)*9,vy:-Math.random()*9-3,s:Math.random()*6+4,a:Math.random()*6,va:(Math.random()-.5)*.3,c:cols[Math.random()*4|0]}));
  let f=0;const t=()=>{x.clearRect(0,0,r.width,r.height);for(const p of ps){p.vy+=.28;p.vx*=.99;p.x+=p.vx;p.y+=p.vy;p.a+=p.va;x.save();x.translate(p.x,p.y);x.rotate(p.a);x.fillStyle=p.c;x.globalAlpha=Math.max(0,1-f/110);x.fillRect(-p.s/2,-p.s/4,p.s,p.s/2);x.restore()}if(++f<110)requestAnimationFrame(t);else c.remove()};requestAnimationFrame(t);
}

/* ---------- flashcards widget ---------- */
function deck(w){
  w.dataset.on=1;const d=JSON.parse(w.dataset.json);let cards=d.cards.filter(c=>c&&c.front&&c.back).slice(0,40),i=0;
  w.innerHTML=`<div class="qhead"><b>${esc(d.title||'Flashcards')}</b><small class="dn"></small></div><div class="dstage"><div class="dcard" role="button" tabindex="0" aria-label="Flip card"><div class="f"></div><div class="b"></div></div></div>
    <div class="dctl"><button class="ib" data-d="prev" aria-label="Previous card">${ico('left')}</button><div class="dots"></div><button class="ib" data-d="next" aria-label="Next card">${ico('right')}</button><button class="ib" data-d="shuf" aria-label="Shuffle">${ico('shuffle')}</button></div>`;
  const card=w.querySelector('.dcard');
  const draw=(dir)=>{const c=cards[i];card.classList.remove('flip');
    card.querySelector('.f').innerHTML=`<small>Card ${i+1}</small>${inline(String(c.front))}<small style="margin-top:6px">Tap to flip</small>`;
    card.querySelector('.b').innerHTML=`<small>Answer</small>${inline(String(c.back))}`;
    w.querySelector('.dn').textContent=`${i+1} / ${cards.length}`;
    const n=Math.min(cards.length,12);w.querySelector('.dots').innerHTML=Array.from({length:n},(_,k)=>`<i class="${Math.round(i/(cards.length-1||1)*(n-1))===k?'on':''}"></i>`).join('');
    if(dir){card.classList.remove('swap','swapb');void card.offsetWidth;card.classList.add(dir>0?'swap':'swapb')}};
  const go=s=>{i=(i+s+cards.length)%cards.length;draw(s)};
  card.onclick=()=>card.classList.toggle('flip');
  card.onkeydown=e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();card.classList.toggle('flip')}else if(e.key==='ArrowRight')go(1);else if(e.key==='ArrowLeft')go(-1)};
  let sx=null;card.addEventListener('touchstart',e=>{sx=e.touches[0].clientX},{passive:true});card.addEventListener('touchend',e=>{if(sx==null)return;const dx=e.changedTouches[0].clientX-sx;sx=null;if(Math.abs(dx)>50){go(dx<0?1:-1)}},{passive:true});
  w.querySelector('.dctl').onclick=e=>{const b=e.target.closest('[data-d]');if(!b)return;if(b.dataset.d==='prev')go(-1);else if(b.dataset.d==='next')go(1);else{for(let k=cards.length-1;k>0;k--){const j=Math.random()*(k+1)|0;[cards[k],cards[j]]=[cards[j],cards[k]]}i=0;draw(1)}};
  draw(0);
}

/* ---------- entry points ---------- */
window.LockerAI={
  render(){
    init();setMode(mode,true);placePill(false);drawHead();
    if(A.user&&A.avatar)$('#aiMe').innerHTML=A.avatar(A.user.id);
    if(!el.aiThread.childElementCount)drawThread();
    loadStatus();loadChats();loadMade();
    if(!matchMedia('(hover:none)').matches)setTimeout(()=>el.aiText.focus({preventScroll:true}),300);
  },
  leave(){if('speechSynthesis' in window&&speaking){speechSynthesis.cancel();speaking=null}closeDrawer();if(el.ai)closeArt()},
};
// app.js may have already opened #ai before this file loaded
if(document.getElementById('v-ai')?.classList.contains('on'))window.LockerAI.render();
})();
