// v1.6.10: truly silent NSIS update.
// Root cause of wizard on update: installer was electron-builder ASSISTED
// mode (oneClick:false + allowToChangeInstallationDirectory:true), which
// shows "Choose Installation Options / Only for me / Will reinstall".
// Fix is in package.json build.nsis: oneClick:true, perMachine:false,
// allowToChangeInstallationDirectory:false. These args make the one-click
// per-user installer run with no pages and reopen the app when done.
// /S = NSIS silent, /currentuser = per-user (no all-users choice page),
// --force-run = electron-builder one-click flag to relaunch after install.
function silentInstallerArgs(){ return ['/S','/currentuser','--force-run']; }
module.exports={ silentInstallerArgs };
