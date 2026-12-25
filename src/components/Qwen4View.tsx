import { useMemo, useRef, useState } from 'react';
import {
  Brain,
  Check,
  Clapperboard,
  Copy,
  Database,
  Download,
  ExternalLink,
  ImagePlus,
  KeyRound,
  Link2,
  Play,
  Send,
  ShieldCheck,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ConnectionMode,
  GpuPreset,
  H3PromptMode,
  Qwen4Attachment,
  Qwen4ChatMessage,
  Qwen4HealthInfo,
  Qwen4KvCacheQuant,
  Qwen4LoadStrategy,
  Qwen4ModelSourceId,
  Qwen4NotebookConfig,
  Qwen4QuantId,
  Qwen4ReasoningMode,
} from '../types/studio';
import {
  QWEN4_MODEL_SOURCES,
  buildQwen4LlamaServerArgs,
  estimateQwen4Memory,
  generateQwen4DriveCell,
  generateQwen4LaunchCell,
  generateQwen4NotebookJson,
  generateQwen4SetupPython,
  generateQwen4TunnelCell,
  generateQwen4WriteScriptCell,
  getQwen4ModelSource,
  getQwen4PresetConfig,
  getQwen4QuantSpec,
  getQwen4SourcePresetConfig,
  getQuantsForSource,
} from '../utils/qwen4NotebookGenerator';
import { downscaleImageDataUrl } from '../utils/imageResize';
import { validateTunnelUrl } from '../utils/tunnelValidation';
import { Qwen4KnowledgePanel } from './Qwen4KnowledgePanel';
import { LocalImageLibraryPanel } from './LocalImageLibraryPanel';
import {
  storedImageToDataUrl,
  type LibraryImageView,
} from '../services/localImageLibrary';

interface Qwen4ViewProps {
  config: Qwen4NotebookConfig;
  onConfigChange: (next: Qwen4NotebookConfig) => void;
  onDownloadNotebook: (overrideConfig?: Qwen4NotebookConfig) => void;
  connectionMode: ConnectionMode;
  tunnelUrl: string;
  apiKey: string;
  healthInfo: Qwen4HealthInfo | null;
  isConnecting: boolean;
  connectionError: string | null;
  onConnectLive: (url: string, apiKey: string) => Promise<void>;
  onEnterSandbox: () => void;
  onDisconnect: () => void;
  messages: Qwen4ChatMessage[];
  isSending: boolean;
  chatError: string | null;
  activeH3Mode: H3PromptMode;
  activeDurationSeconds: number;
  pinnedDocIds: string[];
  onPinnedDocIdsChange: (next: string[]) => void;
  libraryImages: LibraryImageView[];
  isLibrarySyncing: boolean;
  librarySyncProgress: { loaded: number; total: number } | null;
  libraryError: string | null;
  onSyncLibraryArchive: () => Promise<void>;
  onAddUserLibraryFiles: (files: FileList) => Promise<void>;
  onDeleteLibraryImage: (id: string) => Promise<void>;
  onSendMessage: (params: {
    prompt: string;
    isDirectorMode: boolean;
    h3Mode: H3PromptMode;
    durationSeconds: number;
    attachments: Qwen4Attachment[];
  }) => Promise<void>;
  onClearChat: () => void;
  onLoadPromptIntoDirector: (promptText: string, mode: H3PromptMode) => void;
}

const H3_MODES: H3PromptMode[] = ['Ref2VA', 'T2VA', 'I2VA', 'FL2VA', 'L2VA'];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export function Qwen4View({
  config,
  onConfigChange,
  onDownloadNotebook,
  connectionMode,
  tunnelUrl,
  apiKey,
  healthInfo,
  isConnecting,
  connectionError,
  onConnectLive,
  onEnterSandbox,
  onDisconnect,
  messages,
  isSending,
  chatError,
  activeH3Mode,
  activeDurationSeconds,
  pinnedDocIds,
  onPinnedDocIdsChange,
  libraryImages,
  isLibrarySyncing,
  librarySyncProgress,
  libraryError,
  onSyncLibraryArchive,
  onAddUserLibraryFiles,
  onDeleteLibraryImage,
  onSendMessage,
  onClearChat,
  onLoadPromptIntoDirector,
}: Qwen4ViewProps) {
  const [urlInput, setUrlInput] = useState(tunnelUrl);
  const [apiKeyInput, setApiKeyInput] = useState(apiKey);
  const [localValidationError, setLocalValidationError] = useState<string | null>(null);
  const [activeCodeTab, setActiveCodeTab] = useState<'cell1' | 'cell2' | 'cell3' | 'cell4' | 'script'>('cell2');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Workbench state
  const [workbenchMode, setWorkbenchMode] = useState<'director' | 'chat'>('director');
  const [targetH3Mode, setTargetH3Mode] = useState<H3PromptMode>(
    activeH3Mode === 'T2VA' ? 'Ref2VA' : activeH3Mode
  );
  const [promptInput, setPromptInput] = useState('');
  const [attachments, setAttachments] = useState<Qwen4Attachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [showLibraryPicker, setShowLibraryPicker] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const sourceSpec = getQwen4ModelSource(config.modelSource);
  const quantSpec = getQwen4QuantSpec(config.quant);
  const memoryFit = useMemo(() => estimateQwen4Memory(config), [config]);
  const sourceQuants = useMemo(
    () => getQuantsForSource(sourceSpec.id),
    [sourceSpec.id]
  );
  const driveCellCode = useMemo(() => generateQwen4DriveCell(config), [config]);
  const tunnelCellCode = useMemo(() => generateQwen4TunnelCell(config), [config]);
  const writeScriptCode = useMemo(() => generateQwen4WriteScriptCell(config), [config]);
  const launchCellCode = useMemo(() => generateQwen4LaunchCell(config), [config]);
  const rawScriptCode = useMemo(() => generateQwen4SetupPython(config), [config]);
  const launchArgsPreview = useMemo(() => buildQwen4LlamaServerArgs(config).join(' '), [config]);
  const notebookSizeKb = useMemo(() => {
    const json = JSON.stringify(generateQwen4NotebookJson(config));
    return (new Blob([json]).size / 1024).toFixed(1);
  }, [config]);
  const otherGpuPreset: GpuPreset = config.gpuPreset === 'A100' ? 'L4' : 'A100';

  const activeCodeText =
    activeCodeTab === 'cell1'
      ? driveCellCode
      : activeCodeTab === 'cell2'
        ? tunnelCellCode
        : activeCodeTab === 'cell3'
          ? writeScriptCode
          : activeCodeTab === 'cell4'
            ? launchCellCode
            : rawScriptCode;

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalValidationError(null);
    const check = validateTunnelUrl(urlInput);
    if (!check.valid || !check.normalizedUrl) {
      setLocalValidationError(check.error || 'Enter a valid HTTPS Cloudflare tunnel URL.');
      return;
    }
    await onConnectLive(check.normalizedUrl, apiKeyInput.trim());
  };

  const handleAttachImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setAttachError(null);
    const remainingSlots = Math.max(0, 4 - attachments.length);
    if (remainingSlots === 0) {
      setAttachError('You can attach up to 4 images per Qwen 4 Vision turn.');
      return;
    }

    const nextItems: Qwen4Attachment[] = [];
    for (const file of Array.from(files).slice(0, remainingSlots)) {
      if (!file.type.startsWith('image/')) {
        setAttachError(`"${file.name}" is not an image file.`);
        continue;
      }
      if (file.size > 6 * 1024 * 1024) {
        setAttachError(`"${file.name}" exceeds 6 MB. Resize or compress it before attaching.`);
        continue;
      }
      try {
        const rawDataUrl = await readFileAsDataUrl(file);
        const processed =
          config.visionMaxDimension > 0
            ? await downscaleImageDataUrl(rawDataUrl, config.visionMaxDimension)
            : {
                dataUrl: rawDataUrl,
                mimeType: file.type,
                width: undefined,
                height: undefined,
                originalWidth: undefined,
                originalHeight: undefined,
                resized: false,
              };
        nextItems.push({
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          mimeType: processed.mimeType || file.type,
          dataUrl: processed.dataUrl,
          width: processed.width,
          height: processed.height,
          originalWidth: processed.originalWidth,
          originalHeight: processed.originalHeight,
          resized: processed.resized,
        });
      } catch {
        setAttachError(`Could not read "${file.name}".`);
      }
    }

    if (nextItems.length > 0) {
      setAttachments((prev) => [...prev, ...nextItems]);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleAttachFromLibrary = async (img: LibraryImageView) => {
    setAttachError(null);
    if (attachments.length >= 4) {
      setAttachError('You can attach up to 4 images per Qwen 4 Vision turn.');
      return;
    }
    try {
      const rawDataUrl = await storedImageToDataUrl(img);
      const processed =
        config.visionMaxDimension > 0
          ? await downscaleImageDataUrl(rawDataUrl, config.visionMaxDimension)
          : {
              dataUrl: rawDataUrl,
              mimeType: img.mimeType,
              width: undefined,
              height: undefined,
              originalWidth: undefined,
              originalHeight: undefined,
              resized: false,
            };
      setAttachments((prev) => [
        ...prev,
        {
          id: `lib-${img.id}-${Date.now()}`,
          name: img.filename,
          mimeType: processed.mimeType || img.mimeType,
          dataUrl: processed.dataUrl,
          width: processed.width,
          height: processed.height,
          originalWidth: processed.originalWidth,
          originalHeight: processed.originalHeight,
          resized: processed.resized,
        },
      ]);
    } catch {
      setAttachError(`Could not load "${img.filename}" from browser storage.`);
    }
  };

  const handleWorkbenchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = promptInput.trim();
    if (!trimmed || isSending) return;
    const toSendAttachments = [...attachments];
    setPromptInput('');
    setAttachments([]);
    await onSendMessage({
      prompt: trimmed,
      isDirectorMode: workbenchMode === 'director',
      h3Mode: targetH3Mode,
      durationSeconds: activeDurationSeconds,
      attachments: toSendAttachments,
    });
  };

  const displayConnectError = localValidationError || connectionError;

  return (
    <div className="space-y-8">
      {/* Top Split: A100 / L4 Notebook Configurator + Live Tunnel Connector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Qwen 4 Colab Setup Generator (A100 + L4) */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div>
            <p className="text-xs font-medium text-slate-500">
              {sourceSpec.shortLabel} · {config.gpuPreset === 'L4' ? 'L4 24 GB' : 'A100 40/80 GB'} Vision + Thinking · {sourceSpec.repoId}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
              Qwen 4 35B-A3B on Colab {config.gpuPreset === 'L4' ? 'L4 (24 GB)' : 'A100'}
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-2xl">
              {config.gpuPreset === 'L4' ? (
                <>
                  L4 24 GB smart-quant stack using <span className="font-mono text-slate-800">{sourceSpec.shortLabel} · {config.quant}</span> ({quantSpec.coreGiB.toFixed(1)} GiB core on VRAM + {quantSpec.engramGiB.toFixed(1)} GiB Engram in Colab High-RAM), asymmetric KV cache for native 262k context, <span className="font-mono text-slate-800">{sourceSpec.mmprojLabel}</span>, and Cloudflare Quick Tunnel.
                </>
              ) : (
                <>
                  A100 40/80 GB stack running <span className="font-mono text-slate-800">{sourceSpec.shortLabel} · {config.quant}</span> ({quantSpec.coreGiB.toFixed(1)} GiB core on VRAM + {quantSpec.engramGiB.toFixed(1)} GiB Engram in High-RAM), native 262k context, <span className="font-mono text-slate-800">{sourceSpec.mmprojLabel}</span>, MTP speculative decoding, and automatic Heretic v3 L4 fallback.
                </>
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Colab GPU Runtime
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Colab GPU runtime preset">
                {(['A100', 'L4'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={config.gpuPreset === preset}
                    onClick={() => onConfigChange(getQwen4PresetConfig(preset, config))}
                    className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      config.gpuPreset === preset
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {preset === 'A100' ? 'A100 · 40/80 GB' : 'L4 · 24 GB'}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                {config.gpuPreset === 'A100'
                  ? 'Presets HauhauCS Balanced Q4_K_P + 262k Q8_0 KV + MTP on A100 High-RAM.'
                  : 'Presets Heretic v3 GSQ-RCO-IQ3_XXS + 262k Q8 K / Q4 V KV + MTP on L4 High-RAM.'}
              </p>
            </div>

            <div>
              <label htmlFor="qwen4-model-source" className="block text-xs font-medium text-slate-700 mb-2">
                Uncensored Model Source
              </label>
              <select
                id="qwen4-model-source"
                value={sourceSpec.id}
                onChange={(e) =>
                  onConfigChange(
                    getQwen4SourcePresetConfig(e.target.value as Qwen4ModelSourceId, config)
                  )
                }
                className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                {Object.values(QWEN4_MODEL_SOURCES).map((src) => (
                  <option key={src.id} value={src.id}>
                    {src.label}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-slate-500">
                {sourceSpec.summary}
              </p>
            </div>

            <div>
              <label htmlFor="qwen4-quant" className="block text-xs font-medium text-slate-700 mb-2">
                Quantization ({sourceSpec.shortLabel})
              </label>
              <select
                id="qwen4-quant"
                value={config.quant}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    quant: e.target.value as Qwen4QuantId,
                  })
                }
                className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                {sourceQuants.map((spec) => (
                  <option key={spec.id} value={spec.id}>
                    {spec.label}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-slate-500">
                {quantSpec.summary}
              </p>
            </div>

            <div>
              <label htmlFor="qwen4-context" className="block text-xs font-medium text-slate-700 mb-2">
                Context Window &amp; KV Cache
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  id="qwen4-context"
                  value={config.contextSize}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      contextSize: Number(e.target.value) as Qwen4NotebookConfig['contextSize'],
                    })
                  }
                  className="h-10 px-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  <option value={262144}>262k Native</option>
                  <option value={128000}>128k tokens</option>
                  <option value={65536}>65k tokens</option>
                  <option value={32768}>32k tokens</option>
                </select>
                <select
                  id="qwen4-kv-quant"
                  aria-label="KV cache quantization"
                  value={config.kvCacheQuant}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      kvCacheQuant: e.target.value as Qwen4KvCacheQuant,
                    })
                  }
                  className="h-10 px-2.5 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  <option value="q8_0">Q8_0 KV</option>
                  <option value="q8_k_q4_v">Q8 K / Q4 V</option>
                  <option value="q4_0">Q4_0 KV</option>
                </select>
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                Q8 K / Q4 V preserves attention routing fidelity while fitting 262k context cleanly on L4 24 GB.
              </p>
            </div>

            <div>
              <label htmlFor="qwen4-reasoning" className="block text-xs font-medium text-slate-700 mb-2">
                Thinking Mode &amp; Budget
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  id="qwen4-reasoning"
                  value={config.reasoning}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      reasoning: e.target.value as Qwen4ReasoningMode,
                    })
                  }
                  className="h-10 px-2.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  <option value="on">Thinking ON</option>
                  <option value="auto">Thinking Auto</option>
                  <option value="off">Thinking OFF</option>
                </select>
                <input
                  id="qwen4-budget"
                  type="number"
                  aria-label="Reasoning token budget"
                  min={0}
                  max={16384}
                  step={512}
                  value={config.reasoningBudget}
                  disabled={config.reasoning === 'off'}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      reasoningBudget: Math.max(0, Math.min(16384, Number(e.target.value) || 0)),
                    })
                  }
                  className="h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900 disabled:bg-slate-50 disabled:text-slate-400"
                />
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                Official Qwen 4 sampling ({config.reasoning === 'off' ? 'temp 0.7 · top_p 0.80 · pen 1.5' : 'temp 1.0 · top_p 0.95 · top_k 20'}) + <span className="font-mono">--no-reasoning-preserve</span>.
              </p>
            </div>

            <div>
              <label htmlFor="qwen4-load-strategy" className="block text-xs font-medium text-slate-700 mb-2">
                Model Loading Strategy
              </label>
              <select
                id="qwen4-load-strategy"
                value={config.loadStrategy || 'eager_ram'}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    loadStrategy: e.target.value as Qwen4LoadStrategy,
                  })
                }
                className="w-full h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <option value="eager_ram">Eager RAM (--no-mmap) · Zero-Stall</option>
                <option value="nvme_mmap">Local NVMe (--mmap) · Low-RAM Safe</option>
              </select>
              <p className="mt-1.5 text-xs text-slate-500">
                {(config.loadStrategy || 'eager_ram') === 'eager_ram'
                  ? `Stages Drive files to local NVMe, pre-warms High-RAM, and loads the ${quantSpec.engramGiB.toFixed(1)} GiB Engram eagerly.`
                  : 'Stages Drive files to local NVMe (never runs over Drive FUSE) with lower host RAM footprint.'}
              </p>
            </div>

            {/* Live VRAM & High-RAM Fit Budget */}
            <div
              data-testid="qwen4-memory-fit"
              className={`sm:col-span-2 p-3.5 rounded-lg border text-xs space-y-2 ${
                memoryFit.status === 'oom'
                  ? 'bg-red-50/70 border-red-200 text-red-900'
                  : memoryFit.status === 'tight'
                    ? 'bg-amber-50/70 border-amber-200 text-amber-900'
                    : 'bg-emerald-50/60 border-emerald-200/80 text-emerald-950'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold">
                    {memoryFit.status === 'oom'
                      ? `Exceeds Colab ${config.gpuPreset} VRAM`
                      : memoryFit.status === 'tight'
                        ? `Tight fit on Colab ${config.gpuPreset}`
                        : `Fits Colab ${config.gpuPreset} cleanly`}
                  </span>
                  <span aria-hidden="true" className="opacity-50">·</span>
                  <span className="font-mono tabular-nums">
                    GPU {memoryFit.vramUsedGiB.toFixed(1)} / {memoryFit.vramLimitGiB.toFixed(1)} GiB
                  </span>
                  <span aria-hidden="true" className="opacity-50">·</span>
                  <span className="font-mono tabular-nums">
                    RAM {memoryFit.hostRamUsedGiB.toFixed(1)} / {memoryFit.hostRamLimitGiB.toFixed(1)} GB
                  </span>
                </div>
                {memoryFit.status === 'oom' && (
                  <button
                    type="button"
                    onClick={() => onConfigChange(getQwen4PresetConfig(config.gpuPreset, config))}
                    className="px-2.5 py-1 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Apply Safe {config.gpuPreset} Settings
                  </button>
                )}
              </div>
              <p className="text-[11px] leading-relaxed opacity-90">{memoryFit.note}</p>
            </div>

            {/* Feature & Speedup Toggles */}
            <div className="sm:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-3 p-4 bg-slate-50 rounded-lg border border-slate-200/80">
              <label
                htmlFor="qwen4-vision-toggle"
                className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer"
              >
                <input
                  id="qwen4-vision-toggle"
                  type="checkbox"
                  checked={config.withVision}
                  onChange={(e) =>
                    onConfigChange({ ...config, withVision: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>
                  <strong className="block font-medium text-slate-900">
                    Vision Projector ({sourceSpec.mmprojLabel})
                  </strong>
                  Adds 0.90 GB multimodal encoder for anime character sheets &amp; Ref2VA frames.
                </span>
              </label>

              <label
                htmlFor="qwen4-engram-toggle"
                className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer"
              >
                <input
                  id="qwen4-engram-toggle"
                  type="checkbox"
                  checked={config.offloadEngramToCpu}
                  onChange={(e) =>
                    onConfigChange({ ...config, offloadEngramToCpu: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>
                  <strong className="block font-medium text-slate-900">
                    Offload {quantSpec.engramGiB.toFixed(1)} GiB Engram Table to RAM
                  </strong>
                  Adds <span className="font-mono">-ot per_layer_token_embd=CPU</span> ({sourceSpec.engramLabel}) — keeps full 262k VRAM headroom.
                </span>
              </label>

              <label
                htmlFor="qwen4-mtp-toggle"
                className={`flex items-start gap-2.5 text-xs ${
                  sourceSpec.supportsMtp ? 'text-slate-700 cursor-pointer' : 'text-slate-400 cursor-not-allowed'
                }`}
              >
                <input
                  id="qwen4-mtp-toggle"
                  type="checkbox"
                  checked={config.enableMtpSpeculative && sourceSpec.supportsMtp}
                  disabled={!sourceSpec.supportsMtp}
                  onChange={(e) =>
                    onConfigChange({ ...config, enableMtpSpeculative: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 disabled:opacity-50"
                />
                <span>
                  <strong className="block font-medium text-slate-900">
                    Native MTP Speculative Decoding (draft-mtp)
                  </strong>
                  {sourceSpec.supportsMtp
                    ? '16–35% faster decode with zero quality loss via Dec 2026 MTP head (auto-guarded if llama-server lacks flag).'
                    : 'Disabled on Legacy huihui-ai (no updated Dec 2026 MTP weights). Switch to HauhauCS or Heretic v3.'}
                </span>
              </label>

              <label
                htmlFor="qwen4-vision-cap-toggle"
                className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer"
              >
                <input
                  id="qwen4-vision-cap-toggle"
                  type="checkbox"
                  checked={config.visionMaxDimension > 0}
                  onChange={(e) =>
                    onConfigChange({
                      ...config,
                      visionMaxDimension: e.target.checked ? 1280 : 0,
                    })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>
                  <strong className="block font-medium text-slate-900">
                    Cap Vision Uploads at 1280px Max Edge
                  </strong>
                  Auto-downscales oversized anime turnarounds &amp; 4K stills in-browser to cut vision tokens by 50–75%.
                </span>
              </label>

              <label
                htmlFor="qwen4-l4-guard-toggle"
                className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer"
              >
                <input
                  id="qwen4-l4-guard-toggle"
                  type="checkbox"
                  checked={config.autoFallbackToL4}
                  onChange={(e) =>
                    onConfigChange({ ...config, autoFallbackToL4: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>
                  <strong className="block font-medium text-slate-900">
                    Auto-Fallback to Heretic v3 L4 if Colab Assigns L4
                  </strong>
                  If an A100 notebook lands on a 24 GB GPU, automatically switches to <span className="font-mono">GSQ-RCO-IQ3_XXS</span> + <span className="font-mono">Q8 K / Q4 V</span> before downloading.
                </span>
              </label>

              <label
                htmlFor="qwen4-drive-toggle"
                className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer"
              >
                <input
                  id="qwen4-drive-toggle"
                  type="checkbox"
                  checked={config.enableDriveCache}
                  onChange={(e) =>
                    onConfigChange({ ...config, enableDriveCache: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>
                  <strong className="block font-medium text-slate-900">
                    Drive-First Cache + Local NVMe Staging
                  </strong>
                  Reuses verified Drive files (namespaced by source + legacy fallback), copies to NVMe SSD, and cleans HF cache.
                </span>
              </label>

              <label
                htmlFor="qwen4-apikey-toggle"
                className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer md:col-span-2"
              >
                <input
                  id="qwen4-apikey-toggle"
                  type="checkbox"
                  checked={config.requireApiKey}
                  onChange={(e) =>
                    onConfigChange({ ...config, requireApiKey: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>
                  <strong className="block font-medium text-slate-900">
                    Require Bearer API Key on Tunnel
                  </strong>
                  Leave off to open llama-server&apos;s built-in Web UI directly in your browser.
                </span>
              </label>
            </div>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-lg">
            <p className="text-[11px] font-medium text-slate-500 mb-1">
              Active llama-server Launch Flags ({config.gpuPreset} · {sourceSpec.shortLabel})
            </p>
            <p className="text-xs font-mono text-slate-800 break-words leading-relaxed">
              {launchArgsPreview}
              {config.withVision ? ` --mmproj ${sourceSpec.mmprojPath}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onDownloadNotebook()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Download Qwen 4 {config.gpuPreset} Notebook (.ipynb)
            </button>
            <button
              type="button"
              onClick={() => onDownloadNotebook(getQwen4PresetConfig(otherGpuPreset, config))}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-slate-800 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4 text-slate-600" />
              {otherGpuPreset === 'L4' ? 'Download Heretic v3 L4 (.ipynb)' : 'Download HauhauCS A100 (.ipynb)'}
            </button>
            <a
              href="https://colab.research.google.com/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Open Colab
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </a>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {notebookSizeKb} KB · {quantSpec.shards} {quantSpec.shards === 1 ? 'file' : 'shards'} ({quantSpec.totalGb} GB)
            </span>
          </div>

          <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-100 text-xs text-slate-600">
            <li className="space-y-1">
              <p className="font-semibold text-slate-900">01. Mount Drive First</p>
              <p>Cell 1 mounts MyDrive and verifies {config.gpuPreset} VRAM, High-RAM, and local NVMe headroom.</p>
            </li>
            <li className="space-y-1">
              <p className="font-semibold text-slate-900">02. Tunnel Immediately</p>
              <p>Cell 2 opens Cloudflare Quick Tunnel in ~5s with live loading status before weights transfer.</p>
            </li>
            <li className="space-y-1">
              <p className="font-semibold text-slate-900">03. Drive Check / Save</p>
              <p>Reuses verified <span className="font-mono">{config.quant}</span> files from Drive, or downloads via <span className="font-mono">hf_transfer</span> and caches them.</p>
            </li>
            <li className="space-y-1">
              <p className="font-semibold text-slate-900">04. Zero-Stall + MTP</p>
              <p>Parallel Drive→NVMe copy, eager <span className="font-mono">--no-mmap</span>, KV prefix slots, large prefill batch, and MTP decode.</p>
            </li>
          </ol>
        </section>

        {/* Right: Live Qwen 4 Tunnel Connector */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Step 2 · Link Running Qwen 4 Server (A100 or L4)
            </p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">
              Connect Qwen 4 Tunnel
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Paste the <span className="font-mono">trycloudflare.com</span> URL printed right away by <strong>Cell 2</strong>. Clicking Connect while Cell 4 runs shows live Drive/NVMe loading progress until Qwen 4 is hot.
            </p>
          </div>

          <form onSubmit={handleConnectSubmit} className="space-y-4">
            <div>
              <label htmlFor="qwen4-tunnel-url" className="block text-xs font-medium text-slate-700 mb-1.5">
                Qwen 4 Cloudflare Tunnel URL
              </label>
              <div className="relative">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="qwen4-tunnel-url"
                  type="url"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    setLocalValidationError(null);
                  }}
                  placeholder="https://example-words.trycloudflare.com"
                  className="w-full h-10 pl-9 pr-3 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-blue-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="qwen4-api-key" className="block text-xs font-medium text-slate-700 mb-1.5">
                Optional API Key (only if enabled in Cell 2)
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="qwen4-api-key"
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="Leave blank if API key auth is off"
                  className="w-full h-10 pl-9 pr-3 text-sm font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-blue-600"
                />
              </div>
            </div>

            {displayConnectError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed"
              >
                {displayConnectError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={isConnecting}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                {isConnecting ? 'Checking /health...' : 'Connect Qwen 4'}
              </button>

              {connectionMode !== 'disconnected' && (
                <button
                  type="button"
                  onClick={onDisconnect}
                  className="px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Disconnect
                </button>
              )}
            </div>
          </form>

          {connectionMode !== 'disconnected' && healthInfo && (
            <div className="p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200/80 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-emerald-900">
                  {connectionMode === 'live' ? 'Live Qwen 4 Connected' : 'Qwen 4 Sandbox Active'}
                </span>
                {connectionMode === 'live' && tunnelUrl && (
                  <a
                    href={tunnelUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-emerald-800 hover:underline"
                  >
                    Open Built-in Web UI
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <p className="font-mono text-[11px] text-emerald-800 truncate" title={healthInfo.activeModel || ''}>
                Model: {healthInfo.activeModel || 'Qwen4-35B-A3B-abliterated'}
              </p>
              <p className="text-[11px] text-emerald-700">
                Also available inside <strong>Ref2VA Director</strong> as an alternative to Gemini for image-grounded prompt rewriting.
              </p>
            </div>
          )}

          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div>
              <p className="text-sm font-medium text-slate-900">
                Want to test Vision + Thinking flow first?
              </p>
              <p className="text-xs text-slate-500">
                Preview the Thinking Trace viewer and 1-click Ref2VA Director bridge before booting Colab {config.gpuPreset}.
              </p>
            </div>
            <button
              type="button"
              onClick={onEnterSandbox}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100/80 border border-blue-200/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Play className="w-4 h-4" />
              {connectionMode === 'sandbox' ? 'Qwen 4 Sandbox Demo Active' : 'Launch Qwen 4 Sandbox Demo'}
            </button>
          </div>
        </section>
      </div>

      {/* Antigravity Qwen 4 Skills, Shorthand & Reference Lookup Pack */}
      <Qwen4KnowledgePanel
        pinnedDocIds={pinnedDocIds}
        onPinnedDocIdsChange={onPinnedDocIdsChange}
      />

      {/* Multimodal Vision + Thinking Workbench */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <Brain className="w-4 h-4 text-blue-600 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Qwen 4 Vision + Thinking Workbench
              </h2>
              <p className="text-xs text-slate-500">
                Attach character sheets or stills for multimodal reasoning, inspect <span className="font-mono">reasoning_content</span>, and send directly to MiniMax H3 Ref2VA Director.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-1 bg-slate-100 rounded-lg" role="group" aria-label="Workbench mode">
              <button
                type="button"
                onClick={() => setWorkbenchMode('director')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  workbenchMode === 'director'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                MiniMax H3 Director
              </button>
              <button
                type="button"
                onClick={() => setWorkbenchMode('chat')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  workbenchMode === 'chat'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Direct Vision Chat
              </button>
            </div>

            {workbenchMode === 'director' && (
              <select
                aria-label="Target MiniMax H3 prompt mode"
                value={targetH3Mode}
                onChange={(e) => setTargetH3Mode(e.target.value as H3PromptMode)}
                className="h-8 px-2.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-800"
              >
                {H3_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m} ({activeDurationSeconds}s)
                  </option>
                ))}
              </select>
            )}

            {messages.length > 0 && (
              <button
                type="button"
                onClick={onClearChat}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-500 hover:text-red-600 rounded-lg cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Transcript */}
        <div
          data-testid="qwen4-chat-transcript"
          className="p-6 space-y-4 max-h-[540px] overflow-y-auto bg-slate-50/50"
        >
          {messages.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700">
                {connectionMode === 'disconnected'
                  ? 'Connect a live Qwen 4 Colab tunnel or launch the Sandbox Demo above to begin.'
                  : workbenchMode === 'director'
                    ? `Ready in MiniMax H3 ${targetH3Mode} Director Mode.`
                    : 'Ready for Qwen 4 Vision + Thinking chat.'}
              </p>
              <p className="text-xs text-slate-500 max-w-lg mx-auto">
                Attach a character turnaround sheet or scene frame and describe your shot — Qwen 4 will reason through identity locks, camera moves, and soundscape before outputting an audit-clean H3 prompt.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <article
                key={msg.id}
                className={`rounded-xl border p-4 space-y-3 ${
                  msg.role === 'user'
                    ? 'bg-white border-slate-200 ml-auto max-w-3xl'
                    : 'bg-white border-slate-200/90 max-w-4xl'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-800">
                    {msg.role === 'user' ? 'You' : msg.model || `Qwen 4 ${config.gpuPreset}`}
                  </span>
                  <span className="font-mono tabular-nums">
                    {msg.createdAt}
                    {msg.durationMs ? ` · ${(msg.durationMs / 1000).toFixed(1)}s` : ''}
                  </span>
                </div>

                {msg.attachments && msg.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {msg.attachments.map((att, idx) => (
                      <div
                        key={att.id}
                        className="flex items-center gap-2 p-1.5 pr-2.5 bg-slate-50 border border-slate-200 rounded-lg"
                      >
                        <img
                          src={att.dataUrl}
                          alt={att.name}
                          className="w-9 h-9 object-cover rounded"
                        />
                        <div className="text-[11px]">
                          <p className="font-mono font-medium text-slate-800">&lt;Picture {idx + 1}&gt;</p>
                          <p className="text-slate-500 truncate max-w-[140px]">{att.name}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {msg.reasoning && (
                  <details className="rounded-lg border border-slate-200 bg-slate-50/80">
                    <summary className="px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
                      Thinking Trace ({msg.reasoning.split(/\s+/).filter(Boolean).length} words)
                    </summary>
                    <pre className="px-3 pb-3 pt-1 text-xs font-mono text-slate-600 whitespace-pre-wrap leading-relaxed border-t border-slate-200/70">
                      {msg.reasoning}
                    </pre>
                  </details>
                )}

                <div
                  className={
                    msg.isH3Prompt
                      ? 'p-3.5 bg-slate-50 border border-slate-200/80 rounded-lg text-xs font-mono text-slate-900 whitespace-pre-wrap leading-relaxed'
                      : 'text-sm text-slate-800 whitespace-pre-wrap leading-relaxed'
                  }
                >
                  {msg.content}
                </div>

                {msg.role === 'assistant' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {msg.isH3Prompt && (
                      <button
                        type="button"
                        onClick={() => onLoadPromptIntoDirector(msg.content, targetH3Mode)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Clapperboard className="w-3.5 h-3.5" />
                        Send to Ref2VA Director
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopy(msg.id, msg.content)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy Output
                        </>
                      )}
                    </button>
                  </div>
                )}
              </article>
            ))
          )}
        </div>

        {/* Composer */}
        <form onSubmit={handleWorkbenchSubmit} className="p-4 border-t border-slate-200 bg-white space-y-3">
          {(chatError || attachError) && (
            <div role="alert" className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {attachError || chatError}
            </div>
          )}

          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attachments.map((att, idx) => (
                <div
                  key={att.id}
                  className="inline-flex items-center gap-2 p-1.5 pr-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                >
                  <img src={att.dataUrl} alt={att.name} className="w-8 h-8 object-cover rounded" />
                  <div className="leading-tight">
                    <span className="font-mono text-slate-700 block">&lt;Picture {idx + 1}&gt;</span>
                    {att.resized && att.originalWidth && att.originalHeight && att.width && att.height ? (
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                        {att.originalWidth}×{att.originalHeight} → {att.width}×{att.height}
                      </span>
                    ) : att.width && att.height ? (
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                        {att.width}×{att.height}
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${att.name}`}
                    onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                    className="p-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
            <div className="flex-1">
              <label htmlFor="qwen4-prompt-input" className="sr-only">
                Message Qwen 4
              </label>
              <textarea
                id="qwen4-prompt-input"
                rows={2}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    void handleWorkbenchSubmit(e);
                  }
                }}
                disabled={connectionMode === 'disconnected' || isSending}
                placeholder={
                  connectionMode === 'disconnected'
                    ? 'Connect Qwen 4 or launch Sandbox Demo above to send prompts...'
                    : workbenchMode === 'director'
                      ? `Describe your scene idea (attach reference images if desired) to generate an official ${targetH3Mode} prompt...`
                      : 'Ask Qwen 4 anything or attach images for Vision + Thinking analysis...'
                }
                className="w-full p-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:bg-slate-50"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => void handleAttachImages(e.target.files)}
              />
              <button
                type="button"
                onClick={() => setShowLibraryPicker((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 h-10 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  showLibraryPicker
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'text-blue-700 bg-blue-50 hover:bg-blue-100 border-blue-200/80'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                Library ({libraryImages.length})
              </button>
              <button
                type="button"
                disabled={connectionMode === 'disconnected' || isSending || attachments.length >= 4}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 h-10 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                Attach Image{attachments.length > 0 ? ` (${attachments.length}/4)` : ''}
              </button>

              <button
                type="submit"
                disabled={connectionMode === 'disconnected' || isSending || !promptInput.trim()}
                className="inline-flex items-center gap-1.5 px-4 h-10 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {isSending ? 'Thinking...' : workbenchMode === 'director' ? `Direct ${targetH3Mode}` : 'Send'}
              </button>
            </div>
          </div>

          {showLibraryPicker && (
            <div className="pt-2">
              <LocalImageLibraryPanel
                images={libraryImages}
                isSyncing={isLibrarySyncing}
                syncProgress={librarySyncProgress}
                libraryError={libraryError}
                actionLabel="Attach to Vision"
                onSelectImage={handleAttachFromLibrary}
                onSyncArchive={onSyncLibraryArchive}
                onAddUserFiles={onAddUserLibraryFiles}
                onDeleteImage={onDeleteLibraryImage}
                compact
              />
            </div>
          )}
        </form>
      </section>

      {/* Inspect / Copy Individual Qwen 4 Notebook Cells */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <Terminal className="w-4 h-4 text-slate-500" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Inspect Qwen 4 Notebook Cells &amp; Setup Script
              </h2>
              <p className="text-xs text-slate-500">
                Copy any cell straight into Google Colab if you prefer pasting into an existing notebook.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg" role="tablist" aria-label="Qwen 4 notebook code tabs">
              {[
                { id: 'cell1', label: 'Cell 1: Mount Drive' },
                { id: 'cell2', label: 'Cell 2: Tunnel First' },
                { id: 'cell3', label: 'Cell 3: Write Loader' },
                { id: 'cell4', label: 'Cell 4: Load & Boot' },
                { id: 'script', label: 'colab_qwen4_setup.py' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeCodeTab === tab.id}
                  onClick={() =>
                    setActiveCodeTab(tab.id as 'cell1' | 'cell2' | 'cell3' | 'cell4' | 'script')
                  }
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeCodeTab === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => handleCopy(activeCodeTab, activeCodeText)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedId === activeCodeTab ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Code
                </>
              )}
            </button>
          </div>
        </div>

        <pre className="p-5 bg-slate-900 text-slate-100 text-xs font-mono leading-relaxed overflow-x-auto max-h-80">
          <code>{activeCodeText}</code>
        </pre>
      </section>
    </div>
  );
}
