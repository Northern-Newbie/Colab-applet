import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateL4RenderProfile,
  formatDurationShort,
  parseLiveComfyProgress,
} from './renderTelemetry';
import { DEFAULT_H3_SETTINGS } from './h3WorkflowBuilder';
import type { ColabTelemetry, ComfyLaunchOptions } from '../types/studio';

const BASE_LAUNCH: ComfyLaunchOptions = {
  vramMode: 'lowvram',
  bf16Unet: true,
  fp32Vae: false,
  fastMode: true,
  fastFp8Matmul: false,
  useSageAttention: false,
  reserveVramGb: 1.0,
  previewMethod: 'auto',
};

const L4_TELEMETRY: ColabTelemetry = {
  gpuName: 'NVIDIA L4',
  vramUsedMb: 12000,
  vramTotalMb: 23034,
  ramUsedGb: 32,
  ramTotalGb: 53,
  diskFreeGb: 160,
  bf16Supported: true,
  comfyRunning: true,
  comfyPort: 8188,
  comfyFlags: ['--lowvram', '--bf16-unet', '--fast'],
  setupState: 'completed',
  activeStageId: null,
  driveMounted: true,
  installedNodes: [],
  installedModels: [],
  agentVersion: '1.3.0',
  weightsOnLocalSsd: true,
};

test('parseLiveComfyProgress extracts tqdm step, s/it speed, and ETA from real Colab ANSI logs', () => {
  const logs = [
    '\x1b[32m[INFO]\x1b[0m Prompt executed in 00:30:02',
    '\x1b[32m[INFO]\x1b[0m Requested to load MiniMaxH3',
    '  0%|          | 0/6 [00:00<?, ?it/s]\r 33%|███▎      | 2/6 [03:01<06:03, 90.94s/it]',
  ];
  const progress = parseLiveComfyProgress(logs, 6);
  assert.ok(progress);
  assert.equal(progress.phase, 'sampling');
  assert.equal(progress.step, 2);
  assert.equal(progress.totalSteps, 6);
  assert.equal(progress.secPerIter, 90.94);
  assert.equal(progress.elapsedText, '03:01');
  assert.equal(progress.etaText, '~6m 03s left');
  assert.ok(progress.percent > 30 && progress.percent < 60);
});

test('parseLiveComfyProgress transitions cleanly to Audio VAE and Video VAE phases after sampling', () => {
  const logs = [
    '100%|██████████| 6/6 [09:05<00:00, 90.86s/it]',
    '[INFO] Model MiniMaxH3AudioVAE prepared for dynamic VRAM loading. 576MB Staged.',
    '[INFO] Model MiniMaxH3VideoVAE prepared for dynamic VRAM loading. 5309MB Staged.',
  ];
  const progress = parseLiveComfyProgress(logs, 6);
  assert.ok(progress);
  assert.equal(progress.phase, 'video_vae');
  assert.equal(progress.step, 6);
  assert.equal(progress.totalSteps, 6);
  assert.ok(progress.percent >= 90);
});

test('estimateL4RenderProfile matches empirical L4 timings and flags heavy 720p 15s / Max ref loads', () => {
  const fast480 = estimateL4RenderProfile(
    {
      ...DEFAULT_H3_SETTINGS,
      resolution: '480p',
      aspectRatio: '16:9',
      durationSeconds: 5,
      steps: 4,
      fidelityStrategy: 'match',
      lowVramAttentionChunks: 2,
      postUpscale: 'lanczos_1080p',
      batchSeedCount: 1,
    },
    L4_TELEMETRY,
    { ...BASE_LAUNCH, fastMode: false },
    true
  );
  assert.ok(fast480.secPerIter >= 11 && fast480.secPerIter <= 15, `Expected ~12.9 s/it, got ${fast480.secPerIter}`);
  assert.equal(fast480.vramRisk, 'safe');

  const heavy720 = estimateL4RenderProfile(
    {
      ...DEFAULT_H3_SETTINGS,
      resolution: '720p',
      aspectRatio: '16:9',
      durationSeconds: 15,
      steps: 12,
      fidelityStrategy: 'max',
      batchSeedCount: 1,
    },
    L4_TELEMETRY,
    BASE_LAUNCH,
    true
  );
  assert.equal(heavy720.vramRisk, 'high');
  assert.ok(heavy720.tip && heavy720.tip.includes('Match'));
  assert.equal(formatDurationShort(125), '2m 05s');
});

test('estimateL4RenderProfile reflects FBCache + FP8 matmul speedups and CFG > 1.0 dual-pass cost', () => {
  const base = estimateL4RenderProfile(
    { ...DEFAULT_H3_SETTINGS, resolution: '480p', durationSeconds: 5, steps: 6, cfg: 1.0 },
    L4_TELEMETRY,
    BASE_LAUNCH,
    false
  );
  const accelerated = estimateL4RenderProfile(
    {
      ...DEFAULT_H3_SETTINGS,
      resolution: '480p',
      durationSeconds: 5,
      steps: 6,
      cfg: 1.0,
      fbCacheThreshold: 0.12,
      textEncoder: 'qwen3vl_32b_q4_k_m.gguf',
    },
    L4_TELEMETRY,
    { ...BASE_LAUNCH, fastFp8Matmul: true },
    false
  );
  const withCfg = estimateL4RenderProfile(
    { ...DEFAULT_H3_SETTINGS, resolution: '480p', durationSeconds: 5, steps: 6, cfg: 2.5 },
    L4_TELEMETRY,
    BASE_LAUNCH,
    false
  );

  assert.ok(accelerated.secPerIter < base.secPerIter * 0.65);
  assert.ok(accelerated.totalSingleTakeSec < base.totalSingleTakeSec);
  assert.ok(withCfg.secPerIter > base.secPerIter * 1.7);
});

