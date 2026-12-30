'use strict';
const COLORS = ['#f5c542','#2dd4bf','#a78bfa','#fb7185','#38bdf8','#4ade80','#f97316','#e879f9'];
let accounts = [], editingId = null, deletingId = null, selectedColor = COLORS[0];
let settings = { theme:'dark', lowTokenThreshold:20, tokenAlerts:true, autoOpenOnStart:false, refreshSeconds:20, sortMode:'group', updateUrl:'', accent:'gold', fontSize:14, templates:[], menu:{hidden:false,folded:{tools:false,filters:false,more:false}} };
let visibleList = [];
let selectedIds = new Set(); // v1.6.13 profile selection (bulk = selected only)
const bulkSelectedIds = () => accounts.filter(x=>selectedIds.has(x.id)).map(x=>x.id);
let activeGroup = '';
let activeStatus='';
const groupOf = a => (a.group||'Ungrouped');
const ACCENTS={gold:['#f5c542','#2dd4bf'],teal:['#2dd4bf','#38bdf8'],purple:['#a78bfa','#e879f9'],pink:['#fb7185','#f97316'],blue:['#38bdf8','#818cf8'],green:['#4ade80','#2dd4bf']};
function applyWhiteLabel(){ const wl=(settings.pro&&settings.pro.whiteLabel)||{};
  const h=document.querySelector('.brand h1'); if(h&&wl.brandName) h.textContent=wl.brandName;
  const sub=document.querySelector('.brand p'); if(sub&&wl.brandSub) sub.textContent=wl.brandSub;
  const logo=document.querySelector('.brand .logo'); if(logo&&wl.logoLetter) logo.textContent=wl.logoLetter;
  const foot=document.querySelector('footer'); if(foot) foot.style.display=wl.hideFooter?'none':'';
  document.title=wl.brandName||'MuseDix'; }
function applyTheme(){ applyWhiteLabel(); document.body.classList.toggle('light', settings.theme==='light'); $('themeBtn').textContent = settings.theme==='light' ? '🌙 Dark' : '☀ Light';
  const wt=settings.windowTheme||{};
  const ACCENT_COLORS={blue:['#38bdf8','#818cf8'],green:['#4ade80','#2dd4bf'],purple:['#a78bfa','#e879f9'],rose:['#fb7185','#f97316'],orange:['#f97316','#f5c542']};
  const ac=ACCENT_COLORS[wt.accentColor]||ACCENTS[settings.accent]||ACCENTS.gold;
  document.body.dataset.glass=wt.glass||'graphite';
  document.documentElement.style.setProperty('--gold',ac[0]); document.documentElement.style.setProperty('--teal',ac[1]);
  document.documentElement.style.setProperty('--fs',(settings.fontSize||14)+'px'); applyMenu(); }
// v1.5.1: sidebar menu collapse (remembered in settings)
function menuState(){ const m=settings.menu||{}; const f=m.folded||{};
  return { hidden:m.hidden===true, folded:{ tools:f.tools===true, filters:f.filters===true, more:f.more===true } }; }
function applyMenu(){ const m=menuState(); const bar=$('sidebar'); if(!bar) return;
  bar.classList.toggle('menu-hidden', m.hidden);
  $('menuShowBar').classList.toggle('hidden', !m.hidden);
  const t=$('menuToggle');
  t.setAttribute('aria-expanded', String(!m.hidden));
  t.setAttribute('aria-label', m.hidden?'Show menu':'Hide menu');
  t.title=(m.hidden?'Show menu':'Hide menu')+' (Ctrl+M)';
  document.querySelectorAll('[data-menu-section]').forEach(sec=>{
    const name=sec.getAttribute('data-menu-section'); const folded=m.folded[name]===true;
    sec.classList.toggle('folded', folded);
    const head=sec.querySelector('[data-menu-head]');
    if(head) head.setAttribute('aria-expanded', String(!folded)); });
  const chk=$('setMenuHidden'); if(chk) chk.checked=m.hidden; }
async function saveMenu(next){ settings.menu=next; applyMenu();
  settings=await window.musedix.setSettings({menu:next}).catch(()=>settings); applyMenu(); }
async function toggleMenu(section){ const m=menuState();
  if(section) m.folded[section]=!m.folded[section]; else m.hidden=!m.hidden;
  await saveMenu(m);
  toast(section ? (m.folded[section]?'▸ Menu section folded':'▾ Menu section opened')
                : (m.hidden?'☰ Menu hidden — compact view':'☰ Menu shown')); }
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
  if(l && l.state==='locked') return { state:'locked', label:'🔒 Locked / Checkpoint', dot:'orange' };
  if(l && l.state==='verify') return { state:'verify', label:'🪪 Selfie/ID verification', dot:'purple' };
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

function bestAlternative(lowId){
  if(settings.suggestOnLow===false) return null;
  const t=settings.lowTokenThreshold||20;
  const cands=accounts.filter(a=>a.id!==lowId&&a.quota&&a.quota.found&&a.quota.percentRemaining!=null
    &&a.quota.percentRemaining>t&&loginInfo(a).state==='in');
  cands.sort((x,y)=>((y.isOpen?1:0)-(x.isOpen?1:0))||(y.quota.percentRemaining-x.quota.percentRemaining));
  return cands[0]||null;
}
function renderSuggestBar(){
  const t=settings.lowTokenThreshold||20;
  const low=accounts.find(a=>a.quota&&a.quota.found&&a.quota.percentRemaining!=null&&a.quota.percentRemaining<=t);
  const alt=low?bestAlternative(low.id):null;
  const bar=$('suggestBar');
  if(!low||!alt){ bar.classList.add('hidden'); bar.innerHTML=''; return; }
  bar.classList.remove('hidden');
  bar.innerHTML='⚠️ <b>'+esc(low.name)+'</b> tokens low ('+low.quota.percentRemaining+'% left) — switch to <b>'
    +esc(alt.name)+'</b> ('+alt.quota.percentRemaining+'% left, logged in) '
    +'<button class="row-open" data-suggest-open="'+alt.id+'">Open '+esc(alt.name)+' →</button>'
    +'<button class="ghost" data-suggest-dismiss="1">Dismiss</button>';
  bar.querySelector('[data-suggest-open]').onclick=async()=>{
    const r=await window.musedix.open(alt.id);
    toast(r&&r.ok===false?(r.error||'Could not open'):'↪ Switched to '+alt.name); };
  bar.querySelector('[data-suggest-dismiss]').onclick=()=>bar.classList.add('hidden');
}
function render(){
  const q = $('search').value.trim().toLowerCase();
  const groups = [...new Set(accounts.map(groupOf))].sort((x,y)=>x==='Ungrouped'?1:y==='Ungrouped'?-1:x.localeCompare(y));
  if(activeGroup && !groups.includes(activeGroup)) activeGroup='';
  $('groupChips').innerHTML = [''].concat(groups).map(g =>
    `<button class="chip ${g===activeGroup?'sel':''}" data-group="${esc(g)}">${g?esc(g):'All Groups'} <small>${g?accounts.filter(a=>groupOf(a)===g).length:accounts.length}</small></button>`).join('');
  document.querySelectorAll('[data-group]').forEach(b=>b.onclick=()=>{activeGroup=b.dataset.group;render();});
  const statusDefs=[['','All'],['in','Logged in'],['locked','🔒 Locked'],['verify','🪪 Verification']];
  $('statusChips').innerHTML = statusDefs.map(([v,label])=>
    `<button class="chip ${v===activeStatus?'sel':''}" data-status="${v}">${label} <small>${v?accounts.filter(a=>loginInfo(a).state===v).length:accounts.length}</small></button>`).join('');
  document.querySelectorAll('[data-status]').forEach(b=>b.onclick=()=>{activeStatus=b.dataset.status;render();});
  $('groupOptions').innerHTML = groups.map(g=>`<option value="${esc(g)}">`).join('');
  const list = sortClient(accounts.filter(a => (!activeGroup || groupOf(a)===activeGroup) &&
    (!activeStatus || loginInfo(a).state===activeStatus) &&
    (!q || (a.name+' '+(a.note||'')+' '+(a.tag||'')+' '+groupOf(a)+' '+((a.proxy&&a.proxy.host)||'')).toLowerCase().includes(q))));
  visibleList = list;
  selectedIds = new Set([...selectedIds].filter(id=>accounts.some(x=>x.id===id)));
  updateBulkBar(groups);
  if($('sortMode').value!==(settings.sortMode||'group')) $('sortMode').value=settings.sortMode||'group';
  $('totalCount').textContent = bn(accounts.length);
  $('openCount').textContent = bn(accounts.filter(a=>a.isOpen).length);
  $('loggedInCount').textContent = bn(accounts.filter(a=>loginInfo(a).state==='in').length);
  // v1.5.3 premium stat cards + Live Status (real counts only)
  $('statRunning').textContent = bn(accounts.filter(a=>a.isOpen).length);
  $('statLoggedIn').textContent = bn(accounts.filter(a=>loginInfo(a).state==='in').length);
  $('statLoggedOut').textContent = bn(accounts.filter(a=>loginInfo(a).state==='out').length);
  $('statSaved').textContent = bn(accounts.length);
  $('statLocked').textContent = bn(accounts.filter(a=>loginInfo(a).state==='locked').length);
  $('statVerify').textContent = bn(accounts.filter(a=>loginInfo(a).state==='verify').length);
  $('liveList').innerHTML = accounts.map(a=>{ const li=loginInfo(a); return `
    <button class="live-item" data-open="${a.id}" title="Open ${esc(a.name)}">
      <span class="dot ${li.dot}"></span><b>${esc(a.name)}</b>
      <small>${esc(li.label)}</small>
      <small class="live-state ${a.isOpen?'open':'closed'}">${a.isOpen?'● Open':'Closed'}</small>
    </button>`; }).join('') || '<p style="color:var(--muted);font-size:12px;padding:4px">No accounts yet</p>';
  $('totalToken').textContent = totalTokenLabel();
  renderSuggestBar();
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
    <article class="row ${selectedIds.has(a.id)?'row-selected':''} ${pct!=null&&pct<=(settings.lowTokenThreshold||20)?'low-token':''}" style="--c:${a.color}">
      <input type="checkbox" class="row-select" data-select="${a.id}" ${selectedIds.has(a.id)?'checked':''} title="Select this profile" aria-label="Select ${esc(a.name)}">
      <span class="avatar" style="background:${a.color}">${esc(a.name.trim()[0]||'M')}</span>
      <div class="row-name"><b title="${esc(a.name)}">${a.pinned?'📌 ':''}${esc(a.name)}</b><small title="${esc(a.note||'')}">${esc(groupOf(a))}${a.tag?' · 🏷 '+esc(a.tag):''} · ❤ ${a.health?a.health.score:'—'} · 📊 ${esc(a.dataUsageLabel||'0 B')}${a.fingerprint&&a.fingerprint.enabled?' · 🧬 FP':''}${(a.risks&&a.risks.length)?' · ⚠️ '+a.risks.length:''} · ${relTime(a.lastOpenedAt)} · ${esc(a.note||a.url.replace(/^https?:\/\//,''))}</small></div>
      <span class="row-login ${li.state}"><span class="login-dot ${li.dot}"></span>${li.label}</span>
      <span class="row-tokens ${pct!=null&&pct<=20?'low':''}" title="${q&&q.found?esc(q.detail||''):''}">⚡ ${q&&q.found?esc(q.label):'Check in Muse'}${pct!=null?`<i class="mini-bar"><em style="width:${pct}%"></em></i>`:''}</span>
      <span class="row-proxy ${a.proxyDisabled?'dead':''}" title="${a.proxy?(a.proxyDisabled?'Dead proxy auto-disabled after '+(a.proxyFailCount||0)+' failed checks — using Direct. Click to re-enable.':esc(a.proxy.type+'://'+a.proxy.host+':'+a.proxy.port)):'Direct connection'}">${a.proxy?(a.proxyDisabled?'⚠ OFF':'🌐 '+esc(a.proxy.host+':'+a.proxy.port)+(a.proxySpeedMs!=null?' · '+(a.proxySpeedMs<1000?a.proxySpeedMs+'ms':(Math.round(a.proxySpeedMs/100)/10)+'s'):'')):'🌐 Direct'}${a.proxyDisabled?' <button class="mini-btn" data-enable-proxy="'+a.id+'">Re-enable</button>':''}</span>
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
  document.querySelectorAll('[data-select]').forEach(c=>c.onchange=()=>{ if(c.checked) selectedIds.add(c.dataset.select); else selectedIds.delete(c.dataset.select); render(); });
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
  document.querySelectorAll('[data-enable-proxy]').forEach(b=>b.onclick=async e=>{
    e.stopPropagation();
    await window.musedix.enableProxy(b.dataset.enableProxy);
    accounts=await window.musedix.list(); render(); toast('🌐 Proxy re-enabled — run Check Proxies to verify'); });
  document.querySelectorAll('[data-clone]').forEach(b=>b.onclick=async()=>{
    const r=await window.musedix.clone(b.dataset.clone).catch(e=>({ok:false,error:e.message}));
    if(r&&r.ok){ accounts=await window.musedix.list(); render(); toast('⧉ Cloned as '+r.account.name+' (fresh profile — login again)'); }
    else toast('❌ '+((r&&r.error)||'Clone failed')); });
}
function renderColors(){
  $('colors').innerHTML = COLORS.map(c=>`<button type="button" class="swatch ${c===selectedColor?'sel':''}" data-color="${c}" style="background:${c}" aria-label="Color"></button>`).join('');
  document.querySelectorAll('[data-color]').forEach(b=>b.onclick=()=>{selectedColor=b.dataset.color;renderColors();scheduleAutoSave();});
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
  const fp=(acc&&acc.fingerprint)||{};
  $('fFpEnabled').checked=!!fp.enabled; $('fFpName').value=fp.profileName||'';
  $('fFpDevice').value=fp.deviceName||''; $('fFpUa').value=fp.uaPreset||'';
  $('fFpBrowserVer').value=fp.browserVersion||''; $('fFpTz').value=fp.timezone||'';
  $('fFpLang').value=fp.language||''; $('fFpRes').value=fp.resolution||'';
  $('fFpCores').value=fp.hardwareConcurrency||8; $('fFpMem').value=fp.deviceMemory||8;
  $('fFpBattery').value=Math.round((fp.batteryLevel==null?0.87:fp.batteryLevel)*100);
  $('fFpLat').value=fp.geoLat==null?'':fp.geoLat; $('fFpLng').value=fp.geoLng==null?'':fp.geoLng;
  $('fFpCustomUa').value=fp.customUa||''; $('fFpFonts').value=fp.fonts||'';
  $('fFpWebrtc').checked=fp.webrtcBlock!==false; $('fFpCanvas').checked=fp.canvasNoise!==false;
  $('fFpClipboard').checked=!!fp.clipboardOff; $('fFpMobile').checked=!!fp.mobileView;
  $('fBookmarks').value=((acc&&acc.bookmarks)||[]).map(b=>b.title+' | '+b.url).join('\n');
  $('fSharedWith').value=((acc&&acc.sharedWith)||[]).join(', ');
  $('fProxyChain').value=((acc&&acc.proxyChain)||[]).map(x=>x.host+':'+x.port).join('\n');
  renderColors(); setAutoSaveState('');
  $('modal').classList.remove('hidden');
  setTimeout(()=>$('fName').focus(),50);
}
$('addBtn').onclick = () => openModal(null);
$('cancelBtn').onclick = () => closeModal();
function collectProfile(){
  return { name:$('fName').value, note:$('fNote').value, tag:$('fTag').value, url:$('fUrl').value, color:selectedColor, group:$('fGroup').value, autoOpen:$('fAutoOpen').checked, pinned:$('fPinned').checked,
    proxy:{ type:$('fProxyType').value, host:$('fProxyHost').value, port:$('fProxyPort').value, username:$('fProxyUser').value, password:$('fProxyPass').value },
    fingerprint:{ enabled:$('fFpEnabled').checked, profileName:$('fFpName').value, deviceName:$('fFpDevice').value,
      uaPreset:$('fFpUa').value, browserVersion:$('fFpBrowserVer').value, timezone:$('fFpTz').value,
      language:$('fFpLang').value, resolution:$('fFpRes').value, hardwareConcurrency:Number($('fFpCores').value),
      deviceMemory:Number($('fFpMem').value), batteryLevel:Number($('fFpBattery').value)/100,
      geoLat:$('fFpLat').value, geoLng:$('fFpLng').value, customUa:$('fFpCustomUa').value,
      fonts:$('fFpFonts').value, webrtcBlock:$('fFpWebrtc').checked, canvasNoise:$('fFpCanvas').checked,
      clipboardOff:$('fFpClipboard').checked, mobileView:$('fFpMobile').checked },
    bookmarks:$('fBookmarks').value.split(/\r?\n/).map(l=>{const p=l.split('|');return p.length>1?{title:p[0].trim(),url:p.slice(1).join('|').trim()}:{title:l.trim(),url:l.trim()};}).filter(b=>b.url),
    sharedWith:$('fSharedWith').value.split(',').map(x=>x.trim()).filter(Boolean),
    proxyChain:$('fProxyChain').value.split(/\r?\n/).map(l=>{const m=l.trim().match(/^([\w.-]+):(\d+)$/);return m?{type:'http',host:m[1],port:Number(m[2])}:null;}).filter(Boolean) };
}
let saveQueue=Promise.resolve(), autoSaveTimer=null;
function setAutoSaveState(t){ const el=$('autoSaveState'); if(el) el.textContent=t; }
function saveProfile(close){
  const run=async()=>{
    const input=collectProfile();
    if(!input.name.trim()){ if(close){ toast('Please enter an account name first'); $('fName').focus(); } else setAutoSaveState('Type a name to auto-save'); return false; }
    try{
      if(editingId){ accounts = await window.musedix.update(editingId, input); }
      else { const created=await window.musedix.add(input); accounts = await window.musedix.list();
        const mine=(created&&created.id)?created:accounts[accounts.length-1];
        if(mine&&mine.id){ editingId=mine.id; $('modalTitle').textContent='Edit Account'; } }
      render(); setAutoSaveState('✅ Auto-saved '+new Date().toLocaleTimeString());
      if(close){ $('modal').classList.add('hidden'); toast('✅ Saved'); }
      return true;
    }catch(e){ setAutoSaveState('❌ Save failed'); if(close) toast('Something went wrong: '+(e.message||e)); return false; }
  };
  saveQueue=saveQueue.then(run,run); return saveQueue;
}
function scheduleAutoSave(){
  if(!$('fAutoSave').checked) return;
  setAutoSaveState('Saving…');
  clearTimeout(autoSaveTimer); autoSaveTimer=setTimeout(()=>saveProfile(false),600);
}
async function closeModal(){
  clearTimeout(autoSaveTimer);
  if($('fAutoSave').checked && $('fName').value.trim()) await saveProfile(false);
  $('modal').classList.add('hidden'); render();
}
// v1.6.12 auto-save: any typing/change inside profile box saves itself
document.querySelector('#modal .modal-card').addEventListener('input',e=>{ if(e.target.id!=='fAutoSave') scheduleAutoSave(); });
document.querySelector('#modal .modal-card').addEventListener('change',e=>{ if(e.target.id!=='fAutoSave') scheduleAutoSave(); });
// click outside (on the dark side area) closes the box
$('modal').addEventListener('mousedown',e=>{ if(e.target===$('modal')) closeModal(); });
$('saveBtn').onclick = () => saveProfile(true);
$('saveBtnTop').onclick = () => saveProfile(true);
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
  $('proxyResult').style.color = r && r.ok ? '#16a34a' : '#e11d48';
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
document.addEventListener('keydown', e => { if(e.key==='Escape'){ $('modal').classList.add('hidden'); $('confirmModal').classList.add('hidden'); $('sendModal').classList.add('hidden'); $('settingsModal').classList.add('hidden'); $('historyModal').classList.add('hidden'); $('proxyImportModal').classList.add('hidden'); $('healthModal').classList.add('hidden'); $('bulkModal').classList.add('hidden'); $('proModal').classList.add('hidden'); }});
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
// v1.5.2: full-screen settings header buttons mirror the footer actions
$('settingsCloseTop').onclick = () => $('settingsModal').classList.add('hidden');
$('settingsSaveTop').onclick = () => $('settingsSave').click();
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

// v1.6.13: profile selection + bulk actions (selected profiles ONLY)
function updateBulkBar(groups){
  const n=bulkSelectedIds().length;
  const cnt=$('selectedCount'); if(!cnt) return;
  cnt.textContent=n+' selected';
  for(const id of ['bulkHealthBtn','bulkOpenBtn','bulkCloseBtn','bulkRefreshBtn','bulkMoveGroup','bulkTagBtn','bulkPinBtn','bulkDeleteBtn'])
    $(id).disabled = n===0;
  const vis=visibleList.map(a=>a.id);
  const box=$('selectAllBox');
  box.checked = vis.length>0 && vis.every(id=>selectedIds.has(id));
  box.indeterminate = !box.checked && vis.some(id=>selectedIds.has(id));
  const sel=$('bulkMoveGroup'); const cur=sel.value;
  sel.innerHTML='<option value="">📁 Move to group…</option>'+(groups||[]).map(g=>`<option value="${esc(g)}">${esc(g)}</option>`).join('')+'<option value="__new__">＋ New group…</option>';
  sel.value=[...sel.options].some(o=>o.value===cur)?cur:'';
  $('healthAllBtn').textContent = n? '🩺 Health Check Selected ('+n+')' : '🩺 Health Check All';
}
function needSelected(){ const ids=bulkSelectedIds(); if(!ids.length) toast('Tick a profile first — nothing selected'); return ids; }
$('selectAllBox').onchange=e=>{ for(const a of visibleList){ if(e.target.checked) selectedIds.add(a.id); else selectedIds.delete(a.id); } render(); };
$('selectNoneBtn').onclick=()=>{ selectedIds.clear(); render(); };
$('bulkHealthBtn').onclick=()=>{ const ids=needSelected(); if(ids.length) runHealth(ids); };
$('bulkOpenBtn').onclick=async()=>{ for(const id of needSelected()) await window.musedix.open(id).catch(()=>null); accounts=await window.musedix.list(); render(); };
$('bulkCloseBtn').onclick=async()=>{ for(const id of needSelected()) await window.musedix.close(id).catch(()=>null); accounts=await window.musedix.list(); render(); toast('Closed selected profiles'); };
$('bulkRefreshBtn').onclick=async()=>{ const ids=needSelected(); for(const id of ids) await window.musedix.refreshQuota(id).catch(()=>null); accounts=await window.musedix.list(); render(); toast('↻ Status refreshed for '+ids.length+' selected'); };
$('bulkMoveGroup').onchange=async e=>{
  let g=e.target.value; e.target.value='';
  if(!g) return;
  if(g==='__new__'){ g=(prompt('New group / folder name:')||'').trim(); if(!g) return; }
  const ids=needSelected();
  for(const id of ids) accounts=await window.musedix.update(id,{group:g});
  render(); toast('📁 Moved '+ids.length+' selected to '+g);
};
$('bulkTagBtn').onclick=async()=>{
  const ids=needSelected(); if(!ids.length) return;
  const tag=prompt('Tag for '+ids.length+' selected profile(s) — leave empty to clear tag:');
  if(tag===null) return;
  for(const id of ids) accounts=await window.musedix.update(id,{tag:tag.trim()});
  render(); toast('🏷 Tag set on '+ids.length+' selected');
};
$('bulkPinBtn').onclick=async()=>{
  const ids=needSelected(); if(!ids.length) return;
  const pin=!ids.every(id=>{const a=accounts.find(x=>x.id===id); return a&&a.pinned;});
  for(const id of ids) accounts=await window.musedix.update(id,{pinned:pin});
  render(); toast(pin?'📌 Pinned '+ids.length+' selected':'📌 Unpinned '+ids.length+' selected');
};
$('bulkDeleteBtn').onclick=async()=>{
  const ids=needSelected(); if(!ids.length) return;
  const names=ids.map(id=>{const a=accounts.find(x=>x.id===id); return a?a.name:id;});
  if(!confirm('Delete '+ids.length+' selected profile(s)?\n\n'+names.join('\n')+'\n\nOnly these selected profiles will be deleted.')) return;
  const wipe=confirm('Also delete their login and all profile data?\nOK = delete data too · Cancel = keep data files');
  for(const id of ids){ accounts=await window.musedix.remove(id,wipe); selectedIds.delete(id); }
  render(); toast('🗑 Deleted '+ids.length+' selected profile(s)');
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
$('healthAllBtn').onclick=()=>{ if(!accounts.length){toast('No accounts yet');return;} const ids=bulkSelectedIds(); runHealth(ids.length?ids:accounts.map(a=>a.id)); };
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
  if(r&&r.ok&&r.updateAvailable&&confirm(msg+'\n\nDownload the update now?')){
    toast('⬇ Downloading update…');
    if(showInSettings) $('updateResult').textContent='⬇ Downloading update…';
    const d=await window.musedix.downloadUpdate().catch(e=>({ok:false,error:e.message}));
    if(d&&d.ok&&d.downloaded){
      const done='✅ Update v'+d.latestVersion+' downloaded: '+d.fileName;
      if(showInSettings) $('updateResult').textContent=done;
      toast(done);
      if(confirm(done+'\n\nInstall now? MuseDix will update itself automatically and reopen — accounts and profiles stay untouched.')){
        toast('⬆ Installing update…');
        const ins=await window.musedix.installUpdate(d.filePath).catch(e=>({ok:false,error:e.message}));
        if(ins&&ins.ok&&ins.applied){
          const msg2='✅ Update installed'+(ins.version?' (v'+ins.version+')':'')+' — '+ins.copied+' files copied';
          if(showInSettings) $('updateResult').textContent=msg2;
          toast(msg2);
          if(confirm(msg2+'\n\nRestart MuseDix now to use the new version?'))
            await window.musedix.restartApp().catch(()=>{});
        } else toast(ins&&ins.ok?(ins.launched?'⬆ Updating silently — MuseDix will reopen by itself':'📁 Update file shown in folder')
          :'❌ '+((ins&&ins.error)||'Install failed'));
      }
    } else if(d&&d.upToDate) toast('✅ MuseDix is up to date (v'+d.currentVersion+')');
    else { toast('❌ '+((d&&d.error)||'Download failed'));
      if(showInSettings) $('updateResult').textContent='❌ '+((d&&d.error)||'Download failed');
      if(r.url&&confirm('Download failed. Open the download page instead?')) window.musedix.openExternal(r.url); }
  }
  if(r&&r.needsUrl&&!showInSettings) $('settingsBtn').click();
}
$('updateBtn').onclick=()=>doCheckUpdate(false);
$('settingsUpdateBtn').onclick=()=>doCheckUpdate(true);
window.musedix.onTokenLow(info => { toast('⚠️ Tokens low — ' + info.name + ': ' + info.label
  + (info.suggestion ? ' · Switch to ' + info.suggestion.name + ' (' + info.suggestion.percentRemaining + '% left)' : ''));
  renderSuggestBar(); });
(async () => {
  settings = await window.musedix.getSettings().catch(()=>settings);
  applyTheme();
  const ot=settings.openTogether||{};
  if(ot.count) $('otCount').value=ot.count;
  if(ot.delaySeconds!=null) $('otDelay').value=ot.delaySeconds;
  initWindowTheme();
  accounts = await window.musedix.list();
  await refreshLicenseState();
  const info = await window.musedix.info().catch(()=>null);
  if(info) $('ver').textContent = '· MuseDix v'+info.version;
  render();
})();

// ---- v1.5.3 Open Together (window opening only, login stays manual) ----
$('otBtn').onclick=async()=>{
  const count=Number($('otCount').value)||3;
  const delaySeconds=Number($('otDelay').value);
  $('otBtn').disabled=true; $('otBtn').textContent='Opening…';
  const r=await window.musedix.openTogether({count,delaySeconds:Number.isFinite(delaySeconds)?delaySeconds:5})
    .catch(e=>({ok:false,error:e.message}));
  $('otBtn').disabled=false; $('otBtn').textContent='▶ Open Together';
  accounts=await window.musedix.list().catch(()=>accounts); render();
  if(r&&r.ok) toast(r.opened?('🪟 Opened '+r.opened+' account(s): '+r.names.join(', ')):(r.note||'Nothing to open'));
  else toast('❌ '+((r&&r.error)||'Open Together failed'));
};

// ---- v1.5.3 Window & Glass Theme + Browser Choice ----
let wtState={zoom:100,glass:'graphite',accentColor:'blue'};
function renderWindowTheme(){
  $('zoomVal').textContent=wtState.zoom+'%';
  document.querySelectorAll('.glass-btn').forEach(b=>b.classList.toggle('sel',b.dataset.glass===wtState.glass));
  document.querySelectorAll('.accent-dot').forEach(b=>b.classList.toggle('sel',b.dataset.accentColor===wtState.accentColor));
}
async function saveWindowTheme(msg){
  settings=await window.musedix.setSettings({windowTheme:{...wtState}}).catch(()=>settings);
  wtState={...wtState,...(settings.windowTheme||{})};
  applyTheme(); renderWindowTheme();
  if(msg) toast(msg);
}
function initWindowTheme(){
  wtState={zoom:100,glass:'graphite',accentColor:'blue',...(settings.windowTheme||{})};
  renderWindowTheme();
  const bc=settings.browserChoice||{};
  $('bcMode').value=bc.mode||'builtin'; $('bcPath').value=bc.customPath||'';
  refreshBrowserActive();
}
async function refreshBrowserActive(){
  const r=await window.musedix.browserActivePath({mode:$('bcMode').value,customPath:$('bcPath').value}).catch(()=>null);
  if(r) $('bcActive').textContent=r.label;
}
$('zoomMinus').onclick=()=>{ wtState.zoom=Math.max(50,wtState.zoom-10); renderWindowTheme(); };
$('zoomPlus').onclick=()=>{ wtState.zoom=Math.min(200,wtState.zoom+10); renderWindowTheme(); };
$('zoomApply').onclick=()=>saveWindowTheme('🔍 Zoom '+wtState.zoom+'% applied');
document.querySelectorAll('.glass-btn').forEach(b=>b.onclick=()=>{ wtState.glass=b.dataset.glass; saveWindowTheme('🪟 Glass: '+b.textContent); });
document.querySelectorAll('.accent-dot').forEach(b=>b.onclick=()=>{ wtState.accentColor=b.dataset.accentColor; saveWindowTheme('🎨 Accent: '+b.title); });
$('bcMode').onchange=refreshBrowserActive;
$('bcPath').oninput=refreshBrowserActive;
$('bcBrowse').onclick=async()=>{
  const r=await window.musedix.browserBrowse().catch(e=>({ok:false,error:e.message}));
  if(r&&r.ok){ $('bcPath').value=r.path; $('bcMode').value='custom'; refreshBrowserActive(); }
};
$('bcSave').onclick=async()=>{
  settings=await window.musedix.setSettings({browserChoice:{mode:$('bcMode').value,customPath:$('bcPath').value.trim()}}).catch(()=>settings);
  await refreshBrowserActive();
  toast('🌐 Browser choice saved: '+$('bcActive').textContent);
};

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
    (st.pcloudConnected?('✅ pCloud connected'+(st.pcloudEmail?' ('+esc(st.pcloudEmail)+')':'')):'○ pCloud not connected')+
    '<br>pCloud folder: '+esc(st.pcloudFolder||'Not chosen')+
    '<br>'+(st.driveConnected?'✅ Google Drive connected':'○ Google Drive not connected')+
    '<br>Drive folder: '+esc(st.driveFolder||'Not chosen')+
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
$('pcloudLogin').onclick=async()=>{
  $('pcloudLogin').textContent='Logging in to pCloud…';
  const r=await window.musedix.pcloudLogin({email:$('pcloudEmail').value.trim(),password:$('pcloudPassword').value,
    code:$('pcloudCode').value.trim(),region:$('pcloudRegion').value,syncPassword:syncPw()})
    .catch(e=>({ok:false,error:e.message}));
  $('pcloudLogin').textContent='Log in to pCloud & Sync';
  if(r&&r.ok){ $('pcloudPassword').value=''; $('pcloudCode').value=''; $('pcloudCodeHint').style.display='none'; $('pcloudCodeWrap').style.display='none';
    const msg=r.autoSync==='restored'?('☁ pCloud backup loaded: '+r.restored+' account(s), '+r.cookieCount+' login cookies')
      :r.autoSync==='uploaded'?('☁ Logged in — backup uploaded to pCloud ('+r.count+' account(s))')
      :r.autoSync==='needs-sync-password'?('✅ Logged in to pCloud — '+r.note)
      :('✅ Logged in to pCloud'+(r.error?' — auto sync: '+r.error:''));
    toast(msg); refreshSyncState();
    if(r.restored!=null) window.musedix.list().then(l=>{accounts=l;render();});
  } else if(r&&r.needsCode){
    // Keep email+password filled so he only types the code and clicks again.
    $('pcloudCodeWrap').style.display='block'; $('pcloudCodeHint').style.display='block'; $('pcloudCode').focus();
    toast('🔐 Password correct. pCloud 2-step is ON: type the code from your authenticator app / SMS / pCloud app notification, then click Log in again');
    refreshSyncState();
  } else syncToast(r,'');
};
$('pcloudDisconnect').onclick=async()=>{ await window.musedix.pcloudDisconnect(); syncToast({ok:true},'pCloud disconnected'); };
$('pcloudSyncNow').onclick=async()=>{
  $('pcloudSyncNow').textContent='☁ Syncing…';
  const r=await window.musedix.pcloudSyncNow({password:syncPw()}).catch(e=>({ok:false,error:e.message}));
  $('pcloudSyncNow').textContent='☁ Sync Now to pCloud';
  syncToast(r,'☁ Synced '+(r&&r.count)+' account(s) to pCloud');
};
$('pcloudRestore').onclick=async()=>{
  if($('syncRestoreMode').value==='replace'&&!confirm('Replace ALL current accounts with the pCloud backup?')) return;
  const r=await window.musedix.pcloudRestore({password:syncPw(),mode:$('syncRestoreMode').value}).catch(e=>({ok:false,error:e.message}));
  syncToast(r,'☁ Restored '+(r&&r.restored)+' account(s), '+(r&&r.cookieCount)+' login cookies');
};
$('pcloudChooseFolderTop').onclick=()=>$('pcloudChooseFolder').click();
$('pcloudFolderNowTop').onclick=()=>$('pcloudFolderNow').click();
$('pcloudOpenSecurity').onclick=()=>window.musedix.openExternal('https://my.pcloud.com/');
$('pcloudChooseFolder').onclick=async()=>{
  const r=await window.musedix.pcloudChooseFolder().catch(e=>({ok:false,error:e.message}));
  if(r&&r.ok) toast('📁 pCloud folder: '+r.pcloudFolder);
  refreshSyncState();
};
$('pcloudFolderNow').onclick=async()=>{
  const r=await window.musedix.pcloudFolderNow({password:syncPw()}).catch(e=>({ok:false,error:e.message}));
  syncToast(r,'☁ Synced '+(r&&r.count)+' account(s) to pCloud folder');
};
$('pcloudFolderRestore').onclick=async()=>{
  if($('syncRestoreMode').value==='replace'&&!confirm('Replace ALL current accounts with the pCloud folder backup?')) return;
  const r=await window.musedix.pcloudFolderRestore({password:syncPw(),mode:$('syncRestoreMode').value}).catch(e=>({ok:false,error:e.message}));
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
  $('setMenuHidden').checked=menuState().hidden;
  $('setTray').checked=!!settings.minimizeToTray;
  $('setStartWin').checked=!!settings.startWithWindows;
  $('setCrash').checked=settings.crashRecovery===true;
  $('setAutoBackup').checked=!!settings.autoBackup;
  $('setSuggest').checked=settings.suggestOnLow!==false;
  $('setDailyLogin').checked=settings.dailyLoginCheck!==false;
  $('setLoginHours').value=String(settings.loginCheckHours||24);
  $('setDeadProxy').checked=settings.deadProxyAutoDisable!==false;
  $('setProxyFails').value=settings.proxyFailThreshold||3;
  $('setAutoUpdate').checked=settings.autoCheckUpdate!==false;
  $('loginCheckResult').textContent=settings.lastLoginCheckAt?'Last check: '+when(settings.lastLoginCheckAt):'Never checked yet';
  renderRestorePoints();
  initWindowTheme();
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
    autoBackupHours:Number($('setAutoBackupHours').value),
    suggestOnLow:$('setSuggest').checked, dailyLoginCheck:$('setDailyLogin').checked,
    loginCheckHours:Number($('setLoginHours').value),
    deadProxyAutoDisable:$('setDeadProxy').checked,
    proxyFailThreshold:Number($('setProxyFails').value),
    autoCheckUpdate:$('setAutoUpdate').checked });
  applyTheme(); render(); refreshSyncState();
};
window.musedix.onRecovered(info=>toast('♻ Crash recovery: reopened '+(info&&info.count)+' account window(s)'));
window.musedix.onScheduleDone(info=>toast('⏰ Scheduled message: '+((info&&info.result)||'done')));
refreshPinGate();

// ---- v1.4.0 ----
async function runLoginCheck(btn){
  const old=btn?btn.textContent:'';
  if(btn) btn.textContent='✅ Checking logins…';
  toast('✅ Daily login check running (closed accounts checked in background)…');
  const r=await window.musedix.dailyLoginCheck().catch(e=>({ok:false,error:e.message}));
  if(btn) btn.textContent=old;
  if(r&&r.ok){ $('loginCheckResult').textContent='Last check: '+r.summary.label;
    toast('✅ Login check: '+r.summary.label);
    accounts=await window.musedix.list(); render(); }
  else toast('❌ '+((r&&r.error)||'Login check failed'));
}
$('loginCheckBtn').onclick=()=>runLoginCheck($('loginCheckBtn'));
// v1.5.4 check toolbar: Check Account / Check Token / Stop (real checks)
$('checkAccountBtn').onclick=async()=>{
  $('checkStatus').textContent='Checking all accounts…';
  const r=await window.musedix.dailyLoginCheck().catch(e=>({ok:false,error:e.message}));
  if(r&&r.ok){ $('checkStatus').textContent=(r.stopped?'⏹ Stopped · ':'✓ ')+r.summary.label;
    toast((r.stopped?'⏹ Check stopped: ':'✓ Check Account: ')+r.summary.label);
    accounts=await window.musedix.list(); render(); }
  else { $('checkStatus').textContent=''; toast('❌ '+((r&&r.error)||'Check failed')); }
};
$('checkTokenBtn').onclick=async()=>{
  const open=accounts.filter(a=>a.isOpen).length;
  if(!open){ toast('⚡ No account window open — open accounts first, or use Check Account (checks closed ones in background)'); return; }
  $('checkStatus').textContent='Refreshing tokens…';
  const r=await window.musedix.refreshAllQuota().catch(()=>null);
  const n=r&&r.results?r.results.filter(x=>x&&x.ok).length:0;
  $('checkStatus').textContent=(r&&r.stopped?'⏹ Stopped · ':'⚡ ')+n+' account token(s) refreshed';
  toast((r&&r.stopped?'⏹ Stopped — ':'⚡ Check Token: ')+n+' refreshed');
  accounts=await window.musedix.list(); render();
};
$('stopCheckBtn').onclick=async()=>{
  await window.musedix.stopCheck().catch(()=>null);
  $('checkStatus').textContent='⏹ Stopping check…';
  toast('⏹ Stop requested — running check will stop');
};
$('loginCheckNow').onclick=()=>runLoginCheck($('loginCheckNow'));
async function runProxyCheck(btn){
  const old=btn?btn.textContent:'';
  if(btn) btn.textContent='🌐 Checking proxies…';
  const r=await window.musedix.checkProxies().catch(e=>({ok:false,error:e.message}));
  if(btn) btn.textContent=old;
  if(r&&r.ok){
    const msg=r.results.length?r.results.map(x=>x.name+': '+(x.ok?'✅ works':'❌ failed ('+x.failCount+')'+(x.disabled?' — auto-disabled, now Direct':''))).join(' · ')
      :'No proxies to check';
    $('proxyCheckResult').textContent=msg;
    toast('🌐 Proxy check done'+(r.disabledCount?' — '+r.disabledCount+' dead proxy auto-disabled':''));
    accounts=await window.musedix.list(); render();
  } else toast('❌ '+((r&&r.error)||'Proxy check failed'));
}
$('proxyCheckBtn').onclick=()=>runProxyCheck($('proxyCheckBtn'));
$('proxyCheckNow').onclick=()=>runProxyCheck($('proxyCheckNow'));
async function renderRestorePoints(){
  const list=await window.musedix.restorePoints().catch(()=>[]);
  $('restoreList').innerHTML=list.length?list.map(p=>
    '<div class="health-row"><span>♻ '+esc(p.label)+'<br><small>'+esc(when(p.at))+' · '+p.accountCount+' account(s)</small></span>'
    +'<small><button class="mini-btn" data-restore-point="'+p.id+'">Restore</button> '
    +'<button class="row-icon" data-restore-del="'+p.id+'" title="Delete restore point">🗑</button></small></div>').join('')
    :'<p class="send-result">No restore points yet.</p>';
  document.querySelectorAll('[data-restore-point]').forEach(b=>b.onclick=async()=>{
    if(!confirm('Restore this point? Current account list will be replaced (a safety restore point is made first).')) return;
    const r=await window.musedix.restorePoint(b.dataset.restorePoint).catch(e=>({ok:false,error:e.message}));
    if(r&&r.ok){ accounts=await window.musedix.list(); render(); renderRestorePoints();
      toast('♻ Restored '+r.restored+' account(s) from “'+r.label+'”'); }
    else toast('❌ '+((r&&r.error)||'Restore failed'));
  });
  document.querySelectorAll('[data-restore-del]').forEach(b=>b.onclick=async()=>{
    await window.musedix.deleteRestorePoint(b.dataset.restoreDel);
    renderRestorePoints(); toast('🗑 Restore point deleted'); });
}
$('restoreCreate').onclick=async()=>{
  const label=prompt('Restore point name:','Manual — '+new Date().toLocaleString('en-US'));
  if(label===null) return;
  const r=await window.musedix.createRestorePoint(label).catch(e=>({ok:false,error:e.message}));
  if(r&&r.ok){ renderRestorePoints(); toast('♻ Restore point created ('+r.point.accountCount+' accounts)'); }
  else toast('❌ '+((r&&r.error)||'Could not create restore point'));
};
window.musedix.onUpdateProgress(info=>{
  const msg='⬇ Downloading update… '+(info.percent!=null?info.percent+'%':Math.round(info.received/1048576)+' MB');
  $('updateResult').textContent=msg;
});
window.musedix.onLoginCheckDone(info=>toast('✅ Daily login check: '+((info&&info.summary&&info.summary.label)||'done')));
window.musedix.onAutoUpdateCheck(()=>doCheckUpdate(false));

// ---- v1.5.0 Pro Tools ----
let macroRecording=false; const macroSteps=[];
function proAcc(){ return accounts.find(a=>a.id===$('proAccount').value)||accounts[0]; }
function proInfo(){
  const a=proAcc(); if(!a){ $('proAccountInfo').textContent='No accounts yet.'; return; }
  const locs=(a.loginLocations||[]).slice(-3).reverse()
    .map(l=>l.ip+' '+(l.country||l.code||'')).join(' · ');
  $('proAccountInfo').innerHTML=
    '❤ Health <b>'+(a.health?a.health.score+' ('+a.health.grade+')':'—')+'</b>'+
    (a.health&&a.health.reasons&&a.health.reasons.length?' · '+esc(a.health.reasons.join(', ')):'')+
    '<br>📊 Data usage: '+esc(a.dataUsageLabel||'0 B')+
    ' · 🔖 Bookmarks: '+((a.bookmarks||[]).length)+
    ' · 👥 Shared: '+esc((a.sharedWith||[]).join(', ')||'—')+
    ' · ⬇ Downloads: '+esc(a.downloadFolder||'default')+
    (a.extensionNote?'<br>🧩 Extensions: '+esc(a.extensionNote):'')+
    '<br>📍 Login locations: '+esc(locs||'Run IP Check to record')+
    ((a.risks&&a.risks.length)?'<br>⚠️ Risk: '+esc(a.risks.join(' · ')):'<br>✅ No risk warnings');
}
async function refreshPro(){
  settings=await window.musedix.getSettings().catch(()=>settings);
  const pro=settings.pro||{};
  $('proAccount').innerHTML=accounts.map(a=>'<option value="'+a.id+'">'+esc(a.name)+'</option>').join('');
  proInfo();
  $('proSessionTimeout').value=pro.sessionTimeoutMinutes||0;
  $('proIdleClose').value=pro.idleCloseMinutes||0;
  $('proWarmupMin').value=pro.warmupMinutes||15;
  $('proMemorySaver').checked=!!pro.memorySaver;
  $('proCpu').value=pro.cpuLimitPercent||100;
  $('proNetMonitor').checked=pro.networkMonitor!==false;
  $('proWatermark').value=pro.watermarkText||'';
  $('proApiEnabled').checked=!!pro.apiEnabled;
  $('proApiPort').value=pro.apiPort||8790;
  const wl=pro.whiteLabel||{};
  $('wlBrand').value=wl.brandName||'MuseDix'; $('wlSub').value=wl.brandSub||'';
  $('wlLogo').value=wl.logoLetter||'M'; $('wlHideFooter').checked=!!wl.hideFooter;
  renderTeam(); renderMacros();
  const api=await window.musedix.proApiStatus().catch(()=>null);
  $('apiInfo').innerHTML=api?(api.enabled
    ?'Local API: <b>'+esc(api.url)+'</b> · '+(api.running?'running':'saved, restart or Save to start')+
     '<br>Header: x-musedix-token: <b>'+esc(api.token||'(generated on start)')+'</b>'+
     '<br>GET /health · GET /accounts · POST /open?name=Muse 1'
    :'Local API is off. Enable + Save Pro Settings to start it on 127.0.0.1 only.'):'';
}
$('proBtn').onclick=async()=>{ $('proModal').classList.remove('hidden'); await refreshPro(); };
$('proClose').onclick=()=>$('proModal').classList.add('hidden');
$('proAccount').onchange=proInfo;
$('proSave').onclick=async()=>{
  const pro={ ...(settings.pro||{}),
    sessionTimeoutMinutes:Number($('proSessionTimeout').value),
    idleCloseMinutes:Number($('proIdleClose').value),
    warmupMinutes:Number($('proWarmupMin').value),
    memorySaver:$('proMemorySaver').checked, cpuLimitPercent:Number($('proCpu').value),
    networkMonitor:$('proNetMonitor').checked, watermarkText:$('proWatermark').value,
    apiEnabled:$('proApiEnabled').checked, apiPort:Number($('proApiPort').value),
    whiteLabel:{ brandName:$('wlBrand').value, brandSub:$('wlSub').value,
      logoLetter:$('wlLogo').value, hideFooter:$('wlHideFooter').checked } };
  settings=await window.musedix.setSettings({pro});
  applyTheme(); await refreshPro(); toast('🧰 Pro settings saved');
};
function proResult(r,okMsg){
  $('proNetResult').innerHTML=r&&r.ok?('✅ '+esc(okMsg||'Done')):'❌ '+esc((r&&r.error)||'Failed');
  toast(r&&r.ok?('✅ '+(okMsg||'Done')):'❌ '+((r&&r.error)||'Failed'));
}
$('proIp').onclick=async()=>{ const a=proAcc(); $('proNetResult').textContent='Checking IP…';
  const r=await window.musedix.proIpCheck(a&&a.id).catch(e=>({ok:false,error:e.message}));
  $('proNetResult').innerHTML=r&&r.ok?('📍 IP <b>'+esc(r.ip||'unknown')+'</b> · '+
    esc(r.country?(r.country.name||r.country.code):'')+' · via '+esc(r.via)+' · '+r.speedMs+'ms')
    :'❌ '+esc((r&&r.error)||'IP check failed');
  accounts=await window.musedix.list(); render(); proInfo(); };
$('proDns').onclick=async()=>{ const a=proAcc(); $('proNetResult').textContent='Checking DNS…';
  const r=await window.musedix.proDnsCheck(a&&a.id).catch(e=>({ok:false,error:e.message}));
  $('proNetResult').innerHTML=r?('🧭 Public IP '+esc(r.ip||'unknown')+' · DNS servers: '+
    esc((r.dnsServers||[]).join(', ')||'unknown')+' · via '+esc(r.via)+'<br>'+esc(r.note||''))
    :'❌ DNS check failed'; };
$('proChain').onclick=async()=>{ const a=proAcc(); $('proNetResult').textContent='Testing proxy chain…';
  const r=await window.musedix.proProxyChainTest(a&&a.id).catch(e=>({ok:false,error:e.message}));
  $('proNetResult').innerHTML=r&&r.ok?(r.results.map(x=>(x.ok?'✅':'❌')+' '+esc(x.host+':'+x.port)+
    (x.ip?' IP '+esc(x.ip):'')+(x.speedMs?' '+x.speedMs+'ms':'')+(x.error?' '+esc(x.error):'')).join('<br>')+
    '<br>'+esc(r.note)):'❌ '+esc((r&&r.error)||'Chain test failed'); };
$('proSessionClone').onclick=async()=>{ const a=proAcc(); if(!a)return;
  const r=await window.musedix.proSessionClone(a.id).catch(e=>({ok:false,error:e.message}));
  if(r&&r.ok){ accounts=await window.musedix.list(); render(); await refreshPro(); }
  proResult(r,r&&r.ok?('Session cloned as '+r.account.name+' ('+r.cookies+' cookies copied)'):null); };
$('proCookieExport').onclick=async()=>{ const a=proAcc(); if(!a)return;
  const r=await window.musedix.proExportCookies(a.id).catch(e=>({ok:false,error:e.message}));
  proResult(r,r&&r.ok?(r.count+' cookies exported — keep the file private'):null); };
$('proCookieImport').onclick=async()=>{ const a=proAcc(); if(!a)return;
  const r=await window.musedix.proImportCookies(a.id).catch(e=>({ok:false,error:e.message}));
  proResult(r,r&&r.ok?(r.imported+' cookies imported'):null); };
$('proWarmup').onclick=async()=>{ const a=proAcc(); if(!a)return;
  const r=await window.musedix.proWarmup(a.id,Number($('proWarmupMin').value)).catch(e=>({ok:false,error:e.message}));
  proResult(r,r&&r.ok?('Warm-up started: '+a.name+' for '+r.minutes+' minutes'):null); };
$('proScreenshot').onclick=async()=>{ const a=proAcc(); if(!a)return;
  const r=await window.musedix.proScreenshot(a.id).catch(e=>({ok:false,error:e.message}));
  proResult(r,r&&r.ok?('Screenshot saved'+(r.watermarked?' with watermark':'')):null); };
$('proDownloadFolder').onclick=async()=>{ const a=proAcc(); if(!a)return;
  const r=await window.musedix.proChooseDownloadFolder(a.id).catch(e=>({ok:false,error:e.message}));
  if(r&&r.ok){ accounts=await window.musedix.list(); render(); proInfo(); }
  proResult(r,r&&r.ok?('Download folder: '+r.folder):null); };
$('proExtension').onclick=async()=>{ const a=proAcc(); if(!a)return;
  const r=await window.musedix.proLoadExtension(a.id).catch(e=>({ok:false,error:e.message}));
  if(r&&r.ok){ accounts=await window.musedix.list(); render(); proInfo(); }
  proResult(r,r&&r.ok?('Extension loaded: '+r.name+' v'+r.version+'. '+r.note):null); };
$('proBookmarks').onclick=async()=>{ const a=proAcc(); if(!a)return;
  if(!(a.bookmarks||[]).length){ toast('No bookmarks — add them in Edit Account → Bookmarks'); return; }
  await window.musedix.open(a.id);
  for(const b of a.bookmarks) window.musedix.openExternal(b.url);
  toast('🔖 Opened '+a.bookmarks.length+' bookmark(s)'); };
$('proBulkOpen').onclick=async()=>{ const r=await window.musedix.proBulkOpen('').catch(e=>({ok:false,error:e.message}));
  proResult(r,r&&r.ok?('Opened '+r.opened+' account(s)'):null); };
$('proBulkClose').onclick=async()=>{ const r=await window.musedix.proBulkClose().catch(e=>({ok:false,error:e.message}));
  proResult(r,r&&r.ok?('Closed '+r.closed+' window(s)'):null); };
$('proTabRestore').onclick=async()=>{ const r=await window.musedix.proTabRestore().catch(e=>({ok:false,error:e.message}));
  proResult(r,r&&r.ok?('Restored '+r.restored+' tab(s)'+(r.note?' — '+r.note:'')):null); };
$('proMemory').onclick=async()=>{ const r=await window.musedix.proMemorySaverNow().catch(e=>({ok:false,error:e.message}));
  proResult(r,r&&r.ok?(r.note+' Closed: '+r.closed):null); };
// Vault
async function renderVault(){
  const r=await window.musedix.vaultList($('vaultPw').value).catch(e=>({ok:false,error:e.message}));
  if(!r||!r.ok){ $('vaultResult').textContent='❌ '+((r&&r.error)||'Vault locked');
    $('vaultList').innerHTML=''; return; }
  $('vaultResult').textContent=r.exists?('🔓 Vault unlocked — '+r.entries.length+' entr'+(r.entries.length===1?'y':'ies'))
    :'No vault yet — add your first entry.';
  $('vaultList').innerHTML=r.entries.map(e=>
    '<div class="health-row"><span>🔐 <b>'+esc(e.title)+'</b> · '+esc(e.username||'')+
    (e.hasTotp?' · 2FA saved':'')+'</span><small>'+
    (e.hasTotp?'<button class="mini-btn" data-totp="'+e.id+'">2FA Code</button> ':'')+
    '<button class="row-icon" data-vault-del="'+e.id+'" title="Delete entry">🗑</button></small></div>').join('');
  document.querySelectorAll('[data-totp]').forEach(b=>b.onclick=async()=>{
    const t=await window.musedix.vaultTotp({password:$('vaultPw').value,entryId:b.dataset.totp})
      .catch(e=>({ok:false,error:e.message}));
    if(t&&t.ok){
      $('vaultResult').innerHTML='🔢 <b>'+esc(t.title)+'</b> 2FA code: <b style="font-size:20px">'+
        esc(t.code)+'</b> ('+t.secondsLeft+'s left) '+
        '<button class="mini-btn" id="otpFill">Fill OTP in selected account</button>';
      $('otpFill').onclick=async()=>{ const a=proAcc();
        const f=await window.musedix.vaultFillOtp({accountId:a&&a.id,code:t.code})
          .catch(e=>({ok:false,error:e.message}));
        toast(f&&f.ok?'🔢 OTP filled — review, then submit yourself':'❌ '+((f&&f.error)||'Fill failed')); };
    } else $('vaultResult').textContent='❌ '+((t&&t.error)||'2FA failed');
  });
  document.querySelectorAll('[data-vault-del]').forEach(b=>b.onclick=async()=>{
    await window.musedix.vaultSave({password:$('vaultPw').value,deleteId:b.dataset.vaultDel});
    renderVault(); toast('🗑 Vault entry deleted'); });
}
$('vaultListBtn').onclick=renderVault;
$('vaultAdd').onclick=async()=>{
  if(!$('vaultTitle').value.trim()){ toast('Vault title is required'); return; }
  const r=await window.musedix.vaultSave({password:$('vaultPw').value,entry:{
    title:$('vaultTitle').value,username:$('vaultUser').value,password:$('vaultPass').value,
    totpSecret:$('vaultTotp').value,accountId:proAcc()?proAcc().id:''}})
    .catch(e=>({ok:false,error:e.message}));
  if(r&&r.ok){ $('vaultTitle').value='';$('vaultUser').value='';$('vaultPass').value='';$('vaultTotp').value='';
    renderVault(); toast('🔐 Saved to encrypted vault'); }
  else $('vaultResult').textContent='❌ '+((r&&r.error)||'Vault save failed');
};
// Team
function renderTeam(){
  const team=(settings.pro&&settings.pro.team)||[];
  $('teamList').innerHTML=team.length?team.map(m=>
    '<div class="health-row"><span>👤 <b>'+esc(m.name)+'</b> · '+esc(m.role)+
    (m.email?' · '+esc(m.email):'')+'<br><small>Invite: '+esc(m.inviteCode||'')+'</small></span>'+
    '<small><button class="row-icon" data-team-del="'+m.id+'" title="Remove member">🗑</button></small></div>').join('')
    :'<p class="send-result">No team members yet.</p>';
  document.querySelectorAll('[data-team-del]').forEach(b=>b.onclick=async()=>{
    const r=await window.musedix.proTeamRemove(b.dataset.teamDel).catch(()=>null);
    settings=await window.musedix.getSettings(); renderTeam();
    toast(r&&r.ok?'👤 Member removed':'Could not remove'); });
}
$('teamAdd').onclick=async()=>{
  const r=await window.musedix.proTeamAdd({name:$('teamName').value,email:$('teamEmail').value,
    role:$('teamRole').value}).catch(e=>({ok:false,error:e.message}));
  if(r&&r.ok){ settings=await window.musedix.getSettings(); renderTeam();
    toast('✉ Invite created: '+r.member.inviteCode); $('teamName').value='';$('teamEmail').value=''; }
  else toast('❌ '+((r&&r.error)||'Invite failed'));
};
$('teamExport').onclick=async()=>{ const r=await window.musedix.proTeamExport().catch(e=>({ok:false,error:e.message}));
  toast(r&&r.ok?'⬇ Team file saved':'Team export canceled'); };
$('proActivityBtn').onclick=async()=>{
  const r=await window.musedix.proActivity().catch(()=>null);
  const list=(r&&r.activity)||[];
  $('activityList').innerHTML=list.length?list.slice(0,50).map(e=>
    '<div class="health-row"><span>📜 '+esc(e.action)+(e.detail?' — '+esc(e.detail):'')+
    '</span><small>'+esc(when(e.at))+' · '+esc(e.actor)+'</small></div>').join('')
    :'<p class="send-result">No activity yet.</p>';
};
$('proActivityClear').onclick=async()=>{ await window.musedix.proClearActivity();
  $('activityList').innerHTML=''; toast('📜 Activity log cleared'); };
// Automation / macro record: recording captures account opens from the main list
$('autoRun').onclick=async()=>{
  $('autoResult').textContent='🤖 Running automation…';
  const r=await window.musedix.proAutomationRun($('autoText').value).catch(e=>({ok:false,error:e.message}));
  $('autoResult').innerHTML=r&&r.ok?r.results.map(x=>(x.ok?'✅':'❌')+' '+esc(x.step)+
    (x.detail?' ('+esc(x.detail)+')':'')+(x.error?' — '+esc(x.error):'')).join('<br>')
    :'❌ '+esc((r&&r.error)||'Automation failed');
  accounts=await window.musedix.list(); render();
};
$('macroRecord').onclick=()=>{
  macroRecording=!macroRecording;
  if(macroRecording){ macroSteps.length=0;
    $('macroRecord').textContent='⏹ Stop Recording';
    toast('⏺ Recording — open/close accounts from the list, steps are captured'); }
  else{ $('macroRecord').textContent='⏺ Macro Record';
    $('autoText').value=macroSteps.join('\n');
    toast('⏹ Recorded '+macroSteps.length+' step(s) — Save as Macro or Run'); }
};
document.addEventListener('click',e=>{
  if(!macroRecording) return;
  const open=e.target.closest&&e.target.closest('[data-open]');
  if(open){ const a=accounts.find(x=>x.id===open.dataset.open);
    if(a) macroSteps.push('open '+a.name); }
});
function renderMacros(){
  const macros=(settings.pro&&settings.pro.macros)||[];
  $('macroList').innerHTML=macros.length?macros.map(m=>
    '<div class="health-row"><span>🎬 <b>'+esc(m.name)+'</b> · '+m.steps.length+' step(s)</span><small>'+
    '<button class="mini-btn" data-macro-run="'+m.id+'">▶ Run</button> '+
    '<button class="row-icon" data-macro-del="'+m.id+'" title="Delete macro">🗑</button></small></div>').join('')
    :'<p class="send-result">No macros yet. Record or type steps, then Save as Macro.</p>';
  document.querySelectorAll('[data-macro-run]').forEach(b=>b.onclick=async()=>{
    const r=await window.musedix.proMacroRun(b.dataset.macroRun).catch(e=>({ok:false,error:e.message}));
    $('autoResult').innerHTML=r&&r.ok?r.results.map(x=>(x.ok?'✅':'❌')+' '+esc(x.step)).join('<br>')
      :'❌ '+esc((r&&r.error)||'Macro failed'); });
  document.querySelectorAll('[data-macro-del]').forEach(b=>b.onclick=async()=>{
    await window.musedix.proMacroDelete(b.dataset.macroDel);
    settings=await window.musedix.getSettings(); renderMacros(); toast('🗑 Macro deleted'); });
}
$('macroSave').onclick=async()=>{
  const name=prompt('Macro name:','My Macro'); if(!name) return;
  const r=await window.musedix.proMacroSave({name,text:$('autoText').value})
    .catch(e=>({ok:false,error:e.message}));
  if(r&&r.ok){ settings=await window.musedix.getSettings(); renderMacros(); toast('🎬 Macro saved: '+name); }
  else toast('❌ '+((r&&r.error)||'Macro save failed'));
};
// Key file + merge
$('keyFileExport').onclick=async()=>{
  const r=await window.musedix.proKeyFileExport($('keyFilePw').value).catch(e=>({ok:false,error:e.message}));
  $('keyFileResult').innerHTML=r&&r.ok?('🔑 Key file saved. Recovery key: <b>'+esc(r.recoveryKey)+
    '</b><br>'+esc(r.note)):'❌ '+esc((r&&r.error)||'Key file export failed');
};
$('keyFileImport').onclick=async()=>{
  const r=await window.musedix.proKeyFileImport($('keyFileKey').value).catch(e=>({ok:false,error:e.message}));
  $('keyFileResult').innerHTML=r&&r.ok?('🔓 Sync password recovered: <b>'+esc(r.syncPassword)+
    '</b> — use it in Settings → Google Drive Sync restore.')
    :'❌ '+esc((r&&r.error)||'Key file import failed');
};
$('proMerge').onclick=async()=>{
  const r=await window.musedix.proMergePreview().catch(e=>({ok:false,error:e.message}));
  $('keyFileResult').textContent=r&&r.ok?('🔀 '+r.note):'❌ '+((r&&r.error)||'Merge check failed');
};
window.musedix.onWarmupDone(info=>toast('🔥 Warm-up done: '+((info&&info.name)||'')));
window.musedix.onSessionTimeout(()=>{ toast('🔒 Session timeout — enter PIN to unlock'); refreshPinGate(); });
['click','keydown'].forEach(ev=>document.addEventListener(ev,()=>{
  if(window.musedix.proActivityPing) window.musedix.proActivityPing().catch(()=>{});
},{passive:true}));

// ---- v1.5.1: menu collapse wiring ----
$('menuToggle').onclick=()=>toggleMenu();
$('menuShowBar').onclick=()=>toggleMenu();
document.querySelectorAll('[data-menu-head]').forEach(head=>{
  head.onclick=()=>toggleMenu(head.getAttribute('data-menu-head')); });
$('setMenuHidden').onchange=async()=>{ const m=menuState();
  m.hidden=$('setMenuHidden').checked; await saveMenu(m); };
document.addEventListener('keydown', e=>{
  if((e.ctrlKey||e.metaKey) && String(e.key).toLowerCase()==='m'){
    e.preventDefault(); toggleMenu(); } });
applyMenu();
