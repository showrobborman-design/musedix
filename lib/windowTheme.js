'use strict';
// v1.5.3 Window & Glass Theme + Browser Choice.
// Theme: browser zoom, glass style, accent color — saved in settings.
// Browser Choice: built-in (default, unchanged) or an external Chromium-family
// browser launched per account with its own profile folder. External login is
// separate; the built-in session does not carry over.
const GLASS_STYLES = ['graphite','liquid','tech-dark','warm-stone'];
const ACCENT_COLORS = {
  blue:   ['#38bdf8','#818cf8'],
  green:  ['#4ade80','#2dd4bf'],
  purple: ['#a78bfa','#e879f9'],
  rose:   ['#fb7185','#f97316'],
  orange: ['#f97316','#f5c542']
};
function cleanWindowTheme(input){
  const s = input && typeof input==='object' ? input : {};
  let zoom = Number(s.zoom);
  if(!Number.isFinite(zoom)) zoom = 100;
  zoom = Math.max(50, Math.min(200, Math.round(zoom/5)*5));
  return {
    zoom,
    glass: GLASS_STYLES.includes(s.glass) ? s.glass : 'graphite',
    accentColor: ACCENT_COLORS[s.accentColor] ? s.accentColor : 'blue'
  };
}
const BROWSER_MODES = ['builtin','chrome','ungoogled','custom'];
function cleanBrowserChoice(input){
  const s = input && typeof input==='object' ? input : {};
  return {
    mode: BROWSER_MODES.includes(s.mode) ? s.mode : 'builtin',
    customPath: String(s.customPath||'').trim().slice(0,500)
  };
}
// Standard install locations per platform (checked with fs.existsSync by caller).
function defaultBrowserPaths(mode, platform, env){
  env = env || {};
  if(platform==='win32'){
    const pf = env.ProgramFiles || 'C:\\Program Files';
    const pf86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const local = env.LOCALAPPDATA || '';
    if(mode==='chrome') return [
      pf+'\\Google\\Chrome\\Application\\chrome.exe',
      pf86+'\\Google\\Chrome\\Application\\chrome.exe',
      local ? local+'\\Google\\Chrome\\Application\\chrome.exe' : ''
    ].filter(Boolean);
    if(mode==='ungoogled') return [
      pf+'\\Ungoogled Chromium\\chrome.exe',
      local ? local+'\\Ungoogled Chromium\\chrome.exe' : '',
      pf+'\\Chromium\\Application\\chrome.exe',
      local ? local+'\\Chromium\\Application\\chrome.exe' : ''
    ].filter(Boolean);
  }
  if(platform==='darwin'){
    if(mode==='chrome') return ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
    if(mode==='ungoogled') return ['/Applications/Chromium.app/Contents/MacOS/Chromium'];
  }
  if(mode==='chrome') return ['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/opt/google/chrome/chrome'];
  if(mode==='ungoogled') return ['/usr/bin/chromium','/usr/bin/chromium-browser','/usr/bin/ungoogled-chromium'];
  return [];
}
// Resolve the executable to launch, or '' for built-in / not found.
function resolveBrowserPath(choice, platform, env, exists){
  const c = cleanBrowserChoice(choice);
  if(c.mode==='builtin') return '';
  if(c.mode==='custom') return c.customPath && exists(c.customPath) ? c.customPath : '';
  for(const p of defaultBrowserPaths(c.mode, platform, env)) if(exists(p)) return p;
  return '';
}
// Per-account isolated profile folder + start URL. No automation flags.
function externalBrowserArgs(profileDir, url){
  const u = /^https?:\/\//i.test(String(url||'')) ? String(url) : 'https://muse.ai';
  return ['--user-data-dir='+profileDir, '--no-first-run', '--no-default-browser-check', u];
}
module.exports = { GLASS_STYLES, ACCENT_COLORS, cleanWindowTheme, BROWSER_MODES,
  cleanBrowserChoice, defaultBrowserPaths, resolveBrowserPath, externalBrowserArgs };
