"""
Remote Colab VM bootstrap script for Qwen 4 Abliterated (Huihui-Qwen4-35B-A3B-abliterated-GGUF).
Executed via `colab.exe exec --file` from start_colab_qwen4_harness.ps1.

Environment variables (optional, passed via `colab exec --env KEY=VALUE`):
  QWEN4_REPO         : HF repo (default: huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF)
  QWEN4_QUANT        : Folder under unsloth/ (default: UD-IQ2_XXS)
  QWEN4_CTX          : Context size (default: 32768)
  QWEN4_PORT         : Remote llama-server port (default: 8088)
  QWEN4_WITH_VISION  : "1" to download & attach mmproj-BF16.gguf (default: 0 for text-only harness)
  QWEN4_REASONING    : "off" | "on" | "auto" (default: off)
"""

import json
import os
import shutil
import subprocess
import sys
import tarfile
import time
import urllib.request
from pathlib import Path

REPO_ID = os.environ.get("QWEN4_REPO", "huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF")
QUANT = os.environ.get("QWEN4_QUANT", "UD-IQ2_XXS")
CTX_SIZE = os.environ.get("QWEN4_CTX", "32768")
PORT = int(os.environ.get("QWEN4_PORT", "8088"))
WITH_VISION = os.environ.get("QWEN4_WITH_VISION", "0") == "1"
REASONING = os.environ.get("QWEN4_REASONING", "off")
REASONING_BUDGET = os.environ.get("QWEN4_REASONING_BUDGET", "4096")

LLAMA_DIR = Path("/content/llama-cpp")
MODEL_DIR = Path("/content/models/qwen4") / QUANT
LOG_PATH = Path("/content/llama_server.log")


def log(msg: str) -> None:
    print(f"[colab-qwen4] {msg}", flush=True)


def run(cmd: list[str], check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, check=check)


def is_server_healthy() -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/health", timeout=3) as resp:
            return json.loads(resp.read().decode("utf-8")).get("status") == "ok"
    except Exception:
        return False


def ensure_llama_server() -> Path:
    server_bin = LLAMA_DIR / "llama-server"
    if server_bin.exists():
        log(f"Reusing existing llama-server at {server_bin}")
        return server_bin

    # Also check nested extraction dir if present
    found = list(LLAMA_DIR.rglob("llama-server")) if LLAMA_DIR.exists() else []
    if found:
        return found[0]

    LLAMA_DIR.mkdir(parents=True, exist_ok=True)
    log("Fetching recent ggml-org/llama.cpp releases for prebuilt Linux CUDA x64 binary...")
    req = urllib.request.Request(
        "https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=15",
        headers={"User-Agent": "colab-qwen4-harness"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        releases = json.loads(resp.read().decode("utf-8"))

    chosen_tag = None
    main_asset = None
    cudart_asset = None
    for rel in releases:
        assets = rel.get("assets", [])
        cand_main = None
        cand_cudart = None
        for a in assets:
            name = a.get("name", "").lower()
            if "ubuntu-cuda-12" in name and name.endswith("-x64.tar.gz"):
                if name.startswith("cudart-"):
                    cand_cudart = a
                elif name.startswith("llama-"):
                    cand_main = a
        if cand_main is not None:
            chosen_tag = rel.get("tag_name", "latest")
            main_asset = cand_main
            cudart_asset = cand_cudart
            break

    if main_asset is not None:
        for asset in (a for a in (main_asset, cudart_asset) if a is not None):
            archive = LLAMA_DIR / asset["name"]
            size_mb = asset.get("size", 0) / 1e6
            log(f"Downloading {asset['name']} ({chosen_tag}, {size_mb:.1f} MB)...")
            urllib.request.urlretrieve(asset["browser_download_url"], archive)
            log(f"Extracting {asset['name']}...")
            with tarfile.open(archive, "r:gz") as tf:
                tf.extractall(LLAMA_DIR)
            archive.unlink(missing_ok=True)
        found = list(LLAMA_DIR.rglob("llama-server"))
        if found:
            found[0].chmod(0o755)
            log(f"Prebuilt CUDA llama-server ready at {found[0]}!")
            return found[0]

    # Fallback: compile minimal CUDA llama-server from source on the Colab VM with live output
    log("No prebuilt CUDA tarball found; building llama-server with CUDA from source...")
    src_dir = Path("/content/llama.cpp-src")
    if not src_dir.exists():
        run(["git", "clone", "--depth", "1", "https://github.com/ggml-org/llama.cpp.git", str(src_dir)])
    build_dir = src_dir / "build"
    run(["cmake", "-S", str(src_dir), "-B", str(build_dir), "-DGGML_CUDA=ON", "-DCMAKE_BUILD_TYPE=Release"])
    run(["cmake", "--build", str(build_dir), "--target", "llama-server", "-j", str(os.cpu_count() or 4)])
    built = build_dir / "bin" / "llama-server"
    shutil.copy2(built, server_bin)
    server_bin.chmod(0o755)
    return server_bin


def ensure_hf_packages() -> None:
    try:
        import huggingface_hub  # noqa: F401
        import hf_transfer  # noqa: F401
    except ImportError:
        log("Installing huggingface_hub and hf_transfer...")
        run([sys.executable, "-m", "pip", "install", "-q", "-U", "huggingface_hub", "hf_transfer"])


def download_model() -> tuple[Path, Path | None]:
    ensure_hf_packages()
    os.environ["HF_XET_HIGH_PERFORMANCE"] = "1"
    from huggingface_hub import HfApi, hf_hub_download

    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    api = HfApi()
    files = api.list_repo_files(repo_id=REPO_ID)
    prefix = f"unsloth/{QUANT}/"
    quant_files = sorted(f for f in files if f.startswith(prefix) and f.endswith(".gguf"))
    if not quant_files:
        raise RuntimeError(f"No GGUF files found under {prefix} in {REPO_ID}")

    local_paths: list[Path] = []
    for rf in quant_files:
        fname = Path(rf).name
        dest = MODEL_DIR / fname
        if dest.exists() and dest.stat().st_size > 1_000_000:
            log(f"Already downloaded: {dest.name} ({dest.stat().st_size / 1e9:.2f} GB)")
            local_paths.append(dest)
            continue
        log(f"Downloading {rf} ...")
        dl = hf_hub_download(repo_id=REPO_ID, filename=rf, local_dir="/content/models/_hf_cache")
        shutil.copy2(dl, dest)
        local_paths.append(dest)

    # First shard (or single file) is passed to llama-server
    main_model = local_paths[0]
    mmproj_path: Path | None = None
    if WITH_VISION:
        mm_rf = "unsloth/mmproj-BF16.gguf"
        if mm_rf in files:
            mm_dest = MODEL_DIR.parent / "mmproj-BF16.gguf"
            if not mm_dest.exists():
                log(f"Downloading {mm_rf} ...")
                dl = hf_hub_download(repo_id=REPO_ID, filename=mm_rf, local_dir="/content/models/_hf_cache")
                shutil.copy2(dl, mm_dest)
            mmproj_path = mm_dest
    return main_model, mmproj_path


def main() -> None:
    if is_server_healthy():
        log(f"llama-server is already healthy on 127.0.0.1:{PORT}!")
        return

    log("GPU info:")
    run(["nvidia-smi", "--query-gpu=name,memory.total,memory.free", "--format=csv,noheader"], check=False)

    server_bin = ensure_llama_server()
    main_model, mmproj_path = download_model()

    # Put all directories containing .so libraries under LLAMA_DIR on LD_LIBRARY_PATH
    env = os.environ.copy()
    so_dirs = sorted({str(p.parent) for p in LLAMA_DIR.rglob("*.so*")})
    lib_dirs = [str(server_bin.parent)] + [d for d in so_dirs if d != str(server_bin.parent)]
    ld_prev = env.get("LD_LIBRARY_PATH", "")
    env["LD_LIBRARY_PATH"] = ":".join(lib_dirs + ([ld_prev] if ld_prev else []))

    cmd = [
        str(server_bin),
        "--model", str(main_model),
        "--load-mode", "mmap",
        "--lazy-mode", "on",
        "-ngl", "99",
        "-np", "1",
        "-c", str(CTX_SIZE),
        "--cache-type-k", "q8_0",
        "--cache-type-v", "q8_0",
        "--jinja",
        "--reasoning", REASONING,
        "--no-reasoning-preserve",
        "--host", "127.0.0.1",
        "--port", str(PORT),
    ]
    if REASONING != "off" and REASONING_BUDGET:
        cmd.extend(["--reasoning-budget", str(REASONING_BUDGET)])
    if mmproj_path is not None:
        cmd.extend(["--mmproj", str(mmproj_path)])

    log(f"Launching llama-server on 127.0.0.1:{PORT} (quant={QUANT}, ctx={CTX_SIZE}, vision={WITH_VISION})...")
    log_fp = open(LOG_PATH, "w", encoding="utf-8")
    proc = subprocess.Popen(cmd, env=env, stdout=log_fp, stderr=subprocess.STDOUT, start_new_session=True)

    deadline = time.time() + 300
    while time.time() < deadline:
        if proc.poll() is not None:
            log_fp.flush()
            tail = LOG_PATH.read_text(encoding="utf-8", errors="replace")[-2500:]
            raise RuntimeError(f"llama-server exited prematurely (code {proc.returncode}):\n{tail}")
        if is_server_healthy():
            log(f"READY! llama-server listening on http://127.0.0.1:{PORT} (OpenAI API: /v1)")
            return
        time.sleep(2.0)

    raise TimeoutError(f"llama-server did not become healthy within 300s. Check {LOG_PATH}.")


if __name__ == "__main__":
    main()
