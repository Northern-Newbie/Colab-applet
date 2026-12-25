param(
    [string]$SessionName = "prism-dl",
    [string]$RepoId = "OliviaRossi/Minimax-h3_Singularity-x-10Eros-Max_PRISM",
    [string]$Filename = "Minimax-h3_Singularity_x_10Eros-Max_PRISM_int8.safetensors",
    [string]$DriveDir = "/content/drive/MyDrive/MiniMax-H3/diffusion_models",
    [switch]$KeepAlive
)

$ErrorActionPreference = "Stop"

$colabExe = "C:\Users\Kevin\miniconda3\Scripts\colab.exe"
$dlScript = Join-Path $PSScriptRoot "colab_download_prism_to_drive.py"

if (-not (Test-Path $colabExe)) { throw "colab.exe not found at $colabExe" }
if (-not (Test-Path $dlScript)) { throw "Download script not found at $dlScript" }

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " MiniMax H3 PRISM -> Google Drive Downloader (Colab CPU)" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Repo : $RepoId" -ForegroundColor DarkGray
Write-Host "  File : $Filename" -ForegroundColor DarkGray
Write-Host "  Dest : $DriveDir" -ForegroundColor DarkGray
Write-Host ""
Write-Host "[1/4] Checking Colab compute-unit balance..." -ForegroundColor Yellow
& $colabExe usage

# Use a cheap CPU-only session (no GPU needed just to download HF -> Google Drive!)
$sessionsOut = (& $colabExe sessions 2>&1 | Out-String)
$createdByUs = $false
if ($sessionsOut -notmatch [regex]::Escape($SessionName)) {
    Write-Host "`n[2/4] Starting CPU-only Colab session '$SessionName'..." -ForegroundColor Yellow
    & $colabExe new -s $SessionName
    if ($LASTEXITCODE -ne 0) { throw "Failed to create Colab session '$SessionName'." }
    $createdByUs = $true
} else {
    Write-Host "`n[2/4] Reusing active Colab session '$SessionName'." -ForegroundColor Green
}

try {
    Write-Host "`n[3/4] Mounting Google Drive at /content/drive ..." -ForegroundColor Yellow
    Write-Host "      (If prompted, complete Google Drive authorization in your browser.)" -ForegroundColor DarkGray
    & $colabExe drivemount -s $SessionName /content/drive
    if ($LASTEXITCODE -ne 0) { throw "Google Drive mount failed." }

    Write-Host "`n[4/4] Downloading PRISM fine-tune from Hugging Face to Google Drive..." -ForegroundColor Yellow
    & $colabExe exec -s $SessionName -f $dlScript --timeout 0 `
        --env "PRISM_REPO=$RepoId" `
        --env "PRISM_FILENAME=$Filename" `
        --env "PRISM_DRIVE_DIR=$DriveDir"
    if ($LASTEXITCODE -ne 0) { throw "PRISM download failed." }
} finally {
    if ($createdByUs -and -not $KeepAlive) {
        Write-Host "`n[CLEANUP] Stopping CPU Colab session '$SessionName'..." -ForegroundColor Yellow
        & $colabExe stop -s $SessionName 2>$null
        & $colabExe usage
    } elseif ($KeepAlive) {
        Write-Host "`n[KEEP-ALIVE] Session '$SessionName' left running." -ForegroundColor Magenta
    }
}
