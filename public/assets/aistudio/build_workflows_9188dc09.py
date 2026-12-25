"""
Generates the 5 spec-tuned Anime Ref2VA ComfyUI UI workflow JSON files in both:
  1. c:\\Users\\Kevin\\Desktop\\Antigravity\\creative-suite\\workflows\\
  2. F:\\AnimeCreativeSuite\\ComfyUI\\user\\default\\workflows\\
and stages a default anime sample image into F:\\AnimeCreativeSuite\\ComfyUI\\input\\anime_sample_ref.png.
"""

import copy
import json
import shutil
from pathlib import Path

SUITE_WF_DIR = Path(r"c:\Users\Kevin\Desktop\Antigravity\creative-suite\workflows")
COMFY_WF_DIR = Path(r"F:\AnimeCreativeSuite\ComfyUI\user\default\workflows")
COMFY_IN_DIR = Path(r"F:\AnimeCreativeSuite\ComfyUI\input")
SAMPLE_SRC = Path(r"c:\Users\Kevin\Desktop\Antigravity\Minimax H3\videoframe_4428.png")

SUITE_WF_DIR.mkdir(parents=True, exist_ok=True)
COMFY_WF_DIR.mkdir(parents=True, exist_ok=True)
COMFY_IN_DIR.mkdir(parents=True, exist_ok=True)

if SAMPLE_SRC.exists():
    shutil.copy2(str(SAMPLE_SRC), str(COMFY_IN_DIR / "anime_sample_ref.png"))


def base_pika_flex_r2v_graph(title_note: str, prompt_text: str, filename_prefix: str, megapixels: float = 0.4, duration_sec: float = 5.0):
    """Clean, ComfyUI-frontend-compatible workflow graph wired for RTX 2070 8GB + 16GB RAM:
    H3ModelLoaderAny (Ref2VA Q2_K) -> LoraLoaderModelOnly (Pika H3 Flex 6-step) -> H3StreamedBlocks (VRAM Lab)
    + MiniMaxH3CLIPCachedRef2VA (Q2_K_M GGUF, disk-cached + auto-evicted)
    + ManualSigmas (Pika Flex official 6-step curve) + KSamplerSelect (lcm)
    + H3FreeCache -> Core Batched-Tile VAEDecode + VAEDecodeAudio -> CreateVideo -> SaveVideo
    """
    nodes = [
        {
            "id": 1,
            "type": "MarkdownNote",
            "pos": [-1950, 4850],
            "size": [430, 560],
            "flags": {},
            "order": 0,
            "mode": 0,
            "inputs": [],
            "outputs": [],
            "title": "Anime Creative Suite (RTX 2070 8GB / 16GB RAM)",
            "properties": {},
            "widgets_values": [title_note],
            "color": "#223",
            "bgcolor": "#112",
        },
        {
            "id": 2,
            "type": "H3ModelLoaderAny",
            "pos": [-1480, 4850],
            "size": [520, 90],
            "flags": {},
            "order": 1,
            "mode": 0,
            "inputs": [],
            "outputs": [{"name": "MODEL", "type": "MODEL", "links": [1]}],
            "properties": {"Node name for S&R": "H3ModelLoaderAny"},
            "widgets_values": ["minimax_h3_ref2va_pruned-Q2_K.gguf", 3.2],
        },
        {
            "id": 3,
            "type": "LoraLoaderModelOnly",
            "pos": [-1480, 4990],
            "size": [520, 90],
            "flags": {},
            "order": 2,
            "mode": 0,
            "inputs": [{"name": "model", "type": "MODEL", "link": 1}],
            "outputs": [{"name": "MODEL", "type": "MODEL", "links": [2]}],
            "title": "Pika H3 Flex 6-Step Ref2VA LoRA",
            "properties": {"Node name for S&R": "LoraLoaderModelOnly"},
            "widgets_values": ["pika_h3_flex_ref2va_v1_bf16.safetensors", 1.0],
        },
        {
            "id": 4,
            "type": "H3StreamedBlocks",
            "pos": [-1480, 5130],
            "size": [520, 290],
            "flags": {},
            "order": 3,
            "mode": 0,
            "inputs": [{"name": "model", "type": "MODEL", "link": 2}],
            "outputs": [{"name": "MODEL", "type": "MODEL", "links": [3]}],
            "title": "MAINodes VRAM Lab (3x Lower Activation VRAM)",
            "properties": {"Node name for S&R": "H3StreamedBlocks"},
            "widgets_values": [
                8192,
                8192,
                8192,
                4096,
                0,
                8192,
                "streamed (chunked GEMM, ~1e-6 fp32 diffs)",
                "bf16 (exact)",
                True,
                False,
                False,
            ],
        },
        {
            "id": 5,
            "type": "VAELoader",
            "pos": [-1480, 5470],
            "size": [520, 70],
            "flags": {},
            "order": 4,
            "mode": 0,
            "inputs": [],
            "outputs": [{"name": "VAE", "type": "VAE", "links": [4, 14]}],
            "title": "Video VAE (Core Batched-Tile FP16)",
            "properties": {"Node name for S&R": "VAELoader"},
            "widgets_values": ["minimax_h3_video_vae_fp16.safetensors"],
        },
        {
            "id": 6,
            "type": "VAELoader",
            "pos": [-1480, 5580],
            "size": [520, 70],
            "flags": {},
            "order": 5,
            "mode": 0,
            "inputs": [],
            "outputs": [{"name": "VAE", "type": "VAE", "links": [5, 15]}],
            "title": "Audio VAE (32 kHz Stereo FP32)",
            "properties": {"Node name for S&R": "VAELoader"},
            "widgets_values": ["minimax_h3_audio_vae_fp32.safetensors"],
        },
        {
            "id": 7,
            "type": "ResolutionSelector",
            "pos": [-1480, 5700],
            "size": [300, 160],
            "flags": {},
            "order": 6,
            "mode": 0,
            "inputs": [],
            "outputs": [
                {"name": "width", "type": "INT", "links": [6]},
                {"name": "height", "type": "INT", "links": [7]},
            ],
            "title": "Resolution Selector (0.4 MP = 864x480, 0.6 MP = 1056x608)",
            "properties": {"Node name for S&R": "ResolutionSelector"},
            "widgets_values": ["16:9 (Widescreen)", megapixels, 32],
        },
        {
            "id": 8,
            "type": "PrimitiveFloat",
            "pos": [-1140, 5700],
            "size": [220, 70],
            "flags": {},
            "order": 7,
            "mode": 0,
            "inputs": [],
            "outputs": [{"name": "FLOAT", "type": "FLOAT", "links": [8]}],
            "title": "Duration (Seconds)",
            "properties": {"Node name for S&R": "PrimitiveFloat"},
            "widgets_values": [duration_sec],
        },
        {
            "id": 9,
            "type": "ComfyMathExpression",
            "pos": [-1140, 5810],
            "size": [260, 80],
            "flags": {},
            "order": 8,
            "mode": 0,
            "inputs": [
                {"label": "a", "name": "values.a", "type": "FLOAT,INT,BOOLEAN", "link": 8},
                {"label": "b", "name": "values.b", "shape": 7, "type": "FLOAT,INT,BOOLEAN", "link": None},
            ],
            "outputs": [
                {"name": "FLOAT", "type": "FLOAT", "links": []},
                {"name": "INT", "type": "INT", "links": [9]},
                {"name": "BOOL", "type": "BOOLEAN", "links": []},
            ],
            "title": "Snap to 17k+5 Frame Grid",
            "properties": {"Node name for S&R": "ComfyMathExpression"},
            "widgets_values": ["max(107, round(a * 24)) + (5 - (max(107, round(a * 24)) % 17)) % 17"],
        },
        {
            "id": 10,
            "type": "LoadImage",
            "pos": [-1480, 5930],
            "size": [320, 340],
            "flags": {},
            "order": 9,
            "mode": 0,
            "inputs": [],
            "outputs": [
                {"name": "IMAGE", "type": "IMAGE", "links": [10]},
                {"name": "MASK", "type": "MASK", "links": []},
            ],
            "title": "LoadImage (<Picture 1> Character Sheet)",
            "properties": {"Node name for S&R": "LoadImage"},
            "widgets_values": ["anime_sample_ref.png", "image"],
        },
        {
            "id": 11,
            "type": "PrimitiveStringMultiline",
            "pos": [-1120, 5930],
            "size": [580, 420],
            "flags": {},
            "order": 10,
            "mode": 0,
            "inputs": [],
            "outputs": [{"name": "STRING", "type": "STRING", "links": [11]}],
            "title": "6-Section Anime Ref2VA Prompt (From Qwen 4 Director)",
            "properties": {"Node name for S&R": "PrimitiveStringMultiline"},
            "widgets_values": [prompt_text],
        },
        {
            "id": 12,
            "type": "MiniMaxH3CLIPCachedRef2VA",
            "pos": [-880, 4850],
            "size": [480, 520],
            "flags": {},
            "order": 11,
            "mode": 0,
            "inputs": [
                {"name": "vae", "type": "VAE", "link": 4},
                {"name": "audio_vae", "type": "VAE", "link": 5},
                {"name": "prompt", "type": "STRING", "widget": {"name": "prompt"}, "link": 11},
                {"name": "width", "type": "INT", "widget": {"name": "width"}, "link": 6},
                {"name": "height", "type": "INT", "widget": {"name": "height"}, "link": 7},
                {"name": "length", "type": "INT", "widget": {"name": "length"}, "link": 9},
                {"name": "ref_image_0", "shape": 7, "type": "IMAGE", "link": 10},
                {"name": "ref_image_1", "shape": 7, "type": "IMAGE", "link": None},
                {"name": "ref_image_2", "shape": 7, "type": "IMAGE", "link": None},
                {"name": "ref_video_0", "shape": 7, "type": "IMAGE", "link": None},
                {"name": "ref_video_audio_0", "shape": 7, "type": "AUDIO", "link": None},
                {"name": "ref_audio_0", "shape": 7, "type": "AUDIO", "link": None},
            ],
            "outputs": [
                {"name": "positive", "type": "CONDITIONING", "links": [12]},
                {"name": "latent", "type": "LATENT", "links": [13]},
            ],
            "title": "CLIP-Cached Ref2VA (Disk Cache + Auto 12.2 GiB Unload)",
            "properties": {"Node name for S&R": "MiniMaxH3CLIPCachedRef2VA"},
            "widgets_values": [
                "qwen3vl_32b_minimax_h3-Q2_K_M.gguf",
                "",
                864,
                480,
                124,
                "match",
                "auto",
            ],
        },
        {
            "id": 13,
            "type": "RandomNoise",
            "pos": [-340, 4850],
            "size": [340, 90],
            "flags": {},
            "order": 12,
            "mode": 0,
            "inputs": [],
            "outputs": [{"name": "NOISE", "type": "NOISE", "links": [16]}],
            "properties": {"Node name for S&R": "RandomNoise"},
            "widgets_values": [424242, "randomize"],
        },
        {
            "id": 14,
            "type": "BasicGuider",
            "pos": [-340, 4980],
            "size": [340, 70],
            "flags": {},
            "order": 13,
            "mode": 0,
            "inputs": [
                {"name": "model", "type": "MODEL", "link": 3},
                {"name": "conditioning", "type": "CONDITIONING", "link": 12},
            ],
            "outputs": [{"name": "GUIDER", "type": "GUIDER", "links": [17]}],
            "properties": {"Node name for S&R": "BasicGuider"},
        },
        {
            "id": 15,
            "type": "KSamplerSelect",
            "pos": [-340, 5090],
            "size": [340, 70],
            "flags": {},
            "order": 14,
            "mode": 0,
            "inputs": [],
            "outputs": [{"name": "SAMPLER", "type": "SAMPLER", "links": [18]}],
            "title": "Sampler (lcm for Pika H3 Flex)",
            "properties": {"Node name for S&R": "KSamplerSelect"},
            "widgets_values": ["lcm"],
        },
        {
            "id": 16,
            "type": "ManualSigmas",
            "pos": [-340, 5200],
            "size": [340, 90],
            "flags": {},
            "order": 15,
            "mode": 0,
            "inputs": [],
            "outputs": [{"name": "SIGMAS", "type": "SIGMAS", "links": [19]}],
            "title": "Official Pika H3 Flex 6-Step Sigmas",
            "properties": {"Node name for S&R": "ManualSigmas"},
            "widgets_values": ["1.0, 0.972973, 0.923077, 0.8, 0.571429, 0.333333, 0.0"],
        },
        {
            "id": 17,
            "type": "SamplerCustomAdvanced",
            "pos": [60, 4850],
            "size": [260, 150],
            "flags": {},
            "order": 16,
            "mode": 0,
            "inputs": [
                {"name": "noise", "type": "NOISE", "link": 16},
                {"name": "guider", "type": "GUIDER", "link": 17},
                {"name": "sampler", "type": "SAMPLER", "link": 18},
                {"name": "sigmas", "type": "SIGMAS", "link": 19},
                {"name": "latent_image", "type": "LATENT", "link": 13},
            ],
            "outputs": [
                {"name": "output", "type": "LATENT", "links": [20]},
                {"name": "denoised_output", "type": "LATENT", "links": []},
            ],
            "properties": {"Node name for S&R": "SamplerCustomAdvanced"},
        },
        {
            "id": 18,
            "type": "H3FreeCache",
            "pos": [60, 5050],
            "size": [260, 80],
            "flags": {},
            "order": 17,
            "mode": 0,
            "inputs": [{"name": "samples", "type": "LATENT", "link": 20}],
            "outputs": [
                {"name": "samples", "type": "LATENT", "links": [21, 22]},
                {"name": "report", "type": "STRING", "links": []},
            ],
            "title": "Free CUDA Cache Before VAE Decode",
            "properties": {"Node name for S&R": "H3FreeCache"},
            "widgets_values": [True],
        },
        {
            "id": 19,
            "type": "VAEDecode",
            "pos": [370, 4850],
            "size": [240, 70],
            "flags": {},
            "order": 18,
            "mode": 0,
            "inputs": [
                {"name": "samples", "type": "LATENT", "link": 21},
                {"name": "vae", "type": "VAE", "link": 14},
            ],
            "outputs": [{"name": "IMAGE", "type": "IMAGE", "links": [23]}],
            "properties": {"Node name for S&R": "VAEDecode"},
        },
        {
            "id": 20,
            "type": "VAEDecodeAudio",
            "pos": [370, 4960],
            "size": [240, 70],
            "flags": {},
            "order": 19,
            "mode": 0,
            "inputs": [
                {"name": "samples", "type": "LATENT", "link": 22},
                {"name": "vae", "type": "VAE", "link": 15},
            ],
            "outputs": [{"name": "AUDIO", "type": "AUDIO", "links": [24]}],
            "properties": {"Node name for S&R": "VAEDecodeAudio"},
        },
        {
            "id": 21,
            "type": "CreateVideo",
            "pos": [660, 4850],
            "size": [280, 170],
            "flags": {},
            "order": 20,
            "mode": 0,
            "inputs": [
                {"name": "images", "type": "IMAGE", "link": 23},
                {"name": "audio", "shape": 7, "type": "AUDIO", "link": 24},
            ],
            "outputs": [{"name": "VIDEO", "type": "VIDEO", "links": [25]}],
            "properties": {"Node name for S&R": "CreateVideo"},
            "widgets_values": [24, "auto", "sRGB", "auto", "none"],
        },
        {
            "id": 22,
            "type": "SaveVideo",
            "pos": [990, 4850],
            "size": [960, 680],
            "flags": {},
            "order": 21,
            "mode": 0,
            "inputs": [{"name": "video", "type": "VIDEO", "link": 25}],
            "outputs": [{"name": "video", "type": "VIDEO", "links": None}],
            "properties": {"Node name for S&R": "SaveVideo"},
            "widgets_values": [filename_prefix, "auto", "auto", "auto"],
        },
    ]

    links = [
        [1, 2, 0, 3, 0, "MODEL"],
        [2, 3, 0, 4, 0, "MODEL"],
        [3, 4, 0, 14, 0, "MODEL"],
        [4, 5, 0, 12, 0, "VAE"],
        [5, 6, 0, 12, 1, "VAE"],
        [6, 7, 0, 12, 3, "INT"],
        [7, 7, 1, 12, 4, "INT"],
        [8, 8, 0, 9, 0, "FLOAT"],
        [9, 9, 1, 12, 5, "INT"],
        [10, 10, 0, 12, 6, "IMAGE"],
        [11, 11, 0, 12, 2, "STRING"],
        [12, 12, 0, 14, 1, "CONDITIONING"],
        [13, 12, 1, 17, 4, "LATENT"],
        [14, 5, 0, 19, 1, "VAE"],
        [15, 6, 0, 20, 1, "VAE"],
        [16, 13, 0, 17, 0, "NOISE"],
        [17, 14, 0, 17, 1, "GUIDER"],
        [18, 15, 0, 17, 2, "SAMPLER"],
        [19, 16, 0, 17, 3, "SIGMAS"],
        [20, 17, 0, 18, 0, "LATENT"],
        [21, 18, 0, 19, 0, "LATENT"],
        [22, 18, 0, 20, 0, "LATENT"],
        [23, 19, 0, 21, 0, "IMAGE"],
        [24, 20, 0, 21, 1, "AUDIO"],
        [25, 21, 0, 22, 0, "VIDEO"],
    ]

    return {
        "last_node_id": 30,
        "last_link_id": 40,
        "nodes": nodes,
        "links": links,
        "groups": [],
        "config": {},
        "extra": {"ds": {"scale": 0.55, "offset": [1650, -4500]}},
        "version": 0.4,
    }


# 1. Workflow 01: Multi-Sheet Anime Character + Background + Seiyuu Voice (Pika H3 Flex 6-Step)
wf01 = base_pika_flex_r2v_graph(
    title_note=(
        "## Workflow 01: Multi-Sheet Anime Character + Voice R2V\n"
        "- **Mode:** `[reference generation + audio reference]` (6-Step Pika H3 Flex)\n"
        "- **Slots:** Wire turnaround `<Picture 1>` to `ref_image_0`, optional expression sheet `<Picture 2>` to `ref_image_1`, background `<Picture 3>` to `ref_image_2`, and seiyuu voice sample `<Audio 1>` to `ref_audio_0`.\n"
        "- **Rule:** Merge `<Picture 1>` + `<Picture 2>` into `<Subject 1>` (`fully_preserved`); do NOT create standalone `<Picture N>` retention lines.\n"
        "- **Zero-VRAM VFX Tags:** Add `embedding:minimaxh3_art_is_explosion` or `embedding:minimaxh3_storm_magic` anywhere in `detailed_description`."
    ),
    prompt_text=(
        "subject_definitions:\n"
        "<Subject 1> is the anime heroine whose cel-shaded appearance, hair silhouette, and outfit come from <Picture 1>.\n\n"
        "summary:\n"
        "[reference generation] A 5-second 2D anime medium close-up of <Subject 1> turning toward the camera under dramatic twilight wind and speaking a determined Japanese line.\n\n"
        "retention_analysis:\n"
        "<Subject 1> (appears in [Shot 1]): fully_preserved - facial proportions, hair design, outfit colors, and crisp 2D cel linework from <Picture 1> are preserved.\n\n"
        "detailed_description:\n"
        "The target video is rendered in high-contrast 2D Japanese anime sakuga style with crisp dark ink linework, flat two-tone cel shading, and warm sunset rim lighting.\n"
        "[Shot 1] Medium close-up on <Subject 1> (S1) standing on a windswept rooftop at dusk as glowing embers drift past. The camera executes a slow push in with small amplitude while <Subject 1> (S1) turns sharply toward the lens, eyes gleaming with resolve, and declares in a clear youthful Japanese female voice, <d>[Japanese] ここから先は、私が守る！</d> She closes her lips into a fierce smile as her hair settles in the breeze.\n\n"
        "overall_soundscape:\n"
        "Crisp rooftop wind gusts and subtle cloth flutter synchronized with hair and cape motion.\n\n"
        "non_diegetic_music:\n"
        "Driving anime orchestral strings with a bright piano ostinato."
    ),
    filename_prefix="video/01_Anime_Character_PikaFlex",
)

# 2. Workflow 02: High-Speed Sakuga Action & Camera Choreography Transfer (+ VFX Embedding)
wf02 = base_pika_flex_r2v_graph(
    title_note=(
        "## Workflow 02: Sakuga Motion & Camera Choreography Transfer\n"
        "- **Mode:** `[reference generation]`\n"
        "- **Slots:** Connect 2D anime character `<Picture 1>` to `ref_image_0` and connect a 24 FPS motion/camera reference video (`Load Video -> Get Video Components -> images`) to `ref_video_0` (`<Video 1>`). Leave `ref_video_audio_0` disconnected so `<Audio 1>` indexes don't shift.\n"
        "- **Rule:** Mark `<Video 1>` as `weak_reference` in `retention_analysis` so live-action/3D textures never bleed into 2D anime cel linework."
    ),
    prompt_text=(
        "subject_definitions:\n"
        "<Subject 1> is the 2D cel-shaded anime fighter in <Picture 1>, preserving exact hair, face, and costume design.\n"
        "<Video 1> is the camera choreography and action-timing reference clip.\n\n"
        "summary:\n"
        "[reference generation] <Subject 1> executes a high-speed sakuga dash and slash following the camera trajectory and beat timing of <Video 1>.\n\n"
        "retention_analysis:\n"
        "<Subject 1> (appears in [Shot 1]): fully_preserved - 2D anime identity, flat cel shading, and costume palette from <Picture 1> are retained.\n"
        "<Video 1> (camera movement and action cadence): weak_reference - only the dynamic tracking camera path and strike timing are borrowed, rendered 100% in 2D anime style.\n\n"
        "detailed_description:\n"
        "The target video is rendered in explosive 2D Japanese sakuga animation on ones with sharp smear frames, impact flashes, and embedding:minimaxh3_art_is_explosion energy.\n"
        "[Shot 1] Low-angle tracking shot following <Subject 1> sprinting forward and unleashing a sweeping diagonal arc of blue-white blade light across a shattered stone courtyard, following the camera whip-pan and sudden stop timing referenced from <Video 1>. Debris and ink-splatter speed lines burst outward on impact before <Subject 1> lands in a low stance.\n\n"
        "overall_soundscape:\n"
        "Sharp metallic blade unsheathing, a supersonic air whoosh, and a booming stone-shattering impact echo.\n\n"
        "non_diegetic_music:\n"
        "Fast-tempo rock guitar riff with tight double-kick drums."
    ),
    filename_prefix="video/02_Anime_Sakuga_MotionTransfer",
)

# 3. Workflow 03: Anime Character / Outfit Swap on Existing Clip ([video editing + audio reuse])
wf03 = base_pika_flex_r2v_graph(
    title_note=(
        "## Workflow 03: Anime Character / Outfit Swap (`[video editing + audio reuse]`)\n"
        "- Grounded on `SHORTHAND.md` Section 7 Swap Recipe.\n"
        "- Connect target anime character `<Picture 1>` to `ref_image_0`, optional finale expression `<Picture 2>` to `ref_image_1`, and source video frames + audio (`Load Video -> Get Video Components`) to `ref_video_0` (`<Video 1>`) and `ref_video_audio_0` (`<Audio 1>`).\n"
        "- Uses `attribute_transfer` on `<Subject 1>`, `fully_preserved` on `<Video 1>`, and `fully_copy` on `<Audio 1>`."
    ),
    prompt_text=(
        "subject_definitions:\n"
        "<Subject 1> is the target character whose 2D anime appearance and wardrobe come from <Picture 1> and whose motion, framing, and performance timing come from the lead subject in <Video 1>.\n"
        "<Video 1> is the source video for the target video edit.\n"
        "<Audio 1> is the synchronized audio track of <Video 1> and is reused in the target video.\n\n"
        "summary:\n"
        "[video editing + audio reuse] The target video is an edited version of <Video 1>, replacing the lead character's appearance with <Subject 1> while preserving all choreography, framing, and copying <Audio 1> 1:1.\n\n"
        "retention_analysis:\n"
        "<Subject 1> (appears in [Shot 1]): attribute_transfer - <Picture 1>'s anime character identity, hair, and outfit are transferred onto the lead performer's exact motion in <Video 1>.\n"
        "<Video 1> (scene composition and temporal structure): fully_preserved - camera framing, background layout, and motion timing remain locked to <Video 1>.\n"
        "<Audio 1>: fully_copy - <Audio 1> is reused 1:1 as the complete final audio track.\n\n"
        "detailed_description:\n"
        "The target video maintains cohesive 2D cel-shaded anime linework and consistent lighting matched to the scene geometry of <Video 1>.\n"
        "[Shot 1] Following the exact framing and movement of <Video 1>, <Subject 1> performs the full gesture and lip movement synchronized to <Audio 1>, transitioning smoothly into a bright expressive finale look toward the final seconds.\n\n"
        "overall_soundscape:\n"
        "The copied ambience and synchronized sound effects layer from <Audio 1> continue throughout the target video.\n\n"
        "non_diegetic_music:\n"
        "<Audio 1> score layer copied verbatim."
    ),
    filename_prefix="video/03_Anime_Character_Swap",
)

# 4. Workflow 04: >15-Second Multi-Segment Extender + Post-DiT RealESRGAN Anime 1080p/2K Upscale
wf04 = {
    "last_node_id": 20,
    "last_link_id": 25,
    "nodes": [
        {
            "id": 1,
            "type": "MarkdownNote",
            "pos": [-1850, 4000],
            "size": [450, 520],
            "flags": {},
            "order": 0,
            "mode": 0,
            "inputs": [],
            "outputs": [],
            "title": "Workflow 04: >15s Long-Video Extender + Anime 1080p/2K Upscale",
            "properties": {},
            "widgets_values": [
                "## >15-Second Multi-Segment Anime Episode Chainer\n"
                "1. Uses `H3ModelLoaderAny` (`minimax_h3_ref2va_pruned-Q2_K.gguf`) + `Pika H3 Flex 6-Step` + `H3StreamedBlocks` (`VRAM Lab`).\n"
                "2. `MiniMaxH3Extender` chains unlimited `6.58s` (`158`-frame) `864x480` (`0.4 MP`) segments using disk-cached `H3_MOTION_DISK_CACHE` (`context_length = 22`), preserving character identity and stereo audio continuity across 30s-60s+ anime scenes.\n"
                "3. After `MiniMaxH3MotionContextDiskFinalDecode`, `RealESRGAN_x4plus_anime_6B.pth` restores razor-sharp 1080p/2K anime cel linework."
            ],
            "color": "#223",
            "bgcolor": "#112",
        },
        {
            "id": 2,
            "type": "H3ModelLoaderAny",
            "pos": [-1360, 4000],
            "size": [480, 90],
            "flags": {},
            "order": 1,
            "mode": 0,
            "inputs": [],
            "outputs": [{"name": "MODEL", "type": "MODEL", "links": [1]}],
            "properties": {"Node name for S&R": "H3ModelLoaderAny"},
            "widgets_values": ["minimax_h3_ref2va_pruned-Q2_K.gguf", 3.2],
        },
        {
            "id": 3,
            "type": "LoraLoaderModelOnly",
            "pos": [-1360, 4130],
            "size": [480, 90],
            "flags": {},
            "order": 2,
            "mode": 0,
            "inputs": [{"name": "model", "type": "MODEL", "link": 1}],
            "outputs": [{"name": "MODEL", "type": "MODEL", "links": [2]}],
            "properties": {"Node name for S&R": "LoraLoaderModelOnly"},
            "widgets_values": ["pika_h3_flex_ref2va_v1_bf16.safetensors", 1.0],
        },
        {
            "id": 4,
            "type": "H3StreamedBlocks",
            "pos": [-1360, 4260],
            "size": [480, 270],
            "flags": {},
            "order": 3,
            "mode": 0,
            "inputs": [{"name": "model", "type": "MODEL", "link": 2}],
            "outputs": [{"name": "MODEL", "type": "MODEL", "links": [3]}],
            "properties": {"Node name for S&R": "H3StreamedBlocks"},
            "widgets_values": [8192, 8192, 8192, 4096, 0, 8192, "streamed (chunked GEMM, ~1e-6 fp32 diffs)", "bf16 (exact)", True, False, False],
        },
        {
            "id": 5,
            "type": "H3ClipLoaderAny",
            "pos": [-1360, 4570],
            "size": [480, 110],
            "flags": {},
            "order": 4,
            "mode": 0,
            "inputs": [],
            "outputs": [{"name": "CLIP", "type": "CLIP", "links": [4]}],
            "properties": {"Node name for S&R": "H3ClipLoaderAny"},
            "widgets_values": ["qwen3vl_32b_minimax_h3-Q2_K_M.gguf", "minimax", "(auto)"],
        },
        {
            "id": 6,
            "type": "VAELoader",
            "pos": [-1360, 4720],
            "size": [480, 70],
            "flags": {},
            "order": 5,
            "mode": 0,
            "inputs": [],
            "outputs": [{"name": "VAE", "type": "VAE", "links": [5, 7]}],
            "properties": {"Node name for S&R": "VAELoader"},
            "widgets_values": ["minimax_h3_video_vae_fp16.safetensors"],
        },
        {
            "id": 7,
            "type": "VAELoader",
            "pos": [-1360, 4830],
            "size": [480, 70],
            "flags": {},
            "order": 6,
            "mode": 0,
            "inputs": [],
            "outputs": [{"name": "VAE", "type": "VAE", "links": [6, 8]}],
            "properties": {"Node name for S&R": "VAELoader"},
            "widgets_values": ["minimax_h3_audio_vae_fp32.safetensors"],
        },
        {
            "id": 8,
            "type": "ManualSigmas",
            "pos": [-1360, 4940],
            "size": [480, 90],
            "flags": {},
            "order": 7,
            "mode": 0,
            "inputs": [],
            "outputs": [{"name": "SIGMAS", "type": "SIGMAS", "links": [9]}],
            "title": "Pika H3 Flex 6-Step Sigmas",
            "properties": {"Node name for S&R": "ManualSigmas"},
            "widgets_values": ["1.0, 0.972973, 0.923077, 0.8, 0.571429, 0.333333, 0.0"],
        },
        {
            "id": 9,
            "type": "MiniMaxH3Extender",
            "pos": [-820, 4000],
            "size": [1500, 1200],
            "flags": {},
            "order": 8,
            "mode": 0,
            "inputs": [
                {"name": "model", "type": "MODEL", "link": 3},
                {"name": "clip", "type": "CLIP", "link": 4},
                {"name": "vae", "type": "VAE", "link": 5},
                {"name": "audio_vae", "shape": 7, "type": "VAE", "link": 6},
                {"name": "sigmas", "shape": 7, "type": "SIGMAS", "link": 9},
            ],
            "outputs": [
                {"name": "cache", "type": "H3_MOTION_DISK_CACHE", "links": [10]},
                {"name": "clip_count", "type": "INT", "links": []},
                {"name": "validated_count", "type": "INT", "links": []},
                {"name": "status", "type": "STRING", "links": []},
                {"name": "cache_size_mb", "type": "FLOAT", "links": []},
                {"name": "build", "type": "STRING", "links": []},
            ],
            "properties": {"Node name for S&R": "MiniMaxH3Extender"},
            "widgets_values": [
                "full_batch",
                864,
                480,
                "match",
                6,
                "lcm",
                "simple",
                1.0,
                "22",
                0,
                json.dumps(
                    {
                        "version": 2,
                        "generation_mode": "ref2va",
                        "motion_context": True,
                        "clips": [
                            {"id": "clip_1", "name": "Segment 1 (0-6.6s)", "prompt": "2D Japanese anime style. <Subject 1> from <Picture 1> walks onto a moonlit balcony overlooking a glowing city, hair lifting in the night breeze.", "seed": 10101, "seed_mode": "fixed", "duration": 6.6, "validated": False},
                            {"id": "clip_2", "name": "Segment 2 (6.6-13.2s)", "prompt": "Continuing seamlessly, <Subject 1> leans on the balcony railing, turns toward the camera, and speaks softly in Japanese, <d>[Japanese] やっとここまで来たね。</d>", "seed": 20202, "seed_mode": "fixed", "duration": 6.6, "validated": False},
                            {"id": "clip_3", "name": "Segment 3 (13.2-19.8s, >15s Baseline!)", "prompt": "Continuing seamlessly, the camera pulls out slowly into a wide anime establishing shot as fireworks bloom above <Subject 1> and the skyline.", "seed": 30303, "seed_mode": "fixed", "duration": 6.6, "validated": False},
                        ],
                    }
                ),
                "manual",
                0.4,
                json.dumps({"version": 2, "refs": [None] * 9}),
                "ref2va",
                True,
                False,
                1.5,
                4,
                0.3,
            ],
        },
        {
            "id": 10,
            "type": "MiniMaxH3MotionContextDiskFinalDecode",
            "pos": [740, 4000],
            "size": [680, 900],
            "flags": {},
            "order": 9,
            "mode": 0,
            "inputs": [
                {"name": "cache", "type": "H3_MOTION_DISK_CACHE", "link": 10},
                {"name": "vae", "type": "VAE", "link": 7},
                {"name": "audio_vae", "type": "VAE", "link": 8},
            ],
            "outputs": [{"name": "video", "type": "VIDEO", "links": [11]}],
            "properties": {"Node name for S&R": "MiniMaxH3MotionContextDiskFinalDecode"},
            "widgets_values": [24, "04_Anime_LongScene_Base", "", "H.264", 16, "fast", "192k", True, False, False, ""],
        },
        {
            "id": 11,
            "type": "GetVideoComponents",
            "pos": [1480, 4000],
            "size": [280, 130],
            "flags": {},
            "order": 10,
            "mode": 0,
            "inputs": [{"name": "video", "type": "VIDEO", "link": 11}],
            "outputs": [
                {"name": "images", "type": "IMAGE", "links": [12]},
                {"name": "audio", "type": "AUDIO", "links": [13]},
                {"name": "fps", "type": "FLOAT", "links": []},
            ],
            "properties": {"Node name for S&R": "GetVideoComponents"},
        },
        {
            "id": 12,
            "type": "UpscaleModelLoader",
            "pos": [1480, 4180],
            "size": [340, 70],
            "flags": {},
            "order": 11,
            "mode": 0,
            "inputs": [],
            "outputs": [{"name": "UPSCALE_MODEL", "type": "UPSCALE_MODEL", "links": [14]}],
            "title": "Anime 2K Linework Upscaler (<0.8 GB VRAM)",
            "properties": {"Node name for S&R": "UpscaleModelLoader"},
            "widgets_values": ["RealESRGAN_x4plus_anime_6B.pth"],
        },
        {
            "id": 13,
            "type": "ImageUpscaleWithModel",
            "pos": [1860, 4000],
            "size": [280, 80],
            "flags": {},
            "order": 12,
            "mode": 0,
            "inputs": [
                {"name": "upscale_model", "type": "UPSCALE_MODEL", "link": 14},
                {"name": "image", "type": "IMAGE", "link": 12},
            ],
            "outputs": [{"name": "IMAGE", "type": "IMAGE", "links": [15]}],
            "properties": {"Node name for S&R": "ImageUpscaleWithModel"},
        },
        {
            "id": 14,
            "type": "ImageScale",
            "pos": [2180, 4000],
            "size": [280, 130],
            "flags": {},
            "order": 13,
            "mode": 0,
            "inputs": [{"name": "image", "type": "IMAGE", "link": 15}],
            "outputs": [{"name": "IMAGE", "type": "IMAGE", "links": [16]}],
            "title": "Downsample 4x -> Crisp 1080p/2K",
            "properties": {"Node name for S&R": "ImageScale"},
            "widgets_values": ["lanczos", 1920, 1080, "disabled"],
        },
        {
            "id": 15,
            "type": "CreateVideo",
            "pos": [2500, 4000],
            "size": [280, 170],
            "flags": {},
            "order": 14,
            "mode": 0,
            "inputs": [
                {"name": "images", "type": "IMAGE", "link": 16},
                {"name": "audio", "shape": 7, "type": "AUDIO", "link": 13},
            ],
            "outputs": [{"name": "VIDEO", "type": "VIDEO", "links": [17]}],
            "properties": {"Node name for S&R": "CreateVideo"},
            "widgets_values": [24, "auto", "sRGB", "auto", "none"],
        },
        {
            "id": 16,
            "type": "SaveVideo",
            "pos": [2820, 4000],
            "size": [780, 560],
            "flags": {},
            "order": 15,
            "mode": 0,
            "inputs": [{"name": "video", "type": "VIDEO", "link": 17}],
            "outputs": [{"name": "video", "type": "VIDEO", "links": None}],
            "properties": {"Node name for S&R": "SaveVideo"},
            "widgets_values": ["video/04_Anime_LongScene_1080p", "auto", "auto", "auto"],
        },
    ],
    "links": [
        [1, 2, 0, 3, 0, "MODEL"],
        [2, 3, 0, 4, 0, "MODEL"],
        [3, 4, 0, 9, 0, "MODEL"],
        [4, 5, 0, 9, 1, "CLIP"],
        [5, 6, 0, 9, 2, "VAE"],
        [6, 7, 0, 9, 3, "VAE"],
        [7, 6, 0, 10, 1, "VAE"],
        [8, 7, 0, 10, 2, "VAE"],
        [9, 8, 0, 9, 4, "SIGMAS"],
        [10, 9, 0, 10, 0, "H3_MOTION_DISK_CACHE"],
        [11, 10, 0, 11, 0, "VIDEO"],
        [12, 11, 0, 13, 1, "IMAGE"],
        [13, 11, 1, 15, 1, "AUDIO"],
        [14, 12, 0, 13, 0, "UPSCALE_MODEL"],
        [15, 13, 0, 14, 0, "IMAGE"],
        [16, 14, 0, 15, 0, "IMAGE"],
        [17, 15, 0, 16, 0, "VIDEO"],
    ],
    "groups": [],
    "config": {},
    "extra": {"ds": {"scale": 0.45, "offset": [1600, -3700]}},
    "version": 0.4,
}

# 5. Workflow 05: Seamless Infinite Anime Loop (MiniMaxH3Loop + MiniMaxH3LoopDecode)
wf05 = copy.deepcopy(
    base_pika_flex_r2v_graph(
        title_note=(
            "## Workflow 05: Seamless Infinite Anime Character Idle / Scene Loop\n"
            "- Uses `ComfyUI-MiniMaxH3-Loop` (`MiniMaxH3Loop` circular padding + `MiniMaxH3LoopDecode` wrapped audio-visual decode).\n"
            "- Ideal for visual novel character idles, VTuber/stream backdrops, and Wallpaper Engine anime loops.\n"
            "- `views = 1, rotate = True` keeps RTX 2070 8GB VRAM fast while eliminating seam jumps."
        ),
        prompt_text=(
            "subject_definitions:\n"
            "<Subject 1> is the 2D anime character in <Picture 1>, maintaining exact face, hairstyle, outfit, and cel shading.\n\n"
            "summary:\n"
            "[reference generation] A seamless, infinitely looping static-camera anime portrait of <Subject 1> breathing gently as cherry blossom petals and hair sway in a steady breeze.\n\n"
            "retention_analysis:\n"
            "<Subject 1> (appears in [Shot 1]): fully_preserved - character appearance, linework, and color palette from <Picture 1> remain locked throughout the loop.\n\n"
            "detailed_description:\n"
            "Clean 2D Japanese anime visual-novel illustration brought to life with subtle rhythmic motion on twos and warm spring sunlight.\n"
            "[Shot 1] Static medium shot of <Subject 1> looking calmly toward the viewer with a gentle smile, blinking softly once as strands of hair, ribbon ends, and pink sakura petals drift continuously across the frame in a smooth periodic rhythm with no camera pan or zoom.\n\n"
            "overall_soundscape:\n"
            "Steady, soothing spring breeze rustling leaves and distant wind chimes.\n\n"
            "non_diegetic_music:\n"
            "Warm ambient music-box chords holding a steady, loop-friendly harmonic pad."
        ),
        filename_prefix="video/05_Anime_Seamless_Loop",
        megapixels=0.4,
        duration_sec=4.5,
    )
)
# Patch wf05 to insert MiniMaxH3Loop (id 23) after H3StreamedBlocks (id 4) and replace VAEDecode/VAEDecodeAudio with MiniMaxH3LoopDecode (id 24)
wf05["nodes"] = [n for n in wf05["nodes"] if n["id"] not in (19, 20)]
for n in wf05["nodes"]:
    if n["id"] == 4:
        n["outputs"][0]["links"] = [30]
    elif n["id"] == 14:
        n["inputs"][0]["link"] = 31
    elif n["id"] == 18:
        n["outputs"][0]["links"] = [32]
    elif n["id"] == 21:
        n["inputs"][0]["link"] = 33
        n["inputs"][1]["link"] = 34
wf05["nodes"].extend(
    [
        {
            "id": 23,
            "type": "MiniMaxH3Loop",
            "pos": [-900, 5450],
            "size": [360, 120],
            "flags": {},
            "order": 12,
            "mode": 0,
            "inputs": [{"name": "model", "type": "MODEL", "link": 30}],
            "outputs": [{"name": "MODEL", "type": "MODEL", "links": [31]}],
            "title": "MiniMax H3 Seamless Loop Patch",
            "properties": {"Node name for S&R": "MiniMaxH3Loop"},
            "widgets_values": [1, 1, True],
        },
        {
            "id": 24,
            "type": "MiniMaxH3LoopDecode",
            "pos": [370, 4880],
            "size": [260, 130],
            "flags": {},
            "order": 18,
            "mode": 0,
            "inputs": [
                {"name": "samples", "type": "LATENT", "link": 32},
                {"name": "vae", "type": "VAE", "link": 14},
                {"name": "audio_vae", "type": "VAE", "link": 15},
            ],
            "outputs": [
                {"name": "IMAGE", "type": "IMAGE", "links": [33]},
                {"name": "AUDIO", "type": "AUDIO", "links": [34]},
            ],
            "title": "MiniMax H3 Seamless Loop Decode",
            "properties": {"Node name for S&R": "MiniMaxH3LoopDecode"},
            "widgets_values": [1],
        },
    ]
)
wf05["links"] = [l for l in wf05["links"] if l[0] not in (3, 14, 15, 21, 22, 23, 24)]
wf05["links"].extend(
    [
        [30, 4, 0, 23, 0, "MODEL"],
        [31, 23, 0, 14, 0, "MODEL"],
        [32, 18, 0, 24, 0, "LATENT"],
        [14, 5, 0, 24, 1, "VAE"],
        [15, 6, 0, 24, 2, "VAE"],
        [33, 24, 0, 21, 0, "IMAGE"],
        [34, 24, 1, 21, 1, "AUDIO"],
    ]
)

WORKFLOW_FILES = {
    "01_anime_character_sheet_pika_flex_r2v.json": wf01,
    "02_anime_sakuga_motion_lab_r2v.json": wf02,
    "03_anime_character_swap_edit_r2v.json": wf03,
    "04_anime_long_video_extender_2k_r2v.json": wf04,
    "05_anime_seamless_loop_r2v.json": wf05,
}

for fname, data in WORKFLOW_FILES.items():
    for d in (SUITE_WF_DIR, COMFY_WF_DIR):
        out = d / fname
        out.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {fname}")
