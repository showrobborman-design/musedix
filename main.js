'use strict';
const { app, BrowserWindow, ipcMain, session, shell, dialog, Notification } = require('electron');
const fs = require('fs');
const path = require('path');
const { createAccount, renameAccount, deleteAccount } = require('./lib/accounts');
const { parseQuotaText } = require('./lib/quota');
const { parseLoginState } = require('./lib/login');
const { cleanProxy, proxyRules, publicProxy } = require('./lib/proxy');
const { cleanGroup, cleanSettings, isTokenLow, makeBackup, parseBackup } = require('./lib/features');
const { generateLicenseKey, validateLicenseKey, normalizeLicenseKey } = require('./lib/license');
const { appendHistory, cleanWindowBounds, parseProxyList, assignProxies, healthSummary, parseUpdateManifest } = require('./lib/v12');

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
      { id:'demo1', name:'Muse 1', note:'Main account — daily work', group:'Work', autoOpen:true, pinned:true, tokenHistory:[{at:new Date(Date.now()-6*864e5).toISOString(),percent:96,label:'96% quota left'},{at:new Date(Date.now()-4*864e5).toISOString(),percent:88,label:'88% quota left'},{at:new Date(Date.now()-2*864e5).toISOString(),percent:79,label:'79% quota left'},{at:now,percent:72,label:'72% quota left'}], url:'https://muse.ai', color:'#f5c542', proxy:{type:'http',host:'proxy.example.com',port:8080,username:'demo',hasPassword:true}, isOpen:true, lastOpenedAt:now, quota:{found:true,label:'72% quota left',remainingText:'72%',percentRemaining:72,detail:'Demo preview',checkedAt:now,live:true}, login:{state:'in',label:'Logged in',detail:'Demo preview',checkedAt:now,live:true} },
      { id:'demo2', name:'Muse 2', note:'Work account', group:'Work', autoOpen:false, pinned:false, tokenHistory:[{at:new Date(Date.now()-3*864e5).toISOString(),percent:64,label:''},{at:new Date(Date.now()-864e5).toISOString(),percent:52,label:''},{at:now,percent:41,label:'12.5K tokens left'}], url:'https://muse.ai', color:'#2dd4bf', proxy:null, isOpen:true, lastOpenedAt:now, quota:{found:true,label:'12.5K tokens left',remainingText:'12.5K',percentRemaining:41,detail:'Demo preview',checkedAt:now,live:true}, login:{state:'out',label:'Not logged in',detail:'Demo preview',checkedAt:now,live:true} },
      { id:'demo3', name:'Muse 3', note:'Backup account', group:'Personal', autoOpen:true, pinned:false, tokenHistory:[], url:'https://muse.ai', color:'#a78bfa', proxy:{type:'socks5',host:'127.0.0.1',port:1080,username:'',hasPassword:false}, isOpen:false, lastOpenedAt:null, quota:null, login:{state:'checking',label:'Checking',detail:'Demo preview',checkedAt:now,live:false} }
    ];
  }
  return loadAccounts().map(a => {
    const isOpen = accountWindows.has(a.id) && !accountWindows.get(a.id).isDestroyed();
    return { ...a, group: cleanGroup(a.group), autoOpen: !!a.autoOpen, pinned: !!a.pinned, tokenHistory: Array.isArray(a.tokenHistory)?a.tokenHistory:[], proxy: publicProxy(a.proxy), isOpen,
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
  const list = loadAccounts().map(a => a.id===account.id ? { ...a, lastOpenedAt: new Date().toISOString() } : a);
  saveAccounts(list);
  win.on('closed', () => {
    accountWindows.delete(account.id);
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
  try {
    const text = await Promise.race([
      (async()=>{ await win.loadURL('https://api.ipify.org?format=json'); return await win.webContents.executeJavaScript('document.body.innerText'); })(),
      new Promise((_,rej)=>setTimeout(()=>rej(new Error('Proxy test timed out (15s)')),15000))
    ]);
    let ip=''; try{ ip=JSON.parse(text).ip||''; }catch{}
    return { ok:true, ip, label: proxy ? proxy.type+'://'+proxy.host+':'+proxy.port : 'Direct' };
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
      detail:(t.label||(acc.proxy.host+':'+acc.proxy.port))+(t.ok?(t.ip?' · IP '+t.ip:' · works'):' · '+(t.error||'failed')) });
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
ipcMain.handle('settings:set', (_e, patch) => { const v=saveSettings({ ...loadSettings(), ...(patch||{}) }); ipcMain.emit('settings:refreshChanged'); return v; });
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
ipcMain.handle('accounts:sendToAll', async (_e, input) => {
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
});
ipcMain.handle('app:info' , () => ({ version: app.getVersion(), dataDir: app.getPath('userData') }));
ipcMain.handle('app:openDataDir', () => shell.openPath(app.getPath('userData')));

app.whenReady().then(() => {
  createMainWindow();
  if(loadSettings().autoOpenOnStart && !process.env.MUSEDIX_DEMO){
    setTimeout(()=>{ for(const a of loadAccounts().filter(x=>x.autoOpen)) openAccount(a).catch(()=>{}); }, 800);
  }
  let refreshTimer=null;
  const armRefresh=()=>{ clearInterval(refreshTimer); const sec=loadSettings().refreshSeconds;
    if(sec>0) refreshTimer=setInterval(() => scanAllQuota().catch(()=>{}), sec*1000); };
  armRefresh();
  ipcMain.on('settings:refreshChanged', armRefresh);
});
app.on('window-all-closed', () => { if(process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if(BrowserWindow.getAllWindows().length === 0) createMainWindow(); });
