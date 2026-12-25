export type WorkspaceTab = 'bootstrap' | 'runtime' | 'troubleshooter' | 'director' | 'qwen4' | 'gallery';

export type ConnectionMode = 'disconnected' | 'live' | 'sandbox';

export type GpuPreset = 'L4' | 'A100';

export interface NotebookConfig {
  gpuPreset: GpuPreset;
  enableDriveCache: boolean;
  driveCacheFolder: string;
  comfyPort: number;
  agentPort: number;
  quantProfile: 'fp8_pruned' | 'int8_pruned' | 'bf16_full';
}

export type Qwen4ModelSourceId = 'hauhaucs_balanced' | 'heretic_v3' | 'huihui_legacy';

export type Qwen4QuantId =
  // HauhauCS Balanced (A100 primary)
  | 'Q4_K_P'
  | 'Q5_K_P'
  | 'Q3_K_P'
  // OS-Software Heretic v3 (L4 primary + smart GSQ-RCO)
  | 'GSQ-RCO-IQ3_XXS'
  | 'GSQ-RCO-IQ3_S'
  | 'GSQ-RCO-Q2_K_XL'
  | 'GSQ-RCO-IQ2_S'
  | 'HERETIC-UD-Q2_K_XL'
  | 'HERETIC-UD-Q4_K_XL'
  // Legacy huihui-ai fallback
  | 'UD-Q4_K_M'
  | 'UD-Q4_K_XL'
  | 'UD-Q3_K_XL'
  | 'UD-IQ3_XXS'
  | 'UD-Q2_K_XL'
  | 'UD-IQ2_XXS';

export type Qwen4ReasoningMode = 'on' | 'auto' | 'off';

export type Qwen4KvCacheQuant = 'q8_0' | 'q8_k_q4_v' | 'q4_0';

export type Qwen4LoadStrategy = 'eager_ram' | 'nvme_mmap';

export interface Qwen4NotebookConfig {
  gpuPreset: GpuPreset;
  modelSource: Qwen4ModelSourceId;
  quant: Qwen4QuantId;
  contextSize: 32768 | 65536 | 128000 | 262144;
  kvCacheQuant: Qwen4KvCacheQuant;
  loadStrategy: Qwen4LoadStrategy;
  enableMtpSpeculative: boolean;
  visionMaxDimension: 1280 | 0;
  withVision: boolean;
  reasoning: Qwen4ReasoningMode;
  reasoningBudget: number;
  offloadEngramToCpu: boolean;
  autoFallbackToL4: boolean;
  enableDriveCache: boolean;
  driveCacheFolder: string;
  requireApiKey: boolean;
  port: number;
}

export interface Qwen4HealthInfo {
  healthy: boolean;
  statusText: string;
  models: string[];
  activeModel: string | null;
}

export interface Qwen4Attachment {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  width?: number;
  height?: number;
  originalWidth?: number;
  originalHeight?: number;
  resized?: boolean;
}

export interface Qwen4ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  attachments?: Qwen4Attachment[];
  model?: string;
  createdAt: string;
  durationMs?: number;
  isH3Prompt?: boolean;
}

export interface ColabTelemetry {
  gpuName: string;
  vramUsedMb: number;
  vramTotalMb: number;
  ramUsedGb: number;
  ramTotalGb: number;
  diskFreeGb: number;
  bf16Supported: boolean;
  comfyRunning: boolean;
  comfyPort: number;
  comfyFlags: string[];
  setupState: 'idle' | 'running' | 'completed' | 'error';
  activeStageId: string | null;
  driveMounted: boolean;
  installedNodes: string[];
  installedModels: string[];
  agentVersion: string;
  downloadState?: 'idle' | 'running' | 'completed' | 'error';
  downloadMessage?: string;
  weightsOnLocalSsd?: boolean;
  stageState?: 'idle' | 'running' | 'completed' | 'error';
  stageMessage?: string;
  sageAttentionInstalled?: boolean;
  fbCacheInstalled?: boolean;
  audioNormalizerInstalled?: boolean;
}

export type DownloadBundleId =
  | 'prism_and_companions'
  | 'prism_int8'
  | 'companions'
  | 'pika_loras'
  | 'anime_upscaler'
  | 'vfx_embeddings'
  | 'qwen3vl_q4_gguf';

export interface SetupStage {
  id: string;
  number: string;
  title: string;
  description: string;
  status: 'pending' | 'running' | 'completed' | 'error';
  durationLabel?: string;
}

export type DriveModelCategory =
  | 'diffusion_models'
  | 'checkpoints'
  | 'vae'
  | 'text_encoders'
  | 'loras'
  | 'upscale_models'
  | 'embeddings';

export interface DriveModelItem {
  path: string;
  relativePath: string;
  name: string;
  sizeMb: number;
  suggestedCategory: DriveModelCategory;
  linked: boolean;
  linkedTarget: string | null;
}

export interface DriveScanResponse {
  driveMounted: boolean;
  root: string;
  models: DriveModelItem[];
}

export interface ComfyLaunchOptions {
  vramMode: 'normalvram' | 'lowvram' | 'highvram';
  bf16Unet: boolean;
  fp32Vae: boolean;
  fastMode: boolean;
  fastFp8Matmul: boolean;
  useSageAttention: boolean;
  reserveVramGb: number;
  previewMethod: 'none' | 'auto' | 'latent2rgb';
}

export type ProposalActionType = 'patch_file' | 'restart_comfy' | 'install_package' | 'clone_node';

export interface RepairProposal {
  id: string;
  title: string;
  rationale: string;
  actionType: ProposalActionType;
  filePath?: string;
  originalSnippet?: string;
  patchedSnippet?: string;
  newFileContent?: string;
  comfyOptions?: Partial<ComfyLaunchOptions>;
  packageName?: string;
  repoUrl?: string;
  applied?: boolean;
  rolledBack?: boolean;
}

export interface DiagnosisResult {
  summary: string;
  rootCause: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  affectedComponent: string;
  steps: string[];
  proposals: RepairProposal[];
}

export type ReferenceMediaKind = 'image' | 'video' | 'audio';

export interface ReferenceAsset {
  id: string;
  kind: ReferenceMediaKind;
  slotIndex: number; // 1-based for <Picture 1>, <Video 1>, <Audio 1>
  name: string;
  uploadedFilename?: string;
  previewUrl?: string;
  mimeType: string;
  sizeBytes: number;
}

export type H3PromptMode = 'T2VA' | 'I2VA' | 'FL2VA' | 'L2VA' | 'Ref2VA';

export type PostUpscaleMode =
  | 'none'
  | 'lanczos_1080p'
  | 'lanczos_sharpen_1080p'
  | 'realesrgan_anime_1080p'
  | 'realesrgan_blended_1080p';

export type H3SamplerName = 'euler' | 'res_multistep' | 'uni_pc' | 'dpmpp_2m' | 'lcm' | 'heun';
export type H3SchedulerName = 'beta' | 'simple' | 'sgm_uniform' | 'normal' | 'ddim_uniform' | 'manual';

export interface ShotCut {
  id: string;
  label: string;
  cutTime: string; // Empty for [Shot 1], MM:SS.mmm for later shots (e.g. "00:03.000")
  description: string;
  cameraMove: string;
}

export interface H3GenerationSettings {
  promptMode: H3PromptMode;
  useRawPrompt: boolean;
  rawPrompt: string;
  overallStyle: string;
  subjectDefinitions: string;
  refSummary: string;
  retentionAnalysis: string;
  shots: ShotCut[];
  audioPrompt: string; // maps to overall_soundscape
  nonDiegeticMusic: string; // maps to non_diegetic_music
  resolution: '480p' | '720p' | '768p';
  aspectRatio: '16:9' | '9:16' | '1:1';
  durationSeconds: number;
  fps: number;
  steps: number;
  cfg: number;
  seed: number;
  lockSeed: boolean;
  fidelityStrategy: 'match' | 'max';
  useFirstFrame: boolean;
  useLastFrame: boolean;
  checkpoint: string;
  textEncoder: string;
  loraName: string;
  loraStrength: number;
  samplerName: H3SamplerName;
  schedulerName: H3SchedulerName;
  flowMatchShift: number;
  manualSigmas: string;
  fbCacheThreshold: number;
  useSageAttentionPatch: boolean;
  lowVramAttentionChunks: 0 | 2 | 4;
  useChunkFeedForward: boolean;
  postUpscale: PostUpscaleMode;
  audioGainDb: number;
  audioNormalize: boolean;
  batchSeedCount: number;
}

export type RenderPhase =
  | 'queued'
  | 'encoding'
  | 'loading_dit'
  | 'sampling'
  | 'audio_vae'
  | 'video_vae'
  | 'upscaling'
  | 'muxing'
  | 'completed';

export interface RenderJob {
  id: string;
  promptId: string;
  createdAt: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'interrupted';
  phase?: RenderPhase;
  progressStep: number;
  totalSteps: number;
  livePercent?: number;
  secPerIter?: number;
  elapsedText?: string;
  etaText?: string;
  currentNode?: string;
  compiledPrompt: string;
  settings: H3GenerationSettings;
  outputFilename?: string;
  outputSubfolder?: string;
  outputType?: string;
  outputUrl?: string;
  durationRenderedSec?: number;
  hasAudio: boolean;
  errorMessage?: string;
  isSimulated?: boolean;
}
