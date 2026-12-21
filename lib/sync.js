'use strict';
const crypto = require('crypto');
// ---- Google Drive / file sync: password-encrypted profile backup ----
// AES-256-GCM with scrypt key derivation. The encrypted file can live in
// Google Drive (app folder via OAuth, or a Google Drive desktop folder),
// so the same profiles can be restored on any PC. Cookies are included
// only inside the encrypted payload — never in plain text.
const MAGIC = 'musedix-sync';
function encryptSync(payload, password){
  if(!password || String(password).length < 6) throw new Error('Sync password must be at least 6 characters');
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(String(password), salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plain = Buffer.from(JSON.stringify(payload), 'utf8');
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return { app:'MuseDix', type:MAGIC, version:1, exportedAt:new Date().toISOString(),
    accountCount: Array.isArray(payload&&payload.accounts)?payload.accounts.length:0,
    kdf:'scrypt', cipher:'aes-256-gcm',
    salt:salt.toString('base64'), iv:iv.toString('base64'),
    tag:cipher.getAuthTag().toString('base64'), data:data.toString('base64') };
}
function decryptSync(file, password){
  if(!file || file.type!==MAGIC || !file.data) throw new Error('Not a valid MuseDix sync file');
  if(!password) throw new Error('Enter the sync password');
  try{
    const key = crypto.scryptSync(String(password), Buffer.from(file.salt,'base64'), 32);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(file.iv,'base64'));
    decipher.setAuthTag(Buffer.from(file.tag,'base64'));
    const plain = Buffer.concat([decipher.update(Buffer.from(file.data,'base64')), decipher.final()]);
    return JSON.parse(plain.toString('utf8'));
  }catch{ throw new Error('Wrong sync password or the sync file is damaged'); }
}
function cleanCookie(c){
  if(!c||!c.name||!c.domain) return null;
  return { name:String(c.name).slice(0,200), value:String(c.value||'').slice(0,8192),
    domain:String(c.domain).slice(0,200), path:String(c.path||'/').slice(0,200),
    secure:!!c.secure, httpOnly:!!c.httpOnly,
    expirationDate: typeof c.expirationDate==='number'&&isFinite(c.expirationDate)?c.expirationDate:undefined,
    sameSite:['unspecified','no_restriction','lax','strict'].includes(c.sameSite)?c.sameSite:undefined };
}
function cookieUrl(c){
  const host=String(c.domain||'').replace(/^\./,'');
  return (c.secure?'https://':'http://')+host+(c.path||'/');
}
function makeSyncPayload(accounts, settings, cookiesById){
  return { app:'MuseDix', type:'musedix-sync-payload', version:1,
    exportedAt:new Date().toISOString(),
    settings: settings||{},
    accounts:(accounts||[]).map(a=>({
      name:a.name, note:a.note||'', tag:a.tag||'', url:a.url, color:a.color,
      group:a.group||'Ungrouped', autoOpen:!!a.autoOpen, pinned:!!a.pinned,
      proxy:a.proxy||null, proxyCountry:a.proxyCountry||null, proxySpeedMs:a.proxySpeedMs!=null?a.proxySpeedMs:null,
      tokenHistory:Array.isArray(a.tokenHistory)?a.tokenHistory.slice(-100):[],
      openHistory:Array.isArray(a.openHistory)?a.openHistory.slice(-50):[],
      lastOpenedAt:a.lastOpenedAt||null, fingerprint:a.fingerprint||null,
      bookmarks:a.bookmarks||[], proxyChain:a.proxyChain||[], sharedWith:a.sharedWith||[],
      downloadFolder:a.downloadFolder||'', extensionNote:a.extensionNote||'',
      loginLocations:a.loginLocations||[],
      cookies:((cookiesById&&cookiesById[a.id])||[]).map(cleanCookie).filter(Boolean)
    })) };
}
function parseSyncPayload(data){
  if(!data||data.type!=='musedix-sync-payload'||!Array.isArray(data.accounts))
    throw new Error('Sync file content is not valid');
  return { settings:(data.settings&&typeof data.settings==='object')?data.settings:{},
    accounts:data.accounts.filter(a=>a&&String(a.name||'').trim()).map(a=>({
      name:String(a.name).trim().slice(0,60), note:String(a.note||'').slice(0,500),
      tag:String(a.tag||'').slice(0,24), url:a.url, color:a.color,
      group:String(a.group||'Ungrouped').slice(0,40), autoOpen:!!a.autoOpen, pinned:!!a.pinned,
      proxy:a.proxy||null, proxyCountry:a.proxyCountry||null,
      proxySpeedMs:typeof a.proxySpeedMs==='number'?a.proxySpeedMs:null,
      tokenHistory:Array.isArray(a.tokenHistory)?a.tokenHistory:[], openHistory:Array.isArray(a.openHistory)?a.openHistory:[],
      lastOpenedAt:a.lastOpenedAt||null, fingerprint:a.fingerprint||null,
      bookmarks:a.bookmarks||[], proxyChain:a.proxyChain||[], sharedWith:a.sharedWith||[],
      downloadFolder:a.downloadFolder||'', extensionNote:a.extensionNote||'',
      loginLocations:a.loginLocations||[],
      cookies:(Array.isArray(a.cookies)?a.cookies:[]).map(cleanCookie).filter(Boolean) })) };
}
// Google Drive OAuth (user's own Google Cloud OAuth client, drive.appdata scope)
function driveAuthUrl(clientId, redirectUri, state){
  const p=new URLSearchParams({ client_id:clientId, redirect_uri:redirectUri,
    response_type:'code', scope:'https://www.googleapis.com/auth/drive.appdata',
    access_type:'offline', prompt:'consent', state:state||'' });
  return 'https://accounts.google.com/o/oauth2/v2/auth?'+p.toString();
}
const DRIVE_FILE_NAME='musedix-sync.json';
module.exports={encryptSync,decryptSync,cleanCookie,cookieUrl,makeSyncPayload,parseSyncPayload,driveAuthUrl,DRIVE_FILE_NAME};
