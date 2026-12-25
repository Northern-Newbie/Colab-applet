import type {
  ColabTelemetry,
  DiagnosisResult,
  DriveModelItem,
  RenderJob,
  SetupStage,
} from '../types/studio';
import { DEFAULT_H3_SETTINGS, compileRef2VaPrompt } from './h3WorkflowBuilder';

export const INITIAL_SETUP_STAGES: SetupStage[] = [
  {
    id: 'env',
    number: '01',
    title: 'CUDA & Native BF16 Verification',
    description: 'Confirms Colab L4/A100 GPU compute capability (sm_80+/sm_89+) and mounts Drive cache.',
    status: 'pending',
  },
  {
    id: 'comfyui',
    number: '02',
    title: 'ComfyUI Core & Runtime Dependencies',
    description: 'Clones ComfyUI into /content/ComfyUI and installs matching Torch / PyAV requirements.',
    status: 'pending',
  },
  {
    id: 'nodes',
    number: '03',
    title: 'MiniMax H3 & VideoHelperSuite Nodes',
    description: 'Installs VideoHelperSuite, safetensors, PyAV, and MiniMax H3 Ref2VA custom nodes.',
    status: 'pending',
  },
  {
    id: 'weights',
    number: '04',
    title: 'Pruned H3 DiT, VAEs & Qwen3-VL Cache Link',
    description: 'Symlinks /content/ComfyUI/models to Google Drive cache for FP8/INT8 H3 checkpoints.',
    status: 'pending',
  },
  {
    id: 'config',
    number: '05',
    title: 'BF16 UNet, --fast & Native VAE Guard',
    description: 'Enforces native --bf16-unet and --fast while letting Video VAE run in fast FP16/BF16 and Audio VAE in FP32.',
    status: 'pending',
  },
  {
    id: 'smoke',
    number: '06',
    title: 'ComfyUI Launch & API Health Check',
    description: 'Starts ComfyUI headless on 127.0.0.1:8188 and verifies /system_stats & /object_info.',
    status: 'pending',
  },
];

export const SANDBOX_TELEMETRY: ColabTelemetry = {
  gpuName: 'NVIDIA L4 (24 GB Ada Lovelace)',
  vramUsedMb: 14820,
  vramTotalMb: 23034,
  ramUsedGb: 21.4,
  ramTotalGb: 53.0,
  diskFreeGb: 142.8,
  bf16Supported: true,
  comfyRunning: true,
  comfyPort: 8188,
  comfyFlags: ['--lowvram', '--bf16-unet', '--fast', 'fp8_matrix_mult', 'cublas_ops', '--reserve-vram', '1.0'],
  setupState: 'completed',
  activeStageId: null,
  driveMounted: true,
  installedNodes: [
    'ComfyUI-VideoHelperSuite',
    'ComfyUI-MiniMaxH3-Nodes',
    'ComfyUI-KJNodes',
    'Comfy-WaveSpeed',
    'ComfyUI-H3StudioPost',
    'ComfyUI-GGUF',
  ],
  installedModels: [
    'diffusion_models/Minimax-h3_Singularity_x_10Eros-Max_PRISM_int8.safetensors',
    'text_encoders/qwen3vl_32b_minimax_h3_int8_convrot.safetensors',
    'vae/minimax_h3_video_vae_fp16.safetensors',
    'vae/minimax_h3_audio_vae_fp32.safetensors',
    'loras/pika_h3_flex_ref2va_v1_bf16.safetensors',
    'loras/minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors',
    'upscale_models/RealESRGAN_x4plus_anime_6B.pth',
  ],
  agentVersion: '1.3.2',
  downloadState: 'idle',
  downloadMessage: '',
  weightsOnLocalSsd: false,
  stageState: 'idle',
  stageMessage: '',
  sageAttentionInstalled: true,
  fbCacheInstalled: true,
  audioNormalizerInstalled: true,
};

export const SANDBOX_DRIVE_MODELS: DriveModelItem[] = [
  {
    path: '/content/drive/MyDrive/MiniMax-H3/diffusion_models/Minimax-h3_Singularity_x_10Eros-Max_PRISM_int8.safetensors',
    relativePath: 'MiniMax-H3/diffusion_models/Minimax-h3_Singularity_x_10Eros-Max_PRISM_int8.safetensors',
    name: 'Minimax-h3_Singularity_x_10Eros-Max_PRISM_int8.safetensors',
    sizeMb: 20480.0,
    suggestedCategory: 'diffusion_models',
    linked: false,
    linkedTarget: null,
  },
  {
    path: '/content/drive/MyDrive/MiniMax-H3/text_encoders/qwen3vl_32b_minimax_h3_int8_convrot.safetensors',
    relativePath: 'MiniMax-H3/text_encoders/qwen3vl_32b_minimax_h3_int8_convrot.safetensors',
    name: 'qwen3vl_32b_minimax_h3_int8_convrot.safetensors',
    sizeMb: 32768.0,
    suggestedCategory: 'text_encoders',
    linked: true,
    linkedTarget: 'text_encoders/qwen3vl_32b_minimax_h3_int8_convrot.safetensors',
  },
  {
    path: '/content/drive/MyDrive/MiniMax-H3/vae/minimax_h3_audio_vae_fp32.safetensors',
    relativePath: 'MiniMax-H3/vae/minimax_h3_audio_vae_fp32.safetensors',
    name: 'minimax_h3_audio_vae_fp32.safetensors',
    sizeMb: 612.4,
    suggestedCategory: 'vae',
    linked: true,
    linkedTarget: 'vae/minimax_h3_audio_vae_fp32.safetensors',
  },
];

export const SANDBOX_COMFY_LOGS: string[] = [
  '[11:42:04] Launching ComfyUI: python3 /content/ComfyUI/main.py --listen 127.0.0.1 --port 8188 --lowvram --bf16-unet --fp32-vae --reserve-vram 1.5',
  '[11:42:08] Total VRAM 23034 MB, total RAM 54272 MB | Device: cuda:0 NVIDIA L4 : cudaMallocAsync',
  '[11:42:11] Native bfloat16 Tensor Core acceleration enabled (sm_89).',
  '[11:42:15] Loaded custom nodes: ComfyUI-VideoHelperSuite, ComfyUI-MiniMaxH3-Nodes',
  '[11:42:17] Starting server at http://127.0.0.1:8188',
  '[11:44:02] got prompt: H3_Colab_Ref2VA (720p, 16:9, 121 frames, 32000 Hz stereo audio)',
  '[11:44:19] Requested to load Qwen3VL32BTextEncoder -> loaded FP8 with block offload (14.2 GB)',
  '[11:45:01] Requested to load MiniMaxH3DiT -> weight dtype torch.float8_e4m3fn, compute dtype torch.bfloat16',
  '[11:46:44] KSampler step 6/6 complete (103.2s total, 17.2s/it, zero NaN latents detected)',
  '[11:47:01] VAEDecode (Video BF16) complete: 121 frames [1280x720]',
  '[11:47:06] VAEDecodeAudio (Audio FP32) complete: finite stereo waveform @ 32000 Hz, peak 0.89',
  '[11:47:09] SaveVideo muxed H.264 + AAC cleanly -> /content/ComfyUI/output/H3_Colab_Ref2VA_00001_.mp4',
];

export const SANDBOX_ERROR_LOG_SAMPLE = `[11:51:12] Launching ComfyUI: python3 /content/ComfyUI/main.py --listen 127.0.0.1 --port 8188 --normalvram --force-fp16
[11:51:16] Total VRAM 23034 MB, total RAM 54272 MB | Device: cuda:0 NVIDIA L4
[11:52:01] got prompt: H3_Colab_Ref2VA (768p, 16:9, 121 frames, 32000 Hz stereo audio)
[11:52:29] model weight dtype torch.float16, manual cast: None
[11:52:48] UserWarning: Mismatch dtype between input and weight: input dtype = struct c10::Half, weight dtype = float ... return torch.rms_norm(...)
[11:54:12] CUDA out of memory. Tried to allocate 2.40 GiB. GPU 0 has a total capacity of 22.49 GiB of which 1.12 GiB is free.
[11:54:19] VAEDecodeAudio: warning — non-finite values detected in decoded audio tensor (NaN count: 48120)
[11:54:21] [aac @ 0x7f9a2c0] Input contains (near) NaN/+-Inf
[11:54:21] RuntimeError: avcodec_send_frame() returned 22 (EINVAL) in /content/ComfyUI/comfy_api/latest/_input_impl/video_types.py:1538`;

export const SANDBOX_SETUP_LOGS: string[] = [
  '[11:39:10] === Starting stage: env ===',
  '[11:39:11] GPU: NVIDIA L4 (23034 MB VRAM, BF16=True)',
  '[11:39:12] Google Drive cache verified at /content/drive/MyDrive/MiniMaxH3_Cache',
  '[11:39:14] === Starting stage: comfyui ===',
  '[11:39:28] Cloned ComfyUI into /content/ComfyUI and verified Torch 2.6 + CUDA 12.4',
  '[11:39:42] === Starting stage: nodes ===',
  '[11:39:55] Installed ComfyUI-VideoHelperSuite, huggingface_hub, av, safetensors',
  '[11:40:01] === Starting stage: weights ===',
  '[11:40:03] Symlinked diffusion_models, vae, text_encoders, loras -> Drive cache (5 cached weights found)',
  '[11:40:04] === Starting stage: config ===',
  '[11:40:04] Verified native --bf16-unet and --fp32-vae launch flags (no --force-fp16)',
  '[11:40:05] === Starting stage: smoke ===',
  '[11:40:17] ComfyUI API is healthy and ready on port 8188',
  '[11:40:17] === Setup completed successfully ===',
];

export const SANDBOX_INITIAL_JOBS: RenderJob[] = [
  {
    id: 'job-demo-1',
    promptId: 'c9e4f1a2-7b12-4091-a8d0-112233445566',
    createdAt: '11:47:09',
    status: 'completed',
    progressStep: 6,
    totalSteps: 6,
    currentNode: 'SaveVideo',
    compiledPrompt: compileRef2VaPrompt(DEFAULT_H3_SETTINGS),
    settings: DEFAULT_H3_SETTINGS,
    outputFilename: 'H3_Colab_Ref2VA_00001_.mp4',
    durationRenderedSec: 127,
    hasAudio: true,
    isSimulated: true,
  },
];

export const SANDBOX_FALLBACK_DIAGNOSIS: DiagnosisResult = {
  summary: 'Colab L4 ran with --force-fp16 and --normalvram, causing DiT FP16 overflow (NaN audio) and a 2.4 GiB VRAM OOM spike.',
  rootCause:
    'MiniMax H3 DiT internal activations exceed FP16 limits (±65,504), producing NaN latents when forced into FP16. Those NaN latents decode into non-finite audio samples, which FFmpeg AAC rejects with EINVAL (22). Simultaneously, --normalvram on a 24 GB L4 leaves insufficient headroom when Qwen3-VL and the 20B pruned DiT swap.',
  severity: 'high',
  affectedComponent: 'ComfyUI Launch Flags & Audio Muxer',
  steps: [
    'Switch ComfyUI off --force-fp16 to native --bf16-unet (supported natively on Colab L4 Ada Lovelace and A100).',
    'Enable --lowvram with --reserve-vram 1.5 and --fp32-vae to keep 24 GB VRAM headroom stable.',
    'Add a finite-value guard (torch.nan_to_num + clamp) before AAC audio framing in video_types.py as a permanent safety net.',
  ],
  proposals: [
    {
      id: 'prop-restart-bf16',
      title: 'Restart ComfyUI with Native BF16 + LowVRAM Reserve',
      rationale: 'Removes --force-fp16, enables native --bf16-unet + --fp32-vae, and sets --lowvram --reserve-vram 1.5 for 24 GB L4 stability.',
      actionType: 'restart_comfy',
      comfyOptions: {
        vramMode: 'lowvram',
        bf16Unet: true,
        fp32Vae: true,
        reserveVramGb: 1.5,
        previewMethod: 'auto',
      },
    },
    {
      id: 'prop-patch-videotypes',
      title: 'Add Audio Waveform NaN Sanitizer Guard',
      rationale: 'Prevents stray non-finite samples from crashing FFmpeg AAC muxing at the end of a render.',
      actionType: 'patch_file',
      filePath: '/content/ComfyUI/comfy_api/latest/_input_impl/video_types.py',
      originalSnippet: 'frame = av.AudioFrame.from_ndarray(audio_np, format="fltp", layout=layout)',
      patchedSnippet:
        'audio_np = np.clip(np.nan_to_num(audio_np, nan=0.0, posinf=1.0, neginf=-1.0), -1.0, 1.0)\nframe = av.AudioFrame.from_ndarray(audio_np, format="fltp", layout=layout)',
      newFileContent:
        '# Patched audio waveform guard inside video_types.py\n# Ensures finite clamped float32 audio prior to av.AudioFrame.from_ndarray\n',
    },
  ],
};
