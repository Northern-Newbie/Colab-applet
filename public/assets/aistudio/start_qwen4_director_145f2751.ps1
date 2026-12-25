param(
    [int]$Port = 8088,
    [int]$ContextSize = 8192,
    [int]$Threads = 14,
    [string]$Reasoning = "off"
)

$ErrorActionPreference = "Stop"

# Zero-Overlap Safety Gate: Refuse to start Qwen 4 if ComfyUI is actively holding GPU memory
$comfy = Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -match "ComfyUI" }
if ($comfy) {
    Write-Host "[ZERO-OVERLAP GUARD] ComfyUI is currently running (PID $($comfy.ProcessId)). Stopping ComfyUI first so 8GB VRAM / 16GB RAM do not collide..." -ForegroundColor Yellow
    foreach ($p in $comfy) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 3
}

$llamaServer = "F:\AnimeCreativeSuite\llama-cpp\llama-server.exe"
$modelPath   = "F:\AnimeCreativeSuite\models\qwen4\Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf"
$mmprojPath  = "F:\AnimeCreativeSuite\models\qwen4\mmproj-BF16.gguf"

if (-not (Test-Path $llamaServer)) { throw "llama-server.exe not found at $llamaServer" }
if (-not (Test-Path $modelPath))   { throw "Qwen 4 model not found at $modelPath (run download_models.py --group qwen4)" }

Write-Host "Starting Uncensored Qwen 4 (Huihui-Qwen4-35B-A3B-abliterated UD-IQ2_XXS) on http://127.0.0.1:$Port ..." -ForegroundColor Cyan
Write-Host "  - 20B engram table : Lazy-mapped on SSD (-ot per_layer_token_embd=CPU)" -ForegroundColor DarkGray
Write-Host "  - Routed MoE FFNs  : Offloaded to System RAM (-ot .ffn_.*_exps.=CPU)" -ForegroundColor DarkGray
Write-Host "  - Shared Attn+Vis  : Offloaded to RTX 2070 8GB VRAM (-ngl 99)" -ForegroundColor DarkGray

$argsList = @(
    "--model", $modelPath,
    "--load-mode", "mmap",
    "--lazy-mode", "on",
    "-ot", "per_layer_token_embd=CPU,.ffn_.*_exps.=CPU",
    "-ngl", "99",
    "-np", "1",
    "-c", "$ContextSize",
    "--cache-type-k", "q8_0",
    "--cache-type-v", "q8_0",
    "--reasoning", "$Reasoning",
    "--no-reasoning-preserve",
    "--threads", "$Threads",
    "--host", "127.0.0.1",
    "--port", "$Port"
)
if (Test-Path $mmprojPath) {
    $argsList += @("--mmproj", $mmprojPath)
}

& $llamaServer @argsList
