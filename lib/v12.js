'use strict';
const { cleanProxy } = require('./proxy');
// ---- v1.2.0 pure helpers (unit-tested, no Electron) ----
function tokenValue(a){
  const q=a&&a.quota;
  if(!q||!q.found) return null;
  if(q.percentRemaining!=null) return q.percentRemaining;
  const m=String(q.remainingText||'').replace(/,/g,'').match(/([\d.]+)\s*([KM])?/i);
  if(!m) return null;
  let v=parseFloat(m[1]); if(/k/i.test(m[2]||''))v*=1e3; if(/m/i.test(m[2]||''))v*=1e6;
  return isFinite(v)?v:null;
}
const SORT_MODES=['name','tokens-high','tokens-low','recent','group'];
function sortAccounts(list, mode){
  const arr=(list||[]).slice();
  const byName=(x,y)=>String(x.name||'').localeCompare(String(y.name||''));
  arr.sort((x,y)=>{
    const pin=(y.pinned?1:0)-(x.pinned?1:0); if(pin) return pin; // pinned always on top
    if(mode==='tokens-high'||mode==='tokens-low'){
      const vx=tokenValue(x), vy=tokenValue(y);
      if(vx==null&&vy==null) return byName(x,y);
      if(vx==null) return 1; if(vy==null) return -1; // unknown tokens last
      return (mode==='tokens-high'?vy-vx:vx-vy)||byName(x,y);
    }
    if(mode==='recent') return String(y.lastOpenedAt||'').localeCompare(String(x.lastOpenedAt||''))||byName(x,y);
    if(mode==='group') return String(x.group||'Ungrouped').localeCompare(String(y.group||'Ungrouped'))||byName(x,y);
    return byName(x,y);
  });
  return arr;
}
function cleanNote(n){ return String(n||'').trim().slice(0,500); }
// Token history: only real measured percents, never invented.
function appendHistory(history, quota, atIso){
  const list=Array.isArray(history)?history.slice():[];
  if(!quota||!quota.found||quota.percentRemaining==null) return list;
  const at=atIso||new Date().toISOString();
  const last=list[list.length-1];
  if(last&&last.percent===quota.percentRemaining&&(new Date(at)-new Date(last.at))<60000) return list;
  list.push({at,percent:Math.max(0,Math.min(100,Math.round(quota.percentRemaining))),label:quota.label||''});
  return list.slice(-500);
}
// Daily usage = sum of percent drops per day (resets/increases ignored).
function dailyUsage(history){
  const byDay={}; const list=(history||[]).slice().sort((a,b)=>String(a.at).localeCompare(String(b.at)));
  for(let i=1;i<list.length;i++){
    const drop=list[i-1].percent-list[i].percent;
    if(drop>0){ const day=String(list[i].at).slice(0,10); byDay[day]=(byDay[day]||0)+drop; }
  }
  return Object.keys(byDay).sort().map(day=>({day,usedPercent:byDay[day]}));
}
function historyPoints(history,w,h,pad){
  const list=(history||[]).filter(p=>p&&p.percent!=null);
  if(!list.length) return '';
  pad=pad==null?6:pad;
  if(list.length===1) return pad+','+(h-pad-(list[0].percent/100)*(h-2*pad));
  return list.map((p,i)=>Math.round(pad+i*(w-2*pad)/(list.length-1))+','+Math.round(h-pad-(p.percent/100)*(h-2*pad))).join(' ');
}
function cleanWindowBounds(b){
  if(!b||typeof b!=='object') return null;
  const n=v=>{const x=Math.round(Number(v));return isFinite(x)?x:null;};
  const width=n(b.width),height=n(b.height);
  if(!width||!height||width<400||height<300||width>10000||height>10000) return null;
  const x=n(b.x),y=n(b.y);
  return {width,height,x:(x!=null&&x>-10000&&x<10000)?x:undefined,y:(y!=null&&y>-10000&&y<10000)?y:undefined,maximized:!!b.maximized};
}
// Bulk proxy list: host:port | host:port:user:pass | type://user:pass@host:port | user:pass@host:port
function parseProxyLine(line){
  let s=String(line||'').trim(); if(!s||s.startsWith('#')) return null;
  let type='http';
  const tm=s.match(/^(https?|socks5|socks4):\/\//i);
  if(tm){ type=tm[1].toLowerCase(); s=s.slice(tm[0].length); }
  let username='',password='';
  if(s.includes('@')){
    const at=s.lastIndexOf('@'); const cred=s.slice(0,at); s=s.slice(at+1);
    const ci=cred.indexOf(':'); username=decodeURIComponent(ci<0?cred:cred.slice(0,ci));
    password=ci<0?'':decodeURIComponent(cred.slice(ci+1));
  }
  const parts=s.split(':');
  if(parts.length===4&&!username){ username=parts[2]; password=parts[3]; }
  else if(parts.length!==2) throw new Error('Bad format: '+line);
  return cleanProxy({type,host:parts[0],port:parts[1],username,password});
}
function parseProxyList(text){
  const proxies=[],errors=[];
  String(text||'').split(/\r?\n/).forEach((line,i)=>{
    if(!line.trim()||line.trim().startsWith('#')) return;
    try{ const p=parseProxyLine(line); if(p)proxies.push(p); else errors.push('Line '+(i+1)+': empty'); }
    catch(e){ errors.push('Line '+(i+1)+': '+e.message); }
  });
  return {proxies,errors};
}
// mode: 'empty' = only accounts without proxy; 'all' = every account. Round-robin.
function assignProxies(accounts,proxies,mode){
  const list=(accounts||[]).map(a=>({...a}));
  if(!proxies||!proxies.length) return {accounts:list,assigned:0};
  let i=0,assigned=0;
  for(const a of list){
    if(mode!=='all'&&a.proxy) continue;
    a.proxy=proxies[i%proxies.length]; i++; assigned++;
  }
  return {accounts:list,assigned};
}
function healthSummary(checks){
  const list=checks||[];
  const ok=list.filter(c=>c.status==='ok').length;
  const warn=list.filter(c=>c.status==='warn').length;
  const bad=list.filter(c=>c.status==='bad').length;
  return {ok,warn,bad,total:list.length,
    overall: bad?'bad':warn?'warn':'ok',
    label: bad?'Needs attention':warn?'Mostly OK':'All good'};
}
function compareVersions(a,b){
  const pa=String(a||'0').split('.').map(x=>parseInt(x,10)||0);
  const pb=String(b||'0').split('.').map(x=>parseInt(x,10)||0);
  for(let i=0;i<Math.max(pa.length,pb.length);i++){
    if((pa[i]||0)!==(pb[i]||0)) return (pa[i]||0)<(pb[i]||0)?-1:1;
  }
  return 0;
}
function parseUpdateManifest(data,currentVersion){
  if(!data||typeof data!=='object'||!data.version) throw new Error('Update file has no version');
  const latest=String(data.version).replace(/^v/i,'').trim();
  if(!/^\d+(\.\d+){0,3}$/.test(latest)) throw new Error('Update version is invalid');
  return {latestVersion:latest,currentVersion:String(currentVersion),
    updateAvailable:compareVersions(currentVersion,latest)<0,
    url:/^https?:\/\//i.test(String(data.url||''))?String(data.url):'',
    notes:String(data.notes||'').slice(0,500)};
}
const REFRESH_CHOICES=[0,10,20,60];
function cleanRefreshSeconds(v){ const n=Number(v); return REFRESH_CHOICES.includes(n)?n:20; }
module.exports={tokenValue,SORT_MODES,sortAccounts,cleanNote,appendHistory,dailyUsage,historyPoints,
  cleanWindowBounds,parseProxyLine,parseProxyList,assignProxies,healthSummary,
  compareVersions,parseUpdateManifest,REFRESH_CHOICES,cleanRefreshSeconds};
