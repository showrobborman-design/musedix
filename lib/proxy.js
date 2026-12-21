'use strict';
const TYPES=['http','https','socks5','socks4'];
function cleanProxy(input, existing){
  if(!input) return null;
  const host=String(input.host||'').trim().replace(/^https?:\/\//i,'').replace(/\/.*$/,'').slice(0,255);
  if(!host) return null;
  const port=parseInt(input.port,10);
  if(!Number.isInteger(port)||port<1||port>65535) throw new Error('Proxy port must be 1-65535');
  if(!/^[a-zA-Z0-9._-]+$/.test(host)) throw new Error('Proxy host is invalid');
  const type=TYPES.includes(String(input.type||'http').toLowerCase())?String(input.type).toLowerCase():'http';
  let password=String(input.password||'');
  if(!password && existing && existing.host===host && existing.port===port) password=existing.password||'';
  return {type,host,port,username:String(input.username||'').trim().slice(0,120),password:password.slice(0,200)};
}
function proxyRules(p){ return p?`${p.type}://${p.host}:${p.port}`:''; }
function publicProxy(p){ return p?{type:p.type,host:p.host,port:p.port,username:p.username||'',hasPassword:!!p.password}:null; }
function proxyLabel(p){ return p?`${p.type}://${p.host}:${p.port}`:'Direct'; }
module.exports={TYPES,cleanProxy,proxyRules,publicProxy,proxyLabel};
