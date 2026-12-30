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
const { suggestAlternative, loginCheckDue, loginCheckSummary, makeRestorePoint, cleanRestorePoints,
  addRestorePoint, restorePointMeta, parseUpdateDownload, downloadPercent,
  recordProxyResult, effectiveProxy } = require('./lib/v14');
const crypto = require('crypto');
const dns = require('dns');
const { cleanFingerprint, effectiveUa, fingerprintScript, RESOLUTIONS, healthScore, riskWarnings,
  totpCode, cleanVaultEntries, encryptVault, decryptVault, cleanActivity, addActivity,
  cleanTeam, makeInviteCode, parseAutomationText, cleanAutomation, mergeAccounts, formatBytes,
  idleDue, makeApiToken, cleanCookiesExport, makeKeyFile, readKeyFile, appendLoginLocation } = require('./lib/v15');
const { cleanOpenTogether, pickClosedAccounts } = require('./lib/openTogether');
const { applyZipUpdate } = require('./lib/updateApply');
const { cleanWindowTheme, cleanBrowserChoice, resolveBrowserPath, externalBrowserArgs } = require('./lib/windowTheme');
const { PCLOUD_FILE_NAME, PCLOUD_FOLDER_NAME, pcloudAuthUrl, parsePcloudCallback, pcloudApiUrl, pcloudResult, pcloudDownloadUrl } = require('./lib/pcloud');
const { spawn } = require('child_process');
const lastActiveAt = new Map(); // accountId -> ms (idle close / memory saver)
let lastMainActiveAt = Date.now();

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
  const suggestion = st.suggestOnLow ? suggestAlternative(publicList(), acc.id, st.lowTokenThreshold) : null;
  try{ if(Notification.isSupported()) new Notification({ title:'MuseDix — Tokens Low',
    body: acc.name + ': ' + quota.label + ' (' + quota.percentRemaining + '% left)'
      + (suggestion ? ' — switch to ' + suggestion.name + ' (' + suggestion.percentRemaining + '% left)' : '') }).show(); }catch{}
  if(mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('app:tokenLow',
    { id:acc.id, name:acc.name, label:quota.label, percentRemaining:quota.percentRemaining, suggestion });
}
function publicList(){
  if(process.env.MUSEDIX_DEMO){
    const now = new Date().toISOString();
    return [
      { id:'demo1', fingerprint:{enabled:true,profileName:'Windows Chrome 131',uaPreset:'chrome-win',timezone:'Asia/Dhaka',language:'en-US',webrtcBlock:true,canvasNoise:true,resolution:'1920x1080',deviceName:'DESKTOP-SB',hardwareConcurrency:8,deviceMemory:8}, bookmarks:[{title:'Muse',url:'https://muse.ai'}], sharedWith:[], dataUsageBytes:52428800, dataUsageLabel:'50 MB', loginLocations:[{at:now,ip:'103.0.0.1',country:'Bangladesh',code:'BD'}], health:{score:72,grade:'Good',reasons:['Tokens low']}, risks:['Tokens almost finished'], name:'Muse 1', note:'Main account — daily work', group:'Work', autoOpen:true, pinned:true, tokenHistory:[{at:new Date(Date.now()-6*864e5).toISOString(),percent:96,label:'96% quota left'},{at:new Date(Date.now()-4*864e5).toISOString(),percent:88,label:'88% quota left'},{at:new Date(Date.now()-2*864e5).toISOString(),percent:79,label:'79% quota left'},{at:now,percent:12,label:'12% quota left'}], url:'https://muse.ai', color:'#f5c542', proxy:{type:'http',host:'proxy.example.com',port:8080,username:'demo',hasPassword:true}, isOpen:true, lastOpenedAt:now, tag:'VIP', proxyCountry:{code:'BD',name:'Bangladesh'}, proxySpeedMs:420, openHistory:[now], quota:{found:true,label:'12% quota left',remainingText:'12%',percentRemaining:12,detail:'Demo preview',checkedAt:now,live:true}, login:{state:'in',label:'Logged in',detail:'Demo preview',checkedAt:now,live:true} },
      { id:'demo2', fingerprint:{enabled:false}, bookmarks:[], sharedWith:['Team'], dataUsageBytes:12582912, dataUsageLabel:'12 MB', loginLocations:[], health:{score:100,grade:'Excellent',reasons:[]}, risks:[], name:'Muse 2', note:'Work account', group:'Work', autoOpen:false, pinned:false, tokenHistory:[{at:new Date(Date.now()-3*864e5).toISOString(),percent:64,label:''},{at:new Date(Date.now()-864e5).toISOString(),percent:52,label:''},{at:now,percent:41,label:'12.5K tokens left'}], url:'https://muse.ai', color:'#2dd4bf', proxy:null, isOpen:true, lastOpenedAt:now, tag:'Client', openHistory:[now], quota:{found:true,label:'86% quota left',remainingText:'86%',percentRemaining:86,detail:'Demo preview',checkedAt:now,live:true}, login:{state:'in',label:'Logged in',detail:'Demo preview',checkedAt:now,live:true} },
      { id:'demo3', fingerprint:{enabled:false}, bookmarks:[], sharedWith:[], dataUsageBytes:0, dataUsageLabel:'0 B', loginLocations:[], health:{score:45,grade:'Risky',reasons:['Proxy dead / disabled']}, risks:['Dead proxy auto-disabled — account is on Direct now'], proxyChain:[{type:'socks5',host:'127.0.0.1',port:1080}], name:'Muse 3', note:'Backup account', group:'Personal', autoOpen:true, pinned:false, tokenHistory:[], url:'https://muse.ai', color:'#a78bfa', proxy:{type:'socks5',host:'127.0.0.1',port:1080,username:'',hasPassword:false}, proxyDisabled:true, proxyFailCount:3, isOpen:false, lastOpenedAt:null, tag:'', openHistory:[], quota:null, login:{state:'checking',label:'Checking',detail:'Demo preview',checkedAt:now,live:false} }
    ];
  }
  return loadAccounts().map(a => {
    const isOpen = accountWindows.has(a.id) && !accountWindows.get(a.id).isDestroyed();
    return { ...a, fingerprint:cleanFingerprint(a.fingerprint), bookmarks:a.bookmarks||[], proxyChain:a.proxyChain||[], sharedWith:a.sharedWith||[], downloadFolder:a.downloadFolder||'', extensionNote:a.extensionNote||'', dataUsageBytes:a.dataUsageBytes||0, dataUsageLabel:formatBytes(a.dataUsageBytes||0), loginLocations:a.loginLocations||[], health:healthScore(a,loadSettings().lowTokenThreshold), risks:riskWarnings(a,loadAccounts()), tag:a.tag||'', openHistory:Array.isArray(a.openHistory)?a.openHistory:[], group: cleanGroup(a.group), autoOpen: !!a.autoOpen, pinned: !!a.pinned, tokenHistory: Array.isArray(a.tokenHistory)?a.tokenHistory:[], proxy: publicProxy(a.proxy), isOpen,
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
let checkStopRequested=false;
async function scanAllQuota(){
  checkStopRequested=false;
  const results = [];
  for(const id of [...accountWindows.keys()]){
    if(checkStopRequested) break;
    results.push(await scanQuota(id).catch(()=>({ok:false})));
  }
  return { results, stopped:checkStopRequested };
}
ipcMain.handle('accounts:stopCheck',()=>{ checkStopRequested=true; return { ok:true, stopped:true }; });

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
  mainWindow.webContents.once('did-finish-load', ()=>applyZoom());
  if(process.env.MUSEDIX_SCREENSHOT){
    mainWindow.webContents.once('did-finish-load', async () => {
      await new Promise(r => setTimeout(r, 900));
      if(process.env.MUSEDIX_SCREENSHOT_PRO){
        await mainWindow.webContents.executeJavaScript("document.getElementById('proBtn').click()").catch(()=>{});
        await new Promise(r => setTimeout(r, 900));
      }
      if(process.env.MUSEDIX_SCREENSHOT_SETTINGS){
        await mainWindow.webContents.executeJavaScript("document.getElementById('settingsBtn').click()").catch(()=>{});
        await new Promise(r => setTimeout(r, 900));
      }
      if(process.env.MUSEDIX_SCREENSHOT_MENU_HIDDEN){
        await mainWindow.webContents.executeJavaScript("document.getElementById('menuToggle').click()").catch(()=>{});
        await new Promise(r => setTimeout(r, 600));
      }
      if(process.env.MUSEDIX_SCREENSHOT_JS){
        await mainWindow.webContents.executeJavaScript(process.env.MUSEDIX_SCREENSHOT_JS).catch(()=>{});
        await new Promise(r => setTimeout(r, 700));
      }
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
  // v1.5.3 Browser Choice: external browser = separate profile folder per
  // account, separate login. Built-in session does not carry over.
  const bc=cleanBrowserChoice(loadSettings().browserChoice);
  if(bc.mode!=='builtin' && !process.env.MUSEDIX_DEMO){
    const exe=resolveBrowserPath(bc, process.platform, process.env, x=>fs.existsSync(x));
    if(!exe) return { ok:false, error:'External browser not found — check Settings → Browser Choice path, or switch to Built-in' };
    const profileDir=path.join(app.getPath('userData'),'external-profiles',String(account.id).replace(/[^a-zA-Z0-9_-]/g,'_'));
    try{ fs.mkdirSync(profileDir,{recursive:true});
      const child=spawn(exe, externalBrowserArgs(profileDir, account.url), {detached:true, stdio:'ignore'});
      child.unref();
    }catch(e){ return { ok:false, error:'Could not start external browser: '+e.message }; }
    const nowIso=new Date().toISOString();
    saveAccounts(loadAccounts().map(a=>a.id===account.id?{...a,lastOpenedAt:nowIso,openHistory:appendOpenHistory(a.openHistory,nowIso)}:a));
    logActivity('Account opened (external browser)', account.name);
    broadcast();
    return { ok:true, external:true };
  }
  const existing = accountWindows.get(account.id);
  if(existing && !existing.isDestroyed()){ existing.focus(); return { ok: true, focused: true }; }
  // Separate partition per account = separate cookies / localStorage / cache / login session
  const ses = session.fromPartition(account.partition);
  await applyProxy(ses, effectiveProxy(account, loadSettings().deadProxyAutoDisable)); // dead proxy auto-disabled -> Direct
  const fp = cleanFingerprint(account.fingerprint);
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(
    perm==='geolocation' && fp.enabled && fp.geoLat!=null ? true : false)); // clipboard/camera/etc denied
  // Language spoof: real Accept-Language header for this profile
  if(fp.enabled && fp.language){
    ses.webRequest.onBeforeSendHeaders((details, cb2) => {
      details.requestHeaders['Accept-Language'] = fp.language + ',' + fp.language.split('-')[0] + ';q=0.9';
      cb2({ requestHeaders: details.requestHeaders });
    });
  }
  // Network monitor + data usage per account (content-length based, approximate)
  if(loadSettings().pro.networkMonitor && !ses.__musedixMonitor){
    ses.__musedixMonitor = true;
    ses.webRequest.onCompleted((details) => {
      try{
        const len = Number(((details.responseHeaders||{})['content-length']||[])[0])||0;
        if(len>0) saveAccounts(loadAccounts().map(a=>a.id===account.id
          ? {...a, dataUsageBytes:(a.dataUsageBytes||0)+len} : a));
      }catch{}
    });
  }
  // Download folder per account
  if(!ses.__musedixDownload){
    ses.__musedixDownload = true;
    ses.on('will-download', (_e, item) => {
      const accNow = loadAccounts().find(a=>a.id===account.id);
      if(accNow && accNow.downloadFolder){
        try{ fs.mkdirSync(accNow.downloadFolder,{recursive:true});
          item.setSavePath(path.join(accNow.downloadFolder, item.getFilename())); }catch{}
      }
    });
  }
  const bounds = cleanWindowBounds(account.windowBounds);
  const resSize = fp.enabled && fp.resolution ? RESOLUTIONS[fp.resolution] : null;
  const win = new BrowserWindow({
    width: resSize?resSize[0]:(bounds?bounds.width:1280), height: resSize?resSize[1]:(bounds?bounds.height:860),
    x: bounds?bounds.x:undefined, y: bounds?bounds.y:undefined, minWidth: 900, minHeight: 600,
    backgroundColor: '#0b1020', title: 'MuseDix — ' + account.name,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { partition: account.partition, contextIsolation: true, nodeIntegration: false, sandbox: true,
      backgroundThrottling: loadSettings().pro.memorySaver || loadSettings().pro.cpuLimitPercent<100 }
  });
  win.setMenuBarVisibility(false);
  try{ win.webContents.setZoomFactor(cleanWindowTheme(loadSettings().windowTheme).zoom/100); }catch{}
  const ua = effectiveUa(fp);
  if(ua) win.webContents.setUserAgent(ua); // real UA for this profile
  lastActiveAt.set(account.id, Date.now());
  win.on('focus', ()=>lastActiveAt.set(account.id, Date.now()));
  win.webContents.on('did-navigate', ()=>lastActiveAt.set(account.id, Date.now()));
  if(bounds && bounds.maximized) win.maximize();
  let boundsTimer=null;
  const saveBounds=()=>{ clearTimeout(boundsTimer); boundsTimer=setTimeout(()=>{
    if(win.isDestroyed()) return;
    const b=cleanWindowBounds({ ...win.getBounds(), maximized: win.isMaximized() });
    if(b) saveAccounts(loadAccounts().map(a=>a.id===account.id?{...a,windowBounds:b}:a));
  },400); };
  win.on('resize',saveBounds); win.on('move',saveBounds); win.on('maximize',saveBounds); win.on('unmaximize',saveBounds);
  attachProxyAuth(win, effectiveProxy(account, loadSettings().deadProxyAutoDisable));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if(/^https?:\/\//i.test(url)){ win.loadURL(url); }
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if(!/^https?:\/\//i.test(url)) e.preventDefault(); });
  setChecking(account.id);
  win.loadURL(account.url);
  const fpScript = fingerprintScript(fp);
  if(fpScript) win.webContents.on('did-finish-load', () =>
    win.webContents.executeJavaScript(fpScript, true).catch(()=>{}));
  if(fp.enabled && fp.geoLat!=null && fp.geoLng!=null){
    try{ win.webContents.debugger.attach('1.3');
      win.webContents.debugger.sendCommand('Emulation.setGeolocationOverride',
        { latitude:fp.geoLat, longitude:fp.geoLng, accuracy:50 }).catch(()=>{});
    }catch{}
  }
  const queueScan = () => setTimeout(() => scanQuota(account.id).catch(()=>{}), 1800);
  win.webContents.on('did-finish-load', queueScan);
  win.webContents.on('did-navigate-in-page', queueScan);
  accountWindows.set(account.id, win);
  const nowIso=new Date().toISOString(); const list = loadAccounts().map(a => a.id===account.id ? { ...a, lastOpenedAt: nowIso, openHistory: appendOpenHistory(a.openHistory, nowIso) } : a); saveSessionState();
  saveAccounts(list);
  win.on('closed', () => {
    accountWindows.delete(account.id); lastActiveAt.delete(account.id); saveSessionState(); logActivity('Account closed', account.name);
    saveAccounts(loadAccounts().map(a => a.id===account.id ? { ...a,
      quota: a.quota ? { ...a.quota, live:false } : a.quota,
      login: a.login ? { ...a.login, live:false } : a.login } : a));
    broadcast();
  });
  logActivity('Account opened', account.name);
  broadcast();
  return { ok: true };
}

ipcMain.handle('accounts:list', () => publicList());
ipcMain.handle('accounts:add', (_e, input) => {
  const list = loadAccounts();
  const acc = createAccount(input, list);
  list.push(acc); saveAccounts(list); broadcast(); queueAutoSync();
  return { ...acc, proxy: publicProxy(acc.proxy) };
});
ipcMain.handle('accounts:update', async (_e, id, patch) => {
  const list = renameAccount(loadAccounts(), id, patch || {});
  saveAccounts(list);
  const acc = list.find(a=>a.id===id);
  if(acc) await applyProxy(session.fromPartition(acc.partition), acc.proxy||null).catch(()=>{});
  broadcast(); queueAutoSync();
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
  broadcast(); queueAutoSync();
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
    saveAccounts(loadAccounts().map(a=>a.id===id?recordProxyResult(
      {...a,proxyCountry:t.country||a.proxyCountry||null,proxySpeedMs:t.ok&&t.speedMs!=null?t.speedMs:a.proxySpeedMs},
      t.ok, loadSettings().proxyFailThreshold):a));
    const after=loadAccounts().find(a=>a.id===id);
    if(after&&after.proxyDisabled) checks.push({name:'Dead proxy',status:'warn',
      detail:'Auto-disabled after '+after.proxyFailCount+' failed checks — account now uses Direct. Edit the proxy or re-enable it to try again.'});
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
    const manifest = await res.json(); lastUpdateManifest = manifest;
    const info = parseUpdateManifest(manifest, current);
    return { ok:true, ...info };
  }catch(e){ return { ok:false, currentVersion:current, error:(e&&e.message)||'Update check failed' }; }
});
// ---- v1.4.0: remote update download + install prompt ----
let lastUpdateManifest=null;
ipcMain.handle('app:downloadUpdate', async () => {
  const url=loadSettings().updateUrl;
  if(!url) return { ok:false, error:'Set an update URL in Settings first' };
  let manifest=lastUpdateManifest;
  try{
    const res=await fetch(url,{signal:AbortSignal.timeout(12000),headers:{'cache-control':'no-cache'}});
    if(!res.ok) return { ok:false, error:'Update server replied HTTP '+res.status };
    manifest=await res.json(); lastUpdateManifest=manifest;
  }catch(e){ return { ok:false, error:(e&&e.message)||'Update check failed' }; }
  const info=parseUpdateManifest(manifest, app.getVersion());
  if(!info.updateAvailable) return { ok:true, upToDate:true, ...info };
  const dl=parseUpdateDownload(manifest);
  if(!dl.ok) return { ok:false, ...info, error:dl.error };
  const dir=path.join(app.getPath('userData'),'updates');
  fs.mkdirSync(dir,{recursive:true});
  const filePath=path.join(dir, dl.fileName);
  try{
    const res=await fetch(dl.url,{signal:AbortSignal.timeout(600000)});
    if(!res.ok||!res.body) return { ok:false, error:'Download failed (HTTP '+res.status+')' };
    const total=Number(res.headers.get('content-length'))||0;
    const hash=crypto.createHash('sha256');
    const out=fs.createWriteStream(filePath);
    let received=0;
    for await (const chunk of res.body){
      received+=chunk.length; hash.update(chunk);
      if(!out.write(chunk)) await new Promise(r=>out.once('drain',r));
      if(mainWindow&&!mainWindow.isDestroyed())
        mainWindow.webContents.send('app:updateProgress',{received,total,percent:downloadPercent(received,total)});
    }
    await new Promise((res2,rej)=>out.end(err=>err?rej(err):res2()));
    if(dl.sha256&&hash.digest('hex')!==dl.sha256){ try{fs.unlinkSync(filePath);}catch{}
      return { ok:false, error:'Downloaded update failed the SHA-256 check — file deleted' }; }
  }catch(e){ return { ok:false, error:(e&&e.message)||'Download failed' }; }
  return { ok:true, downloaded:true, ...info, filePath, fileName:dl.fileName, isExe:dl.isExe };
});
ipcMain.handle('app:installUpdate', async (_e,filePath)=>{
  const fp=String(filePath||'');
  const dir=path.join(app.getPath('userData'),'updates');
  if(!fp.startsWith(dir)||!fs.existsSync(fp)) return { ok:false, error:'Update file not found — download it again' };
  if(/\.exe$/i.test(fp)){ const err=await shell.openPath(fp);
    return err?{ok:false,error:err}:{ok:true,launched:true}; }
  if(/\.zip$/i.test(fp)){
    // v1.5.5 auto-apply: extract (nested musedix-main handled), copy app
    // files into the app folder. userData/accounts/profiles never touched.
    const r=await applyZipUpdate(fp, app.getAppPath(), app.getPath('userData'));
    if(r.ok) return r;
    shell.showItemInFolder(fp); // fallback: old manual behaviour
    return { ...r, openedFolder:true };
  }
  shell.showItemInFolder(fp);
  return { ok:true, openedFolder:true };
});
ipcMain.handle('app:restartApp', async ()=>{
  app.relaunch();
  setTimeout(()=>app.exit(0), 300);
  return { ok:true };
});
ipcMain.handle('app:openExternal', (_e, url) => {
  if(/^https?:\/\//i.test(String(url||''))) return shell.openExternal(String(url)).then(()=>({ok:true}));
  return { ok:false, error:'Invalid link' };
});
ipcMain.handle('settings:get', () => loadSettings());
// v1.5.3 Window & Glass Theme: zoom applies to main + open account windows
function applyZoom(){
  const z=cleanWindowTheme(loadSettings().windowTheme).zoom/100;
  try{ if(mainWindow&&!mainWindow.isDestroyed()) mainWindow.webContents.setZoomFactor(z); }catch{}
  for(const w of accountWindows.values()) try{ if(w&&!w.isDestroyed()) w.webContents.setZoomFactor(z); }catch{}
}
ipcMain.handle('settings:set', (_e, patch) => { const v=saveSettings({ ...loadSettings(), ...(patch||{}) });
  ipcMain.emit('settings:refreshChanged'); applyTray(); applyStartWithWindows(v); applyZoom(); try{startApi();}catch{} return v; });
// v1.5.3 Browser Choice: browse for chrome.exe + report the active path
ipcMain.handle('browser:browse', async()=>{
  const r=await dialog.showOpenDialog(mainWindow,{ title:'Choose browser executable (chrome.exe)',
    properties:['openFile'], filters:[{name:'Browser executable',extensions:['exe','app','*']}] });
  if(r.canceled||!r.filePaths[0]) return {ok:false,canceled:true};
  return {ok:true,path:r.filePaths[0]};
});
ipcMain.handle('browser:activePath', (_e,choice)=>{
  const c=cleanBrowserChoice(choice||loadSettings().browserChoice);
  if(c.mode==='builtin') return {ok:true,mode:c.mode,path:'',label:'Built-in MuseDix browser'};
  const p=resolveBrowserPath(c, process.platform, process.env, x=>fs.existsSync(x));
  return {ok:true,mode:c.mode,path:p,label:p||'Not found — check the path or use Browse'};
});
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
  if(mode==='replace') createRestorePoint('Auto — before backup replace');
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
  list.push(acc); saveAccounts(list); broadcast(); queueAutoSync();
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
  if(mode==='replace') createRestorePoint('Auto — before sync replace');
  let list = mode==='replace' ? [] : loadAccounts();
  let restored=0, cookieCount=0;
  // Sync conflict merge: same-name accounts merge instead of duplicating
  const mergeInfo = mode==='replace' ? {conflicts:[]} : mergeAccounts(list, data.accounts);
  const conflictNames = new Set((mergeInfo.conflicts||[]).map(c=>String(c.name).toLowerCase()));
  for(const it of data.accounts){
    if(conflictNames.has(String(it.name).toLowerCase())){
      const merged = mergeInfo.merged.find(a=>String(a.name).toLowerCase()===String(it.name).toLowerCase());
      if(merged) list = list.map(a=>a.id===merged.id?{...a,bookmarks:merged.bookmarks,sharedWith:merged.sharedWith}:a);
      restored++; continue;
    }
    const acc=createAccount(it, list);
    acc.proxyCountry=it.proxyCountry||null; acc.proxySpeedMs=it.proxySpeedMs;
    acc.tokenHistory=it.tokenHistory; acc.openHistory=it.openHistory; acc.lastOpenedAt=it.lastOpenedAt;
    acc.loginLocations=it.loginLocations||[];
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
    saveSettings({ ...loadSettings(), ...data.settings, driveFolder:loadSettings().driveFolder, pcloudFolder:loadSettings().pcloudFolder, pcloudClientId:loadSettings().pcloudClientId });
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
    hasSyncPassword:!!d.syncPassword, driveConnected:!!d.refreshToken, driveClientId:st.driveClientId,
    pcloudConnected:!!d.pcloudToken, pcloudEmail:d.pcloudEmail||'', pcloudClientId:st.pcloudClientId, pcloudFolder:st.pcloudFolder };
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

// ---- pCloud sync (v1.6.0): same encrypted payload, user's own pCloud ----
// OAuth token flow with the user's own pCloud app Client ID (no secret in
// this public repo). Token is stored encrypted on this PC only. The pCloud
// desktop-folder option needs no app registration at all.
async function pcloudApi(method, params, options){
  const d=loadDrive(); const token=unprotectSecret(d.pcloudToken);
  if(!token) throw new Error('pCloud is not connected yet');
  const q={ ...(params||{}) };
  const headers={ ...((options&&options.headers)||{}) };
  if(d.pcloudAuthKind==='session') q.auth=token; else headers.Authorization='Bearer '+token;
  const res=await fetch(pcloudApiUrl(d.pcloudHost, method, q), { ...(options||{}), headers });
  const j=await res.json().catch(()=>null);
  if(!j) throw new Error('pCloud replied HTTP '+res.status);
  return pcloudResult(j, method);
}
async function pcloudFolderId(){
  const j=await pcloudApi('createfolderifnotexists', { path:'/'+PCLOUD_FOLDER_NAME });
  const id=j.metadata&&j.metadata.folderid;
  if(id==null) throw new Error('pCloud folder could not be created');
  return id;
}
async function pcloudUpload(enc){
  const folderid=await pcloudFolderId();
  const form=new FormData();
  form.append('file', new Blob([JSON.stringify(enc,null,2)],{type:'application/json'}), PCLOUD_FILE_NAME);
  const j=await pcloudApi('uploadfile', { folderid, nopartial:1 }, { method:'POST', body:form });
  const meta=Array.isArray(j.metadata)?j.metadata[0]:j.metadata;
  return { fileId:meta&&meta.fileid };
}
async function pcloudBackupExists(){
  // Single fixed folder + file: check first, reuse forever, never duplicate.
  try{
    const j=await pcloudApi('listfolder', { path:'/'+PCLOUD_FOLDER_NAME });
    const contents=(j.metadata&&j.metadata.contents)||[];
    return contents.some(f=>!f.isfolder && f.name===PCLOUD_FILE_NAME);
  }catch{ return false; }
}
async function pcloudDownload(){
  const j=await pcloudApi('getfilelink', { path:'/'+PCLOUD_FOLDER_NAME+'/'+PCLOUD_FILE_NAME });
  const res=await fetch(pcloudDownloadUrl(j));
  if(!res.ok) throw new Error('pCloud download failed (HTTP '+res.status+')');
  return { file:await res.json() };
}
async function pcloudSyncNow(password){
  const enc=await buildEncryptedSync(password);
  const r=await pcloudUpload(enc);
  markSynced('pCloud');
  return { ok:true, count:enc.accountCount, ...r };
}

// In-app pCloud login panel: email + password go only to pCloud over HTTPS
// (form POST, never in a URL, never stored/logged here). Only the returned
// auth token is kept, encrypted on this PC.
async function pcloudLogin(email, password, code, region){
  const hosts = region==='eu' ? ['eapi.pcloud.com'] : region==='us' ? ['api.pcloud.com'] : ['api.pcloud.com','eapi.pcloud.com'];
  let lastError='pCloud login failed';
  for(const host of hosts){
    const body=new URLSearchParams({ getauth:'1', logout:'1', username:email, password,
      device:'MuseDix', authexpire:String(365*24*3600), authinactiveexpire:String(90*24*3600) });
    if(code) body.set('code', code);
    let j=null;
    try{
      const res=await fetch('https://'+host+'/userinfo', { method:'POST', body });
      j=await res.json().catch(()=>null);
    }catch(e){ lastError=(e&&e.message)||lastError; continue; }
    if(j && j.result===0 && j.auth){
      const d=loadDrive();
      d.pcloudToken=protectSecret(j.auth); d.pcloudHost=host; d.pcloudAuthKind='session';
      d.pcloudEmail=email; d.pcloudUid=j.userid?String(j.userid):'';
      saveDrive(d);
      return { ok:true, pcloudConnected:true, email };
    }
    lastError=(j&&(j.error||j.errormessage))||lastError;
    // Wrong-region accounts fail on the first host; try the other once.
    // A 2FA rejection is reported back so the UI can ask for the code.
    if(/two|2fa|code|verification/i.test(lastError))
      return { ok:false, needsCode:true, error:'pCloud asked for a verification code — enter the code and log in again. If it still fails, use Choose pCloud Folder below.' };
  }
  return { ok:false, error:'pCloud login failed: '+lastError };
}
ipcMain.handle('pcloud:login', async (_e,input)=>{
  const email=String((input&&input.email)||'').trim();
  const password=String((input&&input.password)||'');
  if(!email||!password) return { ok:false, error:'Enter your pCloud email and password' };
  const r=await pcloudLogin(email, password, String((input&&input.code)||'').trim(), String((input&&input.region)||'auto'));
  if(!r.ok) return r;
  // Automatic first sync: existing backup on pCloud -> load it; none -> upload current.
  const pw=String((input&&input.syncPassword)||'') || unprotectSecret(loadDrive().syncPassword);
  if(!pw) return { ...r, autoSync:'needs-sync-password',
    note:'Logged in to pCloud. Enter a sync password above, save it, then Sync Now — or Restore if a backup already exists.' };
  try{
    if(await pcloudBackupExists()){
      const { file }=await pcloudDownload();
      const restored=await restoreEncryptedSync(file, pw, 'merge');
      markSynced('pCloud');
      return { ...r, autoSync:'restored', ...restored };
    }
    // No folder/backup yet: upload creates the MuseDix folder once
    // (createfolderifnotexists) and the single sync file inside it.
    const up=await pcloudSyncNow(pw);
    return { ...r, autoSync:'uploaded', count:up.count };
  }catch(e){
    return { ...r, autoSync:'failed', error:e.message };
  }
});
// Auto-sync shortly after account changes (when Auto backup is on).
let autoSyncTimer=null;
function queueAutoSync(){
  const st=loadSettings(); if(!st.autoBackup) return;
  clearTimeout(autoSyncTimer);
  autoSyncTimer=setTimeout(async()=>{
    try{
      const d=loadDrive(); const pw=unprotectSecret(d.syncPassword); if(!pw) return;
      if(d.pcloudToken) await pcloudSyncNow(pw);
      else if(st.pcloudFolder) await pcloudFolderSyncNow(pw);
      else if(d.refreshToken) await driveSyncNow(pw);
      else if(st.driveFolder) await folderSyncNow(pw);
    }catch{}
  }, 30000);
}

ipcMain.handle('pcloud:connect', async (_e,input)=>{
  const clientId=String((input&&input.clientId)||'').trim();
  if(!clientId) return { ok:false, error:'Enter your pCloud app Client ID first (docs.pcloud.com → My Applications → create app), or use Choose pCloud Folder below — no app needed' };
  saveSettings({ ...loadSettings(), pcloudClientId:clientId });
  const state=crypto.randomBytes(12).toString('hex');
  return await new Promise(resolve=>{
    let done=false; const finish=(r)=>{ if(done) return; done=true; try{server.close();}catch{} resolve(r); };
    const server=http.createServer((req,res)=>{
      try{
        const url=new URL(req.url,'http://127.0.0.1');
        if(url.pathname==='/pcloud-callback'){
          // Token arrives in the URL fragment, which browsers never send to a
          // server — this page forwards it to /pcloud-token on this PC only.
          res.writeHead(200,{'Content-Type':'text/html'});
          res.end('<h2>MuseDix is connecting to pCloud…</h2><script>fetch("/pcloud-token?"+location.hash.slice(1)).then(function(){document.body.innerHTML="<h2>MuseDix is connected to pCloud. You can close this tab.</h2>";});</script>');
          return;
        }
        if(url.pathname==='/pcloud-token'){
          const parsed=parsePcloudCallback(url.searchParams, state);
          res.writeHead(200,{'Content-Type':'text/plain'}); res.end('ok');
          if(!parsed.ok){ finish(parsed); return; }
          const d=loadDrive();
          d.pcloudToken=protectSecret(parsed.accessToken); d.pcloudHost=parsed.hostname; d.pcloudUid=parsed.uid; d.pcloudAuthKind='oauth';
          saveDrive(d);
          finish({ ok:true, pcloudConnected:true });
          return;
        }
        res.writeHead(404); res.end();
      }catch(e){ finish({ ok:false, error:(e&&e.message)||'pCloud connect failed' }); }
    });
    server.listen(0,'127.0.0.1',()=>{
      const port=server.address().port;
      shell.openExternal(pcloudAuthUrl(clientId,'http://127.0.0.1:'+port+'/pcloud-callback',state));
    });
    setTimeout(()=>finish({ ok:false, error:'pCloud connect timed out (3 minutes)' }),180000);
  });
});
ipcMain.handle('pcloud:disconnect', ()=>{
  const d=loadDrive(); delete d.pcloudToken; delete d.pcloudHost; delete d.pcloudUid; delete d.pcloudAuthKind; delete d.pcloudEmail; saveDrive(d);
  return { ok:true };
});
ipcMain.handle('pcloud:syncNow', async (_e,input)=>{
  try{ return await pcloudSyncNow(String((input&&input.password)||'')); }
  catch(e){ return { ok:false, error:e.message }; }
});
ipcMain.handle('pcloud:restore', async (_e,input)=>{
  try{
    const { file }=await pcloudDownload();
    return await restoreEncryptedSync(file, String((input&&input.password)||''), input&&input.mode);
  }catch(e){ return { ok:false, error:e.message }; }
});
ipcMain.handle('pcloud:chooseFolder', async ()=>{
  const r=await dialog.showOpenDialog(mainWindow,{ title:'Choose pCloud Folder (pCloud Drive)', properties:['openDirectory'] });
  if(r.canceled||!r.filePaths[0]) return { ok:false, canceled:true };
  const v=saveSettings({ ...loadSettings(), pcloudFolder:r.filePaths[0] });
  return { ok:true, pcloudFolder:v.pcloudFolder };
});
async function pcloudFolderSyncNow(password){
  const folder=loadSettings().pcloudFolder;
  if(!folder) return { ok:false, error:'Choose your pCloud folder first (pCloud Drive folder on this PC)' };
  const enc=await buildEncryptedSync(password);
  const target=path.join(folder, PCLOUD_FILE_NAME);
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(target, JSON.stringify(enc,null,2));
  markSynced('pCloud folder');
  return { ok:true, filePath:target, count:enc.accountCount };
}
ipcMain.handle('pcloud:folderNow', async (_e,input)=>{
  try{ return await pcloudFolderSyncNow(String((input&&input.password)||'')); }
  catch(e){ return { ok:false, error:e.message }; }
});
ipcMain.handle('pcloud:folderRestore', async (_e,input)=>{
  const folder=loadSettings().pcloudFolder;
  if(!folder) return { ok:false, error:'Choose your pCloud folder first (pCloud Drive folder on this PC)' };
  let file; try{ file=JSON.parse(fs.readFileSync(path.join(folder,PCLOUD_FILE_NAME),'utf8')); }
  catch{ return { ok:false, error:'No musedix-sync.json found in that pCloud folder yet' }; }
  try{ return await restoreEncryptedSync(file, String((input&&input.password)||''), input&&input.mode); }
  catch(e){ return { ok:false, error:e.message }; }
});

async function autoBackupTick(){
  const st=loadSettings();
  if(!st.autoBackup||process.env.MUSEDIX_DEMO) return;
  const d=loadDrive(); const pw=unprotectSecret(d.syncPassword);
  if(!pw) return;
  const last=st.lastSyncAt?new Date(st.lastSyncAt).getTime():0;
  if(Date.now()-last < st.autoBackupHours*3600000) return;
  try{
    if(d.pcloudToken) await pcloudSyncNow(pw);
    else if(st.pcloudFolder) await pcloudFolderSyncNow(pw);
    else if(d.refreshToken) await driveSyncNow(pw);
    else if(st.driveFolder) await folderSyncNow(pw);
  }catch{}
}


// ---- v1.4.0: restore points, daily login check, dead-proxy check, suggestion ----
const restorePointsFile=()=>path.join(app.getPath('userData'),'restore-points.json');
function loadRestorePoints(){ try{ return cleanRestorePoints(JSON.parse(fs.readFileSync(restorePointsFile(),'utf8'))); }catch{ return []; } }
function saveRestorePoints(list){ const v=cleanRestorePoints(list);
  fs.mkdirSync(path.dirname(restorePointsFile()),{recursive:true});
  fs.writeFileSync(restorePointsFile(),JSON.stringify(v,null,2)); return v; }
function createRestorePoint(label){
  const point=makeRestorePoint(loadAccounts(), loadSettings(), label);
  saveRestorePoints(addRestorePoint(loadRestorePoints(), point));
  return point;
}
ipcMain.handle('restorePoints:list',()=>restorePointMeta(loadRestorePoints()));
ipcMain.handle('restorePoints:create',(_e,label)=>{
  const p=createRestorePoint(String(label||'Manual restore point'));
  return { ok:true, point:{id:p.id,label:p.label,at:p.at,accountCount:p.accountCount},
    points:restorePointMeta(loadRestorePoints()) };
});
ipcMain.handle('restorePoints:restore',(_e,id)=>{
  const point=loadRestorePoints().find(p=>p.id===id);
  if(!point) return { ok:false, error:'Restore point not found' };
  createRestorePoint('Auto — before restore'); // safety net first
  for(const win of [...accountWindows.values()]) if(!win.isDestroyed()) win.close();
  saveAccounts(point.accounts);
  if(point.settings&&Object.keys(point.settings).length)
    saveSettings({ ...point.settings, driveFolder:loadSettings().driveFolder,
      lastSyncAt:loadSettings().lastSyncAt, lastSyncWhere:loadSettings().lastSyncWhere });
  broadcast();
  return { ok:true, restored:point.accounts.length, label:point.label };
});
ipcMain.handle('restorePoints:delete',(_e,id)=>{
  saveRestorePoints(loadRestorePoints().filter(p=>p.id!==id));
  return { ok:true, points:restorePointMeta(loadRestorePoints()) };
});
async function scanHiddenAccount(acc){
  const ses=session.fromPartition(acc.partition);
  await applyProxy(ses, effectiveProxy(acc, loadSettings().deadProxyAutoDisable)).catch(()=>{});
  const win=new BrowserWindow({ show:false,
    webPreferences:{ partition:acc.partition, contextIsolation:true, nodeIntegration:false, sandbox:true } });
  attachProxyAuth(win, effectiveProxy(acc, loadSettings().deadProxyAutoDisable));
  try{
    await Promise.race([win.loadURL(acc.url),
      new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),25000))]);
    await new Promise(r=>setTimeout(r,2500));
    const signals=await win.webContents.executeJavaScript(PAGE_SIGNALS_JS,true).catch(()=>null);
    const q=parseQuotaText(signals&&signals.text);
    const checkedAt=new Date().toISOString();
    const quota={...q,checkedAt,live:false};
    const login={...parseLoginState({...(signals||{}),quotaFound:q.found}),checkedAt,live:false};
    saveAccounts(loadAccounts().map(a=>a.id===acc.id?{...a,quota,login,lastLoginCheckAt:checkedAt,
      tokenHistory:appendHistory(a.tokenHistory,quota,checkedAt)}:a));
    return { id:acc.id, name:acc.name, state:login.state, label:login.label };
  }catch{ return { id:acc.id, name:acc.name, state:'checking', label:'Checking' }; }
  finally{ if(!win.isDestroyed()) win.destroy(); }
}
let loginCheckRunning=false;
async function runDailyLoginCheck(force){
  const st=loadSettings();
  if(loginCheckRunning||process.env.MUSEDIX_DEMO) return { ok:false, error:'Login check already running' };
  if(!force&&!st.dailyLoginCheck) return { ok:false, skipped:true };
  if(!force&&!loginCheckDue(st.lastLoginCheckAt, Date.now(), st.loginCheckHours)) return { ok:false, skipped:true };
  loginCheckRunning=true; checkStopRequested=false;
  try{
    const results=[];
    for(const acc of loadAccounts()){
      if(checkStopRequested) break;
      const win=accountWindows.get(acc.id);
      if(win&&!win.isDestroyed()){
        const r=await scanQuota(acc.id).catch(()=>null);
        results.push({ id:acc.id, name:acc.name,
          state:r&&r.login?r.login.state:'checking', label:r&&r.login?r.login.label:'Checking' });
      } else results.push(await scanHiddenAccount(acc));
    }
    saveSettings({ ...loadSettings(), lastLoginCheckAt:new Date().toISOString() });
    const summary=loginCheckSummary(results);
    try{ if(Notification.isSupported()) new Notification({ title:'MuseDix — Daily Login Check',
      body:summary.label }).show(); }catch{}
    if(mainWindow&&!mainWindow.isDestroyed())
      mainWindow.webContents.send('app:loginCheckDone',{ results, summary });
    broadcast();
    return { ok:true, results, summary, stopped:checkStopRequested };
  }finally{ loginCheckRunning=false; }
}
ipcMain.handle('accounts:dailyLoginCheck',()=>runDailyLoginCheck(true));
ipcMain.handle('accounts:checkProxies',async()=>{
  const st=loadSettings(); const results=[];
  for(const acc of loadAccounts().filter(a=>a.proxy)){
    const t=await testProxyInternal(acc.proxy).catch(e=>({ok:false,error:e.message}));
    saveAccounts(loadAccounts().map(a=>a.id===acc.id?recordProxyResult(
      {...a,proxyCountry:t.country||a.proxyCountry||null,
       proxySpeedMs:t.ok&&t.speedMs!=null?t.speedMs:a.proxySpeedMs},
      t.ok, st.proxyFailThreshold):a));
    const after=loadAccounts().find(a=>a.id===acc.id);
    if(after) await applyProxy(session.fromPartition(after.partition),
      effectiveProxy(after, st.deadProxyAutoDisable)).catch(()=>{});
    results.push({ id:acc.id, name:acc.name, ok:!!t.ok,
      failCount:after?after.proxyFailCount:0, disabled:!!(after&&after.proxyDisabled),
      error:t.ok?null:(t.error||'failed') });
  }
  broadcast();
  return { ok:true, results, disabledCount:results.filter(r=>r.disabled).length };
});
ipcMain.handle('accounts:enableProxy',async(_e,id)=>{
  saveAccounts(loadAccounts().map(a=>a.id===id?{...a,proxyDisabled:false,proxyFailCount:0}:a));
  const acc=loadAccounts().find(a=>a.id===id);
  if(acc) await applyProxy(session.fromPartition(acc.partition), acc.proxy||null).catch(()=>{});
  broadcast();
  return { ok:true };
});
ipcMain.handle('accounts:suggestion',(_e,id)=>{
  const st=loadSettings();
  return { ok:true, suggestion:suggestAlternative(publicList(), id, st.lowTokenThreshold) };
});

// ---- v1.5.0 Pro Tools ----
const activityFile=()=>path.join(app.getPath('userData'),'activity.json');
const vaultFile=()=>path.join(app.getPath('userData'),'vault.json');
const apiFile=()=>path.join(app.getPath('userData'),'api.json');
function loadActivity(){ try{ return cleanActivity(JSON.parse(fs.readFileSync(activityFile(),'utf8'))); }catch{ return []; } }
function logActivity(action,detail,actor){
  if(process.env.MUSEDIX_DEMO) return;
  try{ fs.mkdirSync(path.dirname(activityFile()),{recursive:true});
    fs.writeFileSync(activityFile(),JSON.stringify(addActivity(loadActivity(),action,detail,actor),null,2)); }catch{}
}
ipcMain.handle('pro:activity',()=>({ ok:true, activity:loadActivity().slice(-200).reverse() }));
ipcMain.handle('pro:clearActivity',()=>{ try{fs.unlinkSync(activityFile());}catch{} return {ok:true}; });
ipcMain.handle('pro:bulkOpen',async(_e,group)=>{
  let n=0; for(const a of loadAccounts().filter(x=>!group||cleanGroup(x.group)===group)){ await openAccount(a).catch(()=>{}); n++; }
  logActivity('Bulk open',n+' accounts'); return {ok:true,opened:n};
});
ipcMain.handle('pro:bulkClose',()=>{
  let n=0; for(const w of [...accountWindows.values()]) if(!w.isDestroyed()){w.close();n++;}
  logActivity('Bulk close',n+' windows'); return {ok:true,closed:n};
});
// v1.5.3 Open Together: open the first N closed accounts one by one with a
// stagger delay. Window opening only — login stays manual, on muse.ai.
let openTogetherRunning=false;
ipcMain.handle('accounts:openTogether',async(_e,input)=>{
  if(openTogetherRunning) return {ok:false,error:'Open Together is already running'};
  const cfg=cleanOpenTogether(input);
  saveSettings({ ...loadSettings(), openTogether:cfg });
  const openIds=[...accountWindows.entries()].filter(([,w])=>w&&!w.isDestroyed()).map(([id])=>id);
  const targets=pickClosedAccounts(loadAccounts(), openIds, cfg.count);
  if(!targets.length) return {ok:true,opened:0,names:[],note:'No closed accounts to open'};
  openTogetherRunning=true;
  const names=[];
  try{
    for(let i=0;i<targets.length;i++){
      if(i>0 && cfg.delaySeconds>0) await new Promise(r=>setTimeout(r,cfg.delaySeconds*1000));
      await openAccount(targets[i]).catch(()=>{});
      names.push(targets[i].name);
    }
  } finally { openTogetherRunning=false; }
  logActivity('Open Together',names.length+' accounts, '+cfg.delaySeconds+'s stagger');
  return {ok:true,opened:names.length,names,delaySeconds:cfg.delaySeconds};
});
ipcMain.handle('pro:tabRestore',async()=>{
  const st=readSessionState(); const ids=(st&&st.openIds)||[];
  let n=0; for(const id of ids){ const a=loadAccounts().find(x=>x.id===id); if(a){await openAccount(a).catch(()=>{});n++;} }
  return {ok:true,restored:n,note:n?'':'No saved open tabs from last session'};
});
ipcMain.handle('pro:sessionClone',async(_e,id)=>{
  const list=loadAccounts(); const src=list.find(a=>a.id===id);
  if(!src) return {ok:false,error:'Account not found'};
  const acc=createAccount({...src,name:cloneName(src.name,list),autoOpen:false,pinned:false},list);
  acc.proxyCountry=src.proxyCountry||null; acc.proxySpeedMs=src.proxySpeedMs;
  list.push(acc); saveAccounts(list);
  const cookies=await session.fromPartition(src.partition).cookies.get({}).catch(()=>[]);
  const ses=session.fromPartition(acc.partition); let copied=0;
  for(const c of cleanCookiesExport(cookies)){
    try{ await ses.cookies.set({url:cookieUrl(c),name:c.name,value:c.value,domain:c.domain,
      path:c.path,secure:c.secure,httpOnly:c.httpOnly,expirationDate:c.expirationDate,sameSite:c.sameSite}); copied++; }catch{}
  }
  try{ await ses.cookies.flushStore(); }catch{}
  logActivity('Session clone',src.name+' -> '+acc.name+' ('+copied+' cookies)');
  broadcast(); return {ok:true,account:{...acc,proxy:publicProxy(acc.proxy)},cookies:copied};
});
ipcMain.handle('pro:exportCookies',async(_e,id)=>{
  const acc=loadAccounts().find(a=>a.id===id);
  if(!acc) return {ok:false,error:'Account not found'};
  const cookies=cleanCookiesExport(await session.fromPartition(acc.partition).cookies.get({}).catch(()=>[]));
  const r=await dialog.showSaveDialog(mainWindow,{title:'Export Cookies (KEEP PRIVATE)',
    defaultPath:'MuseDix-cookies-'+acc.name.replace(/[^\w-]+/g,'_')+'.json',
    filters:[{name:'JSON',extensions:['json']}]});
  if(r.canceled||!r.filePath) return {ok:false,canceled:true};
  fs.writeFileSync(r.filePath,JSON.stringify({app:'MuseDix',type:'musedix-cookies',account:acc.name,
    exportedAt:new Date().toISOString(),warning:'Anyone with this file can use this login. Keep it private.',cookies},null,2));
  logActivity('Cookies exported',acc.name+' ('+cookies.length+')');
  return {ok:true,filePath:r.filePath,count:cookies.length};
});
ipcMain.handle('pro:importCookies',async(_e,id)=>{
  const acc=loadAccounts().find(a=>a.id===id);
  if(!acc) return {ok:false,error:'Account not found'};
  const r=await dialog.showOpenDialog(mainWindow,{title:'Import Cookies',properties:['openFile'],
    filters:[{name:'JSON',extensions:['json']}]});
  if(r.canceled||!r.filePaths[0]) return {ok:false,canceled:true};
  let data; try{ data=JSON.parse(fs.readFileSync(r.filePaths[0],'utf8')); }catch{ return {ok:false,error:'Cookie file could not be read'}; }
  const cookies=cleanCookiesExport(Array.isArray(data)?data:data.cookies);
  if(!cookies.length) return {ok:false,error:'No cookies found in that file'};
  const ses=session.fromPartition(acc.partition); let n=0;
  for(const c of cookies){ try{ await ses.cookies.set({url:cookieUrl(c),name:c.name,value:c.value,
    domain:c.domain,path:c.path,secure:c.secure,httpOnly:c.httpOnly,
    expirationDate:c.expirationDate,sameSite:c.sameSite}); n++; }catch{} }
  try{ await ses.cookies.flushStore(); }catch{}
  logActivity('Cookies imported',acc.name+' ('+n+')');
  return {ok:true,imported:n};
});
ipcMain.handle('pro:ipCheck',async(_e,id)=>{
  const acc=id?loadAccounts().find(a=>a.id===id):null;
  const proxy=acc?effectiveProxy(acc,loadSettings().deadProxyAutoDisable):null;
  const t=await testProxyInternal(proxy).catch(e=>({ok:false,error:e.message}));
  if(acc&&t.ok&&t.ip){
    saveAccounts(loadAccounts().map(a=>a.id===acc.id?{...a,
      loginLocations:appendLoginLocation(a.loginLocations,{ip:t.ip,
        country:t.country?t.country.name:'',code:t.country?t.country.code:''})}:a));
    broadcast();
  }
  return {...t,via:proxy?proxy.host+':'+proxy.port:'Direct'};
});
ipcMain.handle('pro:dnsCheck',async(_e,id)=>{
  // Honest: Electron cannot see every DNS query. We report system DNS servers
  // + the public IP/country seen through the profile proxy.
  const acc=id?loadAccounts().find(a=>a.id===id):null;
  const proxy=acc?effectiveProxy(acc,loadSettings().deadProxyAutoDisable):null;
  const t=await testProxyInternal(proxy).catch(e=>({ok:false,error:e.message}));
  let servers=[]; try{ servers=dns.getServers(); }catch{}
  return { ok:!!t.ok, ip:t.ip||'', country:t.country||null, dnsServers:servers,
    via:proxy?proxy.host+':'+proxy.port:'Direct',
    note:'DNS leak test is partial in Electron: system DNS servers are shown; a proxy with remote DNS (SOCKS5) hides DNS from your ISP, HTTP proxies may still resolve locally.' };
});
ipcMain.handle('pro:proxyChainTest',async(_e,id)=>{
  const acc=loadAccounts().find(a=>a.id===id);
  if(!acc) return {ok:false,error:'Account not found'};
  const chain=[acc.proxy].concat(acc.proxyChain||[]).filter(Boolean);
  if(!chain.length) return {ok:false,error:'No proxy / chain set for this account'};
  const results=[];
  for(const p of chain){
    const full=cleanProxy({...p,password:(acc.proxy&&p.host===acc.proxy.host)?acc.proxy.password:''});
    const t=await testProxyInternal(full).catch(e=>({ok:false,error:e.message}));
    results.push({host:p.host,port:p.port,ok:!!t.ok,ip:t.ip||'',speedMs:t.speedMs||null,error:t.error||null});
  }
  return {ok:true,results,note:'Electron applies ONE proxy per profile (the first). Chain hops are stored and tested here; true multi-hop needs a chaining proxy tool.'};
});
let warmupTimers=new Map();
ipcMain.handle('pro:warmup',async(_e,id,minutes)=>{
  const acc=loadAccounts().find(a=>a.id===id);
  if(!acc) return {ok:false,error:'Account not found'};
  const mins=Math.max(1,Math.min(240,Number(minutes)||loadSettings().pro.warmupMinutes));
  await openAccount(acc).catch(()=>{});
  clearTimeout(warmupTimers.get(id));
  warmupTimers.set(id,setTimeout(()=>{
    try{ if(Notification.isSupported()) new Notification({title:'MuseDix — Warm-up Done',
      body:acc.name+' warmed up for '+mins+' minutes'}).show(); }catch{}
    logActivity('Warm-up done',acc.name+' ('+mins+'m)');
    if(mainWindow&&!mainWindow.isDestroyed()) mainWindow.webContents.send('app:warmupDone',{id,name:acc.name});
  },mins*60000));
  logActivity('Warm-up started',acc.name+' ('+mins+'m)');
  return {ok:true,minutes:mins};
});
ipcMain.handle('pro:screenshot',async(_e,id)=>{
  const acc=loadAccounts().find(a=>a.id===id);
  const win=accountWindows.get(id);
  if(!acc||!win||win.isDestroyed()) return {ok:false,error:'Open the account window first'};
  const img=await win.webContents.capturePage();
  const r=await dialog.showSaveDialog(mainWindow,{title:'Save Screenshot',
    defaultPath:'MuseDix-'+acc.name.replace(/[^\w-]+/g,'_')+'-'+Date.now()+'.png',
    filters:[{name:'PNG',extensions:['png']}]});
  if(r.canceled||!r.filePath) return {ok:false,canceled:true};
  const wm=loadSettings().pro.watermarkText;
  if(wm){
    // Composite watermark text via a hidden canvas window
    try{
      const size=img.getSize();
      const html='<canvas id="c" width="'+size.width+'" height="'+size.height+'"></canvas><script>'+
        'const i=new Image();i.onload=()=>{const c=document.getElementById("c"),x=c.getContext("2d");'+
        'x.drawImage(i,0,0);x.font="bold 28px sans-serif";x.fillStyle="rgba(245,197,66,0.85)";'+
        'x.strokeStyle="rgba(0,0,0,0.7)";x.lineWidth=4;const t='+JSON.stringify(wm)+';'+
        'x.strokeText(t,24,c.height-28);x.fillText(t,24,c.height-28);document.title="done";};'+
        'i.src='+JSON.stringify('data:image/png;base64,'+img.toPNG().toString('base64'))+';<\/script>';
      const tmp=new BrowserWindow({show:false,width:size.width,height:size.height,
        webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true}});
      await tmp.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));
      await new Promise(r2=>setTimeout(r2,700));
      const out=await tmp.webContents.capturePage();
      fs.writeFileSync(r.filePath,out.toPNG()); tmp.destroy();
    }catch{ fs.writeFileSync(r.filePath,img.toPNG()); }
  } else fs.writeFileSync(r.filePath,img.toPNG());
  logActivity('Screenshot',acc.name+(wm?' (watermarked)':''));
  return {ok:true,filePath:r.filePath,watermarked:!!wm};
});
ipcMain.handle('pro:chooseDownloadFolder',async(_e,id)=>{
  const r=await dialog.showOpenDialog(mainWindow,{title:'Choose Download Folder',properties:['openDirectory','createDirectory']});
  if(r.canceled||!r.filePaths[0]) return {ok:false,canceled:true};
  saveAccounts(loadAccounts().map(a=>a.id===id?{...a,downloadFolder:r.filePaths[0]}:a));
  broadcast(); return {ok:true,folder:r.filePaths[0]};
});
ipcMain.handle('pro:loadExtension',async(_e,id)=>{
  const acc=loadAccounts().find(a=>a.id===id);
  if(!acc) return {ok:false,error:'Account not found'};
  const r=await dialog.showOpenDialog(mainWindow,{title:'Choose Unpacked Extension Folder',properties:['openDirectory']});
  if(r.canceled||!r.filePaths[0]) return {ok:false,canceled:true};
  try{
    const ext=await session.fromPartition(acc.partition).loadExtension(r.filePaths[0],{allowFileAccess:true});
    saveAccounts(loadAccounts().map(a=>a.id===id?{...a,
      extensionNote:((a.extensionNote||'')+' '+ext.name+' v'+ext.version).trim().slice(0,300)}:a));
    broadcast(); logActivity('Extension loaded',acc.name+': '+ext.name);
    return {ok:true,name:ext.name,version:ext.version,
      note:'Loaded for this session/profile. Some Chrome extensions do not fully work in Electron.'};
  }catch(e){ return {ok:false,error:(e&&e.message)||'Extension load failed'}; }
});
// Team (local records + invite codes; no cloud team server)
ipcMain.handle('pro:teamList',()=>({ok:true,team:loadSettings().pro.team}));
ipcMain.handle('pro:teamAdd',(_e,input)=>{
  const pro=loadSettings().pro;
  const member={name:String((input&&input.name)||'').trim(),email:String((input&&input.email)||'').trim(),
    role:(input&&input.role)||'viewer',inviteCode:makeInviteCode(),joinedAt:null};
  if(!member.name) return {ok:false,error:'Member name is required'};
  const team=cleanTeam(pro.team.concat(member));
  saveSettings({...loadSettings(),pro:{...pro,team}});
  logActivity('Team invite created',member.name+' ('+member.role+')');
  return {ok:true,team,member:team[team.length-1],
    note:'Local team record + invite code. Share the code/file with the member; there is no MuseDix cloud server, so roles apply on this PC.'};
});
ipcMain.handle('pro:teamRemove',(_e,id)=>{
  const pro=loadSettings().pro;
  const team=pro.team.filter(m=>m.id!==id);
  saveSettings({...loadSettings(),pro:{...pro,team}});
  return {ok:true,team};
});
ipcMain.handle('pro:teamExport',async()=>{
  const r=await dialog.showSaveDialog(mainWindow,{title:'Export Team / Shared Accounts',
    defaultPath:'MuseDix-team.json',filters:[{name:'JSON',extensions:['json']}]});
  if(r.canceled||!r.filePath) return {ok:false,canceled:true};
  fs.writeFileSync(r.filePath,JSON.stringify({app:'MuseDix',type:'musedix-team',
    exportedAt:new Date().toISOString(),team:loadSettings().pro.team,
    sharedAccounts:loadAccounts().filter(a=>(a.sharedWith||[]).length)
      .map(a=>({name:a.name,group:a.group,sharedWith:a.sharedWith}))},null,2));
  return {ok:true,filePath:r.filePath};
});
// Vault + 2FA
ipcMain.handle('vault:list',(_e,password)=>{
  let file=null; try{ file=JSON.parse(fs.readFileSync(vaultFile(),'utf8')); }catch{}
  if(!file) return {ok:true,entries:[],exists:false};
  try{ const entries=decryptVault(file,password);
    return {ok:true,exists:true,entries:entries.map(e=>({...e,password:e.password?'••••••••':'',
      hasTotp:!!e.totpSecret,totpSecret:undefined}))};
  }catch(e){ return {ok:false,error:e.message,exists:true}; }
});
ipcMain.handle('vault:save',(_e,input)=>{
  const password=String((input&&input.password)||'');
  let existing=[];
  try{ const f=JSON.parse(fs.readFileSync(vaultFile(),'utf8'));
    if(f) existing=decryptVault(f,password); }catch(e){ return {ok:false,error:e.message}; }
  let entries=existing;
  if(input&&input.entry) entries=cleanVaultEntries(existing.concat(input.entry));
  if(input&&input.deleteId) entries=existing.filter(e=>e.id!==input.deleteId);
  try{ fs.mkdirSync(path.dirname(vaultFile()),{recursive:true});
    fs.writeFileSync(vaultFile(),JSON.stringify(encryptVault(entries,password),null,2)); }
  catch(e){ return {ok:false,error:e.message}; }
  logActivity('Vault updated',entries.length+' entries');
  return {ok:true,count:entries.length};
});
ipcMain.handle('vault:totp',(_e,input)=>{
  const password=String((input&&input.password)||'');
  let entries=[]; try{ entries=decryptVault(JSON.parse(fs.readFileSync(vaultFile(),'utf8')),password); }
  catch(e){ return {ok:false,error:e.message}; }
  const entry=entries.find(e=>e.id===(input&&input.entryId));
  if(!entry||!entry.totpSecret) return {ok:false,error:'No 2FA secret saved for that entry'};
  try{ return {ok:true,...totpCode(entry.totpSecret),title:entry.title}; }
  catch(e){ return {ok:false,error:e.message}; }
});
ipcMain.handle('vault:fillOtp',async(_e,input)=>{
  // Manual OTP autofill: user clicks, code fills the visible OTP/code input.
  const acc=loadAccounts().find(a=>a.id===(input&&input.accountId));
  const win=acc&&accountWindows.get(acc.id);
  if(!win||win.isDestroyed()) return {ok:false,error:'Open the account window first'};
  const code=String((input&&input.code)||'').replace(/\D/g,'');
  if(!code) return {ok:false,error:'Generate a 2FA code first'};
  const js=`(()=>{const code=${JSON.stringify(code)};
    const vis=el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0;};
    const inputs=[...document.querySelectorAll('input')].filter(vis);
    const target=inputs.find(el=>/otp|code|2fa|verification|authenticator/i.test(
      (el.name||'')+' '+(el.id||'')+' '+(el.placeholder||'')+' '+(el.getAttribute('aria-label')||'')))
      ||inputs.find(el=>['text','tel','number'].includes((el.type||'text').toLowerCase()));
    if(!target) return {ok:false,error:'No code input found on the page'};
    target.focus();
    const setter=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;
    setter.call(target,code);
    target.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:code}));
    target.dispatchEvent(new Event('change',{bubbles:true}));
    return {ok:true};})()`;
  try{ return await win.webContents.executeJavaScript(js,true); }
  catch{ return {ok:false,error:'Page not ready'}; }
});
// Automation + macros
async function runAutomationSteps(steps){
  const results=[];
  for(const step of cleanAutomation(steps)){
    try{
      if(step.type==='wait'){ await new Promise(r=>setTimeout(r,step.waitSeconds*1000));
        results.push({step:'wait '+step.waitSeconds+'s',ok:true}); continue; }
      if(step.type==='send'){
        const r=await sendToAllInternal({message:step.message,openClosed:true,pressEnter:true});
        results.push({step:'send',ok:!!r.ok,detail:r.sentCount+'/'+r.total}); continue; }
      const acc=loadAccounts().find(a=>a.id===step.accountId
        ||a.name.toLowerCase()===String(step.accountId||'').toLowerCase());
      if(!acc){ results.push({step:step.type+' '+step.accountId,ok:false,error:'Account not found'}); continue; }
      if(step.type==='open'){ await openAccount(acc); results.push({step:'open '+acc.name,ok:true}); }
      else if(step.type==='close'){ const w=accountWindows.get(acc.id);
        if(w&&!w.isDestroyed()) w.close(); results.push({step:'close '+acc.name,ok:true}); }
      else if(step.type==='refresh'){ const r=await scanQuota(acc.id).catch(()=>({ok:false}));
        results.push({step:'refresh '+acc.name,ok:!!r.ok}); }
    }catch(e){ results.push({step:step.type,ok:false,error:(e&&e.message)||'failed'}); }
  }
  logActivity('Automation run',results.filter(r=>r.ok).length+'/'+results.length+' steps ok');
  return {ok:true,results};
}
ipcMain.handle('pro:automationRun',async(_e,text)=>{
  let steps; try{ steps=parseAutomationText(text); }catch(e){ return {ok:false,error:e.message}; }
  if(!steps.length) return {ok:false,error:'No automation steps found'};
  return runAutomationSteps(steps);
});
ipcMain.handle('pro:macroSave',(_e,input)=>{
  const pro=loadSettings().pro;
  let steps; try{ steps=parseAutomationText(input&&input.text); }catch(e){ return {ok:false,error:e.message}; }
  const name=String((input&&input.name)||'').trim();
  if(!name||!steps.length) return {ok:false,error:'Macro name and steps are required'};
  const macros=pro.macros.concat({name,steps});
  saveSettings({...loadSettings(),pro:{...pro,macros}});
  return {ok:true,macros:loadSettings().pro.macros};
});
ipcMain.handle('pro:macroRun',async(_e,id)=>{
  const macro=loadSettings().pro.macros.find(m=>m.id===id);
  if(!macro) return {ok:false,error:'Macro not found'};
  return runAutomationSteps(macro.steps);
});
ipcMain.handle('pro:macroDelete',(_e,id)=>{
  const pro=loadSettings().pro;
  saveSettings({...loadSettings(),pro:{...pro,macros:pro.macros.filter(m=>m.id!==id)}});
  return {ok:true,macros:loadSettings().pro.macros};
});
// Local API (127.0.0.1 only, token required)
let apiServer=null;
function loadApi(){ try{ return JSON.parse(fs.readFileSync(apiFile(),'utf8')); }catch{ return {}; } }
function startApi(){
  const pro=loadSettings().pro;
  if(apiServer){ try{apiServer.close();}catch{} apiServer=null; }
  if(!pro.apiEnabled||process.env.MUSEDIX_DEMO) return {ok:true,running:false};
  let rec=loadApi();
  if(!rec.token){ rec={token:makeApiToken()}; fs.mkdirSync(path.dirname(apiFile()),{recursive:true});
    fs.writeFileSync(apiFile(),JSON.stringify(rec,null,2)); }
  apiServer=http.createServer(async(req,res)=>{
    const send=(code,obj)=>{ res.writeHead(code,{'Content-Type':'application/json'});
      res.end(JSON.stringify(obj)); };
    if(req.headers['x-musedix-token']!==rec.token) return send(401,{error:'Bad token'});
    const url=new URL(req.url,'http://127.0.0.1');
    if(url.pathname==='/accounts') return send(200,{accounts:publicList().map(a=>({
      id:a.id,name:a.name,group:a.group,isOpen:a.isOpen,
      login:a.login?a.login.state:'checking',
      tokens:a.quota&&a.quota.found?a.quota.label:null,health:a.health?a.health.score:null}))});
    if(url.pathname==='/open'&&req.method==='POST'){
      const acc=loadAccounts().find(a=>a.id===url.searchParams.get('id')
        ||a.name===url.searchParams.get('name'));
      if(!acc) return send(404,{error:'Account not found'});
      await openAccount(acc).catch(()=>{}); logActivity('API open',acc.name,'Local API');
      return send(200,{ok:true,opened:acc.name});
    }
    if(url.pathname==='/health') return send(200,{ok:true,version:app.getVersion(),
      accounts:loadAccounts().length,open:accountWindows.size});
    return send(404,{error:'Unknown endpoint. Use GET /health, GET /accounts, POST /open?name=...'});
  });
  apiServer.listen(pro.apiPort,'127.0.0.1');
  apiServer.on('error',()=>{ apiServer=null; });
  return {ok:true,running:true,port:pro.apiPort};
}
ipcMain.handle('pro:apiStatus',()=>{
  const pro=loadSettings().pro; const rec=loadApi();
  return {ok:true,enabled:pro.apiEnabled,running:!!apiServer,port:pro.apiPort,
    token:rec.token||'',url:'http://127.0.0.1:'+pro.apiPort};
});
ipcMain.handle('pro:apiApply',()=>startApi());
// Backup key file
ipcMain.handle('pro:keyFileExport',async(_e,password)=>{
  const pw=String(password||'');
  if(pw.length<6) return {ok:false,error:'Enter the sync password first (6+ characters)'};
  const {recoveryKey,file}=makeKeyFile(pw);
  const r=await dialog.showSaveDialog(mainWindow,{title:'Save Backup Key File',
    defaultPath:'musedix-keyfile.json',filters:[{name:'JSON',extensions:['json']}]});
  if(r.canceled||!r.filePath) return {ok:false,canceled:true};
  fs.writeFileSync(r.filePath,JSON.stringify(file,null,2));
  logActivity('Key file exported','');
  return {ok:true,filePath:r.filePath,recoveryKey,
    note:'Save the recovery key somewhere safe and separate from the key file. Both together reveal the sync password.'};
});
ipcMain.handle('pro:keyFileImport',async(_e,recoveryKey)=>{
  const r=await dialog.showOpenDialog(mainWindow,{title:'Open Backup Key File',properties:['openFile'],
    filters:[{name:'JSON',extensions:['json']}]});
  if(r.canceled||!r.filePaths[0]) return {ok:false,canceled:true};
  let file; try{ file=JSON.parse(fs.readFileSync(r.filePaths[0],'utf8')); }
  catch{ return {ok:false,error:'Key file could not be read'}; }
  try{ return {ok:true,syncPassword:readKeyFile(file,recoveryKey)}; }
  catch(e){ return {ok:false,error:e.message}; }
});
ipcMain.handle('pro:mergePreview',()=>{
  const list=loadAccounts();
  const seen=new Map(); const dupes=[];
  for(const a of list){ const k=a.name.toLowerCase();
    if(seen.has(k)) dupes.push(a.name); else seen.set(k,a); }
  return {ok:true,duplicates:dupes,
    note:dupes.length?'Duplicate names found — sync merge keeps the newer one and merges bookmarks/shared.'
      :'No duplicate account names. Sync restore (Merge) already merges same-name accounts instead of duplicating.'};
});
ipcMain.handle('pro:memorySaverNow',()=>{
  // Close account windows that are not focused (profiles/logins stay saved)
  let closed=0;
  for(const [id,w] of [...accountWindows.entries()]){
    if(!w.isDestroyed()&&!w.isFocused()){ w.close(); closed++; }
  }
  logActivity('Memory saver',closed+' windows closed');
  return {ok:true,closed,note:'Closed unfocused account windows. Logins stay saved in each profile.'};
});
function proTick(){
  const pro=loadSettings().pro; const now=Date.now();
  // Idle close
  if(pro.idleCloseMinutes>0){
    for(const [id,w] of [...accountWindows.entries()]){
      if(!w.isDestroyed()&&!w.isFocused()&&idleDue(lastActiveAt.get(id)||now,now,pro.idleCloseMinutes)){
        w.close(); logActivity('Idle close',id);
      }
    }
  }
  // Session timeout lock (PIN required)
  if(pro.sessionTimeoutMinutes>0&&loadPin()&&pinUnlocked
    &&idleDue(lastMainActiveAt,now,pro.sessionTimeoutMinutes)){
    pinUnlocked=false;
    if(mainWindow&&!mainWindow.isDestroyed()){
      mainWindow.show(); mainWindow.webContents.send('app:sessionTimeout');
    }
    logActivity('Session timeout lock','');
  }
}
ipcMain.handle('pro:activityPing',()=>{ lastMainActiveAt=Date.now(); return {ok:true}; });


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
  startApi();
  setInterval(()=>{ proTick(); runDueSchedules().catch(()=>{}); autoBackupTick().catch(()=>{});
    runDailyLoginCheck(false).catch(()=>{}); },60000);
  setTimeout(()=>{ runDailyLoginCheck(false).catch(()=>{});
    try{ const pts=loadRestorePoints();
      if(!pts.length||loginCheckDue(pts[0].at,Date.now(),24)) createRestorePoint('Auto — daily');
    }catch{}
    if(loadSettings().autoCheckUpdate&&!process.env.MUSEDIX_DEMO&&mainWindow&&!mainWindow.isDestroyed())
      mainWindow.webContents.send('app:autoUpdateCheck');
  },9000);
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
