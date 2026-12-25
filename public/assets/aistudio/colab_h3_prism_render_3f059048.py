"""
Submit a MiniMax H3 PRISM Ref2VA render directly to the running Colab ComfyUI tunnel
(http://127.0.0.1:8188) using just a prompt (file or string) and reference image(s).
Outputs are saved automatically to Google Drive: MyDrive/MiniMax-H3/outputs/video/

Example:
  python colab_h3_prism_render.py --prompt-file my_prompt.txt --image ref1.png --image ref2.png
"""

from __future__ import annotations

import argparse
import json
import math
import mimetypes
import sys
import time
import urllib.request
from pathlib import Path
from typing import Any


def snap_h3_frames(duration_seconds: float, fps: int = 24) -> int:
    raw = max(107, round(duration_seconds * fps))
    return max(107, raw + ((5 - (raw % 17)) % 17))


def http_json(url: str, method: str = "GET", payload: dict[str, Any] | None = None, timeout: int = 60) -> Any:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if data is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        body = resp.read().decode("utf-8")
        return json.loads(body) if body.strip() else {}


def upload_image(base_url: str, img_path: Path) -> str:
    boundary = f"----ComfyUpload{int(time.time() * 1000)}"
    mime = mimetypes.guess_type(str(img_path))[0] or "application/octet-stream"
    file_bytes = img_path.read_bytes()
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="image"; filename="{img_path.name}"\r\n'
        f"Content-Type: {mime}\r\n\r\n"
    ).encode("utf-8") + file_bytes + (
        f"\r\n--{boundary}\r\n"
        f'Content-Disposition: form-data; name="overwrite"\r\n\r\ntrue'
        f"\r\n--{boundary}--\r\n"
    ).encode("utf-8")

    req = urllib.request.Request(
        f"{base_url}/upload/image",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        info = json.loads(resp.read().decode("utf-8"))
        return info["name"]


def build_graph(
    model_name: str,
    clip_name: str,
    prompt_text: str,
    uploaded_images: list[str],
    width: int,
    height: int,
    frames: int,
    steps: int,
    seed: int,
    filename_prefix: str,
) -> dict[str, Any]:
    graph: dict[str, Any] = {
        "1": {
            "class_type": "UNETLoader",
            "inputs": {"unet_name": model_name, "weight_dtype": "default"},
        },
        "2": {
            "class_type": "CLIPLoader",
            "inputs": {"clip_name": clip_name, "type": "minimax", "device": "default"},
        },
        "3": {
            "class_type": "VAELoader",
            "inputs": {"vae_name": "minimax_h3_video_vae_fp16.safetensors"},
        },
        "4": {
            "class_type": "VAELoader",
            "inputs": {"vae_name": "minimax_h3_audio_vae_fp32.safetensors"},
        },
    }

    ref_inputs: dict[str, Any] = {
        "clip": ["2", 0],
        "vae": ["3", 0],
        "audio_vae": ["4", 0],
        "prompt": prompt_text,
        "width": width,
        "height": height,
        "length": frames,
        "ref_image_size": "match",
    }
    for idx, img_name in enumerate(uploaded_images[:9]):
        nid = str(100 + idx)
        graph[nid] = {"class_type": "LoadImage", "inputs": {"image": img_name}}
        ref_inputs[f"ref_image_{idx}"] = [nid, 0]

    graph["5"] = {"class_type": "MiniMaxH3ReferenceToVideo", "inputs": ref_inputs}
    graph["6"] = {"class_type": "RandomNoise", "inputs": {"noise_seed": seed}}
    graph["7"] = {"class_type": "BasicGuider", "inputs": {"model": ["1", 0], "conditioning": ["5", 0]}}
    graph["8"] = {"class_type": "KSamplerSelect", "inputs": {"sampler_name": "euler"}}
    graph["9"] = {
        "class_type": "BasicScheduler",
        "inputs": {"model": ["1", 0], "scheduler": "beta", "steps": steps, "denoise": 1.0},
    }
    graph["10"] = {
        "class_type": "SamplerCustomAdvanced",
        "inputs": {
            "noise": ["6", 0],
            "guider": ["7", 0],
            "sampler": ["8", 0],
            "sigmas": ["9", 0],
            "latent_image": ["5", 1],
        },
    }
    graph["11"] = {"class_type": "VAEDecode", "inputs": {"samples": ["10", 0], "vae": ["3", 0]}}
    graph["12"] = {"class_type": "VAEDecodeAudio", "inputs": {"samples": ["10", 0], "vae": ["4", 0]}}
    graph["13"] = {"class_type": "CreateVideo", "inputs": {"images": ["11", 0], "audio": ["12", 0], "fps": 24}}
    graph["14"] = {
        "class_type": "SaveVideo",
        "inputs": {"video": ["13", 0], "filename_prefix": filename_prefix, "format": "auto", "codec": "auto"},
    }
    return graph


def main() -> int:
    ap = argparse.ArgumentParser(description="Submit Ref2VA render to Colab MiniMax H3 PRISM ComfyUI")
    ap.add_argument("--port", type=int, default=8188)
    ap.add_argument("--prompt-file", type=Path, default=None)
    ap.add_argument("--prompt", type=str, default=None)
    ap.add_argument("--image", type=Path, action="append", default=[], help="Reference image (repeatable, up to 9)")
    ap.add_argument("--model", type=str, default="Minimax-h3_Singularity_x_10Eros-Max_PRISM_int8.safetensors")
    ap.add_argument("--clip", type=str, default="qwen3vl_32b_minimax_h3_int8_convrot.safetensors")
    ap.add_argument("--megapixels", type=float, default=0.4)
    ap.add_argument("--duration", type=float, default=5.17)
    ap.add_argument("--steps", type=int, default=8, help="PRISM/Turbo default: 8 steps")
    ap.add_argument("--seed", type=int, default=424242)
    ap.add_argument("--prefix", type=str, default="video/H3_PRISM_Ref2VA")
    args = ap.parse_args()

    if args.prompt_file:
        prompt_text = args.prompt_file.read_text(encoding="utf-8")
    elif args.prompt:
        prompt_text = args.prompt
    else:
        raise ValueError("Provide either --prompt-file or --prompt.")

    base_url = f"http://127.0.0.1:{args.port}"
    uploaded: list[str] = []
    for img in args.image:
        print(f"Uploading {img.name} -> Colab ComfyUI...", flush=True)
        uploaded.append(upload_image(base_url, img))

    h_raw = math.sqrt((args.megapixels * 1_000_000) * 9.0 / 16.0)
    w_raw = h_raw * 16.0 / 9.0
    width = max(256, int(round(w_raw / 32.0)) * 32)
    height = max(256, int(round(h_raw / 32.0)) * 32)
    frames = snap_h3_frames(args.duration)

    graph = build_graph(
        model_name=args.model,
        clip_name=args.clip,
        prompt_text=prompt_text,
        uploaded_images=uploaded,
        width=width,
        height=height,
        frames=frames,
        steps=args.steps,
        seed=args.seed,
        filename_prefix=args.prefix,
    )

    print(f"Queuing PRISM Ref2VA: {width}x{height} | {frames} frames ({frames/24.0:.2f}s) | {args.steps} steps...", flush=True)
    res = http_json(f"{base_url}/prompt", method="POST", payload={"prompt": graph}, timeout=60)
    pid = res["prompt_id"]
    print(f"Queued prompt_id={pid}. Waiting for completion...", flush=True)

    t0 = time.time()
    while True:
        hist = http_json(f"{base_url}/history/{pid}", timeout=30)
        if pid in hist:
            entry = hist[pid]
            status = entry.get("status", {})
            if status.get("status_str") == "error":
                print(json.dumps(status, indent=2), file=sys.stderr)
                return 1
            print(f"DONE in {time.time() - t0:.1f}s! Saved to Google Drive -> MyDrive/MiniMax-H3/outputs/{args.prefix}_*.mp4")
            return 0
        time.sleep(5.0)


if __name__ == "__main__":
    sys.exit(main())
