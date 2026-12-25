param(
    [string]$WorkDir = "C:\Users\Kevin\Desktop\Antigravity",
    [int]$ContextSize = 128000,
    [switch]$WithVision
)

$ErrorActionPreference = "Stop"

# 1. Show Windows pop-up asking for the Cloudflare Tunnel URL
Add-Type -AssemblyName Microsoft.VisualBasic
$rawUrl = [Microsoft.VisualBasic.Interaction]::InputBox(
    "Paste the Cloudflare Tunnel URL from Google Colab:`n(e.g. https://xxxx-xxxx.trycloudflare.com)",
    "Connect Qwen 4 (Google Colab)",
    ""
)

if ([string]::IsNullOrWhiteSpace($rawUrl)) {
    Write-Host "Cancelled." -ForegroundColor Yellow
    exit 0
}

# Clean up accidental spaces, trailing slashes, or trailing /v1
$tunnelUrl = $rawUrl.Trim().TrimEnd('/')
if ($tunnelUrl -match '/v1$') {
    $tunnelUrl = $tunnelUrl.Substring(0, $tunnelUrl.Length - 3).TrimEnd('/')
}
if ($tunnelUrl -notmatch '^https?://') {
    $tunnelUrl = "https://$tunnelUrl"
}

# 2. Verify the tunnel actually reaches Colab's llama-server
Write-Host "Checking connection to $tunnelUrl/health ..." -ForegroundColor Yellow
try {
    $resp = Invoke-RestMethod -Uri "$tunnelUrl/health" -TimeoutSec 15
    if ($resp.status -ne "ok") {
        throw "Unexpected health response: $($resp | ConvertTo-Json -Compress)"
    }
    Write-Host "Connected! Colab llama-server is healthy." -ForegroundColor Green
} catch {
    Write-Host "ERROR: Could not reach Qwen 4 at $tunnelUrl" -ForegroundColor Red
    Write-Host "Make sure the Colab notebook & cloudflared tunnel are still running." -ForegroundColor Red
    Write-Host "Details: $_" -ForegroundColor DarkGray
    exit 1
}

# 3. Resolve Qwen Code executable reliably
$qwenCmd = $null
$onPath = Get-Command qwen -ErrorAction SilentlyContinue
if ($onPath) {
    $qwenCmd = $onPath.Source
} elseif (Test-Path "$env:LOCALAPPDATA\qwen-code\bin\qwen.cmd") {
    $qwenCmd = "$env:LOCALAPPDATA\qwen-code\bin\qwen.cmd"
} elseif (Test-Path "$env:APPDATA\npm\qwen.cmd") {
    $qwenCmd = "$env:APPDATA\npm\qwen.cmd"
}
if (-not $qwenCmd) {
    throw "Qwen Code (qwen.cmd) not found. Re-run installer or add it to PATH."
}

# 4. Update ~/.qwen/settings.json and environment variables
$env:OPENAI_BASE_URL = "$tunnelUrl/v1"
$env:OPENAI_API_KEY  = "local"
$env:OPENAI_MODEL    = "qwen4-abliterated"

$qwenCfgDir = Join-Path $env:USERPROFILE ".qwen"
$qwenCfgPath = Join-Path $qwenCfgDir "settings.json"
New-Item -ItemType Directory -Path $qwenCfgDir -Force | Out-Null

$qwenCfg = [ordered]@{
    ui = [ordered]@{ autoModeAcknowledged = $true }
    '$version' = 4
    security = [ordered]@{ auth = [ordered]@{ selectedType = "openai" } }
    model = [ordered]@{ name = "qwen4-abliterated" }
    modelProviders = [ordered]@{
        openai = @(
            [ordered]@{
                id = "qwen4-abliterated"
                name = "Qwen 4 35B-A3B Abliterated (Colab Tunnel)"
                baseUrl = "$tunnelUrl/v1"
                envKey = "OPENAI_API_KEY"
                generationConfig = [ordered]@{
                    contextWindowSize = $ContextSize
                    modalities = [ordered]@{
                        image = [bool]$WithVision
                    }
                }
            }
        )
    }
}
$qwenCfg | ConvertTo-Json -Depth 10 | Set-Content -Path $qwenCfgPath -Encoding UTF8

# 5. Launch Qwen Code inside your workspace folder
if (-not (Test-Path $WorkDir)) {
    $WorkDir = (Get-Location).Path
}
Write-Host "Launching Qwen Code in: $WorkDir" -ForegroundColor Cyan
Write-Host "----------------------------------------------------------" -ForegroundColor DarkGray

Push-Location $WorkDir
try {
    & $qwenCmd
} finally {
    Pop-Location
}