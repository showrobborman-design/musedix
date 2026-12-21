'use strict';
const crypto = require('crypto');
const { cleanProxy } = require('./proxy');
const { cleanGroup } = require('./features');
const { cleanNote } = require('./v12');
const { cleanTag } = require('./v13');
const { cleanFingerprint, cleanBookmarks, cleanProxyChain, cleanSharedWith } = require('./v15');
const COLORS = ['#f5c542','#2dd4bf','#a78bfa','#fb7185','#38bdf8','#4ade80','#f97316','#e879f9'];
function cleanName(n){ return String(n||'').trim().slice(0,60); }
function cleanUrl(u){
  let s = String(u||'').trim();
  if(!s) return 'https://muse.ai';
  if(!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try { const url = new URL(s); if(!['http:','https:'].includes(url.protocol)) return 'https://muse.ai'; return url.toString(); }
  catch { return 'https://muse.ai'; }
}
function createAccount(input, existing=[]){
  const name = cleanName(input && input.name);
  if(!name) throw new Error('Name is required');
  const id = crypto.randomUUID();
  return {
    id, name,
    note: cleanNote(input&&input.note),
    tag: cleanTag(input&&input.tag),
    url: cleanUrl(input && input.url),
    color: COLORS.includes(input && input.color) ? input.color : COLORS[existing.length % COLORS.length],
    partition: 'persist:musedix-' + id,
    proxy: cleanProxy(input && input.proxy),
    group: cleanGroup(input && input.group),
    autoOpen: !!(input && input.autoOpen),
    pinned: !!(input && input.pinned),
    fingerprint: cleanFingerprint(input&&input.fingerprint),
    bookmarks: cleanBookmarks(input&&input.bookmarks),
    proxyChain: cleanProxyChain(input&&input.proxyChain),
    sharedWith: cleanSharedWith(input&&input.sharedWith),
    downloadFolder: String((input&&input.downloadFolder)||'').slice(0,500),
    extensionNote: String((input&&input.extensionNote)||'').slice(0,300),
    dataUsageBytes: 0, loginLocations: [],
    createdAt: new Date().toISOString(),
    lastOpenedAt: null
  };
}
function renameAccount(list, id, patch){
  return list.map(a => a.id===id ? {...a,
    name: cleanName(patch.name) || a.name,
    note: patch.note!==undefined ? cleanNote(patch.note) : a.note,
    tag: patch.tag!==undefined ? cleanTag(patch.tag) : cleanTag(a.tag),
    url: patch.url!==undefined ? cleanUrl(patch.url) : a.url,
    color: COLORS.includes(patch.color) ? patch.color : a.color,
    proxy: patch.proxy!==undefined ? cleanProxy(patch.proxy, a.proxy) : (a.proxy||null),
    group: patch.group!==undefined ? cleanGroup(patch.group) : cleanGroup(a.group),
    proxyDisabled: patch.proxy!==undefined ? false : !!a.proxyDisabled,
    proxyFailCount: patch.proxy!==undefined ? 0 : (a.proxyFailCount||0),
    autoOpen: patch.autoOpen!==undefined ? !!patch.autoOpen : !!a.autoOpen,
    pinned: patch.pinned!==undefined ? !!patch.pinned : !!a.pinned,
    fingerprint: patch.fingerprint!==undefined ? cleanFingerprint(patch.fingerprint) : cleanFingerprint(a.fingerprint),
    bookmarks: patch.bookmarks!==undefined ? cleanBookmarks(patch.bookmarks) : cleanBookmarks(a.bookmarks),
    proxyChain: patch.proxyChain!==undefined ? cleanProxyChain(patch.proxyChain) : cleanProxyChain(a.proxyChain),
    sharedWith: patch.sharedWith!==undefined ? cleanSharedWith(patch.sharedWith) : cleanSharedWith(a.sharedWith),
    downloadFolder: patch.downloadFolder!==undefined ? String(patch.downloadFolder||'').slice(0,500) : (a.downloadFolder||''),
    extensionNote: patch.extensionNote!==undefined ? String(patch.extensionNote||'').slice(0,300) : (a.extensionNote||'')
  } : a);
}
function deleteAccount(list, id){ return list.filter(a => a.id !== id); }
function searchAccounts(list, q){
  const s = String(q||'').trim().toLowerCase();
  if(!s) return list.slice();
  return list.filter(a => (a.name+' '+(a.note||'')+' '+(a.tag||'')+' '+a.url+' '+(a.group||'')+' '+((a.proxy&&a.proxy.host)||'')).toLowerCase().includes(s));
}
module.exports = { COLORS, cleanName, cleanUrl, createAccount, renameAccount, deleteAccount, searchAccounts };
