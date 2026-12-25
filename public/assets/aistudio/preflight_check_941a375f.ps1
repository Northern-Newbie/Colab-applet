param(
    [switch]$CloseHeavyApps
)

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Anime Creative Suite - Hardware & Pre-Flight Health Check" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. OS & RAM
$os = Get-CimInstance Win32_OperatingSystem
$totalRamGB = [math]::Round($os.TotalVisibleMemorySize / 1MB, 2)
$freeRamGB  = [math]::Round($os.FreePhysicalMemory / 1MB, 2)
Write-Host ("[RAM]      Total: {0} GB | Free Physical: {1} GB" -f $totalRamGB, $freeRamGB) -ForegroundColor $(if ($freeRamGB -ge 8.5) { "Green" } else { "Yellow" })

# 2. Pagefile
$regPf = (Get-ItemProperty "HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Memory Management" -Name PagingFiles -ErrorAction SilentlyContinue).PagingFiles
$pfUsage = Get-CimInstance Win32_PageFileUsage -ErrorAction SilentlyContinue
$allocMB = if ($pfUsage) { ($pfUsage | Measure-Object -Property AllocatedBaseSize -Sum).Sum } else { 0 }
Write-Host ("[PAGEFILE] Active Allocated: {0} MB | Configured Registry: {1}" -f $allocMB, ($regPf -join ", ")) -ForegroundColor $(if (($regPf -join " ") -match "32768") { "Green" } else { "Yellow" })

# 3. Drives C: & F:
foreach ($drv in @("C", "F")) {
    $d = Get-PSDrive -Name $drv -ErrorAction SilentlyContinue
    if ($d) {
        $freeGB = [math]::Round($d.Free / 1GB, 2)
        Write-Host ("[DISK {0}:]  Free Space: {1} GB" -f $drv, $freeGB) -ForegroundColor $(if (($drv -eq "C" -and $freeGB -ge 40) -or ($drv -eq "F" -and $freeGB -ge 80)) { "Green" } else { "Red" })
    } else {
        Write-Host ("[DISK {0}:]  NOT MOUNTED!" -f $drv) -ForegroundColor Red
    }
}

# 4. GPU & VRAM
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
    $gpuLine = & nvidia-smi --query-gpu=name,driver_version,memory.used,memory.total,temperature.gpu --format=csv,noheader,nounits
    Write-Host ("[GPU]      {0} (Name, Driver, Used MiB, Total MiB, Temp C)" -f $gpuLine.Trim()) -ForegroundColor Green
} else {
    Write-Host "[GPU]      nvidia-smi NOT FOUND!" -ForegroundColor Red
}

# 5. FFmpeg & ffprobe
$ffm = Get-Command ffmpeg -ErrorAction SilentlyContinue
$ffp = Get-Command ffprobe -ErrorAction SilentlyContinue
Write-Host ("[FFMPEG]   ffmpeg={0} | ffprobe={1}" -f ([bool]$ffm), ([bool]$ffp)) -ForegroundColor $(if ($ffm -and $ffp) { "Green" } else { "Red" })

# 6. Background Memory Hogs
$hogNames = @("steam", "steamwebhelper", "BlueStacksServices", "HD-Player", "Discord", "msedge")
$foundHogs = Get-Process -Name $hogNames -ErrorAction SilentlyContinue
if ($foundHogs) {
    $hogRamMB = [math]::Round((($foundHogs | Measure-Object -Property WorkingSet64 -Sum).Sum) / 1MB, 0)
    $uniqueNames = ($foundHogs | Select-Object -ExpandProperty ProcessName -Unique) -join ", "
    Write-Host ("[HOGS]     Active background apps using ~{0} MB RAM + GPU contexts: {1}" -f $hogRamMB, $uniqueNames) -ForegroundColor Yellow
    if ($CloseHeavyApps) {
        foreach ($n in @("steam", "BlueStacksServices", "HD-Player")) {
            Stop-Process -Name $n -Force -ErrorAction SilentlyContinue
        }
        Write-Host "[HOGS]     Closed Steam / BlueStacks background processes." -ForegroundColor Green
    } else {
        Write-Host "           Tip: Run with -CloseHeavyApps before starting heavy Ref2VA renders." -ForegroundColor DarkGray
    }
} else {
    Write-Host "[HOGS]     Clean! No heavy background gaming/emulator processes detected." -ForegroundColor Green
}

# 7. Active AI Engines (Zero-Overlap Enforcement Check)
$llamaProc = Get-Process -Name "llama-server" -ErrorAction SilentlyContinue
$comfyProc = Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match "ComfyUI" }
if ($llamaProc -and $comfyProc) {
    Write-Host "[OVERLAP!] WARNING: Both llama-server AND ComfyUI are running concurrently! Stop one immediately to prevent 16GB RAM / 8GB VRAM OOM!" -ForegroundColor Red
} else {
    Write-Host ("[ENGINES]  llama-server running: {0} | ComfyUI running: {1}" -f ([bool]$llamaProc), ([bool]$comfyProc)) -ForegroundColor Green
}
