'use strict';
const COLORS = ['#f5c542','#2dd4bf','#a78bfa','#fb7185','#38bdf8','#4ade80','#f97316','#e879f9'];
let accounts = [], editingId = null, deletingId = null, selectedColor = COLORS[0];
let settings = { theme:'dark', lowTokenThreshold:20, tokenAlerts:true, autoOpenOnStart:true, refreshSeconds:20, sortMode:'group', updateUrl:'', accent:'gold', fontSize:14, templates:[] };
let visibleList = [];
let activeGroup = '';
const groupOf = a => (a.group||'Ungrouped');
const ACCENTS={gold:['#f5c542','#2dd4bf'],teal:['#2dd4bf','#38bdf8'],purple:['#a78bfa','#e879f9'],pink:['#fb7185','#f97316'],blue:['#38bdf8','#818cf8'],green:['#4ade80','#2dd4bf']};
function applyTheme(){ document.body.classList.toggle('light', settings.theme==='light'); $('themeBtn').textContent = settings.theme==='light' ? '🌙 Dark' : '☀ Light';
  const ac=ACCENTS[settings.accent]||ACCENTS.gold;
  document.documentElement.style.setProperty('--gold',ac[0]); document.documentElement.style.setProperty('--teal',ac[1]);
  document.documentElement.style.setProperty('--fs',(settings.fontSize||14)+'px'); }
function relTime(iso){ if(!iso) return 'Never opened'; const d=Date.now()-new Date(iso).getTime();
  if(d<60000) return 'Just now'; const m=Math.floor(d/60000); if(m<60) return m+'m ago';
  const h=Math.floor(m/60); if(h<24) return h+'h ago'; const dd=Math.floor(h/24); return dd<30?dd+'d ago':Math.floor(dd/30)+'mo ago'; }
function flag(code){ const c=String(code||'').toUpperCase(); if(!/^[A-Z]{2}$/.test(c)) return '🌐';
  return String.fromCodePoint(...[...c].map(ch=>0x1F1E6+ch.charCodeAt(0)-65)); }
function totalTokenLabel(){ let pct=0,pc=0,unknown=0;
  for(const a of accounts){ const q=a.quota; if(q&&q.found&&q.percentRemaining!=null){pct+=q.percentRemaining;pc++;} else if(!q||!q.found) unknown++; }
  return '⚡ Total tokens: '+(pc?Math.round(pct)+'% ('+pc+' acct)':'Check in Muse')+(unknown?' · '+unknown+' unknown':''); }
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
    (!q || (a.name+' '+(a.note||'')+' '+(a.tag||'')+' '+groupOf(a)+' '+((a.proxy&&a.proxy.host)||'')).toLowerCase().includes(q))));
  visibleList = list;
  if($('sortMode').value!==(settings.sortMode||'group')) $('sortMode').value=settings.sortMode||'group';
  $('totalCount').textContent = bn(accounts.length);
  $('openCount').textContent = bn(accounts.filter(a=>a.isOpen).length);
  $('loggedInCount').textContent = bn(accounts.filter(a=>loginInfo(a).state==='in').length);
  $('totalToken').textContent = totalTokenLabel();
  $('accountList').innerHTML = list.map(a => `
    <button class="side-item" data-open="${a.id}">
      <span class="avatar" style="background:${a.color}">${esc(a.name.trim()[0]||'M')}</span>
      <span><b>${a.pinned?'📌 ':''}${esc(a.name)}${a.tag?' <span class="tag-chip" style="border-color:'+a.color+'">'+esc(a.tag)+'</span>':''}</b><small>${esc(groupOf(a))} · ${relTime(a.lastOpenedAt)}${a.autoOpen?' · ⏰ Auto':''} · ${loginInfo(a).label} · ${a.isOpen?'Open':'Closed'} · ${esc(quotaShort(a))} · ${a.proxy?esc(a.proxy.host+':'+a.proxy.port):'Direct'}</small></span>
      <span class="dot ${loginInfo(a).dot}" title="${loginInfo(a).label}"></span>
    </button>`).join('') || '<p style="color:var(--muted);font-size:13px;padding:8px">Nothing found</p>';
  $('empty').classList.toggle('hidden', accounts.length>0);
  let lastGroup = null;
  $('cards').innerHTML = list.map((a,idx) => { const li=loginInfo(a);
    const headKey = a.pinned ? '📌 Pinned' : ((settings.sortMode||'group')==='group' ? '📁 '+groupOf(a) : '');
    const head = headKey && headKey!==lastGroup ? `<div class="group-head">${esc(headKey)} <small>${a.pinned?list.filter(x=>x.pinned).length:list.filter(x=>!x.pinned&&groupOf(x)===groupOf(a)).length}</small></div>` : '';
    lastGroup = headKey; return head + (() => { const q=a.quota; const pct=q&&q.found&&q.percentRemaining!=null?Math.max(0,Math.min(100,q.percentRemaining)):null; return `
    <article class="row ${pct!=null&&pct<=(settings.lowTokenThreshold||20)?'low-token':''}" style="--c:${a.color}">
      <span class="avatar" style="background:${a.color}">${esc(a.name.trim()[0]||'M')}</span>
      <div class="row-name"><b title="${esc(a.name)}">${a.pinned?'📌 ':''}${esc(a.name)}</b><small title="${esc(a.note||'')}">${esc(groupOf(a))}${a.tag?' · 🏷 '+esc(a.tag):''} · ${relTime(a.lastOpenedAt)} · ${esc(a.note||a.url.replace(/^https?:\/\//,''))}</small></div>
      <span class="row-login ${li.state}"><span class="login-dot ${li.dot}"></span>${li.label}</span>
      <span class="row-tokens ${pct!=null&&pct<=20?'low':''}" title="${q&&q.found?esc(q.detail||''):''}">⚡ ${q&&q.found?esc(q.label):'Check in Muse'}${pct!=null?`<i class="mini-bar"><em style="width:${pct}%"></em></i>`:''}</span>
      <span class="row-proxy" title="${a.proxy?esc(a.proxy.type+'://'+a.proxy.host+':'+a.proxy.port+(a.proxyCountry?' · '+(a.proxyCountry.name||a.proxyCountry.code):'')+(a.proxySpeedMs!=null?' · '+a.proxySpeedMs+'ms':'')):'Direct connection'}">${a.proxy?flag(a.proxyCountry&&a.proxyCountry.code)+' '+esc(a.proxy.host+':'+a.proxy.port)+(a.proxySpeedMs!=null?' · '+(a.proxySpeedMs<1000?a.proxySpeedMs+'ms':(Math.round(a.proxySpeedMs/100)/10)+'s'):''):'🌐 Direct'}</span>
      <span class="row-window">${a.isOpen?'● Open':'Closed'}</span>
      <button class="row-open" data-open="${a.id}">${a.isOpen?'Go →':'Open →'}</button>
      <button class="row-icon ${a.pinned?'pinned':''}" data-pin="${a.id}" title="${a.pinned?'Unpin':'Pin to top'}">📌</button>
      <button class="row-icon" data-history="${a.id}" title="Token History">📈</button>
      <button class="row-icon" data-health="${a.id}" title="Health Check">🩺</button>
      <button class="row-icon" data-quota="${a.id}" title="Refresh Status">↻</button>
      <button class="row-icon" data-edit="${a.id}" title="Edit">✎</button>
      <button class="row-icon" data-clone="${a.id}" title="Clone Account">⧉</button>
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
    $('historyBody').innerHTML=historySvg(a)+'<b class="health-sub">🕘 Open history ('+((a.openHistory||[]).length)+')</b>'+
      ((a.openHistory||[]).slice(-10).reverse().map(t=>'<div class="health-row"><span>'+esc(when(t))+'</span><small>'+relTime(t)+'</small></div>').join('')||'<p class="send-result">Not opened yet.</p>');
    $('historyModal').classList.remove('hidden');
  });
  document.querySelectorAll('[data-health]').forEach(b=>b.onclick=()=>runHealth([b.dataset.health]));
  document.querySelectorAll('[data-clone]').forEach(b=>b.onclick=async()=>{
    const r=await window.musedix.clone(b.dataset.clone).catch(e=>({ok:false,error:e.message}));
    if(r&&r.ok){ accounts=await window.musedix.list(); render(); toast('⧉ Cloned as '+r.account.name+' (fresh profile — login again)'); }
    else toast('❌ '+((r&&r.error)||'Clone failed')); });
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
  $('fTag').value = acc ? (acc.tag||'') : '';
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
  const input = { name:$('fName').value, note:$('fNote').value, tag:$('fTag').value, url:$('fUrl').value, color:selectedColor, group:$('fGroup').value, autoOpen:$('fAutoOpen').checked, pinned:$('fPinned').checked,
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
document.addEventListener('keydown', e => { if(e.key==='Escape'){ $('modal').classList.add('hidden'); $('confirmModal').classList.add('hidden'); $('sendModal').classList.add('hidden'); $('settingsModal').classList.add('hidden'); $('historyModal').classList.add('hidden'); $('proxyImportModal').classList.add('hidden'); $('healthModal').classList.add('hidden'); $('bulkModal').classList.add('hidden'); }});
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

// ---- v1.3.0 ----
$('bulkBtn').onclick=()=>{ $('bulkModal').classList.remove('hidden'); setTimeout(()=>$('bulkText').focus(),50); };
$('bulkCancel').onclick=()=>$('bulkModal').classList.add('hidden');
$('bulkGo').onclick=async()=>{
  if(!$('bulkText').value.trim()){ toast('Paste at least one account line first'); return; }
  $('bulkGo').textContent='Adding…';
  const r=await window.musedix.bulkAdd({text:$('bulkText').value}).catch(e=>({ok:false,error:e.message}));
  $('bulkGo').textContent='Add All';
  if(r&&r.ok){ accounts=await window.musedix.list(); render();
    $('bulkResult').innerHTML='✅ Added '+r.added+' account(s).'+(r.errors&&r.errors.length?'<br>⚠️ '+r.errors.map(esc).join('<br>'):'');
    toast('＋＋ Added '+r.added+' account(s)'); }
  else $('bulkResult').innerHTML='❌ '+esc((r&&r.error)||'Bulk add failed');
};
$('tileBtn').onclick=async()=>{
  const r=await window.musedix.tile().catch(e=>({ok:false,error:e.message}));
  toast(r&&r.ok?'▦ Tiled '+r.tiled+' window(s)':'❌ '+((r&&r.error)||'Tile failed'));
};
$('csvBtn').onclick=async()=>{
  const r=await window.musedix.exportCsv().catch(e=>({ok:false,error:e.message}));
  toast(r&&r.ok?'⬇ CSV saved ('+r.count+' accounts)':'CSV export canceled');
};
function renderTemplates(){
  const list=settings.templates||[];
  $('templateSelect').innerHTML='<option value="">— No template —</option>'+
    list.map((t,i)=>'<option value="'+i+'">'+esc(t.name)+'</option>').join('');
}
$('templateSelect').onchange=()=>{
  const t=(settings.templates||[])[Number($('templateSelect').value)];
  if(t) $('sendText').value=t.text;
};
$('templateSave').onclick=async()=>{
  const text=$('sendText').value.trim();
  if(!text){ toast('Type a message first, then save it as a template'); return; }
  const name=prompt('Template name:', text.slice(0,30));
  if(!name) return;
  settings=await window.musedix.setSettings({ templates:(settings.templates||[]).concat({name,text}) });
  renderTemplates(); toast('✅ Template saved: '+name);
};
$('templateDelete').onclick=async()=>{
  const i=Number($('templateSelect').value);
  if($('templateSelect').value===''||!(settings.templates||[])[i]){ toast('Select a template first'); return; }
  settings=await window.musedix.setSettings({ templates:settings.templates.filter((_,x)=>x!==i) });
  renderTemplates(); toast('🗑 Template deleted');
};
async function renderSchedules(){
  const list=await window.musedix.schedules().catch(()=>[]);
  $('scheduleList').innerHTML=list.length?('<b class="health-sub">⏰ Scheduled messages</b>'+
    list.slice().reverse().map(s=>'<div class="health-row"><span>'+esc(when(s.at))+' — '+esc(s.message.slice(0,40))+'</span><small>'+
      (s.done?('✅ '+esc(s.result||'Done')):'Pending')+' <button class="row-icon" data-sched-del="'+s.id+'" title="Delete schedule">🗑</button></small></div>').join('')):'';
  document.querySelectorAll('[data-sched-del]').forEach(b=>b.onclick=async()=>{
    await window.musedix.deleteSchedule(b.dataset.schedDel); renderSchedules(); toast('🗑 Schedule deleted'); });
}
$('scheduleGo').onclick=async()=>{
  const message=$('sendText').value.trim(), at=$('scheduleAt').value;
  if(!message){ toast('Type a message first'); return; }
  if(!at){ toast('Pick a date and time for the schedule'); return; }
  const r=await window.musedix.addSchedule({ message, at:new Date(at).toISOString(),
    group:$('sendGroup').value||'', pressEnter:$('sendPressEnter').checked }).catch(e=>({ok:false,error:e.message}));
  if(r&&r.ok){ toast('⏰ Scheduled for '+when(new Date(at).toISOString())); renderSchedules(); }
  else toast('❌ '+((r&&r.error)||'Schedule failed'));
};
const _sendAllOpen=$('sendAllBtn').onclick;
$('sendAllBtn').onclick=()=>{ _sendAllOpen(); renderTemplates(); renderSchedules(); };
// PIN lock
async function refreshPinGate(){
  const st=await window.musedix.pinStatus().catch(()=>({hasPin:false,unlocked:true}));
  $('pinGate').classList.toggle('hidden', !(st.hasPin&&!st.unlocked));
  $('pinState').textContent=st.hasPin?'🔒 PIN is set — MuseDix asks for it on start.':'No PIN set yet.';
  if(st.hasPin&&!st.unlocked) setTimeout(()=>$('pinGateInput').focus(),50);
  return st;
}
$('pinGateGo').onclick=async()=>{
  const r=await window.musedix.unlockPin($('pinGateInput').value).catch(()=>null);
  if(r&&r.ok){ $('pinGateInput').value=''; $('pinGateResult').textContent=''; refreshPinGate(); toast('🔓 Unlocked'); }
  else $('pinGateResult').textContent='❌ Wrong PIN';
};
$('pinGateInput').addEventListener('keydown',e=>{ if(e.key==='Enter') $('pinGateGo').click(); });
$('lockBtn').onclick=async()=>{
  const st=await window.musedix.pinStatus().catch(()=>({hasPin:false}));
  if(!st.hasPin){ toast('Set a PIN first in Settings → PIN Lock'); $('settingsBtn').click(); return; }
  await window.musedix.lockPin(); refreshPinGate();
};
$('pinSet').onclick=async()=>{
  const r=await window.musedix.setPin({current:$('pinCurrent').value,pin:$('pinNew').value}).catch(e=>({ok:false,error:e.message}));
  toast(r&&r.ok?'🔒 PIN set':'❌ '+((r&&r.error)||'Could not set PIN'));
  if(r&&r.ok){ $('pinCurrent').value=''; $('pinNew').value=''; }
  refreshPinGate();
};
$('pinRemove').onclick=async()=>{
  const r=await window.musedix.removePin($('pinCurrent').value).catch(e=>({ok:false,error:e.message}));
  toast(r&&r.ok?'🔓 PIN removed':'❌ '+((r&&r.error)||'Could not remove PIN'));
  refreshPinGate();
};
// Drive sync UI
async function refreshSyncState(){
  const st=await window.musedix.syncStatus().catch(()=>null);
  if(!st) return;
  if(st.driveClientId && !$('driveClientId').value) $('driveClientId').value=st.driveClientId;
  $('syncState').innerHTML=
    (st.driveConnected?'✅ Google Drive connected':'○ Google Drive not connected')+
    '<br>Folder: '+esc(st.driveFolder||'Not chosen')+
    '<br>Auto backup: '+(st.autoBackup?('On, every '+st.autoBackupHours+'h'):'Off')+
    (st.hasSyncPassword?' · password saved for auto backup':'')+
    '<br>Last sync: '+(st.lastSyncAt?esc(when(st.lastSyncAt))+' · '+esc(st.lastSyncWhere||''):'Never');
}
const syncPw=()=>$('syncPassword').value;
function syncToast(r,okMsg){
  toast(r&&r.ok?okMsg:'❌ '+((r&&r.error)||'Sync failed'));
  refreshSyncState();
  if(r&&r.ok&&r.restored!=null){ window.musedix.list().then(l=>{accounts=l;render();}); }
}
$('syncSavePw').onclick=async()=>{
  const r=await window.musedix.syncSetPassword(syncPw()).catch(e=>({ok:false,error:e.message}));
  syncToast(r,'🔑 Sync password saved on this PC for auto backup');
};
$('driveConnect').onclick=async()=>{
  $('driveConnect').textContent='Connecting… (browser opened)';
  const r=await window.musedix.driveConnect({clientId:$('driveClientId').value.trim(),clientSecret:$('driveClientSecret').value.trim()})
    .catch(e=>({ok:false,error:e.message}));
  $('driveConnect').textContent='Connect Google Drive';
  syncToast(r,'✅ Google Drive connected');
};
$('driveDisconnect').onclick=async()=>{ await window.musedix.driveDisconnect(); syncToast({ok:true},'Google Drive disconnected'); };
$('driveSyncNow').onclick=async()=>{
  $('driveSyncNow').textContent='☁ Syncing…';
  const r=await window.musedix.driveSyncNow({password:syncPw()}).catch(e=>({ok:false,error:e.message}));
  $('driveSyncNow').textContent='☁ Sync Now to Drive';
  syncToast(r,'☁ Synced '+(r&&r.count)+' account(s) to Google Drive');
};
$('driveRestore').onclick=async()=>{
  if($('syncRestoreMode').value==='replace'&&!confirm('Replace ALL current accounts with the Drive backup?')) return;
  const r=await window.musedix.driveRestore({password:syncPw(),mode:$('syncRestoreMode').value}).catch(e=>({ok:false,error:e.message}));
  syncToast(r,'☁ Restored '+(r&&r.restored)+' account(s), '+(r&&r.cookieCount)+' login cookies');
};
$('syncChooseFolder').onclick=async()=>{
  const r=await window.musedix.syncChooseFolder().catch(e=>({ok:false,error:e.message}));
  if(r&&r.ok) toast('📁 Drive folder: '+r.driveFolder);
  refreshSyncState();
};
$('syncFolderNow').onclick=async()=>{
  const r=await window.musedix.syncFolderNow({password:syncPw()}).catch(e=>({ok:false,error:e.message}));
  syncToast(r,'☁ Synced '+(r&&r.count)+' account(s) to Drive folder');
};
$('syncFolderRestore').onclick=async()=>{
  if($('syncRestoreMode').value==='replace'&&!confirm('Replace ALL current accounts with the folder backup?')) return;
  const r=await window.musedix.syncFolderRestore({password:syncPw(),mode:$('syncRestoreMode').value}).catch(e=>({ok:false,error:e.message}));
  syncToast(r,'☁ Restored '+(r&&r.restored)+' account(s), '+(r&&r.cookieCount)+' login cookies');
};
$('syncExportFile').onclick=async()=>{
  const r=await window.musedix.syncExportFile({password:syncPw()}).catch(e=>({ok:false,error:e.message}));
  syncToast(r,'💾 Encrypted sync file saved ('+(r&&r.count)+' accounts)');
};
$('syncImportFile').onclick=async()=>{
  if($('syncRestoreMode').value==='replace'&&!confirm('Replace ALL current accounts with this sync file?')) return;
  const r=await window.musedix.syncImportFile({password:syncPw(),mode:$('syncRestoreMode').value}).catch(e=>({ok:false,error:e.message}));
  syncToast(r,'💾 Restored '+(r&&r.restored)+' account(s), '+(r&&r.cookieCount)+' login cookies');
};
// Settings fields v1.3
const _settingsOpen=$('settingsBtn').onclick;
$('settingsBtn').onclick=async()=>{ await _settingsOpen();
  $('setAccent').value=settings.accent||'gold';
  $('setFontSize').value=settings.fontSize||14;
  $('fontSizeVal').textContent='('+(settings.fontSize||14)+'px)';
  $('setTray').checked=!!settings.minimizeToTray;
  $('setStartWin').checked=!!settings.startWithWindows;
  $('setCrash').checked=settings.crashRecovery!==false;
  $('setAutoBackup').checked=!!settings.autoBackup;
  $('setAutoBackupHours').value=String(settings.autoBackupHours||6);
  refreshPinGate(); refreshSyncState();
};
$('setFontSize').oninput=()=>{ $('fontSizeVal').textContent='('+$('setFontSize').value+'px)';
  document.documentElement.style.setProperty('--fs',$('setFontSize').value+'px'); };
const _settingsSave=$('settingsSave').onclick;
$('settingsSave').onclick=async()=>{ await _settingsSave();
  settings=await window.musedix.setSettings({ accent:$('setAccent').value, fontSize:Number($('setFontSize').value),
    minimizeToTray:$('setTray').checked, startWithWindows:$('setStartWin').checked,
    crashRecovery:$('setCrash').checked, autoBackup:$('setAutoBackup').checked,
    autoBackupHours:Number($('setAutoBackupHours').value) });
  applyTheme(); render(); refreshSyncState();
};
window.musedix.onRecovered(info=>toast('♻ Crash recovery: reopened '+(info&&info.count)+' account window(s)'));
window.musedix.onScheduleDone(info=>toast('⏰ Scheduled message: '+((info&&info.result)||'done')));
refreshPinGate();
