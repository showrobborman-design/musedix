'use strict';
// pCloud sync helpers (pure, testable). OAuth token (implicit) flow is used
// because MuseDix is a desktop client with no server: the user creates their
// own pCloud app (docs.pcloud.com -> My Applications) and pastes only its
// Client ID into MuseDix. No client secret ships in this public repo, and
// the access token is stored encrypted on the user's PC only.
const PCLOUD_FILE_NAME = 'musedix-sync.json';
const PCLOUD_FOLDER_NAME = 'MuseDix';
const PCLOUD_HOSTS = ['api.pcloud.com', 'eapi.pcloud.com'];

function cleanPcloudHost(host) {
  const h = String(host || '').trim().toLowerCase();
  return PCLOUD_HOSTS.includes(h) ? h : 'api.pcloud.com';
}
function pcloudAuthUrl(clientId, redirectUri, state, region) {
  const base = region === 'eu' ? 'https://e.pcloud.com/oauth2/authorize' : 'https://my.pcloud.com/oauth2/authorize';
  const p = new URLSearchParams({
    client_id: String(clientId || '').trim(),
    response_type: 'token',
    redirect_uri: String(redirectUri || ''),
    state: String(state || '')
  });
  return base + '?' + p.toString();
}
// Token flow returns values in the URL fragment; the local callback page
// forwards them to MuseDix as query params, so accept either shape.
function parsePcloudCallback(params, expectedState) {
  const get = (k) => {
    if (!params) return '';
    if (typeof params.get === 'function') return params.get(k) || '';
    return params[k] || '';
  };
  if (expectedState && get('state') !== expectedState)
    return { ok: false, error: 'pCloud sign-in was canceled' };
  const token = String(get('access_token') || '').trim();
  if (!token) return { ok: false, error: 'pCloud did not return an access token — try Connect again and allow access' };
  return { ok: true, accessToken: token, hostname: cleanPcloudHost(get('hostname')), uid: String(get('uid') || '') };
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
module.exports = {
  PCLOUD_FILE_NAME, PCLOUD_FOLDER_NAME, PCLOUD_HOSTS,
  cleanPcloudHost, pcloudAuthUrl, parsePcloudCallback,
  pcloudApiUrl, pcloudResult, pcloudDownloadUrl
};
