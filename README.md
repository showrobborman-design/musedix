# MuseDix v1.2.0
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
