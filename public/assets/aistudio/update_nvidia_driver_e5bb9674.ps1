param(
    [switch]$UpgradePyTorchCu130
)

$ErrorActionPreference = "Stop"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " NVIDIA Driver Checker & Guided Updater (RTX 2070)" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Read current GPU & driver version
$gpuInfo = (& nvidia-smi --query-gpu=name,driver_version --format=csv,noheader 2>$null)
if (-not $gpuInfo) {
    throw "nvidia-smi not found or GPU unavailable."
}
Write-Host "[CURRENT] $gpuInfo" -ForegroundColor White

$curDriver = ($gpuInfo -split ",")[-1].Trim()
$majorVer = 0
if ($curDriver -match '^(\d+)\.') { $majorVer = [int]$matches[1] }

# 2. Check if NVIDIA App or GeForce Experience is installed
$nvApp = "C:\Program Files\NVIDIA Corporation\NVIDIA App\CEF\NVIDIA App.exe"
$gfe   = "C:\Program Files\NVIDIA Corporation\NVIDIA GeForce Experience\NVIDIA GeForce Experience.exe"

if (Test-Path $nvApp) {
    Write-Host "[OK] NVIDIA App found. Launching it so you can install the latest WHQL driver..." -ForegroundColor Green
    Start-Process $nvApp
    exit 0
}
if (Test-Path $gfe) {
    Write-Host "[OK] GeForce Experience found. Launching it so you can install the latest WHQL driver..." -ForegroundColor Green
    Start-Process $gfe
    exit 0
}

# 3. Check if a downloaded NVIDIA driver installer already sits in Downloads\
$downloadsDir = Join-Path $env:USERPROFILE "Downloads"
$latestExe = Get-ChildItem -Path $downloadsDir -Filter "*-desktop-win10-win11-64bit-international*.exe" -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1

if ($latestExe) {
    Write-Host "[FOUND] Local installer in Downloads: $($latestExe.Name)" -ForegroundColor Green
    $ans = Read-Host "Run this installer now? (Y/N)"
    if ($ans -match '^[Yy]$') {
        Start-Process -FilePath $latestExe.FullName -Verb RunAs
        Write-Host "Installer launched. Reboot your PC when it finishes." -ForegroundColor Yellow
        exit 0
    }
}

# 4. Otherwise open official NVIDIA Driver download page with exact RTX 2070 selections
Write-Host ""
Write-Host "NVIDIA App / GeForce Experience is not installed, and NVIDIA's legacy" -ForegroundColor Yellow
Write-Host "auto-lookup API is unavailable. Opening the official NVIDIA portal..." -ForegroundColor Yellow
Write-Host ""
Write-Host "  Select these exact options on the page:" -ForegroundColor White
Write-Host "    - Product Type   : GeForce" -ForegroundColor DarkGray
Write-Host "    - Product Series : GeForce RTX 20 Series" -ForegroundColor DarkGray
Write-Host "    - Product        : GeForce RTX 2070" -ForegroundColor DarkGray
Write-Host "    - OS             : Windows 10 64-bit" -ForegroundColor DarkGray
Write-Host "    - Download Type  : Game Ready Driver (GRD)  [or Studio Driver (SD)]" -ForegroundColor DarkGray
Write-Host ""
Write-Host "  Download the .exe into your Downloads folder, then run this script again" -ForegroundColor Cyan
Write-Host "  to launch it as Administrator automatically." -ForegroundColor Cyan
Write-Host ""
Start-Process "https://www.nvidia.com/Download/index.aspx"

# 5. Optional PyTorch cu130 note / upgrade once driver >= 580 (CUDA 13.0 capable)
if ($UpgradePyTorchCu130) {
    if ($majorVer -lt 580) {
        Write-Host "[SKIP] Current driver is $curDriver (need CUDA 13.0+ driver before switching PyTorch to cu130)." -ForegroundColor Yellow
    } else {
        Write-Host "[UPGRADE] Upgrading h3suite PyTorch to cu130..." -ForegroundColor Cyan
        & "C:\Users\Kevin\miniconda3\envs\h3suite\python.exe" -m pip install --upgrade torch torchvision torchaudio --index-url https://download.pytorch.org/whl/cu130
    }
} else {
    Write-Host "Tip: After updating your driver and rebooting, you can optionally upgrade" -ForegroundColor DarkGray
    Write-Host "     ComfyUI's PyTorch from cu126 to cu130 by running:" -ForegroundColor DarkGray
    Write-Host "     powershell -ExecutionPolicy Bypass -File `"$PSCommandPath`" -UpgradePyTorchCu130" -ForegroundColor DarkGray
}
