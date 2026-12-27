'use strict';
// v1.5.3 Open Together: open the first N closed account windows, one by one,
// with a stagger delay between them. Window opening only — no auto-login,
// no password fill, no OTP handling, no click automation.
function cleanOpenTogether(input){
  const s = input && typeof input==='object' ? input : {};
  let count = Number(s.count);
  if(!Number.isFinite(count)) count = 3;
  count = Math.max(1, Math.min(20, Math.round(count)));
  let delaySeconds = Number(s.delaySeconds);
  if(!Number.isFinite(delaySeconds)) delaySeconds = 5;
  delaySeconds = Math.max(0, Math.min(60, Math.round(delaySeconds*10)/10));
  return { count, delaySeconds };
}
// First `count` accounts whose window is not already open, in list order.
function pickClosedAccounts(accounts, openIds, count){
  const open = new Set(openIds||[]);
  const n = cleanOpenTogether({count}).count;
  return (Array.isArray(accounts)?accounts:[]).filter(a=>a && a.id && !open.has(a.id)).slice(0,n);
}
module.exports = { cleanOpenTogether, pickClosedAccounts };
