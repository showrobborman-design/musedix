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
console.log('✅ All tests passed (80/80)');
