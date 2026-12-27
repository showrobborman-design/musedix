'use strict';
// Read-only login-state detection from what the Muse page itself shows.
// Signals are visible text / visible controls only. MuseDix never reads
// passwords, cookies, storage or hidden APIs, and never guesses: when the
// page does not clearly show either state, the result is "checking".

function norm(s){ return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(); }

function parseLoginState(input){
  const data = input || {};
  const url = norm(data.url);
  const text = norm(data.text).slice(0, 20000);
  const controls = norm([].concat(data.buttons || [], data.links || [], data.placeholders || []).join(' | '));
  const inputs = (data.inputTypes || []).map(norm);
  const all = text + ' | ' + controls;

  const hasPassword = inputs.includes('password');
  const hasEmail = inputs.includes('email');
  const hasComposer = !!data.hasComposer ||
    /\b(message|ask anything|type a message|send a message)\b/.test(controls);

  // --- Verification / locked signals (visible text only, read-only) ---
  // Checked first: a selfie/ID or checkpoint page must never read as a
  // normal login. MuseDix only labels what the page shows — it never
  // submits ID/selfie, unlocks, or bypasses anything.
  const verifyHit = /(selfie|verify your identity|identity verification|confirm your identity|verify with (an? )?id|id verification|upload (your )?(id|identity|document)|government[- ]issued id|take a photo of yourself|photo of your (id|face)|confirm it'?s you|verify it'?s you)/.test(all)
    || /\/(checkpoint|verify|identity|selfie)(\/|\?|#|$)/.test(url) && /(selfie|identity|id|photo)/.test(all);
  if(verifyHit){
    return { state:'verify', label:'Selfie/ID verification', detail:'Page is asking for selfie/ID verification — open the account and do it yourself' };
  }
  const lockedHit = /(account (is )?(locked|suspended|disabled|restricted)|temporarily locked|we'?ve locked|checkpoint|account has been (locked|suspended|disabled)|access (is )?restricted|unusual activity.*(locked|confirm|verify)|suspended.*(appeal|review)|permanently disabled)/.test(all)
    || /\/checkpoint(\/|\?|#|$)/.test(url);
  if(lockedHit){
    return { state:'locked', label:'Locked / Checkpoint', detail:'Page shows the account locked / at a checkpoint — open the account to see it' };
  }

  let loggedScore = 0, outScore = 0;
  const loggedWhy = [], outWhy = [];

  // --- Not logged in signals ---
  if(/\/(login|log-in|signin|sign-in|auth|oauth)(\/|\?|#|$)/.test(url)){ outScore += 4; outWhy.push('login page address'); }
  if(hasPassword){ outScore += 4; outWhy.push('password field visible'); }
  if(hasEmail && /\b(sign in|log in|continue|send code|verification code)\b/.test(all)){ outScore += 3; outWhy.push('email sign-in form visible'); }
  if(/\b(continue with google|continue with apple|sign in with google|log in with google)\b/.test(all)){ outScore += 3; outWhy.push('social sign-in button visible'); }
  if(/\b(forgot password|enter your email|enter the code|verification code|one-time code)\b/.test(all)){ outScore += 2; outWhy.push('sign-in help text visible'); }
  if(/\b(sign in|log in)\b/.test(controls) && !/\b(log out|sign out)\b/.test(controls)){ outScore += 2; outWhy.push('sign-in button visible'); }
  if(/\b(create account|sign up|get started)\b/.test(controls) && /\b(sign in|log in)\b/.test(all)){ outScore += 1; outWhy.push('sign-up option visible'); }

  // --- Logged in signals ---
  if(/\b(log out|sign out)\b/.test(controls)){ loggedScore += 4; loggedWhy.push('log-out option visible'); }
  if(/\b(new chat)\b/.test(all)){ loggedScore += 2; loggedWhy.push('new chat visible'); }
  if(hasComposer){ loggedScore += 2; loggedWhy.push('message box visible'); }
  if(/\b(chats|history|library|goals|feed|spaces|settings)\b/.test(controls) && hasComposer){ loggedScore += 2; loggedWhy.push('account navigation visible'); }
  if(/\bconnected\b/.test(text) && hasComposer){ loggedScore += 1; loggedWhy.push('connected state visible'); }
  if(data.quotaFound){ loggedScore += 1; loggedWhy.push('quota shown on page'); }

  // A visible password field / login URL wins over weak logged-in hints,
  // but a real composer + navigation wins over a stray "sign in" link.
  if(outScore >= 4 && loggedScore < 4){
    return { state:'out', label:'Not logged in', detail:outWhy[0] || 'Sign-in page visible' };
  }
  if(loggedScore >= 4 && loggedScore > outScore){
    return { state:'in', label:'Logged in', detail:loggedWhy[0] || 'Account page visible' };
  }
  if(outScore >= 3 && outScore > loggedScore){
    return { state:'out', label:'Not logged in', detail:outWhy[0] || 'Sign-in page visible' };
  }
  if(loggedScore >= 3 && loggedScore > outScore){
    return { state:'in', label:'Logged in', detail:loggedWhy[0] || 'Account page visible' };
  }
  return { state:'checking', label:'Checking', detail:'Open the account — login state is not clear on the page yet' };
}

module.exports = { parseLoginState };
