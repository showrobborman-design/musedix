'use strict';
const { app, BrowserWindow, ipcMain, session, shell, dialog, Notification, Tray, Menu, screen, safeStorage } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { createAccount, renameAccount, deleteAccount } = require('./lib/accounts');
const { parseQuotaText } = require('./lib/quota');
const { parseLoginState } = require('./lib/login');
const { cleanProxy, proxyRules, publicProxy } = require('./lib/proxy');
const { cleanGroup, cleanSettings, isTokenLow, makeBackup, parseBackup } = require('./lib/features');
const { generateLicenseKey, validateLicenseKey, normalizeLicenseKey } = require('./lib/license');
const { appendHistory, cleanWindowBounds, parseProxyList, assignProxies, healthSummary, parseUpdateManifest } = require('./lib/v12');
const { cloneName, parseBulkAccounts, appendOpenHistory, cleanSchedule, dueSchedules, hashPin, verifyPin, validPin, tileBounds, accountsCsv, cleanCountry } = require('./lib/v13');
const { encryptSync, decryptSync, cookieUrl, makeSyncPayload, parseSyncPayload, driveAuthUrl, DRIVE_FILE_NAME } = require('./lib/sync');

let mainWindow = null;
const accountWindows = new Map();
const storeFile = () => path.join(app.getPath('userData'), 'accounts.json');

function loadAccounts(){
  try { const d = JSON.parse(fs.readFileSync(storeFile(), 'utf8')); return Array.isArray(d) ? d : []; }
  catch { return []; }
}
function saveAccounts(list){
  fs.mkdirSync(path.dirname(storeFile()), { recursive: true });
  const tmp = storeFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
  fs.renameSync(tmp, storeFile());
}
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const licenseFile = () => path.join(app.getPath('userData'), 'license.json');
function loadSettings(){ try{ return cleanSettings(JSON.parse(fs.readFileSync(settingsFile(),'utf8'))); }catch{ return cleanSettings({}); } }
function saveSettings(s){ const v=cleanSettings(s); fs.mkdirSync(path.dirname(settingsFile()),{recursive:true}); fs.writeFileSync(settingsFile(),JSON.stringify(v,null,2)); return v; }
function licenseStatus(){
  if(process.env.MUSEDIX_DEMO || process.env.MUSEDIX_OWNER) return { licensed:true, owner:true, key:'' };
  try{ if(fs.existsSync(path.join(app.getPath('userData'),'owner.txt')) || fs.existsSync(path.join(__dirname,'owner.txt'))) return { licensed:true, owner:true, key:'' }; }catch{}
  try{ const d=JSON.parse(fs.readFileSync(licenseFile(),'utf8'));
    if(d && validateLicenseKey(d.key)) return { licensed:true, owner:false, key:normalizeLicenseKey(d.key), activatedAt:d.activatedAt||null };
  }catch{}
  return { licensed:false, owner:false, key:'' };
}
const lowAlerted = new Map(); // accountId -> percent at last alert (avoid spam)
function maybeTokenAlert(acc, quota){
  const st = loadSettings();
  if(!st.tokenAlerts || !isTokenLow(quota, st.lowTokenThreshold)){ if(quota && quota.found) lowAlerted.delete(acc.id); return; }
  const prev = lowAlerted.get(acc.id);
  if(prev!=null && quota.percentRemaining >= prev-5) return; // already alerted, not much worse
  lowAlerted.set(acc.id, quota.percentRemaining);
  try{ if(Notification.isSupported()) new Notification({ title:'MuseDix — Tokens Low',
    body: acc.name + ': ' + quota.label + ' (' + quota.percentRemaining + '% left)' }).show(); }catch{}
  if(mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('app:tokenLow',
    { id:acc.id, name:acc.name, label:quota.label, percentRemaining:quota.percentRemaining });
}
function publicList(){
  if(process.env.MUSEDIX_DEMO){
    const now = new Date().toISOString();
    return [
      { id:'demo1', name:'Muse 1', note:'Main account — daily work', group:'Work', autoOpen:true, pinned:true, tokenHistory:[{at:new Date(Date.now()-6*864e5).toISOString(),percent:96,label:'96% quota left'},{at:new Date(Date.now()-4*864e5).toISOString(),percent:88,label:'88% quota left'},{at:new Date(Date.now()-2*864e5).toISOString(),percent:79,label:'79% quota left'},{at:now,percent:72,label:'72% quota left'}], url:'https://muse.ai', color:'#f5c542', proxy:{type:'http',host:'proxy.example.com',port:8080,username:'demo',hasPassword:true}, isOpen:true, lastOpenedAt:now, tag:'VIP', proxyCountry:{code:'BD',name:'Bangladesh'}, proxySpeedMs:420, openHistory:[now], quota:{found:true,label:'72% quota left',remainingText:'72%',percentRemaining:72,detail:'Demo preview',checkedAt:now,live:true}, login:{state:'in',label:'Logged in',detail:'Demo preview',checkedAt:now,live:true} },
      { id:'demo2', name:'Muse 2', note:'Work account', group:'Work', autoOpen:false, pinned:false, tokenHistory:[{at:new Date(Date.now()-3*864e5).toISOString(),percent:64,label:''},{at:new Date(Date.now()-864e5).toISOString(),percent:52,label:''},{at:now,percent:41,label:'12.5K tokens left'}], url:'https://muse.ai', color:'#2dd4bf', proxy:null, isOpen:true, lastOpenedAt:now, tag:'Client', openHistory:[now], quota:{found:true,label:'12.5K tokens left',remainingText:'12.5K',percentRemaining:41,detail:'Demo preview',checkedAt:now,live:true}, login:{state:'out',label:'Not logged in',detail:'Demo preview',checkedAt:now,live:true} },
      { id:'demo3', name:'Muse 3', note:'Backup account', group:'Personal', autoOpen:true, pinned:false, tokenHistory:[], url:'https://muse.ai', color:'#a78bfa', proxy:{type:'socks5',host:'127.0.0.1',port:1080,username:'',hasPassword:false}, isOpen:false, lastOpenedAt:null, tag:'', openHistory:[], quota:null, login:{state:'checking',label:'Checking',detail:'Demo preview',checkedAt:now,live:false} }
    ];
  }
  return loadAccounts().map(a => {
    const isOpen = accountWindows.has(a.id) && !accountWindows.get(a.id).isDestroyed();
    return { ...a, tag:a.tag||'', openHistory:Array.isArray(a.openHistory)?a.openHistory:[], group: cleanGroup(a.group), autoOpen: !!a.autoOpen, pinned: !!a.pinned, tokenHistory: Array.isArray(a.tokenHistory)?a.tokenHistory:[], proxy: publicProxy(a.proxy), isOpen,
      quota: a.quota ? { ...a.quota, live: isOpen && !!a.quota.live } : a.quota,
      login: a.login ? { ...a.login, live: isOpen && !!a.login.live } : a.login };
  });
}
function broadcast(){ if(mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('accounts:changed', publicList()); }

// Live tokens + login status: read ONLY what Muse itself shows on the open
// page (visible text and visible controls). No password values, no cookies,
// no storage, no hidden API, no invented numbers or states.
const PAGE_SIGNALS_JS = `(() => {
  const visible = el => { try { const r = el.getBoundingClientRect(); const st = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none'; } catch { return false; } };
  const texts = sel => [...document.querySelectorAll(sel)].filter(visible)
    .map(el => (el.innerText || el.value || el.getAttribute('aria-label') || '').trim()).filter(Boolean).slice(0, 80);
  const inputs = [...document.querySelectorAll('input')].filter(visible);
  const composers = [...document.querySelectorAll('textarea,[contenteditable="true"]')].filter(visible);
  return {
    url: location.href,
    title: document.title || '',
    text: document.body ? document.body.innerText.slice(0, 20000) : '',
    buttons: texts('button,[role="button"]'),
    links: texts('a'),
    placeholders: inputs.concat(composers).map(el => el.getAttribute('placeholder') || '').filter(Boolean),
    inputTypes: inputs.map(el => (el.getAttribute('type') || 'text').toLowerCase()),
    hasComposer: composers.length > 0
  };
})()`;
async function scanQuota(id){
  const win = accountWindows.get(id);
  if(!win || win.isDestroyed()) return { ok:false, error:'Account is closed — open it to check live status' };
  let signals = null;
  try { signals = await win.webContents.executeJavaScript(PAGE_SIGNALS_JS, true); }
  catch { return { ok:false, error:'Page is still loading' }; }
  const q = parseQuotaText(signals && signals.text);
  const checkedAt = new Date().toISOString();
  const quota = { ...q, checkedAt, live: true };
  const login = { ...parseLoginState({ ...(signals || {}), quotaFound: q.found }), checkedAt, live: true };
  const accNow = loadAccounts().find(a=>a.id===id);
  saveAccounts(loadAccounts().map(a => a.id===id ? { ...a, quota, login, tokenHistory: appendHistory(a.tokenHistory, quota, checkedAt) } : a));
  if(accNow) maybeTokenAlert(accNow, quota);
  broadcast();
  return { ok:true, quota, login };
}
function setChecking(id){
  saveAccounts(loadAccounts().map(a => a.id===id
    ? { ...a, login:{ state:'checking', label:'Checking', detail:'Page is loading', checkedAt:new Date().toISOString(), live:true } } : a));
  broadcast();
}
async function scanAllQuota(){
  const results = [];
  for(const id of [...accountWindows.keys()]) results.push(await scanQuota(id).catch(()=>({ok:false})));
  return results;
}

function createMainWindow(){
  mainWindow = new BrowserWindow({
    width: 1240, height: 820, minWidth: 980, minHeight: 640,
    backgroundColor: '#070b14', title: 'MuseDix',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.on('close', e => { if(loadSettings().minimizeToTray && !quitting && !process.env.MUSEDIX_SCREENSHOT){ e.preventDefault(); mainWindow.hide(); } });
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  if(process.env.MUSEDIX_SCREENSHOT){
    mainWindow.webContents.once('did-finish-load', async () => {
      await new Promise(r => setTimeout(r, 900));
      const img = await mainWindow.webContents.capturePage();
      fs.writeFileSync(process.env.MUSEDIX_SCREENSHOT, img.toPNG());
      app.quit();
    });
  }
}

async function applyProxy(ses, proxy){
  if(proxy) await ses.setProxy({ mode:'fixed_servers', proxyRules: proxyRules(proxy), proxyBypassRules:'<local>' });
  else await ses.setProxy({ mode:'direct' });
}
function attachProxyAuth(win, proxy){
  win.webContents.on('login', (event, _req, authInfo, callback) => {
    if(authInfo && authInfo.isProxy && proxy && proxy.username){ event.preventDefault(); callback(proxy.username, proxy.password||''); }
  });
}
async function openAccount(account){
  const existing = accountWindows.get(account.id);
  if(existing && !existing.isDestroyed()){ existing.focus(); return { ok: true, focused: true }; }
  // Separate partition per account = separate cookies / localStorage / cache / login session
  const ses = session.fromPartition(account.partition);
  await applyProxy(ses, account.proxy||null); // this account's session only
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  const bounds = cleanWindowBounds(account.windowBounds);
  const win = new BrowserWindow({
    width: bounds?bounds.width:1280, height: bounds?bounds.height:860,
    x: bounds?bounds.x:undefined, y: bounds?bounds.y:undefined, minWidth: 900, minHeight: 600,
    backgroundColor: '#0b1020', title: 'MuseDix — ' + account.name,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { partition: account.partition, contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.setMenuBarVisibility(false);
  if(bounds && bounds.maximized) win.maximize();
  let boundsTimer=null;
  const saveBounds=()=>{ clearTimeout(boundsTimer); boundsTimer=setTimeout(()=>{
    if(win.isDestroyed()) return;
    const b=cleanWindowBounds({ ...win.getBounds(), maximized: win.isMaximized() });
    if(b) saveAccounts(loadAccounts().map(a=>a.id===account.id?{...a,windowBounds:b}:a));
  },400); };
  win.on('resize',saveBounds); win.on('move',saveBounds); win.on('maximize',saveBounds); win.on('unmaximize',saveBounds);
  attachProxyAuth(win, account.proxy||null);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if(/^https?:\/\//i.test(url)){ win.loadURL(url); }
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if(!/^https?:\/\//i.test(url)) e.preventDefault(); });
  setChecking(account.id);
  win.loadURL(account.url);
  const queueScan = () => setTimeout(() => scanQuota(account.id).catch(()=>{}), 1800);
  win.webContents.on('did-finish-load', queueScan);
  win.webContents.on('did-navigate-in-page', queueScan);
  accountWindows.set(account.id, win);
  const nowIso=new Date().toISOString(); const list = loadAccounts().map(a => a.id===account.id ? { ...a, lastOpenedAt: nowIso, openHistory: appendOpenHistory(a.openHistory, nowIso) } : a); saveSessionState();
  saveAccounts(list);
  win.on('closed', () => {
    accountWindows.delete(account.id); saveSessionState();
    saveAccounts(loadAccounts().map(a => a.id===account.id ? { ...a,
      quota: a.quota ? { ...a.quota, live:false } : a.quota,
      login: a.login ? { ...a.login, live:false } : a.login } : a));
    broadcast();
  });
  broadcast();
  return { ok: true };
}

ipcMain.handle('accounts:list', () => publicList());
ipcMain.handle('accounts:add', (_e, input) => {
  const list = loadAccounts();
  const acc = createAccount(input, list);
  list.push(acc); saveAccounts(list); broadcast();
  return { ...acc, proxy: publicProxy(acc.proxy) };
});
ipcMain.handle('accounts:update', async (_e, id, patch) => {
  const list = renameAccount(loadAccounts(), id, patch || {});
  saveAccounts(list);
  const acc = list.find(a=>a.id===id);
  if(acc) await applyProxy(session.fromPartition(acc.partition), acc.proxy||null).catch(()=>{});
  broadcast();
  return publicList();
});
ipcMain.handle('accounts:delete', async (_e, id, wipeData) => {
  const list = loadAccounts();
  const acc = list.find(a => a.id === id);
  const win = accountWindows.get(id);
  if(win && !win.isDestroyed()) win.close();
  saveAccounts(deleteAccount(list, id));
  if(acc && wipeData){
    const ses = session.fromPartition(acc.partition);
    await ses.clearStorageData();
    await ses.clearCache();
  }
  broadcast();
  return publicList();
});
ipcMain.handle('accounts:open', (_e, id) => {
  const acc = loadAccounts().find(a => a.id === id);
  if(!acc) return { ok: false, error: 'Account not found' };
  return openAccount(acc);
});
ipcMain.handle('accounts:close', (_e, id) => {
  const win = accountWindows.get(id);
  if(win && !win.isDestroyed()) win.close();
  return { ok: true };
});
ipcMain.handle('accounts:refreshQuota', (_e, id) => scanQuota(id));
ipcMain.handle('accounts:refreshAllQuota', () => scanAllQuota());
ipcMain.handle('accounts:checkQuota', (_e, id) => {
  const acc = loadAccounts().find(a => a.id === id);
  if(!acc) return { ok:false, error:'Account not found' };
  const r = openAccount(acc);
  setTimeout(() => scanQuota(id).catch(()=>{}), 3500);
  return r;
});
async function testProxyInternal(proxy){
  const part = 'temp:musedix-proxytest-' + Date.now() + '-' + Math.random().toString(36).slice(2,8);
  const ses = session.fromPartition(part);
  await applyProxy(ses, proxy);
  const win = new BrowserWindow({ show:false, webPreferences:{ partition:part, contextIsolation:true, nodeIntegration:false, sandbox:true } });
  attachProxyAuth(win, proxy);
  const started=Date.now();
  try {
    const text = await Promise.race([
      (async()=>{ await win.loadURL('https://ipapi.co/json/'); return await win.webContents.executeJavaScript('document.body.innerText'); })(),
      new Promise((_,rej)=>setTimeout(()=>rej(new Error('Proxy test timed out (15s)')),15000))
    ]);
    let ip='', country=null;
    try{ const j=JSON.parse(text); ip=j.ip||''; country=cleanCountry({code:j.country_code,name:j.country_name}); }catch{}
    return { ok:true, ip, country, speedMs:Date.now()-started, label: proxy ? proxy.type+'://'+proxy.host+':'+proxy.port : 'Direct' };
  } catch(e){ return { ok:false, error:(e && e.message)||'Proxy test failed' }; }
  finally { if(!win.isDestroyed()) win.destroy(); }
}
ipcMain.handle('accounts:testProxy', async (_e, input) => {
  let proxy;
  try { proxy = cleanProxy(input); } catch(e){ return { ok:false, error:e.message }; }
  return testProxyInternal(proxy);
});
ipcMain.handle('accounts:importProxies', async (_e, input) => {
  const { proxies, errors } = parseProxyList(input && input.text);
  if(!proxies.length) return { ok:false, error:'No valid proxy lines found', errors };
  const mode = input && input.mode==='all' ? 'all' : 'empty';
  const { accounts:list, assigned } = assignProxies(loadAccounts(), proxies, mode);
  saveAccounts(list);
  for(const a of list) await applyProxy(session.fromPartition(a.partition), a.proxy||null).catch(()=>{});
  broadcast();
  return { ok:true, assigned, proxyCount:proxies.length, errors };
});
ipcMain.handle('accounts:health', async (_e, id, openFirst) => {
  let acc = loadAccounts().find(a=>a.id===id);
  if(!acc) return { ok:false, error:'Account not found' };
  let win = accountWindows.get(id);
  if((!win || win.isDestroyed()) && openFirst){ await openAccount(acc); await new Promise(r=>setTimeout(r,4000)); win=accountWindows.get(id); }
  const isOpen = !!(win && !win.isDestroyed());
  let scan=null;
  if(isOpen) scan = await scanQuota(id).catch(()=>null);
  acc = loadAccounts().find(a=>a.id===id) || acc;
  const checks=[];
  checks.push({ name:'Window', status:isOpen?'ok':'warn', detail:isOpen?'Open':'Closed — open it for a live check' });
  const lg=acc.login;
  checks.push({ name:'Login', status: lg&&lg.state==='in'?'ok':lg&&lg.state==='out'?'bad':'warn',
    detail: lg?lg.label+(isOpen?' (live)':' (last known)'):'Not checked yet' });
  const q=acc.quota;
  checks.push({ name:'Tokens', status: q&&q.found?(q.percentRemaining!=null&&q.percentRemaining<=loadSettings().lowTokenThreshold?'warn':'ok'):'warn',
    detail: q&&q.found?q.label:'Check in Muse (not shown on page)' });
  if(acc.proxy){
    const t=await testProxyInternal(acc.proxy).catch(e=>({ok:false,error:e.message}));
    checks.push({ name:'Proxy', status:t.ok?'ok':'bad',
      detail:(t.label||(acc.proxy.host+':'+acc.proxy.port))+(t.ok?(t.ip?' · IP '+t.ip:' · works')+(t.country?' · '+(t.country.name||t.country.code):'')+(t.speedMs!=null?' · '+t.speedMs+'ms':''):' · '+(t.error||'failed')) });
    if(t.ok) saveAccounts(loadAccounts().map(a=>a.id===id?{...a,proxyCountry:t.country||a.proxyCountry||null,proxySpeedMs:t.speedMs!=null?t.speedMs:a.proxySpeedMs}:a));
  } else checks.push({ name:'Proxy', status:'ok', detail:'Direct connection' });
  return { ok:true, id, name:acc.name, checks, summary:healthSummary(checks) };
});
ipcMain.handle('app:checkUpdate', async () => {
  const url = loadSettings().updateUrl;
  const current = app.getVersion();
  if(!url) return { ok:false, needsUrl:true, currentVersion:current,
    error:'Set an update URL in Settings first (a JSON file with version, url, notes)' };
  try{
    const res = await fetch(url, { signal: AbortSignal.timeout(12000), headers:{'cache-control':'no-cache'} });
    if(!res.ok) return { ok:false, currentVersion:current, error:'Update server replied HTTP '+res.status };
    const info = parseUpdateManifest(await res.json(), current);
    return { ok:true, ...info };
  }catch(e){ return { ok:false, currentVersion:current, error:(e&&e.message)||'Update check failed' }; }
});
ipcMain.handle('app:openExternal', (_e, url) => {
  if(/^https?:\/\//i.test(String(url||''))) return shell.openExternal(String(url)).then(()=>({ok:true}));
  return { ok:false, error:'Invalid link' };
});
ipcMain.handle('settings:get', () => loadSettings());
ipcMain.handle('settings:set', (_e, patch) => { const v=saveSettings({ ...loadSettings(), ...(patch||{}) });
  ipcMain.emit('settings:refreshChanged'); applyTray(); applyStartWithWindows(v); return v; });
ipcMain.handle('license:status', () => licenseStatus());
ipcMain.handle('license:activate', (_e, key) => {
  if(!validateLicenseKey(key)) return { ok:false, error:'Invalid license key' };
  const rec = { key: normalizeLicenseKey(key), activatedAt: new Date().toISOString() };
  fs.mkdirSync(path.dirname(licenseFile()),{recursive:true});
  fs.writeFileSync(licenseFile(), JSON.stringify(rec,null,2));
  return { ok:true, ...licenseStatus() };
});
ipcMain.handle('license:generate', () => ({ ok:true, key: generateLicenseKey() }));
ipcMain.handle('backup:export', async (_e, includePasswords) => {
  const r = await dialog.showSaveDialog(mainWindow, { title:'Export MuseDix Backup',
    defaultPath:'MuseDix-backup-' + new Date().toISOString().slice(0,10) + '.json',
    filters:[{ name:'JSON', extensions:['json'] }] });
  if(r.canceled || !r.filePath) return { ok:false, canceled:true };
  fs.writeFileSync(r.filePath, JSON.stringify(makeBackup(loadAccounts(), !!includePasswords), null, 2));
  return { ok:true, filePath:r.filePath, count:loadAccounts().length };
});
ipcMain.handle('backup:import', async (_e, mode) => {
  const r = await dialog.showOpenDialog(mainWindow, { title:'Import MuseDix Backup',
    properties:['openFile'], filters:[{ name:'JSON', extensions:['json'] }] });
  if(r.canceled || !r.filePaths[0]) return { ok:false, canceled:true };
  let items;
  try{ items = parseBackup(JSON.parse(fs.readFileSync(r.filePaths[0],'utf8'))); }
  catch(e){ return { ok:false, error:e.message }; }
  // Imported accounts get fresh isolated profiles (login data does not travel in a backup).
  let list = mode==='replace' ? [] : loadAccounts();
  for(const it of items){ const acc = createAccount(it, list); list.push(acc); }
  saveAccounts(list); broadcast();
  return { ok:true, imported:items.length, total:list.length };
});
const SEND_JS = msg => `(() => {
  const msg = ${JSON.stringify(msg)};
  const vis = el => { const r=el.getBoundingClientRect(), st=getComputedStyle(el);
    return r.width>0 && r.height>0 && st.display!=='none' && st.visibility!=='hidden'; };
  const box = [...document.querySelectorAll('textarea,[contenteditable="true"]')].filter(vis).pop();
  if(!box) return { ok:false, error:'Message box not found (logged in?)' };
  box.focus();
  if(box.tagName==='TEXTAREA'){
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set;
    setter.call(box, msg);
  } else { document.execCommand('selectAll',false,null); document.execCommand('insertText',false,msg); }
  box.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:msg}));
  box.dispatchEvent(new Event('change',{bubbles:true}));
  return { ok:true, filled:true };
})()`;
async function sendToAllInternal(input){
  const msg = String((input&&input.message)||'').trim();
  if(!msg) return { ok:false, error:'Message is empty' };
  const pressEnter = !input || input.pressEnter !== false;
  const group = input && input.group ? cleanGroup(input.group) : null;
  let targets = loadAccounts().filter(a => !group || cleanGroup(a.group)===group);
  if(input && Array.isArray(input.ids) && input.ids.length) targets = targets.filter(a=>input.ids.includes(a.id));
  const results = [];
  for(const acc of targets){
    let win = accountWindows.get(acc.id);
    if(!win || win.isDestroyed()){
      if(input && input.openClosed){ await openAccount(acc); await new Promise(r=>setTimeout(r,4000)); win = accountWindows.get(acc.id); }
      else { results.push({ id:acc.id, name:acc.name, ok:false, error:'Window closed' }); continue; }
    }
    try{
      const r = await win.webContents.executeJavaScript(SEND_JS(msg), true);
      if(r && r.ok && pressEnter){
        await new Promise(r2=>setTimeout(r2,350));
        win.webContents.sendInputEvent({ type:'keyDown', keyCode:'Return' });
        win.webContents.sendInputEvent({ type:'keyUp', keyCode:'Return' });
        results.push({ id:acc.id, name:acc.name, ok:true, sent:true });
      } else results.push({ id:acc.id, name:acc.name, ok:!!(r&&r.ok), filled:!!(r&&r.filled), error:r&&r.error });
    }catch(e){ results.push({ id:acc.id, name:acc.name, ok:false, error:'Page not ready' }); }
  }
  return { ok:true, results, sentCount: results.filter(r=>r.ok).length, total: results.length };
}
ipcMain.handle('accounts:sendToAll', (_e,input)=>sendToAllInternal(input));
ipcMain.handle('app:info' , () => ({ version: app.getVersion(), dataDir: app.getPath('userData') }));
ipcMain.handle('app:openDataDir', () => shell.openPath(app.getPath('userData')));

// ---------- v1.3.0 ----------
const schedulesFile = () => path.join(app.getPath('userData'), 'schedules.json');
const pinFile = () => path.join(app.getPath('userData'), 'pin.json');
const stateFile = () => path.join(app.getPath('userData'), 'session-state.json');
const driveFile = () => path.join(app.getPath('userData'), 'drive.json');
function loadSchedules(){ try{ const d=JSON.parse(fs.readFileSync(schedulesFile(),'utf8')); return (Array.isArray(d)?d:[]).map(cleanSchedule).filter(Boolean); }catch{ return []; } }
function saveSchedules(list){ fs.mkdirSync(path.dirname(schedulesFile()),{recursive:true});
  const v=(list||[]).map(cleanSchedule).filter(Boolean).slice(-100);
  fs.writeFileSync(schedulesFile(),JSON.stringify(v,null,2)); return v; }
function loadPin(){ try{ return JSON.parse(fs.readFileSync(pinFile(),'utf8')); }catch{ return null; } }
let pinUnlocked = !!process.env.MUSEDIX_DEMO;
function saveSessionState(){
  try{ fs.mkdirSync(path.dirname(stateFile()),{recursive:true});
    fs.writeFileSync(stateFile(), JSON.stringify({ running:true, openIds:[...accountWindows.keys()], at:new Date().toISOString() }));
  }catch{}
}
function readSessionState(){ try{ return JSON.parse(fs.readFileSync(stateFile(),'utf8')); }catch{ return null; } }
let tray=null, quitting=false;
function applyTray(){
  const want = loadSettings().minimizeToTray && !process.env.MUSEDIX_SCREENSHOT;
  if(want && !tray){
    try{ tray=new Tray(path.join(__dirname,'build','icon.png'));
      tray.setToolTip('MuseDix');
      tray.setContextMenu(Menu.buildFromTemplate([
        { label:'Open MuseDix', click:()=>{ if(mainWindow){ mainWindow.show(); mainWindow.focus(); } } },
        { label:'Refresh All Status', click:()=>scanAllQuota().catch(()=>{}) },
        { type:'separator' },
        { label:'Quit', click:()=>{ quitting=true; app.quit(); } } ]));
      tray.on('click',()=>{ if(mainWindow){ mainWindow.isVisible()?mainWindow.focus():mainWindow.show(); } });
    }catch{ tray=null; }
  } else if(!want && tray){ tray.destroy(); tray=null; }
}
function applyStartWithWindows(st){
  try{ if(process.platform==='win32') app.setLoginItemSettings({ openAtLogin: !!(st||loadSettings()).startWithWindows }); }catch{}
}
ipcMain.handle('accounts:clone', (_e,id)=>{
  const list=loadAccounts(); const src=list.find(a=>a.id===id);
  if(!src) return { ok:false, error:'Account not found' };
  // Clone copies settings only — a fresh isolated profile, login does not copy.
  const acc=createAccount({ name:cloneName(src.name,list), note:src.note, tag:src.tag, url:src.url,
    color:src.color, group:src.group, autoOpen:false, pinned:false, proxy:src.proxy }, list);
  acc.proxyCountry=src.proxyCountry||null; acc.proxySpeedMs=src.proxySpeedMs!=null?src.proxySpeedMs:null;
  list.push(acc); saveAccounts(list); broadcast();
  return { ok:true, account:{...acc,proxy:publicProxy(acc.proxy)} };
});
ipcMain.handle('accounts:bulkAdd', (_e,input)=>{
  const { items, errors }=parseBulkAccounts(input&&input.text);
  if(!items.length) return { ok:false, error:'No valid account lines found', errors };
  const list=loadAccounts(); let added=0;
  for(const it of items){ try{ list.push(createAccount(it,list)); added++; }catch(e){ errors.push(it.name+': '+e.message); } }
  saveAccounts(list); broadcast();
  return { ok:true, added, errors };
});
ipcMain.handle('accounts:tile', async ()=>{
  const wins=[...accountWindows.values()].filter(w=>!w.isDestroyed());
  if(!wins.length) return { ok:false, error:'Open at least one account window first' };
  const area=screen.getPrimaryDisplay().workArea;
  const bounds=tileBounds(wins.length, area);
  wins.forEach((w,i)=>{ if(w.isMaximized()) w.unmaximize(); w.setBounds(bounds[i]); w.show(); });
  return { ok:true, tiled:wins.length };
});
ipcMain.handle('accounts:exportCsv', async ()=>{
  const r=await dialog.showSaveDialog(mainWindow,{ title:'Export Accounts CSV',
    defaultPath:'MuseDix-accounts-'+new Date().toISOString().slice(0,10)+'.csv',
    filters:[{name:'CSV',extensions:['csv']}] });
  if(r.canceled||!r.filePath) return { ok:false, canceled:true };
  fs.writeFileSync(r.filePath, accountsCsv(publicList()));
  return { ok:true, filePath:r.filePath, count:loadAccounts().length };
});
ipcMain.handle('schedules:list', ()=>loadSchedules());
ipcMain.handle('schedules:add', (_e,input)=>{
  const item=cleanSchedule({ ...(input||{}), done:false });
  if(!item) return { ok:false, error:'Message and a valid date/time are required' };
  const list=saveSchedules(loadSchedules().concat(item));
  return { ok:true, schedules:list };
});
ipcMain.handle('schedules:delete', (_e,id)=>({ ok:true, schedules:saveSchedules(loadSchedules().filter(s=>s.id!==id)) }));
async function runDueSchedules(){
  const due=dueSchedules(loadSchedules());
  for(const item of due){
    let result='Sent';
    try{
      const targets=loadAccounts().filter(a=>!item.group||cleanGroup(a.group)===item.group);
      const r=await sendToAllInternal({ message:item.message, group:item.group||null, openClosed:true, pressEnter:item.pressEnter });
      result=r&&r.ok?('Sent '+r.sentCount+'/'+r.total):'Failed';
    }catch(e){ result='Failed: '+((e&&e.message)||'error'); }
    saveSchedules(loadSchedules().map(s=>s.id===item.id?{...s,done:true,doneAt:new Date().toISOString(),result}:s));
    try{ if(Notification.isSupported()) new Notification({title:'MuseDix — Scheduled Message',body:result}).show(); }catch{}
    if(mainWindow&&!mainWindow.isDestroyed()) mainWindow.webContents.send('app:scheduleDone',{id:item.id,result});
  }
}
ipcMain.handle('pin:status', ()=>({ hasPin:!!loadPin(), unlocked:pinUnlocked }));
ipcMain.handle('pin:set', (_e,input)=>{
  const pin=String((input&&input.pin)||''), current=String((input&&input.current)||'');
  const rec=loadPin();
  if(rec && !verifyPin(current,rec)) return { ok:false, error:'Current PIN is wrong' };
  if(!validPin(pin)) return { ok:false, error:'PIN must be 4-8 digits' };
  fs.mkdirSync(path.dirname(pinFile()),{recursive:true});
  fs.writeFileSync(pinFile(),JSON.stringify(hashPin(pin)));
  pinUnlocked=true;
  return { ok:true, hasPin:true };
});
ipcMain.handle('pin:remove', (_e,current)=>{
  const rec=loadPin();
  if(rec && !verifyPin(String(current||''),rec)) return { ok:false, error:'Current PIN is wrong' };
  try{ fs.unlinkSync(pinFile()); }catch{}
  pinUnlocked=true;
  return { ok:true, hasPin:false };
});
ipcMain.handle('pin:unlock', (_e,pin)=>{
  const rec=loadPin();
  if(!rec){ pinUnlocked=true; return { ok:true }; }
  if(verifyPin(String(pin||''),rec)){ pinUnlocked=true; return { ok:true }; }
  return { ok:false, error:'Wrong PIN' };
});
ipcMain.handle('pin:lock', ()=>{ if(loadPin()) pinUnlocked=false; return { ok:true, unlocked:pinUnlocked }; });
// ---- Sync: encrypted profiles (incl. login cookies) for any PC ----
function protectSecret(text){
  try{ if(safeStorage.isEncryptionAvailable()) return 'safe:'+safeStorage.encryptString(String(text)).toString('base64'); }catch{}
  return 'plain:'+Buffer.from(String(text)).toString('base64');
}
function unprotectSecret(v){
  const s=String(v||'');
  try{
    if(s.startsWith('safe:')) return safeStorage.decryptString(Buffer.from(s.slice(5),'base64'));
    if(s.startsWith('plain:')) return Buffer.from(s.slice(6),'base64').toString('utf8');
  }catch{}
  return '';
}
function loadDrive(){ try{ return JSON.parse(fs.readFileSync(driveFile(),'utf8')); }catch{ return {}; } }
function saveDrive(d){ fs.mkdirSync(path.dirname(driveFile()),{recursive:true}); fs.writeFileSync(driveFile(),JSON.stringify(d,null,2)); }
async function collectCookies(accounts){
  const byId={};
  for(const a of accounts){
    try{ byId[a.id]=await session.fromPartition(a.partition).cookies.get({}); }
    catch{ byId[a.id]=[]; }
  }
  return byId;
}
async function buildEncryptedSync(password){
  const accounts=loadAccounts();
  const payload=makeSyncPayload(accounts, loadSettings(), await collectCookies(accounts));
  return encryptSync(payload, password);
}
async function restoreEncryptedSync(file, password, mode){
  const data=parseSyncPayload(decryptSync(file, password));
  let list = mode==='replace' ? [] : loadAccounts();
  let restored=0, cookieCount=0;
  for(const it of data.accounts){
    const acc=createAccount(it, list);
    acc.proxyCountry=it.proxyCountry||null; acc.proxySpeedMs=it.proxySpeedMs;
    acc.tokenHistory=it.tokenHistory; acc.openHistory=it.openHistory; acc.lastOpenedAt=it.lastOpenedAt;
    list.push(acc); restored++;
    const ses=session.fromPartition(acc.partition);
    for(const c of it.cookies){
      try{ await ses.cookies.set({ url:cookieUrl(c), name:c.name, value:c.value, domain:c.domain,
        path:c.path, secure:c.secure, httpOnly:c.httpOnly, expirationDate:c.expirationDate, sameSite:c.sameSite });
        cookieCount++; }catch{}
    }
    try{ await ses.cookies.flushStore(); }catch{}
  }
  saveAccounts(list);
  if(data.settings && Object.keys(data.settings).length)
    saveSettings({ ...loadSettings(), ...data.settings, driveFolder:loadSettings().driveFolder });
  broadcast();
  return { ok:true, restored, cookieCount, total:list.length };
}
function markSynced(where){
  saveSettings({ ...loadSettings(), lastSyncAt:new Date().toISOString(), lastSyncWhere:where });
}
ipcMain.handle('sync:exportFile', async (_e,input)=>{
  const password=String((input&&input.password)||'');
  let enc; try{ enc=await buildEncryptedSync(password); }catch(e){ return { ok:false, error:e.message }; }
  const r=await dialog.showSaveDialog(mainWindow,{ title:'Export Encrypted Sync File',
    defaultPath:'musedix-sync.json', filters:[{name:'MuseDix Sync',extensions:['json']}] });
  if(r.canceled||!r.filePath) return { ok:false, canceled:true };
  fs.writeFileSync(r.filePath, JSON.stringify(enc,null,2));
  markSynced('File export');
  return { ok:true, filePath:r.filePath, count:enc.accountCount };
});
ipcMain.handle('sync:importFile', async (_e,input)=>{
  const r=await dialog.showOpenDialog(mainWindow,{ title:'Import Encrypted Sync File',
    properties:['openFile'], filters:[{name:'MuseDix Sync',extensions:['json']}] });
  if(r.canceled||!r.filePaths[0]) return { ok:false, canceled:true };
  let file; try{ file=JSON.parse(fs.readFileSync(r.filePaths[0],'utf8')); }
  catch{ return { ok:false, error:'Sync file could not be read' }; }
  try{ return await restoreEncryptedSync(file, String((input&&input.password)||''), input&&input.mode); }
  catch(e){ return { ok:false, error:e.message }; }
});
ipcMain.handle('sync:chooseFolder', async ()=>{
  const r=await dialog.showOpenDialog(mainWindow,{ title:'Choose Google Drive Folder', properties:['openDirectory'] });
  if(r.canceled||!r.filePaths[0]) return { ok:false, canceled:true };
  const v=saveSettings({ ...loadSettings(), driveFolder:r.filePaths[0] });
  return { ok:true, driveFolder:v.driveFolder };
});
async function folderSyncNow(password){
  const folder=loadSettings().driveFolder;
  if(!folder) return { ok:false, error:'Choose your Google Drive folder first' };
  const enc=await buildEncryptedSync(password);
  const target=path.join(folder, DRIVE_FILE_NAME);
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(target, JSON.stringify(enc,null,2));
  markSynced('Google Drive folder');
  return { ok:true, filePath:target, count:enc.accountCount };
}
ipcMain.handle('sync:folderNow', async (_e,input)=>{
  try{ return await folderSyncNow(String((input&&input.password)||'')); }
  catch(e){ return { ok:false, error:e.message }; }
});
ipcMain.handle('sync:folderRestore', async (_e,input)=>{
  const folder=loadSettings().driveFolder;
  if(!folder) return { ok:false, error:'Choose your Google Drive folder first' };
  const target=path.join(folder, DRIVE_FILE_NAME);
  let file; try{ file=JSON.parse(fs.readFileSync(target,'utf8')); }
  catch{ return { ok:false, error:'No musedix-sync.json found in that folder yet' }; }
  try{ return await restoreEncryptedSync(file, String((input&&input.password)||''), input&&input.mode); }
  catch(e){ return { ok:false, error:e.message }; }
});
ipcMain.handle('sync:setPassword', (_e,password)=>{
  const pw=String(password||'');
  if(pw.length<6) return { ok:false, error:'Sync password must be at least 6 characters' };
  const d=loadDrive(); d.syncPassword=protectSecret(pw); saveDrive(d);
  return { ok:true };
});
ipcMain.handle('sync:status', ()=>{
  const st=loadSettings(), d=loadDrive();
  return { driveFolder:st.driveFolder, autoBackup:st.autoBackup, autoBackupHours:st.autoBackupHours,
    lastSyncAt:st.lastSyncAt, lastSyncWhere:st.lastSyncWhere,
    hasSyncPassword:!!d.syncPassword, driveConnected:!!d.refreshToken, driveClientId:st.driveClientId };
});
// Google Drive API (appDataFolder) with the user's own OAuth client
async function driveAccessToken(){
  const d=loadDrive(), st=loadSettings();
  if(!d.refreshToken) throw new Error('Google Drive is not connected yet');
  if(d.accessToken && d.accessExpiresAt && Date.now()<d.accessExpiresAt-60000) return unprotectSecret(d.accessToken);
  const body=new URLSearchParams({ client_id:st.driveClientId, client_secret:unprotectSecret(d.clientSecret),
    refresh_token:unprotectSecret(d.refreshToken), grant_type:'refresh_token' });
  const res=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body});
  const j=await res.json().catch(()=>({}));
  if(!res.ok||!j.access_token) throw new Error('Google Drive sign-in expired — connect again');
  d.accessToken=protectSecret(j.access_token); d.accessExpiresAt=Date.now()+((j.expires_in||3600)*1000);
  saveDrive(d);
  return j.access_token;
}
ipcMain.handle('drive:connect', async (_e,input)=>{
  const clientId=String((input&&input.clientId)||'').trim();
  const clientSecret=String((input&&input.clientSecret)||'').trim();
  if(!clientId||!clientSecret) return { ok:false, error:'Enter your Google OAuth Client ID and Client Secret (Google Cloud Console → APIs → Drive API)' };
  saveSettings({ ...loadSettings(), driveClientId:clientId });
  const state=Math.random().toString(36).slice(2);
  return await new Promise(resolve=>{
    const server=http.createServer(async (req,res)=>{
      try{
        const url=new URL(req.url,'http://127.0.0.1');
        if(url.pathname!=='/oauth2callback'){ res.writeHead(404); res.end(); return; }
        const code=url.searchParams.get('code');
        res.writeHead(200,{'Content-Type':'text/html'});
        res.end('<h2>MuseDix is connected to Google Drive. You can close this tab.</h2>');
        server.close();
        if(!code||url.searchParams.get('state')!==state){ resolve({ok:false,error:'Google sign-in was canceled'}); return; }
        const port=server.address().port;
        const body=new URLSearchParams({ code, client_id:clientId, client_secret:clientSecret,
          redirect_uri:'http://127.0.0.1:'+port+'/oauth2callback', grant_type:'authorization_code' });
        const tok=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body});
        const j=await tok.json().catch(()=>({}));
        if(!tok.ok||!j.refresh_token){ resolve({ok:false,error:'Google did not return a refresh token — try Connect again and allow access'}); return; }
        const d=loadDrive();
        d.clientSecret=protectSecret(clientSecret); d.refreshToken=protectSecret(j.refresh_token);
        d.accessToken=protectSecret(j.access_token||''); d.accessExpiresAt=Date.now()+((j.expires_in||3600)*1000);
        saveDrive(d);
        resolve({ ok:true, driveConnected:true });
      }catch(e){ try{server.close();}catch{} resolve({ok:false,error:(e&&e.message)||'Drive connect failed'}); }
    });
    server.listen(0,'127.0.0.1',()=>{
      const port=server.address().port;
      shell.openExternal(driveAuthUrl(clientId,'http://127.0.0.1:'+port+'/oauth2callback',state));
    });
    setTimeout(()=>{ try{server.close();}catch{} resolve({ok:false,error:'Drive connect timed out (3 minutes)'}); },180000);
  });
});
ipcMain.handle('drive:disconnect', ()=>{
  const d=loadDrive(); delete d.refreshToken; delete d.accessToken; delete d.clientSecret; saveDrive(d);
  return { ok:true };
});
async function driveUpload(enc){
  const token=await driveAccessToken();
  const listRes=await fetch("https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name='"+DRIVE_FILE_NAME+"'&fields=files(id,name,modifiedTime)",
    { headers:{ Authorization:'Bearer '+token } });
  const list=await listRes.json().catch(()=>({}));
  const existing=list.files&&list.files[0];
  const boundary='musedix'+Date.now();
  const metadata=existing?{}:{ name:DRIVE_FILE_NAME, parents:['appDataFolder'] };
  const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+
    '\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n'+JSON.stringify(enc)+'\r\n--'+boundary+'--';
  const url=existing
    ? 'https://www.googleapis.com/upload/drive/v3/files/'+existing.id+'?uploadType=multipart'
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
  const res=await fetch(url,{ method:existing?'PATCH':'POST',
    headers:{ Authorization:'Bearer '+token, 'Content-Type':'multipart/related; boundary='+boundary }, body });
  if(!res.ok) throw new Error('Google Drive upload failed (HTTP '+res.status+')');
  return { fileId:existing?existing.id:(await res.json().catch(()=>({}))).id };
}
async function driveDownload(){
  const token=await driveAccessToken();
  const listRes=await fetch("https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name='"+DRIVE_FILE_NAME+"'&fields=files(id,name,modifiedTime)",
    { headers:{ Authorization:'Bearer '+token } });
  const list=await listRes.json().catch(()=>({}));
  const f=list.files&&list.files[0];
  if(!f) throw new Error('No MuseDix sync file in Google Drive yet — Sync Now first');
  const res=await fetch('https://www.googleapis.com/drive/v3/files/'+f.id+'?alt=media',
    { headers:{ Authorization:'Bearer '+token } });
  if(!res.ok) throw new Error('Google Drive download failed (HTTP '+res.status+')');
  return { file:await res.json(), modifiedTime:f.modifiedTime };
}
async function driveSyncNow(password){
  const enc=await buildEncryptedSync(password);
  const r=await driveUpload(enc);
  markSynced('Google Drive');
  return { ok:true, count:enc.accountCount, ...r };
}
ipcMain.handle('drive:syncNow', async (_e,input)=>{
  try{ return await driveSyncNow(String((input&&input.password)||'')); }
  catch(e){ return { ok:false, error:e.message }; }
});
ipcMain.handle('drive:restore', async (_e,input)=>{
  try{
    const { file, modifiedTime }=await driveDownload();
    const r=await restoreEncryptedSync(file, String((input&&input.password)||''), input&&input.mode);
    return { ...r, modifiedTime };
  }catch(e){ return { ok:false, error:e.message }; }
});
async function autoBackupTick(){
  const st=loadSettings();
  if(!st.autoBackup||process.env.MUSEDIX_DEMO) return;
  const d=loadDrive(); const pw=unprotectSecret(d.syncPassword);
  if(!pw) return;
  const last=st.lastSyncAt?new Date(st.lastSyncAt).getTime():0;
  if(Date.now()-last < st.autoBackupHours*3600000) return;
  try{
    if(d.refreshToken) await driveSyncNow(pw);
    else if(st.driveFolder) await folderSyncNow(pw);
  }catch{}
}


app.whenReady().then(() => {
  const prevState=readSessionState();
  const crashed=!!(prevState&&prevState.running&&Array.isArray(prevState.openIds)&&prevState.openIds.length);
  createMainWindow();
  applyTray(); applyStartWithWindows();
  saveSessionState();
  if(crashed && loadSettings().crashRecovery && !process.env.MUSEDIX_DEMO){
    setTimeout(()=>{ for(const id of prevState.openIds){ const a=loadAccounts().find(x=>x.id===id); if(a) openAccount(a).catch(()=>{}); }
      if(mainWindow&&!mainWindow.isDestroyed()) mainWindow.webContents.send('app:recovered',{count:prevState.openIds.length});
    },1200);
  }
  setInterval(()=>{ runDueSchedules().catch(()=>{}); autoBackupTick().catch(()=>{}); },60000);
  setTimeout(()=>{ runDueSchedules().catch(()=>{}); autoBackupTick().catch(()=>{}); },5000);
  if(loadSettings().autoOpenOnStart && !process.env.MUSEDIX_DEMO){
    setTimeout(()=>{ for(const a of loadAccounts().filter(x=>x.autoOpen)) openAccount(a).catch(()=>{}); }, 800);
  }
  let refreshTimer=null;
  const armRefresh=()=>{ clearInterval(refreshTimer); const sec=loadSettings().refreshSeconds;
    if(sec>0) refreshTimer=setInterval(() => scanAllQuota().catch(()=>{}), sec*1000); };
  armRefresh();
  ipcMain.on('settings:refreshChanged', armRefresh);
});
app.on('before-quit', () => { quitting=true;
  try{ fs.writeFileSync(stateFile(), JSON.stringify({ running:false, openIds:[], at:new Date().toISOString() })); }catch{} });
app.on('window-all-closed', () => { if(process.platform !== 'darwin' && !loadSettings().minimizeToTray) app.quit(); });
app.on('activate', () => { if(BrowserWindow.getAllWindows().length === 0) createMainWindow(); });
