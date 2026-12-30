'use strict';
// v1.5.5: auto-apply ZIP update (like SB Website Research).
// Download ZIP -> extract -> handle nested musedix-main folder ->
// copy app files into the app folder -> restart prompt.
// NEVER touches userData (accounts/profiles/settings/license live there).
// Copy is allowlist-only, so owner.txt / accounts.json etc. in the app
// folder are never overwritten or deleted.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

// Files/dirs that make up the app itself. Anything else in the ZIP
// (tests, .github, node_modules, data files) is ignored.
const APP_FILES = ['main.js', 'preload.js', 'package.json', 'package-lock.json',
  'version.json', 'README.md', 'MuseDix-Start.bat', 'MuseDix-Build-EXE.bat'];
const APP_DIRS = ['lib', 'renderer', 'build'];
// Belt-and-braces: never copy these names even if they appear inside APP_DIRS.
const NEVER_COPY = new Set(['owner.txt', 'accounts.json', 'settings.json',
  'license.json', 'pin.json', 'vault.json', 'data.json', 'key-usage.json']);

function isAppRoot(dir) {
  try {
    return fs.statSync(path.join(dir, 'main.js')).isFile() &&
           fs.statSync(path.join(dir, 'package.json')).isFile();
  } catch { return false; }
}

// GitHub archive ZIPs extract to a single nested folder (musedix-main/).
// Accept either the extracted dir itself or one nested app folder inside it.
function findAppRoot(extractedDir) {
  if (isAppRoot(extractedDir)) return extractedDir;
  let entries = [];
  try { entries = fs.readdirSync(extractedDir, { withFileTypes: true }); } catch { return null; }
  const dirs = entries.filter(e => e.isDirectory()).map(e => path.join(extractedDir, e.name));
  for (const d of dirs) if (isAppRoot(d)) return d;
  return null;
}

function listFilesRecursive(root, rel, out) {
  let entries = [];
  try { entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) listFilesRecursive(root, r, out);
    else if (e.isFile() && !NEVER_COPY.has(e.name)) out.push(r);
  }
  return out;
}

// Relative paths (forward slashes) that will be copied srcRoot -> appDir.
function planCopy(srcRoot) {
  const plan = [];
  for (const f of APP_FILES) {
    if (NEVER_COPY.has(f)) continue;
    try { if (fs.statSync(path.join(srcRoot, f)).isFile()) plan.push(f); } catch {}
  }
  for (const d of APP_DIRS) listFilesRecursive(srcRoot, d, plan);
  return plan;
}

function extractZip(zipPath, destDir, platform) {
  fs.mkdirSync(destDir, { recursive: true });
  const plat = platform || process.platform;
  return new Promise((resolve, reject) => {
    const done = (err) => err ? reject(err) : resolve(destDir);
    if (plat === 'win32') {
      // Built into Windows 10+; no extra dependency needed.
      const ps = "$ErrorActionPreference='Stop'; Expand-Archive -LiteralPath '" + zipPath.replace(/'/g, "''") +
        "' -DestinationPath '" + destDir.replace(/'/g, "''") + "' -Force";
      // Strip PSModulePath: inherited from PowerShell 7 it makes Windows
      // PowerShell 5.1 load an incompatible Archive module and fail silently.
      const env = { ...process.env };
      for (const k of Object.keys(env)) if (k.toLowerCase() === 'psmodulepath') delete env[k];
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps],
        { timeout: 300000, env }, (err) => {
          if (!err) return done(null);
          // Fallback: bsdtar ships with Windows 10 1803+ and reads ZIP.
          const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
          execFile(tar, ['-xf', zipPath, '-C', destDir], { timeout: 300000 }, done);
        });
    } else {
      execFile('unzip', ['-o', '-q', zipPath, '-d', destDir], { timeout: 300000 }, (err) => {
        if (!err) return done(null);
        execFile('python3', ['-m', 'zipfile', '-e', zipPath, destDir], { timeout: 300000 }, done);
      });
    }
  });
}

function isInside(child, parent) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

// Apply a downloaded ZIP update into appDir. userDataDir is only used as a
// guard: the app folder must never be inside it (accounts/profiles safety).
// opts.extractFn is injectable for tests.
async function applyZipUpdate(zipPath, appDir, userDataDir, opts) {
  const o = opts || {};
  if (!zipPath || !fs.existsSync(zipPath)) return { ok: false, error: 'Update file not found — download it again' };
  if (!appDir) return { ok: false, error: 'App folder not found' };
  if (/\.asar([\\/]|$)/i.test(appDir))
    return { ok: false, asar: true, error: 'This MuseDix is a packaged EXE, so it cannot update its own files. The update ZIP folder will open instead.' };
  if (userDataDir && (isInside(appDir, userDataDir) || isInside(userDataDir, appDir)))
    return { ok: false, error: 'App folder overlaps the data folder — update stopped to protect accounts' };

  const extractDir = path.join(path.dirname(zipPath), 'extracted-' + Date.now());
  try {
    await (o.extractFn ? o.extractFn(zipPath, extractDir) : extractZip(zipPath, extractDir, o.platform));
  } catch (e) {
    return { ok: false, error: 'Could not extract the update ZIP: ' + ((e && e.message) || e) };
  }
  const srcRoot = findAppRoot(extractDir);
  if (!srcRoot) return { ok: false, error: 'Update ZIP does not look like MuseDix (main.js/package.json not found)' };
  const plan = planCopy(srcRoot);
  if (!plan.includes('main.js') || !plan.includes('package.json'))
    return { ok: false, error: 'Update ZIP is missing main.js/package.json — nothing changed' };

  let version = '';
  try { version = String(JSON.parse(fs.readFileSync(path.join(srcRoot, 'package.json'), 'utf8')).version || ''); } catch {}

  let copied = 0;
  try {
    for (const rel of plan) {
      const from = path.join(srcRoot, ...rel.split('/'));
      const to = path.join(appDir, ...rel.split('/'));
      if (userDataDir && isInside(to, userDataDir)) continue; // never write into userData
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
      copied++;
    }
  } catch (e) {
    return { ok: false, copied, error: 'Update copy failed after ' + copied + ' files: ' + ((e && e.message) || e) };
  }
  try { fs.rmSync(extractDir, { recursive: true, force: true }); } catch {}
  return { ok: true, applied: true, copied, version, files: plan };
}

module.exports = { APP_FILES, APP_DIRS, NEVER_COPY, isAppRoot, findAppRoot, planCopy, extractZip, applyZipUpdate };
