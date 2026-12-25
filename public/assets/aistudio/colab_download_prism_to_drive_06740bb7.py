"""
Downloads a MiniMax H3 PRISM fine-tune from Hugging Face onto the Colab VM
and saves it cleanly to Google Drive (/content/drive/MyDrive/MiniMax-H3/diffusion_models/).

Env vars (passed via `colab exec --env KEY=VALUE`):
  PRISM_REPO      : Hugging Face repo ID
                    (default: OliviaRossi/Minimax-h3_Singularity-x-10Eros-Max_PRISM)
  PRISM_FILENAME  : Exact file in repo
                    (default: Minimax-h3_Singularity_x_10Eros-Max_PRISM_int8.safetensors)
  PRISM_DRIVE_DIR : Destination folder in Google Drive
                    (default: /content/drive/MyDrive/MiniMax-H3/diffusion_models)
"""

import os
import shutil
import subprocess
import sys
from pathlib import Path

os.environ["HF_XET_HIGH_PERFORMANCE"] = "1"
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"

REPO_ID = os.environ.get("PRISM_REPO", "OliviaRossi/Minimax-h3_Singularity-x-10Eros-Max_PRISM")
FILENAME = os.environ.get("PRISM_FILENAME", "Minimax-h3_Singularity_x_10Eros-Max_PRISM_int8.safetensors")
DRIVE_ROOT = Path("/content/drive/MyDrive")
DEST_DIR = Path(os.environ.get("PRISM_DRIVE_DIR", str(DRIVE_ROOT / "MiniMax-H3" / "diffusion_models")))


def log(msg: str) -> None:
    print(f"[prism-dl] {msg}", flush=True)


def ensure_hf() -> None:
    try:
        import huggingface_hub  # noqa: F401
    except ImportError:
        log("Installing huggingface_hub...")
        subprocess.run([sys.executable, "-m", "pip", "install", "-q", "-U", "huggingface_hub"], check=True)


def main() -> None:
    if not DRIVE_ROOT.exists():
        raise RuntimeError(
            "Google Drive is not mounted at /content/drive/MyDrive. "
            "Run `colab drivemount -s <session> /content/drive` first."
        )

    ensure_hf()
    from huggingface_hub import HfApi, hf_hub_download

    api = HfApi()
    info = api.model_info(REPO_ID, files_metadata=True)
    target_meta = next((s for s in info.siblings if s.rfilename == FILENAME), None)
    if target_meta is None:
        available = [s.rfilename for s in info.siblings if s.rfilename.endswith(".safetensors")]
        raise FileNotFoundError(
            f"'{FILENAME}' not found in {REPO_ID}.\nAvailable .safetensors:\n  - " + "\n  - ".join(available)
        )

    expected_bytes = target_meta.size or 0
    expected_gb = expected_bytes / 1e9
    log(f"Target: {REPO_ID} / {FILENAME} ({expected_gb:.2f} GB)")

    DEST_DIR.mkdir(parents=True, exist_ok=True)
    dest_file = DEST_DIR / Path(FILENAME).name

    if dest_file.exists() and expected_bytes > 0 and dest_file.stat().st_size == expected_bytes:
        log(f"ALREADY EXISTS on Drive with exact size ({expected_gb:.2f} GB): {dest_file}")
        return

    drive_free = shutil.disk_usage(DRIVE_ROOT).free
    vm_free = shutil.disk_usage("/content").free
    log(f"Free space -> Google Drive: {drive_free / 1e9:.2f} GB | Colab VM disk: {vm_free / 1e9:.2f} GB")

    if expected_bytes > 0 and drive_free < expected_bytes * 1.05:
        raise RuntimeError(
            f"Not enough free space on Google Drive ({drive_free / 1e9:.2f} GB free, need ~{expected_gb * 1.05:.2f} GB)."
        )

    # Prefer staging on fast local VM SSD then copying to Drive FUSE to avoid stalls & .cache clutter
    use_staging = expected_bytes > 0 and vm_free > expected_bytes * 1.15
    if use_staging:
        stage_dir = Path("/content/prism_stage")
        stage_dir.mkdir(parents=True, exist_ok=True)
        log("Downloading to fast Colab VM staging disk...")
        dl_path = Path(hf_hub_download(repo_id=REPO_ID, filename=FILENAME, local_dir=str(stage_dir)))
        log(f"Copying {dl_path.name} ({dl_path.stat().st_size / 1e9:.2f} GB) -> {dest_file} ...")
        shutil.copy2(str(dl_path), str(dest_file))
        # Clean staging file to free VM disk
        dl_path.unlink(missing_ok=True)
        shutil.rmtree(stage_dir, ignore_errors=True)
    else:
        log("Downloading directly to Google Drive (VM disk smaller than file)...")
        dl_path = Path(hf_hub_download(repo_id=REPO_ID, filename=FILENAME, local_dir=str(DEST_DIR)))
        # Clean HF cache folder inside Drive so only the clean .safetensors remains
        cache_dir = DEST_DIR / ".cache"
        if cache_dir.exists():
            shutil.rmtree(cache_dir, ignore_errors=True)
        if dl_path.resolve() != dest_file.resolve():
            shutil.move(str(dl_path), str(dest_file))

    final_bytes = dest_file.stat().st_size
    if expected_bytes > 0 and final_bytes != expected_bytes:
        raise RuntimeError(f"Size mismatch after copy! Expected {expected_bytes} bytes, got {final_bytes} bytes.")

    log(f"DONE! Saved to Google Drive: {dest_file} ({final_bytes / 1e9:.2f} GB)")


if __name__ == "__main__":
    main()
