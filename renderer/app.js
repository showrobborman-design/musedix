'use strict';
const COLORS = ['#f5c542','#2dd4bf','#a78bfa','#fb7185','#38bdf8','#4ade80','#f97316','#e879f9'];
let accounts = [], editingId = null, deletingId = null, selectedColor = COLORS[0];
let settings = { theme:'dark', lowTokenThreshold:20, tokenAlerts:true, autoOpenOnStart:true, refreshSeconds:20, sortMode:'group', updateUrl:'' };
let visibleList = [];
let activeGroup = '';
const groupOf = a => (a.group||'Ungrouped');
function applyTheme(){ document.body.classList.toggle('light', settings.theme==='light'); $('themeBtn').textContent = settings.theme==='light' ? '🌙 Dark' : '☀ Light'; }
const $ = id => document.getElementById(id);
const bn = n => Number(n).toLocaleString('en-US');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function toast(msg){ const t=$('toast'); t.textContent=msg; t.classList.remove('hidden'); setTimeout(()=>t.classList.add('hidden'),2600); }
function when(iso){ if(!iso) return 'Not opened yet'; const d=new Date(iso); return d.toLocaleString('en-US',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}); }
function quotaHtml(a){
  const q = a.quota;
  if(q && q.found){
    const pct = q.percentRemaining!=null ? Math.max(0,Math.min(100,q.percentRemaining)) : null;
    const low = pct!=null && pct<=20;
    return `<div class="quota ${low?'low':''}">
      <div class="quota-top"><span>⚡ Tokens / Quota</span><b>${esc(q.label)}</b></div>
      ${pct!=null?`<div class="qbar"><i style="width:${pct}%"></i></div>`:''}
      <small>${a.isOpen?'● Live':'Last known'} · checked ${when(q.checkedAt)}${q.detail?' · '+esc(q.detail):''}</small>
    </div>`;
  }
  return `<div class="quota unknown">
    <div class="quota-top"><span>⚡ Tokens / Quota</span><b>Check in Muse</b></div>
    <small>${a.isOpen?'Not shown on the open page yet — open Muse quota/usage in that window, then Refresh.':'Open this account, then MuseDix reads the quota Muse shows on the page.'}</small>
  </div>`;
}
function loginInfo(a){
  const l = a.login;
  if(l && l.state==='in') return { state:'in', label:'Logged in', dot:'green' };
  if(l && l.state==='out') return { state:'out', label:'Not logged in', dot:'red' };
  return { state:'checking', label:'Checking', dot:'amber' };
}
function loginHtml(a){
  const info = loginInfo(a); const l = a.login || {};
  const whenText = l.checkedAt ? ' · checked ' + when(l.checkedAt) : '';
  const liveText = a.isOpen ? (info.state==='checking' ? 'Checking live…' : '● Live') : (l.checkedAt ? 'Last known' : 'Open to check');
  return `<div class="login ${info.state}">
    <span class="login-dot ${info.dot}"></span>
    <div><b>${info.label}</b><small>${liveText}${whenText}${l.detail?' · '+esc(l.detail):''}</small></div>
  </div>`;
}
function quotaShort(a){
  const q=a.quota;
  return q&&q.found ? '⚡ '+q.label : '⚡ Check in Muse';
}


function tokenValue(a){ const q=a.quota; if(!q||!q.found) return null;
  if(q.percentRemaining!=null) return q.percentRemaining;
  const m=String(q.remainingText||'').replace(/,/g,'').match(/([\d.]+)\s*([KM])?/i); if(!m) return null;
  let v=parseFloat(m[1]); if(/k/i.test(m[2]||''))v*=1e3; if(/m/i.test(m[2]||''))v*=1e6; return isFinite(v)?v:null; }
function sortClient(list){
  const mode=settings.sortMode||'group';
  return list.slice().sort((x,y)=>{
    const pin=(y.pinned?1:0)-(x.pinned?1:0); if(pin) return pin;
    if(mode==='tokens-high'||mode==='tokens-low'){
      const vx=tokenValue(x),vy=tokenValue(y);
      if(vx==null&&vy==null) return x.name.localeCompare(y.name);
      if(vx==null) return 1; if(vy==null) return -1;
      return (mode==='tokens-high'?vy-vx:vx-vy)||x.name.localeCompare(y.name);
    }
    if(mode==='recent') return String(y.lastOpenedAt||'').localeCompare(String(x.lastOpenedAt||''))||x.name.localeCompare(y.name);
    if(mode==='group') return groupOf(x).localeCompare(groupOf(y))||x.name.localeCompare(y.name);
    return x.name.localeCompare(y.name);
  });
}
function historySvg(a){
  const h=(a.tokenHistory||[]).filter(x=>x&&x.percent!=null);
  if(h.length<2) return '<p class="send-result">Not enough history yet. Open this account and let MuseDix read the quota Muse shows — every real reading is saved here. No number is ever invented.</p>';
  const w=520,hh=150,pad=10;
  const pts=h.map((x,i)=>Math.round(pad+i*(w-2*pad)/(h.length-1))+','+Math.round(hh-pad-(x.percent/100)*(hh-2*pad))).join(' ');
  const days={}; for(let i=1;i<h.length;i++){ const d=h[i-1].percent-h[i].percent;
    if(d>0){ const day=String(h[i].at).slice(0,10); days[day]=(days[day]||0)+d; } }
  const dayRows=Object.keys(days).sort().slice(-7).map(d=>`<div class="health-row"><span>${esc(d)}</span><b>−${days[d]}% used</b></div>`).join('');
  return `<svg viewBox="0 0 ${w} ${hh}" class="history-chart" preserveAspectRatio="none">
    <polyline points="${pts}" fill="none" stroke="url(#hg)" stroke-width="3" stroke-linejoin="round"/>
    <defs><linearGradient id="hg" x1="0" x2="1"><stop offset="0" stop-color="#2dd4bf"/><stop offset="1" stop-color="#f5c542"/></linearGradient></defs></svg>
    <p class="send-result">${h.length} readings · first ${h[0].percent}% (${when(h[0].at)}) → latest ${h[h.length-1].percent}% (${when(h[h.length-1].at)})</p>
    ${dayRows?'<b class="health-sub">Daily usage</b>'+dayRows:''}`;
}

function render(){
  const q = $('search').value.trim().toLowerCase();
  const groups = [...new Set(accounts.map(groupOf))].sort((x,y)=>x==='Ungrouped'?1:y==='Ungrouped'?-1:x.localeCompare(y));
  if(activeGroup && !groups.includes(activeGroup)) activeGroup='';
  $('groupChips').innerHTML = [''].concat(groups).map(g =>
    `<button class="chip ${g===activeGroup?'sel':''}" data-group="${esc(g)}">${g?esc(g):'All Groups'} <small>${g?accounts.filter(a=>groupOf(a)===g).length:accounts.length}</small></button>`).join('');
  document.querySelectorAll('[data-group]').forEach(b=>b.onclick=()=>{activeGroup=b.dataset.group;render();});
  $('groupOptions').innerHTML = groups.map(g=>`<option value="${esc(g)}">`).join('');
  const list = sortClient(accounts.filter(a => (!activeGroup || groupOf(a)===activeGroup) &&
    (!q || (a.name+' '+(a.note||'')+' '+groupOf(a)+' '+((a.proxy&&a.proxy.host)||'')).toLowerCase().includes(q))));
  visibleList = list;
  if($('sortMode').value!==(settings.sortMode||'group')) $('sortMode').value=settings.sortMode||'group';
  $('totalCount').textContent = bn(accounts.length);
  $('openCount').textContent = bn(accounts.filter(a=>a.isOpen).length);
  $('loggedInCount').textContent = bn(accounts.filter(a=>loginInfo(a).state==='in').length);
  $('accountList').innerHTML = list.map(a => `
    <button class="side-item" data-open="${a.id}">
      <span class="avatar" style="background:${a.color}">${esc(a.name.trim()[0]||'M')}</span>
      <span><b>${a.pinned?'📌 ':''}${esc(a.name)}</b><small>${esc(groupOf(a))}${a.autoOpen?' · ⏰ Auto':''} · ${loginInfo(a).label} · ${a.isOpen?'Open':'Closed'} · ${esc(quotaShort(a))} · ${a.proxy?esc(a.proxy.host+':'+a.proxy.port):'Direct'}</small></span>
      <span class="dot ${loginInfo(a).dot}" title="${loginInfo(a).label}"></span>
    </button>`).join('') || '<p style="color:var(--muted);font-size:13px;padding:8px">Nothing found</p>';
  $('empty').classList.toggle('hidden', accounts.length>0);
  let lastGroup = null;
  $('cards').innerHTML = list.map((a,idx) => { const li=loginInfo(a);
    const headKey = a.pinned ? '📌 Pinned' : ((settings.sortMode||'group')==='group' ? '📁 '+groupOf(a) : '');
    const head = headKey && headKey!==lastGroup ? `<div class="group-head">${esc(headKey)} <small>${a.pinned?list.filter(x=>x.pinned).length:list.filter(x=>!x.pinned&&groupOf(x)===groupOf(a)).length}</small></div>` : '';
    lastGroup = headKey; return head + (() => { const q=a.quota; const pct=q&&q.found&&q.percentRemaining!=null?Math.max(0,Math.min(100,q.percentRemaining)):null; return `
    <article class="row" style="--c:${a.color}">
      <span class="avatar" style="background:${a.color}">${esc(a.name.trim()[0]||'M')}</span>
      <div class="row-name"><b title="${esc(a.name)}">${a.pinned?'📌 ':''}${esc(a.name)}${idx<9?' <span class="key-tag">Ctrl+'+(idx+1)+'</span>':''}</b><small title="${esc(a.note||'')}">${esc(groupOf(a))} · ${esc(a.note||a.url.replace(/^https?:\/\//,''))}</small></div>
      <span class="row-login ${li.state}"><span class="login-dot ${li.dot}"></span>${li.label}</span>
      <span class="row-tokens ${pct!=null&&pct<=20?'low':''}" title="${q&&q.found?esc(q.detail||''):''}">⚡ ${q&&q.found?esc(q.label):'Check in Muse'}${pct!=null?`<i class="mini-bar"><em style="width:${pct}%"></em></i>`:''}</span>
      <span class="row-proxy" title="${a.proxy?esc(a.proxy.type+'://'+a.proxy.host+':'+a.proxy.port):'Direct connection'}">🌐 ${a.proxy?esc(a.proxy.host+':'+a.proxy.port):'Direct'}</span>
      <span class="row-window">${a.isOpen?'● Open':'Closed'}</span>
      <button class="row-open" data-open="${a.id}">${a.isOpen?'Go →':'Open →'}</button>
      <button class="row-icon ${a.pinned?'pinned':''}" data-pin="${a.id}" title="${a.pinned?'Unpin':'Pin to top'}">📌</button>
      <button class="row-icon" data-history="${a.id}" title="Token History">📈</button>
      <button class="row-icon" data-health="${a.id}" title="Health Check">🩺</button>
      <button class="row-icon" data-quota="${a.id}" title="Refresh Status">↻</button>
      <button class="row-icon" data-edit="${a.id}" title="Edit">✎</button>
      <button class="row-icon del" data-del="${a.id}" title="Delete">🗑</button>
    </article>`; })(); }).join('');
  document.querySelectorAll('[data-open]').forEach(b=>b.onclick=async()=>{ const r=await window.musedix.open(b.dataset.open); if(r&&r.ok===false) toast(r.error||'Could not open'); });
  document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>window.musedix.close(b.dataset.close));
  document.querySelectorAll('[data-quota]').forEach(b=>b.onclick=async()=>{
    b.textContent='Checking…';
    const r=await window.musedix.refreshQuota(b.dataset.quota).catch(()=>null);
    if(r&&r.ok) toast((r.login?r.login.label:'Checked')+(r.quota&&r.quota.found?' · ⚡ '+r.quota.label:''));
    else toast((r&&r.error)||'Could not check status');
    accounts=await window.musedix.list(); render();
  });
  document.querySelectorAll('[data-checkquota]').forEach(b=>b.onclick=async()=>{
    const r=await window.musedix.checkQuota(b.dataset.checkquota).catch(()=>null);
    toast(r&&r.ok?'Muse window opened — login and quota will refresh live':'Could not open account');
  });
  document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>openModal(accounts.find(a=>a.id===b.dataset.edit)));
  document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{
    const a=accounts.find(x=>x.id===b.dataset.del); deletingId=a.id;
    $('confirmText').textContent = `“${a.name}” will be removed from the list.`;
    $('confirmModal').classList.remove('hidden');
  });
  document.querySelectorAll('[data-pin]').forEach(b=>b.onclick=async()=>{
    const a=accounts.find(x=>x.id===b.dataset.pin);
    accounts=await window.musedix.update(a.id,{pinned:!a.pinned}); render();
    toast(a.pinned?'📌 Unpinned '+a.name:'📌 Pinned '+a.name+' to top');
  });
  document.querySelectorAll('[data-history]').forEach(b=>b.onclick=()=>{
    const a=accounts.find(x=>x.id===b.dataset.history);
    $('historyTitle').textContent='📈 Token History — '+a.name;
    $('historyBody').innerHTML=historySvg(a);
    $('historyModal').classList.remove('hidden');
  });
  document.querySelectorAll('[data-health]').forEach(b=>b.onclick=()=>runHealth([b.dataset.health]));
}
function renderColors(){
  $('colors').innerHTML = COLORS.map(c=>`<button type="button" class="swatch ${c===selectedColor?'sel':''}" data-color="${c}" style="background:${c}" aria-label="Color"></button>`).join('');
  document.querySelectorAll('[data-color]').forEach(b=>b.onclick=()=>{selectedColor=b.dataset.color;renderColors();});
}
function openModal(acc){
  editingId = acc ? acc.id : null;
  $('modalTitle').textContent = acc ? 'Edit Account' : 'New Account';
  $('fName').value = acc ? acc.name : '';
  $('fNote').value = acc ? (acc.note||'') : '';
  $('fGroup').value = acc ? groupOf(acc) : (activeGroup||'');
  $('fAutoOpen').checked = acc ? !!acc.autoOpen : false;
  $('fPinned').checked = acc ? !!acc.pinned : false;
  $('fUrl').value = acc ? acc.url : 'https://muse.ai';
  selectedColor = acc ? acc.color : COLORS[accounts.length % COLORS.length];
  const px = acc && acc.proxy ? acc.proxy : null;
  $('fProxyType').value = px ? px.type : 'http';
  $('fProxyHost').value = px ? px.host : '';
  $('fProxyPort').value = px ? px.port : '';
  $('fProxyUser').value = px ? (px.username||'') : '';
  $('fProxyPass').value = '';
  $('fProxyPass').placeholder = px && px.hasPassword ? '•••••••• (saved — leave blank to keep)' : 'Optional';
  $('proxyResult').textContent = '';
  renderColors();
  $('modal').classList.remove('hidden');
  setTimeout(()=>$('fName').focus(),50);
}
$('addBtn').onclick = () => openModal(null);
$('cancelBtn').onclick = () => $('modal').classList.add('hidden');
$('saveBtn').onclick = async () => {
  const input = { name:$('fName').value, note:$('fNote').value, url:$('fUrl').value, color:selectedColor, group:$('fGroup').value, autoOpen:$('fAutoOpen').checked, pinned:$('fPinned').checked,
    proxy:{ type:$('fProxyType').value, host:$('fProxyHost').value, port:$('fProxyPort').value, username:$('fProxyUser').value, password:$('fProxyPass').value } };
  if(!input.name.trim()){ toast('Please enter an account name first'); $('fName').focus(); return; }
  try{
    if(editingId){ accounts = await window.musedix.update(editingId, input); toast('✅ Saved'); }
    else { await window.musedix.add(input); accounts = await window.musedix.list(); toast('✅ New account added'); }
    $('modal').classList.add('hidden'); render();
  }catch(e){ toast('Something went wrong: '+(e.message||e)); }
};
$('confirmCancel').onclick = () => $('confirmModal').classList.add('hidden');
$('confirmDelete').onclick = async () => {
  accounts = await window.musedix.remove(deletingId, $('wipeData').checked);
  $('confirmModal').classList.add('hidden'); render(); toast('🗑 Account deleted');
};
$('testProxyBtn').onclick = async () => {
  const btn=$('testProxyBtn'); btn.textContent='Testing…'; $('proxyResult').textContent='';
  const r = await window.musedix.testProxy({ type:$('fProxyType').value, host:$('fProxyHost').value, port:$('fProxyPort').value, username:$('fProxyUser').value, password:$('fProxyPass').value }).catch(e=>({ok:false,error:e.message}));
  btn.textContent='Test Proxy';
  $('proxyResult').textContent = r && r.ok ? '✅ Works'+(r.ip?' · IP '+r.ip:'') : '❌ '+((r&&r.error)||'Failed');
  $('proxyResult').style.color = r && r.ok ? '#86efac' : '#fda4af';
};
$('search').oninput = render;
$('dataDirBtn').onclick = () => window.musedix.openDataDir();
$('refreshAllBtn').onclick = async () => {
  $('refreshAllBtn').textContent = 'Checking…';
  await window.musedix.refreshAllQuota().catch(()=>null);
  accounts = await window.musedix.list(); render();
  $('refreshAllBtn').textContent = '↻ Refresh All Status';
  toast('Login + token check done for open accounts');
};
document.addEventListener('keydown', e => { if(e.key==='Escape'){ $('modal').classList.add('hidden'); $('confirmModal').classList.add('hidden'); $('sendModal').classList.add('hidden'); $('settingsModal').classList.add('hidden'); $('historyModal').classList.add('hidden'); $('proxyImportModal').classList.add('hidden'); $('healthModal').classList.add('hidden'); }});
window.musedix.onChanged(list => { accounts = list; render(); });

$('themeBtn').onclick = async () => {
  settings = await window.musedix.setSettings({ theme: settings.theme==='light' ? 'dark' : 'light' });
  applyTheme(); toast(settings.theme==='light' ? '☀ Light mode' : '🌙 Dark mode');
};
$('sendAllBtn').onclick = () => {
  const groups = [...new Set(accounts.map(groupOf))];
  $('sendGroup').innerHTML = '<option value="">All accounts</option>' + groups.map(g=>`<option value="${esc(g)}">${esc(g)} only</option>`).join('');
  $('sendResult').textContent = accounts.length + ' account(s) · ' + accounts.filter(a=>a.isOpen).length + ' open now';
  $('sendModal').classList.remove('hidden'); setTimeout(()=>$('sendText').focus(),50);
};
$('sendCancel').onclick = () => $('sendModal').classList.add('hidden');
$('sendGo').onclick = async () => {
  const message = $('sendText').value.trim();
  if(!message){ toast('Please type a message first'); return; }
  $('sendGo').textContent = 'Sending…'; $('sendResult').textContent = 'Sending to accounts…';
  const r = await window.musedix.sendToAll({ message, group:$('sendGroup').value || null,
    openClosed:$('sendOpenClosed').checked, pressEnter:$('sendPressEnter').checked }).catch(e=>({ok:false,error:e.message}));
  $('sendGo').textContent = 'Send';
  if(r && r.ok){
    $('sendResult').innerHTML = '✅ ' + r.sentCount + ' / ' + r.total + ' done<br>' +
      r.results.map(x=>esc(x.name)+': '+(x.ok?(x.sent?'sent':'filled'):'❌ '+esc(x.error||'failed'))).join('<br>');
    toast('✉ Send to All: ' + r.sentCount + '/' + r.total);
  } else $('sendResult').textContent = '❌ ' + ((r&&r.error)||'Failed');
};
async function refreshLicenseState(){
  const st = await window.musedix.licenseStatus().catch(()=>({licensed:false}));
  $('licenseState').textContent = st.licensed
    ? '✅ Licensed' + (st.owner ? ' (owner)' : ' · ' + st.key) : '🔒 Not activated yet';
  $('licenseGate').classList.toggle('hidden', !!st.licensed);
  return st;
}
$('settingsBtn').onclick = async () => {
  $('setTheme').value = settings.theme;
  $('setAlerts').checked = !!settings.tokenAlerts;
  $('setThreshold').value = settings.lowTokenThreshold;
  $('setAutoOpen').checked = !!settings.autoOpenOnStart;
  $('setRefresh').value = String(settings.refreshSeconds==null?20:settings.refreshSeconds);
  $('setSort').value = settings.sortMode||'group';
  $('setUpdateUrl').value = settings.updateUrl||'';
  $('updateResult').textContent='';
  await refreshLicenseState();
  $('settingsModal').classList.remove('hidden');
};
$('settingsClose').onclick = () => $('settingsModal').classList.add('hidden');
$('settingsSave').onclick = async () => {
  settings = await window.musedix.setSettings({ theme:$('setTheme').value,
    tokenAlerts:$('setAlerts').checked, lowTokenThreshold:Number($('setThreshold').value),
    autoOpenOnStart:$('setAutoOpen').checked, refreshSeconds:Number($('setRefresh').value),
    sortMode:$('setSort').value, updateUrl:$('setUpdateUrl').value.trim() });
  applyTheme(); $('settingsModal').classList.add('hidden'); render(); toast('✅ Settings saved');
};
$('licenseGenerate').onclick = async () => {
  const r = await window.musedix.generateLicense();
  if(r && r.key){ $('licenseKey').value = r.key; $('licenseKey').select();
    try{ await navigator.clipboard.writeText(r.key); toast('🔑 New key generated and copied'); }
    catch{ toast('🔑 New key generated — copy it now'); } }
};
$('licenseActivate').onclick = async () => {
  const r = await window.musedix.activateLicense($('licenseKey').value);
  toast(r && r.ok ? '✅ License activated' : '❌ ' + ((r&&r.error)||'Invalid key'));
  await refreshLicenseState();
};
$('gateActivate').onclick = async () => {
  const r = await window.musedix.activateLicense($('gateKey').value);
  if(r && r.ok){ toast('✅ License activated'); await refreshLicenseState(); }
  else $('gateResult').textContent = '❌ ' + ((r&&r.error)||'Invalid license key');
};
$('backupExport').onclick = async () => {
  const r = await window.musedix.exportBackup($('backupPasswords').checked);
  toast(r && r.ok ? '💾 Backup saved (' + r.count + ' accounts)' : 'Backup canceled');
};
async function doImport(mode){
  if(mode==='replace' && !confirm('Replace ALL current accounts with the backup list?')) return;
  const r = await window.musedix.importBackup(mode);
  if(r && r.ok){ accounts = await window.musedix.list(); render(); toast('💾 Imported ' + r.imported + ' account(s)'); }
  else if(r && !r.canceled) toast('❌ ' + (r.error||'Import failed'));
}
$('backupImportMerge').onclick = () => doImport('merge');
$('backupImportReplace').onclick = () => doImport('replace');

$('sortMode').onchange = async () => {
  settings = await window.musedix.setSettings({ sortMode:$('sortMode').value });
  render(); toast('↕ Sorted: '+$('sortMode').selectedOptions[0].textContent);
};
document.addEventListener('keydown', async e => {
  if(!(e.ctrlKey||e.metaKey) || e.altKey) return;
  const tag=(document.activeElement&&document.activeElement.tagName)||'';
  if(['INPUT','TEXTAREA','SELECT'].includes(tag)) return;
  const n=parseInt(e.key,10);
  if(n>=1&&n<=9&&visibleList[n-1]){ e.preventDefault();
    const r=await window.musedix.open(visibleList[n-1].id);
    toast(r&&r.ok===false?(r.error||'Could not open'):'⌨ Opening '+visibleList[n-1].name); }
});
$('historyClose').onclick=()=>$('historyModal').classList.add('hidden');
$('proxyImportBtn').onclick=()=>{ $('proxyImportModal').classList.remove('hidden'); setTimeout(()=>$('proxyListText').focus(),50); };
$('proxyImportCancel').onclick=()=>$('proxyImportModal').classList.add('hidden');
$('proxyImportGo').onclick=async()=>{
  if(!$('proxyListText').value.trim()){ toast('Paste at least one proxy line first'); return; }
  $('proxyImportGo').textContent='Importing…';
  const r=await window.musedix.importProxies({text:$('proxyListText').value,mode:$('proxyAssignMode').value}).catch(e=>({ok:false,error:e.message}));
  $('proxyImportGo').textContent='Import & Assign';
  if(r&&r.ok){
    $('proxyImportResult').innerHTML='✅ '+r.assigned+' account(s) got a proxy from '+r.proxyCount+' valid line(s).'+
      (r.errors&&r.errors.length?'<br>⚠️ Skipped: '+r.errors.map(esc).join('<br>'):'');
    accounts=await window.musedix.list(); render(); toast('🌐 Proxies assigned to '+r.assigned+' account(s)');
  } else $('proxyImportResult').innerHTML='❌ '+esc((r&&r.error)||'Import failed')+
      (r&&r.errors&&r.errors.length?'<br>'+r.errors.map(esc).join('<br>'):'');
};
async function runHealth(ids){
  $('healthModal').classList.remove('hidden');
  $('healthBody').innerHTML='<p class="send-result">🩺 Checking login, tokens and proxy…</p>';
  const rows=[];
  for(const id of ids){
    const r=await window.musedix.health(id,$('healthOpenClosed').checked).catch(e=>({ok:false,error:e.message}));
    if(r&&r.ok) rows.push(`<div class="health-card"><b>${r.summary.overall==='ok'?'✅':r.summary.overall==='warn'?'⚠️':'❌'} ${esc(r.name)} — ${esc(r.summary.label)}</b>`+
      r.checks.map(c=>`<div class="health-row"><span>${c.status==='ok'?'✅':c.status==='warn'?'⚠️':'❌'} ${esc(c.name)}</span><small>${esc(c.detail)}</small></div>`).join('')+'</div>');
    else rows.push('<div class="health-card">❌ '+esc((r&&r.error)||'Health check failed')+'</div>');
    $('healthBody').innerHTML=rows.join('');
  }
  accounts=await window.musedix.list(); render();
}
$('healthAllBtn').onclick=()=>{ if(!accounts.length){toast('No accounts yet');return;} runHealth(accounts.map(a=>a.id)); };
$('healthClose').onclick=()=>$('healthModal').classList.add('hidden');
async function doCheckUpdate(showInSettings){
  const btn=showInSettings?$('settingsUpdateBtn'):$('updateBtn');
  const old=btn.textContent; btn.textContent='Checking…';
  if(showInSettings) settings=await window.musedix.setSettings({updateUrl:$('setUpdateUrl').value.trim()});
  const r=await window.musedix.checkUpdate().catch(e=>({ok:false,error:e.message}));
  btn.textContent=old;
  let msg;
  if(r&&r.ok&&r.updateAvailable) msg='⬆ Update available: v'+r.latestVersion+' (you have v'+r.currentVersion+')'+(r.notes?' — '+r.notes:'');
  else if(r&&r.ok) msg='✅ MuseDix is up to date (v'+r.currentVersion+')';
  else msg='❌ '+((r&&r.error)||'Update check failed');
  if(showInSettings) $('updateResult').textContent=msg;
  toast(msg);
  if(r&&r.ok&&r.updateAvailable&&r.url&&confirm(msg+'\n\nOpen the download page?')) window.musedix.openExternal(r.url);
  if(r&&r.needsUrl&&!showInSettings) $('settingsBtn').click();
}
$('updateBtn').onclick=()=>doCheckUpdate(false);
$('settingsUpdateBtn').onclick=()=>doCheckUpdate(true);
window.musedix.onTokenLow(info => toast('⚠️ Tokens low — ' + info.name + ': ' + info.label));
(async () => {
  settings = await window.musedix.getSettings().catch(()=>settings);
  applyTheme();
  accounts = await window.musedix.list();
  await refreshLicenseState();
  const info = await window.musedix.info().catch(()=>null);
  if(info) $('ver').textContent = '· MuseDix v'+info.version;
  render();
})();
