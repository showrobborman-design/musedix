'use strict';
const assert = require('assert');
const { createAccount, renameAccount, deleteAccount, searchAccounts, cleanUrl } = require('../lib/accounts');
let list = [];
const a = createAccount({ name: ' Main Account ' }, list); list.push(a);
const b = createAccount({ name: 'Work', url: 'muse.ai' }, list); list.push(b);
assert.strictEqual(a.name, 'Main Account');
assert.strictEqual(a.url, 'https://muse.ai');
assert.notStrictEqual(a.partition, b.partition, 'Each profile must be separate');
assert.ok(a.partition.startsWith('persist:musedix-'));
assert.throws(() => createAccount({ name: '  ' }, list));
assert.strictEqual(cleanUrl('javascript:alert(1)'), 'https://muse.ai');
list = renameAccount(list, a.id, { name: 'New Name' });
assert.strictEqual(list[0].name, 'New Name');
assert.strictEqual(searchAccounts(list, 'Work').length, 1);
list = deleteAccount(list, b.id);
assert.strictEqual(list.length, 1);
const { parseQuotaText } = require('../lib/quota');
assert.strictEqual(parseQuotaText('You have 12,500 tokens left').label, '12.5K tokens left');
assert.strictEqual(parseQuotaText('72% remaining').percentRemaining, 72);
assert.strictEqual(parseQuotaText('Usage: 28% used').percentRemaining, 72);
assert.strictEqual(parseQuotaText('used 3,000 of 10,000 tokens').percentRemaining, 70);
assert.strictEqual(parseQuotaText('Welcome back, start a chat').found, false);
assert.strictEqual(parseQuotaText('').found, false);
const { parseLoginState } = require('../lib/login');
// Logged in: composer + navigation / new chat
assert.strictEqual(parseLoginState({ url:'https://muse.ai/', text:'Chats New chat', buttons:['New chat','Chats','Settings'], placeholders:['Message'], hasComposer:true }).state, 'in');
assert.strictEqual(parseLoginState({ url:'https://muse.ai/', text:'Welcome', buttons:['Log out'], hasComposer:false }).state, 'in');
// Not logged in: login URL / password / social sign-in
assert.strictEqual(parseLoginState({ url:'https://muse.ai/login', text:'Sign in', buttons:['Continue with Google'], inputTypes:['email','password'] }).state, 'out');
assert.strictEqual(parseLoginState({ url:'https://muse.ai/', text:'Enter your email Forgot password', buttons:['Sign in'], inputTypes:['email'] }).state, 'out');
// Checking: unclear / loading page must not guess
assert.strictEqual(parseLoginState({ url:'https://muse.ai/', text:'Loading…', buttons:[], inputTypes:[] }).state, 'checking');
assert.strictEqual(parseLoginState({}).state, 'checking');
// Stray sign-in link must not override a real logged-in page
assert.strictEqual(parseLoginState({ url:'https://muse.ai/', text:'New chat Chats', buttons:['New chat','Chats'], links:['Sign in'], placeholders:['Message'], hasComposer:true }).state, 'in');
// v1.5.4: locked/checkpoint + selfie/ID verification labels (visible text only)
assert.strictEqual(parseLoginState({ url:'https://muse.ai/', text:'Verify your identity. Take a selfie to continue.', buttons:['Continue'] }).state, 'verify');
assert.strictEqual(parseLoginState({ url:'https://muse.ai/', text:'Confirm your identity — upload your government-issued ID', buttons:['Upload'] }).state, 'verify');
assert.strictEqual(parseLoginState({ url:'https://muse.ai/checkpoint', text:'Your account is locked. We noticed unusual activity.', buttons:['Continue'] }).state, 'locked');
assert.strictEqual(parseLoginState({ url:'https://muse.ai/', text:'This account has been suspended. You can request a review.', buttons:['Request review'] }).state, 'locked');
// verification-code sign-in is NOT selfie/ID verification
assert.strictEqual(parseLoginState({ url:'https://muse.ai/login', text:'Enter the verification code we sent to your email', inputTypes:['email'] }).state, 'out');
// normal logged-in page stays logged in
assert.strictEqual(parseLoginState({ url:'https://muse.ai/', text:'Chats New chat', buttons:['New chat','Log out'], placeholders:['Message'], hasComposer:true }).state, 'in');
const { cleanProxy, proxyRules, publicProxy } = require('../lib/proxy');
assert.strictEqual(cleanProxy({host:''}), null); // empty = Direct
assert.strictEqual(proxyRules(cleanProxy({type:'socks5',host:'1.2.3.4',port:1080})), 'socks5://1.2.3.4:1080');
assert.throws(() => cleanProxy({host:'x.com',port:99999}));
const px = cleanProxy({type:'http',host:'p.com',port:'8080',username:'u',password:'secret'});
assert.strictEqual(publicProxy(px).hasPassword, true);
assert.strictEqual('password' in publicProxy(px), false); // never sent to UI
assert.strictEqual(cleanProxy({type:'http',host:'p.com',port:8080,username:'u'}, px).password, 'secret'); // blank keeps saved
const withProxy = createAccount({name:'P', proxy:{host:'p.com',port:3128}}, []);
assert.strictEqual(withProxy.proxy.port, 3128);

const { cleanGroup, groupList, cleanSettings, isTokenLow, makeBackup, parseBackup } = require('../lib/features');
assert.strictEqual(cleanGroup(''), 'Ungrouped');
assert.strictEqual(cleanGroup(' Work '), 'Work');
assert.deepStrictEqual(groupList([{group:'Personal'},{group:'Work'},{}]), ['Personal','Work','Ungrouped']);
assert.strictEqual(cleanSettings({theme:'light',lowTokenThreshold:15}).theme, 'light');
assert.strictEqual(cleanSettings({lowTokenThreshold:999}).lowTokenThreshold, 90);
assert.strictEqual(cleanSettings({}).lowTokenThreshold, 20);
// token low: only real known quota, never invented
assert.strictEqual(isTokenLow({found:true,percentRemaining:12}, 20), true);
assert.strictEqual(isTokenLow({found:true,percentRemaining:72}, 20), false);
assert.strictEqual(isTokenLow({found:false}, 20), false);
assert.strictEqual(isTokenLow(null, 20), false);
assert.strictEqual(isTokenLow({found:true,percentRemaining:null}, 20), false);
// groups + auto-open on accounts
const g = createAccount({name:'G', group:'Clients', autoOpen:true}, []);
assert.strictEqual(g.group, 'Clients'); assert.strictEqual(g.autoOpen, true);
assert.strictEqual(renameAccount([g], g.id, {group:'Work', autoOpen:false})[0].group, 'Work');
// backup round-trip, passwords excluded by default
const bk = makeBackup([g, withProxy], false);
assert.strictEqual(bk.accounts[1].proxy.password, '');
const bkPw = makeBackup([createAccount({name:'PW',proxy:{host:'p.com',port:8080,username:'u',password:'secret'}},[])], true);
assert.strictEqual(bkPw.accounts[0].proxy.password, 'secret');
const restored = parseBackup(JSON.parse(JSON.stringify(bk)));
assert.strictEqual(restored.length, 2); assert.strictEqual(restored[0].group, 'Clients');
assert.throws(() => parseBackup({type:'nope',accounts:[]}));
// license generate/validate
const { generateLicenseKey, validateLicenseKey } = require('../lib/license');
const key = generateLicenseKey();
assert.ok(/^MUSEDIX-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(key));
assert.strictEqual(validateLicenseKey(key), true);
assert.strictEqual(validateLicenseKey(key.toLowerCase()), true);
assert.strictEqual(validateLicenseKey('MUSEDIX-AAAA-AAAA-AAAA-AAAA'), false);
assert.strictEqual(validateLicenseKey('hello'), false);
assert.notStrictEqual(generateLicenseKey(), generateLicenseKey());

// ---- v1.2.0: all 10 updates ----
const { sortAccounts, appendHistory, dailyUsage, historyPoints, cleanWindowBounds,
  parseProxyList, assignProxies, healthSummary, compareVersions, parseUpdateManifest,
  cleanRefreshSeconds } = require('../lib/v12');
// 1 search + sort by token (unknown last, pinned first)
const sA={name:'A',quota:{found:true,percentRemaining:30}};
const sB={name:'B',quota:{found:true,percentRemaining:90}};
const sC={name:'C',quota:null};
const sP={name:'P',pinned:true,quota:{found:true,percentRemaining:5}};
assert.deepStrictEqual(sortAccounts([sA,sB,sC],'tokens-high').map(x=>x.name),['B','A','C']);
assert.deepStrictEqual(sortAccounts([sA,sB,sC],'tokens-low').map(x=>x.name),['A','B','C']);
assert.deepStrictEqual(sortAccounts([sA,sB,sP],'tokens-high').map(x=>x.name),['P','B','A']); // 2 pin on top
assert.strictEqual(searchAccounts([{name:'X',note:'client work',url:'https://muse.ai',group:'Work'}],'client').length,1);
// 2 pin + 3 note on accounts (longer note kept)
const pinnedAcc=createAccount({name:'Pin',pinned:true,note:'  renews on the 5th  '},[]);
assert.strictEqual(pinnedAcc.pinned,true); assert.strictEqual(pinnedAcc.note,'renews on the 5th');
assert.strictEqual(renameAccount([pinnedAcc],pinnedAcc.id,{pinned:false})[0].pinned,false);
// 4 token history graph data (real readings only)
let hist=appendHistory([],{found:true,percentRemaining:90,label:'90%'},'2026-12-20T10:00:00Z');
hist=appendHistory(hist,{found:true,percentRemaining:90,label:'90%'},'2026-12-20T10:00:30Z'); // dedupe
hist=appendHistory(hist,{found:true,percentRemaining:75,label:'75%'},'2026-12-20T18:00:00Z');
hist=appendHistory(hist,{found:false},'2026-12-20T19:00:00Z'); // unknown never recorded
hist=appendHistory(hist,{found:true,percentRemaining:95,label:'95%'},'2026-12-21T09:00:00Z'); // reset up
assert.strictEqual(hist.length,3);
assert.deepStrictEqual(dailyUsage(hist),[{day:'2026-12-20',usedPercent:15}]);
assert.ok(historyPoints(hist,520,150).split(' ').length===3);
// 5 refresh timer choice
assert.strictEqual(cleanRefreshSeconds(10),10); assert.strictEqual(cleanRefreshSeconds(60),60);
assert.strictEqual(cleanRefreshSeconds(0),0); assert.strictEqual(cleanRefreshSeconds(999),20);
assert.strictEqual(cleanSettings({refreshSeconds:60,sortMode:'tokens-low'}).refreshSeconds,60);
assert.strictEqual(cleanSettings({sortMode:'bogus'}).sortMode,'group');
// 7 window bounds remembered (validated)
assert.deepStrictEqual(cleanWindowBounds({x:10,y:20,width:1280,height:860,maximized:true}),
  {width:1280,height:860,x:10,y:20,maximized:true});
assert.strictEqual(cleanWindowBounds({width:10,height:10}),null);
assert.strictEqual(cleanWindowBounds(null),null);
// 8 bulk proxy import (all formats + errors + round-robin assign)
const pl=parseProxyList('1.2.3.4:8080\n5.6.7.8:3128:user:pass\nsocks5://u2:p2@9.9.9.9:1080\n# comment\nbadline');
assert.strictEqual(pl.proxies.length,3); assert.strictEqual(pl.errors.length,1);
assert.strictEqual(pl.proxies[1].username,'user'); assert.strictEqual(pl.proxies[2].type,'socks5');
const assigned=assignProxies([{name:'a',proxy:null},{name:'b',proxy:{host:'x'}},{name:'c',proxy:null}],pl.proxies,'empty');
assert.strictEqual(assigned.assigned,2); assert.strictEqual(assigned.accounts[1].proxy.host,'x');
assert.strictEqual(assignProxies([{name:'a',proxy:{host:'x'}}],pl.proxies,'all').assigned,1);
// 9 health summary
assert.strictEqual(healthSummary([{status:'ok'},{status:'ok'}]).overall,'ok');
assert.strictEqual(healthSummary([{status:'ok'},{status:'warn'}]).overall,'warn');
assert.strictEqual(healthSummary([{status:'warn'},{status:'bad'}]).label,'Needs attention');
// 10 update checker
assert.strictEqual(compareVersions('1.2.0','1.3.0'),-1);
assert.strictEqual(compareVersions('1.2.0','1.2.0'),0);
assert.strictEqual(parseUpdateManifest({version:'v1.3.0',url:'https://x.com/a.zip'},'1.2.0').updateAvailable,true);
assert.strictEqual(parseUpdateManifest({version:'1.2.0'},'1.2.0').updateAvailable,false);
assert.throws(()=>parseUpdateManifest({},'1.2.0'));

// ---- v1.3.0: 20 ideas + Google Drive sync ----
const { cloneName, parseBulkAccounts, cleanTag, relativeTime, totalTokens, isLowAccount,
  countryFlag, cleanCountry, speedLabel, appendOpenHistory, cleanTemplates, cleanSchedule,
  dueSchedules, hashPin, verifyPin, validPin, tileBounds, accountsCsv, cleanAccent, cleanFontSize } = require('../lib/v13');
assert.strictEqual(cloneName('Muse 1',[{name:'Muse 1'}]),'Muse 1 Copy');
assert.strictEqual(cloneName('Muse 1',[{name:'Muse 1 Copy'}]),'Muse 1 Copy 2');
const bulk=parseBulkAccounts('Muse 1 | Work | Main\nMuse 2, Personal\n# skip\nMuse 3');
assert.strictEqual(bulk.items.length,3); assert.strictEqual(bulk.items[0].group,'Work'); assert.strictEqual(bulk.items[0].note,'Main');
assert.strictEqual(cleanTag('  VIP client  '),'VIP client');
assert.strictEqual(relativeTime(new Date(Date.now()-5*60000).toISOString()),'5m ago');
assert.strictEqual(relativeTime(null),'Never opened');
const tot=totalTokens([{quota:{found:true,percentRemaining:72}},{quota:{found:true,percentRemaining:41}},{quota:null}]);
assert.strictEqual(tot.percentTotal,113); assert.strictEqual(tot.unknown,1);
assert.strictEqual(isLowAccount({quota:{found:true,percentRemaining:15}},20),true);
assert.strictEqual(isLowAccount({quota:{found:false}},20),false);
assert.ok(countryFlag('BD').length>=2);
assert.deepStrictEqual(cleanCountry({code:'bd',name:'Bangladesh'}),{code:'BD',name:'Bangladesh'});
assert.strictEqual(speedLabel(420),'420ms'); assert.strictEqual(speedLabel(2500),'2.5s');
assert.strictEqual(appendOpenHistory(Array(100).fill('x'),'2026-12-21T00:00:00Z').length,100);
assert.strictEqual(cleanTemplates([{name:'Hi',text:'Hello'},{name:'Empty',text:' '}]).length,1);
const past=new Date(Date.now()-60000).toISOString(), future=new Date(Date.now()+3600000).toISOString();
assert.strictEqual(dueSchedules([{message:'a',at:past},{message:'b',at:future},{message:'c',at:past,done:true}]).length,1);
assert.strictEqual(cleanSchedule({message:'',at:past}),null);
const pinRec=hashPin('1234');
assert.ok(!JSON.stringify(pinRec).includes('1234'));
assert.strictEqual(verifyPin('1234',pinRec),true); assert.strictEqual(verifyPin('9999',pinRec),false);
assert.strictEqual(validPin('123'),false); assert.strictEqual(validPin('123456'),true);
const { cleanSettings:cs13 }=require('../lib/features');
const st13=cs13({minimizeToTray:true,startWithWindows:true,accent:'purple',fontSize:99,autoBackup:true,autoBackupHours:12,templates:[{name:'T',text:'Hi'}]});
assert.strictEqual(st13.minimizeToTray,true); assert.strictEqual(st13.startWithWindows,true);
const tiles=tileBounds(4,{x:0,y:0,width:1000,height:800});
assert.strictEqual(tiles.length,4); assert.deepStrictEqual(tiles[3],{x:500,y:400,width:500,height:400});
const csv=accountsCsv([{name:'=bad',group:'Work',tag:'VIP',note:'n',url:'https://muse.ai',login:{label:'Logged in'},quota:{found:true,label:'72% quota left'},proxy:null}]);
assert.ok(csv.includes("'=bad")); assert.ok(csv.startsWith('Name,Group,Tag'));
assert.strictEqual(searchAccounts([{name:'A',note:'client renew',tag:'VIP',url:'',group:'Work'}],'renew').length,1);
assert.strictEqual(searchAccounts([{name:'A',note:'',tag:'VIP',url:'',group:'Work'}],'vip').length,1);
assert.strictEqual(st13.accent,'purple'); assert.strictEqual(cleanAccent('nope'),'gold');
assert.strictEqual(st13.fontSize,18); assert.strictEqual(cleanFontSize(4),12);
assert.strictEqual(cs13({}).crashRecovery,false); assert.strictEqual(cs13({crashRecovery:false}).crashRecovery,false);
// v1.6.8: no profile auto-opens on startup by default, and existing installs
// with the old default ON are migrated OFF once; explicit opt-in still works.
assert.strictEqual(cs13({}).autoOpenOnStart,false);
assert.strictEqual(cs13({autoOpenOnStart:true,crashRecovery:true}).autoOpenOnStart,false);
assert.strictEqual(cs13({autoOpenOnStart:true,crashRecovery:true}).crashRecovery,false);
assert.strictEqual(cs13({autoOpenOffV168:true,autoOpenOnStart:true,crashRecovery:true}).autoOpenOnStart,true);
assert.strictEqual(cs13({autoOpenOffV168:true,autoOpenOnStart:true,crashRecovery:true}).crashRecovery,true);
const { encryptSync, decryptSync, makeSyncPayload, parseSyncPayload, driveAuthUrl, cookieUrl }=require('../lib/sync');
const payload=makeSyncPayload(
  [{id:'a1',name:'Muse 1',note:'Main',tag:'VIP',url:'https://muse.ai',color:'#f5c542',group:'Work',proxy:{type:'http',host:'p.example.com',port:8080,username:'u',password:'secret'}}],
  {theme:'dark'},
  {a1:[{name:'session',value:'cookie-value-123',domain:'.muse.ai',path:'/',secure:true,httpOnly:true}]});
const enc=encryptSync(payload,'my-sync-password');
assert.ok(!JSON.stringify(enc).includes('cookie-value-123'),'cookies must be encrypted, never plain');
assert.ok(!JSON.stringify(enc).includes('secret'),'proxy password must be encrypted');
const back=parseSyncPayload(decryptSync(enc,'my-sync-password'));
assert.strictEqual(back.accounts[0].name,'Muse 1');
assert.strictEqual(back.accounts[0].cookies[0].value,'cookie-value-123');
assert.strictEqual(cookieUrl(back.accounts[0].cookies[0]),'https://muse.ai/');
assert.throws(()=>decryptSync(enc,'wrong-password'));
assert.throws(()=>encryptSync(payload,'short'));
assert.ok(driveAuthUrl('cid','http://127.0.0.1:9/oauth2callback','st').includes('drive.appdata'));

// ---- v1.4.0: 5 updates ----
const { suggestAlternative, lowAccounts, cleanLoginCheckHours, loginCheckDue, loginCheckSummary,
  makeRestorePoint, cleanRestorePoints, addRestorePoint, restorePointMeta,
  parseUpdateDownload, downloadPercent, cleanProxyFailThreshold, recordProxyResult,
  effectiveProxy } = require('../lib/v14');
// 1 token-low suggest best other (logged in, highest, open preferred, never low/unknown)
const sugList=[
  {id:'low',name:'Low',quota:{found:true,percentRemaining:12},login:{state:'in'},isOpen:true},
  {id:'a',name:'A',quota:{found:true,percentRemaining:86},login:{state:'in'},isOpen:false},
  {id:'b',name:'B',quota:{found:true,percentRemaining:60},login:{state:'in'},isOpen:true},
  {id:'c',name:'C',quota:{found:true,percentRemaining:99},login:{state:'out'},isOpen:true},
  {id:'d',name:'D',quota:null,login:{state:'in'},isOpen:true}];
assert.strictEqual(suggestAlternative(sugList,'low',20).id,'b'); // open preferred
assert.strictEqual(suggestAlternative(sugList.filter(x=>x.id!=='b'),'low',20).id,'a');
assert.strictEqual(suggestAlternative([sugList[0]],'low',20),null);
assert.strictEqual(lowAccounts(sugList,20).length,1);
// 2 daily login check
assert.strictEqual(cleanLoginCheckHours(24),24); assert.strictEqual(cleanLoginCheckHours(7),24);
assert.strictEqual(loginCheckDue(null,Date.now(),24),true);
assert.strictEqual(loginCheckDue(new Date(Date.now()-25*3600000).toISOString(),Date.now(),24),true);
assert.strictEqual(loginCheckDue(new Date(Date.now()-3600000).toISOString(),Date.now(),24),false);
assert.strictEqual(loginCheckSummary([{state:'in'},{state:'out'},{state:'checking'}]).label,'1 logged in, 1 NOT logged in, 1 checking');
assert.strictEqual(loginCheckSummary([{state:'in'},{state:'locked'},{state:'verify'}]).label,'1 logged in, 1 LOCKED, 1 selfie/ID verification');
assert.strictEqual(cs13({}).dailyLoginCheck,true); assert.strictEqual(cs13({loginCheckHours:12}).loginCheckHours,12);
// 3 backup history / restore points (cap, meta hides accounts, deep copy)
let pts=addRestorePoint([],makeRestorePoint([{id:'x',name:'Muse 1'}],{theme:'dark'},'Manual','2026-12-21T10:00:00Z'));
pts=addRestorePoint(pts,makeRestorePoint([{id:'x',name:'Muse 1'},{id:'y',name:'Muse 2'}],{},'Auto','2026-12-21T11:00:00Z'));
assert.strictEqual(pts.length,2); assert.strictEqual(pts[0].label,'Auto');
assert.strictEqual(restorePointMeta(pts)[0].accountCount,2);
assert.strictEqual('accounts' in restorePointMeta(pts)[0],false);
assert.strictEqual(cleanRestorePoints(Array.from({length:30},(_,i)=>makeRestorePoint([],{},'P'+i))).length,20);
const srcAcc=[{id:'z',name:'Orig'}]; const rp=makeRestorePoint(srcAcc,{},'Copy'); srcAcc[0].name='Changed';
assert.strictEqual(rp.accounts[0].name,'Orig');
// 4 remote update download/install validation
assert.strictEqual(parseUpdateDownload({url:'https://x.com/MuseDix-1.4.0.exe'}).isExe,true);
assert.strictEqual(parseUpdateDownload({downloadUrl:'https://x.com/a.zip',fileName:'MuseDix.zip'}).fileName,'MuseDix.zip');
assert.strictEqual(parseUpdateDownload({url:'javascript:alert(1)'}).ok,false);
assert.strictEqual(parseUpdateDownload({url:'https://x.com/releases/latest'}).fileName,'MuseDix-update.exe');
assert.strictEqual(parseUpdateDownload({url:'https://x.com/a.exe',sha256:'A'.repeat(64)}).sha256,'a'.repeat(64));
assert.strictEqual(downloadPercent(50,200),25); assert.strictEqual(downloadPercent(5,0),null);
assert.strictEqual(cs13({}).autoCheckUpdate,true);
// 5 dead proxy auto-disable
assert.strictEqual(cleanProxyFailThreshold(3),3); assert.strictEqual(cleanProxyFailThreshold(99),10);
let pa={proxy:{host:'p.com',port:8080}};
pa=recordProxyResult(pa,false,3); assert.strictEqual(pa.proxyDisabled,undefined);
pa=recordProxyResult(pa,false,3); pa=recordProxyResult(pa,false,3);
assert.strictEqual(pa.proxyFailCount,3); assert.strictEqual(pa.proxyDisabled,true);
assert.strictEqual(effectiveProxy(pa,true),null); // falls back to Direct
assert.ok(effectiveProxy(pa,false)); // auto-disable off keeps proxy
pa=recordProxyResult(pa,true,3);
assert.strictEqual(pa.proxyFailCount,0); assert.strictEqual(pa.proxyDisabled,false);
assert.ok(effectiveProxy(pa,true));
assert.strictEqual(cs13({}).deadProxyAutoDisable,true);
assert.strictEqual(cs13({proxyFailThreshold:5}).proxyFailThreshold,5);

// ---- v1.5.0 Pro Tools (50) ----
const v15=require('../lib/v15');
// fingerprint / UA / timezone / language / webrtc / canvas / resolution / device / fonts / hardware / battery / geo / clipboard / mobile
const fp=v15.cleanFingerprint({enabled:true,uaPreset:'chrome-win',timezone:'Asia/Dhaka',language:'en-US',
  resolution:'1920x1080',deviceName:'DESKTOP-1',browserVersion:'131',fonts:'Arial, Roboto',
  hardwareConcurrency:16,deviceMemory:16,batteryLevel:0.5,geoLat:23.81,geoLng:90.41,clipboardOff:true});
assert.ok(v15.effectiveUa(fp).includes('Chrome/131'));
assert.strictEqual(v15.effectiveUa({enabled:false,uaPreset:'chrome-win'}),'');
assert.ok(v15.effectiveUa({enabled:true,mobileView:true}).includes('Android'));
assert.strictEqual(v15.cleanFingerprint({timezone:'Fake/Zone'}).timezone,'');
const fpJs=v15.fingerprintScript(fp);
assert.ok(fpJs.includes('RTCPeerConnection')&&fpJs.includes('Asia/Dhaka')&&fpJs.includes('hardwareConcurrency'));
assert.strictEqual(v15.fingerprintScript({enabled:false}),'');
// bookmarks / proxy chain / shared / login locations
assert.strictEqual(v15.cleanBookmarks([{title:'M',url:'muse.ai'}])[0].url,'https://muse.ai');
assert.strictEqual(v15.cleanProxyChain([{host:'h.com',port:8080},{host:''}]).length,1);
assert.deepStrictEqual(v15.cleanSharedWith([' Team ','']),['Team']);
let locs=v15.appendLoginLocation([],{ip:'1.2.3.4',country:'Bangladesh',code:'BD'});
locs=v15.appendLoginLocation(locs,{ip:'1.2.3.4',country:'Bangladesh',code:'BD'});
assert.strictEqual(locs.length,1); // same IP not duplicated
// health score + risk
assert.strictEqual(v15.healthScore({login:{state:'in'},quota:{found:true,percentRemaining:90}}).score,100);
assert.ok(v15.healthScore({login:{state:'out'},proxy:{host:'p'},proxyDisabled:true}).score<50);
assert.ok(v15.riskWarnings({proxy:{host:'p.com',port:1},proxyDisabled:true},[]).length>=1);
assert.ok(v15.riskWarnings({id:'a',proxy:{host:'p.com',port:1}},
  [{id:'b',name:'Other',proxy:{host:'p.com',port:1}}]).join(' ').includes('Same proxy'));
// vault + TOTP (RFC vector: secret JBSWY3DPEHPK3PXP at t=0 -> 282760)
assert.strictEqual(v15.totpCode('JBSWY3DPEHPK3PXP',0).code,'282760');
const vaultFile=v15.encryptVault([{title:'Muse 1',username:'u',password:'secretpw',totpSecret:'JBSWY3DPEHPK3PXP'}],'master123');
assert.strictEqual(JSON.stringify(vaultFile).includes('secretpw'),false);
assert.strictEqual(v15.decryptVault(vaultFile,'master123')[0].title,'Muse 1');
assert.throws(()=>v15.decryptVault(vaultFile,'wrongpass'));
// activity/audit + team/roles/invite
let act=v15.addActivity([],'Account opened','Muse 1');
assert.strictEqual(act[0].actor,'Owner');
assert.strictEqual(v15.cleanTeam([{name:'A',role:'boss'}])[0].role,'viewer');
assert.ok(v15.makeInviteCode().startsWith('MUSEDIX-TEAM-'));
// automation + macro parse
const steps=v15.parseAutomationText('open Muse 1\nwait 5\nsend Hello\nrefresh Muse 1\nclose Muse 1');
assert.strictEqual(steps.length,5); assert.strictEqual(steps[1].waitSeconds,5);
assert.throws(()=>v15.parseAutomationText('hack everything'));
assert.strictEqual(v15.cleanMacros([{name:'M',steps}])[0].steps.length,5);
// sync conflict merge
const merged=v15.mergeAccounts(
  [{id:'1',partition:'p1',name:'Muse 1',lastOpenedAt:'2026-12-20T00:00:00Z',bookmarks:[{title:'A',url:'https://a.com'}]}],
  [{name:'Muse 1',lastOpenedAt:'2026-12-21T00:00:00Z',bookmarks:[{title:'B',url:'https://b.com'}],sharedWith:['Team']},
   {name:'Muse 2'}]);
assert.strictEqual(merged.merged.length,2); assert.strictEqual(merged.conflicts.length,1);
assert.strictEqual(merged.merged[0].bookmarks.length,2);
assert.strictEqual(merged.merged[0].partition,'p1'); // local profile kept
// data usage / idle / white label / pro settings / api token / cookies
assert.strictEqual(v15.formatBytes(52428800),'50 MB');
assert.strictEqual(v15.idleDue(0,31*60000,30),true); assert.strictEqual(v15.idleDue(0,1000,0),false);
assert.strictEqual(v15.cleanWhiteLabel({brandName:'SB Browser'}).brandName,'SB Browser');
assert.strictEqual(v15.cleanProSettings({apiPort:80}).apiPort,1024);
assert.ok(v15.makeApiToken().length>=32);
assert.strictEqual(v15.cleanCookiesExport([{name:'s',value:'v',domain:'.muse.ai'}]).length,1);
// backup key file round-trip
const kf=v15.makeKeyFile('sync-password-123');
assert.strictEqual(JSON.stringify(kf.file).includes('sync-password'),false);
assert.strictEqual(v15.readKeyFile(kf.file,kf.recoveryKey),'sync-password-123');
assert.throws(()=>v15.readKeyFile(kf.file,'wrong-key'));
// settings carry pro block
const cs15=require('../lib/features').cleanSettings;
assert.strictEqual(cs15({pro:{apiEnabled:true,whiteLabel:{brandName:'SB'}}}).pro.whiteLabel.brandName,'SB');
assert.strictEqual(cs15({}).pro.networkMonitor,true);
// account carries fingerprint/bookmarks
const acc15=createAccount({name:'FP',fingerprint:{enabled:true,uaPreset:'android'},
  bookmarks:[{title:'M',url:'https://muse.ai'}],sharedWith:['Team']},[]);
assert.strictEqual(acc15.fingerprint.uaPreset,'android');
assert.strictEqual(acc15.bookmarks.length,1);
// ---- v1.5.1 sidebar menu collapse ----
const menu=require('../lib/menu');
assert.deepStrictEqual(menu.cleanMenuState(),
  {hidden:false,folded:{tools:false,filters:false,more:false}}); // default: menu shown
assert.strictEqual(menu.cleanMenuState({hidden:'yes'}).hidden,false); // only true hides
assert.strictEqual(menu.toggleMenuState({}).hidden,true); // master hide
assert.strictEqual(menu.toggleMenuState({hidden:true}).hidden,false); // master show
const foldedTools=menu.toggleMenuState({},'tools');
assert.strictEqual(foldedTools.folded.tools,true);
assert.strictEqual(foldedTools.folded.more,false); // other sections untouched
assert.strictEqual(menu.menuSectionVisible(foldedTools,'tools'),false);
assert.strictEqual(menu.menuSectionVisible(foldedTools,'more'),true);
assert.strictEqual(menu.menuSectionVisible({hidden:true},'more'),false); // master hides all
assert.strictEqual(menu.toggleMenuState({},'bogus').hidden,false); // unknown section: no-op
// remembered through settings save/load cleaning
assert.strictEqual(cs15({menu:{hidden:true,folded:{tools:true}}}).menu.hidden,true);
assert.strictEqual(cs15({menu:{folded:{more:true}}}).menu.folded.more,true);
assert.strictEqual(cs15({}).menu.hidden,false);
// ---- v1.5.2 full-screen settings page ----
const fs152=require('fs'), path152=require('path');
const html152=fs152.readFileSync(path152.join(__dirname,'..','renderer','index.html'),'utf8');
const css152=fs152.readFileSync(path152.join(__dirname,'..','renderer','styles.css'),'utf8');
const app152=fs152.readFileSync(path152.join(__dirname,'..','renderer','app.js'),'utf8');
assert.ok(html152.includes('id="settingsModal" class="modal settings-full hidden"')); // full-screen, not narrow modal
assert.ok(html152.includes('class="modal-card settings-card"'));
assert.ok(html152.includes('class="settings-grid"')); // multi-column grid
assert.strictEqual((html152.match(/settings-box/g)||[]).length,11); // 9 sections + Window Theme + Browser Choice
assert.ok(html152.includes('id="settingsSaveTop"')&&html152.includes('id="settingsCloseTop"')); // header actions
assert.ok(css152.includes('.settings-card{width:100vw')); // fills whole window width
assert.ok(css152.includes('height:100dvh')); // fills whole window height
assert.ok(css152.includes('grid-template-columns:repeat(auto-fit,minmax(350px,1fr))')); // responsive columns
assert.ok(css152.includes('.settings-actions{flex:none')); // sticky footer stays visible
assert.ok(app152.includes("$('settingsCloseTop').onclick")); // header close wired
assert.ok(app152.includes("$('settingsSaveTop').onclick")); // header save wired
for(const id of ['setTheme','licenseKey','backupExport','setSuggest','restoreCreate','setAccent','pinSet','driveSyncNow','settingsSave','settingsClose'])
  assert.ok(html152.includes('id="'+id+'"'),'settings id kept: '+id); // no control lost in the move
// ---- v1.5.3 Open Together ----
const { cleanOpenTogether, pickClosedAccounts }=require('../lib/openTogether');
assert.deepStrictEqual(cleanOpenTogether({}),{count:3,delaySeconds:5}); // defaults 3 + 5s
assert.deepStrictEqual(cleanOpenTogether({count:0,delaySeconds:-2}),{count:1,delaySeconds:0}); // clamped low
assert.deepStrictEqual(cleanOpenTogether({count:99,delaySeconds:999}),{count:20,delaySeconds:60}); // clamped high
assert.deepStrictEqual(cleanOpenTogether({count:'x',delaySeconds:'y'}),{count:3,delaySeconds:5}); // junk = defaults
const otAcc=[{id:'a'},{id:'b'},{id:'c'},{id:'d'}];
assert.deepStrictEqual(pickClosedAccounts(otAcc,['b'],3).map(x=>x.id),['a','c','d']); // skips already open
assert.deepStrictEqual(pickClosedAccounts(otAcc,[],2).map(x=>x.id),['a','b']); // first N closed
assert.deepStrictEqual(pickClosedAccounts(otAcc,['a','b','c','d'],3),[]); // all open = none
assert.deepStrictEqual(cs15({openTogether:{count:3,delaySeconds:5}}).openTogether,{count:3,delaySeconds:5}); // remembered in settings
assert.deepStrictEqual(cs15({}).openTogether,{count:3,delaySeconds:5});
assert.ok(html152.includes('id="otBtn"')&&html152.includes('id="otCount"')&&html152.includes('id="otDelay"')); // panel present
assert.ok(app152.includes('window.musedix.openTogether')); // button wired
// ---- v1.5.3 Window & Glass Theme + Browser Choice ----
const wt=require('../lib/windowTheme');
assert.deepStrictEqual(wt.cleanWindowTheme({}),{zoom:100,glass:'graphite',accentColor:'blue'});
assert.deepStrictEqual(wt.cleanWindowTheme({zoom:999,glass:'liquid',accentColor:'rose'}),{zoom:200,glass:'liquid',accentColor:'rose'});
assert.deepStrictEqual(wt.cleanWindowTheme({zoom:10,glass:'bogus',accentColor:'bogus'}),{zoom:50,glass:'graphite',accentColor:'blue'});
assert.strictEqual(wt.GLASS_STYLES.length,4);
assert.strictEqual(Object.keys(wt.ACCENT_COLORS).length,5);
assert.deepStrictEqual(cs15({windowTheme:{zoom:120,glass:'warm-stone',accentColor:'orange'}}).windowTheme,{zoom:120,glass:'warm-stone',accentColor:'orange'});
assert.deepStrictEqual(wt.cleanBrowserChoice({}),{mode:'builtin',customPath:''});
assert.deepStrictEqual(wt.cleanBrowserChoice({mode:'chrome'}),{mode:'chrome',customPath:''});
assert.strictEqual(wt.cleanBrowserChoice({mode:'bogus'}).mode,'builtin');
assert.strictEqual(wt.resolveBrowserPath({mode:'builtin'},'win32',{},()=>true),'');
assert.strictEqual(wt.resolveBrowserPath({mode:'custom',customPath:'C:\\x\\chrome.exe'},'win32',{},p=>p==='C:\\x\\chrome.exe'),'C:\\x\\chrome.exe');
assert.strictEqual(wt.resolveBrowserPath({mode:'custom',customPath:'C:\\no.exe'},'win32',{},()=>false),'');
assert.ok(wt.resolveBrowserPath({mode:'chrome'},'win32',{ProgramFiles:'C:\\Program Files'},p=>p.includes('Google\\Chrome')).includes('chrome.exe'));
assert.deepStrictEqual(wt.externalBrowserArgs('C:\\prof\\a1','https://muse.ai'),
  ['--user-data-dir=C:\\prof\\a1','--no-first-run','--no-default-browser-check','https://muse.ai']);
assert.deepStrictEqual(cs15({browserChoice:{mode:'ungoogled'}}).browserChoice,{mode:'ungoogled',customPath:''});
for(const id of ['zoomMinus','zoomPlus','zoomApply','zoomVal','glassRow','accentRow','bcMode','bcPath','bcBrowse','bcSave','bcActive'])
  assert.ok(html152.includes('id="'+id+'"'),'v153 id: '+id);
assert.ok(html152.includes('built-in session does not carry over')); // honest note in UI
// v1.5.3 sidebar stat cards + Live Status (MuseDix features only)
for(const id of ['statRunning','statLoggedIn','statLoggedOut','statSaved','liveList'])
  assert.ok(html152.includes('id="'+id+'"'),'stat id: '+id);
for(const label of ['RUNNING','LOGGED IN','LOGGED OUT','SAVED','Live Status'])
  assert.ok(html152.includes(label),'stat label: '+label);
assert.ok(app152.includes("$('statRunning')")&&app152.includes("$('liveList')")); // wired to real accounts
for(const banned of ['Create Account','Verify age','MuMu','headless'])
  assert.ok(!html152.includes(banned),'not in UI: '+banned);
// v1.5.4: status cards, filter chips, check toolbar wired; banned automation absent
for(const label of ['statLocked','statVerify','statusChips','checkTokenBtn','checkAccountBtn','stopCheckBtn'])
  assert.ok(html152.includes(label),'v1.5.4 UI: '+label);
assert.ok(app152.includes("dailyLoginCheck")&&app152.includes("refreshAllQuota")&&app152.includes("stopCheck"));
for(const banned of ['Verify ID','Get OTP','Export for Selling','2Captcha','Unlock CP'])
  assert.ok(!html152.includes(banned),'not in UI: '+banned);

// v1.5.5: auto-apply ZIP update + Light theme
const fs155=require('fs'), os155=require('os'), path155=require('path');
const ua=require('../lib/updateApply');
const css155=fs155.readFileSync(path155.join(__dirname,'..','renderer','styles.css'),'utf8');
for(const sel of ['body.light[data-glass] .sidebar','body.light .card{','body.light .meta b','body.light .toast','body.light .stat-card.saved','body.light .settings-box','body.light .live-item{'])
  assert.ok(css155.includes(sel),'light theme: '+sel);
assert.ok(app152.includes('restartApp')&&app152.includes('update itself automatically'),'auto-apply UI wired');
(async()=>{
  const tmp=fs155.mkdtempSync(path155.join(os155.tmpdir(),'musedix-upd-'));
  const appDir=path155.join(tmp,'app'), userData=path155.join(tmp,'userData');
  fs155.mkdirSync(path155.join(appDir,'lib'),{recursive:true});
  fs155.mkdirSync(userData,{recursive:true});
  fs155.writeFileSync(path155.join(appDir,'main.js'),'OLD');
  fs155.writeFileSync(path155.join(appDir,'package.json'),'{"version":"1.5.4"}');
  fs155.writeFileSync(path155.join(appDir,'owner.txt'),'KEEP-ME');
  fs155.writeFileSync(path155.join(userData,'accounts.json'),'[{"name":"Real"}]');
  // Build a real GitHub-style ZIP: nested musedix-main/ + junk that must not copy
  const stage=path155.join(tmp,'stage','musedix-main');
  fs155.mkdirSync(path155.join(stage,'lib'),{recursive:true});
  fs155.mkdirSync(path155.join(stage,'renderer'),{recursive:true});
  fs155.mkdirSync(path155.join(stage,'node_modules','x'),{recursive:true});
  fs155.writeFileSync(path155.join(stage,'main.js'),'NEW-MAIN');
  fs155.writeFileSync(path155.join(stage,'preload.js'),'NEW-PRELOAD');
  fs155.writeFileSync(path155.join(stage,'package.json'),'{"version":"1.5.5"}');
  fs155.writeFileSync(path155.join(stage,'lib','updateApply.js'),'NEW-LIB');
  fs155.writeFileSync(path155.join(stage,'renderer','styles.css'),'NEW-CSS');
  fs155.writeFileSync(path155.join(stage,'owner.txt'),'EVIL');
  fs155.writeFileSync(path155.join(stage,'accounts.json'),'EVIL');
  fs155.writeFileSync(path155.join(stage,'node_modules','x','index.js'),'JUNK');
  const zipPath=path155.join(tmp,'MuseDix-1.5.5.zip');
  if(process.platform==='win32'){
    const env155={...process.env};
    for(const k of Object.keys(env155)) if(k.toLowerCase()==='psmodulepath') delete env155[k];
    require('child_process').execFileSync('powershell',['-NoProfile','-Command',
      "$ErrorActionPreference='Stop'; Compress-Archive -Path '"+path155.join(tmp,'stage','*')+"' -DestinationPath '"+zipPath+"' -Force"],{env:env155});
    assert.ok(fs155.existsSync(zipPath),'zip created');
  }else{
    require('child_process').execFileSync('python3',['-c',
      "import zipfile,os,sys;z=zipfile.ZipFile(sys.argv[1],'w');[z.write(os.path.join(r,f),os.path.relpath(os.path.join(r,f),sys.argv[2])) for r,d,fs in os.walk(sys.argv[2]) for f in fs];z.close()",
      zipPath,path155.join(tmp,'stage')]);
  }
  const r=await ua.applyZipUpdate(zipPath,appDir,userData);
  assert.strictEqual(r.ok,true,'apply ok: '+JSON.stringify(r));
  assert.strictEqual(r.version,'1.5.5');
  assert.strictEqual(fs155.readFileSync(path155.join(appDir,'main.js'),'utf8'),'NEW-MAIN','nested folder copied');
  assert.strictEqual(fs155.readFileSync(path155.join(appDir,'lib','updateApply.js'),'utf8'),'NEW-LIB');
  assert.strictEqual(fs155.readFileSync(path155.join(appDir,'owner.txt'),'utf8'),'KEEP-ME','owner.txt untouched');
  assert.strictEqual(fs155.readFileSync(path155.join(userData,'accounts.json'),'utf8'),'[{"name":"Real"}]','accounts untouched');
  assert.ok(!fs155.existsSync(path155.join(appDir,'accounts.json')),'accounts.json not copied into app');
  assert.ok(!fs155.existsSync(path155.join(appDir,'node_modules')),'node_modules not copied');
  assert.ok(r.copied>=5,'copied count '+r.copied);
  // Guards: asar + userData overlap refused
  const r2=await ua.applyZipUpdate(zipPath,path155.join(tmp,'app.asar'),userData);
  assert.strictEqual(r2.ok,false); assert.strictEqual(r2.asar,true);
  const r3=await ua.applyZipUpdate(zipPath,userData,userData);
  assert.strictEqual(r3.ok,false,'userData dest refused');
  assert.strictEqual(ua.findAppRoot(path155.join(tmp,'stage')),stage,'nested root found');
  console.log('v1.5.5 auto-apply + light theme tests passed (copied '+r.copied+' files)');
})().catch(e=>{console.error(e);process.exit(1);});

// v1.6.0: pCloud sync helpers
{
  const pc=require('../lib/pcloud');
  assert.strictEqual(pc.cleanPcloudHost('evil.example.com'),'api.pcloud.com','host allowlist');
  assert.strictEqual(pc.pcloudApiUrl('eapi.pcloud.com','uploadfile',{folderid:0}),'https://eapi.pcloud.com/uploadfile?folderid=0');
  assert.strictEqual(pc.pcloudResult({result:0,metadata:{}}).result,0);
  assert.throws(()=>pc.pcloudResult({result:2000,error:'Log in failed'},'uploadfile'),/Log in failed/);
  assert.strictEqual(pc.pcloudDownloadUrl({hosts:['c123.pcloud.com'],path:'/getauth/file'}),'https://c123.pcloud.com/getauth/file');
  const {cleanSettings}=require('../lib/features');
  const cs=cleanSettings({pcloudFolder:'P:/MuseDix'});
  assert.strictEqual(cs.pcloudFolder,'P:/MuseDix');
  assert.strictEqual(pc.pcloudAuthUrl,undefined,'no pCloud OAuth path');
  assert.strictEqual(pc.parsePcloudCallback,undefined,'no pCloud OAuth callback');
  assert.strictEqual(pc.pcloudLoginNeedsCode(1022),true,'1022 = code required');
  assert.strictEqual(pc.pcloudLoginNeedsCode(2297),true,'2297 = code required');
  assert.strictEqual(pc.pcloudLoginNeedsCode(2000),false,'2000 = wrong credentials');
  assert.strictEqual(pc.pcloudLoginNeedsCode(1000),false,'1000 = login required');
  console.log('pCloud sync tests passed (email+password only, no OAuth)');
}

// v1.6.9: microphone/camera permission policy for profile windows (calls)
{
  const { permissionAllowed, applyProfilePermissions } = require('../lib/permissions');
  // getUserMedia permissions granted on https profile pages
  for(const p of ['media','microphone','camera','audioCapture','videoCapture','display-capture'])
    assert.strictEqual(permissionAllowed(p,'https://muse.ai'), true, p+' allowed on https');
  // media not granted to insecure origins
  assert.strictEqual(permissionAllowed('media','http://example.com'), false, 'media denied on http');
  assert.strictEqual(permissionAllowed('media','not a url'), false, 'media denied on junk origin');
  // geolocation only with fingerprint opt-in (unchanged behavior)
  assert.strictEqual(permissionAllowed('geolocation','https://muse.ai',{geoAllowed:true}), true);
  assert.strictEqual(permissionAllowed('geolocation','https://muse.ai',{}), false);
  assert.strictEqual(permissionAllowed('geolocation','https://muse.ai'), false);
  // everything else stays denied as before
  for(const p of ['notifications','midi','midiSysex','pointerLock','openExternal','clipboard-sanitized-write','unknown'])
    assert.strictEqual(permissionAllowed(p,'https://muse.ai',{geoAllowed:true}), false, p+' denied');
  // handler wiring: request + check + device handlers all consult the policy
  const fakeSes = { handlers:{},
    setPermissionRequestHandler(fn){ this.handlers.request=fn; },
    setPermissionCheckHandler(fn){ this.handlers.check=fn; },
    setDevicePermissionHandler(fn){ this.handlers.device=fn; } };
  applyProfilePermissions(fakeSes, { geoAllowed:false });
  let granted=null;
  fakeSes.handlers.request(null,'media',v=>{granted=v;},{requestingUrl:'https://muse.ai/chat',mediaTypes:['audio']});
  assert.strictEqual(granted,true,'media request (mic) granted');
  fakeSes.handlers.request(null,'media',v=>{granted=v;},{requestingUrl:'https://muse.ai/chat',mediaTypes:['audio','video']});
  assert.strictEqual(granted,true,'media request (mic+camera) granted');
  fakeSes.handlers.request(null,'notifications',v=>{granted=v;},{requestingUrl:'https://muse.ai/'});
  assert.strictEqual(granted,false,'notifications request denied');
  assert.strictEqual(fakeSes.handlers.check(null,'media','https://muse.ai',{}),true,'media check granted');
  assert.strictEqual(fakeSes.handlers.check(null,'microphone','https://muse.ai',{}),true,'microphone check granted');
  assert.strictEqual(fakeSes.handlers.device({deviceType:'audio',origin:'https://muse.ai'}),true,'audio device granted');
  assert.strictEqual(fakeSes.handlers.device({deviceType:'usb',origin:'https://muse.ai'}),false,'usb device denied');
  console.log('v1.6.9 microphone/camera permission tests passed');
}

// v1.6.10: truly silent update (no NSIS wizard on update)
{
  const pkg=require('../package.json');
  const nsis=pkg.build.nsis;
  assert.strictEqual(nsis.oneClick,true,'oneClick installer: no wizard pages');
  assert.strictEqual(nsis.perMachine,false,'per-user: no Only-for-me/all-users choice');
  assert.strictEqual(nsis.allowToChangeInstallationDirectory,false,'no directory page');
  assert.strictEqual(nsis.deleteAppDataOnUninstall,false,'accounts/profiles kept');
  const { silentInstallerArgs }=require('../lib/update-install');
  assert.deepStrictEqual(silentInstallerArgs(),['/S','/currentuser','--force-run']);
  const mainSrc=require('fs').readFileSync(require('path').join(__dirname,'..','main.js'),'utf8');
  assert.ok(mainSrc.includes('spawn(fp,silentInstallerArgs()'),'update path spawns silent args');
  assert.ok(!mainSrc.includes("['/S','--force-run']"),'old incomplete silent args gone');
  console.log('v1.6.10 silent update tests passed');
}

// v1.6.12: profile auto-save + top Save + click-outside close + pCloud no-code folder primary
{
  const fs=require('fs'),path=require('path');
  const html=fs.readFileSync(path.join(__dirname,'..','renderer','index.html'),'utf8');
  const app=fs.readFileSync(path.join(__dirname,'..','renderer','app.js'),'utf8');
  assert.ok(html.includes('id="saveBtnTop"'),'Save button at top of profile box');
  assert.ok(html.includes('id="fAutoSave" checked'),'Auto-save option ON by default');
  assert.ok(html.indexOf('saveBtnTop')<html.indexOf('id="fName"'),'top Save is above the fields (no scrolling)');
  assert.ok(app.includes('scheduleAutoSave'),'typing auto-saves (debounced)');
  assert.ok(app.includes("e.target===$('modal')"),'click outside closes profile box');
  assert.ok(app.includes('saveQueue'),'auto-saves serialized (no duplicate profile)');
  assert.ok(html.includes('pcloudChooseFolderTop'),'pCloud folder (no code) is primary big button');
  assert.ok(html.indexOf('pcloudChooseFolderTop')<html.indexOf('id="pcloudEmail"'),'no-code folder path shown before email login');
  assert.ok(html.includes('pcloudOpenSecurity'),'guide button to turn OFF 2-step');
  console.log('v1.6.12 auto-save + pCloud no-code tests passed');
}
// v1.6.13: profile selection + bulk actions on selected ONLY
{
  const sel=require('../lib/selection');
  const accts=[{id:'a'},{id:'b'},{id:'c'}];
  assert.deepStrictEqual(sel.bulkIds(new Set(['b']),accts),['b'],'bulk touches selected only');
  assert.deepStrictEqual(sel.healthTargetIds(new Set(['c','a']),accts),['a','c'],'health = selected only, account order');
  assert.deepStrictEqual(sel.healthTargetIds(new Set(),accts),['a','b','c'],'no selection = health all');
  assert.deepStrictEqual([...sel.toggleSelected(new Set(['a']),'a')],[],'toggle off');
  assert.deepStrictEqual([...sel.selectVisible(new Set(['a']),['b','c'])].sort(),['a','b','c'],'select all shown');
  assert.deepStrictEqual([...sel.pruneSelected(new Set(['a','gone']),['a','b'])],['a'],'deleted ids pruned');
  const fs=require('fs'),path=require('path');
  const html=fs.readFileSync(path.join(__dirname,'..','renderer','index.html'),'utf8');
  const app=fs.readFileSync(path.join(__dirname,'..','renderer','app.js'),'utf8');
  for(const id of ['bulkBar','selectAllBox','selectNoneBtn','selectedCount','bulkHealthBtn','bulkDeleteBtn','bulkMoveGroup','bulkTagBtn','bulkPinBtn','bulkOpenBtn','bulkCloseBtn'])
    assert.ok(html.includes('id="'+id+'"'),'bulk UI: '+id);
  assert.ok(app.includes('data-select'),'checkbox on each profile row');
  assert.ok(app.includes('runHealth(ids)'),'bulk health runs selected ids only');
  assert.ok(app.includes('ids.length?ids:accounts.map'),'top health button respects selection');
  assert.ok(app.includes("confirm('Delete '"),'bulk delete asks confirm');
  console.log('v1.6.13 profile selection + bulk tests passed');
}
// v1.6.15: row delete icon in right action row, one line (15 grid cols for 15 children)
{
  const fs=require('fs'),path=require('path');
  const css=fs.readFileSync(path.join(__dirname,'..','renderer','styles.css'),'utf8');
  const app=fs.readFileSync(path.join(__dirname,'..','renderer','app.js'),'utf8');
  assert.ok(css.includes('grid-template-columns:26px 38px minmax(80px,1fr) 100px 112px 100px 48px 62px 30px 30px 30px 30px 30px 30px 30px'),'row grid has column for delete icon');
  assert.ok(app.indexOf('data-clone')<app.indexOf('data-del'),'delete after clone in right icon row');
  assert.ok(app.includes("confirm('Delete '"),'bulk delete confirm kept');
  console.log('v1.6.15 row delete one-line tests passed');
}
console.log('All tests passed');
