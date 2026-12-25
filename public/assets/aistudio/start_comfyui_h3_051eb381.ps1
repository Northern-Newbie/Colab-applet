param(
    [int]$Port = 8188,
    [switch]$OpenBrowser
)

$ErrorActionPreference = "Stop"

# Zero-Overlap Safety Gate: Ensure llama-server (Qwen 4) is completely unloaded before booting ComfyUI
$llama = Get-Process -Name "llama-server" -ErrorAction SilentlyContinue
if ($llama) {
    Write-Host "[ZERO-OVERLAP GUARD] Unloading Qwen 4 (llama-server) before starting ComfyUI MiniMax H3..." -ForegroundColor Yellow
    Stop-Process -Name "llama-server" -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 3
}

$env:HF_HOME = "F:\AnimeCreativeSuite\cache\hf_cache"
$env:H3_CLIP_CACHE_DIR = "F:\AnimeCreativeSuite\cache\clip_cache"
$env:PYTORCH_CUDA_ALLOC_CONF = "expandable_segments:True,max_split_size_mb:256"

$py = "C:\Users\Kevin\miniconda3\envs\h3suite\python.exe"
$comfyMain = "F:\AnimeCreativeSuite\ComfyUI\main.py"
$outDir = "F:\AnimeCreativeSuite\outputs"

if (-not (Test-Path $py))        { throw "Python env not found at $py" }
if (-not (Test-Path $comfyMain)) { throw "ComfyUI not found at $comfyMain" }

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Local MiniMax H3 (ComfyUI - RTX 2070 8GB Turing sm_75)" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Web UI  : http://127.0.0.1:$Port" -ForegroundColor White
Write-Host "  Outputs : $outDir" -ForegroundColor DarkGray
Write-Host "  Cache   : $env:H3_CLIP_CACHE_DIR" -ForegroundColor DarkGray
Write-Host "  Flags   : --lowvram --force-fp16 --reserve-vram 1.2 (FP32 Audio VAE kept intact)" -ForegroundColor DarkGray
Write-Host "  Tip     : Load workflows 01-05 from ComfyUI's Workflows sidebar." -ForegroundColor DarkGray
Write-Host ""

if ($OpenBrowser) {
    Start-Job -ScriptBlock {
        param($u)
        Start-Sleep -Seconds 8
        Start-Process $u
    } -ArgumentList "http://127.0.0.1:$Port" | Out-Null
}

Push-Location "F:\AnimeCreativeSuite\ComfyUI"
try {
    & $py $comfyMain `
        --listen 127.0.0.1 `
        --port $Port `
        --lowvram `
        --force-fp16 `
        --reserve-vram 1.2 `
        --output-directory $outDir
} finally {
    Pop-Location
}
