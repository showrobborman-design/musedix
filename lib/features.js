'use strict';
const { cleanProxy } = require('./proxy');
const { SORT_MODES, cleanRefreshSeconds, cleanNote } = require('./v12');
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
    autoOpenOnStart: s.autoOpenOnStart !== false,
    refreshSeconds: cleanRefreshSeconds(s.refreshSeconds===undefined?20:s.refreshSeconds),
    sortMode: SORT_MODES.includes(s.sortMode) ? s.sortMode : 'group',
    updateUrl: /^https?:\/\//i.test(String(s.updateUrl||'')) ? String(s.updateUrl).slice(0,500) : 'https://raw.githubusercontent.com/showrobborman-design/musedix/main/version.json',
    checkUpdatesOnStart: !!s.checkUpdatesOnStart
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
      name:a.name, note:a.note||'', url:a.url, color:a.color,
      group:cleanGroup(a.group), autoOpen:!!a.autoOpen, pinned:!!a.pinned,
      proxy: a.proxy ? { type:a.proxy.type, host:a.proxy.host, port:a.proxy.port,
        username:a.proxy.username||'', password: includePasswords ? (a.proxy.password||'') : '' } : null
    }))
  };
}
function parseBackup(data){
  if(!data || data.type!=='musedix-backup' || !Array.isArray(data.accounts))
    throw new Error('Not a valid MuseDix backup file');
  return data.accounts.filter(a=>a && String(a.name||'').trim()).map(a=>({
    name:String(a.name).trim().slice(0,60), note:cleanNote(a.note),
    url:a.url, color:a.color, group:cleanGroup(a.group), autoOpen:!!a.autoOpen, pinned:!!a.pinned,
    proxy: a.proxy ? cleanProxy(a.proxy) : null
  }));
}
module.exports = { cleanGroup, groupList, cleanSettings, isTokenLow, makeBackup, parseBackup };
