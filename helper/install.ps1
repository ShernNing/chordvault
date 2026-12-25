# Starts the YouTube helper whenever you sign in to this Windows computer.
#   powershell -ExecutionPolicy Bypass -File helper\install.ps1             set it up, or update it
#   powershell -ExecutionPolicy Bypass -File helper\install.ps1 -Uninstall  remove it
param([switch]$Uninstall)
$ErrorActionPreference = 'Stop'

$Name = 'ChordVault YouTube helper'
$App = Join-Path $env:LOCALAPPDATA $Name
$Server = Join-Path $App 'server.mjs'
$Log = Join-Path $App 'helper.log'
$Shortcut = Join-Path ([Environment]::GetFolderPath('Startup')) "$Name.lnk"

# Stop the one that is running, if any.
Get-CimInstance Win32_Process |
  Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -and $_.CommandLine.Contains("\$Name\server.mjs") } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 1

if ($Uninstall) {
  Remove-Item $Shortcut, $App -Recurse -Force -ErrorAction SilentlyContinue
  Write-Host 'The YouTube helper is removed.'
  exit 0
}

$Node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $Node) { Write-Host 'Install Node first: winget install OpenJS.NodeJS.LTS  Then open a new window.'; exit 1 }
if ([int]((& $Node --version).TrimStart('v').Split('.')[0]) -lt 22) { Write-Host 'Node 22 or newer is needed.'; exit 1 }

New-Item -ItemType Directory -Force $App | Out-Null
Copy-Item (Join-Path $PSScriptRoot 'server.js') $Server -Force

# Runs without a window, and starts again if it ever stops. conhost keeps Windows
# Terminal from opening a window of its own.
function Quoted($Path) { "'" + $Path.Replace("'", "''") + "'" }
$Run = "while (1) { & $(Quoted $Node) $(Quoted $Server) *> $(Quoted $Log); Start-Sleep 30 }"
$Link = (New-Object -ComObject WScript.Shell).CreateShortcut($Shortcut)
$Link.TargetPath = Join-Path $env:SystemRoot 'System32\conhost.exe'
$Link.Arguments = "powershell.exe -NoProfile -WindowStyle Hidden -Command `"$Run`""
$Link.WorkingDirectory = $App
$Link.WindowStyle = 7
$Link.Save()
Start-Process $Shortcut

# Ask it, rather than assume it started.
$Health = $null
foreach ($Try in 1..15) {
  Start-Sleep -Seconds 1
  try {
    $Health = Invoke-RestMethod 'http://127.0.0.1:47822/health' -Headers @{ Origin = 'http://localhost:5173' } -TimeoutSec 30
    break
  } catch { }
}
if (-not $Health) { Write-Host "The helper did not start. Its log is $Log"; exit 1 }
Write-Host 'The YouTube helper is running, and will start each time you sign in.'
if (-not $Health.ytDlp) { Write-Host 'It still needs yt-dlp: winget install yt-dlp.yt-dlp' }
