'use strict';
const crypto=require('crypto');
// ---- v1.5.0 Pro Tools (50 ideas) pure helpers, no Electron ----
// Honest limits: Electron/Chromium cannot perfectly spoof every fingerprint
// signal (TLS, real GPU, installed fonts at OS level). UA / language header /
// geolocation / window size are real; timezone, canvas, hardware, battery,
// WebRTC and font list are page-JS best-effort overrides applied on load.
const UA_PRESETS={
  'chrome-win':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'chrome-win-126':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'chrome-mac':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'edge-win':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  'firefox-win':'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  'safari-mac':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  'android':'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6478.72 Mobile Safari/537.36',
  'iphone':'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
};
const RESOLUTIONS={'1280x860':[1280,860],'1366x768':[1366,768],'1440x900':[1440,900],
  '1536x864':[1536,864],'1600x900':[1600,900],'1920x1080':[1920,1080],'412x915':[412,915],'390x844':[390,844]};
const TIMEZONES=['','Asia/Dhaka','Asia/Kolkata','Asia/Dubai','Asia/Singapore','Europe/London',
  'Europe/Berlin','America/New_York','America/Chicago','America/Denver','America/Los_Angeles','Australia/Sydney','UTC'];
const LANGUAGES=['','en-US','en-GB','bn-BD','hi-IN','ur-PK','ar-SA','es-ES','fr-FR','de-DE','pt-BR'];
function s(v,n){ return String(v==null?'':v).trim().slice(0,n||120); }
function num(v,lo,hi,dflt){ const n=Number(v); return isFinite(n)?Math.max(lo,Math.min(hi,n)):dflt; }
function cleanFingerprint(fp){
  fp=fp&&typeof fp==='object'?fp:{};
  const uaPreset=UA_PRESETS[fp.uaPreset]?fp.uaPreset:'';
  return {
    enabled:!!fp.enabled,
    profileName:s(fp.profileName,60),
    seed:s(fp.seed,40)||crypto.randomBytes(4).toString('hex'),
    uaPreset,
    customUa:s(fp.customUa,400),
    timezone:TIMEZONES.includes(fp.timezone)?fp.timezone:'',
    language:LANGUAGES.includes(fp.language)?fp.language:'',
    webrtcBlock:fp.webrtcBlock!==false,
    canvasNoise:fp.canvasNoise!==false,
    resolution:RESOLUTIONS[fp.resolution]?fp.resolution:'',
    deviceName:s(fp.deviceName,60),
    browserVersion:s(fp.browserVersion,20),
    fonts:s(fp.fonts,300),
    hardwareConcurrency:Math.round(num(fp.hardwareConcurrency,1,32,8)),
    deviceMemory:num(fp.deviceMemory,0.25,64,8),
    batteryLevel:num(fp.batteryLevel,0,1,0.87),
    batteryCharging:!!fp.batteryCharging,
    geoLat:fp.geoLat===''||fp.geoLat==null?null:num(fp.geoLat,-90,90,null),
    geoLng:fp.geoLng===''||fp.geoLng==null?null:num(fp.geoLng,-180,180,null),
    clipboardOff:!!fp.clipboardOff,
    mobileView:!!fp.mobileView
  };
}
function effectiveUa(fp){
  const f=cleanFingerprint(fp);
  if(!f.enabled) return '';
  if(f.customUa) return f.customUa;
  if(f.mobileView&&!f.uaPreset) return UA_PRESETS.android;
  return UA_PRESETS[f.uaPreset]||'';
}
// Page-JS overrides (best effort, re-applied on each load)
function fingerprintScript(fp){
  const f=cleanFingerprint(fp);
  if(!f.enabled) return '';
  const parts=[];
  if(f.webrtcBlock) parts.push(`try{Object.defineProperty(window,'RTCPeerConnection',{value:undefined,configurable:true});Object.defineProperty(window,'webkitRTCPeerConnection',{value:undefined,configurable:true});}catch(e){}`);
  if(f.canvasNoise) parts.push(`try{const seed=${JSON.stringify(f.seed)};let h=0;for(const c of seed)h=(h*31+c.charCodeAt(0))>>>0;
    const orig=HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL=function(...a){try{const x=this.getContext('2d');if(x&&this.width>4&&this.height>4){x.fillStyle='rgba('+(h%3)+','+((h>>3)%3)+','+((h>>6)%3)+',0.01)';x.fillRect(0,0,1,1);}}catch(e){}return orig.apply(this,a);};}catch(e){}`);
  if(f.language) parts.push(`try{Object.defineProperty(navigator,'language',{get:()=>${JSON.stringify(f.language)}});
    Object.defineProperty(navigator,'languages',{get:()=>${JSON.stringify([f.language,f.language.split('-')[0]])}});}catch(e){}`);
  if(f.timezone) parts.push(`try{const tz=${JSON.stringify(f.timezone)};
    const origRO=Intl.DateTimeFormat.prototype.resolvedOptions;
    Intl.DateTimeFormat.prototype.resolvedOptions=function(){const o=origRO.call(this);o.timeZone=tz;return o;};}catch(e){}`);
  parts.push(`try{Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>${f.hardwareConcurrency}});
    Object.defineProperty(navigator,'deviceMemory',{get:()=>${f.deviceMemory}});}catch(e){}`);
  parts.push(`try{if(navigator.getBattery)navigator.getBattery=()=>Promise.resolve({level:${f.batteryLevel},charging:${f.batteryCharging},chargingTime:0,dischargingTime:Infinity,addEventListener(){},removeEventListener(){}});}catch(e){}`);
  if(f.geoLat!=null&&f.geoLng!=null) parts.push(`try{const pos={coords:{latitude:${f.geoLat},longitude:${f.geoLng},accuracy:50,altitude:null,altitudeAccuracy:null,heading:null,speed:null},timestamp:Date.now()};
    navigator.geolocation.getCurrentPosition=(ok)=>{if(ok)ok(pos);};
    navigator.geolocation.watchPosition=(ok)=>{if(ok)ok(pos);return 1;};}catch(e){}`);
  if(f.clipboardOff) parts.push(`try{Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true});}catch(e){}`);
  if(f.fonts) parts.push(`try{window.__musedixFonts=${JSON.stringify(f.fonts.split(',').map(x=>x.trim()).filter(Boolean))};}catch(e){}`);
  return '(()=>{'+parts.join('\n')+'})()';
}
function cleanBookmarks(list){
  return (Array.isArray(list)?list:[]).filter(b=>b&&s(b.url,500))
    .map(b=>({title:s(b.title,80)||s(b.url,80),url:/^https?:\/\//i.test(s(b.url,500))?s(b.url,500):'https://'+s(b.url,500)}))
    .slice(0,100);
}
function cleanProxyChain(list){
  // Electron supports ONE proxy per session. Chain entries are stored/tested;
  // only the first hop is applied. Honest note shown in UI.
  return (Array.isArray(list)?list:[]).slice(0,5).map(p=>p&&typeof p==='object'?{
    type:['http','https','socks5','socks4'].includes(p.type)?p.type:'http',
    host:s(p.host,255),port:Math.round(num(p.port,1,65535,8080)),
    username:s(p.username,120)}:null).filter(p=>p&&p.host);
}
function cleanSharedWith(list){
  return (Array.isArray(list)?list:[]).map(x=>s(x,80)).filter(Boolean).slice(0,20);
}
function cleanLoginLocations(list){
  return (Array.isArray(list)?list:[]).filter(x=>x&&x.at).map(x=>({
    at:String(x.at),ip:s(x.ip,60),country:s(x.country,60),code:s(x.code,4)})).slice(-30);
}
function appendLoginLocation(list,entry){
  const v=cleanLoginLocations(list);
  if(entry&&entry.ip){ const last=v[v.length-1];
    if(!last||last.ip!==entry.ip) v.push({at:entry.at||new Date().toISOString(),
      ip:s(entry.ip,60),country:s(entry.country,60),code:s(entry.code,4)}); }
  return v.slice(-30);
}
function healthScore(a,threshold){
  a=a||{}; let score=100; const reasons=[];
  const t=threshold==null?20:threshold;
  if(!a.login||a.login.state!=='in'){ score-=35; reasons.push('Not logged in / unknown'); }
  if(!a.quota||!a.quota.found){ score-=15; reasons.push('Token quota unknown'); }
  else if(a.quota.percentRemaining!=null&&a.quota.percentRemaining<=t){ score-=25; reasons.push('Tokens low'); }
  if(a.proxy&&a.proxyDisabled){ score-=20; reasons.push('Proxy dead / disabled'); }
  else if(a.proxy&&(a.proxyFailCount||0)>0){ score-=8; reasons.push('Proxy had failures'); }
  if(!a.proxy) reasons.push('Direct connection (no proxy)');
  if(a.lastOpenedAt&&Date.now()-new Date(a.lastOpenedAt).getTime()>30*864e5){ score-=10; reasons.push('Not opened in 30+ days'); }
  score=Math.max(0,Math.min(100,score));
  return {score,grade:score>=85?'Excellent':score>=65?'Good':score>=40?'Risky':'Poor',reasons};
}
function riskWarnings(a,all){
  a=a||{}; const w=[];
  if(a.proxy&&a.proxyDisabled) w.push('Dead proxy auto-disabled — account is on Direct now');
  if(a.proxy&&(a.proxyFailCount||0)>=2) w.push('Proxy failed '+(a.proxyFailCount)+' checks in a row');
  if(a.login&&a.login.state==='out') w.push('Account is logged out');
  if(a.quota&&a.quota.found&&a.quota.percentRemaining!=null&&a.quota.percentRemaining<=10) w.push('Tokens almost finished');
  const sameProxy=(all||[]).filter(x=>x&&x.id!==a.id&&a.proxy&&x.proxy&&x.proxy.host===a.proxy.host&&x.proxy.port===a.proxy.port);
  if(sameProxy.length) w.push('Same proxy as '+sameProxy.map(x=>x.name).join(', '));
  const locs=cleanLoginLocations(a.loginLocations);
  const countries=[...new Set(locs.map(l=>l.code).filter(Boolean))];
  if(countries.length>1) w.push('Login IP country changed: '+countries.join(' → '));
  return w;
}
// TOTP (RFC 6238) for 2FA store
function base32Decode(str){
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean=String(str||'').toUpperCase().replace(/[^A-Z2-7]/g,'');
  let bits=0,value=0; const out=[];
  for(const ch of clean){ value=(value<<5)|alphabet.indexOf(ch); bits+=5;
    if(bits>=8){ out.push((value>>>(bits-8))&255); bits-=8; } }
  return Buffer.from(out);
}
function totpCode(secret,atMs,digits,period){
  const key=base32Decode(secret);
  if(!key.length) throw new Error('Invalid 2FA secret');
  const counter=Math.floor((atMs==null?Date.now():atMs)/1000/(period||30));
  const buf=Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(counter));
  const hmac=crypto.createHmac('sha1',key).update(buf).digest();
  const off=hmac[hmac.length-1]&15;
  const code=((hmac.readUInt32BE(off)&0x7fffffff)%(10**(digits||6))).toString().padStart(digits||6,'0');
  return {code,secondsLeft:(period||30)-Math.floor(((atMs==null?Date.now():atMs)/1000)%(period||30))};
}
function cleanVaultEntries(list){
  return (Array.isArray(list)?list:[]).filter(e=>e&&s(e.title,80)).map(e=>({
    id:s(e.id,60)||crypto.randomUUID(),title:s(e.title,80),username:s(e.username,160),
    password:String(e.password||'').slice(0,300),totpSecret:s(e.totpSecret,120).replace(/\s/g,''),
    accountId:s(e.accountId,60),note:s(e.note,300)})).slice(0,200);
}
function encryptVault(entries,password){
  if(!password||String(password).length<6) throw new Error('Vault password must be at least 6 characters');
  const salt=crypto.randomBytes(16),iv=crypto.randomBytes(12);
  const key=crypto.scryptSync(String(password),salt,32);
  const c=crypto.createCipheriv('aes-256-gcm',key,iv);
  const data=Buffer.concat([c.update(Buffer.from(JSON.stringify(cleanVaultEntries(entries)),'utf8')),c.final()]);
  return {app:'MuseDix',type:'musedix-vault',version:1,salt:salt.toString('base64'),
    iv:iv.toString('base64'),tag:c.getAuthTag().toString('base64'),data:data.toString('base64')};
}
function decryptVault(file,password){
  if(!file||file.type!=='musedix-vault'||!file.data) return [];
  try{
    const key=crypto.scryptSync(String(password||''),Buffer.from(file.salt,'base64'),32);
    const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(file.iv,'base64'));
    d.setAuthTag(Buffer.from(file.tag,'base64'));
    return cleanVaultEntries(JSON.parse(Buffer.concat([d.update(Buffer.from(file.data,'base64')),d.final()]).toString('utf8')));
  }catch{ throw new Error('Wrong vault password'); }
}
function cleanActivity(list){
  return (Array.isArray(list)?list:[]).filter(e=>e&&e.at&&e.action).map(e=>({
    at:String(e.at),action:s(e.action,60),detail:s(e.detail,200),actor:s(e.actor,60)||'Owner'})).slice(-500);
}
function addActivity(list,action,detail,actor,atIso){
  return cleanActivity((list||[]).concat([{at:atIso||new Date().toISOString(),
    action:s(action,60),detail:s(detail,200),actor:s(actor,60)||'Owner'}]));
}
const ROLES=['admin','editor','viewer'];
function cleanTeam(list){
  return (Array.isArray(list)?list:[]).filter(m=>m&&s(m.name,60)).map(m=>({
    id:s(m.id,60)||crypto.randomUUID(),name:s(m.name,60),email:s(m.email,120),
    role:ROLES.includes(m.role)?m.role:'viewer',
    inviteCode:s(m.inviteCode,40),joinedAt:m.joinedAt||null})).slice(0,50);
}
function makeInviteCode(){ return 'MUSEDIX-TEAM-'+crypto.randomBytes(4).toString('hex').toUpperCase(); }
function cleanAutomation(steps){
  return (Array.isArray(steps)?steps:[]).filter(x=>x&&['open','close','wait','send','refresh'].includes(x.type))
    .map(x=>({type:x.type,accountId:s(x.accountId,60),message:s(x.message,1000),
      waitSeconds:Math.round(num(x.waitSeconds,0,600,3))})).slice(0,50);
}
function parseAutomationText(text){
  const steps=[];
  for(const line of String(text||'').split(/\r?\n/)){
    const t=line.trim(); if(!t||t.startsWith('#')) continue;
    const m=t.match(/^(open|close|refresh|wait|send)\b\s*(.*)$/i);
    if(!m) throw new Error('Bad automation line: '+t.slice(0,60));
    const type=m[1].toLowerCase(),rest=m[2].trim();
    if(type==='wait') steps.push({type,waitSeconds:Math.round(num(rest,0,600,3))});
    else if(type==='send') steps.push({type,message:rest});
    else steps.push({type,accountId:rest}); // account name or id, resolved at run
  }
  return cleanAutomation(steps);
}
function cleanMacros(list){
  return (Array.isArray(list)?list:[]).filter(m=>m&&s(m.name,60)).map(m=>({
    id:s(m.id,60)||crypto.randomUUID(),name:s(m.name,60),steps:cleanAutomation(m.steps)})).slice(0,50);
}
// Sync conflict merge: same name = same account; newer lastOpenedAt wins,
// bookmarks/shared merged, token history union. Returns {merged, conflicts}
function mergeAccounts(local,incoming){
  const byName=new Map(); const conflicts=[];
  for(const a of local||[]) byName.set(String(a.name||'').toLowerCase(),{...a});
  for(const b of incoming||[]){
    const key=String(b.name||'').toLowerCase();
    const cur=byName.get(key);
    if(!cur){ byName.set(key,{...b}); continue; }
    const curT=new Date(cur.lastOpenedAt||0).getTime(),newT=new Date(b.lastOpenedAt||0).getTime();
    const winner=newT>curT?b:cur,loser=newT>curT?cur:b;
    conflicts.push({name:cur.name,kept:newT>curT?'incoming':'local',
      reason:'Same account name — newer last-opened kept, bookmarks/shared merged'});
    byName.set(key,{...loser,...winner,id:cur.id,partition:cur.partition,
      bookmarks:cleanBookmarks([].concat(cur.bookmarks||[],b.bookmarks||[])),
      sharedWith:cleanSharedWith([].concat(cur.sharedWith||[],b.sharedWith||[]))});
  }
  return {merged:[...byName.values()],conflicts};
}
function formatBytes(n){
  n=Number(n)||0;
  if(n<1024) return n+' B';
  if(n<1024*1024) return (Math.round(n/102.4)/10)+' KB';
  if(n<1024*1024*1024) return (Math.round(n/104857.6)/10)+' MB';
  return (Math.round(n/107374182.4)/10)+' GB';
}
function idleDue(lastActiveMs,nowMs,idleMinutes){
  if(!idleMinutes||idleMinutes<=0) return false;
  return (nowMs-lastActiveMs)>=idleMinutes*60000;
}
function cleanWhiteLabel(w){
  w=w&&typeof w==='object'?w:{};
  return {brandName:s(w.brandName,40)||'MuseDix',brandSub:s(w.brandSub,60)||'Multi-Account Browser',
    logoLetter:(s(w.logoLetter,2)||'M').slice(0,2),hideFooter:!!w.hideFooter};
}
function cleanProSettings(p){
  p=p&&typeof p==='object'?p:{};
  return {
    sessionTimeoutMinutes:Math.round(num(p.sessionTimeoutMinutes,0,1440,0)),
    idleCloseMinutes:Math.round(num(p.idleCloseMinutes,0,1440,0)),
    memorySaver:!!p.memorySaver,
    cpuLimitPercent:Math.round(num(p.cpuLimitPercent,10,100,100)),
    networkMonitor:p.networkMonitor!==false,
    watermarkText:s(p.watermarkText,60),
    apiEnabled:!!p.apiEnabled,
    apiPort:Math.round(num(p.apiPort,1024,65535,8790)),
    team:cleanTeam(p.team),
    macros:cleanMacros(p.macros),
    whiteLabel:cleanWhiteLabel(p.whiteLabel),
    warmupMinutes:Math.round(num(p.warmupMinutes,1,240,15))
  };
}
function makeApiToken(){ return crypto.randomBytes(18).toString('hex'); }
function cleanCookiesExport(list){
  return (Array.isArray(list)?list:[]).filter(c=>c&&c.name&&c.domain).map(c=>({
    name:s(c.name,200),value:String(c.value||'').slice(0,8192),domain:s(c.domain,200),
    path:s(c.path,200)||'/',secure:!!c.secure,httpOnly:!!c.httpOnly,
    expirationDate:typeof c.expirationDate==='number'?c.expirationDate:undefined,
    sameSite:['unspecified','no_restriction','lax','strict'].includes(c.sameSite)?c.sameSite:undefined})).slice(0,1000);
}
// Backup key file: recovery key encrypts the sync password
function makeKeyFile(syncPassword){
  const recoveryKey=crypto.randomBytes(18).toString('base64url');
  const salt=crypto.randomBytes(16),iv=crypto.randomBytes(12);
  const key=crypto.scryptSync(recoveryKey,salt,32);
  const c=crypto.createCipheriv('aes-256-gcm',key,iv);
  const data=Buffer.concat([c.update(Buffer.from(String(syncPassword||''),'utf8')),c.final()]);
  return {recoveryKey,file:{app:'MuseDix',type:'musedix-keyfile',version:1,
    createdAt:new Date().toISOString(),salt:salt.toString('base64'),iv:iv.toString('base64'),
    tag:c.getAuthTag().toString('base64'),data:data.toString('base64')}};
}
function readKeyFile(file,recoveryKey){
  if(!file||file.type!=='musedix-keyfile') throw new Error('Not a MuseDix key file');
  try{
    const key=crypto.scryptSync(String(recoveryKey||''),Buffer.from(file.salt,'base64'),32);
    const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(file.iv,'base64'));
    d.setAuthTag(Buffer.from(file.tag,'base64'));
    return Buffer.concat([d.update(Buffer.from(file.data,'base64')),d.final()]).toString('utf8');
  }catch{ throw new Error('Wrong recovery key or damaged key file'); }
}
module.exports={UA_PRESETS,RESOLUTIONS,TIMEZONES,LANGUAGES,cleanFingerprint,effectiveUa,
  fingerprintScript,cleanBookmarks,cleanProxyChain,cleanSharedWith,cleanLoginLocations,
  appendLoginLocation,healthScore,riskWarnings,base32Decode,totpCode,cleanVaultEntries,
  encryptVault,decryptVault,cleanActivity,addActivity,ROLES,cleanTeam,makeInviteCode,
  cleanAutomation,parseAutomationText,cleanMacros,mergeAccounts,formatBytes,idleDue,
  cleanWhiteLabel,cleanProSettings,makeApiToken,cleanCookiesExport,makeKeyFile,readKeyFile};
