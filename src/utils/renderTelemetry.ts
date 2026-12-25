import type {
  ColabTelemetry,
  ComfyLaunchOptions,
  H3GenerationSettings,
  RenderPhase,
} from '../types/studio';
import { resolveDimensions, snapH3Frames } from './h3WorkflowBuilder';

export interface LiveComfyProgress {
  phase: RenderPhase;
  phaseLabel: string;
  step: number;
  totalSteps: number;
  percent: number;
  secPerIter?: number;
  elapsedText?: string;
  etaText?: string;
  etaSeconds?: number;
}

export interface L4RuntimeEstimate {
  secPerIter: number;
  samplingSec: number;
  vaeAndOverheadSec: number;
  totalSingleTakeSec: number;
  totalBatchSec: number;
  formattedSingle: string;
  formattedBatch: string;
  vramRisk: 'safe' | 'moderate' | 'high';
  riskLabel: string;
  tip: string | null;
}

const ANSI_RE = /\x1b\[[0-9;]*[A-Za-z]/g;

export function formatDurationShort(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe < 60) return `${safe}s`;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  return secs > 0 ? `${mins}m ${String(secs).padStart(2, '0')}s` : `${mins}m`;
}

function parseClockToSeconds(clockStr: string): number | undefined {
  const trimmed = clockStr.trim();
  if (!trimmed || trimmed === '?') return undefined;
  const parts = trimmed.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return undefined;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return undefined;
}

/**
 * Parses the tail of ComfyUI's stdout log (`comfyui.log`) for the currently executing
 * MiniMax H3 prompt to extract exact pipeline phase, step k/N, s/it speed, and ETA.
 */
export function parseLiveComfyProgress(
  logLines: string[],
  fallbackTotalSteps = 8
): LiveComfyProgress | null {
  if (!Array.isArray(logLines) || logLines.length === 0) return null;

  // Normalize ANSI codes and split carriage-return tqdm updates into ordered entries
  const segments: string[] = [];
  for (const rawLine of logLines) {
    if (typeof rawLine !== 'string') continue;
    const clean = rawLine.replace(ANSI_RE, '');
    const parts = clean.split('\r');
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed) segments.push(trimmed);
    }
  }
  if (segments.length === 0) return null;

  // Slice strictly to the current active prompt (after the last completed prompt)
  let startIdx = 0;
  for (let i = segments.length - 1; i >= 0; i -= 1) {
    if (/Prompt executed in\s+\d/i.test(segments[i])) {
      startIdx = i + 1;
      break;
    }
    if (/got prompt/i.test(segments[i])) {
      startIdx = i;
      break;
    }
  }

  const activeSegments = segments.slice(startIdx);
  if (activeSegments.length === 0) return null;

  let phase: RenderPhase = 'encoding';
  let phaseLabel = 'Qwen3-VL Prompt & Ref Encoding';
  let step = 0;
  let totalSteps = Math.max(1, fallbackTotalSteps);
  let percent = 8;
  let secPerIter: number | undefined;
  let elapsedText: string | undefined;
  let etaText: string | undefined;
  let etaSeconds: number | undefined;

  const tqdmRe =
    /(\d+)%\|[^|]*\|\s*(\d+)\/(\d+)\s*\[([^<\]]+)<([^,\]]+)(?:,\s*([\d.]+)\s*(s\/it|it\/s))?/;

  for (const seg of activeSegments) {
    if (/Qwen3VL|CLIPLoader|MiniMaxH3ReferenceToVideo/i.test(seg)) {
      phase = 'encoding';
      phaseLabel = 'Qwen3-VL Prompt & Ref Encoding';
      percent = Math.max(percent, 10);
    }

    if (/Requested to load MiniMaxH3\b|Model MiniMaxH3 prepared|Model Initializing/i.test(seg)) {
      phase = 'loading_dit';
      phaseLabel = /Model Initializing/i.test(seg)
        ? 'Initializing MiniMax H3 DiT Kernels'
        : 'Loading MiniMax H3 DiT into VRAM';
      percent = Math.max(percent, 15);
    }

    const m = tqdmRe.exec(seg);
    if (m) {
      const parsedStep = Number(m[2]);
      const parsedTotal = Number(m[3]);
      if (Number.isFinite(parsedTotal) && parsedTotal > 0) {
        totalSteps = parsedTotal;
        step = Math.min(parsedTotal, Math.max(0, parsedStep));
      }
      elapsedText = m[4]?.trim();
      const rawRemaining = m[5]?.trim();
      const parsedRemainingSec = rawRemaining ? parseClockToSeconds(rawRemaining) : undefined;

      if (m[6] && m[7]) {
        const rateVal = Number(m[6]);
        if (Number.isFinite(rateVal) && rateVal > 0) {
          secPerIter = m[7] === 'it/s' ? Number((1 / rateVal).toFixed(2)) : Number(rateVal.toFixed(2));
        }
      }

      if (parsedRemainingSec !== undefined) {
        etaSeconds = parsedRemainingSec;
        etaText = parsedRemainingSec > 0 ? `~${formatDurationShort(parsedRemainingSec)} left` : 'Finishing sampling';
      } else if (secPerIter && totalSteps > step) {
        const calc = Math.round((totalSteps - step) * secPerIter);
        etaSeconds = calc;
        etaText = `~${formatDurationShort(calc)} left`;
      }

      // Map sampling progress cleanly across 18% -> 82% of overall render pipeline
      const sampleFrac = totalSteps > 0 ? step / totalSteps : 0;
      percent = Math.round(18 + sampleFrac * 64);

      if (/Model Initializing \.\.\./i.test(seg) && step === 0) {
        phase = 'loading_dit';
        phaseLabel = 'Initializing MiniMax H3 DiT Kernels';
      } else {
        phase = 'sampling';
        phaseLabel = `Sampling DiT (${step}/${totalSteps})`;
      }
    }

    if (/MiniMaxH3AudioVAE|VAEDecodeAudio/i.test(seg)) {
      phase = 'audio_vae';
      phaseLabel = 'Audio VAE Decode (32 kHz FP32)';
      step = totalSteps;
      percent = Math.max(percent, 86);
      etaText = '~15s–45s left';
      etaSeconds = 30;
    }

    if (/MiniMaxH3VideoVAE|VAEDecode\b(?!Audio)/i.test(seg)) {
      phase = 'video_vae';
      phaseLabel = 'Video VAE Decode';
      step = totalSteps;
      percent = Math.max(percent, 92);
      etaText = 'Decoding video frames';
      etaSeconds = undefined;
    }

    if (/ImageUpscaleWithModel|UpscaleModelLoader|ImageScale/i.test(seg)) {
      phase = 'upscaling';
      phaseLabel = 'Post-DiT 1080p Upscaling';
      step = totalSteps;
      percent = Math.max(percent, 96);
      etaText = '~10s left';
      etaSeconds = 10;
    }

    if (/SaveVideo|CreateVideo/i.test(seg)) {
      phase = 'muxing';
      phaseLabel = 'Muxing H.264 + AAC MP4';
      step = totalSteps;
      percent = 98;
      etaText = 'Finalizing MP4';
      etaSeconds = 5;
    }
  }

  return {
    phase,
    phaseLabel,
    step,
    totalSteps,
    percent: Math.min(99, Math.max(5, percent)),
    secPerIter,
    elapsedText,
    etaText,
    etaSeconds,
  };
}

/**
 * Calibrated NVIDIA L4 (24 GB Ada Lovelace) runtime & VRAM estimator for MiniMax H3 PRISM.
 * Calibrated against real Colab L4 telemetry:
 *  - 864x480, 124 frames (5s), match ref -> ~12.9 s/it
 *  - 704x704, 362 frames (15s), match ref -> ~90.7 s/it
 */
export function estimateL4RenderProfile(
  settings: H3GenerationSettings,
  telemetry: ColabTelemetry | null,
  launchOptions: ComfyLaunchOptions,
  hasImageReferences: boolean
): L4RuntimeEstimate {
  const { width, height } = resolveDimensions(settings.resolution, settings.aspectRatio);
  const frames = snapH3Frames(settings.durationSeconds, settings.fps);

  const baselineVolume = 864 * 480 * 124; // 51,425,280 pixel-frames
  const volume = width * height * frames;
  const volumeRatio = Math.max(0.5, volume / baselineVolume);

  // Super-linear attention scaling calibrated to both L4 empirical anchor points
  let secPerIter = 12.9 * Math.pow(volumeRatio, 1.56);

  // Reference fidelity impact when reference images are attached
  if (settings.fidelityStrategy === 'max' && hasImageReferences) {
    secPerIter *= 2.8;
  }

  // Acceleration / chunking / solver multipliers
  if (settings.useSageAttentionPatch || launchOptions.useSageAttention) {
    secPerIter *= 0.78;
  }
  if (launchOptions.fastMode) {
    secPerIter *= 0.94;
  }
  if (launchOptions.fastMode && launchOptions.fastFp8Matmul) {
    secPerIter *= 0.89;
  }
  if (settings.fbCacheThreshold > 0) {
    if (settings.fbCacheThreshold >= 0.18) {
      secPerIter *= 0.54;
    } else if (settings.fbCacheThreshold >= 0.1) {
      secPerIter *= 0.65;
    } else {
      secPerIter *= 0.78;
    }
  }
  if (settings.cfg > 1.01) {
    // CFGGuider evaluates both positive + zeroed negative branch per step
    secPerIter *= 1.85;
  }
  if (settings.samplerName === 'heun') {
    secPerIter *= 1.8;
  }
  if (settings.lowVramAttentionChunks === 0) {
    secPerIter *= 0.92;
  } else if (settings.lowVramAttentionChunks === 4) {
    secPerIter *= 1.08;
  }

  // Scale down if running on A100
  const isA100 = Boolean(telemetry?.gpuName && /a100/i.test(telemetry.gpuName));
  if (isA100) {
    secPerIter *= 0.38;
  }

  const isPikaFlex = settings.loraName.toLowerCase().includes('pika_h3_flex');
  const effectiveSteps = isPikaFlex
    ? 6
    : settings.schedulerName === 'manual' && settings.manualSigmas?.trim()
    ? Math.max(2, settings.manualSigmas.split(',').filter((s) => s.trim().length > 0).length - 1)
    : Math.max(2, settings.steps);
  const samplingSec = Math.round(secPerIter * effectiveSteps);

  // Qwen3-VL + DiT loading overhead (faster when staged on local NVMe SSD or using lighter GGUF/Q4/FP8 encoder)
  const isLightTextEncoder = /gguf|q4|q5|int4|fp8/i.test(settings.textEncoder || '');
  const baseDiskSec = telemetry?.weightsOnLocalSsd ? 35 : 85;
  const diskOverheadSec = isLightTextEncoder ? Math.round(baseDiskSec * 0.65) : baseDiskSec;
  const vaeDecodeSec = Math.round((launchOptions.fp32Vae ? 62 : 28) * Math.pow(volumeRatio, 1.12));
  const upscaleSec =
    settings.postUpscale === 'realesrgan_blended_1080p'
      ? Math.round(frames * 0.095)
      : settings.postUpscale === 'realesrgan_anime_1080p'
      ? Math.round(frames * 0.085)
      : settings.postUpscale === 'lanczos_sharpen_1080p'
      ? 4
      : settings.postUpscale === 'lanczos_1080p'
      ? 3
      : 0;

  const vaeAndOverheadSec = diskOverheadSec + vaeDecodeSec + upscaleSec;
  const totalSingleTakeSec = samplingSec + vaeAndOverheadSec;

  const batchCount = Math.max(1, Math.min(4, Math.floor(settings.batchSeedCount || 1)));
  // Subsequent batch seeds reuse Qwen3-VL encoding cache
  const subsequentTakeSec = samplingSec + vaeDecodeSec + upscaleSec + 12;
  const totalBatchSec =
    batchCount === 1 ? totalSingleTakeSec : totalSingleTakeSec + (batchCount - 1) * subsequentTakeSec;

  // Assess L4 VRAM & runtime risk
  let vramRisk: 'safe' | 'moderate' | 'high' = 'safe';
  let riskLabel = isA100 ? 'A100 Fast' : 'L4 Fast & Safe';
  let tip: string | null = null;

  const isHeavyVolume = volumeRatio >= 3.0;
  const isVeryHeavyVolume = volumeRatio >= 4.5 || (settings.resolution !== '480p' && settings.durationSeconds >= 12);

  if (!isA100 && (isVeryHeavyVolume || totalSingleTakeSec >= 1200 || (settings.fidelityStrategy === 'max' && hasImageReferences))) {
    vramRisk = 'high';
    riskLabel = 'Heavy L4 Load';
    if (settings.fidelityStrategy === 'max' && hasImageReferences) {
      tip = 'Max (2048px) ref fidelity is 3×–6× slower on L4. Switch to Match for fast renders.';
    } else if (settings.cfg > 1.01) {
      tip = 'CFG > 1.0 runs 2 passes per step (~1.85× slower). Set CFG = 1.0 for Turbo/fast renders.';
    } else if (settings.resolution !== '480p') {
      tip = 'Use 480p + Post-DiT 1080p Upscale to cut DiT sampling time by ~3–5× on L4.';
    } else if (settings.lowVramAttentionChunks === 0) {
      tip = 'Set LowVRAM Attention Chunks to 2 or 4 for 12s–15s clips to avoid L4 OOM.';
    } else {
      tip = 'Enable FBCache (0.12) or use 4–6 steps with res_multistep for faster L4 renders.';
    }
  } else if (!isA100 && (isHeavyVolume || totalSingleTakeSec >= 420 || launchOptions.fp32Vae)) {
    vramRisk = 'moderate';
    riskLabel = 'Moderate L4 Load';
    if (launchOptions.fp32Vae) {
      tip = 'Turning OFF --fp32-vae in Runtime speeds up Video VAE decode by ~2× (Audio stays FP32).';
    } else if (settings.fbCacheThreshold === 0) {
      tip = 'Enable First-Block Cache (0.12) for ~1.5× faster DiT sampling with minimal quality loss.';
    } else if (!telemetry?.weightsOnLocalSsd) {
      tip = 'Stage weights to Local NVMe SSD in Setup & Runtime to eliminate Drive FUSE stalls.';
    } else if (settings.resolution !== '480p' && settings.steps > 6) {
      tip = 'Try 480p + Detail-Blended 1080p upscale or res_multistep at 4–6 steps.';
    }
  } else if (!telemetry?.weightsOnLocalSsd && batchCount === 1) {
    tip = 'Tip: Stage weights to Local NVMe SSD or enable FBCache + FP8 Matmul for max L4 speed.';
  }

  return {
    secPerIter: Number(secPerIter.toFixed(1)),
    samplingSec,
    vaeAndOverheadSec,
    totalSingleTakeSec,
    totalBatchSec,
    formattedSingle: `~${formatDurationShort(totalSingleTakeSec)}`,
    formattedBatch: `~${formatDurationShort(totalBatchSec)}`,
    vramRisk,
    riskLabel,
    tip,
  };
}
