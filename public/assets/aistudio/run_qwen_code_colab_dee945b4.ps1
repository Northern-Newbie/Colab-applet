param(
    [string]$SessionName = "qwen4-harness",
    [ValidateSet("L4", "A100", "T4", "G4", "H100")]
    [string]$Gpu = "L4",
    [string]$Quant = "UD-IQ2_XXS",
    [int]$ContextSize = 32768,
    [int]$LocalPort = 8088,
    [int]$RemotePort = 8088,
    [ValidateSet("off", "on", "auto")]
    [string]$Reasoning = "off",
    [string]$WorkDir = (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)),
    [switch]$WithVision,
    [switch]$HighMem,
    [switch]$KeepAlive
)

$ErrorActionPreference = "Stop"

$colabExe    = "C:\Users\Kevin\miniconda3\Scripts\colab.exe"
$setupScript = Join-Path $PSScriptRoot "colab_qwen4_setup.py"
$sshKey      = Join-Path $env:USERPROFILE ".ssh\id_ed25519"

# Resolve Qwen Code executable reliably even if PATH wasn't refreshed
$qwenCmd = $null
$onPath = Get-Command qwen -ErrorAction SilentlyContinue
if ($onPath) {
    $qwenCmd = $onPath.Source
} elseif (Test-Path "$env:LOCALAPPDATA\qwen-code\bin\qwen.cmd") {
    $qwenCmd = "$env:LOCALAPPDATA\qwen-code\bin\qwen.cmd"
} elseif (Test-Path "$env:APPDATA\npm\qwen.cmd") {
    $qwenCmd = "$env:APPDATA\npm\qwen.cmd"
}

if (-not (Test-Path $colabExe))    { throw "colab.exe not found at $colabExe" }
if (-not (Test-Path $setupScript)) { throw "Setup script not found at $setupScript" }
if (-not $qwenCmd)                 { throw "Qwen Code (qwen.cmd) not found. Re-run installer or add it to PATH." }

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Qwen 4 (Google Colab $Gpu) + Qwen Code Harness" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "[1/5] Checking Colab compute-unit balance..." -ForegroundColor Yellow
& $colabExe usage

# Step 2: Create or reuse Colab GPU session
$sessionsOut = (& $colabExe sessions 2>&1 | Out-String)
if ($sessionsOut -notmatch [regex]::Escape($SessionName)) {
    Write-Host "`n[2/5] Starting Colab $Gpu session '$SessionName'..." -ForegroundColor Yellow
    $newArgs = @("new", "-s", $SessionName, "--gpu", $Gpu)
    if ($HighMem) { $newArgs += "--high-mem" }
    & $colabExe @newArgs
    if ($LASTEXITCODE -ne 0) { throw "Failed to create Colab session '$SessionName'." }
} else {
    Write-Host "`n[2/5] Reusing active Colab session '$SessionName'." -ForegroundColor Green
}

$sshProc = $null
try {
    # Step 3: Bootstrap llama-server + Qwen 4 on Colab
    Write-Host "`n[3/5] Loading llama-server + Qwen 4 ($Quant, ctx=$ContextSize) on Colab..." -ForegroundColor Yellow
    $visionVal = if ($WithVision) { "1" } else { "0" }
    & $colabExe exec -s $SessionName -f $setupScript --timeout 0 `
        --env "QWEN4_QUANT=$Quant" `
        --env "QWEN4_CTX=$ContextSize" `
        --env "QWEN4_PORT=$RemotePort" `
        --env "QWEN4_WITH_VISION=$visionVal" `
        --env "QWEN4_REASONING=$Reasoning"
    if ($LASTEXITCODE -ne 0) { throw "Colab Qwen 4 bootstrap failed." }

    # Step 4: Open encrypted SSH port-forward in background and verify /health
    Write-Host "`n[4/5] Opening SSH tunnel (127.0.0.1:$LocalPort -> Colab:$RemotePort)..." -ForegroundColor Yellow
    $colabFwd = ($colabExe -replace '\\', '/')
    $sshLog = Join-Path $env:TEMP "colab_qwen4_ssh.log"
    if (Test-Path $sshLog) { Remove-Item $sshLog -Force -ErrorAction SilentlyContinue }

    $sshArgParts = @()
    if (Test-Path $sshKey) {
        $sshArgParts += "-i `"$sshKey`""
    }
    $sshArgParts += @(
        "-N",
        "-L", "${LocalPort}:127.0.0.1:${RemotePort}",
        "-o", "`"ProxyCommand=$colabFwd ssh --proxy-mode -s $SessionName`"",
        "-o", "StrictHostKeyChecking=no",
        "-o", "UserKnownHostsFile=NUL",
        "-o", "ServerAliveInterval=30",
        "-o", "ServerAliveCountMax=3",
        "root@colab"
    )
    $sshArgLine = $sshArgParts -join " "

    $sshProc = Start-Process -FilePath "ssh.exe" -ArgumentList $sshArgLine -WindowStyle Hidden -RedirectStandardError $sshLog -PassThru
    $healthUrl = "http://127.0.0.1:$LocalPort/health"
    $healthy = $false
    for ($i = 0; $i -lt 30; $i++) {
        if ($sshProc.HasExited) {
            $errDetail = if (Test-Path $sshLog) { (Get-Content $sshLog -Raw -ErrorAction SilentlyContinue) } else { "" }
            throw "SSH tunnel exited unexpectedly (code $($sshProc.ExitCode)).`n$errDetail"
        }
        try {
            $resp = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2
            if ($resp.status -eq "ok") {
                $healthy = $true
                break
            }
        } catch {
            # Wait for tunnel handshake
        }
        Start-Sleep -Seconds 1
    }
    if (-not $healthy) {
        $errDetail = if (Test-Path $sshLog) { (Get-Content $sshLog -Raw -ErrorAction SilentlyContinue) } else { "" }
        throw "Tunnel did not become healthy at $healthUrl within 30 seconds.`n$errDetail"
    }

    Write-Host "      Tunnel READY! (Chat UI also available at http://127.0.0.1:$LocalPort)" -ForegroundColor Green

    # Step 5: Launch Qwen Code harness interactively in the target workspace
    Write-Host "`n[5/5] Launching Qwen Code Harness in: $WorkDir" -ForegroundColor Cyan
    Write-Host "      (Exiting Qwen Code will automatically stop the Colab VM.)" -ForegroundColor DarkGray
    Write-Host "----------------------------------------------------------" -ForegroundColor DarkGray

    $env:OPENAI_BASE_URL = "http://127.0.0.1:$LocalPort/v1"
    $env:OPENAI_API_KEY  = "local"
    $env:OPENAI_MODEL    = "qwen4-abliterated"

    # Sync Qwen Code custom provider config so vision (modalities.image) and context size match this session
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
                    name = "Qwen 4 35B-A3B Abliterated (Colab/Local)"
                    baseUrl = "http://127.0.0.1:$LocalPort/v1"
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

    Push-Location $WorkDir
    try {
        & $qwenCmd
    } finally {
        Pop-Location
    }
} finally {
    if ($sshProc -and -not $sshProc.HasExited) {
        Write-Host "`n[CLEANUP] Closing SSH tunnel..." -ForegroundColor Yellow
        Stop-Process -Id $sshProc.Id -Force -ErrorAction SilentlyContinue
    }
    if (-not $KeepAlive) {
        Write-Host "[CLEANUP] Stopping Colab session '$SessionName' to prevent idle CU burn..." -ForegroundColor Yellow
        & $colabExe stop -s $SessionName 2>$null
        & $colabExe usage
    } else {
        Write-Host "[KEEP-ALIVE] Session '$SessionName' is STILL running. Run STOP_COLAB_QWEN4.cmd when done." -ForegroundColor Magenta
    }
}
