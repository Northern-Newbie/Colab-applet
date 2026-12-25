import type { NotebookConfig } from '../types/studio';
import { H3_AUDIO_NORMALIZE_NODE_PY } from './h3AudioNormalizerNode';

export const DEFAULT_NOTEBOOK_CONFIG: NotebookConfig = {
  gpuPreset: 'L4',
  enableDriveCache: true,
  driveCacheFolder: 'MiniMax-H3',
  comfyPort: 8188,
  agentPort: 8765,
  quantProfile: 'int8_pruned',
};

export function generateColabAgentPython(config: NotebookConfig): string {
  const defaultVramFlag = config.gpuPreset === 'L4' ? '--lowvram' : '--normalvram';
  const defaultReserve = config.gpuPreset === 'L4' ? '1.0' : '1.0';
  const safeDriveFolder =
    config.driveCacheFolder.replace(/[^A-Za-z0-9_\-]/g, '') || 'MiniMax-H3';
  const cacheDirExpr = config.enableDriveCache
    ? `"/content/drive/MyDrive/${safeDriveFolder}"`
    : '"/content/h3_cache"';
  const audioNodeJson = JSON.stringify(H3_AUDIO_NORMALIZE_NODE_PY);

  return `#!/usr/bin/env python3
"""
H3 Colab Studio Management Agent
Runs inside Google Colab (L4/A100) behind a Cloudflare Quick Tunnel.
- Per-session cryptographic Bearer token auth (hmac.compare_digest)
- Strict path confinement to /content/ComfyUI and /content/h3_scripts
- Parameterized subprocess calls only (shell=False, allowlisted flags/packages)
- Built-in reverse proxy (/comfy/* -> http://127.0.0.1:${config.comfyPort}/*)
"""
from __future__ import annotations

import hmac
import http.server
import importlib.util
import json
import os
import re
import secrets
import shutil
import socketserver
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

AGENT_PORT = int(os.environ.get("H3_AGENT_PORT", "${config.agentPort}"))
COMFY_PORT = int(os.environ.get("H3_COMFY_PORT", "${config.comfyPort}"))
GPU_PRESET = os.environ.get("H3_GPU_PRESET", "${config.gpuPreset}")
QUANT_PROFILE = os.environ.get("H3_QUANT_PROFILE", "${config.quantProfile}")
CACHE_DIR = Path(${cacheDirExpr})

COMFY_DIR = Path("/content/ComfyUI")
SCRIPTS_DIR = Path("/content/h3_scripts")
LOGS_DIR = Path("/content/h3_logs")
DRIVE_ROOT = Path("/content/drive/MyDrive")
SETUP_LOG = LOGS_DIR / "setup.log"
COMFY_LOG = LOGS_DIR / "comfyui.log"
TOKEN_FILE = Path("/content/.h3_session_token")

SCRIPTS_DIR.mkdir(parents=True, exist_ok=True)
LOGS_DIR.mkdir(parents=True, exist_ok=True)

SESSION_TOKEN = os.environ.get("H3_SESSION_TOKEN") or secrets.token_urlsafe(32)
TOKEN_FILE.write_text(SESSION_TOKEN, encoding="utf-8")
os.chmod(TOKEN_FILE, 0o600)

ALLOWED_ROOTS = [COMFY_DIR.resolve(), SCRIPTS_DIR.resolve()]
ALLOWED_VRAM_MODES = {"normalvram", "lowvram", "highvram"}
ALLOWED_PREVIEWS = {"none", "auto", "latent2rgb"}
ALLOWED_MODEL_CATEGORIES = {"diffusion_models", "checkpoints", "vae", "text_encoders", "loras", "upscale_models", "embeddings"}
ALLOWED_MODEL_EXTS = {".safetensors", ".gguf", ".ckpt", ".pt", ".pth", ".bin", ".sft"}
DRIVE_SKIP_DIRS = {".Trash", ".ipynb_checkpoints", ".git", "node_modules", "__pycache__"}
PIP_PKG_RE = re.compile(r"^[A-Za-z0-9_.\\-\\[\\]>=<~!]+$")
GITHUB_REPO_RE = re.compile(r"^https://github\\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+(?:\\.git)?$")

STATE = {
    "setup_state": "idle",
    "active_stage": None,
    "comfy_proc": None,
    "comfy_flags": ["${defaultVramFlag}", "--bf16-unet", "--fast", "fp8_matrix_mult", "cublas_ops", "--reserve-vram", "${defaultReserve}"],
    "download_state": "idle",
    "download_message": "",
    "stage_state": "idle",
    "stage_message": "",
    "lock": threading.Lock(),
}

H3_AUDIO_NORMALIZE_PY = ${audioNodeJson}

DOWNLOAD_BUNDLES = {
    "prism_int8": [
        (
            "OliviaRossi/Minimax-h3_Singularity-x-10Eros-Max_PRISM",
            "Minimax-h3_Singularity_x_10Eros-Max_PRISM_int8.safetensors",
            "diffusion_models",
            "Minimax-h3_Singularity_x_10Eros-Max_PRISM_int8.safetensors",
        ),
    ],
    "companions": [
        (
            "Comfy-Org/MiniMax-H3",
            "text_encoders/qwen3vl_32b_minimax_h3_int8_convrot.safetensors",
            "text_encoders",
            "qwen3vl_32b_minimax_h3_int8_convrot.safetensors",
        ),
        (
            "Comfy-Org/MiniMax-H3",
            "vae/minimax_h3_video_vae_fp16.safetensors",
            "vae",
            "minimax_h3_video_vae_fp16.safetensors",
        ),
        (
            "Comfy-Org/MiniMax-H3",
            "vae/minimax_h3_audio_vae_fp32.safetensors",
            "vae",
            "minimax_h3_audio_vae_fp32.safetensors",
        ),
    ],
    "pika_loras": [
        (
            "Comfy-Org/MiniMax-H3",
            "loras/pika_h3_flex_ref2va_v1_bf16.safetensors",
            "loras",
            "pika_h3_flex_ref2va_v1_bf16.safetensors",
        ),
        (
            "Comfy-Org/MiniMax-H3",
            "loras/minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors",
            "loras",
            "minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors",
        ),
    ],
    "vfx_embeddings": [
        (
            "Comfy-Org/MiniMax-H3",
            f"embeddings/{emb}",
            "embeddings",
            emb,
        )
        for emb in [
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
    ],
    "qwen3vl_q4_gguf": [
        (
            "unsloth/MiniMax-H3-GGUF",
            "qwen3vl_32b_minimax_h3-Q4_K_M.gguf",
            "text_encoders",
            "qwen3vl_32b_minimax_h3-Q4_K_M.gguf",
        ),
    ],
}
DOWNLOAD_BUNDLES["prism_and_companions"] = DOWNLOAD_BUNDLES["prism_int8"] + DOWNLOAD_BUNDLES["companions"]

DIRECT_URL_BUNDLES = {
    "anime_upscaler": [
        (
            "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.2.4/RealESRGAN_x4plus_anime_6B.pth",
            "upscale_models",
            "RealESRGAN_x4plus_anime_6B.pth",
            17938799,
        ),
    ],
}


def append_log(log_path: Path, message: str) -> None:
    timestamp = time.strftime("%H:%M:%S")
    with log_path.open("a", encoding="utf-8") as fh:
        fh.write(f"[{timestamp}] {message}\\n")


def resolve_confined_path(raw_path: str) -> Path:
    if not raw_path or ".." in raw_path or "\\\\" in raw_path:
        raise ValueError("Path traversal is not permitted.")
    target = Path(os.path.realpath(raw_path))
    for root in ALLOWED_ROOTS:
        root_str = str(root) + os.sep
        if str(target).startswith(root_str) or target == root:
            return target
    raise ValueError("Path must reside inside /content/ComfyUI or /content/h3_scripts.")


def query_gpu_stats() -> dict:
    try:
        out = subprocess.check_output(
            [
                "nvidia-smi",
                "--query-gpu=name,memory.used,memory.total,compute_cap",
                "--format=csv,noheader,nounits",
            ],
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=5,
        ).strip()
        first = out.splitlines()[0]
        name, used, total, cap = [p.strip() for p in first.split(",")]
        major = int(cap.split(".")[0]) if "." in cap else 0
        return {
            "gpuName": name,
            "vramUsedMb": int(float(used)),
            "vramTotalMb": int(float(total)),
            "bf16Supported": major >= 8,
        }
    except Exception:
        return {
            "gpuName": "No NVIDIA GPU detected",
            "vramUsedMb": 0,
            "vramTotalMb": 0,
            "bf16Supported": False,
        }


def query_system_stats() -> dict:
    ram_total_gb, ram_used_gb = 0.0, 0.0
    try:
        meminfo = {}
        with open("/proc/meminfo", "r", encoding="utf-8") as fh:
            for line in fh:
                parts = line.split(":")
                if len(parts) == 2:
                    meminfo[parts[0].strip()] = int(parts[1].strip().split()[0])
        total_kb = meminfo.get("MemTotal", 0)
        avail_kb = meminfo.get("MemAvailable", 0)
        ram_total_gb = round(total_kb / (1024 * 1024), 1)
        ram_used_gb = round((total_kb - avail_kb) / (1024 * 1024), 1)
    except Exception:
        pass

    try:
        disk_free_gb = round(shutil.disk_usage("/content").free / (1024 ** 3), 1)
    except Exception:
        disk_free_gb = round(shutil.disk_usage("/").free / (1024 ** 3), 1)
    return {
        "ramUsedGb": ram_used_gb,
        "ramTotalGb": ram_total_gb,
        "diskFreeGb": disk_free_gb,
    }


def is_comfy_running() -> bool:
    proc = STATE["comfy_proc"]
    if proc is not None and proc.poll() is None:
        return True
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{COMFY_PORT}/system_stats", timeout=2) as resp:
            return resp.status == 200
    except Exception:
        return False


def is_sage_attention_installed() -> bool:
    try:
        return importlib.util.find_spec("sageattention") is not None
    except Exception:
        return False


def is_fbcache_installed() -> bool:
    return (COMFY_DIR / "custom_nodes" / "Comfy-WaveSpeed").is_dir()


def is_audio_normalizer_installed() -> bool:
    return (COMFY_DIR / "custom_nodes" / "ComfyUI-H3StudioPost" / "__init__.py").is_file()


def ensure_h3_audio_normalizer_node() -> None:
    node_dir = COMFY_DIR / "custom_nodes" / "ComfyUI-H3StudioPost"
    node_dir.mkdir(parents=True, exist_ok=True)
    (node_dir / "__init__.py").write_text(H3_AUDIO_NORMALIZE_PY, encoding="utf-8")


def check_weights_on_local_ssd() -> bool:
    models_root = COMFY_DIR / "models"
    if not models_root.exists():
        return False
    local_core_count = 0
    for sub in ["diffusion_models", "text_encoders", "vae"]:
        d = models_root / sub
        if not d.exists():
            continue
        for f in d.iterdir():
            if f.name.startswith("put_") or f.name.startswith("."):
                continue
            if f.is_symlink():
                return False
            if f.is_file() and f.suffix.lower() in ALLOWED_MODEL_EXTS:
                local_core_count += 1
    return local_core_count >= 2


def list_installed_items() -> tuple[list[str], list[str]]:
    nodes_dir = COMFY_DIR / "custom_nodes"
    nodes = []
    if nodes_dir.exists():
        nodes = sorted([p.name for p in nodes_dir.iterdir() if p.is_dir() and not p.name.startswith(".")])
    models = set()
    for base in [COMFY_DIR / "models", CACHE_DIR]:
        if not base.exists():
            continue
        for sub in ["diffusion_models", "checkpoints", "unet", "vae", "text_encoders", "loras", "upscale_models", "embeddings"]:
            d = base / sub
            if d.exists():
                for f in d.iterdir():
                    if (f.is_file() or f.is_symlink()) and not f.name.startswith("put_") and not f.name.startswith("."):
                        models.add(f"{sub}/{f.name}")
    return nodes, sorted(models)


def resolve_drive_model_path(raw_path: str) -> Path:
    if not raw_path or ".." in raw_path or "\\\\" in raw_path or "\\x00" in raw_path:
        raise ValueError("Invalid Google Drive path.")
    drive_real = Path(os.path.realpath(str(DRIVE_ROOT)))
    target = Path(os.path.realpath(raw_path))
    if not str(target).startswith(str(drive_real) + os.sep):
        raise ValueError("Model source must reside inside /content/drive/MyDrive.")
    if not target.is_file():
        raise ValueError("Model source file not found in Google Drive.")
    if target.suffix.lower() not in ALLOWED_MODEL_EXTS:
        raise ValueError("Unsupported model file extension.")
    return target


def classify_drive_model(path_str: str) -> str:
    lower = path_str.lower()
    if "/embeddings/" in lower or "minimaxh3_" in lower:
        return "embeddings"
    if "/upscale_models/" in lower or "esrgan" in lower or "upscale" in lower:
        return "upscale_models"
    if "/loras/" in lower or "lora" in lower or "turbo" in lower or "lightx2v" in lower:
        return "loras"
    if "/vae/" in lower or "vae" in lower:
        return "vae"
    if "/text_encoders/" in lower or "qwen" in lower or "t5" in lower or "clip" in lower or "encoder" in lower:
        return "text_encoders"
    if "/checkpoints/" in lower:
        return "checkpoints"
    return "diffusion_models"


def find_existing_link(filename: str) -> str | None:
    for sub in ["diffusion_models", "checkpoints", "vae", "text_encoders", "loras", "upscale_models", "embeddings"]:
        candidate = COMFY_DIR / "models" / sub / filename
        if candidate.is_symlink() or candidate.exists():
            return f"{sub}/{filename}"
    return None


def scan_drive_models(query: str = "") -> dict:
    if not DRIVE_ROOT.exists():
        return {"driveMounted": False, "root": str(DRIVE_ROOT), "models": []}

    q = query.strip().lower()
    priority_terms = ("prism", "eromax", "singularity", "minimax", "h3")
    results = []
    max_depth = 6
    root_depth = len(DRIVE_ROOT.parts)

    for dirpath, dirnames, filenames in os.walk(str(DRIVE_ROOT), followlinks=False):
        current = Path(dirpath)
        depth = len(current.parts) - root_depth
        dirnames[:] = [
            d for d in dirnames
            if d not in DRIVE_SKIP_DIRS and not d.startswith(".")
        ]
        if depth >= max_depth:
            dirnames[:] = []

        for fname in filenames:
            ext = Path(fname).suffix.lower()
            if ext not in ALLOWED_MODEL_EXTS:
                continue
            full_path = current / fname
            try:
                stat = full_path.stat()
            except OSError:
                continue
            size_mb = round(stat.st_size / (1024 * 1024), 1)
            # Skip tiny non-safetensors/gguf .bin/.pt metadata files under 5 MB
            if ext in {".bin", ".pt", ".pth"} and size_mb < 5.0:
                continue
            rel = str(full_path.relative_to(DRIVE_ROOT))
            if q and q not in rel.lower() and q not in fname.lower():
                continue
            existing = find_existing_link(fname)
            results.append(
                {
                    "path": str(full_path),
                    "relativePath": rel,
                    "name": fname,
                    "sizeMb": size_mb,
                    "suggestedCategory": classify_drive_model(rel),
                    "linked": existing is not None,
                    "linkedTarget": existing,
                }
            )
            if len(results) >= 200:
                break
        if len(results) >= 200:
            break

    def sort_key(item: dict) -> tuple[int, float, str]:
        hay = (item["relativePath"] + " " + item["name"]).lower()
        hits = sum(1 for term in priority_terms if term in hay)
        return (-hits, -item["sizeMb"], item["name"].lower())

    results.sort(key=sort_key)
    return {"driveMounted": True, "root": str(DRIVE_ROOT), "models": results}


def link_drive_models(items: list[dict]) -> dict:
    linked = []
    errors = []
    for item in items:
        raw_path = str(item.get("sourcePath", "")).strip()
        category = str(item.get("category", "diffusion_models")).strip()
        if category not in ALLOWED_MODEL_CATEGORIES:
            errors.append(f"Disallowed model category: {category}")
            continue
        try:
            src = resolve_drive_model_path(raw_path)
            dest_dir = COMFY_DIR / "models" / category
            dest_dir.mkdir(parents=True, exist_ok=True)
            dest = dest_dir / src.name
            if dest.is_symlink() or dest.exists():
                if dest.is_symlink():
                    dest.unlink()
                else:
                    linked.append({"sourcePath": str(src), "targetPath": f"{category}/{src.name}", "category": category})
                    continue
            os.symlink(src, dest)
            append_log(SETUP_LOG, f"Linked Google Drive weight -> /content/ComfyUI/models/{category}/{src.name}")
            linked.append({"sourcePath": str(src), "targetPath": f"{category}/{src.name}", "category": category})
        except Exception as exc:
            errors.append(f"{raw_path}: {exc}")
    _, models = list_installed_items()
    return {"linked": linked, "errors": errors, "installedModels": models}


def write_extra_model_paths() -> None:
    if not COMFY_DIR.exists():
        return
    yaml_path = COMFY_DIR / "extra_model_paths.yaml"
    # Keep is_default: false so local NVMe SSD copies in /content/ComfyUI/models always take priority over Drive FUSE
    yaml_path.write_text(
        f"""colab_gdrive_h3:
    base_path: {CACHE_DIR}
    is_default: false
    diffusion_models: diffusion_models/
    unet: diffusion_models/
    text_encoders: text_encoders/
    clip: text_encoders/
    vae: vae/
    loras: loras/
    upscale_models: upscale_models/
    embeddings: embeddings/
""",
        encoding="utf-8",
    )


def download_direct_bundle_sync(bundle_id: str) -> None:
    entries = DIRECT_URL_BUNDLES.get(bundle_id)
    if not entries:
        raise ValueError(f"Unknown direct download bundle: {bundle_id}")
    if str(CACHE_DIR).startswith("/content/drive/") and not DRIVE_ROOT.exists():
        raise RuntimeError("Google Drive is not mounted at /content/drive/MyDrive. Run Cell 1 first.")
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    total = len(entries)
    for idx, (url, subfolder, flat_name, expected_bytes) in enumerate(entries, start=1):
        dest_dir = CACHE_DIR / subfolder
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest_file = dest_dir / flat_name
        if dest_file.exists() and expected_bytes > 0 and dest_file.stat().st_size == expected_bytes:
            msg = f"[{idx}/{total}] Already cached: {subfolder}/{flat_name}"
            STATE["download_message"] = msg
            append_log(SETUP_LOG, msg)
        else:
            msg = f"[{idx}/{total}] Downloading {flat_name} ({expected_bytes / 1e6:.1f} MB)..."
            STATE["download_message"] = msg
            append_log(SETUP_LOG, msg)
            tmp_file = Path("/tmp") / f"h3_dl_{flat_name}"
            req = urllib.request.Request(url, headers={"User-Agent": "H3ColabStudio/1.3"})
            with urllib.request.urlopen(req, timeout=120) as resp, tmp_file.open("wb") as out:
                shutil.copyfileobj(resp, out)
            shutil.copy2(str(tmp_file), str(dest_file))
            tmp_file.unlink(missing_ok=True)
            append_log(SETUP_LOG, f"[{idx}/{total}] Saved {flat_name} -> {dest_file}")

        if COMFY_DIR.exists():
            target_dir = COMFY_DIR / "models" / subfolder
            target_dir.mkdir(parents=True, exist_ok=True)
            local_path = target_dir / flat_name
            if local_path.is_symlink():
                local_path.unlink()
            if not local_path.exists():
                shutil.copy2(str(dest_file), str(local_path))

    write_extra_model_paths()


def download_hf_bundle_sync(bundle_id: str) -> None:
    if bundle_id in DIRECT_URL_BUNDLES:
        download_direct_bundle_sync(bundle_id)
        return

    entries = DOWNLOAD_BUNDLES.get(bundle_id)
    if not entries:
        raise ValueError(f"Unknown download bundle: {bundle_id}")

    os.environ["HF_XET_HIGH_PERFORMANCE"] = "1"
    os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"

    try:
        from huggingface_hub import HfApi, hf_hub_download
    except ImportError:
        append_log(SETUP_LOG, "Installing huggingface_hub for PRISM & Ref2VA companion download...")
        rc = run_logged_cmd(["pip", "install", "-q", "-U", "huggingface_hub"])
        if rc != 0:
            raise RuntimeError("Failed installing huggingface_hub.")
        from huggingface_hub import HfApi, hf_hub_download

    if str(CACHE_DIR).startswith("/content/drive/") and not DRIVE_ROOT.exists():
        raise RuntimeError("Google Drive is not mounted at /content/drive/MyDrive. Run Cell 1 first.")

    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    api = HfApi()
    total = len(entries)

    for idx, (repo_id, repo_file, subfolder, flat_name) in enumerate(entries, start=1):
        dest_dir = CACHE_DIR / subfolder
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest_file = dest_dir / flat_name

        info = api.model_info(repo_id, files_metadata=True)
        meta = next((s for s in info.siblings if s.rfilename == repo_file), None)
        if meta is None:
            raise FileNotFoundError(f"'{repo_file}' not found in Hugging Face repo '{repo_id}'.")

        expected_bytes = meta.size or 0
        expected_gb = expected_bytes / 1e9

        if dest_file.exists() and expected_bytes > 0 and dest_file.stat().st_size == expected_bytes:
            msg = f"[{idx}/{total}] Already cached ({expected_gb:.2f} GB): {subfolder}/{flat_name}"
            STATE["download_message"] = msg
            append_log(SETUP_LOG, msg)
        else:
            drive_free = shutil.disk_usage(str(CACHE_DIR)).free
            vm_free = shutil.disk_usage("/content").free
            if expected_bytes > 0 and drive_free < expected_bytes * 1.05:
                raise RuntimeError(
                    f"Insufficient free space at {CACHE_DIR} ({drive_free / 1e9:.2f} GB free, need ~{expected_gb * 1.05:.2f} GB)."
                )

            msg = f"[{idx}/{total}] Downloading {flat_name} ({expected_gb:.2f} GB) from {repo_id}..."
            STATE["download_message"] = msg
            append_log(SETUP_LOG, msg)

            use_staging = expected_bytes > 0 and vm_free > expected_bytes * 1.15
            if use_staging:
                stage_dir = Path("/content/h3_hf_stage")
                stage_dir.mkdir(parents=True, exist_ok=True)
                dl_path = Path(hf_hub_download(repo_id=repo_id, filename=repo_file, local_dir=str(stage_dir)))
                STATE["download_message"] = f"[{idx}/{total}] Copying {flat_name} to Google Drive..."
                append_log(SETUP_LOG, f"Copying staged {dl_path.name} -> {dest_file}")
                shutil.copy2(str(dl_path), str(dest_file))
                dl_path.unlink(missing_ok=True)
                shutil.rmtree(stage_dir, ignore_errors=True)
            else:
                dl_path = Path(hf_hub_download(repo_id=repo_id, filename=repo_file, local_dir=str(dest_dir)))
                if dl_path.resolve() != dest_file.resolve():
                    shutil.move(str(dl_path), str(dest_file))
                hf_cache = dest_dir / ".cache"
                if hf_cache.exists():
                    shutil.rmtree(hf_cache, ignore_errors=True)

            final_bytes = dest_file.stat().st_size
            if expected_bytes > 0 and final_bytes != expected_bytes:
                raise RuntimeError(f"Size mismatch for {flat_name}: expected {expected_bytes}, got {final_bytes}")
            append_log(SETUP_LOG, f"[{idx}/{total}] Verified & saved ({final_bytes / 1e9:.2f} GB): {dest_file}")

        # Symlink into ComfyUI/models if ComfyUI exists and no local copy is already staged
        if COMFY_DIR.exists():
            target_dir = COMFY_DIR / "models" / subfolder
            target_dir.mkdir(parents=True, exist_ok=True)
            link_path = target_dir / flat_name
            if link_path.is_symlink():
                link_path.unlink()
            if not link_path.exists():
                os.symlink(dest_file, link_path)

    write_extra_model_paths()


def start_hf_download_async(bundle_id: str) -> None:
    if bundle_id not in DOWNLOAD_BUNDLES and bundle_id not in DIRECT_URL_BUNDLES:
        raise ValueError(f"Disallowed download bundle: {bundle_id}")
    with STATE["lock"]:
        if STATE["download_state"] == "running":
            return
        STATE["download_state"] = "running"
        STATE["download_message"] = f"Starting download bundle: {bundle_id}..."

    def worker() -> None:
        try:
            download_hf_bundle_sync(bundle_id)
            STATE["download_state"] = "completed"
            STATE["download_message"] = f"Completed download bundle '{bundle_id}' into {CACHE_DIR}."
            append_log(SETUP_LOG, STATE["download_message"])
        except Exception as exc:
            STATE["download_state"] = "error"
            STATE["download_message"] = f"Download error: {exc}"
            append_log(SETUP_LOG, f"ERROR downloading bundle {bundle_id}: {exc}")

    threading.Thread(target=worker, daemon=True).start()


def stage_weights_to_local_ssd_async() -> None:
    with STATE["lock"]:
        if STATE["stage_state"] == "running":
            return
        STATE["stage_state"] = "running"
        STATE["stage_message"] = "Scanning cached Drive weights for local NVMe SSD staging..."

    def worker() -> None:
        try:
            if not COMFY_DIR.exists():
                raise RuntimeError("ComfyUI directory not found at /content/ComfyUI. Run Stage 02 first.")
            candidates: list[tuple[Path, Path]] = []
            seen_targets: set[Path] = set()
            subfolders = ["diffusion_models", "text_encoders", "vae", "loras", "upscale_models", "embeddings"]

            # Gather symlinks currently in /content/ComfyUI/models and cached weights in CACHE_DIR
            for sub in subfolders:
                local_dir = COMFY_DIR / "models" / sub
                if local_dir.exists():
                    for item in local_dir.iterdir():
                        if item.is_symlink():
                            real_src = Path(os.path.realpath(str(item)))
                            if real_src.is_file() and real_src.suffix.lower() in ALLOWED_MODEL_EXTS:
                                candidates.append((real_src, item))
                                seen_targets.add(item)
                cache_sub = CACHE_DIR / sub
                if cache_sub.exists():
                    for src in cache_sub.iterdir():
                        if src.is_file() and src.suffix.lower() in ALLOWED_MODEL_EXTS and not src.name.startswith("."):
                            dest = COMFY_DIR / "models" / sub / src.name
                            if dest not in seen_targets:
                                candidates.append((src, dest))
                                seen_targets.add(dest)

            if not candidates:
                raise RuntimeError(f"No model weights found in {CACHE_DIR} or /content/ComfyUI/models to stage.")

            # Calculate required bytes for items not yet copied locally
            needed_bytes = 0
            to_copy: list[tuple[Path, Path, int]] = []
            for src, dest in candidates:
                src_size = src.stat().st_size
                if not dest.is_symlink() and dest.is_file() and dest.stat().st_size == src_size:
                    continue
                needed_bytes += src_size
                to_copy.append((src, dest, src_size))

            free_bytes = shutil.disk_usage("/content").free
            if needed_bytes > 0 and free_bytes < needed_bytes + 4 * (1024 ** 3):
                raise RuntimeError(
                    f"Not enough local NVMe space on /content ({free_bytes / 1e9:.1f} GB free, need ~{(needed_bytes + 4e9) / 1e9:.1f} GB)."
                )

            total = len(to_copy)
            if total == 0:
                write_extra_model_paths()
                STATE["stage_state"] = "completed"
                STATE["stage_message"] = "All active weights are already staged on local /content NVMe SSD."
                append_log(SETUP_LOG, STATE["stage_message"])
                return

            append_log(SETUP_LOG, f"Staging {total} weight file(s) ({needed_bytes / 1e9:.2f} GB) from Drive to local /content NVMe SSD...")
            for idx, (src, dest, src_size) in enumerate(to_copy, start=1):
                dest.parent.mkdir(parents=True, exist_ok=True)
                msg = f"[{idx}/{total}] Copying {src.name} ({src_size / 1e9:.2f} GB) to local NVMe SSD..."
                STATE["stage_message"] = msg
                append_log(SETUP_LOG, msg)
                tmp_dest = dest.with_suffix(dest.suffix + ".staging")
                shutil.copy2(str(src), str(tmp_dest))
                if tmp_dest.stat().st_size != src_size:
                    tmp_dest.unlink(missing_ok=True)
                    raise RuntimeError(f"Staged size mismatch for {src.name}")
                if dest.is_symlink() or dest.exists():
                    dest.unlink()
                tmp_dest.rename(dest)

            write_extra_model_paths()
            STATE["stage_state"] = "completed"
            STATE["stage_message"] = f"Staged {total} weight(s) ({needed_bytes / 1e9:.1f} GB) to local NVMe SSD. Restart ComfyUI to enable fast_disk loading."
            append_log(SETUP_LOG, STATE["stage_message"])
        except Exception as exc:
            STATE["stage_state"] = "error"
            STATE["stage_message"] = f"SSD staging error: {exc}"
            append_log(SETUP_LOG, f"ERROR staging weights to local SSD: {exc}")

    threading.Thread(target=worker, daemon=True).start()


def run_logged_cmd(cmd: list[str], cwd: Path | None = None) -> int:
    append_log(SETUP_LOG, "$ " + " ".join(cmd))
    proc = subprocess.Popen(
        cmd,
        cwd=str(cwd) if cwd else None,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        shell=False,
    )
    assert proc.stdout is not None
    for line in proc.stdout:
        append_log(SETUP_LOG, line.rstrip())
    return proc.wait()


def start_comfy_process(flags: list[str]) -> None:
    stop_comfy_process()
    main_py = COMFY_DIR / "main.py"
    if not main_py.exists():
        raise FileNotFoundError("ComfyUI main.py not found. Run setup first.")
    out_dir = CACHE_DIR / "outputs"
    out_dir.mkdir(parents=True, exist_ok=True)
    write_extra_model_paths()
    cmd = [
        "python3",
        str(main_py),
        "--listen",
        "127.0.0.1",
        "--port",
        str(COMFY_PORT),
        "--output-directory",
        str(out_dir),
        *flags,
    ]
    append_log(COMFY_LOG, "Launching ComfyUI: " + " ".join(cmd))
    log_fh = COMFY_LOG.open("a", encoding="utf-8")
    STATE["comfy_flags"] = flags
    STATE["comfy_proc"] = subprocess.Popen(
        cmd,
        cwd=str(COMFY_DIR),
        stdout=log_fh,
        stderr=subprocess.STDOUT,
        shell=False,
    )


def stop_comfy_process() -> None:
    proc = STATE["comfy_proc"]
    if proc is not None and proc.poll() is None:
        append_log(COMFY_LOG, "Stopping ComfyUI process...")
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
    STATE["comfy_proc"] = None


def run_setup_pipeline(target_stage: str | None = None) -> None:
    with STATE["lock"]:
        if STATE["setup_state"] == "running":
            return
        STATE["setup_state"] = "running"

    def worker() -> None:
        try:
            stages = ["env", "comfyui", "nodes", "weights", "config", "smoke"]
            run_list = [target_stage] if target_stage in stages else stages

            for stage in run_list:
                STATE["active_stage"] = stage
                append_log(SETUP_LOG, f"=== Starting stage: {stage} ===")

                if stage == "env":
                    gpu = query_gpu_stats()
                    append_log(SETUP_LOG, f"GPU: {gpu['gpuName']} ({gpu['vramTotalMb']} MB VRAM, BF16={gpu['bf16Supported']})")
                    if not gpu["bf16Supported"]:
                        append_log(SETUP_LOG, "WARNING: GPU does not report native BF16 support. Recommend L4 or A100 runtime.")
                    CACHE_DIR.mkdir(parents=True, exist_ok=True)

                elif stage == "comfyui":
                    if not COMFY_DIR.exists():
                        rc = run_logged_cmd(["git", "clone", "--depth", "1", "https://github.com/Comfy-Org/ComfyUI.git", str(COMFY_DIR)])
                        if rc != 0:
                            raise RuntimeError("Failed to clone ComfyUI.")
                    rc = run_logged_cmd(["pip", "install", "-q", "-r", str(COMFY_DIR / "requirements.txt")])
                    if rc != 0:
                        raise RuntimeError("Failed installing ComfyUI Python dependencies.")
                    write_extra_model_paths()

                elif stage == "nodes":
                    nodes_dir = COMFY_DIR / "custom_nodes"
                    nodes_dir.mkdir(parents=True, exist_ok=True)
                    for node_name, node_url in [
                        ("ComfyUI-VideoHelperSuite", "https://github.com/Kosinkadink/ComfyUI-VideoHelperSuite.git"),
                        ("ComfyUI-KJNodes", "https://github.com/kijai/ComfyUI-KJNodes.git"),
                        ("Comfy-WaveSpeed", "https://github.com/chengzeyi/Comfy-WaveSpeed.git"),
                        ("ComfyUI-GGUF", "https://github.com/city96/ComfyUI-GGUF.git"),
                    ]:
                        dest = nodes_dir / node_name
                        if not dest.exists():
                            run_logged_cmd(["git", "clone", "--depth", "1", node_url, str(dest)])
                        if (dest / "requirements.txt").exists():
                            run_logged_cmd(["pip", "install", "-q", "-r", str(dest / "requirements.txt")])
                    ensure_h3_audio_normalizer_node()
                    append_log(SETUP_LOG, "Installed ComfyUI-H3StudioPost (H3AudioNormalize -1 dBFS loudness limiter).")
                    run_logged_cmd(["pip", "install", "-q", "-U", "huggingface_hub", "av", "safetensors"])
                    append_log(SETUP_LOG, "Installing SageAttention for sm_89 Ada Lovelace acceleration (best-effort)...")
                    rc_sage = run_logged_cmd(["pip", "install", "-q", "sageattention"])
                    if rc_sage != 0:
                        append_log(SETUP_LOG, "Note: sageattention wheel was not available; continuing with PyTorch SDPA.")

                elif stage == "weights":
                    append_log(SETUP_LOG, f"Ensuring PRISM & Ref2VA companions in {CACHE_DIR}...")
                    write_extra_model_paths()
                    download_hf_bundle_sync("prism_and_companions")
                    # Also auto-link any other H3 / Prism / Eromax / Singularity weights found anywhere in Drive
                    linked_count = 0
                    if DRIVE_ROOT.exists():
                        scan = scan_drive_models()
                        auto_items = []
                        for m in scan["models"]:
                            hay = (m["relativePath"] + " " + m["name"]).lower()
                            if not m["linked"] and any(k in hay for k in ("minimax", "h3", "prism", "eromax", "singularity", "qwen3")):
                                auto_items.append({"sourcePath": m["path"], "category": m["suggestedCategory"]})
                        if auto_items:
                            res = link_drive_models(auto_items)
                            linked_count += len(res["linked"])
                    append_log(SETUP_LOG, f"PRISM + Ref2VA weights ready in {CACHE_DIR} ({linked_count} extra Drive weights linked).")

                elif stage == "config":
                    append_log(SETUP_LOG, "Verifying native BF16 + --fast launch flags (Video VAE runs native FP16/BF16, Audio VAE stays FP32).")
                    flags = list(STATE["comfy_flags"])
                    if "--force-fp16" in flags:
                        flags.remove("--force-fp16")
                    STATE["comfy_flags"] = flags

                elif stage == "smoke":
                    start_comfy_process(STATE["comfy_flags"])
                    ready = False
                    for _ in range(45):
                        if is_comfy_running():
                            ready = True
                            break
                        time.sleep(2)
                    if not ready:
                        raise RuntimeError("ComfyUI did not respond on port " + str(COMFY_PORT))
                    append_log(SETUP_LOG, "ComfyUI API is healthy and ready on port " + str(COMFY_PORT))

            STATE["setup_state"] = "completed"
            STATE["active_stage"] = None
            append_log(SETUP_LOG, "=== Setup completed successfully ===")
        except Exception as exc:
            STATE["setup_state"] = "error"
            append_log(SETUP_LOG, f"ERROR in stage {STATE['active_stage']}: {exc}")

    threading.Thread(target=worker, daemon=True).start()


class AgentHandler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:
        return

    def _send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _check_auth(self) -> bool:
        auth = self.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            self._send_json(401, {"error": "Missing bearer token"})
            return False
        token = auth[7:].strip()
        if not hmac.compare_digest(token, SESSION_TOKEN):
            self._send_json(403, {"error": "Invalid session token"})
            return False
        return True

    def _read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(min(length, 25 * 1024 * 1024))
        return json.loads(raw.decode("utf-8"))

    def _proxy_comfy(self, method: str) -> None:
        parsed = urllib.parse.urlsplit(self.path)
        comfy_subpath = parsed.path[len("/comfy"):] or "/"
        target_url = f"http://127.0.0.1:{COMFY_PORT}{comfy_subpath}"
        if parsed.query:
            target_url += "?" + parsed.query

        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length) if length > 0 else None
        fwd_headers = {}
        if self.headers.get("Content-Type"):
            fwd_headers["Content-Type"] = self.headers["Content-Type"]

        req = urllib.request.Request(target_url, data=body, headers=fwd_headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                data = resp.read()
                self.send_response(resp.status)
                ctype = resp.headers.get("Content-Type", "application/octet-stream")
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        except urllib.error.HTTPError as err:
            err_body = err.read()
            self.send_response(err.code)
            self.send_header("Content-Type", err.headers.get("Content-Type", "application/json"))
            self.send_header("Content-Length", str(len(err_body)))
            self.end_headers()
            self.wfile.write(err_body)
        except Exception as exc:
            self._send_json(502, {"error": f"ComfyUI unreachable on port {COMFY_PORT}: {exc}"})

    def do_GET(self) -> None:
        if not self._check_auth():
            return
        parsed = urllib.parse.urlsplit(self.path)
        if parsed.path.startswith("/comfy/"):
            self._proxy_comfy("GET")
            return

        if parsed.path == "/agent/health":
            gpu = query_gpu_stats()
            sys_stats = query_system_stats()
            nodes, models = list_installed_items()
            self._send_json(
                200,
                {
                    **gpu,
                    **sys_stats,
                    "comfyRunning": is_comfy_running(),
                    "comfyPort": COMFY_PORT,
                    "comfyFlags": STATE["comfy_flags"],
                    "setupState": STATE["setup_state"],
                    "activeStageId": STATE["active_stage"],
                    "driveMounted": Path("/content/drive/MyDrive").exists(),
                    "installedNodes": nodes,
                    "installedModels": models,
                    "agentVersion": "1.3.2",
                    "downloadState": STATE["download_state"],
                    "downloadMessage": STATE["download_message"],
                    "weightsOnLocalSsd": check_weights_on_local_ssd(),
                    "stageState": STATE["stage_state"],
                    "stageMessage": STATE["stage_message"],
                    "sageAttentionInstalled": is_sage_attention_installed(),
                    "fbCacheInstalled": is_fbcache_installed(),
                    "audioNormalizerInstalled": is_audio_normalizer_installed(),
                },
            )
            return

        if parsed.path == "/agent/drive/scan":
            qs = urllib.parse.parse_qs(parsed.query)
            query = qs.get("q", [""])[0]
            try:
                self._send_json(200, scan_drive_models(query))
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
            return

        if parsed.path == "/agent/logs":
            qs = urllib.parse.parse_qs(parsed.query)
            target = qs.get("target", ["comfyui"])[0]
            max_lines = min(int(qs.get("lines", ["200"])[0]), 1000)
            log_path = SETUP_LOG if target == "setup" else COMFY_LOG
            lines = []
            if log_path.exists():
                lines = log_path.read_text(encoding="utf-8", errors="replace").splitlines()[-max_lines:]
            self._send_json(200, {"target": target, "lines": lines})
            return

        if parsed.path == "/agent/files/read":
            qs = urllib.parse.parse_qs(parsed.query)
            raw_path = qs.get("path", [""])[0]
            try:
                p = resolve_confined_path(raw_path)
                if not p.is_file():
                    self._send_json(404, {"error": "File not found"})
                    return
                content = p.read_text(encoding="utf-8", errors="replace")[:200000]
                self._send_json(200, {"path": str(p), "content": content})
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return

        self._send_json(404, {"error": "Unknown agent route"})

    def do_POST(self) -> None:
        if not self._check_auth():
            return
        parsed = urllib.parse.urlsplit(self.path)
        if parsed.path.startswith("/comfy/"):
            self._proxy_comfy("POST")
            return

        try:
            body = self._read_json_body()
        except Exception:
            self._send_json(400, {"error": "Invalid JSON body"})
            return

        if parsed.path == "/agent/setup":
            stage = body.get("stage")
            run_setup_pipeline(stage if isinstance(stage, str) else None)
            self._send_json(202, {"status": "started", "stage": stage or "all"})
            return

        if parsed.path == "/agent/comfy/restart":
            vram_mode = str(body.get("vramMode", "lowvram"))
            if vram_mode not in ALLOWED_VRAM_MODES:
                self._send_json(400, {"error": "Disallowed VRAM mode"})
                return
            preview = str(body.get("previewMethod", "auto"))
            if preview not in ALLOWED_PREVIEWS:
                self._send_json(400, {"error": "Disallowed preview method"})
                return
            flags = [f"--{vram_mode}", "--preview-method", preview]
            if body.get("bf16Unet", True):
                flags.append("--bf16-unet")
            if body.get("fp32Vae", False):
                flags.append("--fp32-vae")
            if body.get("fastMode", True):
                flags.append("--fast")
                if body.get("fastFp8Matmul", True):
                    flags.extend(["fp8_matrix_mult", "cublas_ops"])
            if body.get("useSageAttention", False):
                flags.append("--use-sage-attention")
            reserve = float(body.get("reserveVramGb", 1.0))
            if 0.0 <= reserve <= 16.0:
                flags.extend(["--reserve-vram", f"{reserve:.1f}"])
            try:
                start_comfy_process(flags)
                self._send_json(200, {"status": "restarting", "flags": flags})
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
            return

        if parsed.path == "/agent/comfy/stop":
            stop_comfy_process()
            self._send_json(200, {"status": "stopped"})
            return

        if parsed.path == "/agent/files/patch":
            raw_path = str(body.get("path", ""))
            rollback = bool(body.get("rollback", False))
            try:
                target = resolve_confined_path(raw_path)
                bak = Path(str(target) + ".h3bak")
                if rollback:
                    if not bak.exists():
                        self._send_json(404, {"error": "No backup file found for rollback"})
                        return
                    shutil.copy2(bak, target)
                    append_log(SETUP_LOG, f"Rolled back {target} from {bak}")
                    self._send_json(200, {"status": "rolled_back", "path": str(target)})
                    return

                new_content = body.get("content")
                if not isinstance(new_content, str):
                    self._send_json(400, {"error": "Missing string content"})
                    return
                if target.exists():
                    shutil.copy2(target, bak)
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(new_content, encoding="utf-8")
                append_log(SETUP_LOG, f"Patched {target} (backup saved to {bak.name})")
                self._send_json(200, {"status": "patched", "path": str(target), "backup": str(bak)})
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return

        if parsed.path == "/agent/pip":
            pkg = str(body.get("packageName", "")).strip()
            repo = str(body.get("repoUrl", "")).strip()
            if pkg:
                if not PIP_PKG_RE.match(pkg):
                    self._send_json(400, {"error": "Invalid package specifier"})
                    return
                rc = run_logged_cmd(["pip", "install", "-q", "-U", pkg])
                self._send_json(200 if rc == 0 else 500, {"status": "ok" if rc == 0 else "failed", "exitCode": rc})
                return
            if repo:
                if not GITHUB_REPO_RE.match(repo):
                    self._send_json(400, {"error": "Only HTTPS github.com repository URLs are allowed"})
                    return
                repo_name = repo.rstrip("/").split("/")[-1].removesuffix(".git")
                dest = resolve_confined_path(f"/content/ComfyUI/custom_nodes/{repo_name}")
                rc = run_logged_cmd(["git", "clone", "--depth", "1", repo, str(dest)])
                self._send_json(200 if rc == 0 else 500, {"status": "ok" if rc == 0 else "failed", "exitCode": rc})
                return
            self._send_json(400, {"error": "Provide packageName or repoUrl"})
            return

        if parsed.path == "/agent/drive/link":
            items = body.get("items")
            if not isinstance(items, list) or not items:
                self._send_json(400, {"error": "Provide a non-empty items array to link."})
                return
            try:
                result = link_drive_models(items[:100])
                self._send_json(200, result)
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return

        if parsed.path == "/agent/drive/download":
            bundle_id = str(body.get("bundleId", "")).strip()
            if bundle_id not in DOWNLOAD_BUNDLES and bundle_id not in DIRECT_URL_BUNDLES:
                self._send_json(400, {"error": f"Unknown download bundle: {bundle_id}"})
                return
            try:
                start_hf_download_async(bundle_id)
                self._send_json(202, {"status": "started", "bundleId": bundle_id})
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return

        if parsed.path == "/agent/drive/stage_ssd":
            try:
                stage_weights_to_local_ssd_async()
                self._send_json(202, {"status": "started", "message": STATE["stage_message"]})
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})
            return

        self._send_json(404, {"error": "Unknown agent route"})


class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    append_log(SETUP_LOG, f"H3 Colab Agent booting on 127.0.0.1:{AGENT_PORT} (Preset: {GPU_PRESET})")
    print("============================================================", flush=True)
    print(f"H3 COLAB SESSION TOKEN: {SESSION_TOKEN}", flush=True)
    print("============================================================", flush=True)
    server = ThreadedHTTPServer(("127.0.0.1", AGENT_PORT), AgentHandler)
    server.serve_forever()
`;
}

export function generateBootstrapDriveCell(config: NotebookConfig): string {
  return config.enableDriveCache
    ? `from google.colab import drive\ndrive.mount('/content/drive')\nprint("Google Drive mounted for MiniMax H3 weight cache.")`
    : `print("Drive cache disabled — using ephemeral /content/h3_cache storage.")`;
}

export function generateBootstrapCell1(config: NotebookConfig): string {
  const agentPy = generateColabAgentPython(config);
  return `%%writefile /content/colab_h3_agent.py\n${agentPy}`;
}

export function generateBootstrapCell2(config: NotebookConfig): string {
  return `from __future__ import annotations

import os
import re
import shutil
import signal
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

os.environ["PYTHONUNBUFFERED"] = "1"
os.environ["H3_GPU_PRESET"] = "${config.gpuPreset}"
os.environ["H3_QUANT_PROFILE"] = "${config.quantProfile}"
os.environ["H3_COMFY_PORT"] = "${config.comfyPort}"
os.environ["H3_AGENT_PORT"] = "${config.agentPort}"

AGENT_PORT = ${config.agentPort}
AGENT_SCRIPT = Path("/content/colab_h3_agent.py")
AGENT_LOG = Path("/content/h3_agent_stdout.log")
AGENT_PID_FILE = Path("/content/.h3_agent.pid")
TOKEN_FILE = Path("/content/.h3_session_token")
CLOUDFLARED_BIN = (
    Path("/usr/local/bin/cloudflared")
    if os.access("/usr/local/bin", os.W_OK)
    else Path("/content/cloudflared")
)
CLOUDFLARED_LOG = Path("/content/h3_cloudflared.log")
CLOUDFLARED_PID_FILE = Path("/content/.h3_cloudflared.pid")


def stop_previous(pid_file: Path, match_pattern: str) -> None:
    if pid_file.exists():
        try:
            old_pid = int(pid_file.read_text(encoding="utf-8").strip())
            os.kill(old_pid, signal.SIGTERM)
            time.sleep(0.5)
        except Exception:
            pass
        pid_file.unlink(missing_ok=True)
    try:
        subprocess.run(
            ["pkill", "-f", match_pattern],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=False,
        )
    except FileNotFoundError:
        pass


def ensure_cloudflared() -> Path:
    if CLOUDFLARED_BIN.exists() and CLOUDFLARED_BIN.stat().st_size > 1_000_000:
        os.chmod(CLOUDFLARED_BIN, 0o755)
        return CLOUDFLARED_BIN

    print("Downloading cloudflared binary...", flush=True)
    url = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"
    tmp_path = Path("/tmp/cloudflared.download")
    tmp_path.unlink(missing_ok=True)

    try:
        req = urllib.request.Request(url, headers={"User-Agent": "H3ColabStudio/1.0"})
        with urllib.request.urlopen(req, timeout=60) as resp, tmp_path.open("wb") as out:
            shutil.copyfileobj(resp, out)
    except Exception:
        rc = subprocess.run(["curl", "-fsSL", url, "-o", str(tmp_path)], check=False).returncode
        if rc != 0:
            raise RuntimeError("Failed to download cloudflared from GitHub releases.")

    if not tmp_path.exists() or tmp_path.stat().st_size < 1_000_000:
        raise RuntimeError("Downloaded cloudflared binary appears incomplete.")

    os.chmod(tmp_path, 0o755)
    shutil.move(str(tmp_path), str(CLOUDFLARED_BIN))
    return CLOUDFLARED_BIN


def start_tunnel(binary: Path, protocol: str | None = None) -> tuple[subprocess.Popen, str | None]:
    CLOUDFLARED_LOG.write_text("", encoding="utf-8")
    cmd = [str(binary), "tunnel", "--no-autoupdate", "--url", f"http://127.0.0.1:{AGENT_PORT}"]
    if protocol:
        cmd.extend(["--protocol", protocol])

    log_fh = CLOUDFLARED_LOG.open("wb")
    try:
        proc = subprocess.Popen(
            cmd,
            stdin=subprocess.DEVNULL,
            stdout=log_fh,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
    finally:
        log_fh.close()
    CLOUDFLARED_PID_FILE.write_text(str(proc.pid), encoding="utf-8")

    url_re = re.compile(r"https://[a-zA-Z0-9-]+\\.trycloudflare\\.com")
    for _ in range(40):
        if proc.poll() is not None:
            break
        text = CLOUDFLARED_LOG.read_text(encoding="utf-8", errors="replace")
        for match in url_re.finditer(text):
            candidate = match.group(0)
            if not candidate.startswith("https://api.") and not candidate.startswith("https://www."):
                return proc, candidate
        time.sleep(0.5)
    return proc, None


if not AGENT_SCRIPT.exists():
    raise FileNotFoundError(
        "Missing /content/colab_h3_agent.py — run the 'Write Agent' cell above first."
    )

# 1. Stop any leftover agent or tunnel processes from an earlier run
stop_previous(CLOUDFLARED_PID_FILE, "cloudflared tunnel")
stop_previous(AGENT_PID_FILE, "colab_h3_agent.py")
time.sleep(0.5)
TOKEN_FILE.unlink(missing_ok=True)

# 2. Launch H3 Colab Management Agent in the background
print(f"Starting H3 Colab Agent on 127.0.0.1:{AGENT_PORT}...", flush=True)
agent_log_fh = AGENT_LOG.open("wb")
try:
    agent_proc = subprocess.Popen(
        [sys.executable, str(AGENT_SCRIPT)],
        stdin=subprocess.DEVNULL,
        stdout=agent_log_fh,
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
finally:
    agent_log_fh.close()
AGENT_PID_FILE.write_text(str(agent_proc.pid), encoding="utf-8")

# 3. Wait for session token and verify local agent health endpoint
session_token = ""
agent_healthy = False
for _ in range(30):
    if agent_proc.poll() is not None:
        log_output = AGENT_LOG.read_text(encoding="utf-8", errors="replace")
        raise RuntimeError(f"colab_h3_agent.py exited early (code {agent_proc.returncode}):\\n{log_output}")
    if TOKEN_FILE.exists():
        session_token = TOKEN_FILE.read_text(encoding="utf-8").strip()
        if session_token:
            try:
                req = urllib.request.Request(
                    f"http://127.0.0.1:{AGENT_PORT}/agent/health",
                    headers={"Authorization": f"Bearer {session_token}"},
                )
                with urllib.request.urlopen(req, timeout=2) as resp:
                    if resp.status == 200:
                        agent_healthy = True
                        break
            except Exception:
                pass
    time.sleep(0.5)

if not agent_healthy:
    log_output = AGENT_LOG.read_text(encoding="utf-8", errors="replace")
    raise RuntimeError(f"Agent did not become healthy on port {AGENT_PORT}:\\n{log_output}")

print("H3 Colab Agent is healthy!", flush=True)

# 4. Install and launch Cloudflare Quick Tunnel (auto-retry with HTTP/2 if QUIC stalls)
cf_bin = ensure_cloudflared()
print("Opening Cloudflare Quick Tunnel...", flush=True)
tunnel_proc, tunnel_url = start_tunnel(cf_bin)

if not tunnel_url:
    print("Default tunnel protocol timed out — retrying with HTTP/2...", flush=True)
    stop_previous(CLOUDFLARED_PID_FILE, "cloudflared tunnel")
    time.sleep(0.5)
    tunnel_proc, tunnel_url = start_tunnel(cf_bin, protocol="http2")

if not tunnel_url:
    cf_log = CLOUDFLARED_LOG.read_text(encoding="utf-8", errors="replace")
    raise RuntimeError(f"Could not obtain a trycloudflare.com URL. cloudflared log:\\n{cf_log[-2000:]}")

print("\\n" + "=" * 64, flush=True)
print("H3 COLAB STUDIO IS READY — PASTE BOTH INTO THE WEB STUDIO:", flush=True)
print(f"Cloudflare Tunnel URL : {tunnel_url}", flush=True)
print(f"Colab Session Token   : {session_token}", flush=True)
print("=" * 64, flush=True)
print(f"Background PIDs -> Agent: {agent_proc.pid} | Tunnel: {tunnel_proc.pid}", flush=True)
print("Both services stay running in the background until you disconnect Colab.", flush=True)
`;
}

export interface JupyterNotebook {
  nbformat: number;
  nbformat_minor: number;
  metadata: Record<string, unknown>;
  cells: Array<{
    cell_type: 'markdown' | 'code';
    metadata: Record<string, unknown>;
    source: string[];
    execution_count?: null;
    outputs?: unknown[];
  }>;
}

function splitToLines(source: string): string[] {
  const trimmed = source.endsWith('\n') ? source.slice(0, -1) : source;
  const lines = trimmed.split('\n');
  return lines.map((line, i) => (i < lines.length - 1 ? `${line}\n` : line));
}

/**
 * Builds a complete, valid Jupyter Notebook (.ipynb) ready to upload to Google Colab.
 */
export function generateColabNotebookJson(config: NotebookConfig): JupyterNotebook {
  const accelerator = config.gpuPreset === 'A100' ? 'A100' : 'L4';

  const introMarkdown = [
    `# H3 Colab Studio — ${config.gpuPreset} Bootstrap Notebook`,
    '',
    '1. Verify **Runtime → Change runtime type → ' + accelerator + ' GPU**.',
    '2. Click **Runtime → Run all (`Ctrl + F9`)**.',
    '3. Copy the **Cloudflare Tunnel URL** (`https://....trycloudflare.com`) and **Colab Session Token** printed by **Cell 3** into **H3 Colab Studio**.',
    '4. When finished, click **Runtime → Disconnect and delete runtime** so you do not burn Colab Pro compute units.',
  ].join('\n');

  const driveCellCode = generateBootstrapDriveCell(config);
  const writeAgentCellCode = generateBootstrapCell1(config);
  const launchTunnelCellCode = generateBootstrapCell2(config);

  return {
    nbformat: 4,
    nbformat_minor: 0,
    metadata: {
      colab: {
        provenance: [],
        gpuType: accelerator,
      },
      kernelspec: {
        name: 'python3',
        display_name: 'Python 3',
      },
      language_info: {
        name: 'python',
      },
      accelerator: 'GPU',
    },
    cells: [
      {
        cell_type: 'markdown',
        metadata: {},
        source: splitToLines(introMarkdown),
      },
      {
        cell_type: 'code',
        metadata: {},
        execution_count: null,
        outputs: [],
        source: splitToLines(driveCellCode),
      },
      {
        cell_type: 'code',
        metadata: {},
        execution_count: null,
        outputs: [],
        source: splitToLines(writeAgentCellCode),
      },
      {
        cell_type: 'code',
        metadata: {},
        execution_count: null,
        outputs: [],
        source: splitToLines(launchTunnelCellCode),
      },
    ],
  };
}
