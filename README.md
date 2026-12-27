# MuseDix v1.5.4
## New in v1.5.4 — Account status check (Locked / Selfie-ID verification)
- **Status labels from visible page text**: when an open account page asks for selfie/ID verification, the account is labelled **🪪 Selfie/ID verification**; when it shows the account locked / suspended / at a checkpoint, it is labelled **🔒 Locked / Checkpoint**. Logged in / Not logged in / Checking work as before. Read-only: MuseDix only reads what the page itself shows — it never submits ID/selfie, unlocks, or bypasses anything. You open the account and do the verification yourself.
- **Sidebar stat cards**: new **🔒 LOCKED** and **🪪 VERIFY ID** cards with real counts, next to RUNNING / LOGGED IN / LOGGED OUT / SAVED.
- **Check toolbar** (top of the account list): **⚡ Check Token** refreshes tokens of all open accounts, **✓ Check Account** checks every account's status (closed ones in a hidden background window, same as Daily Login Check), **⏹ Stop** stops a running check. All three really work; the result line shows the summary, including LOCKED / selfie-ID counts.
- **Status filter** (Sort & Groups): All / Logged in / 🔒 Locked / 🪪 Verification chips with counts — tap one to see only those accounts. Row badge and Live Status show the same label.

## v1.5.3
## New in v1.5.3 — Open Together
- **🪟 Open Together** (sidebar → Tools): set how many accounts to open (default 3) and the stagger delay between them in seconds (default 5), then click **▶ Open Together** — the first closed accounts open one by one with that delay. Already-open accounts are skipped, and your count/delay are remembered.
- **🪟 Window & Glass Theme** (Settings): Browser zoom − / % / + with **Apply** (50–200%, applies to the main window and account windows), 4 Glass Styles (Graphite, Liquid, Tech Dark, Warm Stone) that really change the window look, and 5 round Accent Colors (blue, green, purple, rose, orange). All saved in settings.
- **🌐 Browser Choice** (Settings): Built-in MuseDix browser (default, unchanged), Google Chrome, Ungoogled Chromium, or a Custom path picked with **Browse…** (chrome.exe). The active path is shown. With an external browser selected, opening an account launches that browser with a separate profile folder per account. Honest note: login in the external browser is separate — the built-in session does not carry over.
- **📊 Sidebar stat cards + Live Status**: premium cards at the top of the sidebar — RUNNING (open windows), LOGGED IN, LOGGED OUT, SAVED (total accounts), all real counts — with a Live Status list under them showing every account open/closed and its login state; click a row to open that account.
- Window opening only: MuseDix does not log in for you — you sign in yourself with your password on the official muse.ai page in each window.

## v1.5.2
## New in v1.5.2 — Full-screen Settings
- **⚙ Settings opens full screen**: a wide page filling the whole window — General, Updates, License, Backup / Restore, Safety, Backup History, Appearance, PIN Lock and Google Drive Sync sit side by side in a multi-column grid, so there is no more long narrow panel to scroll through.
- **Sticky header + footer**: Save Settings and ✕ Close stay visible at the top, Close / Save Settings at the bottom. Esc also closes. On a small window the grid folds to one column.

## v1.5.1
## New in v1.5.1 — Sidebar menu collapse (compact clean view)
- **☰ Hide / Show Menu**: the ☰ button at the top of the sidebar (or **Ctrl+M**) folds all menu buttons away — only the logo, **＋ Add New Account**, search and your account list stay, so the sidebar looks clean, not cluttered. A **☰ Show Menu** bar brings everything back.
- **Section fold**: **Tools**, **Sort & Groups** and **More** each have a ▾ header — click to fold/unfold just that section.
- **Remembered**: hidden/folded state is saved in settings and restored on the next start. Also in Settings → Appearance → *Hide sidebar menu buttons*.

## v1.5.0
## New in v1.5.0 — Pro Tools: all 50 multi-account browser ideas
Open **🧰 Pro Tools — 50 Features** in the sidebar. Per-account fingerprint settings live in Edit Account.
1. **Fingerprint profile** per account (Edit Account → Fingerprint) · 2. **User-Agent** presets/custom (real) · 3. **Timezone** (page-level) · 4. **Language** (real Accept-Language + page) · 5. **WebRTC leak block** · 6. **Canvas noise** · 7. **Screen resolution** window size · 8. **Cookie import/export** (keep file private) · 9. **Session clone** with login cookies · 10. **Proxy chain** stored/tested (Electron applies one proxy — first hop) · 11. **IP check** · 12. **DNS leak check** (partial, honest note in app) · 13. **Warm-up timer** · 14. **Activity log** · 15. **Team invite** codes · 16. **Roles** admin/editor/viewer (local) · 17. **Shared account** names · 18. **Audit trail** · 19. **Local API** 127.0.0.1 + token · 20. **Automation** steps · 21. **Macro record/save/run** · 22. **Bulk open/close** · 23. **Tab restore** · 24. **Bookmarks** per account · 25. **Extensions per profile** (unpacked folder) · 26. **Download folder** per account · 27. **Password vault** AES-256 · 28. **2FA TOTP store** · 29. **OTP autofill** manual click · 30. **Health score** · 31. **Risk warnings** · 32. **Login location history** · 33. **Device name** · 34. **Browser version** · 35. **Font list** profile · 36. **Hardware** cores/memory · 37. **Battery** · 38. **Geolocation** lat/lng · 39. **Clipboard off** · 40. **Screenshot watermark** · 41. **Session timeout lock** · 42. **Idle auto-close** · 43. **Memory saver** · 44. **CPU limit** (background throttling; no hard cap in Electron) · 45. **Network monitor** · 46. **Data usage** per account · 47. **Backup key file** + recovery key · 48. **Sync conflict merge** (same-name merge) · 49. **Mobile view** · 50. **White-label** brand name/logo.
Honest limits: UA, language header, geolocation and window size are real. Timezone/canvas/hardware/battery/WebRTC/fonts are best-effort page-level overrides. TLS/GPU fingerprint, true multi-hop proxy chains and full DNS leak proof are not possible inside Electron. Team/roles are local records (no MuseDix cloud server).

## v1.4.0
## New in v1.4.0 — the 5 most-needed updates
1. **Token-low account suggestion**: when an account runs low, MuseDix suggests the best other account (logged in, most tokens left, open window first) in a banner with one-click **Open** — also in the Windows notification.
2. **Daily auto login check**: every 6/12/24/48 hours (Settings) MuseDix checks every account's login — closed accounts are checked in a hidden background window — and notifies you if any account is logged out. **✅ Daily Login Check** button runs it now.
3. **Backup history / restore points**: Settings → Backup History. Create a restore point any time, restore or delete old ones (last 20 kept). One is made automatically every day and before any Replace restore; restoring first makes a safety point.
4. **Remote update download + install**: Check Update now downloads the new EXE from GitHub (progress shown, SHA-256 verified when the update file provides it) and asks **Install now?** — the installer opens for you. Update check also runs on start (Settings toggle).
5. **Dead proxy auto-disable**: Check All Proxies (sidebar/Settings) tests every proxy; after the set number of failed checks (default 3) a dead proxy is auto-disabled and the account falls back to Direct, shown as **⚠ Proxy OFF (dead)** with a Re-enable button. Health Check failures count too; a successful test resets the count.

## v1.3.0
## New in v1.3.0 — all 20 updates + Google Drive sync
1. **Clone account** (⧉): copies name/note/tag/group/proxy into a fresh isolated profile (login does not copy — sign in fresh).
2. **Bulk add**: ＋＋ Bulk Add — one account per line, `Name | Group | Note`.
3. **Color tag**: short tag per account (VIP, Client…) shown as a colored chip.
4. **Last used**: every row shows how long ago the account was opened.
5. **Total tokens**: sidebar total across accounts (known values only, unknown counted separately).
6. **Low-token highlight**: rows at/below your alert threshold glow red.
7. **Proxy country**: Test Proxy / Health Check now shows the exit country with flag.
8. **Proxy speed**: proxy test time (ms) saved and shown in the row.
9. **Open history**: 📈 modal lists the last times the account was opened.
10. **Message templates**: save/delete reusable messages in Send to All.
11. **Scheduled message**: pick a date/time in Send to All; MuseDix sends it then (app must be running) and notifies you.
12. **PIN lock**: Settings → PIN Lock (4-8 digits, salted hash only). Lock button in the sidebar.
13. **Minimize to tray**: Settings toggle; closing the main window hides it to the system tray.
14. **Start with Windows**: Settings toggle (Windows only).
15. **Tile view**: ▦ Tile Windows arranges all open account windows in a grid.
16. **CSV export**: ⬇ Export CSV — account list with login, tokens, proxy, last opened.
17. **Note search**: search matches name, note, tag, group and proxy host.
18. **Theme picker**: 6 accent color pairs in Settings → Appearance.
19. **Font size**: 12-18px slider in Settings → Appearance.
20. **Crash recovery**: if MuseDix closes unexpectedly, accounts that were open reopen on next start (Settings toggle).

## ☁ Google Drive Backup / Sync — use the same profiles on any PC
Settings → **Google Drive Backup / Sync**:
- Set a **sync password** (at least 6 characters). The sync file is **AES-256 encrypted** and includes accounts, settings, proxies **and login cookies**, so restoring on another PC brings back the same logged-in profiles. Some logins may still ask to sign in again if Muse expires the session.
- **Direct Google Drive**: create your own OAuth client once (Google Cloud Console → enable **Drive API** → OAuth client ID, type Desktop), paste Client ID + Secret, click **Connect Google Drive**, allow access in the browser. Then **Sync Now to Drive** / **Restore from Drive**. The file lives in Drive's hidden app folder (`drive.appdata` scope — MuseDix cannot see your other Drive files).
- **Drive folder**: if you use Google Drive for Desktop, **Choose Drive Folder** and use Sync/Restore to Folder — no OAuth setup needed.
- **Encrypted file**: Export/Import the encrypted sync file manually.
- **Auto backup**: tick Auto backup (every 1/6/12/24 hours) and **Save Password for Auto Backup** (stored encrypted on this PC where Windows allows). Auto backup uses Drive if connected, otherwise the chosen folder.
- Restore mode: **Merge** adds accounts; **Replace All** swaps the whole list. Never share the sync password or sync file — whoever has both can use your logged-in profiles.

## v1.2.0
## New in v1.2.0 — all 10 updates
1. **Search + sort**: search by name, note, group or proxy host; sort by group, name, tokens high→low, tokens low→high, or recently opened (sidebar dropdown, remembered).
2. **Pin account**: 📌 button pins an account to the top of the list.
3. **Better notes**: longer note per account (up to 500 characters), shown in the row, full text on hover, included in search.
4. **Token history graph**: 📈 button shows a chart of real quota readings over time plus daily usage. Only readings Muse actually showed are saved — nothing is invented.
5. **Auto-refresh timer**: Settings → refresh login + tokens every 10 / 20 / 60 seconds, or off.
6. **Keyboard shortcuts**: Ctrl+1 … Ctrl+9 opens account 1–9 in the visible list.
7. **Window size remembered**: each account window reopens at its last size, position and maximized state.
8. **Bulk proxy import**: 🌐 Import Proxy List — paste one proxy per line (`host:port`, `host:port:user:pass`, `socks5://user:pass@host:port`), assign round-robin to accounts without a proxy, or replace all.
9. **Health check**: 🩺 per account or Health Check All — window, login, tokens and proxy (with exit IP) in one click.
10. **Update checker**: ⬆ Check Update reads `version.json` from the GitHub repo (`showrobborman-design/musedix`) and tells you when a newer MuseDix is out, with a download link to the latest GitHub Release. You can change the update URL in Settings → Updates.
    - **EXE builds on GitHub**: `.github/workflows/build-exe.yml` builds the portable + installer `.exe` on a Windows runner (Actions tab → Build MuseDix EXE → Run workflow), and pushing a `v*` tag publishes them as a GitHub Release automatically.
    - Note: if the repo stays **private**, the raw `version.json` and release downloads need GitHub login, so the in-app checker cannot read them without a token. Make the repo public (no secrets are in the code) or host `version.json` + EXE at a public URL and set that in Settings → Updates.

## New in v1.1.0 — everything added
- **Send to All**: type one message and send it to all accounts (or one group). Closed accounts can be opened first; uncheck "Press Enter" to only fill the message box. A per-account result list shows sent / filled / failed honestly.
- **Token low alert**: a Windows notification + in-app warning when an account's known tokens drop to your threshold (default 20%, change it in Settings). Unknown quota never triggers a fake alert — no number is ever invented.
- **Account groups / folders**: give each account a group (Work, Personal, Clients…), filter with the group chips, accounts are listed under group headings.
- **Backup / Restore**: Settings → Export Backup saves the account list, groups, auto-open flags and proxies to a JSON file (proxy passwords only if you tick the box — keep that file private). Import Merge adds accounts; Import Replace All swaps the whole list. Login sessions live in each profile on this PC and do not travel in a backup, so imported accounts log in fresh.
- **Auto-open on start**: tick "Auto-open" on an account and it opens by itself when MuseDix starts (master switch in Settings).
- **Dark / Light mode**: ☀/🌙 button at the top, or in Settings. Your choice is remembered.
- **Better EXE builder**: `MuseDix-Build-EXE.bat` now checks Node/npm, asks Portable / Installer / Both, builds with the real version number and opens the `dist` folder when done.
- **License key system**: MuseDix asks for a license key on first run (Studio Keys style, works offline). In Settings → License you can **Generate New Key** to give or sell, and Activate a key on any PC.
  - **Owner note (private — do not share this README section with buyers):** as the owner you never need a key. Create an empty file named `owner.txt` either next to the app or in the MuseDix data folder (Settings / Open Data Folder), or start with environment variable `MUSEDIX_OWNER=1`, and MuseDix unlocks without a key. This is a local gate only, not server activation.

## One-line list + per-account proxy (new in v1.0.4)
- Accounts are shown one per line: name, login status, tokens, proxy, window, Open button.
- Each account can have its own proxy (HTTP/HTTPS/SOCKS5/SOCKS4): type, host, port, username, password — set in Add/Edit Account. Empty host = Direct connection.
- The proxy applies only to that account's isolated session. Use **Test Proxy** before saving to check it works and see the exit IP.
- Proxy password is stored on this PC only, shown masked, and never sent back to the UI. Leave it blank when editing to keep the saved password.

## Live login status (new in v1.0.3)
- Every account row and the sidebar show **Logged in** (green dot), **Not logged in** (red dot) or **Checking** (amber dot), with the last checked time.
- For open accounts it refreshes together with tokens every 20 seconds, and right after the page loads or navigates. Use **Refresh Status** on a card or **Refresh All Status** at the top anytime.
- Detection reads only what Muse itself shows on the page (visible text and visible controls). It never reads passwords, cookies or storage. If the page does not clearly show either state, MuseDix honestly shows **Checking** instead of guessing. Closed accounts keep their last known status.

## Live tokens / quota (v1.0.2)
- Every account row and the sidebar show **Tokens / Quota**.
- For open accounts MuseDix re-checks every 20 seconds, reading only the quota/token text Muse itself shows on the page. Use **Refresh Status** on a card or **Refresh All Status** at the top anytime.
- If Muse does not show a number on the open page, MuseDix honestly shows **Check in Muse** — click it to open that account, view quota/usage inside Muse, then Refresh. No number is ever invented.

MuseDix lets you use multiple Muse accounts on one PC. Each account runs in a completely separate, isolated browser profile — cookies, login sessions, local storage and cache never mix.

## How to run
1. Install Node.js LTS from https://nodejs.org (first time only).
2. Double-click `MuseDix-Start.bat`.
3. Click **Add New Account**, give it a name, then click **Open Account**.
4. Log in on the official muse.ai page inside that account window.

## Build a portable EXE
Double-click `MuseDix-Build-EXE.bat`, choose Portable / Installer / Both. The EXE will appear in the `dist` folder.

## Privacy & safety
- Login always happens on the official muse.ai page.
- MuseDix never sees or stores your password.
- All profile data stays on your own PC.
