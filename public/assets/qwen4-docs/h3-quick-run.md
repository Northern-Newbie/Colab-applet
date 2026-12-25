# MiniMax H3 Quick-Run Cheat Sheet (Do NOT Search the Disk)

All paths below are exact and verified. Run these directly — do **not** scan folders to locate ComfyUI or Python.

## Exact Paths
- **Python (ComfyUI env):** `C:\Users\Kevin\miniconda3\envs\h3suite\python.exe`
- **Orchestrator script:** `c:\Users\Kevin\Desktop\Antigravity\creative-suite\suite_orchestrator.py`
- **ComfyUI install:** `F:\AnimeCreativeSuite\ComfyUI`
- **Outputs folder:** `F:\AnimeCreativeSuite\outputs\video`
- **Models vault:** `F:\AnimeCreativeSuite\models\comfyui`
- **CLIP disk cache:** `F:\AnimeCreativeSuite\cache\clip_cache`
- **Live ComfyUI log:** `F:\AnimeCreativeSuite\cache\comfyui_last.log`

## 1. Audit a 6-Section `Ref2VA` Prompt (Instant)
```powershell
& "C:\Users\Kevin\miniconda3\envs\h3suite\python.exe" "c:\Users\Kevin\Desktop\Antigravity\creative-suite\suite_orchestrator.py" audit-prompt --file "prompt.txt" --duration 5.17 --fix
```

## 2. Run a `Ref2VA` Render (Local RTX 2070 8 GB)
```powershell
& "C:\Users\Kevin\miniconda3\envs\h3suite\python.exe" "c:\Users\Kevin\Desktop\Antigravity\creative-suite\suite_orchestrator.py" test-h3-r2v `
  --image "path\to\ref_image.png" `
  --prompt-file "path\to\prompt.txt" `
  --mode pika-flex-6step `
  --duration 5.17 `
  --megapixels 0.25
```
- **Modes:** `draft-4step` (fastest), `pika-flex-6step` (recommended), `master-20step` (slowest, TeaCache)
- **Frame rule (24 FPS):** `17k + 5` (e.g. `107`=4.46s, `124`=5.17s, `141`=5.88s, `158`=6.58s, `192`=8.00s)
- **Safe local settings (RTX 2070 8 GB):** `--megapixels 0.25` (672×384) to `0.4` (864×480). Expect ~**1.5–2 min per sampling step** (`pika-flex-6step` ≈ ~10–12 min total).
- **Important:** Do **not** pass `--fp16-vae` (breaks FP32 `MiniMaxH3AudioVAE` -> NaN audio). `suite_orchestrator.py` already configures `--lowvram --force-fp16 --reserve-vram 1.2` and `activation_reserve_gb=3.2`.

## 3. Check Running Status / VRAM
```powershell
nvidia-smi --query-gpu=memory.used,memory.total,utilization.gpu,power.draw --format=csv,noheader
Get-Content "F:\AnimeCreativeSuite\cache\comfyui_last.log" -Tail 15
```

## 4. Reference Limits (Installed `Ref2VA` Nodes)
- **Reference images (`ref_image_0..8`):** up to **9**
- **Reference videos (`ref_video_0..2`):** up to **3** (each 2–15s @ 24 fps; does **not** need to be longer than target output)
- **Paired video audio / standalone audio:** up to **3** each
- **Keyframes:** `2` in `FL2VA` (`first_frame`/`last_frame`), unlimited via `MiniMaxH3AddGuide`

## 5. Installed Models & Extensions
- **DiT:** `minimax_h3_ref2va_pruned-Q2_K.gguf`
- **Encoder:** `qwen3vl_32b_minimax_h3-Q2_K_M.gguf` (vision embedded; auto-cached via `MiniMaxH3CLIPCachedRef2VA`)
- **VAEs:** `minimax_h3_video_vae_fp16.safetensors` + `minimax_h3_audio_vae_fp32.safetensors`
- **LoRAs:** `pika_h3_flex_ref2va_v1_bf16.safetensors` (6-step), `minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors` (4-step)
- **Longer than 15s:** `ComfyUI_MiniMax_H3_Extender` + `ComfyUI-H3-Motion-Context` (`creative-suite\workflows\04_anime_long_video_extender_2k_r2v.json`)
- **Seamless loops:** `ComfyUI-MiniMaxH3-Loop` (`05_anime_seamless_loop_r2v.json`)
- **VFX Embeddings:** `embedding:minimaxh3_art_is_explosion`, `blooming_flowers`, `bullet_time`, `dark_magic`, `fire_breath`, `four_seasons`, `kiss_camera`, `spiral_ascent`, `storm_magic`, `truman_show`
