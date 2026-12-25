"""
Resumable, exFAT-safe (symlink-free) Model Vault Downloader for Anime Creative Suite.
Downloads strictly:
  1. Uncensored Qwen 4: huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF (UD-IQ2_XXS split core + engram + mmproj)
  2. MiniMax H3 Ref2VA Only: minimax_h3_ref2va_pruned-Q2_K.gguf + qwen3vl_32b_minimax_h3-Q2_K_M.gguf
  3. MiniMax H3 VAEs, Pika H3 Flex 6-Step Ref2VA LoRA, 4-Step Ref2V Turbo LoRA, 10 official VFX embeddings
  4. RealESRGAN_x4plus_anime_6B.pth (post-DiT 1080p/2K anime linework upscaler)
"""

import argparse
import os
import shutil
import sys
import urllib.request
from pathlib import Path

os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"
os.environ["HF_HOME"] = r"F:\AnimeCreativeSuite\cache\hf_cache"

from huggingface_hub import hf_hub_download

VAULT_ROOT = Path(r"F:\AnimeCreativeSuite\models")

MANIFEST = [
    # --- Stage 1: Uncensored Qwen 4 Multimodal Director ---
    {
        "group": "qwen4",
        "repo_id": "huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF",
        "filename": "unsloth/UD-IQ2_XXS/Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf",
        "dest_dir": VAULT_ROOT / "qwen4",
        "flat_name": "Qwen4-35B-A3B-UD-IQ2_XXS-00001-of-00002.gguf",
    },
    {
        "group": "qwen4",
        "repo_id": "huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF",
        "filename": "unsloth/UD-IQ2_XXS/Qwen4-35B-A3B-UD-IQ2_XXS-00002-of-00002.gguf",
        "dest_dir": VAULT_ROOT / "qwen4",
        "flat_name": "Qwen4-35B-A3B-UD-IQ2_XXS-00002-of-00002.gguf",
    },
    {
        "group": "qwen4",
        "repo_id": "huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF",
        "filename": "unsloth/mmproj-BF16.gguf",
        "dest_dir": VAULT_ROOT / "qwen4",
        "flat_name": "mmproj-BF16.gguf",
    },
    # --- Stage 2: MiniMax H3 Ref2VA Core (Low-VRAM GGUF) ---
    {
        "group": "h3-core",
        "repo_id": "unsloth/MiniMax-H3-GGUF",
        "filename": "minimax_h3_ref2va_pruned-Q2_K.gguf",
        "dest_dir": VAULT_ROOT / "comfyui" / "diffusion_models",
        "flat_name": "minimax_h3_ref2va_pruned-Q2_K.gguf",
    },
    {
        "group": "h3-core",
        "repo_id": "unsloth/MiniMax-H3-GGUF",
        "filename": "qwen3vl_32b_minimax_h3-Q2_K_M.gguf",
        "dest_dir": VAULT_ROOT / "comfyui" / "text_encoders",
        "flat_name": "qwen3vl_32b_minimax_h3-Q2_K_M.gguf",
    },
    # --- Stage 2: VAEs & Step-Distillation LoRAs ---
    {
        "group": "h3-fast",
        "repo_id": "Comfy-Org/MiniMax-H3",
        "filename": "vae/minimax_h3_video_vae_fp16.safetensors",
        "dest_dir": VAULT_ROOT / "comfyui" / "vae",
        "flat_name": "minimax_h3_video_vae_fp16.safetensors",
    },
    {
        "group": "h3-fast",
        "repo_id": "Comfy-Org/MiniMax-H3",
        "filename": "vae/minimax_h3_audio_vae_fp32.safetensors",
        "dest_dir": VAULT_ROOT / "comfyui" / "vae",
        "flat_name": "minimax_h3_audio_vae_fp32.safetensors",
    },
    {
        "group": "h3-fast",
        "repo_id": "Comfy-Org/MiniMax-H3",
        "filename": "loras/pika_h3_flex_ref2va_v1_bf16.safetensors",
        "dest_dir": VAULT_ROOT / "comfyui" / "loras",
        "flat_name": "pika_h3_flex_ref2va_v1_bf16.safetensors",
    },
    {
        "group": "h3-fast",
        "repo_id": "Comfy-Org/MiniMax-H3",
        "filename": "loras/minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors",
        "dest_dir": VAULT_ROOT / "comfyui" / "loras",
        "flat_name": "minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors",
    },
]

# Add all 10 official zero-VRAM MiniMax H3 style/VFX embeddings
EMBEDDINGS = [
    "minimaxh3_art_is_explosion.safetensors",
    "minimaxh3_blooming_flowers.safetensors",
    "minimaxh3_bullet_time.safetensors",
    "minimaxh3_dark_magic.safetensors",
    "minimaxh3_fire_breath.safetensors",
    "minimaxh3_four_seasons.safetensors",
    "minimaxh3_kiss_camera.safetensors",
    "minimaxh3_spiral_ascent.safetensors",
    "minimaxh3_storm_magic.safetensors",
    "minimaxh3_truman_show.safetensors",
]
for emb in EMBEDDINGS:
    MANIFEST.append(
        {
            "group": "h3-fast",
            "repo_id": "Comfy-Org/MiniMax-H3",
            "filename": f"embeddings/{emb}",
            "dest_dir": VAULT_ROOT / "comfyui" / "embeddings",
            "flat_name": emb,
        }
    )

ANIME_UPSCALER_URL = "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.2.4/RealESRGAN_x4plus_anime_6B.pth"
ANIME_UPSCALER_DEST = VAULT_ROOT / "comfyui" / "upscale_models" / "RealESRGAN_x4plus_anime_6B.pth"


def download_item(item: dict) -> None:
    dest_dir: Path = item["dest_dir"]
    dest_dir.mkdir(parents=True, exist_ok=True)
    final_path = dest_dir / item["flat_name"]

    if final_path.exists() and final_path.stat().st_size > 1024:
        size_mb = final_path.stat().st_size / (1024 * 1024)
        print(f"[SKIP - EXISTS] {final_path} ({size_mb:.1f} MB)", flush=True)
        return

    print(f"[DOWNLOADING]   {item['repo_id']} :: {item['filename']} -> {final_path}", flush=True)
    stage_dir = VAULT_ROOT / "_staging"
    stage_dir.mkdir(parents=True, exist_ok=True)

    downloaded = Path(
        hf_hub_download(
            repo_id=item["repo_id"],
            filename=item["filename"],
            local_dir=str(stage_dir),
        )
    )
    shutil.move(str(downloaded), str(final_path))
    size_mb = final_path.stat().st_size / (1024 * 1024)
    print(f"[COMPLETED]     {final_path} ({size_mb:.1f} MB)", flush=True)


def download_upscaler() -> None:
    ANIME_UPSCALER_DEST.parent.mkdir(parents=True, exist_ok=True)
    if ANIME_UPSCALER_DEST.exists() and ANIME_UPSCALER_DEST.stat().st_size > 1_000_000:
        print(f"[SKIP - EXISTS] {ANIME_UPSCALER_DEST}", flush=True)
        return
    print(f"[DOWNLOADING]   RealESRGAN_x4plus_anime_6B.pth -> {ANIME_UPSCALER_DEST}", flush=True)
    urllib.request.urlretrieve(ANIME_UPSCALER_URL, str(ANIME_UPSCALER_DEST))
    print(f"[COMPLETED]     {ANIME_UPSCALER_DEST} ({ANIME_UPSCALER_DEST.stat().st_size / 1048576:.1f} MB)", flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Download Anime Creative Suite model vault to F:\\")
    parser.add_argument(
        "--group",
        choices=["all", "h3-fast", "h3-core", "qwen4", "status"],
        default="all",
        help="Subset of model files to download or inspect.",
    )
    args = parser.parse_args()

    if args.group == "status":
        for item in MANIFEST:
            p = item["dest_dir"] / item["flat_name"]
            status = f"READY ({p.stat().st_size / (1024**3):.2f} GiB)" if p.exists() else "MISSING"
            print(f"[{item['group']:7s}] {item['flat_name']:58s} : {status}")
        up_status = "READY" if ANIME_UPSCALER_DEST.exists() else "MISSING"
        print(f"[upscale] {'RealESRGAN_x4plus_anime_6B.pth':58s} : {up_status}")
        return 0

    if args.group in ("all", "h3-fast"):
        download_upscaler()

    selected = [m for m in MANIFEST if args.group == "all" or m["group"] == args.group]
    for idx, item in enumerate(selected, 1):
        print(f"\n--- [{idx}/{len(selected)}] Group={item['group']} ---", flush=True)
        download_item(item)

    print("\n=== Requested Model Downloads Complete ===", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
