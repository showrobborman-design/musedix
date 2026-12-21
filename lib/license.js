'use strict';
const crypto = require('crypto');
// Local license gate (Studio Keys style). Keys are generated/validated
// offline with a checksum. This is a local gate only — it is not a server
// activation system and cannot stop a determined person with the source.
const SALT = 'MuseDix-License-v1';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function checksum(body){
  const h = crypto.createHash('sha256').update(SALT + ':' + body).digest();
  let out = '';
  for(let i=0;i<4;i++) out += ALPHABET[h[i] % ALPHABET.length];
  return out;
}
function generateLicenseKey(){
  const groups = [];
  for(let g=0; g<3; g++){
    let s='';
    for(let i=0;i<4;i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
    groups.push(s);
  }
  const body = groups.join('-');
  return 'MUSEDIX-' + body + '-' + checksum(body);
}
function normalizeLicenseKey(key){
  return String(key||'').trim().toUpperCase().replace(/\s+/g,'');
}
function validateLicenseKey(key){
  const k = normalizeLicenseKey(key);
  const m = k.match(/^MUSEDIX-([A-Z2-9]{4})-([A-Z2-9]{4})-([A-Z2-9]{4})-([A-Z2-9]{4})$/);
  if(!m) return false;
  const body = [m[1],m[2],m[3]].join('-');
  // reject characters outside alphabet
  if(body.replace(/-/g,'').split('').some(c=>!ALPHABET.includes(c))) return false;
  return checksum(body) === m[4];
}
module.exports = { generateLicenseKey, validateLicenseKey, normalizeLicenseKey };
