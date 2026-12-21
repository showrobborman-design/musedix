'use strict';
// Read-only parser for quota/token text that Muse itself shows on the page.
// It never invents a number: if nothing recognizable is visible, found=false.
function num(s){
  if(!s) return null;
  const m = String(s).replace(/,/g,'').match(/([\d]+(?:\.\d+)?)\s*([kKmM])?/);
  if(!m) return null;
  let v = parseFloat(m[1]);
  if(/k/i.test(m[2]||'')) v *= 1e3;
  if(/m/i.test(m[2]||'')) v *= 1e6;
  return v;
}
function fmt(v){
  if(v==null || !isFinite(v)) return null;
  if(v >= 1e6) return (v/1e6).toFixed(v%1e6?2:0).replace(/\.?0+$/,'') + 'M';
  if(v >= 1e3) return (v/1e3).toFixed(v%1e3?1:0).replace(/\.0$/,'') + 'K';
  return String(Math.round(v));
}
function parseQuotaText(raw){
  const text = String(raw||'').replace(/\s+/g,' ').slice(0,20000);
  const out = { found:false, label:null, remainingText:null, percentRemaining:null, detail:null };
  if(!text) return out;
  let m;
  // "12,500 tokens left / remaining / available"
  m = text.match(/([\d,]+(?:\.\d+)?\s*[kKmM]?)\s*(tokens?|credits?|messages?)\s*(left|remaining|available)/i)
   || text.match(/(tokens?|credits?|messages?)\s*(left|remaining|available)\s*[:\-]?\s*([\d,]+(?:\.\d+)?\s*[kKmM]?)/i);
  if(m){
    const val = num(m[1])!=null && /\d/.test(m[1]) ? m[1] : m[3];
    const unit = /credit/i.test(m[0]) ? 'credits' : /message/i.test(m[0]) ? 'messages' : 'tokens';
    out.found = true; out.remainingText = fmt(num(val));
    out.label = out.remainingText + ' ' + unit + ' left';
    out.detail = m[0].trim();
  }
  // "used 3,000 of 10,000 tokens"
  if(!out.found){
    m = text.match(/used\s+([\d,]+(?:\.\d+)?\s*[kKmM]?)\s*(?:of|\/)\s*([\d,]+(?:\.\d+)?\s*[kKmM]?)\s*(tokens?|credits?|messages?)?/i);
    if(m){
      const used=num(m[1]), total=num(m[2]);
      if(used!=null && total>0){
        const left=Math.max(0,total-used);
        out.found=true; out.remainingText=fmt(left);
        out.percentRemaining=Math.round(left/total*100);
        out.label=out.remainingText+' '+(m[3]||'tokens')+' left';
        out.detail=m[0].trim();
      }
    }
  }
  // Percent: "72% remaining" / "28% used" (near quota/usage/token words preferred)
  m = text.match(/(\d{1,3}(?:\.\d+)?)\s*%\s*(remaining|left|available)/i)
   || text.match(/(?:quota|usage|tokens?|credits?|limit)[^.]{0,60}?(\d{1,3}(?:\.\d+)?)\s*%\s*(used|consumed)/i)
   || text.match(/(\d{1,3}(?:\.\d+)?)\s*%\s*(used|consumed)/i);
  if(m){
    const p=parseFloat(m[1]);
    if(p>=0 && p<=100){
      const rem = /used|consumed/i.test(m[2]) ? 100-p : p;
      out.percentRemaining = Math.round(rem);
      if(!out.found){
        out.found=true; out.remainingText=out.percentRemaining+'%';
        out.label=out.percentRemaining+'% quota left';
        out.detail=m[0].trim();
      }
    }
  }
  // Reset hint
  const r = text.match(/resets?\s+(?:on|at|in)\s+([^.,;]{3,40})/i);
  if(r && out.found) out.detail = (out.detail?out.detail+' · ':'') + 'Resets ' + r[1].trim();
  return out;
}
module.exports = { parseQuotaText, fmtQuota: fmt };
