# YouTube helper

Fetches the sound of a YouTube video so ChordVault can change its key. It runs on
your Mac or Windows computer, uses your own internet connection, and needs no cookies and no YouTube
account. Nothing is uploaded.

## Set up on a Mac

You need Node 22 or newer, plus:

```bash
brew install yt-dlp ffmpeg
```

Start it at every login:

```bash
bash helper/install.sh
```

## Set up on Windows

In PowerShell, install what it needs, then **open a new PowerShell window**:

```powershell
winget install OpenJS.NodeJS.LTS
winget install yt-dlp.yt-dlp
```

In the ChordVault folder, start it at every sign-in:

```powershell
powershell -ExecutionPolicy Bypass -File helper\install.ps1
```

`-ExecutionPolicy Bypass` lets this one script run, and changes no Windows setting.
Only `helper\install.ps1` and `helper\server.js` are needed, side by side in any folder.

## Turn it on in ChordVault

In ChordVault, open Profile and turn on "This computer has the YouTube helper".
The first time you press "Get audio", Chrome asks whether ChordVault may reach
devices on your local network or this computer. Choose Allow.

To run it only while a Terminal window is open instead: `npm run helper`.

## When it stops working

YouTube changes often. This fixes most problems:

```bash
brew upgrade yt-dlp
```

On Windows: `winget upgrade yt-dlp.yt-dlp`

Run the installer again after changing `helper/server.js`, or after
removing the Node version it was set up with. Its log is
`~/Library/Logs/com.chordvault.youtube-helper.log`, or on Windows
`%LOCALAPPDATA%\ChordVault YouTube helper\helper.log`.

Remove it:

```bash
bash helper/install.sh --uninstall
```

```powershell
powershell -ExecutionPolicy Bypass -File helper\install.ps1 -Uninstall
```

## What it will and won't do

- Listens on `127.0.0.1:47822`, so only this computer can reach it.
- Answers only ChordVault's own address and local development.
- One video at a time, up to 20 minutes, no live streams.
- Works in Chrome. Edge should work too. Safari is not promised.

YouTube's terms don't allow downloading, so keep it to your own practice.
