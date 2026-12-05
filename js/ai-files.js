/* Locker AI · files. Turns the documents and spreadsheets Locker AI writes into real files:
   Word (.docx), Excel (.xlsx), CSV, Markdown and print-to-PDF. Everything is built in the browser,
   no libraries: a .docx or .xlsx is just a zip of small XML files. */
(()=>{
'use strict';
const enc=new TextEncoder();
const x=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');

/* ---------- zip (stored, no compression: tiny files, and every app opens them) ---------- */
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc32=b=>{let c=~0;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^(c>>>8);return ~c>>>0};
function zip(files){
  const parts=[],cent=[];let off=0;
  const d=new Date(),time=(d.getHours()<<11)|(d.getMinutes()<<5)|(d.getSeconds()>>1),date=((d.getFullYear()-1980)<<9)|((d.getMonth()+1)<<5)|d.getDate();
  for(const [name,text] of files){
    const nb=enc.encode(name),data=enc.encode(text),crc=crc32(data);
    const h=new DataView(new ArrayBuffer(30));
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(8,0,true);h.setUint16(10,time,true);h.setUint16(12,date,true);
    h.setUint32(14,crc,true);h.setUint32(18,data.length,true);h.setUint32(22,data.length,true);h.setUint16(26,nb.length,true);h.setUint16(28,0,true);
    parts.push(new Uint8Array(h.buffer),nb,data);
    const c=new DataView(new ArrayBuffer(46));
    c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(10,0,true);c.setUint16(12,time,true);c.setUint16(14,date,true);
    c.setUint32(16,crc,true);c.setUint32(20,data.length,true);c.setUint32(24,data.length,true);c.setUint16(28,nb.length,true);c.setUint32(42,off,true);
    cent.push(new Uint8Array(c.buffer),nb);
    off+=30+nb.length+data.length;
  }
  const size=cent.reduce((a,b)=>a+b.length,0),e=new DataView(new ArrayBuffer(22));
  e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,size,true);e.setUint32(16,off,true);
  return new Blob([...parts,...cent,new Uint8Array(e.buffer)]);
}

/* ---------- markdown → simple blocks (shared by Word, PDF and plain text) ---------- */
function mdBlocks(src){
  const L=src.replace(/\r/g,'').split('\n'),out=[];let i=0;
  const isTable=k=>/^\s*\|.*\|\s*$/.test(L[k]||'')&&/^\s*\|?\s*:?-{2,}/.test(L[k+1]||'');
  while(i<L.length){
    const l=L[i];let m;
    if(!l.trim()){i++;continue}
    if((m=l.match(/^(#{1,4})\s+(.*)/))){out.push({t:'h',n:m[1].length,s:m[2]});i++;continue}
    if(/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(l)){out.push({t:'hr'});i++;continue}
    if(isTable(i)){const row=r=>r.trim().replace(/^\||\|$/g,'').split('|').map(c=>c.trim());const rows=[row(L[i])];i+=2;while(i<L.length&&/^\s*\|/.test(L[i]))rows.push(row(L[i++]));out.push({t:'table',rows});continue}
    if(/^>\s?/.test(l)){const q=[];while(i<L.length&&/^>\s?/.test(L[i]))q.push(L[i++].replace(/^>\s?/,''));out.push({t:'q',s:q.join(' ')});continue}
    if((m=l.match(/^\s*([-*+]|\d+[.)])\s+(.*)/))){const ord=/\d/.test(m[1]);let n=ord?parseInt(m[1],10):0;
      while(i<L.length&&(m=L[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)/))){out.push({t:'li',ord,n:ord?n++:0,deep:m[1].length>=2,s:m[3]});i++}continue}
    const p=[];while(i<L.length&&L[i].trim()&&!/^(#{1,4}\s|>|\s*([-*+]|\d+[.)])\s+)/.test(L[i])&&!isTable(i))p.push(L[i++].trim());
    if(!p.length)p.push(L[i++].trim());
    out.push({t:'p',s:p.join(' ')});
  }
  return out;
}
/* inline markdown → runs of {s,b,i} */
function runs(s){
  const out=[];const re=/(\*\*|__)(.+?)\1|(\*|_)([^*_\s][^*_]*?)\3|`([^`]+)`|\[([^\]]+)\]\([^)]+\)/g;let last=0,m;
  while((m=re.exec(s))){if(m.index>last)out.push({s:s.slice(last,m.index)});
    if(m[2]!=null)out.push(...runs(m[2]).map(r=>({...r,b:true})));else if(m[4]!=null)out.push(...runs(m[4]).map(r=>({...r,i:true})));else if(m[5]!=null)out.push({s:m[5],code:true});else out.push({s:m[6]});
    last=re.lastIndex}
  if(last<s.length)out.push({s:s.slice(last)});
  return out;
}
const plainInline=s=>runs(s).map(r=>r.s).join('');
const docTitle=src=>{const m=src.match(/^\s*#\s+(.+)/m);return m?plainInline(m[1]).trim():'Document'};
function docText(src){
  return mdBlocks(src).map(b=>b.t==='h'||b.t==='p'?plainInline(b.s):b.t==='q'?'“'+plainInline(b.s)+'”':b.t==='li'?(b.deep?'    ':'')+(b.ord?b.n+'. ':'• ')+plainInline(b.s):b.t==='table'?b.rows.map(r=>r.map(plainInline).join('\t')).join('\n'):'').join('\n\n').trim();
}
const words=src=>(docText(src).match(/[A-Za-z0-9’'-]+/g)||[]).length;

/* ---------- Word ---------- */
function docx(src){
  const R=(r,extra='')=>{const p=(r.b?'<w:b/>':'')+(r.i?'<w:i/>':'')+(r.code?'<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>':'')+extra;return `<w:r>${p?`<w:rPr>${p}</w:rPr>`:''}<w:t xml:space="preserve">${x(r.s)}</w:t></w:r>`};
  const P=(s,style,ppr='',rp='')=>`<w:p><w:pPr>${style?`<w:pStyle w:val="${style}"/>`:''}${ppr}</w:pPr>${runs(s).map(r=>R(r,rp)).join('')}</w:p>`;
  let first=true,body='';
  for(const b of mdBlocks(src)){
    if(b.t==='h'){body+=P(b.s,first&&b.n===1?'Title':'Heading'+Math.min(3,b.n));}
    else if(b.t==='p')body+=P(b.s,'');
    else if(b.t==='q')body+=P(b.s,'Quote');
    else if(b.t==='li')body+=`<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:ind w:left="${b.deep?1080:720}" w:hanging="360"/></w:pPr>${R({s:(b.ord?b.n+'.':'•')+'\t'})}${runs(b.s).map(r=>R(r)).join('')}</w:p>`;
    else if(b.t==='hr')body+='<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="BBBBBB"/></w:pBdr></w:pPr></w:p>';
    else if(b.t==='table'){const n=Math.max(...b.rows.map(r=>r.length));
      body+=`<w:tbl><w:tblPr><w:tblStyle w:val="Grid"/><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top','left','bottom','right','insideH','insideV'].map(s=>`<w:${s} w:val="single" w:sz="4" w:color="BFBFBF"/>`).join('')}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${'<w:gridCol/>'.repeat(n)}</w:tblGrid>`+
        b.rows.map((r,ri)=>`<w:tr>${Array.from({length:n},(_,ci)=>`<w:tc><w:tcPr>${ri===0?'<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>':''}</w:tcPr>${P(r[ci]||'','',  '<w:spacing w:before="40" w:after="40"/>',ri===0?'<w:b/>':'')}</w:tc>`).join('')}</w:tr>`).join('')+'</w:tbl>'+P('','');}
    first=false;
  }
  const W='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const doc=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const st=(id,name,ppr,rpr,type='paragraph')=>`<w:style w:type="${type}" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
  const styles=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="23"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
${st('Title','Title','<w:spacing w:after="240"/>','<w:sz w:val="52"/><w:b/>')}
${st('Heading1','heading 1','<w:keepNext/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/>','<w:sz w:val="34"/><w:b/>')}
${st('Heading2','heading 2','<w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="1"/>','<w:sz w:val="28"/><w:b/>')}
${st('Heading3','heading 3','<w:keepNext/><w:spacing w:before="220" w:after="80"/><w:outlineLvl w:val="2"/>','<w:sz w:val="24"/><w:b/>')}
${st('Quote','Quote','<w:ind w:left="567"/><w:pBdr><w:left w:val="single" w:sz="12" w:space="10" w:color="222222"/></w:pBdr>','<w:i/>')}
${st('ListParagraph','List Paragraph','<w:spacing w:after="80"/><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs>','')}
<w:style w:type="table" w:styleId="Grid"><w:name w:val="Table Grid"/></w:style></w:styles>`;
  return zip([
    ['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'],
    ['_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ['word/_rels/document.xml.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['word/document.xml',doc],['word/styles.xml',styles],
  ]);
}

/* ---------- spreadsheets ---------- */
/* accepts {title, sheets:[{name, rows:[[...]]}]} or {title, rows} or {title, columns, rows} */
function sheetData(d){
  if(!d||typeof d!=='object')return null;
  let sheets=Array.isArray(d.sheets)?d.sheets:[{name:d.name||'Sheet 1',columns:d.columns,rows:d.rows}];
  sheets=sheets.map((s,i)=>{let rows=Array.isArray(s&&s.rows)?s.rows.filter(Array.isArray):[];if(Array.isArray(s.columns)&&s.columns.length)rows=[s.columns,...rows];
    return {name:String(s.name||`Sheet ${i+1}`).slice(0,31).replace(/[\\/?*[\]:]/g,' '),rows:rows.slice(0,2000).map(r=>r.slice(0,60).map(v=>v==null?'':typeof v==='number'||typeof v==='boolean'?v:String(v)))}}).filter(s=>s.rows.length);
  return sheets.length?{title:String(d.title||'Spreadsheet'),sheets}:null;
}
const colName=n=>{let s='';n++;while(n>0){const m=(n-1)%26;s=String.fromCharCode(65+m)+s;n=(n-m-1)/26|0}return s};
const colNum=s=>{let n=0;for(const c of s.toUpperCase())n=n*26+c.charCodeAt(0)-64;return n-1};
const isNum=v=>typeof v==='number'||(typeof v==='string'&&/^-?\d+(\.\d+)?$/.test(v.trim()));
/* a tiny formula engine for what a revision timetable or budget needs: + - * / ( ), cell refs, SUM AVERAGE MIN MAX COUNT ROUND */
function evaluator(rows){
  const memo=new Map(),busy=new Set();
  const cell=(c,r)=>{const k=c+','+r;if(memo.has(k))return memo.get(k);if(busy.has(k))return NaN;busy.add(k);
    const v=(rows[r]||[])[c];let out;
    if(typeof v==='string'&&v.startsWith('='))out=calc(v.slice(1));else if(isNum(v))out=+v;else out=v==null||v===''?0:v;
    busy.delete(k);memo.set(k,out);return out};
  const range=(a,b)=>{const [c1,r1]=ref(a),[c2,r2]=ref(b),o=[];for(let r=Math.min(r1,r2);r<=Math.max(r1,r2);r++)for(let c=Math.min(c1,c2);c<=Math.max(c1,c2);c++)o.push(cell(c,r));return o};
  const ref=s=>{const m=s.match(/^\$?([A-Z]+)\$?(\d+)$/i);return [colNum(m[1]),+m[2]-1]};
  const F={SUM:a=>a.reduce((s,v)=>s+(typeof v==='number'?v:0),0),AVERAGE:a=>{const n=a.filter(v=>typeof v==='number');return n.length?F.SUM(n)/n.length:0},
    MIN:a=>Math.min(...a.filter(v=>typeof v==='number')),MAX:a=>Math.max(...a.filter(v=>typeof v==='number')),COUNT:a=>a.filter(v=>typeof v==='number').length,COUNTA:a=>a.filter(v=>v!==''&&v!==0).length};
  function calc(f){
    try{
      const t=f.replace(/\s+/g,'');let i=0;
      const peek=()=>t[i],eat=c=>{if(t[i]===c){i++;return true}return false};
      const args=()=>{const a=[];if(eat(')'))return a;do{const m=t.slice(i).match(/^(\$?[A-Z]+\$?\d+):(\$?[A-Z]+\$?\d+)/i);if(m){i+=m[0].length;a.push(...range(m[1],m[2]))}else a.push(expr())}while(eat(','));if(!eat(')'))throw 0;return a};
      const atom=()=>{if(eat('(')){const v=expr();if(!eat(')'))throw 0;return v}if(eat('-'))return -atom();
        let m=t.slice(i).match(/^\d+(\.\d+)?/);if(m){i+=m[0].length;return +m[0]}
        m=t.slice(i).match(/^([A-Z]+)\(/i);if(m){i+=m[0].length;const fn=m[1].toUpperCase();const a=args();if(fn==='ROUND')return Math.round(a[0]*10**(a[1]||0))/10**(a[1]||0);if(!F[fn])throw 0;return F[fn](a)}
        m=t.slice(i).match(/^\$?[A-Z]+\$?\d+/i);if(m){i+=m[0].length;const v=cell(...ref(m[0]));return typeof v==='number'?v:0}throw 0};
      const term=()=>{let v=atom();for(;;){if(eat('*'))v*=atom();else if(eat('/'))v/=atom();else return v}};
      const expr=()=>{let v=term();for(;;){if(eat('+'))v+=term();else if(eat('-'))v-=term();else return v}};
      const v=expr();if(i<t.length)throw 0;return Number.isFinite(v)?Math.round(v*1e6)/1e6:NaN;
    }catch(e){return NaN}
  }
  return (c,r)=>cell(c,r);
}
function xlsx(d){
  const shXml=s=>{const w=Math.max(...s.rows.map(r=>r.length));
    const widths=Array.from({length:w},(_,c)=>Math.min(48,Math.max(8,...s.rows.map(r=>String(r[c]??'').length+2))));
    const rows=s.rows.map((r,ri)=>`<row r="${ri+1}">${r.map((v,ci)=>{const ref=colName(ci)+(ri+1),st=ri===0?' s="1"':'';
      if(typeof v==='string'&&v.startsWith('='))return `<c r="${ref}"${st}><f>${x(v.slice(1))}</f></c>`;
      if(isNum(v)&&v!=='')return `<c r="${ref}"${st}><v>${+v}</v></c>`;
      if(typeof v==='boolean')return `<c r="${ref}" t="b"${st}><v>${v?1:0}</v></c>`;
      if(v==='')return '';
      return `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${x(v)}</t></is></c>`}).join('')}</row>`).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((wd,i)=>`<col min="${i+1}" max="${i+1}" width="${wd}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData></worksheet>`};
  const files=[
    ['[Content_Types].xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${d.sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${d.sheets.map((s,i)=>`<sheet name="${x(s.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ['xl/_rels/workbook.xml.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${d.sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${d.sheets.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ...d.sheets.map((s,i)=>[`xl/worksheets/sheet${i+1}.xml`,shXml(s)]),
  ];
  return zip(files);
}
function csv(s,ev){
  return s.rows.map((r,ri)=>r.map((v,ci)=>{let o=typeof v==='string'&&v.startsWith('=')&&ev?ev(ci,ri):v;if(typeof o==='number'&&!Number.isFinite(o))o='';o=String(o??'');return /[",\n]/.test(o)?'"'+o.replace(/"/g,'""')+'"':o}).join(',')).join('\r\n');
}

/* ---------- saving ---------- */
const safeName=t=>(String(t||'Locker').replace(/[\\/:*?"<>|\u0000-\u001f]+/g,' ').replace(/\s+/g,' ').trim().slice(0,80)||'Locker');
function save(blob,name){
  const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.rel='noopener';document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(u),4000);
}
/* print-to-PDF: a clean page in a hidden frame, printed with the browser's "Save as PDF" */
function printHtml(title,html){
  const f=document.createElement('iframe');f.setAttribute('aria-hidden','true');f.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.append(f);
  const d=f.contentDocument;
  d.open();d.write(`<!doctype html><html><head><meta charset="utf-8"><title>${x(title)}</title><style>
@page{size:A4;margin:22mm 20mm}
body{font:11.5pt/1.6 Georgia,"Times New Roman",serif;color:#111;margin:0}
h1{font:600 24pt/1.15 Georgia,serif;margin:0 0 14pt}h2{font:600 14pt/1.3 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;margin:18pt 0 6pt}h3,h4{font:600 12pt/1.3 -apple-system,Segoe UI,Helvetica,Arial,sans-serif;margin:14pt 0 4pt}
p{margin:0 0 9pt}blockquote{margin:10pt 0;padding-left:12pt;border-left:2pt solid #111;font-style:italic}ul,ol{margin:0 0 9pt;padding-left:18pt}li{margin:0 0 3pt}
table{border-collapse:collapse;width:100%;margin:6pt 0 12pt;font:9.5pt/1.35 -apple-system,Segoe UI,Helvetica,Arial,sans-serif}th,td{border:.6pt solid #bbb;padding:4pt 6pt;text-align:left;vertical-align:top}th{background:#f2f2f2}td.n{text-align:right}
hr{border:0;border-top:.6pt solid #bbb;margin:12pt 0}.tbl{overflow:visible}
</style></head><body>${html}</body></html>`);d.close();
  const go=()=>{try{f.contentWindow.focus();f.contentWindow.print()}catch(e){}setTimeout(()=>f.remove(),60000)};
  if(d.readyState==='complete')setTimeout(go,60);else f.onload=()=>setTimeout(go,60);
}

window.LockerFiles={zip,mdBlocks,docTitle,docText,words,docx,sheetData,evaluator,colName,isNum,xlsx,csv,save,safeName,printHtml};
})();
