'use strict';
const crypto = require('crypto');
// ---- v1.3.0 pure helpers (unit-tested, no Electron) ----
function cloneName(name, existing){
  const base = String(name||'Account').trim().slice(0,50) || 'Account';
  const names = new Set((existing||[]).map(a=>String(a.name||'').toLowerCase()));
  let cand = base + ' Copy', i = 2;
  while(names.has(cand.toLowerCase())) cand = base + ' Copy ' + (i++);
  return cand.slice(0,60);
}
// Bulk add: one per line "Name" or "Name | Group" or "Name, Group"
function parseBulkAccounts(text){
  const items=[], errors=[];
  String(text||'').split(/\r?\n/).forEach((line,i)=>{
    const s=line.trim(); if(!s||s.startsWith('#')) return;
    const parts=s.split(/[|,]/).map(x=>x.trim());
    const name=(parts[0]||'').slice(0,60);
    if(!name){ errors.push('Line '+(i+1)+': name is empty'); return; }
    items.push({ name, group:(parts[1]||'').slice(0,40)||undefined, note:(parts[2]||'').slice(0,500)||undefined });
  });
  return { items: items.slice(0,200), errors };
}
function cleanTag(t){ return String(t||'').trim().slice(0,24); }
function relativeTime(iso, nowMs){
  if(!iso) return 'Never opened';
  const diff = (nowMs||Date.now()) - new Date(iso).getTime();
  if(!isFinite(diff)) return 'Never opened';
  if(diff < 60000) return 'Just now';
  const m=Math.floor(diff/60000); if(m<60) return m+'m ago';
  const h=Math.floor(m/60); if(h<24) return h+'h ago';
  const d=Math.floor(h/24); if(d<30) return d+'d ago';
  return Math.floor(d/30)+'mo ago';
}
// Total tokens: only real known values. Percent accounts summed as % points;
// absolute-token accounts summed separately. Unknown counted, never invented.
function totalTokens(list){
  let percentTotal=0, percentCount=0, tokenTotal=0, tokenCount=0, unknown=0, low=0;
  for(const a of list||[]){
    const q=a&&a.quota;
    if(!q||!q.found){ unknown++; continue; }
    if(q.percentRemaining!=null){ percentTotal+=q.percentRemaining; percentCount++; if(q.percentRemaining<=20) low++; }
    const m=String(q.remainingText||'').replace(/,/g,'').match(/^([\d.]+)\s*([KM])?$/i);
    if(m && q.percentRemaining==null){ let v=parseFloat(m[1]); if(/k/i.test(m[2]||''))v*=1e3; if(/m/i.test(m[2]||''))v*=1e6; if(isFinite(v)){tokenTotal+=v;tokenCount++;} }
  }
  const parts=[];
  if(percentCount) parts.push(Math.round(percentTotal)+'% total ('+percentCount+' acct)');
  if(tokenCount) parts.push((tokenTotal>=1000?Math.round(tokenTotal/100)/10+'K':Math.round(tokenTotal))+' tokens');
  return { label: parts.length?parts.join(' + '):'Check in Muse', percentTotal:Math.round(percentTotal),
    percentCount, tokenTotal:Math.round(tokenTotal), tokenCount, unknown, low };
}
function isLowAccount(a, threshold){
  const q=a&&a.quota; const t=threshold==null?20:threshold;
  return !!(q&&q.found&&q.percentRemaining!=null&&q.percentRemaining<=t);
}
function countryFlag(code){
  const c=String(code||'').trim().toUpperCase();
  if(!/^[A-Z]{2}$/.test(c)) return '🌐';
  return String.fromCodePoint(...[...c].map(ch=>0x1F1E6+ch.charCodeAt(0)-65));
}
function cleanCountry(v){
  if(!v||typeof v!=='object') return null;
  const code=String(v.code||'').trim().toUpperCase().slice(0,2);
  const name=String(v.name||'').trim().slice(0,60);
  if(!/^[A-Z]{2}$/.test(code)&&!name) return null;
  return { code:/^[A-Z]{2}$/.test(code)?code:'', name };
}
function speedLabel(ms){
  const n=Number(ms); if(!isFinite(n)||n<0) return '';
  return n<1000 ? Math.round(n)+'ms' : (Math.round(n/100)/10)+'s';
}
function appendOpenHistory(history, atIso){
  const list=Array.isArray(history)?history.slice():[];
  list.push(atIso||new Date().toISOString());
  return list.slice(-100);
}
function cleanTemplates(list){
  if(!Array.isArray(list)) return [];
  return list.filter(t=>t&&String(t.text||'').trim()).slice(0,50).map(t=>({
    id:String(t.id||crypto.randomUUID()), name:String(t.name||'Template').trim().slice(0,40)||'Template',
    text:String(t.text).slice(0,4000) }));
}
function cleanSchedule(s){
  if(!s||typeof s!=='object') return null;
  const message=String(s.message||'').trim().slice(0,4000);
  const at=new Date(s.at).getTime();
  if(!message||!isFinite(at)) return null;
  return { id:String(s.id||crypto.randomUUID()), message, at:new Date(at).toISOString(),
    group:String(s.group||'').slice(0,40), pressEnter:s.pressEnter!==false,
    done:!!s.done, doneAt:s.doneAt||null, result:String(s.result||'').slice(0,200) };
}
function dueSchedules(list, nowMs){
  const now=nowMs||Date.now();
  return (list||[]).map(cleanSchedule).filter(s=>s&&!s.done&&new Date(s.at).getTime()<=now);
}
// PIN: salted SHA-256, PIN itself never stored.
function hashPin(pin, salt){
  const s=salt||crypto.randomBytes(16).toString('hex');
  const hash=crypto.createHash('sha256').update(s+':'+String(pin||'')).digest('hex');
  return { salt:s, hash };
}
function verifyPin(pin, rec){
  if(!rec||!rec.salt||!rec.hash||!String(pin||'')) return false;
  const h=hashPin(pin, rec.salt).hash;
  try{ return crypto.timingSafeEqual(Buffer.from(h), Buffer.from(rec.hash)); }catch{ return false; }
}
function validPin(pin){ return /^\d{4,8}$/.test(String(pin||'')); }
// Tile bounds for n windows inside a work area.
function tileBounds(n, area){
  const count=Math.max(1,Math.min(12,Math.floor(n)||1));
  const cols=Math.ceil(Math.sqrt(count)), rows=Math.ceil(count/cols);
  const w=Math.floor(area.width/cols), h=Math.floor(area.height/rows);
  return Array.from({length:count},(_,i)=>({
    x:area.x+(i%cols)*w, y:area.y+Math.floor(i/cols)*h, width:w, height:h }));
}
function csvCell(v){
  let s=String(v==null?'':v);
  if(/^[=+\-@]/.test(s)) s="'"+s; // spreadsheet formula guard
  return /[",\n]/.test(s) ? '"'+s.replace(/"/g,'""')+'"' : s;
}
function accountsCsv(list){
  const head=['Name','Group','Tag','Note','URL','Login','Tokens','Proxy','Proxy Country','Proxy Speed','Last Opened','Pinned','Auto Open'];
  const rows=(list||[]).map(a=>[
    a.name, a.group||'Ungrouped', a.tag||'', a.note||'', a.url,
    a.login?a.login.label:'', a.quota&&a.quota.found?a.quota.label:'Check in Muse',
    a.proxy?a.proxy.type+'://'+a.proxy.host+':'+a.proxy.port:'Direct',
    a.proxyCountry?(a.proxyCountry.name||a.proxyCountry.code):'',
    a.proxySpeedMs!=null?speedLabel(a.proxySpeedMs):'',
    a.lastOpenedAt||'', a.pinned?'Yes':'No', a.autoOpen?'Yes':'No'].map(csvCell).join(','));
  return [head.join(',')].concat(rows).join('\r\n')+'\r\n';
}
const ACCENTS={ gold:['#f5c542','#2dd4bf'], teal:['#2dd4bf','#38bdf8'], purple:['#a78bfa','#e879f9'],
  pink:['#fb7185','#f97316'], blue:['#38bdf8','#818cf8'], green:['#4ade80','#2dd4bf'] };
function cleanAccent(a){ return ACCENTS[a]?a:'gold'; }
function cleanFontSize(v){ const n=Math.round(Number(v)); return isFinite(n)?Math.max(12,Math.min(18,n)):14; }
module.exports={cloneName,parseBulkAccounts,cleanTag,relativeTime,totalTokens,isLowAccount,
  countryFlag,cleanCountry,speedLabel,appendOpenHistory,cleanTemplates,cleanSchedule,
  dueSchedules,hashPin,verifyPin,validPin,tileBounds,csvCell,accountsCsv,ACCENTS,cleanAccent,cleanFontSize};
