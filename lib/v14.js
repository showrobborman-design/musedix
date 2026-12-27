'use strict';
const crypto=require('crypto');
// ---- v1.4.0 pure helpers (unit-tested, no Electron) ----
// 1) Token-low auto-suggest: best OTHER account (logged in, known quota,
//    above threshold; highest tokens, open window preferred). Never invents.
function suggestAlternative(accounts, lowId, threshold){
  const t=threshold==null?20:threshold;
  const cands=(accounts||[]).filter(a=>a&&a.id!==lowId&&a.quota&&a.quota.found
    &&a.quota.percentRemaining!=null&&a.quota.percentRemaining>t
    &&a.login&&a.login.state==='in');
  if(!cands.length) return null;
  cands.sort((x,y)=>((y.isOpen?1:0)-(x.isOpen?1:0))
    ||(y.quota.percentRemaining-x.quota.percentRemaining)
    ||String(x.name||'').localeCompare(String(y.name||'')));
  const b=cands[0];
  return { id:b.id, name:b.name, percentRemaining:b.quota.percentRemaining,
    label:b.quota.label||(b.quota.percentRemaining+'% quota left'), isOpen:!!b.isOpen,
    reason:(b.isOpen?'Already open · ':'')+'Logged in · '+b.quota.percentRemaining+'% tokens left' };
}
function lowAccounts(accounts, threshold){
  const t=threshold==null?20:threshold;
  return (accounts||[]).filter(a=>a&&a.quota&&a.quota.found
    &&a.quota.percentRemaining!=null&&a.quota.percentRemaining<=t);
}
// 2) Daily auto login check scheduling
const LOGIN_CHECK_HOURS=[6,12,24,48];
function cleanLoginCheckHours(v){ const n=Number(v); return LOGIN_CHECK_HOURS.includes(n)?n:24; }
function loginCheckDue(lastAt, nowMs, hours){
  const h=cleanLoginCheckHours(hours);
  if(!lastAt) return true;
  const last=new Date(lastAt).getTime();
  if(!isFinite(last)) return true;
  return (nowMs==null?Date.now():nowMs)-last >= h*3600000;
}
function loginCheckSummary(results){
  const list=results||[];
  const inn=list.filter(r=>r&&r.state==='in').length;
  const out=list.filter(r=>r&&r.state==='out').length;
  const locked=list.filter(r=>r&&r.state==='locked').length;
  const verify=list.filter(r=>r&&r.state==='verify').length;
  const checking=list.length-inn-out-locked-verify;
  return { total:list.length, in:inn, out, locked, verify, checking,
    label:list.length?inn+' logged in'+(out?', '+out+' NOT logged in':'')+(locked?', '+locked+' LOCKED':'')+(verify?', '+verify+' selfie/ID verification':'')+(checking?', '+checking+' checking':''):'No accounts' };
}
// 3) Backup history / restore points (local snapshots, newest first, capped)
const MAX_RESTORE_POINTS=20;
function makeRestorePoint(accounts, settings, label, atIso){
  return { id:crypto.randomUUID(),
    label:String(label||'Restore point').trim().slice(0,80)||'Restore point',
    at:atIso||new Date().toISOString(),
    accountCount:(accounts||[]).length,
    accounts:JSON.parse(JSON.stringify(accounts||[])),
    settings:JSON.parse(JSON.stringify(settings||{})) };
}
function cleanRestorePoints(list){
  return (Array.isArray(list)?list:[])
    .filter(p=>p&&p.id&&Array.isArray(p.accounts))
    .map(p=>({ id:String(p.id), label:String(p.label||'Restore point').slice(0,80),
      at:p.at||null, accountCount:p.accounts.length,
      accounts:p.accounts, settings:(p.settings&&typeof p.settings==='object')?p.settings:{} }))
    .sort((x,y)=>String(y.at||'').localeCompare(String(x.at||'')))
    .slice(0,MAX_RESTORE_POINTS);
}
function addRestorePoint(list, point){
  return cleanRestorePoints([point].concat(list||[]));
}
function restorePointMeta(list){
  return cleanRestorePoints(list).map(p=>({id:p.id,label:p.label,at:p.at,accountCount:p.accountCount}));
}
// 4) Remote update download/install: validate manifest download target
function parseUpdateDownload(manifest){
  const m=manifest||{};
  const url=String(m.downloadUrl||m.url||'').trim();
  if(!/^https?:\/\//i.test(url)) return { ok:false, error:'Update file has no valid download URL' };
  let name=String(m.fileName||'').trim();
  if(!name){ try{ name=decodeURIComponent(new URL(url).pathname.split('/').pop()||''); }catch{} }
  name=name.replace(/[\\/:*?"<>|]/g,'_').slice(0,120);
  if(!/\.(exe|zip|msi)$/i.test(name)) name='MuseDix-update.exe';
  const sha=String(m.sha256||'').trim().toLowerCase();
  return { ok:true, url, fileName:name, isExe:/\.exe$/i.test(name),
    sha256:/^[a-f0-9]{64}$/.test(sha)?sha:'' };
}
function downloadPercent(received, total){
  if(!total||total<=0) return null;
  return Math.max(0,Math.min(100,Math.round(received/total*100)));
}
// 5) Dead proxy auto-disable: count consecutive failures, disable at threshold
function cleanProxyFailThreshold(v){ const n=Math.round(Number(v)); return isFinite(n)?Math.max(1,Math.min(10,n)):3; }
function recordProxyResult(account, ok, threshold, atIso){
  const a={...(account||{})};
  const t=cleanProxyFailThreshold(threshold);
  const at=atIso||new Date().toISOString();
  if(ok){ a.proxyFailCount=0; a.proxyDisabled=false; a.proxyLastOkAt=at; a.proxyLastCheckedAt=at; }
  else{
    a.proxyFailCount=(Number(a.proxyFailCount)||0)+1;
    a.proxyLastCheckedAt=at;
    if(a.proxyFailCount>=t) a.proxyDisabled=true;
  }
  return a;
}
function effectiveProxy(account, autoDisable){
  if(!account||!account.proxy) return null;
  if(autoDisable!==false&&account.proxyDisabled) return null; // dead proxy -> Direct
  return account.proxy;
}
module.exports={suggestAlternative,lowAccounts,LOGIN_CHECK_HOURS,cleanLoginCheckHours,
  loginCheckDue,loginCheckSummary,MAX_RESTORE_POINTS,makeRestorePoint,cleanRestorePoints,
  addRestorePoint,restorePointMeta,parseUpdateDownload,downloadPercent,
  cleanProxyFailThreshold,recordProxyResult,effectiveProxy};
