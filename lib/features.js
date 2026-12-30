'use strict';
const { cleanProxy } = require('./proxy');
const { SORT_MODES, cleanRefreshSeconds, cleanNote } = require('./v12');
const { cleanTemplates, cleanAccent, cleanFontSize } = require('./v13');
const { cleanLoginCheckHours, cleanProxyFailThreshold } = require('./v14');
const { cleanProSettings } = require('./v15');
const { cleanMenuState } = require('./menu');
const { cleanOpenTogether } = require('./openTogether');
const { cleanWindowTheme, cleanBrowserChoice } = require('./windowTheme');
function cleanGroup(g){ const s=String(g||'').trim().slice(0,40); return s || 'Ungrouped'; }
function groupList(list){
  const seen=[]; for(const a of list){ const g=cleanGroup(a.group); if(!seen.includes(g)) seen.push(g); }
  return seen.sort((x,y)=> x==='Ungrouped'?1 : y==='Ungrouped'?-1 : x.localeCompare(y));
}
function cleanSettings(s){
  s = s && typeof s==='object' ? s : {};
  let t = Number(s.lowTokenThreshold);
  if(!Number.isFinite(t)) t = 20;
  t = Math.max(1, Math.min(90, Math.round(t)));
  return {
    theme: s.theme==='light' ? 'light' : 'dark',
    lowTokenThreshold: t,
    tokenAlerts: s.tokenAlerts !== false,
    // v1.6.8: profiles must NOT open by themselves on startup. Default OFF;
    // one-time migration also turns it OFF for existing installs that had the
    // old default ON. Only an explicit Settings toggle after this re-enables it.
    autoOpenOnStart: s.autoOpenOffV168 ? s.autoOpenOnStart === true : false,
    autoOpenOffV168: true,
    refreshSeconds: cleanRefreshSeconds(s.refreshSeconds===undefined?20:s.refreshSeconds),
    sortMode: SORT_MODES.includes(s.sortMode) ? s.sortMode : 'group',
    updateUrl: /^https?:\/\//i.test(String(s.updateUrl||'')) ? String(s.updateUrl).slice(0,500) : 'https://raw.githubusercontent.com/showrobborman-design/musedix/main/version.json',
    checkUpdatesOnStart: !!s.checkUpdatesOnStart,
    accent: cleanAccent(s.accent),
    fontSize: cleanFontSize(s.fontSize===undefined?14:s.fontSize),
    minimizeToTray: !!s.minimizeToTray,
    startWithWindows: !!s.startWithWindows,
    crashRecovery: s.autoOpenOffV168 ? s.crashRecovery === true : false,
    templates: cleanTemplates(s.templates),
    driveFolder: String(s.driveFolder||'').slice(0,500),
    driveClientId: String(s.driveClientId||'').trim().slice(0,200),
    pcloudFolder: String(s.pcloudFolder||'').slice(0,500),
    autoBackup: !!s.autoBackup,
    autoBackupHours: [1,6,12,24].includes(Number(s.autoBackupHours)) ? Number(s.autoBackupHours) : 6,
    lastSyncAt: s.lastSyncAt || null,
    lastSyncWhere: String(s.lastSyncWhere||'').slice(0,80),
    suggestOnLow: s.suggestOnLow !== false,
    dailyLoginCheck: s.dailyLoginCheck !== false,
    loginCheckHours: cleanLoginCheckHours(s.loginCheckHours),
    lastLoginCheckAt: s.lastLoginCheckAt || null,
    deadProxyAutoDisable: s.deadProxyAutoDisable !== false,
    proxyFailThreshold: cleanProxyFailThreshold(s.proxyFailThreshold),
    autoCheckUpdate: s.autoCheckUpdate !== false,
    menu: cleanMenuState(s.menu),
    openTogether: cleanOpenTogether(s.openTogether),
    windowTheme: cleanWindowTheme(s.windowTheme),
    browserChoice: cleanBrowserChoice(s.browserChoice),
    pro: cleanProSettings(s.pro)
  };
}
// True only when quota is really known (found + percent) and at/below threshold.
// Never invents a value: unknown quota => no alert.
function isTokenLow(quota, threshold){
  return !!(quota && quota.found && quota.percentRemaining!=null && quota.percentRemaining <= threshold);
}
function makeBackup(accounts, includePasswords){
  return {
    app:'MuseDix', type:'musedix-backup', version:1,
    exportedAt:new Date().toISOString(),
    includesProxyPasswords: !!includePasswords,
    accounts:(accounts||[]).map(a=>({
      name:a.name, note:a.note||'', tag:a.tag||'', url:a.url, color:a.color,
      group:cleanGroup(a.group), autoOpen:!!a.autoOpen, pinned:!!a.pinned,
      fingerprint:a.fingerprint||null, bookmarks:a.bookmarks||[], proxyChain:a.proxyChain||[],
      sharedWith:a.sharedWith||[], downloadFolder:a.downloadFolder||'', extensionNote:a.extensionNote||'',
      proxy: a.proxy ? { type:a.proxy.type, host:a.proxy.host, port:a.proxy.port,
        username:a.proxy.username||'', password: includePasswords ? (a.proxy.password||'') : '' } : null
    }))
  };
}
function parseBackup(data){
  if(!data || data.type!=='musedix-backup' || !Array.isArray(data.accounts))
    throw new Error('Not a valid MuseDix backup file');
  return data.accounts.filter(a=>a && String(a.name||'').trim()).map(a=>({
    name:String(a.name).trim().slice(0,60), note:cleanNote(a.note), tag:String(a.tag||'').slice(0,24),
    url:a.url, color:a.color, group:cleanGroup(a.group), autoOpen:!!a.autoOpen, pinned:!!a.pinned,
    fingerprint:a.fingerprint||null, bookmarks:a.bookmarks||[], proxyChain:a.proxyChain||[],
    sharedWith:a.sharedWith||[], downloadFolder:a.downloadFolder||'', extensionNote:a.extensionNote||'',
    proxy: a.proxy ? cleanProxy(a.proxy) : null
  }));
}
module.exports = { cleanGroup, groupList, cleanSettings, isTokenLow, makeBackup, parseBackup };
