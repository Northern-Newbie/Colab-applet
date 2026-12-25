"""
Colab GPU bootstrap script for ComfyUI + MiniMax H3 PRISM (Ref2VA).
Uses the PRISM fine-tune stored on Google Drive (/content/drive/MyDrive/MiniMax-H3/diffusion_models/)
and caches companion Ref2VA files (text encoder + VAEs) on Google Drive so future boots are fast.

Env vars (optional, passed via `colab exec --env KEY=VALUE`):
  H3_DRIVE_ROOT    : Base folder on Drive (default: /content/drive/MyDrive/MiniMax-H3)
  H3_PRISM_FILE    : Specific .safetensors filename in diffusion_models/ (auto-detects if empty)
  H3_PORT          : ComfyUI port (default: 8188)
  H3_TEXT_ENCODER  : Text encoder filename from Comfy-Org/MiniMax-H3
                     (default: qwen3vl_32b_minimax_h3_int8_convrot.safetensors)
"""

import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

os.environ["HF_XET_HIGH_PERFORMANCE"] = "1"
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"

DRIVE_BASE = Path(os.environ.get("H3_DRIVE_ROOT", "/content/drive/MyDrive/MiniMax-H3"))
PRISM_OVERRIDE = os.environ.get("H3_PRISM_FILE", "").strip()
PORT = int(os.environ.get("H3_PORT", "8188"))
TEXT_ENCODER_FILE = os.environ.get("H3_TEXT_ENCODER", "qwen3vl_32b_minimax_h3_int8_convrot.safetensors")

COMFY_DIR = Path("/content/ComfyUI")
LOG_PATH = Path("/content/comfyui_prism.log")

COMPANIONS = [
    ("Comfy-Org/MiniMax-H3", f"text_encoders/{TEXT_ENCODER_FILE}", "text_encoders", TEXT_ENCODER_FILE),
    ("Comfy-Org/MiniMax-H3", "vae/minimax_h3_video_vae_fp16.safetensors", "vae", "minimax_h3_video_vae_fp16.safetensors"),
    ("Comfy-Org/MiniMax-H3", "vae/minimax_h3_audio_vae_fp32.safetensors", "vae", "minimax_h3_audio_vae_fp32.safetensors"),
]


def log(msg: str) -> None:
    print(f"[h3-prism] {msg}", flush=True)


def run(cmd: list[str], cwd: str | None = None) -> None:
    subprocess.run(cmd, cwd=cwd, check=True)


def is_comfy_healthy() -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/system_stats", timeout=3) as resp:
            return "system" in json.loads(resp.read().decode("utf-8"))
    except Exception:
        return False


def ensure_drive_and_prism() -> Path:
    if not Path("/content/drive/MyDrive").exists():
        raise RuntimeError("Google Drive is not mounted at /content/drive/MyDrive.")

    diff_dir = DRIVE_BASE / "diffusion_models"
    diff_dir.mkdir(parents=True, exist_ok=True)
    for sub in ("text_encoders", "vae", "loras", "outputs"):
        (DRIVE_BASE / sub).mkdir(parents=True, exist_ok=True)

    if PRISM_OVERRIDE:
        p = diff_dir / PRISM_OVERRIDE
        if not p.exists():
            raise FileNotFoundError(f"Requested PRISM model not found on Drive: {p}")
        return p

    models = sorted(diff_dir.glob("*.safetensors"))
    if not models:
        raise FileNotFoundError(
            f"No .safetensors model found in {diff_dir}. "
            "Run DOWNLOAD_PRISM_TO_GDRIVE.cmd first."
        )
    # Prefer PRISM int8 if multiple exist
    preferred = next((m for m in models if "prism" in m.name.lower()), models[0])
    return preferred


def ensure_comfyui() -> None:
    if not COMFY_DIR.exists():
        log("Cloning latest ComfyUI...")
        run(["git", "clone", "--depth", "1", "https://github.com/Comfy-Org/ComfyUI.git", str(COMFY_DIR)])
    log("Installing ComfyUI requirements...")
    run([sys.executable, "-m", "pip", "install", "-q", "-r", str(COMFY_DIR / "requirements.txt")])
    run([sys.executable, "-m", "pip", "install", "-q", "-U", "huggingface_hub"])

    # Useful lightweight QoL nodes
    nodes_dir = COMFY_DIR / "custom_nodes"
    for name, url in [
        ("ComfyUI-VideoHelperSuite", "https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite.git"),
        ("ComfyUI-KJNodes", "https://github.com/kijai/ComfyUI-KJNodes.git"),
    ]:
        dest = nodes_dir / name
        if not dest.exists():
            log(f"Installing custom node: {name}...")
            run(["git", "clone", "--depth", "1", url, str(dest)])
            req = dest / "requirements.txt"
            if req.exists():
                run([sys.executable, "-m", "pip", "install", "-q", "-r", str(req)])

    # Point ComfyUI directly to Google Drive model folders
    yaml_path = COMFY_DIR / "extra_model_paths.yaml"
    yaml_path.write_text(
        f"""colab_gdrive_h3:
    base_path: {DRIVE_BASE}
    is_default: true
    diffusion_models: diffusion_models/
    unet: diffusion_models/
    text_encoders: text_encoders/
    clip: text_encoders/
    vae: vae/
    loras: loras/
""",
        encoding="utf-8",
    )


def ensure_companions() -> None:
    from huggingface_hub import HfApi, hf_hub_download

    api = HfApi()
    for repo_id, repo_file, subfolder, flat_name in COMPANIONS:
        dest_dir = DRIVE_BASE / subfolder
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / flat_name
        if dest.exists() and dest.stat().st_size > 10_000_000:
            log(f"Cached on Drive: {subfolder}/{flat_name} ({dest.stat().st_size / 1e9:.2f} GB)")
            continue

        info = api.model_info(repo_id, files_metadata=True)
        meta = next((s for s in info.siblings if s.rfilename == repo_file), None)
        expected = meta.size if meta else 0
        vm_free = shutil.disk_usage("/content").free

        log(f"Downloading {repo_file} ({expected / 1e9:.2f} GB)...")
        if expected > 0 and vm_free > expected * 1.15:
            stage = Path("/content/h3_stage")
            stage.mkdir(parents=True, exist_ok=True)
            dl = Path(hf_hub_download(repo_id=repo_id, filename=repo_file, local_dir=str(stage)))
            log(f"Caching to Drive -> {dest}")
            shutil.copy2(str(dl), str(dest))
            dl.unlink(missing_ok=True)
            shutil.rmtree(stage, ignore_errors=True)
        else:
            dl = Path(hf_hub_download(repo_id=repo_id, filename=repo_file, local_dir=str(dest_dir)))
            if dl.resolve() != dest.resolve():
                shutil.move(str(dl), str(dest))
            cache_dir = dest_dir / ".cache"
            if cache_dir.exists():
                shutil.rmtree(cache_dir, ignore_errors=True)


def main() -> None:
    if is_comfy_healthy():
        log(f"ComfyUI is already healthy on 127.0.0.1:{PORT}!")
        return

    prism_path = ensure_drive_and_prism()
    log(f"Using PRISM fine-tune: {prism_path.name} ({prism_path.stat().st_size / 1e9:.2f} GB)")
    run(["nvidia-smi", "--query-gpu=name,memory.total,memory.free", "--format=csv,noheader"])

    ensure_comfyui()
    ensure_companions()

    out_dir = DRIVE_BASE / "outputs"
    out_dir.mkdir(parents=True, exist_ok=True)

    cmd = [
        sys.executable,
        str(COMFY_DIR / "main.py"),
        "--listen", "127.0.0.1",
        "--port", str(PORT),
        "--lowvram",
        "--reserve-vram", "1.0",
        "--output-directory", str(out_dir),
    ]
    log(f"Launching ComfyUI (output -> {out_dir})...")
    log_fp = open(LOG_PATH, "w", encoding="utf-8")
    proc = subprocess.Popen(cmd, cwd=str(COMFY_DIR), stdout=log_fp, stderr=subprocess.STDOUT, start_new_session=True)

    deadline = time.time() + 300
    while time.time() < deadline:
        if proc.poll() is not None:
            log_fp.flush()
            tail = LOG_PATH.read_text(errors="replace")[-2500:]
            raise RuntimeError(f"ComfyUI exited prematurely (code {proc.returncode}):\n{tail}")
        if is_comfy_healthy():
            log(f"READY! ComfyUI listening on http://127.0.0.1:{PORT}")
            log(f"PRISM_MODEL={prism_path.name}")
            log(f"TEXT_ENCODER={TEXT_ENCODER_FILE}")
            return
        time.sleep(2.0)

    raise TimeoutError(f"ComfyUI did not become healthy within 300s. Check {LOG_PATH}.")


if __name__ == "__main__":
    main()
