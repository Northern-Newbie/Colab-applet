param(
    [string]$SessionName = "h3-prism",
    [ValidateSet("L4", "A100", "G4", "H100")]
    [string]$Gpu = "L4",
    [string]$PrismFile = "",
    [int]$LocalPort = 8188,
    [int]$RemotePort = 8188,
    [switch]$HighMem,
    [switch]$KeepAlive
)

$ErrorActionPreference = "Stop"

$colabExe    = "C:\Users\Kevin\miniconda3\Scripts\colab.exe"
$setupScript = Join-Path $PSScriptRoot "colab_h3_prism_setup.py"
$sshKey      = Join-Path $env:USERPROFILE ".ssh\id_ed25519"

if (-not (Test-Path $colabExe))    { throw "colab.exe not found at $colabExe" }
if (-not (Test-Path $setupScript)) { throw "Setup script not found at $setupScript" }

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " MiniMax H3 PRISM (Google Colab $Gpu) - ComfyUI Tunnel" -ForegroundColor Cyan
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
    # Step 3: Mount Google Drive
    Write-Host "`n[3/5] Mounting Google Drive at /content/drive ..." -ForegroundColor Yellow
    & $colabExe drivemount -s $SessionName /content/drive
    if ($LASTEXITCODE -ne 0) { throw "Google Drive mount failed." }

    # Step 4: Bootstrap ComfyUI + PRISM + Ref2VA companions
    Write-Host "`n[4/5] Starting ComfyUI + MiniMax H3 PRISM on Colab..." -ForegroundColor Yellow
    $execArgs = @(
        "exec", "-s", $SessionName,
        "-f", $setupScript,
        "--timeout", "0",
        "--env", "H3_PORT=$RemotePort"
    )
    if ($PrismFile) {
        $execArgs += @("--env", "H3_PRISM_FILE=$PrismFile")
    }
    & $colabExe @execArgs
    if ($LASTEXITCODE -ne 0) { throw "Colab H3 PRISM bootstrap failed." }

    # Step 5: Open encrypted SSH port-forward to local ComfyUI URL
    Write-Host "`n[5/5] Opening SSH tunnel (http://127.0.0.1:$LocalPort -> Colab:$RemotePort)..." -ForegroundColor Yellow
    $colabFwd = ($colabExe -replace '\\', '/')
    $sshLog = Join-Path $env:TEMP "colab_h3_prism_ssh.log"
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
    $statsUrl = "http://127.0.0.1:$LocalPort/system_stats"
    $healthy = $false
    for ($i = 0; $i -lt 30; $i++) {
        if ($sshProc.HasExited) {
            $errDetail = if (Test-Path $sshLog) { Get-Content $sshLog -Raw -ErrorAction SilentlyContinue } else { "" }
            throw "SSH tunnel exited unexpectedly (code $($sshProc.ExitCode)).`n$errDetail"
        }
        try {
            $resp = Invoke-RestMethod -Uri $statsUrl -TimeoutSec 2
            if ($resp.system) {
                $healthy = $true
                break
            }
        } catch {
            # Wait for handshake
        }
        Start-Sleep -Seconds 1
    }
    if (-not $healthy) {
        $errDetail = if (Test-Path $sshLog) { Get-Content $sshLog -Raw -ErrorAction SilentlyContinue } else { "" }
        throw "ComfyUI tunnel did not respond at $statsUrl within 30s.`n$errDetail"
    }

    Write-Host ""
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host " READY! MiniMax H3 PRISM ComfyUI is live:" -ForegroundColor Green
    Write-Host "   Web UI  : http://127.0.0.1:$LocalPort" -ForegroundColor White
    Write-Host "   Outputs : Google Drive -> MyDrive/MiniMax-H3/outputs/" -ForegroundColor White
    Write-Host "   CLI API : python scripts\colab_h3_prism_render.py --prompt-file <txt> --image <img1>" -ForegroundColor White
    Write-Host "   Press Ctrl+C to disconnect & auto-stop the Colab VM." -ForegroundColor DarkGray
    Write-Host "==========================================================" -ForegroundColor Green

    while (-not $sshProc.HasExited) {
        Start-Sleep -Seconds 5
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
        Write-Host "[KEEP-ALIVE] Session '$SessionName' is STILL running." -ForegroundColor Magenta
    }
}
