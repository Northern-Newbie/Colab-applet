import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Download,
  FolderSearch,
  HardDrive,
  Link2,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
  Stethoscope,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  ColabTelemetry,
  ComfyLaunchOptions,
  ConnectionMode,
  DownloadBundleId,
  DriveModelCategory,
  DriveModelItem,
  SetupStage,
} from '../types/studio';

interface RuntimeViewProps {
  connectionMode: ConnectionMode;
  telemetry: ColabTelemetry | null;
  stages: SetupStage[];
  launchOptions: ComfyLaunchOptions;
  onLaunchOptionsChange: (next: ComfyLaunchOptions) => void;
  comfyLogs: string[];
  setupLogs: string[];
  isBusy: boolean;
  actionFeedback: string | null;
  onRefresh: () => Promise<void>;
  onRunSetup: (stageId?: string) => Promise<void>;
  onRestartComfy: () => Promise<void>;
  onStopComfy: () => Promise<void>;
  onFreeVram: () => Promise<void>;
  driveModels: DriveModelItem[];
  isScanningDrive: boolean;
  isLinkingDrive: boolean;
  isDownloadingBundle: boolean;
  isStagingSsd: boolean;
  isInstallingSage: boolean;
  isInstallingFbCache: boolean;
  isInstallingAudioNorm: boolean;
  driveError: string | null;
  onScanDrive: (query?: string) => Promise<void>;
  onLinkDriveModels: (items: Array<{ sourcePath: string; category: DriveModelCategory }>) => Promise<void>;
  onDownloadDriveBundle: (bundleId: DownloadBundleId) => Promise<void>;
  onStageLocalSsd: () => Promise<void>;
  onInstallSageAttention: () => Promise<void>;
  onInstallFbCache: () => Promise<void>;
  onInstallAudioNormalizer: () => Promise<void>;
  onOpenTroubleshooterWithLogs: (logsText: string) => void;
  onGoToBootstrap: () => void;
}

export function RuntimeView({
  connectionMode,
  telemetry,
  stages,
  launchOptions,
  onLaunchOptionsChange,
  comfyLogs,
  setupLogs,
  isBusy,
  actionFeedback,
  onRefresh,
  onRunSetup,
  onRestartComfy,
  onStopComfy,
  onFreeVram,
  driveModels,
  isScanningDrive,
  isLinkingDrive,
  isDownloadingBundle,
  isStagingSsd,
  isInstallingSage,
  isInstallingFbCache,
  isInstallingAudioNorm,
  driveError,
  onScanDrive,
  onLinkDriveModels,
  onDownloadDriveBundle,
  onStageLocalSsd,
  onInstallSageAttention,
  onInstallFbCache,
  onInstallAudioNormalizer,
  onOpenTroubleshooterWithLogs,
  onGoToBootstrap,
}: RuntimeViewProps) {
  const [activeLogTab, setActiveLogTab] = useState<'comfyui' | 'setup'>('comfyui');
  const [logSearch, setLogSearch] = useState('');
  const [driveSearch, setDriveSearch] = useState('');
  const [categoryOverrides, setCategoryOverrides] = useState<Record<string, DriveModelCategory>>({});

  if (connectionMode === 'disconnected' || !telemetry) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-2xl mx-auto my-8 space-y-4">
        <Cpu className="w-8 h-8 text-slate-400 mx-auto" />
        <h1 className="text-xl font-semibold text-slate-900">
          Connect a Colab Runtime First
        </h1>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          Start your Colab Bootstrap notebook and link its tunnel URL—or launch the interactive L4 sandbox—to run the automated MiniMax H3 setup and inspect live GPU telemetry.
        </p>
        <button
          type="button"
          onClick={onGoToBootstrap}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          Go to Colab Bootstrap
        </button>
      </div>
    );
  }

  const vramPercent =
    telemetry.vramTotalMb > 0
      ? Math.min(100, Math.round((telemetry.vramUsedMb / telemetry.vramTotalMb) * 100))
      : 0;
  const ramPercent =
    telemetry.ramTotalGb > 0
      ? Math.min(100, Math.round((telemetry.ramUsedGb / telemetry.ramTotalGb) * 100))
      : 0;

  const rawLogs = activeLogTab === 'comfyui' ? comfyLogs : setupLogs;
  const filteredLogs = logSearch.trim()
    ? rawLogs.filter((line) => line.toLowerCase().includes(logSearch.toLowerCase()))
    : rawLogs;

  return (
    <div className="space-y-6">
      {/* Header & Quick Controls */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {connectionMode === 'sandbox' ? 'Interactive L4 Sandbox' : 'Live Colab Tunnel'} · Agent {telemetry.agentVersion}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Setup &amp; Runtime Control
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isBusy}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
            Refresh Telemetry
          </button>
          <button
            type="button"
            onClick={() => onRunSetup()}
            disabled={isBusy || telemetry.setupState === 'running'}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {telemetry.setupState === 'running' ? 'Provisioning Running...' : 'Run Full H3 Setup'}
          </button>
        </div>
      </div>

      {actionFeedback && (
        <div className="px-4 py-3 bg-slate-900 text-slate-100 rounded-lg text-xs font-medium flex items-center justify-between gap-4">
          <span>{actionFeedback}</span>
        </div>
      )}

      {/* Telemetry Strip — Flat Single Elevation, Tabular Numerals */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>GPU Accelerator</span>
            <span className={telemetry.bf16Supported ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
              {telemetry.bf16Supported ? 'Native BF16' : 'No BF16'}
            </span>
          </div>
          <p className="text-sm font-semibold text-slate-900 truncate" title={telemetry.gpuName}>
            {telemetry.gpuName}
          </p>
          <p className="text-xs font-mono tabular-nums text-slate-500">
            Port {telemetry.comfyPort} · {telemetry.comfyRunning ? 'ComfyUI Active' : 'ComfyUI Stopped'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>GPU VRAM</span>
            <span className="font-mono tabular-nums text-slate-700">{vramPercent}%</span>
          </div>
          <p className="text-lg font-semibold font-mono tabular-nums text-slate-900">
            {(telemetry.vramUsedMb / 1024).toFixed(1)} / {(telemetry.vramTotalMb / 1024).toFixed(1)} GB
          </p>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${vramPercent > 88 ? 'bg-red-600' : vramPercent > 72 ? 'bg-amber-500' : 'bg-blue-600'}`}
              style={{ width: `${vramPercent}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Colab System RAM</span>
            <span className="font-mono tabular-nums text-slate-700">{ramPercent}%</span>
          </div>
          <p className="text-lg font-semibold font-mono tabular-nums text-slate-900">
            {telemetry.ramUsedGb.toFixed(1)} / {telemetry.ramTotalGb.toFixed(1)} GB
          </p>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-slate-700 rounded-full" style={{ width: `${ramPercent}%` }} />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Disk &amp; Drive Cache</span>
            <HardDrive className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <p className="text-lg font-semibold font-mono tabular-nums text-slate-900">
            {telemetry.diskFreeGb.toFixed(1)} GB free
          </p>
          <p className="text-xs text-slate-500">
            {telemetry.driveMounted ? 'Drive cache mounted' : 'Ephemeral /content storage'} · {telemetry.installedModels.length} weights
          </p>
        </div>
      </div>

      {/* 2-Column Middle: 6-Stage Provisioner + ComfyUI Launch Flags */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* 6-Stage Provisioning Pipeline */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                MiniMax H3 Provisioning Pipeline
              </h2>
              <p className="text-xs text-slate-500">
                Run all stages sequentially or re-run an individual step on the Colab VM.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {stages.filter((s) => s.status === 'completed').length}/{stages.length} complete
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {stages.map((stage) => (
              <div
                key={stage.id}
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0 flex items-start gap-3">
                  <span className="text-xs font-mono tabular-nums text-slate-400 pt-0.5 shrink-0">
                    {stage.number}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900">{stage.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{stage.description}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-medium ${
                      stage.status === 'completed'
                        ? 'text-emerald-700'
                        : stage.status === 'running'
                        ? 'text-blue-700'
                        : stage.status === 'error'
                        ? 'text-red-700'
                        : 'text-slate-500'
                    }`}
                  >
                    {stage.status === 'completed' && <CheckCircle2 className="w-3.5 h-3.5" />}
                    {stage.status === 'error' && <AlertCircle className="w-3.5 h-3.5" />}
                    {stage.status === 'completed'
                      ? 'Ready'
                      : stage.status === 'running'
                      ? 'Running'
                      : stage.status === 'error'
                      ? 'Error'
                      : 'Pending'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRunSetup(stage.id)}
                    disabled={isBusy}
                    aria-label={`Run stage ${stage.title}`}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Run
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ComfyUI Process & Memory Controls */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">
                ComfyUI Launch Flags &amp; Process
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 break-all">
                Active flags: <span className="font-mono text-slate-700">{telemetry.comfyFlags.join(' ') || '(none)'}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onLaunchOptionsChange({
                  vramMode: 'lowvram',
                  bf16Unet: true,
                  fp32Vae: false,
                  fastMode: true,
                  fastFp8Matmul: true,
                  useSageAttention: Boolean(telemetry.sageAttentionInstalled),
                  reserveVramGb: 1.0,
                  previewMethod: 'auto',
                })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              Apply L4 Fast Preset
            </button>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="vram-mode-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                  VRAM Offload Mode
                </label>
                <select
                  id="vram-mode-select"
                  value={launchOptions.vramMode}
                  onChange={(e) =>
                    onLaunchOptionsChange({
                      ...launchOptions,
                      vramMode: e.target.value as ComfyLaunchOptions['vramMode'],
                    })
                  }
                  className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value="lowvram">--lowvram (L4 24 GB)</option>
                  <option value="normalvram">--normalvram (A100)</option>
                  <option value="highvram">--highvram (A100 80 GB)</option>
                </select>
              </div>

              <div>
                <label htmlFor="reserve-vram-input" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Reserve VRAM (GB)
                </label>
                <input
                  id="reserve-vram-input"
                  type="number"
                  step={0.5}
                  min={0}
                  max={8}
                  value={launchOptions.reserveVramGb}
                  onChange={(e) =>
                    onLaunchOptionsChange({
                      ...launchOptions,
                      reserveVramGb: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900"
                />
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex items-center gap-2.5 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={launchOptions.bf16Unet}
                  onChange={(e) =>
                    onLaunchOptionsChange({ ...launchOptions, bf16Unet: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>
                  <span className="font-mono">--bf16-unet</span> · Native BF16 DiT compute (prevents FP16 overflow)
                </span>
              </label>

              <label className="flex items-center gap-2.5 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={launchOptions.fastMode}
                  onChange={(e) =>
                    onLaunchOptionsChange({ ...launchOptions, fastMode: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>
                  <span className="font-mono">--fast</span> · Enable cuDNN benchmark &amp; fast FP16/BF16 kernels
                </span>
              </label>

              {launchOptions.fastMode && (
                <label className="flex items-center gap-2.5 pl-6 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={launchOptions.fastFp8Matmul}
                    onChange={(e) =>
                      onLaunchOptionsChange({ ...launchOptions, fastFp8Matmul: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>
                    <span className="font-mono">fp8_matrix_mult cublas_ops</span> · Ada sm_89 hardware FP8 Tensor Cores
                  </span>
                </label>
              )}

              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2.5 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={launchOptions.useSageAttention}
                    onChange={(e) =>
                      onLaunchOptionsChange({ ...launchOptions, useSageAttention: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>
                    <span className="font-mono">--use-sage-attention</span> · Ada sm_89 attention speedup
                  </span>
                </label>
                {telemetry.sageAttentionInstalled ? (
                  <span className="text-[11px] font-medium text-emerald-700 whitespace-nowrap shrink-0">
                    Installed
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={isInstallingSage || isBusy}
                    onClick={onInstallSageAttention}
                    className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isInstallingSage ? 'Installing...' : 'Install SageAttention'}
                  </button>
                )}
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={launchOptions.fp32Vae}
                  onChange={(e) =>
                    onLaunchOptionsChange({ ...launchOptions, fp32Vae: e.target.checked })
                  }
                  className="h-4 w-4 mt-0.5 rounded border-slate-300 text-blue-600"
                />
                <span>
                  <span className="font-mono">--fp32-vae</span> · Force FP32 Video+Audio VAE (leave OFF for ~2× faster Video VAE; Audio VAE stays FP32)
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                onClick={onRestartComfy}
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restart ComfyUI
              </button>
              <button
                type="button"
                onClick={onFreeVram}
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Unload &amp; Free VRAM
              </button>
              <button
                type="button"
                onClick={onStopComfy}
                disabled={isBusy || !telemetry.comfyRunning}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                Stop
              </button>
            </div>
          </div>

          {/* Speed & Quality ComfyUI Add-on Nodes */}
          <div className="pt-4 border-t border-slate-100 space-y-2">
            <p className="text-xs font-medium text-slate-700">
              Speed &amp; Quality ComfyUI Nodes
            </p>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-600 truncate">
                  First-Block Cache (<span className="font-mono text-slate-800">Comfy-WaveSpeed</span>)
                </span>
                {telemetry.fbCacheInstalled ||
                telemetry.installedNodes.includes('Comfy-WaveSpeed') ? (
                  <span className="text-[11px] font-medium text-emerald-700 whitespace-nowrap shrink-0">
                    Installed
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={isInstallingFbCache || isBusy}
                    onClick={onInstallFbCache}
                    className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isInstallingFbCache ? 'Installing...' : 'Install FBCache'}
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-600 truncate">
                  Audio Limiter (<span className="font-mono text-slate-800">H3AudioNormalize</span>)
                </span>
                {telemetry.audioNormalizerInstalled ||
                telemetry.installedNodes.includes('ComfyUI-H3StudioPost') ? (
                  <span className="text-[11px] font-medium text-emerald-700 whitespace-nowrap shrink-0">
                    Installed
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={isInstallingAudioNorm || isBusy}
                    onClick={onInstallAudioNormalizer}
                    className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isInstallingAudioNorm ? 'Installing...' : 'Install Audio Limiter'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Installed Models Summary */}
          <div className="pt-4 border-t border-slate-100 space-y-2">
            <p className="text-xs font-medium text-slate-700">
              Detected Colab Weights ({telemetry.installedModels.length})
            </p>
            {telemetry.installedModels.length === 0 ? (
              <p className="text-xs text-slate-500">
                No weights detected yet. Scan Google Drive below or run Stage 04 to link your weights.
              </p>
            ) : (
              <ul className="space-y-1 max-h-32 overflow-y-auto">
                {telemetry.installedModels.map((model) => (
                  <li key={model} className="text-xs font-mono text-slate-600 truncate" title={model}>
                    {model}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* Google Drive Weight Scanner & ComfyUI Symlink Manager */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Google Drive Weights Scanner &amp; Auto-Linker
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Scans <span className="font-mono">/content/drive/MyDrive</span> for MiniMax H3 checkpoints, Prism / Eromax / Singularity finetunes, VAEs, and LoRAs and symlinks them into ComfyUI without copying files.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="drive-model-search" className="sr-only">Filter Drive weights</label>
              <input
                id="drive-model-search"
                type="text"
                value={driveSearch}
                onChange={(e) => setDriveSearch(e.target.value)}
                placeholder="Filter (e.g. prism, eromax)..."
                className="h-8 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 w-52 focus-visible:outline-2 focus-visible:outline-blue-600"
              />
            </div>
            <button
              type="button"
              onClick={() => onScanDrive(driveSearch)}
              disabled={isScanningDrive || !telemetry.driveMounted}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderSearch className="w-3.5 h-3.5" />
              {isScanningDrive ? 'Scanning Drive...' : 'Scan Google Drive'}
            </button>
            {driveModels.some((m) => !m.linked) && (
              <button
                type="button"
                disabled={isLinkingDrive}
                onClick={() =>
                  onLinkDriveModels(
                    driveModels
                      .filter((m) => !m.linked)
                      .map((m) => ({
                        sourcePath: m.path,
                        category: categoryOverrides[m.path] || m.suggestedCategory,
                      }))
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                {isLinkingDrive ? 'Linking...' : 'Link All Unlinked'}
              </button>
            )}
          </div>
        </div>

        <div className="p-5 space-y-4">
          {!telemetry.driveMounted && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
              Google Drive is not mounted in this Colab runtime. Run Cell 1 in Google Colab to mount <span className="font-mono">/content/drive/MyDrive</span>, then refresh telemetry.
            </p>
          )}

          {/* Local NVMe SSD Weight Staging (Eliminates Google Drive FUSE stalls under 53 GB RAM) */}
          <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-lg space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">
                    Local NVMe SSD Weight Staging
                  </h3>
                  <span
                    className={`text-[11px] font-medium ${
                      telemetry.stageState === 'running'
                        ? 'text-blue-700'
                        : telemetry.weightsOnLocalSsd
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {telemetry.stageState === 'running'
                      ? 'Staging to Local NVMe...'
                      : telemetry.weightsOnLocalSsd
                      ? 'Local NVMe SSD Ready'
                      : 'Reading via Drive FUSE (Slow)'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Copies cached Drive weights onto Colab&apos;s fast <span className="font-mono text-slate-700">/content</span> NVMe SSD ({telemetry.diskFreeGb.toFixed(0)} GB free) so ComfyUI runs with <span className="font-mono text-slate-700">fast_disk=True</span> and eliminates FUSE stalls when swapping 51 GB of weights.
                </p>
              </div>
              <button
                type="button"
                disabled={isStagingSsd || telemetry.stageState === 'running'}
                onClick={onStageLocalSsd}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <HardDrive className="w-3.5 h-3.5" />
                {isStagingSsd || telemetry.stageState === 'running'
                  ? 'Staging to Local NVMe...'
                  : telemetry.weightsOnLocalSsd
                  ? 'Re-Verify Local NVMe SSD'
                  : 'Stage Weights to Local NVMe SSD'}
              </button>
            </div>
            {telemetry.stageMessage && (
              <div
                className={`text-xs rounded-md px-3 py-2 border font-mono ${
                  telemetry.stageState === 'error'
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : telemetry.stageState === 'completed'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-blue-50 border-blue-200 text-blue-800'
                }`}
              >
                {telemetry.stageMessage}
              </div>
            )}
          </div>

          {/* 1-Click Hugging Face -> Google Drive PRISM & Companion Downloader */}
          <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-lg space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  Download PRISM, Companions &amp; Upscaler to Google Drive
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Fetches <span className="font-mono text-slate-700">OliviaRossi/Minimax-h3_Singularity-x-10Eros-Max_PRISM</span> (INT8), official <span className="font-mono text-slate-700">Comfy-Org/MiniMax-H3</span> companions, and the 17 MB <span className="font-mono text-slate-700">RealESRGAN_x4plus_anime_6B</span> 1080p upscaler into <span className="font-mono text-slate-700">MyDrive/MiniMax-H3</span>.
                </p>
              </div>
              {telemetry.downloadState && telemetry.downloadState !== 'idle' && (
                <span
                  className={`text-xs font-medium whitespace-nowrap ${
                    telemetry.downloadState === 'running'
                      ? 'text-blue-700'
                      : telemetry.downloadState === 'completed'
                      ? 'text-emerald-700'
                      : 'text-red-700'
                  }`}
                >
                  {telemetry.downloadState === 'running'
                    ? 'Downloading...'
                    : telemetry.downloadState === 'completed'
                    ? 'Download Complete'
                    : 'Download Error'}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isDownloadingBundle || telemetry.downloadState === 'running' || !telemetry.driveMounted}
                onClick={() => onDownloadDriveBundle('prism_and_companions')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {telemetry.downloadState === 'running' ? 'Downloading to Drive...' : 'Download PRISM + Companions'}
              </button>
              <button
                type="button"
                disabled={isDownloadingBundle || telemetry.downloadState === 'running' || !telemetry.driveMounted}
                onClick={() => onDownloadDriveBundle('prism_int8')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                PRISM INT8 Only
              </button>
              <button
                type="button"
                disabled={isDownloadingBundle || telemetry.downloadState === 'running' || !telemetry.driveMounted}
                onClick={() => onDownloadDriveBundle('companions')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ref2VA Companions
              </button>
              <button
                type="button"
                disabled={isDownloadingBundle || telemetry.downloadState === 'running' || !telemetry.driveMounted}
                onClick={() => onDownloadDriveBundle('pika_loras')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Pika / Turbo LoRAs
              </button>
              <button
                type="button"
                disabled={isDownloadingBundle || telemetry.downloadState === 'running' || !telemetry.driveMounted}
                onClick={() => onDownloadDriveBundle('anime_upscaler')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Anime 1080p Upscaler (17 MB)
              </button>
              <button
                type="button"
                disabled={isDownloadingBundle || telemetry.downloadState === 'running' || !telemetry.driveMounted}
                onClick={() => onDownloadDriveBundle('vfx_embeddings')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                10 VFX Embeddings (12 MB)
              </button>
              <button
                type="button"
                disabled={isDownloadingBundle || telemetry.downloadState === 'running' || !telemetry.driveMounted}
                onClick={() => onDownloadDriveBundle('qwen3vl_q4_gguf')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Qwen3-VL Q4_K_M GGUF (18 GB)
              </button>
            </div>

            {telemetry.downloadMessage && (
              <div
                className={`text-xs rounded-md px-3 py-2 border font-mono ${
                  telemetry.downloadState === 'error'
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : telemetry.downloadState === 'completed'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-blue-50 border-blue-200 text-blue-800'
                }`}
              >
                {telemetry.downloadMessage}
              </div>
            )}
          </div>

          {driveError && (
            <div role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
              {driveError}
            </div>
          )}

          {driveModels.length === 0 ? (
            <p className="text-xs text-slate-500">
              Click <span className="font-medium text-slate-700">Download PRISM + Companions</span> above to populate Google Drive, or click <span className="font-medium text-slate-700">Scan Google Drive</span> to discover existing weights.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {driveModels
                .filter((m) =>
                  !driveSearch.trim()
                    ? true
                    : m.relativePath.toLowerCase().includes(driveSearch.toLowerCase()) ||
                      m.name.toLowerCase().includes(driveSearch.toLowerCase())
                )
                .map((item) => {
                  const selectedCategory = categoryOverrides[item.path] || item.suggestedCategory;
                  const sizeLabel =
                    item.sizeMb >= 1024
                      ? `${(item.sizeMb / 1024).toFixed(2)} GB`
                      : `${item.sizeMb.toFixed(1)} MB`;
                  return (
                    <div
                      key={item.path}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white hover:bg-slate-50/70 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-mono font-semibold text-slate-900 truncate" title={item.name}>
                          {item.name}
                        </p>
                        <p className="text-xs font-mono text-slate-500 truncate" title={item.relativePath}>
                          MyDrive/{item.relativePath} · <span className="tabular-nums">{sizeLabel}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <label htmlFor={`cat-${item.name}`} className="sr-only">
                          ComfyUI folder for {item.name}
                        </label>
                        <select
                          id={`cat-${item.name}`}
                          value={selectedCategory}
                          disabled={isLinkingDrive}
                          onChange={(e) =>
                            setCategoryOverrides((prev) => ({
                              ...prev,
                              [item.path]: e.target.value as DriveModelCategory,
                            }))
                          }
                          className="h-8 px-2 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-700"
                        >
                          <option value="diffusion_models">diffusion_models</option>
                          <option value="checkpoints">checkpoints</option>
                          <option value="vae">vae</option>
                          <option value="text_encoders">text_encoders</option>
                          <option value="loras">loras</option>
                          <option value="upscale_models">upscale_models</option>
                          <option value="embeddings">embeddings</option>
                        </select>
                        {item.linked ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md whitespace-nowrap">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Linked
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isLinkingDrive}
                            onClick={() =>
                              onLinkDriveModels([
                                { sourcePath: item.path, category: selectedCategory },
                              ])
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            Link
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </section>

      {/* Live Colab Log Console */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="tablist" aria-label="Log stream selector">
              <button
                type="button"
                role="tab"
                aria-selected={activeLogTab === 'comfyui'}
                onClick={() => setActiveLogTab('comfyui')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeLogTab === 'comfyui'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                comfyui.log ({comfyLogs.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeLogTab === 'setup'}
                onClick={() => setActiveLogTab('setup')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeLogTab === 'setup'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                setup.log ({setupLogs.length})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="log-filter-input" className="sr-only">Filter logs</label>
              <input
                id="log-filter-input"
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Filter log lines..."
                className="h-8 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 w-48 focus-visible:outline-2 focus-visible:outline-blue-600"
              />
            </div>

            <button
              type="button"
              onClick={() => onOpenTroubleshooterWithLogs(rawLogs.join('\n'))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Stethoscope className="w-3.5 h-3.5" />
              Diagnose Logs with Gemini
            </button>
          </div>
        </div>

        <div className="bg-slate-900 text-slate-100 p-4 font-mono text-xs leading-relaxed max-h-72 overflow-y-auto space-y-1">
          {filteredLogs.length === 0 ? (
            <p className="text-slate-400">No matching log lines yet.</p>
          ) : (
            filteredLogs.map((line, index) => {
              const isError = /error|exception|einval|out of memory|nan/i.test(line);
              const isWarn = /warning|warn/i.test(line);
              return (
                <div
                  key={`${index}-${line.slice(0, 20)}`}
                  className={
                    isError
                      ? 'text-red-300'
                      : isWarn
                      ? 'text-amber-300'
                      : 'text-slate-200'
                  }
                >
                  {line}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
