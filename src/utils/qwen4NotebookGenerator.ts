import type {
  GpuPreset,
  Qwen4KvCacheQuant,
  Qwen4LoadStrategy,
  Qwen4ModelSourceId,
  Qwen4NotebookConfig,
  Qwen4QuantId,
} from '../types/studio';

/** Legacy repo constant preserved for backwards-compatible imports */
export const QWEN4_HF_REPO = 'huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF';
export const QWEN4_MMPROJ_PATH = 'unsloth/mmproj-BF16.gguf';

export interface Qwen4ModelSourceSpec {
  id: Qwen4ModelSourceId;
  label: string;
  shortLabel: string;
  repoId: string;
  mmprojPath: string;
  mmprojLabel: string;
  engramLabel: string;
  supportsMtp: boolean;
  recommendedGpu: GpuPreset;
  defaultQuantA100: Qwen4QuantId;
  defaultQuantL4: Qwen4QuantId;
  summary: string;
}

export const QWEN4_MODEL_SOURCES: Record<Qwen4ModelSourceId, Qwen4ModelSourceSpec> = {
  hauhaucs_balanced: {
    id: 'hauhaucs_balanced',
    label: 'HauhauCS Balanced (A100)',
    shortLabel: 'HauhauCS Balanced',
    repoId: 'HauhauCS/Qwen4-35B-A3B-Uncensored-HauhauCS-Balanced',
    mmprojPath: 'mmproj-Qwen4-35B-A3B-Uncensored-HauhauCS-Balanced-f16.gguf',
    mmprojLabel: 'mmproj-f16 (0.90 GB)',
    engramLabel: '21.8 GB Q8_0 Engram',
    supportsMtp: true,
    recommendedGpu: 'A100',
    defaultQuantA100: 'Q4_K_P',
    defaultQuantL4: 'Q3_K_P',
    summary:
      '0/465 false refusals · custom K_P smart quants, F16 Vision, Thinking, updated Dec MTP head, and full Q8_0 Engram in High-RAM.',
  },
  heretic_v3: {
    id: 'heretic_v3',
    label: 'Heretic v3 · GSQ-RCO (L4)',
    shortLabel: 'Heretic v3',
    repoId: 'OS-Software/Qwen4-35B-A3B-Uncensored-Heretic-v3-GGUF',
    mmprojPath: 'mmproj-Qwen4-35B-A3B-BF16.gguf',
    mmprojLabel: 'mmproj-BF16 (0.90 GB)',
    engramLabel: '11.5 GB IQ4_NL Engram',
    supportsMtp: true,
    recommendedGpu: 'L4',
    defaultQuantA100: 'HERETIC-UD-Q4_K_XL',
    defaultQuantL4: 'GSQ-RCO-IQ3_XXS',
    summary:
      '0/47 refusals with Thinking ON, MMLU within −0.07 pt of stock, 0 routed experts altered, BF16 Vision + Dec MTP + fast 11.5 GB Engram.',
  },
  huihui_legacy: {
    id: 'huihui_legacy',
    label: 'Legacy huihui-ai (Fallback)',
    shortLabel: 'Legacy huihui-ai',
    repoId: 'huihui-ai/Huihui-Qwen4-35B-A3B-abliterated-GGUF',
    mmprojPath: 'unsloth/mmproj-BF16.gguf',
    mmprojLabel: 'unsloth/mmproj-BF16',
    engramLabel: '11.5 GB IQ4_NL Engram',
    supportsMtp: false,
    recommendedGpu: 'A100',
    defaultQuantA100: 'UD-Q4_K_M',
    defaultQuantL4: 'UD-IQ2_XXS',
    summary:
      'Original Antigravity rank-1 abliterated build kept as a selectable fallback for existing Google Drive caches.',
  },
};

export interface Qwen4QuantSpec {
  id: Qwen4QuantId;
  sourceId: Qwen4ModelSourceId;
  label: string;
  /** Exact filenames in HF repo (empty array means legacy unsloth/<id>/ prefix discovery) */
  hfFiles: string[];
  /** Folder segment inside Drive cache (e.g. Q4_K_P or UD-Q4_K_M) */
  cacheKey: string;
  /** Total download size across all shards (decimal GB) */
  totalGb: number;
  /** MoE + MTP GPU core weights loaded onto GPU VRAM (GiB) */
  coreGiB: number;
  /** Sparse Engram / n-gram table offloadable to CPU High-RAM (GiB) */
  engramGiB: number;
  shards: number;
  recommendedGpu: GpuPreset;
  l4Compatible: boolean;
  summary: string;
}

export const QWEN4_QUANT_SPECS: Record<Qwen4QuantId, Qwen4QuantSpec> = {
  // --- HauhauCS Balanced (A100 40 GB primary) ---
  Q4_K_P: {
    id: 'Q4_K_P',
    sourceId: 'hauhaucs_balanced',
    label: 'Q4_K_P · 44.2 GB (A100 Default)',
    hfFiles: ['Qwen4-35B-A3B-Uncensored-HauhauCS-Balanced-Q4_K_P.gguf'],
    cacheKey: 'Q4_K_P',
    totalGb: 44.17,
    coreGiB: 20.87, // 22.41 GB
    engramGiB: 20.26, // 21.76 GB Q8_0 Engram
    shards: 1,
    recommendedGpu: 'A100',
    l4Compatible: false,
    summary:
      '4.99 BPW K_P smart quant (22.4 GB GPU core + 21.8 GB Q8_0 Engram) — punches near 5-bit with ~10 GiB VRAM free at 262k on A100 40 GB.',
  },
  Q5_K_P: {
    id: 'Q5_K_P',
    sourceId: 'hauhaucs_balanced',
    label: 'Q5_K_P · 48.1 GB (A100 Max)',
    hfFiles: ['Qwen4-35B-A3B-Uncensored-HauhauCS-Balanced-Q5_K_P.gguf'],
    cacheKey: 'Q5_K_P',
    totalGb: 48.1,
    coreGiB: 24.53, // 26.34 GB
    engramGiB: 20.26,
    shards: 1,
    recommendedGpu: 'A100',
    l4Compatible: false,
    summary:
      '5.87 BPW near-lossless K_P quant (26.3 GB GPU core + 21.8 GB Q8_0 Engram) — fits A100 40 GB @ 262k with ~6 GiB VRAM headroom.',
  },
  Q3_K_P: {
    id: 'Q3_K_P',
    sourceId: 'hauhaucs_balanced',
    label: 'Q3_K_P · 39.7 GB (A100 Fast)',
    hfFiles: ['Qwen4-35B-A3B-Uncensored-HauhauCS-Balanced-Q3_K_P.gguf'],
    cacheKey: 'Q3_K_P',
    totalGb: 39.66,
    coreGiB: 16.66, // 17.89 GB
    engramGiB: 20.26,
    shards: 1,
    recommendedGpu: 'A100',
    l4Compatible: false,
    summary:
      '3.99 BPW K_P quant (17.9 GB GPU core) — fastest HauhauCS A100 decode with massive 262k + multi-image VRAM headroom.',
  },

  // --- OS-Software Heretic v3 (L4 24 GB primary) ---
  'GSQ-RCO-IQ3_XXS': {
    id: 'GSQ-RCO-IQ3_XXS',
    sourceId: 'heretic_v3',
    label: 'GSQ-RCO-IQ3_XXS · 27.1 GB (L4)',
    hfFiles: [
      'Qwen4-35B-A3B-Uncensored-Heretic-v3-GSQ-RCO-IQ3_XXS-00001-of-00002.gguf',
      'Qwen4-35B-A3B-Uncensored-Heretic-v3-GSQ-RCO-IQ3_XXS-00002-of-00002.gguf',
    ],
    cacheKey: 'GSQ-RCO-IQ3_XXS',
    totalGb: 27.06,
    coreGiB: 14.47, // 15.54 GB
    engramGiB: 10.73, // 11.52 GB
    shards: 2,
    recommendedGpu: 'L4',
    l4Compatible: true,
    summary:
      'ISTA-DASLab 3-bit smart quant (15.5 GB GPU core + 11.5 GB Engram) — avoids 2-bit repetition loops and fits L4 24 GB @ 262k cleanly.',
  },
  'GSQ-RCO-IQ3_S': {
    id: 'GSQ-RCO-IQ3_S',
    sourceId: 'heretic_v3',
    label: 'GSQ-RCO-IQ3_S · 28.1 GB (L4 Max)',
    hfFiles: [
      'Qwen4-35B-A3B-Uncensored-Heretic-v3-GSQ-RCO-IQ3_S-00001-of-00002.gguf',
      'Qwen4-35B-A3B-Uncensored-Heretic-v3-GSQ-RCO-IQ3_S-00002-of-00002.gguf',
    ],
    cacheKey: 'GSQ-RCO-IQ3_S',
    totalGb: 28.13,
    coreGiB: 15.47, // 16.61 GB
    engramGiB: 10.73,
    shards: 2,
    recommendedGpu: 'L4',
    l4Compatible: true,
    summary:
      'Sharpest 3-bit Heretic v3 build for L4 (16.6 GB GPU core) — pair with Q8 K / Q4 V or Q4_0 KV cache for 262k context.',
  },
  'GSQ-RCO-Q2_K_XL': {
    id: 'GSQ-RCO-Q2_K_XL',
    sourceId: 'heretic_v3',
    label: 'GSQ-RCO-Q2_K_XL · 26.0 GB (L4 Fast)',
    hfFiles: [
      'Qwen4-35B-A3B-Uncensored-Heretic-v3-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf',
      'Qwen4-35B-A3B-Uncensored-Heretic-v3-GSQ-RCO-Q2_K_XL-00002-of-00002.gguf',
    ],
    cacheKey: 'GSQ-RCO-Q2_K_XL',
    totalGb: 25.98,
    coreGiB: 13.47, // 14.46 GB
    engramGiB: 10.73,
    shards: 2,
    recommendedGpu: 'L4',
    l4Compatible: true,
    summary:
      'Rate-constrained 2-bit K_XL (14.5 GB GPU core) — fast K-quant prefill and ~3.5 GiB VRAM free at 262k for multi-image sheets.',
  },
  'HERETIC-UD-Q2_K_XL': {
    id: 'HERETIC-UD-Q2_K_XL',
    sourceId: 'heretic_v3',
    label: 'UD-Q2_K_XL · 27.7 GB (L4 Unsloth)',
    hfFiles: [
      'Qwen4-35B-A3B-Uncensored-Heretic-v3-UD-Q2_K_XL-00001-of-00002.gguf',
      'Qwen4-35B-A3B-Uncensored-Heretic-v3-UD-Q2_K_XL-00002-of-00002.gguf',
    ],
    cacheKey: 'UD-Q2_K_XL',
    totalGb: 27.68,
    coreGiB: 15.05, // 16.16 GB
    engramGiB: 10.73,
    shards: 2,
    recommendedGpu: 'L4',
    l4Compatible: true,
    summary:
      'Unsloth Dynamic 2-bit XL on Heretic v3 (16.2 GB GPU core) — protects attn_* tensors at Q4_K with stable 262k formatting.',
  },
  'GSQ-RCO-IQ2_S': {
    id: 'GSQ-RCO-IQ2_S',
    sourceId: 'heretic_v3',
    label: 'GSQ-RCO-IQ2_S · 24.9 GB (L4 Lite)',
    hfFiles: [
      'Qwen4-35B-A3B-Uncensored-Heretic-v3-GSQ-RCO-IQ2_S-00001-of-00002.gguf',
      'Qwen4-35B-A3B-Uncensored-Heretic-v3-GSQ-RCO-IQ2_S-00002-of-00002.gguf',
    ],
    cacheKey: 'GSQ-RCO-IQ2_S',
    totalGb: 24.91,
    coreGiB: 12.47, // 13.39 GB
    engramGiB: 10.73,
    shards: 2,
    recommendedGpu: 'L4',
    l4Compatible: true,
    summary:
      'Lightest Heretic v3 build (13.4 GB GPU core) — maximum L4 VRAM margin for full Q8_0 KV at 262k + 4 reference images.',
  },
  'HERETIC-UD-Q4_K_XL': {
    id: 'HERETIC-UD-Q4_K_XL',
    sourceId: 'heretic_v3',
    label: 'UD-Q4_K_XL · 36.2 GB (A100)',
    hfFiles: [
      'Qwen4-35B-A3B-Uncensored-Heretic-v3-UD-Q4_K_XL-00001-of-00002.gguf',
      'Qwen4-35B-A3B-Uncensored-Heretic-v3-UD-Q4_K_XL-00002-of-00002.gguf',
    ],
    cacheKey: 'UD-Q4_K_XL',
    totalGb: 36.24,
    coreGiB: 23.02, // 24.72 GB
    engramGiB: 10.73,
    shards: 2,
    recommendedGpu: 'A100',
    l4Compatible: false,
    summary:
      'Heretic v3 evaluated 4-bit XL benchmark baseline (24.7 GB GPU core + 11.5 GB Engram) — faster Drive copy than HauhauCS on A100.',
  },

  // --- Legacy huihui-ai fallback ---
  'UD-Q4_K_M': {
    id: 'UD-Q4_K_M',
    sourceId: 'huihui_legacy',
    label: 'UD-Q4_K_M · 35.2 GB (A100 Legacy)',
    hfFiles: [],
    cacheKey: 'UD-Q4_K_M',
    totalGb: 35.18,
    coreGiB: 22.04,
    engramGiB: 10.73,
    shards: 2,
    recommendedGpu: 'A100',
    l4Compatible: false,
    summary: 'Original Antigravity A100 Vision + Thinking build (22.0 GiB GPU MoE + 10.7 GiB CPU Engram).',
  },
  'UD-Q4_K_XL': {
    id: 'UD-Q4_K_XL',
    sourceId: 'huihui_legacy',
    label: 'UD-Q4_K_XL · 36.2 GB (A100 Legacy)',
    hfFiles: [],
    cacheKey: 'UD-Q4_K_XL',
    totalGb: 36.24,
    coreGiB: 23.02,
    engramGiB: 10.73,
    shards: 2,
    recommendedGpu: 'A100',
    l4Compatible: false,
    summary: 'Legacy huihui-ai Unsloth Dynamic 4-bit XL build for A100.',
  },
  'UD-Q3_K_XL': {
    id: 'UD-Q3_K_XL',
    sourceId: 'huihui_legacy',
    label: 'UD-Q3_K_XL · 30.9 GB (A100 Legacy)',
    hfFiles: [],
    cacheKey: 'UD-Q3_K_XL',
    totalGb: 30.88,
    coreGiB: 18.03,
    engramGiB: 10.73,
    shards: 2,
    recommendedGpu: 'A100',
    l4Compatible: false,
    summary: 'Legacy huihui-ai 3-bit XL with extra A100 40 GB headroom.',
  },
  'UD-IQ3_XXS': {
    id: 'UD-IQ3_XXS',
    sourceId: 'huihui_legacy',
    label: 'UD-IQ3_XXS · 28.7 GB (L4 Legacy)',
    hfFiles: [],
    cacheKey: 'UD-IQ3_XXS',
    totalGb: 28.74,
    coreGiB: 16.03,
    engramGiB: 10.73,
    shards: 2,
    recommendedGpu: 'L4',
    l4Compatible: true,
    summary: 'Legacy huihui-ai 3-bit Dynamic build for L4 24 GB.',
  },
  'UD-Q2_K_XL': {
    id: 'UD-Q2_K_XL',
    sourceId: 'huihui_legacy',
    label: 'UD-Q2_K_XL · 27.7 GB (L4 Legacy)',
    hfFiles: [],
    cacheKey: 'UD-Q2_K_XL',
    totalGb: 27.68,
    coreGiB: 15.05,
    engramGiB: 10.73,
    shards: 2,
    recommendedGpu: 'L4',
    l4Compatible: true,
    summary: 'Legacy huihui-ai 2-bit Dynamic XL for L4 24 GB.',
  },
  'UD-IQ2_XXS': {
    id: 'UD-IQ2_XXS',
    sourceId: 'huihui_legacy',
    label: 'UD-IQ2_XXS · 23.4 GB (L4 Legacy)',
    hfFiles: [],
    cacheKey: 'UD-IQ2_XXS',
    totalGb: 23.4,
    coreGiB: 11.06,
    engramGiB: 10.73,
    shards: 2,
    recommendedGpu: 'L4',
    l4Compatible: true,
    summary: 'Original Antigravity L4 fallback build (11.1 GiB GPU core).',
  },
};

export function getQwen4ModelSource(sourceId?: Qwen4ModelSourceId): Qwen4ModelSourceSpec {
  if (sourceId && sourceId in QWEN4_MODEL_SOURCES) {
    return QWEN4_MODEL_SOURCES[sourceId];
  }
  return QWEN4_MODEL_SOURCES.hauhaucs_balanced;
}

export function getQwen4QuantSpec(quantId?: Qwen4QuantId): Qwen4QuantSpec {
  if (quantId && quantId in QWEN4_QUANT_SPECS) {
    return QWEN4_QUANT_SPECS[quantId];
  }
  return QWEN4_QUANT_SPECS.Q4_K_P;
}

export function getQuantsForSource(sourceId: Qwen4ModelSourceId): Qwen4QuantSpec[] {
  return Object.values(QWEN4_QUANT_SPECS).filter((spec) => spec.sourceId === sourceId);
}

export function resolveKvCacheTypes(kv: Qwen4KvCacheQuant): {
  k: 'q8_0' | 'q4_0';
  v: 'q8_0' | 'q4_0';
  shortLabel: string;
} {
  if (kv === 'q4_0') {
    return { k: 'q4_0', v: 'q4_0', shortLabel: 'Q4_0 / Q4_0' };
  }
  if (kv === 'q8_k_q4_v') {
    return { k: 'q8_0', v: 'q4_0', shortLabel: 'Q8_0 K / Q4_0 V' };
  }
  return { k: 'q8_0', v: 'q8_0', shortLabel: 'Q8_0 / Q8_0' };
}

export function resolvePrefillBatchSizes(gpuPreset: GpuPreset): {
  batch: number;
  ubatch: number;
} {
  return gpuPreset === 'A100'
    ? { batch: 4096, ubatch: 2048 }
    : { batch: 2048, ubatch: 1024 };
}

export const DEFAULT_QWEN4_CONFIG: Qwen4NotebookConfig = {
  gpuPreset: 'A100',
  modelSource: 'hauhaucs_balanced',
  quant: 'Q4_K_P',
  contextSize: 262144,
  kvCacheQuant: 'q8_0',
  loadStrategy: 'eager_ram',
  enableMtpSpeculative: true,
  visionMaxDimension: 1280,
  withVision: true,
  reasoning: 'on',
  reasoningBudget: 4096,
  offloadEngramToCpu: true,
  autoFallbackToL4: true,
  enableDriveCache: true,
  driveCacheFolder: 'models/qwen4',
  requireApiKey: false,
  port: 8088,
};

export const L4_DEFAULT_QWEN4_CONFIG: Qwen4NotebookConfig = {
  gpuPreset: 'L4',
  modelSource: 'heretic_v3',
  quant: 'GSQ-RCO-IQ3_XXS',
  contextSize: 262144,
  kvCacheQuant: 'q8_k_q4_v',
  loadStrategy: 'eager_ram',
  enableMtpSpeculative: true,
  visionMaxDimension: 1280,
  withVision: true,
  reasoning: 'on',
  reasoningBudget: 4096,
  offloadEngramToCpu: true,
  autoFallbackToL4: true,
  enableDriveCache: true,
  driveCacheFolder: 'models/qwen4',
  requireApiKey: false,
  port: 8088,
};

export function getQwen4PresetConfig(
  gpuPreset: GpuPreset,
  current?: Partial<Qwen4NotebookConfig>
): Qwen4NotebookConfig {
  const base = gpuPreset === 'L4' ? L4_DEFAULT_QWEN4_CONFIG : DEFAULT_QWEN4_CONFIG;
  return {
    ...base,
    loadStrategy: current?.loadStrategy ?? base.loadStrategy,
    visionMaxDimension: current?.visionMaxDimension ?? base.visionMaxDimension,
    driveCacheFolder: current?.driveCacheFolder ?? base.driveCacheFolder,
    enableDriveCache: current?.enableDriveCache ?? base.enableDriveCache,
    requireApiKey: current?.requireApiKey ?? base.requireApiKey,
    port: current?.port ?? base.port,
    withVision: current?.withVision ?? base.withVision,
    reasoning: current?.reasoning ?? base.reasoning,
    reasoningBudget: current?.reasoningBudget ?? base.reasoningBudget,
    autoFallbackToL4: current?.autoFallbackToL4 ?? true,
  };
}

export function getQwen4SourcePresetConfig(
  sourceId: Qwen4ModelSourceId,
  current: Qwen4NotebookConfig
): Qwen4NotebookConfig {
  const source = getQwen4ModelSource(sourceId);
  const nextQuant =
    current.gpuPreset === 'L4' ? source.defaultQuantL4 : source.defaultQuantA100;
  return {
    ...current,
    modelSource: source.id,
    quant: nextQuant,
    enableMtpSpeculative: source.supportsMtp ? current.enableMtpSpeculative || true : false,
  };
}

/**
 * Safely migrates pre-split saved localStorage configs (which lacked modelSource/MTP/262k)
 * to the new HauhauCS A100 / Heretic v3 L4 split while keeping user-set preferences intact.
 */
export function normalizeQwen4Config(
  raw?: Partial<Qwen4NotebookConfig> | null
): Qwen4NotebookConfig {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_QWEN4_CONFIG;
  }
  const gpuPreset: GpuPreset = raw.gpuPreset === 'L4' ? 'L4' : 'A100';
  const base = gpuPreset === 'L4' ? L4_DEFAULT_QWEN4_CONFIG : DEFAULT_QWEN4_CONFIG;

  // Legacy saved config without modelSource upgrades smoothly to the split defaults
  if (!raw.modelSource || !(raw.modelSource in QWEN4_MODEL_SOURCES)) {
    return getQwen4PresetConfig(gpuPreset, {
      loadStrategy: raw.loadStrategy,
      driveCacheFolder: raw.driveCacheFolder,
      enableDriveCache: raw.enableDriveCache,
      requireApiKey: raw.requireApiKey,
      port: raw.port,
      withVision: raw.withVision,
      reasoning: raw.reasoning,
      reasoningBudget: raw.reasoningBudget,
      autoFallbackToL4: raw.autoFallbackToL4,
    });
  }

  const source = getQwen4ModelSource(raw.modelSource);
  const candidateQuant =
    raw.quant && raw.quant in QWEN4_QUANT_SPECS && QWEN4_QUANT_SPECS[raw.quant].sourceId === source.id
      ? raw.quant
      : gpuPreset === 'L4'
        ? source.defaultQuantL4
        : source.defaultQuantA100;

  const validContext =
    raw.contextSize === 32768 ||
    raw.contextSize === 65536 ||
    raw.contextSize === 128000 ||
    raw.contextSize === 262144
      ? raw.contextSize
      : base.contextSize;

  const validKv: Qwen4KvCacheQuant =
    raw.kvCacheQuant === 'q4_0' || raw.kvCacheQuant === 'q8_k_q4_v' || raw.kvCacheQuant === 'q8_0'
      ? raw.kvCacheQuant
      : base.kvCacheQuant;

  return {
    ...base,
    ...raw,
    gpuPreset,
    modelSource: source.id,
    quant: candidateQuant,
    contextSize: validContext,
    kvCacheQuant: validKv,
    loadStrategy: raw.loadStrategy === 'nvme_mmap' ? 'nvme_mmap' : 'eager_ram',
    enableMtpSpeculative: source.supportsMtp ? (raw.enableMtpSpeculative ?? true) : false,
    visionMaxDimension: raw.visionMaxDimension === 0 ? 0 : 1280,
  };
}

export interface Qwen4MemoryEstimate {
  vramUsedGiB: number;
  vramLimitGiB: number;
  vramHeadroomGiB: number;
  hostRamUsedGiB: number;
  hostRamLimitGiB: number;
  kvCacheGiB: number;
  visionGiB: number;
  status: 'ok' | 'tight' | 'oom';
  note: string;
}

/**
 * Estimates GPU VRAM and Host System RAM footprint for Qwen 4 35B-A3B on Colab L4 (24 GB / 22.5 GiB usable)
 * vs Colab A100 40 GB (38.5 GiB usable). Hybrid Gated DeltaNet + sparse GQA keeps KV cache ~4x smaller:
 * at 262k native context: ~4.4 GiB (Q8/Q8), ~3.3 GiB (Q8 K / Q4 V), ~2.4 GiB (Q4/Q4).
 */
export function estimateQwen4Memory(config: Qwen4NotebookConfig): Qwen4MemoryEstimate {
  const spec = getQwen4QuantSpec(config.quant);
  const ctxFactor = config.contextSize / 128000;
  const kvBaseAt128k =
    config.kvCacheQuant === 'q4_0'
      ? 1.18
      : config.kvCacheQuant === 'q8_k_q4_v'
        ? 1.62
        : 2.15;
  const kvCacheGiB = Number((kvBaseAt128k * ctxFactor).toFixed(2));
  const visionGiB = config.withVision ? 0.84 : 0;
  const cudaComputeOverheadGiB = config.gpuPreset === 'A100' ? 1.8 : 1.4;

  const engramOnGpuGiB = config.offloadEngramToCpu ? 0 : spec.engramGiB;
  const vramUsedGiB = Number(
    (spec.coreGiB + engramOnGpuGiB + visionGiB + kvCacheGiB + cudaComputeOverheadGiB).toFixed(1)
  );
  const vramLimitGiB = config.gpuPreset === 'L4' ? 22.5 : 38.5;
  const vramHeadroomGiB = Number((vramLimitGiB - vramUsedGiB).toFixed(1));

  const engramHostGb = config.offloadEngramToCpu ? spec.engramGiB * 1.0737 : 0;
  const hostRamUsedGiB = Number((engramHostGb + 2.5).toFixed(1));
  const hostRamLimitGiB = config.gpuPreset === 'L4' ? 53.0 : 83.5;

  const engramRounded = spec.engramGiB.toFixed(1);
  let status: 'ok' | 'tight' | 'oom' = 'ok';
  let note =
    config.gpuPreset === 'L4'
      ? `Fits Colab L4 24 GB with ${vramHeadroomGiB.toFixed(1)} GiB VRAM headroom (${engramRounded} GiB Engram eagerly resident in 53 GB High-RAM).`
      : `Fits Colab A100 40 GB with ${vramHeadroomGiB.toFixed(1)} GiB VRAM headroom (${engramRounded} GiB Engram eagerly resident in 83.5 GB High-RAM).`;

  if (vramUsedGiB > vramLimitGiB) {
    status = 'oom';
    if (config.gpuPreset === 'L4' && !config.offloadEngramToCpu) {
      note = `Exceeds L4 24 GB by ${Math.abs(vramHeadroomGiB).toFixed(1)} GiB — enable Engram CPU offload (-ot per_layer_token_embd=CPU) so L4 does not OOM.`;
    } else if (config.gpuPreset === 'L4') {
      note = `Exceeds L4 24 GB by ${Math.abs(vramHeadroomGiB).toFixed(1)} GiB — switch to Heretic v3 GSQ-RCO-IQ3_XXS or GSQ-RCO-Q2_K_XL with Q8 K / Q4 V KV.`;
    } else {
      note = `Exceeds A100 40 GB by ${Math.abs(vramHeadroomGiB).toFixed(1)} GiB — enable Engram CPU offload or switch to Q4_K_P.`;
    }
  } else if (vramHeadroomGiB < 1.8) {
    status = 'tight';
    note =
      config.gpuPreset === 'L4'
        ? `Tight on L4 24 GB (${vramHeadroomGiB.toFixed(1)} GiB free) — use Q8 K / Q4 V or Q4_0 KV cache (or GSQ-RCO-Q2_K_XL) for multi-image 262k turns.`
        : `Tight on A100 40 GB (${vramHeadroomGiB.toFixed(1)} GiB free) — switch KV to Q8 K / Q4 V or Q4_K_P for extra headroom.`;
  }

  return {
    vramUsedGiB,
    vramLimitGiB,
    vramHeadroomGiB,
    hostRamUsedGiB,
    hostRamLimitGiB,
    kvCacheGiB,
    visionGiB,
    status,
    note,
  };
}

function sanitizeDriveSubpath(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/[^a-zA-Z0-9._/-]/g, '_')
    .replace(/\.{2,}/g, '_');
  return cleaned || 'models/qwen4';
}

export function buildQwen4LlamaServerArgs(config: Qwen4NotebookConfig): string[] {
  const source = getQwen4ModelSource(config.modelSource);
  const kv = resolveKvCacheTypes(config.kvCacheQuant);
  const { batch, ubatch } = resolvePrefillBatchSizes(config.gpuPreset);
  const loadStrategy: Qwen4LoadStrategy =
    config.loadStrategy === 'nvme_mmap' ? 'nvme_mmap' : 'eager_ram';
  const useMtp = Boolean(config.enableMtpSpeculative && source.supportsMtp);

  const args = [
    ...(loadStrategy === 'eager_ram' ? ['--no-mmap'] : ['--mmap']),
    '-ngl',
    '99',
    '-fa',
    'on',
    '-np',
    '1',
    '-b',
    String(batch),
    '-ub',
    String(ubatch),
    '-c',
    String(config.contextSize),
    '--cache-type-k',
    kv.k,
    '--cache-type-v',
    kv.v,
    '--jinja',
    '--reasoning',
    config.reasoning,
    '--reasoning-budget',
    String(Math.max(0, Math.min(16384, Math.floor(config.reasoningBudget || 4096)))),
    '--no-reasoning-preserve',
    '--slot-save-path',
    '/content/kv_slots',
    '--host',
    '127.0.0.1',
    '--port',
    String(config.port),
  ];

  if (useMtp) {
    args.push('--spec-type', 'draft-mtp', '--spec-draft-n-max', '2');
  }

  if (config.offloadEngramToCpu) {
    args.push('-ot', 'per_layer_token_embd=CPU');
  }

  return args;
}

/**
 * Cell 1: Mount Google Drive FIRST & verify Colab GPU, High-RAM, and local NVMe SSD space.
 */
export function generateQwen4DriveCell(config: Qwen4NotebookConfig): string {
  const safeFolder = sanitizeDriveSubpath(config.driveCacheFolder);
  if (!config.enableDriveCache) {
    return `# Cell 1: Verify Colab ${config.gpuPreset} GPU, High-RAM & Local NVMe (Google Drive Cache Disabled)
!nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv
!free -h
!df -h /content`;
  }

  return `# Cell 1: Mount Google Drive FIRST & Verify Colab ${config.gpuPreset} GPU / High-RAM / NVMe
import os
from google.colab import drive

drive.mount('/content/drive', force_remount=False)

drive_root = "/content/drive/MyDrive/${safeFolder}"
os.makedirs(drive_root, exist_ok=True)
print(f"Google Drive mounted! Qwen 4 cache root: {drive_root}")

!nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv
!free -h
!df -h /content`;
}

/**
 * Cell 2: Establish Cloudflare Quick Tunnel IMMEDIATELY (before any model download)
 * alongside a lightweight status stub on the target port that reports live loading progress
 * (HTTP 503 JSON) until Cell 4 hands the port over to llama-server.
 */
export function generateQwen4TunnelCell(config: Qwen4NotebookConfig): string {
  const requireKeyPy = config.requireApiKey ? 'True' : 'False';
  return `# Cell 2: Establish Cloudflare Quick Tunnel FIRST (Immediate Live URL)
import json
import os
import re
import secrets
import socket
import subprocess
import sys
import time
from pathlib import Path

PORT = ${config.port}
REQUIRE_API_KEY = ${requireKeyPy}
API_KEY_FILE = Path("/content/.qwen4_api_key")
STATUS_FILE = Path("/content/.qwen4_status.json")
STUB_SCRIPT = Path("/content/qwen4_status_stub.py")
STUB_PID_FILE = Path("/content/.qwen4_stub.pid")
CF_BIN = Path("/usr/local/bin/cloudflared")
CF_LOG = Path("/content/qwen4_cloudflared.log")
TUNNEL_URL_FILE = Path("/content/.qwen4_tunnel_url")

# 1. Prepare optional API key ahead of time so you can copy it immediately
api_key = ""
if REQUIRE_API_KEY:
    if API_KEY_FILE.exists():
        api_key = API_KEY_FILE.read_text(encoding="utf-8").strip()
    else:
        api_key = secrets.token_urlsafe(24)
        API_KEY_FILE.write_text(api_key, encoding="utf-8")
elif API_KEY_FILE.exists():
    API_KEY_FILE.unlink()

# 2. Write lightweight status stub so connecting early shows live Drive/NVMe loading progress
STATUS_FILE.write_text(
    json.dumps({
        "status": "loading",
        "phase": "tunnel_ready",
        "message": "Tunnel is live! Run Cell 3 & Cell 4 to check Google Drive and load Qwen 4.",
    }),
    encoding="utf-8",
)

STUB_SCRIPT.write_text(
    """import json, os, sys
from http.server import BaseHTTPRequestHandler, HTTPServer

PORT = int(sys.argv[1])
STATUS_FILE = "/content/.qwen4_status.json"

class StatusHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        payload = {"status": "loading", "phase": "initializing", "message": "Preparing Qwen 4..."}
        if os.path.exists(STATUS_FILE):
            try:
                with open(STATUS_FILE, "r", encoding="utf-8") as fh:
                    payload = json.load(fh)
            except Exception:
                pass
        body = json.dumps(payload).encode("utf-8")
        self.send_response(503)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        self.do_GET()

    def log_message(self, format, *args):
        return

HTTPServer.allow_reuse_address = True
HTTPServer(("127.0.0.1", PORT), StatusHandler).serve_forever()
""",
    encoding="utf-8",
)

def port_open(port: int) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=1.0):
            return True
    except OSError:
        return False

# Only start the status stub if llama-server isn't already bound to PORT
if not port_open(PORT):
    subprocess.run(["pkill", "-f", "qwen4_status_stub.py"], check=False)
    stub_proc = subprocess.Popen(
        [sys.executable, str(STUB_SCRIPT), str(PORT)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
    STUB_PID_FILE.write_text(str(stub_proc.pid), encoding="utf-8")
    for _ in range(20):
        if port_open(PORT):
            break
        time.sleep(0.1)

# 3. Install cloudflared binary if not present
if not CF_BIN.exists() or CF_BIN.stat().st_size < 1_000_000:
    print("Downloading cloudflared binary...", flush=True)
    subprocess.run(
        [
            "curl", "-fL", "--retry", "3",
            "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64",
            "-o", str(CF_BIN),
        ],
        check=True,
    )
    os.chmod(CF_BIN, 0o755)

# 4. Launch Cloudflare Quick Tunnel (with automatic HTTP/2 fallback if QUIC is blocked)
def start_tunnel(extra_args):
    subprocess.run(["pkill", "-f", f"cloudflared.*127.0.0.1:{PORT}"], check=False)
    time.sleep(0.4)
    if CF_LOG.exists():
        CF_LOG.unlink()
    log_fh = open(CF_LOG, "w", encoding="utf-8")
    proc = subprocess.Popen(
        [str(CF_BIN), "tunnel", "--url", f"http://127.0.0.1:{PORT}", "--no-autoupdate", *extra_args],
        stdout=log_fh,
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    deadline = time.time() + 25
    pattern = re.compile(r"https://[a-z0-9-]+\\.trycloudflare\\.com")
    while time.time() < deadline:
        if CF_LOG.exists():
            match = pattern.search(CF_LOG.read_text(encoding="utf-8", errors="replace"))
            if match:
                return match.group(0), proc
        time.sleep(0.5)
    proc.terminate()
    return None, None

tunnel_url, _ = start_tunnel([])
if not tunnel_url:
    print("Default QUIC tunnel timed out — retrying with --protocol http2...", flush=True)
    tunnel_url, _ = start_tunnel(["--protocol", "http2"])

if not tunnel_url:
    raise RuntimeError("Could not obtain a trycloudflare.com URL. Check /content/qwen4_cloudflared.log.")

TUNNEL_URL_FILE.write_text(tunnel_url, encoding="utf-8")

print("\\n" + "=" * 72)
print("  CLOUDFLARE TUNNEL IS LIVE (ESTABLISHED BEFORE MODEL LOAD!)")
print("=" * 72)
print(f"  Tunnel URL     : {tunnel_url}")
print(f"  OpenAI API     : {tunnel_url}/v1")
if api_key:
    print(f"  API Key        : {api_key}")
else:
    print("  API Key        : (none — open behind random Cloudflare URL)")
print("=" * 72)
print("You can copy the Tunnel URL into H3 Colab Studio now.")
print("Next: Cell 3 & Cell 4 will check Google Drive, download Qwen 4 if missing, and load it eagerly with zero streaming stalls.")`;
}

export function generateQwen4SetupPython(config: Qwen4NotebookConfig): string {
  const safeFolder = sanitizeDriveSubpath(config.driveCacheFolder);
  const sourceSpec = getQwen4ModelSource(config.modelSource);
  const quantSpec = getQwen4QuantSpec(config.quant);
  const kv = resolveKvCacheTypes(config.kvCacheQuant);
  const { batch, ubatch } = resolvePrefillBatchSizes(config.gpuPreset);
  const loadStrategy: Qwen4LoadStrategy =
    config.loadStrategy === 'nvme_mmap' ? 'nvme_mmap' : 'eager_ram';
  const useMtpPy = config.enableMtpSpeculative && sourceSpec.supportsMtp ? 'True' : 'False';
  const withVisionPy = config.withVision ? 'True' : 'False';
  const offloadEngramPy = config.offloadEngramToCpu ? 'True' : 'False';
  const autoFallbackL4Py = config.autoFallbackToL4 ? 'True' : 'False';
  const driveCachePy = config.enableDriveCache ? 'True' : 'False';
  const requireKeyPy = config.requireApiKey ? 'True' : 'False';
  const budget = Math.max(0, Math.min(16384, Math.floor(config.reasoningBudget || 4096)));

  const l4FallbackSource = QWEN4_MODEL_SOURCES.heretic_v3;
  const l4FallbackQuant = QWEN4_QUANT_SPECS['GSQ-RCO-IQ3_XXS'];
  const l4SafeQuantSet = Object.values(QWEN4_QUANT_SPECS)
    .filter((s) => s.l4Compatible)
    .map((s) => JSON.stringify(s.id))
    .join(', ');

  return `#!/usr/bin/env python3
"""
H3 Colab Studio — Qwen 4 35B-A3B Uncensored (${sourceSpec.shortLabel} · Colab ${config.gpuPreset}) Fast Zero-Stall Loader

Boot & Loading Architecture:
  1. GPU & High-RAM Preflight: Detects actual GPU VRAM (nvidia-smi) and MemAvailable (/proc/meminfo).
     Guards 24 GB L4 runtimes by forcing Engram CPU offload and auto-switching to Heretic v3 GSQ-RCO-IQ3_XXS + Q8 K / Q4 V KV if an A100 notebook lands on L4.
  2. Drive-First Check & Atomic Cache: Inspects /content/drive/MyDrive/${safeFolder}/${sourceSpec.id}/${quantSpec.cacheKey}/.
     - If all verified weights + mmproj are already in Google Drive -> SKIPS Hugging Face download completely.
     - If missing -> downloads via HF Xet/hf_transfer directly to local NVMe (no duplicate _hf_cache copy), verifies exact byte size, and mirrors atomically (.part -> os.replace) into Google Drive.
  3. Zero-Stall Loading (No Google Drive FUSE Streaming, No Lazy Cold Page Faults):
     - Copies Drive files to local /content NVMe SSD in parallel 8 MB buffered streams (auto-pruning old unused quants if SSD is tight).
     - Sequentially pre-warms staged NVMe weights into Linux High-RAM page cache (POSIX_FADV_WILLNEED + 16 MB read-ahead).
     - Launches llama-server with --no-mmap (eager resident load), Flash Attention (-fa on), -b ${batch} -ub ${ubatch}, ${kv.shortLabel} KV @ ${config.contextSize} ctx,
       local NVMe --slot-save-path for deterministic prefix caching, native MTP self-speculative decoding (--spec-type draft-mtp --spec-draft-n-max 2), and official Qwen 4 sampling defaults.
  4. Seamless Tunnel Handoff & Warmup: Cleanly stops Cell 2's status stub right before binding llama-server on port ${config.port},
     waits for /health == ok, and fires a 1-token CUDA + Engram warmup call so the very first prompt runs at full speed.
"""
import concurrent.futures
import json
import os
import shutil
import signal
import socket
import subprocess
import sys
import tarfile
import time
import urllib.request
from pathlib import Path

GPU_PRESET = "${config.gpuPreset}"
SOURCE_ID = "${sourceSpec.id}"
SOURCE_LABEL = "${sourceSpec.shortLabel}"
REPO_ID = "${sourceSpec.repoId}"
QUANT = "${quantSpec.id}"
CACHE_KEY = "${quantSpec.cacheKey}"
EXACT_FILES = ${JSON.stringify(quantSpec.hfFiles)}
MMPROJ_PATH = "${sourceSpec.mmprojPath}"
WITH_VISION = ${withVisionPy}
CONTEXT_SIZE = ${config.contextSize}
KV_CACHE_K = "${kv.k}"
KV_CACHE_V = "${kv.v}"
BATCH_SIZE = ${batch}
UBATCH_SIZE = ${ubatch}
ENABLE_MTP_SPEC = ${useMtpPy}
MTP_DRAFT_MAX = 2
LOAD_STRATEGY = "${loadStrategy}"
REASONING_MODE = "${config.reasoning}"
REASONING_BUDGET = ${budget}
OFFLOAD_ENGRAM_CPU = ${offloadEngramPy}
AUTO_FALLBACK_L4 = ${autoFallbackL4Py}
L4_SAFE_QUANTS = {${l4SafeQuantSet}}
L4_FALLBACK_SOURCE_ID = "${l4FallbackSource.id}"
L4_FALLBACK_SOURCE_LABEL = "${l4FallbackSource.shortLabel}"
L4_FALLBACK_REPO_ID = "${l4FallbackSource.repoId}"
L4_FALLBACK_QUANT = "${l4FallbackQuant.id}"
L4_FALLBACK_CACHE_KEY = "${l4FallbackQuant.cacheKey}"
L4_FALLBACK_FILES = ${JSON.stringify(l4FallbackQuant.hfFiles)}
L4_FALLBACK_MMPROJ = "${l4FallbackSource.mmprojPath}"
USE_DRIVE_CACHE = ${driveCachePy}
DRIVE_CACHE_ROOT = "/content/drive/MyDrive/${safeFolder}"
LOCAL_MODEL_ROOT = "/content/models/qwen4"
KV_SLOTS_DIR = "/content/kv_slots"
PORT = ${config.port}
REQUIRE_API_KEY = ${requireKeyPy}
API_KEY_FILE = "/content/.qwen4_api_key"
STATUS_FILE = "/content/.qwen4_status.json"
STUB_PID_FILE = "/content/.qwen4_stub.pid"
LLAMA_BIN_DIR = "/content/llama_bin"
LOG_FILE = "/content/llama_server.log"
EXPECTED_TOTAL_GB = ${quantSpec.totalGb.toFixed(2)}

os.environ["HF_XET_HIGH_PERFORMANCE"] = "1"
os.environ["HF_HUB_ENABLE_HF_TRANSFER"] = "1"


def log(msg: str) -> None:
    print(f"[Qwen4 {GPU_PRESET} · {SOURCE_LABEL}] {msg}", flush=True)


def set_status(phase: str, message: str) -> None:
    try:
        tmp = STATUS_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump({"status": "loading", "phase": phase, "message": message}, fh)
        os.replace(tmp, STATUS_FILE)
    except OSError:
        pass


def run(cmd, check: bool = True, env=None) -> subprocess.CompletedProcess:
    log(f"$ {' '.join(cmd)}")
    return subprocess.run(cmd, check=check, env=env)


def detect_gpu_vram_gib():
    try:
        res = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
            capture_output=True,
            text=True,
            timeout=10,
            check=True,
        )
        line = res.stdout.strip().splitlines()[0]
        parts = [p.strip() for p in line.split(",")]
        return parts[0], float(parts[1]) / 1024.0
    except Exception:
        return "Unknown GPU", 0.0


def get_available_ram_gib() -> float:
    try:
        with open("/proc/meminfo", "r", encoding="utf-8") as fh:
            for line in fh:
                if line.startswith("MemAvailable:"):
                    kb = float(line.split()[1])
                    return kb / (1024.0 * 1024.0)
    except Exception:
        pass
    return 0.0


def apply_gpu_safety_guards():
    """Guard 24 GB L4 runtimes from OOM if an A100 notebook unexpectedly lands on an L4 GPU."""
    global SOURCE_ID, SOURCE_LABEL, REPO_ID, QUANT, CACHE_KEY, EXACT_FILES, MMPROJ_PATH
    global OFFLOAD_ENGRAM_CPU, KV_CACHE_K, KV_CACHE_V, BATCH_SIZE, UBATCH_SIZE, ENABLE_MTP_SPEC
    gpu_name, vram_gib = detect_gpu_vram_gib()
    avail_ram_gib = get_available_ram_gib()
    log(f"Hardware: {gpu_name} ({vram_gib:.1f} GiB VRAM) · Host RAM available: {avail_ram_gib:.1f} GiB")

    if 0 < vram_gib < 30.0:
        BATCH_SIZE = min(BATCH_SIZE, 2048)
        UBATCH_SIZE = min(UBATCH_SIZE, 1024)
        if not OFFLOAD_ENGRAM_CPU:
            log("L4/24 GB GPU detected -> forcing -ot per_layer_token_embd=CPU so Engram stays in High-RAM.")
            OFFLOAD_ENGRAM_CPU = True
        if QUANT not in L4_SAFE_QUANTS:
            if AUTO_FALLBACK_L4:
                log(
                    f"L4/24 GB GPU detected with A100 quant {QUANT} -> auto-switching to "
                    f"{L4_FALLBACK_SOURCE_LABEL} {L4_FALLBACK_QUANT} (15.5 GB core + 11.5 GB Engram) + Q8 K / Q4 V KV."
                )
                SOURCE_ID = L4_FALLBACK_SOURCE_ID
                SOURCE_LABEL = L4_FALLBACK_SOURCE_LABEL
                REPO_ID = L4_FALLBACK_REPO_ID
                QUANT = L4_FALLBACK_QUANT
                CACHE_KEY = L4_FALLBACK_CACHE_KEY
                EXACT_FILES = list(L4_FALLBACK_FILES)
                MMPROJ_PATH = L4_FALLBACK_MMPROJ
                KV_CACHE_K = "q8_0"
                KV_CACHE_V = "q4_0"
                ENABLE_MTP_SPEC = True
            else:
                log(
                    f"WARNING: {QUANT} core weights exceed 24 GB L4 VRAM. "
                    f"Enable AUTO_FALLBACK_L4 or switch to Heretic v3 GSQ-RCO-IQ3_XXS."
                )
        elif CONTEXT_SIZE >= 262144 and KV_CACHE_K == "q8_0" and KV_CACHE_V == "q8_0" and QUANT in {"GSQ-RCO-IQ3_XXS", "GSQ-RCO-IQ3_S", "HERETIC-UD-Q2_K_XL", "UD-IQ3_XXS", "UD-Q2_K_XL"}:
            log(f"{QUANT} @ 262k on L4 24 GB -> switching KV cache to asymmetric Q8_0 K / Q4_0 V for safe Vision headroom.")
            KV_CACHE_K = "q8_0"
            KV_CACHE_V = "q4_0"


def ensure_hf_packages() -> None:
    need = []
    for mod in ("huggingface_hub", "hf_transfer"):
        try:
            __import__(mod)
        except ImportError:
            need.append(mod)
    if need:
        set_status("installing_deps", "Installing huggingface_hub and hf_transfer...")
        run([sys.executable, "-m", "pip", "install", "-q", "-U", *need])


def is_port_open(port: int) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=1.0):
            return True
    except OSError:
        return False


def stop_status_stub() -> None:
    if os.path.exists(STUB_PID_FILE):
        try:
            pid = int(Path(STUB_PID_FILE).read_text(encoding="utf-8").strip())
            os.kill(pid, signal.SIGTERM)
        except Exception:
            pass
        try:
            os.remove(STUB_PID_FILE)
        except OSError:
            pass
    subprocess.run(["pkill", "-f", "qwen4_status_stub.py"], check=False)
    for _ in range(30):
        if not is_port_open(PORT):
            return
        time.sleep(0.1)


def wait_for_health(port: int, timeout_s: int = 420) -> bool:
    deadline = time.time() + timeout_s
    last_print = 0.0
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=3) as resp:
                body = resp.read().decode("utf-8", errors="replace")
                if resp.status == 200 and '"ok"' in body.lower():
                    return True
        except Exception:
            pass
        now = time.time()
        if now - last_print >= 10.0:
            elapsed = int(now - (deadline - timeout_s))
            log(f"Loading model eagerly into GPU VRAM + High-RAM... ({elapsed}s elapsed)")
            last_print = now
        time.sleep(2.0)
    return False


def fast_buffered_copy(src: str, dst: str, label: str, buf_mb: int = 8) -> None:
    """Atomic buffered copy (.part -> os.replace) with throughput reporting."""
    total = os.path.getsize(src)
    tmp = dst + ".part"
    buf_size = buf_mb * 1024 * 1024
    copied = 0
    t0 = time.time()
    last_log = t0

    with open(src, "rb") as fsrc, open(tmp, "wb") as fdst:
        while True:
            chunk = fsrc.read(buf_size)
            if not chunk:
                break
            fdst.write(chunk)
            copied += len(chunk)
            now = time.time()
            if now - last_log >= 5.0:
                pct = (copied / total * 100.0) if total else 100.0
                mbps = (copied / (1024 * 1024)) / max(0.1, now - t0)
                msg = f"{label}: {copied / (1024**3):.2f} / {total / (1024**3):.2f} GiB ({pct:.0f}% · {mbps:.0f} MB/s)"
                log(msg)
                set_status("staging_nvme", msg)
                last_log = now
        fdst.flush()
        os.fsync(fdst.fileno())

    os.replace(tmp, dst)
    elapsed = max(0.1, time.time() - t0)
    log(f"Finished {label} ({total / (1024**3):.2f} GiB in {elapsed:.1f}s · {(total / (1024**2)) / elapsed:.0f} MB/s)")


def prune_other_local_models(keep_dir: str) -> None:
    """Free local NVMe space from older Qwen 4 models under /content/models/qwen4 (never touches Google Drive)."""
    if not os.path.isdir(LOCAL_MODEL_ROOT):
        return
    keep_abs = os.path.abspath(keep_dir)
    for root, dirs, _ in os.walk(LOCAL_MODEL_ROOT, topdown=True):
        for d in list(dirs):
            full = os.path.abspath(os.path.join(root, d))
            if full == keep_abs or keep_abs.startswith(full + os.sep):
                continue
            log(f"Pruning unused local NVMe cache folder to maximize SSD headroom: {full}")
            shutil.rmtree(full, ignore_errors=True)
            dirs.remove(d)


def prewarm_files_into_ram(paths) -> None:
    """
    Sequentially read staged NVMe weights into Linux RAM page cache (2-4 GB/s) before starting llama-server.
    Prevents cold random page faults during model loading or Engram lookups.
    """
    valid_paths = [p for p in paths if p and os.path.isfile(p) and not os.path.islink(p)]
    if not valid_paths:
        return
    total_bytes = sum(os.path.getsize(p) for p in valid_paths)
    avail_ram_gib = get_available_ram_gib()
    total_gib = total_bytes / (1024 ** 3)
    if avail_ram_gib < total_gib + 4.0:
        log(f"Skipping full RAM pre-warm ({avail_ram_gib:.1f} GiB free RAM vs {total_gib:.1f} GiB files); llama-server will read directly from local NVMe.")
        return

    set_status("prewarming_ram", f"Pre-warming {total_gib:.1f} GiB of local NVMe weights into High-RAM page cache...")
    log(f"Pre-warming {total_gib:.1f} GiB from local NVMe into High-RAM page cache (zero streaming stalls)...")
    t0 = time.time()

    def _scan_file(fpath: str) -> int:
        sz = os.path.getsize(fpath)
        with open(fpath, "rb") as fh:
            if hasattr(os, "posix_fadvise") and hasattr(os, "POSIX_FADV_WILLNEED"):
                try:
                    os.posix_fadvise(fh.fileno(), 0, sz, os.POSIX_FADV_WILLNEED)
                except OSError:
                    pass
            while fh.read(16 * 1024 * 1024):
                pass
        return sz

    with concurrent.futures.ThreadPoolExecutor(max_workers=min(3, len(valid_paths))) as ex:
        list(ex.map(_scan_file, valid_paths))

    elapsed = max(0.1, time.time() - t0)
    log(f"RAM page cache hot! Pre-warmed {total_gib:.2f} GiB in {elapsed:.1f}s ({(total_bytes / (1024**2)) / elapsed:.0f} MB/s)")


def find_llama_binary_and_ld(root_dir: str):
    binary = None
    lib_dirs = set()
    for base, _, files in os.walk(root_dir):
        for fname in files:
            fpath = os.path.join(base, fname)
            if fname == "llama-server" and os.path.isfile(fpath):
                os.chmod(fpath, 0o755)
                binary = fpath
            if ".so" in fname:
                lib_dirs.add(base)
    return binary, sorted(lib_dirs)


def verify_llama_binary(binary: str, lib_dirs) -> bool:
    env = os.environ.copy()
    if lib_dirs:
        prev = env.get("LD_LIBRARY_PATH", "")
        env["LD_LIBRARY_PATH"] = ":".join(lib_dirs + ([prev] if prev else []))
    try:
        res = subprocess.run([binary, "--version"], env=env, capture_output=True, text=True, timeout=15)
        if res.returncode == 0:
            first_line = (res.stdout or res.stderr).strip().splitlines()[:1]
            log(f"Verified llama-server binary: {first_line[0] if first_line else binary}")
            return True
        log(f"Binary smoke test exited {res.returncode}: {(res.stderr or res.stdout)[:240]}")
        return False
    except Exception as exc:
        log(f"Binary smoke test failed: {exc}")
        return False


def inspect_llama_help(binary: str, lib_dirs) -> str:
    env = os.environ.copy()
    if lib_dirs:
        prev = env.get("LD_LIBRARY_PATH", "")
        env["LD_LIBRARY_PATH"] = ":".join(lib_dirs + ([prev] if prev else []))
    try:
        res = subprocess.run([binary, "--help"], env=env, capture_output=True, text=True, timeout=15)
        return (res.stdout or "") + "\\n" + (res.stderr or "")
    except Exception:
        return ""


def install_llama_server():
    set_status("installing_llama", "Checking / installing latest prebuilt CUDA 12 llama-server (with Qwen 4 MTP support)...")
    existing_bin, existing_libs = find_llama_binary_and_ld(LLAMA_BIN_DIR)
    if existing_bin and verify_llama_binary(existing_bin, existing_libs):
        return existing_bin, existing_libs

    os.makedirs(LLAMA_BIN_DIR, exist_ok=True)
    log("Fetching latest ggml-org/llama.cpp prebuilt Ubuntu CUDA 12.x release...")
    req = urllib.request.Request(
        "https://api.github.com/repos/ggml-org/llama.cpp/releases/latest",
        headers={"User-Agent": "H3-Colab-Studio-Qwen4"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        release = json.loads(resp.read().decode("utf-8"))

    tag = release.get("tag_name", "latest")
    assets = release.get("assets", [])

    def pick_asset(prefix: str):
        for a in assets:
            name = a.get("name", "")
            low = name.lower()
            if (
                low.startswith(prefix)
                and "ubuntu-cuda-12" in low
                and "cuda-13" not in low
                and "arm64" not in low
                and low.endswith(".tar.gz")
            ):
                return a
        return None

    main_asset = pick_asset("llama-")
    cudart_asset = pick_asset("cudart-")

    if main_asset:
        targets = [main_asset] + ([cudart_asset] if cudart_asset else [])
        for asset in targets:
            archive_path = os.path.join(LLAMA_BIN_DIR, asset["name"])
            if not os.path.exists(archive_path) or os.path.getsize(archive_path) < 1024 * 1024:
                log(f"Downloading {asset['name']} ({tag})...")
                run(["curl", "-fL", "--retry", "3", "-o", archive_path, asset["browser_download_url"]])
            log(f"Extracting {asset['name']}...")
            with tarfile.open(archive_path, "r:gz") as tf:
                tf.extractall(LLAMA_BIN_DIR)
            try:
                os.remove(archive_path)
            except OSError:
                pass

        binary, lib_dirs = find_llama_binary_and_ld(LLAMA_BIN_DIR)
        if binary and verify_llama_binary(binary, lib_dirs):
            return binary, lib_dirs

    log("Prebuilt CUDA 12 binary unavailable or incompatible — falling back to CMake CUDA build...")
    src_dir = "/content/llama.cpp"
    if not os.path.exists(src_dir):
        run(["git", "clone", "--depth", "1", "https://github.com/ggml-org/llama.cpp.git", src_dir])
    build_dir = os.path.join(src_dir, "build")
    run(["cmake", "-B", build_dir, "-S", src_dir, "-DGGML_CUDA=ON", "-DLLAMA_BUILD_TESTS=OFF", "-DLLAMA_BUILD_EXAMPLES=OFF"])
    run(["cmake", "--build", build_dir, "--config", "Release", "--target", "llama-server", "-j", str(os.cpu_count() or 8)])
    binary, lib_dirs = find_llama_binary_and_ld(build_dir)
    if not binary:
        raise RuntimeError("Failed to locate llama-server after build.")
    return binary, lib_dirs


def check_drive_download_and_stage_nvme():
    """
    Drive-first workflow (supports single-file HauhauCS, 2-shard Heretic v3, and Legacy huihui-ai):
      1. Inspect HF repo metadata for exact model file(s) and byte sizes.
      2. For each required file (GGUF weight(s) + mmproj):
         - If present in Google Drive (namespaced or legacy flat path, byte-verified): SKIP HF download -> fast copy to local NVMe SSD.
         - If missing in Google Drive: download via hf_transfer straight into local NVMe -> mirror atomically to Google Drive.
      3. NEVER launch llama-server off Google Drive FUSE unless local NVMe truly cannot hold the model.
    """
    ensure_hf_packages()
    from huggingface_hub import HfApi, hf_hub_download

    set_status("checking_drive", f"Checking Google Drive cache for {SOURCE_LABEL} {QUANT}...")
    api = HfApi()
    log(f"Inspecting {REPO_ID} for {QUANT} weights...")
    info = api.repo_info(repo_id=REPO_ID, files_metadata=True)
    size_map = {s.rfilename: (s.size or 0) for s in info.siblings}

    if EXACT_FILES:
        shard_files = [f for f in EXACT_FILES if f in size_map]
        missing = [f for f in EXACT_FILES if f not in size_map]
        if missing:
            raise RuntimeError(f"Expected file(s) {missing} not found in {REPO_ID}.")
    else:
        quant_prefix = f"unsloth/{CACHE_KEY}/"
        shard_files = sorted(
            f for f in size_map.keys()
            if f.startswith(quant_prefix) and f.endswith(".gguf")
        )
        if not shard_files:
            raise RuntimeError(f"No GGUF shards found under {quant_prefix} in {REPO_ID}.")

    needed_files = list(shard_files)
    if WITH_VISION:
        if MMPROJ_PATH not in size_map:
            raise RuntimeError(f"Expected Vision projector {MMPROJ_PATH} not found in {REPO_ID}.")
        needed_files.append(MMPROJ_PATH)

    total_bytes = sum(size_map.get(f, 0) for f in needed_files)
    log(f"Required files for {SOURCE_LABEL} {QUANT} ({total_bytes / (1024**3):.2f} GiB total):")
    for f in needed_files:
        log(f"  - {f} ({size_map.get(f, 0) / (1024**3):.2f} GiB)")

    drive_mounted = USE_DRIVE_CACHE and os.path.isdir("/content/drive/MyDrive")
    if USE_DRIVE_CACHE and not drive_mounted:
        log("WARNING: Google Drive is not mounted at /content/drive/MyDrive. Run Cell 1 first to enable Drive caching.")

    drive_dir = os.path.join(DRIVE_CACHE_ROOT, SOURCE_ID, CACHE_KEY)
    legacy_drive_dir = os.path.join(DRIVE_CACHE_ROOT, CACHE_KEY) if SOURCE_ID == "huihui_legacy" else None
    local_dir = os.path.join(LOCAL_MODEL_ROOT, SOURCE_ID, CACHE_KEY)
    os.makedirs(local_dir, exist_ok=True)
    if drive_mounted:
        os.makedirs(drive_dir, exist_ok=True)

    # Ensure local NVMe has enough room by pruning stale local models first
    free_local_bytes = shutil.disk_usage("/content").free
    if free_local_bytes < total_bytes + 8 * (1024 ** 3):
        prune_other_local_models(local_dir)
        free_local_bytes = shutil.disk_usage("/content").free

    stage_to_local = free_local_bytes > (total_bytes + 6 * (1024 ** 3))
    log(
        f"Local /content NVMe free: {free_local_bytes / (1024**3):.1f} GiB · "
        f"{'Staging weights onto local NVMe SSD (zero Drive FUSE stalls)' if stage_to_local else 'WARNING: Tight local NVMe — symlinking from Drive'}"
    )

    def size_ok(path: str, expected_sz: int) -> bool:
        return bool(path and os.path.exists(path) and (expected_sz == 0 or os.path.getsize(path) == expected_sz))

    resolved = {}
    drive_stage_jobs = []
    hf_download_jobs = []

    for rel_path in needed_files:
        fname = os.path.basename(rel_path)
        expected_sz = size_map.get(rel_path, 0)
        local_target = os.path.join(local_dir, fname)
        drive_target = os.path.join(drive_dir, fname) if drive_mounted else None
        legacy_target = os.path.join(legacy_drive_dir, fname) if (drive_mounted and legacy_drive_dir) else None

        existing_drive = None
        if drive_target and size_ok(drive_target, expected_sz):
            existing_drive = drive_target
        elif legacy_target and size_ok(legacy_target, expected_sz):
            existing_drive = legacy_target

        # 1. Already verified on local NVMe SSD
        if size_ok(local_target, expected_sz) and not os.path.islink(local_target):
            log(f"[NVMe HIT] Already staged locally: {fname}")
            if drive_target and not existing_drive:
                try:
                    drive_free = shutil.disk_usage("/content/drive/MyDrive").free
                    if drive_free > expected_sz + 2 * (1024 ** 3):
                        fast_buffered_copy(local_target, drive_target, f"Caching {fname} -> Google Drive")
                except Exception as exc:
                    log(f"Drive backup skipped for {fname}: {exc}")
            resolved[rel_path] = local_target
            continue

        # 2. Present in Google Drive -> skip HF download completely!
        if existing_drive:
            log(f"[DRIVE HIT] Found verified {fname} in Google Drive — skipping Hugging Face download.")
            if stage_to_local:
                if os.path.islink(local_target) or os.path.exists(local_target):
                    os.remove(local_target)
                drive_stage_jobs.append((rel_path, existing_drive, local_target, fname))
            else:
                if os.path.islink(local_target) or os.path.exists(local_target):
                    os.remove(local_target)
                os.symlink(existing_drive, local_target)
                resolved[rel_path] = local_target
            continue

        # 3. Missing from both Drive and local NVMe -> queue HF download
        hf_download_jobs.append((rel_path, fname, expected_sz, local_target, drive_target))

    # Parallel Drive -> local NVMe copy (saturates Colab Drive read bandwidth)
    if drive_stage_jobs:
        set_status("staging_nvme", f"Copying {len(drive_stage_jobs)} cached file(s) from Google Drive to local NVMe SSD...")
        def _stage_one(job):
            rel_path, src, dst, fname = job
            fast_buffered_copy(src, dst, f"Drive -> NVMe ({fname})", buf_mb=8)
            return rel_path, dst

        with concurrent.futures.ThreadPoolExecutor(max_workers=min(2, len(drive_stage_jobs))) as ex:
            for rel_path, dst in ex.map(_stage_one, drive_stage_jobs):
                resolved[rel_path] = dst

    # Download missing files straight to local NVMe -> persist atomically to Google Drive
    for idx, (rel_path, fname, expected_sz, local_target, drive_target) in enumerate(hf_download_jobs, 1):
        msg = f"Downloading {fname} ({idx}/{len(hf_download_jobs)}, {expected_sz / (1024**3):.2f} GiB) from Hugging Face..."
        log(msg)
        set_status("downloading_to_drive", msg)

        dl_dir = local_dir if stage_to_local or not drive_mounted else drive_dir
        downloaded = hf_hub_download(
            repo_id=REPO_ID,
            filename=rel_path,
            local_dir=dl_dir,
        )
        dest_path = os.path.join(dl_dir, fname)
        if os.path.abspath(downloaded) != os.path.abspath(dest_path):
            if os.path.exists(dest_path):
                os.remove(dest_path)
            shutil.move(downloaded, dest_path)

        # Clean up any HF metadata cache folder under dl_dir to avoid wasting NVMe space
        hf_meta_cache = os.path.join(dl_dir, ".cache")
        if os.path.isdir(hf_meta_cache):
            shutil.rmtree(hf_meta_cache, ignore_errors=True)

        if expected_sz and os.path.getsize(dest_path) != expected_sz:
            raise RuntimeError(
                f"Downloaded {fname} size mismatch: got {os.path.getsize(dest_path)} vs expected {expected_sz} bytes."
            )

        if drive_mounted and dl_dir == local_dir and drive_target:
            try:
                drive_free = shutil.disk_usage("/content/drive/MyDrive").free
                if drive_free > expected_sz + 2 * (1024 ** 3):
                    set_status("downloading_to_drive", f"Saving {fname} into Google Drive cache for future sessions...")
                    fast_buffered_copy(dest_path, drive_target, f"NVMe -> Google Drive ({fname})", buf_mb=8)
                else:
                    log(f"Skipping Drive save for {fname} (Google Drive free space < required).")
            except Exception as exc:
                log(f"Drive save skipped for {fname}: {exc}")
            resolved[rel_path] = dest_path
        elif drive_mounted and dl_dir == drive_dir:
            if os.path.islink(local_target) or os.path.exists(local_target):
                os.remove(local_target)
            os.symlink(dest_path, local_target)
            resolved[rel_path] = local_target
        else:
            resolved[rel_path] = dest_path

    # Pre-warm all local NVMe weights sequentially into High-RAM page cache
    prewarm_files_into_ram(list(resolved.values()))

    first_shard = next((resolved[f] for f in shard_files if "00001-of-" in f), resolved[shard_files[0]])
    mmproj_local = resolved.get(MMPROJ_PATH) if WITH_VISION else None
    return first_shard, mmproj_local, total_bytes


def warmup_running_server(port: int) -> None:
    """Fire a tiny 1-token completion so CUDA graphs, MTP head, and Engram RAM pages are hot before first prompt."""
    headers = {"Content-Type": "application/json"}
    if os.path.exists(API_KEY_FILE):
        key = Path(API_KEY_FILE).read_text(encoding="utf-8").strip()
        if key:
            headers["Authorization"] = f"Bearer {key}"
    body = json.dumps({
        "model": "qwen4",
        "messages": [{"role": "user", "content": "Reply with OK."}],
        "max_tokens": 4,
        "temperature": 0.0,
    }).encode("utf-8")
    try:
        t0 = time.time()
        req = urllib.request.Request(f"http://127.0.0.1:{port}/v1/chat/completions", data=body, headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=90) as resp:
            resp.read()
        log(f"Warmup complete in {time.time() - t0:.1f}s — CUDA kernels, MTP head & Engram lookup pages are hot!")
    except Exception as exc:
        log(f"Post-boot warmup skipped ({exc}) — server is still healthy and ready.")


def launch_llama_server(binary: str, lib_dirs, model_path: str, mmproj_path, total_bytes: int):
    # Cleanly stop any stale llama-server and hand off port from Cell 2's status stub
    subprocess.run(["pkill", "-f", "llama-server"], check=False)
    stop_status_stub()
    time.sleep(0.5)

    help_text = inspect_llama_help(binary, lib_dirs)
    avail_ram_gib = get_available_ram_gib()
    total_gib = total_bytes / (1024 ** 3)
    use_eager_no_mmap = LOAD_STRATEGY == "eager_ram" and avail_ram_gib >= (total_gib + 4.0)

    if LOAD_STRATEGY == "eager_ram" and not use_eager_no_mmap:
        log(f"Host RAM available ({avail_ram_gib:.1f} GiB) is tight for eager --no-mmap ({total_gib:.1f} GiB) -> using local NVMe --mmap.")

    os.makedirs(KV_SLOTS_DIR, exist_ok=True)
    cpu_threads = max(2, min(16, (os.cpu_count() or 8)))
    cmd = [
        binary,
        "--model", model_path,
        "--no-mmap" if use_eager_no_mmap else "--mmap",
        "-ngl", "99",
        "-np", "1",
        "-t", str(cpu_threads),
        "-b", str(BATCH_SIZE),
        "-ub", str(UBATCH_SIZE),
        "-c", str(CONTEXT_SIZE),
        "--cache-type-k", KV_CACHE_K,
        "--cache-type-v", KV_CACHE_V,
        "--jinja",
        "--reasoning", REASONING_MODE,
        "--reasoning-budget", str(REASONING_BUDGET),
        "--no-reasoning-preserve",
        "--temp", "1.0" if REASONING_MODE != "off" else "0.7",
        "--top-p", "0.95" if REASONING_MODE != "off" else "0.80",
        "--top-k", "20",
        "--min-p", "0.0",
        "--presence-penalty", "0.0" if REASONING_MODE != "off" else "1.5",
        "--host", "127.0.0.1",
        "--port", str(PORT),
    ]

    # Disable lazy streaming explicitly if this llama.cpp build exposes --lazy-mode
    if "--lazy-mode" in help_text:
        cmd.extend(["--lazy-mode", "off" if use_eager_no_mmap else "on"])

    # Enable Flash Attention automatically for fast 262k / Vision prefill on L4 (sm_89) & A100 (sm_80)
    if "--flash-attn" in help_text or "-fa " in help_text:
        if "-fa, --flash-attn [on|off|auto]" in help_text or "--flash-attn [on|off|auto]" in help_text or "on|off|auto" in help_text:
            cmd.extend(["-fa", "on"])
        else:
            cmd.append("-fa")

    # Local NVMe slot persistence for deterministic KV prefix reuse across turns
    if "--slot-save-path" in help_text:
        cmd.extend(["--slot-save-path", KV_SLOTS_DIR])

    # Native Qwen 4 Multi-Token Prediction (MTP) self-speculative decoding (+16% to +35% faster decode)
    if ENABLE_MTP_SPEC:
        if "--spec-type" in help_text:
            cmd.extend(["--spec-type", "draft-mtp"])
            if "--spec-draft-n-max" in help_text:
                cmd.extend(["--spec-draft-n-max", str(MTP_DRAFT_MAX)])
            log(f"Enabled native MTP self-speculative decoding (--spec-type draft-mtp, depth {MTP_DRAFT_MAX}).")
        else:
            log("Current llama-server binary does not expose --spec-type; continuing without MTP speculation.")

    if OFFLOAD_ENGRAM_CPU:
        cmd.extend(["-ot", "per_layer_token_embd=CPU"])

    if mmproj_path:
        cmd.extend(["--mmproj", mmproj_path])

    if REQUIRE_API_KEY:
        import secrets
        if os.path.exists(API_KEY_FILE):
            api_key = Path(API_KEY_FILE).read_text(encoding="utf-8").strip()
        else:
            api_key = secrets.token_urlsafe(24)
            Path(API_KEY_FILE).write_text(api_key, encoding="utf-8")
        cmd.extend(["--api-key", api_key])
    elif os.path.exists(API_KEY_FILE):
        os.remove(API_KEY_FILE)

    env = os.environ.copy()
    if lib_dirs:
        prev = env.get("LD_LIBRARY_PATH", "")
        env["LD_LIBRARY_PATH"] = ":".join(lib_dirs + ([prev] if prev else []))

    log(f"Launching llama-server ({'Eager Resident --no-mmap' if use_eager_no_mmap else 'Local NVMe --mmap'})...")
    log("Command: " + " ".join(cmd))
    with open(LOG_FILE, "w", encoding="utf-8") as log_fh:
        subprocess.Popen(
            cmd,
            stdout=log_fh,
            stderr=subprocess.STDOUT,
            env=env,
            start_new_session=True,
        )

    if not wait_for_health(PORT, timeout_s=420):
        log("ERROR: llama-server did not become healthy within 420s. Last 60 log lines:")
        if os.path.exists(LOG_FILE):
            with open(LOG_FILE, "r", encoding="utf-8", errors="replace") as fh:
                tail = fh.readlines()[-60:]
                print("".join(tail), flush=True)
        sys.exit(1)

    warmup_running_server(PORT)
    tunnel_url = Path("/content/.qwen4_tunnel_url").read_text(encoding="utf-8").strip() if os.path.exists("/content/.qwen4_tunnel_url") else f"http://127.0.0.1:{PORT}"
    log("=" * 72)
    log(f"READY! Qwen 4 ({SOURCE_LABEL} · {QUANT} · Colab {GPU_PRESET}) is hot & live!")
    log(f"Tunnel URL : {tunnel_url}")
    log(f"OpenAI API : {tunnel_url}/v1")
    log("=" * 72)


def main() -> None:
    log(f"Starting Qwen 4 {GPU_PRESET} Drive-First Zero-Stall Loader ({SOURCE_LABEL} · {QUANT}, ~{EXPECTED_TOTAL_GB} GB)...")
    try:
        apply_gpu_safety_guards()
        model_path, mmproj_path, total_bytes = check_drive_download_and_stage_nvme()
        binary, lib_dirs = install_llama_server()
        launch_llama_server(binary, lib_dirs, model_path, mmproj_path, total_bytes)
    except Exception as exc:
        set_status("error", f"Setup failed: {exc}")
        raise


if __name__ == "__main__":
    main()
`;
}

/**
 * Cell 3: Write the fast Drive-First & Zero-Stall Loader script to /content/colab_qwen4_setup.py.
 */
export function generateQwen4WriteScriptCell(config: Qwen4NotebookConfig): string {
  return `%%writefile /content/colab_qwen4_setup.py
${generateQwen4SetupPython(config)}`;
}

/**
 * Cell 4: Check Google Drive -> Download to Drive if missing -> Stage to local NVMe -> Pre-warm RAM -> Launch & Warmup llama-server.
 */
export function generateQwen4LaunchCell(config: Qwen4NotebookConfig): string {
  const sourceSpec = getQwen4ModelSource(config.modelSource);
  const kv = resolveKvCacheTypes(config.kvCacheQuant);
  const { batch, ubatch } = resolvePrefillBatchSizes(config.gpuPreset);
  const useMtp = Boolean(config.enableMtpSpeculative && sourceSpec.supportsMtp);
  const loadLabel =
    config.loadStrategy === 'nvme_mmap' ? 'Local NVMe --mmap' : 'Eager Resident --no-mmap';

  return `# Cell 4: Check Google Drive, Download Qwen 4 if Missing, and Boot Fast Zero-Stall Server
import os
import subprocess
from pathlib import Path

# Runs /content/colab_qwen4_setup.py:
#   1. Checks /content/drive/MyDrive for verified ${sourceSpec.shortLabel} weights (downloads to Drive only if missing)
#   2. Parallel-copies weights to fast local NVMe SSD (never streams from Google Drive FUSE)
#   3. Pre-warms High-RAM + launches llama-server (${loadLabel}${useMtp ? ' + MTP draft-mtp' : ''}) + 1-token warmup
res = subprocess.run(["python3", "/content/colab_qwen4_setup.py"])
if res.returncode != 0:
    raise RuntimeError("colab_qwen4_setup.py failed — inspect output above or /content/llama_server.log.")

tunnel_url = Path("/content/.qwen4_tunnel_url").read_text(encoding="utf-8").strip() if os.path.exists("/content/.qwen4_tunnel_url") else "(run Cell 2 first to open Cloudflare tunnel)"
api_key = Path("/content/.qwen4_api_key").read_text(encoding="utf-8").strip() if os.path.exists("/content/.qwen4_api_key") else ""

print("\\n" + "=" * 72)
print("  QWEN 4 35B-A3B (${sourceSpec.shortLabel.toUpperCase()} · COLAB ${config.gpuPreset}) IS READY!")
print("=" * 72)
print(f"  Model & Quant  : ${sourceSpec.repoId} · ${config.quant}")
print(f"  Vision & Think : Vision=${config.withVision ? sourceSpec.mmprojLabel : 'OFF'} · Thinking=${config.reasoning} (budget ${config.reasoningBudget})")
print(f"  Speed & Ctx    : ${config.contextSize} ctx (${kv.shortLabel} KV) · -b ${batch} -ub ${ubatch} · MTP=${useMtp ? 'draft-mtp (depth 2)' : 'OFF'}")
print(f"  Loading Mode   : ${loadLabel}")
print(f"  Tunnel URL     : {tunnel_url}")
print(f"  Built-in WebUI : {tunnel_url}")
print(f"  OpenAI API     : {tunnel_url}/v1")
if api_key:
    print(f"  API Key        : {api_key}")
else:
    print("  API Key        : (none — open behind random Cloudflare URL)")
print("=" * 72)
print("Paste the Tunnel URL into H3 Colab Studio -> Qwen 4 Colab tab!")`;
}

/** Backwards-compatible alias for older imports */
export const generateQwen4LaunchTunnelCell = generateQwen4LaunchCell;

function toNotebookLines(source: string): string[] {
  const lines = source.split('\n');
  return lines.map((line, idx) => (idx < lines.length - 1 ? `${line}\n` : line));
}

export function generateQwen4NotebookJson(config: Qwen4NotebookConfig): Record<string, unknown> {
  const gpuType = config.gpuPreset === 'A100' ? 'A100' : 'L4';
  const sourceSpec = getQwen4ModelSource(config.modelSource);
  const quantSpec = getQwen4QuantSpec(config.quant);
  const mem = estimateQwen4Memory(config);
  const kv = resolveKvCacheTypes(config.kvCacheQuant);
  const { batch, ubatch } = resolvePrefillBatchSizes(config.gpuPreset);
  const useMtp = Boolean(config.enableMtpSpeculative && sourceSpec.supportsMtp);
  const loadDesc =
    config.loadStrategy === 'nvme_mmap'
      ? 'Local NVMe SSD `--mmap` (never streams over Google Drive FUSE)'
      : 'Eager Resident `--no-mmap` + RAM page-cache pre-warm + 1-token CUDA/Engram warmup (zero streaming stalls)';
  const runtimeNote =
    config.gpuPreset === 'L4'
      ? `Colab L4 (24 GB VRAM · 53 GB High-RAM) — keeps ${quantSpec.coreGiB} GiB GPU core + Vision + ${kv.shortLabel} KV (~${mem.vramUsedGiB} / 22.5 GiB) on L4 GPU while keeping the ${sourceSpec.engramLabel} eagerly resident in 53 GB CPU RAM.`
      : `Colab A100 40 GB (38.5 GiB usable VRAM · 83.5 GB High-RAM) — ~${mem.vramUsedGiB} / 38.5 GiB VRAM${config.autoFallbackToL4 ? ' (auto-falls back to Heretic v3 GSQ-RCO-IQ3_XXS + Q8 K / Q4 V KV if Colab assigns an L4).' : '.'}`;

  return {
    nbformat: 4,
    nbformat_minor: 0,
    metadata: {
      colab: {
        provenance: [],
        gpuType,
        machine_shape: 'hm',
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
        source: toNotebookLines(
          `# Qwen 4 35B-A3B · ${sourceSpec.shortLabel} (Colab ${config.gpuPreset} · Vision + Thinking + ${config.contextSize === 262144 ? '262k' : `${Math.round(config.contextSize / 1000)}k`})\n\n` +
            `### Boot Order (Run All Cells with \`Ctrl+F9\`)\n` +
            `1. **Cell 1 — Mount Google Drive First**: Mounts MyDrive and verifies GPU VRAM, High-RAM, and local NVMe space.\n` +
            `2. **Cell 2 — Establish Cloudflare Tunnel Immediately**: Prints your live \`trycloudflare.com\` URL right away (with live loading status updates) before downloading starts.\n` +
            `3. **Cell 3 — Write Fast Loader Script**: Writes \`/content/colab_qwen4_setup.py\`.\n` +
            `4. **Cell 4 — Sync Drive & Zero-Stall Load**: Checks Google Drive first (downloads to Drive only if missing), parallel-stages weights onto local NVMe SSD, pre-warms High-RAM, launches \`llama-server\` eagerly with MTP & prefix slot caching, and runs a 1-token warmup.\n\n` +
            `- **Target Runtime**: ${runtimeNote}\n` +
            `- **Model**: \`${sourceSpec.repoId}\` (\`${quantSpec.id}\` — ${quantSpec.shards} file${quantSpec.shards === 1 ? '' : 's'}, ${quantSpec.totalGb} GB)\n` +
            `- **Vision**: \`${config.withVision ? sourceSpec.mmprojPath : 'Disabled'}\`\n` +
            `- **Loading**: ${loadDesc}\n` +
            `- **Context, KV & Speedups**: \`${config.contextSize}\` ctx (\`${kv.shortLabel}\` KV) · \`-fa on -b ${batch} -ub ${ubatch}\` · \`--slot-save-path /content/kv_slots\`${useMtp ? ' · `--spec-type draft-mtp --spec-draft-n-max 2`' : ''}${config.offloadEngramToCpu ? ' · `-ot per_layer_token_embd=CPU`' : ''}\n`
        ),
      },
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source: toNotebookLines(generateQwen4DriveCell(config)),
      },
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source: toNotebookLines(generateQwen4TunnelCell(config)),
      },
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source: toNotebookLines(generateQwen4WriteScriptCell(config)),
      },
      {
        cell_type: 'code',
        execution_count: null,
        metadata: {},
        outputs: [],
        source: toNotebookLines(generateQwen4LaunchCell(config)),
      },
    ],
  };
}
