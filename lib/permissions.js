'use strict';
// Profile-window permission policy (v1.6.9 microphone/camera fix).
// Root cause of "no microphone access / cannot call": the profile session
// permission handler denied everything except spoofed geolocation, so
// getUserMedia() in a profile window was rejected before Windows ever saw it.
//
// Policy: allow microphone + camera (media) so voice/video calls work in
// profile windows, keep spoofed-geolocation behavior, deny the rest
// (notifications, midi, pointer lock, etc. stay denied as before).
// Media is only granted to https pages (getUserMedia requires a secure
// context anyway); an unknown/empty origin from Electron's check handler
// is treated as the profile page itself and allowed for media.

const MEDIA_PERMISSIONS = new Set([
  'media',            // Electron: getUserMedia (details.mediaTypes: audio/video)
  'microphone',       // some Chromium builds report it separately
  'camera',
  'audioCapture',
  'videoCapture',
  'display-capture',  // screen share during a call
]);

function isHttpsOrigin(origin){
  if(!origin) return true; // Electron check handler may pass '' for the page itself
  try{ return new URL(origin).protocol === 'https:'; }catch{ return false; }
}

// opts: { geoAllowed: boolean } — spoofed-geolocation opt-in from fingerprint
function permissionAllowed(permission, origin, opts){
  const o = opts || {};
  if(MEDIA_PERMISSIONS.has(permission)) return isHttpsOrigin(origin);
  if(permission === 'geolocation') return !!o.geoAllowed;
  return false;
}

// Wire both handlers Electron consults for getUserMedia:
// - setPermissionRequestHandler: async request (details.requestingUrl)
// - setPermissionCheckHandler: synchronous check (origin + details.requestingUrl)
// Without the check handler, navigator.permissions.query / device enumeration
// can report "denied" even when requests would be granted.
function applyProfilePermissions(ses, opts){
  if(!ses) return;
  ses.setPermissionRequestHandler((_wc, permission, callback, details) => {
    const origin = (details && (details.requestingUrl || details.securityOrigin)) || '';
    callback(permissionAllowed(permission, origin, opts));
  });
  if(typeof ses.setPermissionCheckHandler === 'function'){
    ses.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) => {
      const origin = requestingOrigin || (details && details.requestingUrl) || '';
      return permissionAllowed(permission, origin, opts);
    });
  }
  // Device permission (camera/mic device access on some platforms).
  if(typeof ses.setDevicePermissionHandler === 'function'){
    ses.setDevicePermissionHandler((details) => {
      const type = details && details.deviceType;
      return (type === 'audio' || type === 'video') && isHttpsOrigin(details && details.origin);
    });
  }
}

module.exports = { MEDIA_PERMISSIONS, isHttpsOrigin, permissionAllowed, applyProfilePermissions };
