'use strict';
// pCloud sync helpers (pure, testable). Email+password login only — no
// pCloud OAuth app / Client ID. Session token stored encrypted on PC only.
const PCLOUD_FILE_NAME = 'musedix-sync.json';
const PCLOUD_FOLDER_NAME = 'MuseDix';
const PCLOUD_HOSTS = ['api.pcloud.com', 'eapi.pcloud.com'];

function cleanPcloudHost(host) {
  const h = String(host || '').trim().toLowerCase();
  return PCLOUD_HOSTS.includes(h) ? h : 'api.pcloud.com';
}
function pcloudApiUrl(host, method, params) {
  const p = new URLSearchParams(params || {});
  const q = p.toString();
  return 'https://' + cleanPcloudHost(host) + '/' + String(method || '').replace(/^\/+/, '') + (q ? '?' + q : '');
}
// pCloud JSON API: result 0 = success, otherwise error text is provided.
function pcloudResult(json, action) {
  if (json && json.result === 0) return json;
  const msg = (json && (json.error || json.errormessage)) || 'unknown error';
  throw new Error('pCloud ' + (action || 'request') + ' failed: ' + msg);
}
function pcloudDownloadUrl(json) {
  const hosts = json && Array.isArray(json.hosts) ? json.hosts : [];
  const path = json && json.path ? String(json.path) : '';
  if (!hosts.length || !path) throw new Error('pCloud did not return a download link for the sync file');
  return 'https://' + String(hosts[0]).replace(/^https?:\/\//, '') + (path.startsWith('/') ? path : '/' + path);
}
// Login error classification. Verified live 2026-12-30: wrong credentials
// return 2000 on both hosts; a correct password on a 2-step-verification
// account returns 1022 "Please provide 'code'." on its home host (digest
// then gives 1000, wrong-region host gives 2000). Older docs/SDKs call the
// same state 2297. Both mean: password accepted, code required.
function pcloudLoginNeedsCode(resultCode){ return resultCode===1022 || resultCode===2297; }
module.exports = {
  pcloudLoginNeedsCode,
  PCLOUD_FILE_NAME, PCLOUD_FOLDER_NAME, PCLOUD_HOSTS,
  cleanPcloudHost,
  pcloudApiUrl, pcloudResult, pcloudDownloadUrl
};
