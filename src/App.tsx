import { useEffect, useRef, useState } from 'react';
import {
  Brain,
  Clapperboard,
  Cpu,
  Download,
  Film,
  Menu,
  Rocket,
  Stethoscope,
  X,
} from 'lucide-react';
import type {
  ColabTelemetry,
  ComfyLaunchOptions,
  ConnectionMode,
  DiagnosisResult,
  DownloadBundleId,
  DriveModelCategory,
  DriveModelItem,
  H3GenerationSettings,
  H3PromptMode,
  NotebookConfig,
  Qwen4Attachment,
  Qwen4ChatMessage,
  Qwen4HealthInfo,
  Qwen4NotebookConfig,
  ReferenceAsset,
  ReferenceMediaKind,
  RenderJob,
  RepairProposal,
  SetupStage,
  WorkspaceTab,
} from './types/studio';
import {
  DEFAULT_NOTEBOOK_CONFIG,
  generateColabNotebookJson,
} from './utils/notebookGenerator';
import {
  DEFAULT_H3_SETTINGS,
  buildComfyH3Workflow,
  compileRef2VaPrompt,
  formatReferenceTag,
  validateH3References,
} from './utils/h3WorkflowBuilder';
import {
  H3_AUDIO_NORMALIZE_NODE_PATH,
  H3_AUDIO_NORMALIZE_NODE_PY,
} from './utils/h3AudioNormalizerNode';
import { H3_VFX_EMBEDDINGS, normalizeH3Prompt } from './utils/h3PromptAuditor';
import {
  INITIAL_SETUP_STAGES,
  SANDBOX_COMFY_LOGS,
  SANDBOX_DRIVE_MODELS,
  SANDBOX_ERROR_LOG_SAMPLE,
  SANDBOX_FALLBACK_DIAGNOSIS,
  SANDBOX_INITIAL_JOBS,
  SANDBOX_SETUP_LOGS,
  SANDBOX_TELEMETRY,
} from './utils/sandboxData';
import {
  diagnoseWithGemini,
  directPromptWithGemini,
  fetchColabHealth,
  fetchColabLogs,
  fetchComfyHistory,
  fetchComfyOutputBlobUrl,
  fetchComfyQueue,
  freeComfyMemory,
  installColabPackageOrNode,
  interruptComfyExecution,
  linkColabDriveModels,
  patchColabFile,
  readColabFile,
  restartColabComfy,
  scanColabDriveModels,
  stopColabComfy,
  submitComfyWorkflow,
  triggerColabDriveDownload,
  triggerColabSetup,
  triggerColabStageLocalSsd,
  uploadComfyAsset,
} from './services/colabClient';
import {
  reconcileLiveRenderJobs,
  type ComfyHistoryMap,
} from './utils/comfyHistoryParser';
import { BootstrapView } from './components/BootstrapView';
import { RuntimeView } from './components/RuntimeView';
import { TroubleshooterView } from './components/TroubleshooterView';
import { DirectorView } from './components/DirectorView';
import { GalleryView } from './components/GalleryView';
import { Qwen4View } from './components/Qwen4View';
import {
  DEFAULT_QWEN4_CONFIG,
  generateQwen4NotebookJson,
  normalizeQwen4Config,
} from './utils/qwen4NotebookGenerator';
import {
  buildQwen4DirectorMessages,
  buildSandboxQwen4Reply,
  getQwen4SamplingParams,
  looksLikeH3Prompt,
  type OpenAiContentPart,
  type OpenAiMessage,
} from './utils/qwen4Director';
import { downscaleImageDataUrl } from './utils/imageResize';
import { fetchQwen4Health, sendQwen4Chat } from './services/qwenClient';
import {
  DEFAULT_PINNED_KNOWLEDGE_IDS,
  loadPinnedKnowledgeContext,
} from './utils/qwen4KnowledgeBase';
import {
  deleteStoredLibraryImage,
  listStoredLibraryImages,
  saveUserFilesToLocalLibrary,
  syncAntigravityArchiveToBrowserStorage,
  type LibraryImageView,
  type StoredLibraryImage,
} from './services/localImageLibrary';

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; icon: typeof Rocket }> = [
  { id: 'bootstrap', label: 'Colab Bootstrap', icon: Rocket },
  { id: 'runtime', label: 'Setup & Runtime', icon: Cpu },
  { id: 'troubleshooter', label: 'AI Troubleshooter', icon: Stethoscope },
  { id: 'director', label: 'Ref2VA Director', icon: Clapperboard },
  { id: 'qwen4', label: 'Qwen 4 Colab', icon: Brain },
  { id: 'gallery', label: 'Render Gallery', icon: Film },
];

const PREFS_STORAGE_KEY = 'h3_colab_studio_prefs_v1';
const QWEN4_PREFS_STORAGE_KEY = 'h3_qwen4_prefs_v1';
const QWEN4_PINNED_DOCS_KEY = 'h3_qwen4_pinned_docs_v1';

function loadSavedPinnedDocIds(): string[] {
  try {
    const raw = localStorage.getItem(QWEN4_PINNED_DOCS_KEY);
    if (!raw) return DEFAULT_PINNED_KNOWLEDGE_IDS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((x) => typeof x === 'string')) {
      return parsed;
    }
    return DEFAULT_PINNED_KNOWLEDGE_IDS;
  } catch {
    return DEFAULT_PINNED_KNOWLEDGE_IDS;
  }
}

function loadSavedQwen4Config(): Qwen4NotebookConfig {
  try {
    const raw = localStorage.getItem(QWEN4_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_QWEN4_CONFIG;
    const parsed = JSON.parse(raw) as Partial<Qwen4NotebookConfig>;
    return normalizeQwen4Config(parsed);
  } catch {
    return DEFAULT_QWEN4_CONFIG;
  }
}

function loadSavedNotebookConfig(): NotebookConfig {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_NOTEBOOK_CONFIG;
    const parsed = JSON.parse(raw) as Partial<NotebookConfig>;
    return {
      ...DEFAULT_NOTEBOOK_CONFIG,
      ...parsed,
    };
  } catch {
    return DEFAULT_NOTEBOOK_CONFIG;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('bootstrap');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Notebook config persisted in localStorage (non-sensitive preferences only)
  const [notebookConfig, setNotebookConfig] = useState<NotebookConfig>(loadSavedNotebookConfig);

  // Connection state: sessionToken is strictly in-memory (never persisted to storage)
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>('disconnected');
  const [tunnelUrl, setTunnelUrl] = useState('');
  const [sessionToken, setSessionToken] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  // Runtime & setup state
  const [telemetry, setTelemetry] = useState<ColabTelemetry | null>(null);
  const [stages, setStages] = useState<SetupStage[]>(INITIAL_SETUP_STAGES);
  const [launchOptions, setLaunchOptions] = useState<ComfyLaunchOptions>({
    vramMode: 'lowvram',
    bf16Unet: true,
    fp32Vae: false,
    fastMode: true,
    fastFp8Matmul: true,
    useSageAttention: false,
    reserveVramGb: 1.0,
    previewMethod: 'auto',
  });
  const [comfyLogs, setComfyLogs] = useState<string[]>([]);
  const [setupLogs, setSetupLogs] = useState<string[]>([]);
  const [isRuntimeBusy, setIsRuntimeBusy] = useState(false);
  const [runtimeFeedback, setRuntimeFeedback] = useState<string | null>(null);
  const [driveModels, setDriveModels] = useState<DriveModelItem[]>([]);
  const [isScanningDrive, setIsScanningDrive] = useState(false);
  const [isLinkingDrive, setIsLinkingDrive] = useState(false);
  const [isDownloadingBundle, setIsDownloadingBundle] = useState(false);
  const [isStagingSsd, setIsStagingSsd] = useState(false);
  const [isInstallingSage, setIsInstallingSage] = useState(false);
  const [isInstallingFbCache, setIsInstallingFbCache] = useState(false);
  const [isInstallingAudioNorm, setIsInstallingAudioNorm] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  // Troubleshooter state
  const [troubleshooterLogs, setTroubleshooterLogs] = useState('');
  const [diagnosis, setDiagnosis] = useState<DiagnosisResult | null>(null);
  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [diagnosisError, setDiagnosisError] = useState<string | null>(null);
  const [applyingProposalId, setApplyingProposalId] = useState<string | null>(null);
  const [troubleshooterNotice, setTroubleshooterNotice] = useState<string | null>(null);

  // Ref2VA Director & Gallery state
  const [h3Settings, setH3Settings] = useState<H3GenerationSettings>(DEFAULT_H3_SETTINGS);
  const [references, setReferences] = useState<ReferenceAsset[]>([]);
  const [isSubmittingRender, setIsSubmittingRender] = useState(false);
  const [isDirectingPrompt, setIsDirectingPrompt] = useState(false);
  const [directorError, setDirectorError] = useState<string | null>(null);
  const [directorNotice, setDirectorNotice] = useState<string | null>(null);
  const [renderJobs, setRenderJobs] = useState<RenderJob[]>([]);
  const [isSyncingGallery, setIsSyncingGallery] = useState(false);

  // Qwen 4 A100 Vision + Thinking state
  const [qwen4Config, setQwen4Config] = useState<Qwen4NotebookConfig>(loadSavedQwen4Config);
  const [qwen4ConnectionMode, setQwen4ConnectionMode] = useState<ConnectionMode>('disconnected');
  const [qwen4TunnelUrl, setQwen4TunnelUrl] = useState('');
  const [qwen4ApiKey, setQwen4ApiKey] = useState('');
  const [qwen4Health, setQwen4Health] = useState<Qwen4HealthInfo | null>(null);
  const [isConnectingQwen4, setIsConnectingQwen4] = useState(false);
  const [qwen4ConnectionError, setQwen4ConnectionError] = useState<string | null>(null);
  const [qwen4Messages, setQwen4Messages] = useState<Qwen4ChatMessage[]>([]);
  const [isSendingQwen4, setIsSendingQwen4] = useState(false);
  const [qwen4ChatError, setQwen4ChatError] = useState<string | null>(null);
  const [pinnedKnowledgeIds, setPinnedKnowledgeIds] = useState<string[]>(loadSavedPinnedDocIds);

  // Local Browser Image Library (IndexedDB)
  const [libraryImages, setLibraryImages] = useState<LibraryImageView[]>([]);
  const [isLibrarySyncing, setIsLibrarySyncing] = useState(false);
  const [librarySyncProgress, setLibrarySyncProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);

  const clientIdRef = useRef<string>(`h3-studio-${Math.random().toString(36).slice(2, 10)}`);
  const loadingBlobIdsRef = useRef<Set<string>>(new Set());
  const referenceDataUrlsRef = useRef<Map<string, string>>(new Map());
  const libraryPreviewUrlsRef = useRef<string[]>([]);

  const replaceLibraryImages = (stored: StoredLibraryImage[]) => {
    for (const oldUrl of libraryPreviewUrlsRef.current) {
      URL.revokeObjectURL(oldUrl);
    }
    const nextViews: LibraryImageView[] = stored.map((item) => ({
      ...item,
      previewUrl: URL.createObjectURL(item.blob),
    }));
    libraryPreviewUrlsRef.current = nextViews.map((v) => v.previewUrl);
    setLibraryImages(nextViews);
  };

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(notebookConfig));
    } catch {
      // Ignore storage quota issues
    }
  }, [notebookConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(QWEN4_PREFS_STORAGE_KEY, JSON.stringify(qwen4Config));
    } catch {
      // Ignore storage quota issues
    }
  }, [qwen4Config]);

  useEffect(() => {
    try {
      localStorage.setItem(QWEN4_PINNED_DOCS_KEY, JSON.stringify(pinnedKnowledgeIds));
    } catch {
      // Ignore storage quota issues
    }
  }, [pinnedKnowledgeIds]);

  // Load IndexedDB image library on startup and auto-seed the 32 Antigravity archive images if empty
  useEffect(() => {
    let cancelled = false;
    const initLibrary = async () => {
      try {
        const existing = await listStoredLibraryImages();
        if (cancelled) return;
        if (existing.length > 0) {
          replaceLibraryImages(existing);
          return;
        }
        setIsLibrarySyncing(true);
        await syncAntigravityArchiveToBrowserStorage((loaded, total) => {
          if (!cancelled) setLibrarySyncProgress({ loaded, total });
        });
        const seeded = await listStoredLibraryImages();
        if (!cancelled) {
          replaceLibraryImages(seeded);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setLibraryError(
            err instanceof Error ? err.message : 'Unable to initialize local image browser storage.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsLibrarySyncing(false);
          setLibrarySyncProgress(null);
        }
      }
    };
    void initLibrary();
    return () => {
      cancelled = true;
      for (const oldUrl of libraryPreviewUrlsRef.current) {
        URL.revokeObjectURL(oldUrl);
      }
      libraryPreviewUrlsRef.current = [];
    };
  }, []);

  // Support ?autostart=1 to boot directly into interactive L4 sandbox
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      handleEnterSandbox();
    }
  }, []);

  // Auto-poll live Colab health & setup.log while a setup stage, HF Drive download, or local NVMe SSD staging is running
  const shouldPollColab =
    connectionMode === 'live' &&
    (telemetry?.downloadState === 'running' ||
      telemetry?.setupState === 'running' ||
      telemetry?.stageState === 'running');

  useEffect(() => {
    if (!shouldPollColab || !tunnelUrl || !sessionToken) return;
    let cancelled = false;
    const interval = window.setInterval(async () => {
      try {
        const creds = { tunnelUrl, token: sessionToken };
        const [health, sLogs] = await Promise.all([
          fetchColabHealth(creds),
          fetchColabLogs(creds, 'setup', 200),
        ]);
        if (cancelled) return;
        setTelemetry(health);
        setSetupLogs(sLogs.lines);
        setStages((prev) =>
          prev.map((stage) => ({
            ...stage,
            status:
              health.setupState === 'completed'
                ? 'completed'
                : health.activeStageId === stage.id
                ? 'running'
                : stage.status,
          }))
        );
      } catch {
        // Keep polling silently; user can also manually refresh
      }
    }, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [shouldPollColab, tunnelUrl, sessionToken]);

  const handleDownloadNotebook = () => {
    const notebook = generateColabNotebookJson(notebookConfig);
    const blob = new Blob([JSON.stringify(notebook, null, 2)], {
      type: 'application/x-ipynb+json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `MiniMax_H3_Colab_${notebookConfig.gpuPreset}_Agent.ipynb`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadQwen4Notebook = (overrideConfig?: Qwen4NotebookConfig) => {
    const targetConfig = overrideConfig || qwen4Config;
    const notebook = generateQwen4NotebookJson(targetConfig);
    const blob = new Blob([JSON.stringify(notebook, null, 2)], {
      type: 'application/x-ipynb+json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Qwen4_35B_A3B_${targetConfig.gpuPreset}_${targetConfig.quant}_VisionThink.ipynb`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleConnectQwen4Live = async (url: string, apiKey: string) => {
    setIsConnectingQwen4(true);
    setQwen4ConnectionError(null);
    setQwen4ChatError(null);
    try {
      const health = await fetchQwen4Health({ tunnelUrl: url, apiKey });
      setQwen4TunnelUrl(url);
      setQwen4ApiKey(apiKey);
      setQwen4Health(health);
      setQwen4ConnectionMode('live');
    } catch (err: unknown) {
      setQwen4ConnectionError(
        err instanceof Error ? err.message : 'Unable to reach Qwen 4 tunnel.'
      );
    } finally {
      setIsConnectingQwen4(false);
    }
  };

  const handleEnterQwen4Sandbox = () => {
    setQwen4ConnectionError(null);
    setQwen4ChatError(null);
    setQwen4ConnectionMode('sandbox');
    const sandboxModelName = `Qwen4-35B-A3B-${qwen4Config.quant} (Vision + Thinking · Sandbox ${qwen4Config.gpuPreset})`;
    setQwen4Health({
      healthy: true,
      statusText: 'ok (sandbox)',
      models: [sandboxModelName],
      activeModel: sandboxModelName,
    });
  };

  const handleDisconnectQwen4 = () => {
    setQwen4ConnectionMode('disconnected');
    setQwen4TunnelUrl('');
    setQwen4ApiKey('');
    setQwen4Health(null);
    setQwen4ConnectionError(null);
    setQwen4ChatError(null);
  };

  const handleSendQwen4Message = async (params: {
    prompt: string;
    isDirectorMode: boolean;
    h3Mode: H3PromptMode;
    durationSeconds: number;
    attachments: Qwen4Attachment[];
  }) => {
    if (qwen4ConnectionMode === 'disconnected') return;
    setIsSendingQwen4(true);
    setQwen4ChatError(null);
    const nowTime = new Date().toTimeString().slice(0, 8);
    const userMsg: Qwen4ChatMessage = {
      id: `q4-u-${Date.now()}`,
      role: 'user',
      content: params.prompt,
      attachments: params.attachments,
      createdAt: nowTime,
    };
    setQwen4Messages((prev) => [...prev, userMsg]);
    const startedAt = Date.now();

    try {
      if (qwen4ConnectionMode === 'sandbox') {
        await new Promise((r) => window.setTimeout(r, 350));
        const reply = buildSandboxQwen4Reply({
          prompt: params.prompt,
          isDirectorMode: params.isDirectorMode,
          mode: params.h3Mode,
          durationSeconds: params.durationSeconds,
          attachmentCount: params.attachments.length,
          gpuPreset: qwen4Config.gpuPreset,
          quant: qwen4Config.quant,
          contextSize: qwen4Config.contextSize,
        });
        const assistantMsg: Qwen4ChatMessage = {
          id: `q4-a-${Date.now()}`,
          role: 'assistant',
          content: reply.content,
          reasoning: reply.reasoning,
          model: reply.model,
          createdAt: new Date().toTimeString().slice(0, 8),
          durationMs: Date.now() - startedAt,
          isH3Prompt: params.isDirectorMode || looksLikeH3Prompt(reply.content),
        };
        setQwen4Messages((prev) => [...prev, assistantMsg]);
        return;
      }

      const knowledgeContext = await loadPinnedKnowledgeContext(pinnedKnowledgeIds);

      let apiMessages: OpenAiMessage[];
      if (params.isDirectorMode) {
        const refTags = params.attachments.map((att, idx) => `<Picture ${idx + 1}> (${att.name})`);
        apiMessages = buildQwen4DirectorMessages({
          idea: params.prompt,
          mode: params.h3Mode,
          durationSeconds: params.durationSeconds,
          referenceTags: refTags,
          imageDataUrls: params.attachments.map((a) => a.dataUrl),
          knowledgeContext,
        });
      } else {
        const history: OpenAiMessage[] = qwen4Messages.slice(-12).map((m) => ({
          role: m.role,
          content: m.content,
        }));
        const userContent: string | OpenAiContentPart[] =
          params.attachments.length > 0
            ? [
                { type: 'text', text: params.prompt },
                ...params.attachments.map((a) => ({
                  type: 'image_url' as const,
                  image_url: { url: a.dataUrl },
                })),
              ]
            : params.prompt;
        const baseChatSystem =
          'You are Qwen 4 35B-A3B Abliterated running with Vision and Thinking inside H3 Colab Studio. Be concise, accurate, and practical.';
        apiMessages = [
          {
            role: 'system',
            content: knowledgeContext
              ? `${baseChatSystem}\n\n${knowledgeContext}`
              : baseChatSystem,
          },
          ...history,
          { role: 'user', content: userContent },
        ];
      }

      const sampling = getQwen4SamplingParams(qwen4Config.reasoning);
      const reply = await sendQwen4Chat(
        { tunnelUrl: qwen4TunnelUrl, apiKey: qwen4ApiKey },
        {
          messages: apiMessages,
          model: qwen4Health?.activeModel || 'qwen4',
          ...sampling,
          max_tokens: 4096,
        }
      );

      const finalContent = reply.content || '(Qwen 4 returned an empty response.)';
      const assistantMsg: Qwen4ChatMessage = {
        id: `q4-a-${Date.now()}`,
        role: 'assistant',
        content: finalContent,
        reasoning: reply.reasoning || undefined,
        model: reply.model,
        createdAt: new Date().toTimeString().slice(0, 8),
        durationMs: Date.now() - startedAt,
        isH3Prompt: params.isDirectorMode || looksLikeH3Prompt(finalContent),
      };
      setQwen4Messages((prev) => [...prev, assistantMsg]);
    } catch (err: unknown) {
      setQwen4ChatError(err instanceof Error ? err.message : 'Qwen 4 generation failed.');
    } finally {
      setIsSendingQwen4(false);
    }
  };

  const handleLoadQwen4PromptIntoDirector = (promptText: string, mode: H3PromptMode) => {
    const cleaned = normalizeH3Prompt(promptText, mode);
    setH3Settings((prev) => ({
      ...prev,
      promptMode: mode,
      useRawPrompt: true,
      rawPrompt: cleaned,
    }));
    setDirectorError(null);
    setDirectorNotice(
      `Loaded Qwen 4 ${qwen4Config.gpuPreset} ${mode} prompt into Direct Prompt editor (auto-normalized for MiniMax H3 spec).`
    );
    setActiveTab('director');
  };

  const handleSyncLibraryArchive = async () => {
    setIsLibrarySyncing(true);
    setLibraryError(null);
    try {
      await syncAntigravityArchiveToBrowserStorage((loaded, total) => {
        setLibrarySyncProgress({ loaded, total });
      });
      const updated = await listStoredLibraryImages();
      replaceLibraryImages(updated);
    } catch (err: unknown) {
      setLibraryError(
        err instanceof Error ? err.message : 'Failed importing Antigravity images to browser storage.'
      );
    } finally {
      setIsLibrarySyncing(false);
      setLibrarySyncProgress(null);
    }
  };

  const handleAddUserLibraryFiles = async (files: FileList) => {
    setLibraryError(null);
    try {
      await saveUserFilesToLocalLibrary(files, 'My Uploads');
      const updated = await listStoredLibraryImages();
      replaceLibraryImages(updated);
    } catch (err: unknown) {
      setLibraryError(
        err instanceof Error ? err.message : 'Failed saving uploaded images to browser storage.'
      );
    }
  };

  const handleDeleteLibraryImage = async (id: string) => {
    setLibraryError(null);
    try {
      await deleteStoredLibraryImage(id);
      const updated = await listStoredLibraryImages();
      replaceLibraryImages(updated);
    } catch (err: unknown) {
      setLibraryError(
        err instanceof Error ? err.message : 'Failed deleting image from browser storage.'
      );
    }
  };

  const handleEnterSandbox = () => {
    setConnectionError(null);
    setConnectionMode('sandbox');
    setTelemetry(SANDBOX_TELEMETRY);
    setStages(INITIAL_SETUP_STAGES.map((s) => ({ ...s, status: 'completed' })));
    setComfyLogs(SANDBOX_COMFY_LOGS);
    setSetupLogs(SANDBOX_SETUP_LOGS);
    setTroubleshooterLogs(SANDBOX_ERROR_LOG_SAMPLE);
    setRenderJobs(SANDBOX_INITIAL_JOBS);
    setRuntimeFeedback('Interactive L4 Sandbox active. All controls simulate a live 24 GB Colab L4 agent.');
    setActiveTab('runtime');
  };

  const syncLiveComfyGallery = async (overrideCreds?: { tunnelUrl: string; token: string }) => {
    const creds = overrideCreds || (connectionMode === 'live' && tunnelUrl && sessionToken ? { tunnelUrl, token: sessionToken } : null);
    if (!creds) return;
    setIsSyncingGallery(true);
    try {
      const [queueData, historyRaw, liveLogsRes] = await Promise.all([
        fetchComfyQueue(creds).catch(() => null),
        fetchComfyHistory(creds).catch(() => null),
        fetchColabLogs(creds, 'comfyui', 120).catch(() => null),
      ]);
      const historyData = (historyRaw || null) as ComfyHistoryMap | null;
      const liveLogLines = liveLogsRes?.lines;
      if (liveLogLines && liveLogLines.length > 0) {
        setComfyLogs(liveLogLines);
      }

      let jobsNeedingVideo: RenderJob[] = [];

      setRenderJobs((prev) => {
        const reconciled = reconcileLiveRenderJobs(
          prev,
          queueData,
          historyData,
          DEFAULT_H3_SETTINGS,
          liveLogLines
        );
        for (const nextJob of reconciled) {
          if (
            !nextJob.isSimulated &&
            nextJob.status === 'completed' &&
            nextJob.outputFilename &&
            !nextJob.outputUrl &&
            !loadingBlobIdsRef.current.has(nextJob.promptId)
          ) {
            jobsNeedingVideo.push(nextJob);
          }
        }
        return reconciled;
      });

      for (const job of jobsNeedingVideo) {
        if (!job.outputFilename) continue;
        loadingBlobIdsRef.current.add(job.promptId);
        fetchComfyOutputBlobUrl(
          creds,
          job.outputFilename,
          job.outputSubfolder || '',
          job.outputType || 'output'
        )
          .then((blobUrl) => {
            setRenderJobs((prev) =>
              prev.map((j) => (j.promptId === job.promptId ? { ...j, outputUrl: blobUrl } : j))
            );
          })
          .catch(() => {
            loadingBlobIdsRef.current.delete(job.promptId);
          });
      }
    } finally {
      setIsSyncingGallery(false);
    }
  };

  // Auto-poll live ComfyUI /queue + /history while any live render is queued or running
  const hasActiveLiveRender =
    connectionMode === 'live' &&
    renderJobs.some((j) => !j.isSimulated && (j.status === 'queued' || j.status === 'running'));

  useEffect(() => {
    if (!hasActiveLiveRender || !tunnelUrl || !sessionToken) return;
    const interval = window.setInterval(() => {
      void syncLiveComfyGallery({ tunnelUrl, token: sessionToken });
    }, 4000);
    return () => {
      window.clearInterval(interval);
    };
  }, [hasActiveLiveRender, tunnelUrl, sessionToken]);

  const handleConnectLive = async (url: string, token: string) => {
    setIsConnecting(true);
    setConnectionError(null);
    try {
      const creds = { tunnelUrl: url, token };
      const health = await fetchColabHealth(creds);
      setTunnelUrl(url);
      setSessionToken(token);
      setConnectionMode('live');
      setTelemetry(health);
      // Clear any leftover Sandbox demo state so simulated takes/logs never appear under Live Colab
      loadingBlobIdsRef.current.clear();
      setRenderJobs([]);
      setDriveModels([]);
      setDriveError(null);
      setDiagnosis(null);
      setDiagnosisError(null);
      setTroubleshooterNotice(null);
      setReferences([]);
      setDirectorError(null);
      setDirectorNotice(null);
      setStages(
        INITIAL_SETUP_STAGES.map((stage) => ({
          ...stage,
          status:
            health.setupState === 'completed'
              ? 'completed'
              : health.activeStageId === stage.id
              ? 'running'
              : 'pending',
        }))
      );
      const [cLogs, sLogs] = await Promise.all([
        fetchColabLogs(creds, 'comfyui', 200).catch(() => ({ lines: [] })),
        fetchColabLogs(creds, 'setup', 200).catch(() => ({ lines: [] })),
      ]);
      setComfyLogs(cLogs.lines);
      setSetupLogs(sLogs.lines);
      setTroubleshooterLogs(cLogs.lines.join('\n'));
      setRuntimeFeedback(`Connected to live Colab runtime: ${health.gpuName}`);
      setActiveTab('runtime');
      if (health.comfyRunning) {
        void syncLiveComfyGallery(creds);
      }
    } catch (err: unknown) {
      setConnectionError(
        err instanceof Error ? err.message : 'Unable to verify Colab tunnel health.'
      );
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = () => {
    setConnectionMode('disconnected');
    setTunnelUrl('');
    setSessionToken('');
    setTelemetry(null);
    setStages(INITIAL_SETUP_STAGES);
    setComfyLogs([]);
    setSetupLogs([]);
    setTroubleshooterLogs('');
    setDiagnosis(null);
    setDiagnosisError(null);
    setTroubleshooterNotice(null);
    setDriveModels([]);
    setDriveError(null);
    setReferences([]);
    setDirectorError(null);
    setDirectorNotice(null);
    setRenderJobs([]);
    loadingBlobIdsRef.current.clear();
    setRuntimeFeedback(null);
    setActiveTab('bootstrap');
  };

  const handleRefreshTelemetry = async () => {
    if (connectionMode === 'sandbox') {
      setRuntimeFeedback('Sandbox telemetry refreshed.');
      return;
    }
    if (connectionMode !== 'live') return;
    setIsRuntimeBusy(true);
    try {
      const creds = { tunnelUrl, token: sessionToken };
      const [health, cLogs, sLogs] = await Promise.all([
        fetchColabHealth(creds),
        fetchColabLogs(creds, 'comfyui', 200),
        fetchColabLogs(creds, 'setup', 200),
      ]);
      setTelemetry(health);
      setComfyLogs(cLogs.lines);
      setSetupLogs(sLogs.lines);
      setRuntimeFeedback('Telemetry and logs synced from Colab.');
    } catch (err: unknown) {
      setRuntimeFeedback(err instanceof Error ? err.message : 'Failed to refresh telemetry.');
    } finally {
      setIsRuntimeBusy(false);
    }
  };

  const handleRunSetup = async (stageId?: string) => {
    if (connectionMode === 'sandbox') {
      const targetLabel = stageId ? `stage "${stageId}"` : 'all 6 stages';
      setStages((prev) =>
        prev.map((s) =>
          !stageId || s.id === stageId ? { ...s, status: 'running' } : s
        )
      );
      setRuntimeFeedback(`Running ${targetLabel} in Sandbox L4 runtime...`);
      window.setTimeout(() => {
        setStages((prev) =>
          prev.map((s) =>
            !stageId || s.id === stageId ? { ...s, status: 'completed' } : s
          )
        );
        setSetupLogs((prev) => [
          ...prev,
          `[${new Date().toTimeString().slice(0, 8)}] Completed ${targetLabel} (Native BF16 verified).`,
        ]);
        setRuntimeFeedback(`Completed ${targetLabel} cleanly.`);
      }, 650);
      return;
    }

    if (connectionMode !== 'live') return;
    setIsRuntimeBusy(true);
    try {
      await triggerColabSetup({ tunnelUrl, token: sessionToken }, stageId);
      setRuntimeFeedback(
        stageId
          ? `Started Colab provisioning stage: ${stageId}. Refresh telemetry to follow setup.log.`
          : 'Started full 6-stage MiniMax H3 setup on Colab. Monitor progress in setup.log.'
      );
      await handleRefreshTelemetry();
    } catch (err: unknown) {
      setRuntimeFeedback(err instanceof Error ? err.message : 'Failed to trigger setup.');
    } finally {
      setIsRuntimeBusy(false);
    }
  };

  const handleRestartComfy = async (override?: ComfyLaunchOptions) => {
    const opts = override || launchOptions;
    const nextFlags = [
      `--${opts.vramMode}`,
      ...(opts.bf16Unet ? ['--bf16-unet'] : []),
      ...(opts.fp32Vae ? ['--fp32-vae'] : []),
      ...(opts.fastMode
        ? opts.fastFp8Matmul
          ? ['--fast', 'fp8_matrix_mult', 'cublas_ops']
          : ['--fast']
        : []),
      ...(opts.useSageAttention ? ['--use-sage-attention'] : []),
      '--reserve-vram',
      opts.reserveVramGb.toFixed(1),
    ];

    if (connectionMode === 'sandbox') {
      setTelemetry((prev) =>
        prev ? { ...prev, comfyRunning: true, comfyFlags: nextFlags } : prev
      );
      setComfyLogs((prev) => [
        ...prev,
        `[${new Date().toTimeString().slice(0, 8)}] Restarted ComfyUI with ${nextFlags.join(' ')}`,
      ]);
      setRuntimeFeedback(`ComfyUI restarted with ${nextFlags.join(' ')}`);
      return;
    }

    if (connectionMode !== 'live') return;
    setIsRuntimeBusy(true);
    try {
      await restartColabComfy({ tunnelUrl, token: sessionToken }, opts);
      setRuntimeFeedback(`Restarted ComfyUI on Colab with ${nextFlags.join(' ')}`);
      await handleRefreshTelemetry();
    } catch (err: unknown) {
      setRuntimeFeedback(err instanceof Error ? err.message : 'Failed to restart ComfyUI.');
    } finally {
      setIsRuntimeBusy(false);
    }
  };

  const handleStopComfy = async () => {
    if (connectionMode === 'sandbox') {
      setTelemetry((prev) => (prev ? { ...prev, comfyRunning: false, vramUsedMb: 512 } : prev));
      setRuntimeFeedback('ComfyUI stopped in Sandbox.');
      return;
    }
    if (connectionMode !== 'live') return;
    setIsRuntimeBusy(true);
    try {
      await stopColabComfy({ tunnelUrl, token: sessionToken });
      setRuntimeFeedback('ComfyUI process stopped on Colab.');
      await handleRefreshTelemetry();
    } catch (err: unknown) {
      setRuntimeFeedback(err instanceof Error ? err.message : 'Failed to stop ComfyUI.');
    } finally {
      setIsRuntimeBusy(false);
    }
  };

  const handleFreeVram = async () => {
    if (connectionMode === 'sandbox') {
      setTelemetry((prev) => (prev ? { ...prev, vramUsedMb: 1240 } : prev));
      setRuntimeFeedback('Unloaded cached weights and freed GPU VRAM (1.2 GB resident).');
      return;
    }
    if (connectionMode !== 'live') return;
    setIsRuntimeBusy(true);
    try {
      await freeComfyMemory({ tunnelUrl, token: sessionToken });
      setRuntimeFeedback('Requested ComfyUI model unload & VRAM flush.');
      await handleRefreshTelemetry();
    } catch (err: unknown) {
      setRuntimeFeedback(err instanceof Error ? err.message : 'Failed to free VRAM.');
    } finally {
      setIsRuntimeBusy(false);
    }
  };

  const handleScanDriveModels = async (query?: string) => {
    setIsScanningDrive(true);
    setDriveError(null);
    try {
      if (connectionMode === 'sandbox') {
        const q = (query || '').trim().toLowerCase();
        const linkedSet = new Set(telemetry?.installedModels || []);
        const filtered = SANDBOX_DRIVE_MODELS.filter((m) =>
          !q
            ? true
            : m.relativePath.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)
        ).map((m) => {
          const expectedKey = `${m.suggestedCategory}/${m.name}`;
          return {
            ...m,
            linked: linkedSet.has(expectedKey) || m.linked,
            linkedTarget: linkedSet.has(expectedKey) ? expectedKey : m.linkedTarget,
          };
        });
        setDriveModels(filtered);
        setRuntimeFeedback(`Found ${filtered.length} model weight file(s) in Sandbox Google Drive.`);
        return;
      }

      if (connectionMode !== 'live') return;
      const res = await scanColabDriveModels({ tunnelUrl, token: sessionToken }, query);
      setDriveModels(res.models);
      if (!res.driveMounted) {
        setDriveError('Google Drive is not mounted at /content/drive/MyDrive.');
      } else {
        setRuntimeFeedback(`Scanned Google Drive: found ${res.models.length} weight file(s).`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to scan Google Drive.';
      if (/unknown agent route|404/i.test(msg)) {
        setDriveError(
          'Your running Colab agent is v1.0.0 (before Drive scanning was added). Copy & re-run updated Cell 2 (Write Agent) and Cell 3 (Launch & Tunnel) from Colab Bootstrap, then reconnect to enable Drive scanning.'
        );
      } else {
        setDriveError(msg);
      }
    } finally {
      setIsScanningDrive(false);
    }
  };

  const handleLinkDriveModels = async (
    items: Array<{ sourcePath: string; category: DriveModelCategory }>
  ) => {
    if (items.length === 0) return;
    setIsLinkingDrive(true);
    setDriveError(null);
    try {
      if (connectionMode === 'sandbox') {
        const newlyLinkedKeys = items.map((item) => {
          const fname = item.sourcePath.split('/').pop() || item.sourcePath;
          return `${item.category}/${fname}`;
        });
        setTelemetry((prev) =>
          prev
            ? {
                ...prev,
                installedModels: Array.from(new Set([...prev.installedModels, ...newlyLinkedKeys])).sort(),
              }
            : prev
        );
        const linkedMap = new Map(
          items.map((i) => [i.sourcePath, `${i.category}/${i.sourcePath.split('/').pop() || i.sourcePath}`])
        );
        setDriveModels((prev) =>
          prev.map((m) =>
            linkedMap.has(m.path)
              ? { ...m, linked: true, linkedTarget: linkedMap.get(m.path) || m.linkedTarget }
              : m
          )
        );
        const firstDiffusion = items.find(
          (i) => i.category === 'diffusion_models' || i.category === 'checkpoints'
        );
        if (firstDiffusion) {
          const ckptName = firstDiffusion.sourcePath.split('/').pop();
          if (ckptName) {
            setH3Settings((prev) => ({ ...prev, checkpoint: ckptName }));
          }
        }
        setRuntimeFeedback(`Linked ${items.length} Google Drive weight(s) into ComfyUI/models.`);
        return;
      }

      if (connectionMode !== 'live') return;
      const res = await linkColabDriveModels({ tunnelUrl, token: sessionToken }, items);
      setTelemetry((prev) => (prev ? { ...prev, installedModels: res.installedModels } : prev));
      const linkedMap = new Map(res.linked.map((l) => [l.sourcePath, l.targetPath]));
      setDriveModels((prev) =>
        prev.map((m) =>
          linkedMap.has(m.path)
            ? { ...m, linked: true, linkedTarget: linkedMap.get(m.path) || m.linkedTarget }
            : m
        )
      );
      const firstDiffusion = res.linked.find(
        (l) => l.category === 'diffusion_models' || l.category === 'checkpoints'
      );
      if (firstDiffusion) {
        const ckptName = firstDiffusion.targetPath.split('/').pop();
        if (ckptName) {
          setH3Settings((prev) => ({ ...prev, checkpoint: ckptName }));
        }
      }
      if (res.errors.length > 0) {
        setDriveError(res.errors.join(' | '));
      }
      setRuntimeFeedback(
        `Linked ${res.linked.length} Google Drive weight(s) into ComfyUI/models. Ready to select in Ref2VA Director.`
      );
    } catch (err: unknown) {
      setDriveError(err instanceof Error ? err.message : 'Failed to link Google Drive weights.');
    } finally {
      setIsLinkingDrive(false);
    }
  };

  const handleDownloadDriveBundle = async (bundleId: DownloadBundleId) => {
    setIsDownloadingBundle(true);
    setDriveError(null);
    const bundleLabels: Record<DownloadBundleId, string> = {
      prism_and_companions: 'PRISM INT8 + Ref2VA Companions',
      prism_int8: 'PRISM INT8 (Singularity × 10Eros-Max)',
      companions: 'Official Ref2VA Companions (Qwen3-VL + Video/Audio VAEs)',
      pika_loras: 'Pika Flex & 4-Step Turbo LoRAs',
      anime_upscaler: 'RealESRGAN Anime 1080p Upscaler (17 MB)',
      vfx_embeddings: '10 Official Zero-VRAM VFX Embeddings (12 MB)',
      qwen3vl_q4_gguf: 'Qwen3-VL 32B Q4_K_M GGUF Text Encoder (18.2 GB)',
    };

    try {
      if (connectionMode === 'sandbox') {
        const label = bundleLabels[bundleId];
        setTelemetry((prev) =>
          prev
            ? {
                ...prev,
                downloadState: 'running',
                downloadMessage: `Staging ${label} on Colab VM SSD → copying to MyDrive/MiniMax-H3...`,
              }
            : prev
        );
        setSetupLogs((prev) => [
          ...prev,
          `[${new Date().toTimeString().slice(0, 8)}] Starting download bundle: ${bundleId}`,
        ]);
        setRuntimeFeedback(`Started downloading ${label} into Sandbox Google Drive...`);

        window.setTimeout(() => {
          const extraModels =
            bundleId === 'anime_upscaler'
              ? ['upscale_models/RealESRGAN_x4plus_anime_6B.pth']
              : bundleId === 'vfx_embeddings'
              ? H3_VFX_EMBEDDINGS.map((e) => `embeddings/${e.filename}`)
              : bundleId === 'qwen3vl_q4_gguf'
              ? ['text_encoders/qwen3vl_32b_minimax_h3-Q4_K_M.gguf']
              : SANDBOX_DRIVE_MODELS.map((m) => `${m.suggestedCategory}/${m.name}`);
          setTelemetry((prev) =>
            prev
              ? {
                  ...prev,
                  downloadState: 'completed',
                  downloadMessage: `Verified exact byte sizes & linked ${label} in MyDrive/MiniMax-H3.`,
                  installedModels: Array.from(new Set([...prev.installedModels, ...extraModels])).sort(),
                }
              : prev
          );
          if (
            bundleId !== 'anime_upscaler' &&
            bundleId !== 'vfx_embeddings' &&
            bundleId !== 'qwen3vl_q4_gguf'
          ) {
            setDriveModels(SANDBOX_DRIVE_MODELS.map((m) => ({ ...m, linked: true })));
          }
          setSetupLogs((prev) => [
            ...prev,
            `[${new Date().toTimeString().slice(0, 8)}] Verified exact byte sizes & updated extra_model_paths.yaml for ${label}.`,
          ]);
          setRuntimeFeedback(`Downloaded & linked ${label} into MyDrive/MiniMax-H3.`);
          setIsDownloadingBundle(false);
        }, 650);
        return;
      }

      if (connectionMode !== 'live') {
        setIsDownloadingBundle(false);
        return;
      }

      const res = await triggerColabDriveDownload({ tunnelUrl, token: sessionToken }, bundleId);
      setTelemetry((prev) =>
        prev
          ? {
              ...prev,
              downloadState: 'running',
              downloadMessage: res.message || `Downloading ${bundleLabels[bundleId]} to Google Drive...`,
            }
          : prev
      );
      setRuntimeFeedback(
        `Started ${bundleLabels[bundleId]} download on Colab. Live progress auto-syncs every 4s in setup.log.`
      );
      await handleRefreshTelemetry();
      setIsDownloadingBundle(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to start Google Drive download.';
      if (/unknown agent route|unknown download bundle|404/i.test(msg)) {
        setDriveError(
          'Your running Colab agent needs an update to v1.3.2. Copy & re-run updated Cell 2 (Write Agent) and Cell 3 (Launch & Tunnel) from Colab Bootstrap, then reconnect.'
        );
      } else {
        setDriveError(msg);
      }
      setIsDownloadingBundle(false);
    }
  };

  const handleStageWeightsToLocalSsd = async () => {
    setIsStagingSsd(true);
    setDriveError(null);
    try {
      if (connectionMode === 'sandbox') {
        setTelemetry((prev) =>
          prev
            ? {
                ...prev,
                stageState: 'running',
                stageMessage: 'Copying cached weights from Google Drive onto local /content NVMe SSD...',
              }
            : prev
        );
        setSetupLogs((prev) => [
          ...prev,
          `[${new Date().toTimeString().slice(0, 8)}] Staging active weights to local /content NVMe SSD...`,
        ]);
        window.setTimeout(() => {
          setTelemetry((prev) =>
            prev
              ? {
                  ...prev,
                  weightsOnLocalSsd: true,
                  stageState: 'completed',
                  stageMessage:
                    'Staged active weights (51.2 GB) to local NVMe SSD. Restart ComfyUI to enable fast_disk loading.',
                }
              : prev
          );
          setRuntimeFeedback('Weights staged on local /content NVMe SSD. Restart ComfyUI to load from fast NVMe.');
          setIsStagingSsd(false);
        }, 650);
        return;
      }

      if (connectionMode !== 'live') {
        setIsStagingSsd(false);
        return;
      }

      const res = await triggerColabStageLocalSsd({ tunnelUrl, token: sessionToken });
      setTelemetry((prev) =>
        prev
          ? {
              ...prev,
              stageState: 'running',
              stageMessage: res.message || 'Copying cached Drive weights onto local /content NVMe SSD...',
            }
          : prev
      );
      setRuntimeFeedback('Started local NVMe SSD weight staging on Colab. Progress auto-syncs every 4s.');
      await handleRefreshTelemetry();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to stage weights to local SSD.';
      if (/unknown agent route|404/i.test(msg)) {
        setDriveError(
          'Your running Colab agent is older than v1.3.0. Copy & re-run updated Cell 2 (Write Agent) and Cell 3 (Launch & Tunnel) from Colab Bootstrap, then reconnect to enable 1-click Local NVMe SSD staging.'
        );
      } else {
        setDriveError(msg);
      }
    } finally {
      setIsStagingSsd(false);
    }
  };

  const handleInstallSageAttention = async () => {
    setIsInstallingSage(true);
    setRuntimeFeedback(null);
    try {
      if (connectionMode === 'sandbox') {
        setTelemetry((prev) => (prev ? { ...prev, sageAttentionInstalled: true } : prev));
        setRuntimeFeedback('Installed sageattention on Sandbox L4 runtime.');
        return;
      }
      if (connectionMode !== 'live') return;
      const res = await installColabPackageOrNode(
        { tunnelUrl, token: sessionToken },
        { packageName: 'sageattention' }
      );
      if (res.exitCode === 0) {
        setRuntimeFeedback('Installed sageattention on Colab. Check --use-sage-attention and restart ComfyUI.');
      } else {
        setRuntimeFeedback('pip install sageattention exited non-zero — inspect setup.log for wheel compatibility.');
      }
      await handleRefreshTelemetry();
    } catch (err: unknown) {
      setRuntimeFeedback(err instanceof Error ? err.message : 'Failed installing sageattention.');
    } finally {
      setIsInstallingSage(false);
    }
  };

  const handleInstallFbCache = async () => {
    setIsInstallingFbCache(true);
    setRuntimeFeedback(null);
    try {
      if (connectionMode === 'sandbox') {
        setTelemetry((prev) =>
          prev
            ? {
                ...prev,
                fbCacheInstalled: true,
                installedNodes: Array.from(new Set([...prev.installedNodes, 'Comfy-WaveSpeed'])).sort(),
              }
            : prev
        );
        setRuntimeFeedback('Installed Comfy-WaveSpeed (ApplyFBCacheOnModel) on Sandbox runtime.');
        return;
      }
      if (connectionMode !== 'live') return;
      const res = await installColabPackageOrNode(
        { tunnelUrl, token: sessionToken },
        { repoUrl: 'https://github.com/chengzeyi/Comfy-WaveSpeed.git' }
      );
      if (res.exitCode === 0) {
        setRuntimeFeedback(
          'Cloned Comfy-WaveSpeed (ApplyFBCacheOnModel) into custom_nodes. Restart ComfyUI to activate First-Block Cache.'
        );
      } else {
        setRuntimeFeedback('git clone Comfy-WaveSpeed exited non-zero — check setup.log.');
      }
      await handleRefreshTelemetry();
    } catch (err: unknown) {
      setRuntimeFeedback(err instanceof Error ? err.message : 'Failed installing Comfy-WaveSpeed.');
    } finally {
      setIsInstallingFbCache(false);
    }
  };

  const handleInstallAudioNormalizer = async () => {
    setIsInstallingAudioNorm(true);
    setRuntimeFeedback(null);
    try {
      if (connectionMode === 'sandbox') {
        setTelemetry((prev) =>
          prev
            ? {
                ...prev,
                audioNormalizerInstalled: true,
                installedNodes: Array.from(
                  new Set([...prev.installedNodes, 'ComfyUI-H3StudioPost'])
                ).sort(),
              }
            : prev
        );
        setRuntimeFeedback('Installed ComfyUI-H3StudioPost (H3AudioNormalize -1 dBFS limiter) on Sandbox.');
        return;
      }
      if (connectionMode !== 'live') return;
      await patchColabFile({ tunnelUrl, token: sessionToken }, {
        path: H3_AUDIO_NORMALIZE_NODE_PATH,
        content: H3_AUDIO_NORMALIZE_NODE_PY,
      });
      setRuntimeFeedback(
        'Installed ComfyUI-H3StudioPost (H3AudioNormalize) into custom_nodes. Restart ComfyUI to activate Auto Loudness Normalization.'
      );
      await handleRefreshTelemetry();
    } catch (err: unknown) {
      setRuntimeFeedback(
        err instanceof Error ? err.message : 'Failed installing H3AudioNormalize custom node.'
      );
    } finally {
      setIsInstallingAudioNorm(false);
    }
  };

  const handlePullLiveLogs = async () => {
    if (connectionMode === 'sandbox') {
      setTroubleshooterLogs(comfyLogs.join('\n'));
      setTroubleshooterNotice('Loaded latest Sandbox ComfyUI logs.');
      return;
    }
    if (connectionMode !== 'live') return;
    try {
      const res = await fetchColabLogs({ tunnelUrl, token: sessionToken }, 'comfyui', 250);
      setComfyLogs(res.lines);
      setTroubleshooterLogs(res.lines.join('\n'));
      setTroubleshooterNotice(`Pulled ${res.lines.length} lines from Colab comfyui.log.`);
    } catch (err: unknown) {
      setDiagnosisError(err instanceof Error ? err.message : 'Could not fetch Colab logs.');
    }
  };

  const handleReadColabFile = async (filePath: string): Promise<string | null> => {
    if (connectionMode === 'sandbox') {
      setTroubleshooterNotice(`Sandbox file preview loaded for ${filePath}`);
      return `# Sandbox preview of ${filePath}\nframe = av.AudioFrame.from_ndarray(audio_np, format="fltp", layout=layout)\n`;
    }
    if (connectionMode !== 'live') return null;
    try {
      const res = await readColabFile({ tunnelUrl, token: sessionToken }, filePath);
      setTroubleshooterNotice(`Read ${res.content.length} characters from ${res.path}`);
      return res.content;
    } catch (err: unknown) {
      setDiagnosisError(err instanceof Error ? err.message : 'Failed to read Colab file.');
      return null;
    }
  };

  const handleDiagnoseWithGemini = async (payload: {
    logs: string;
    filePath?: string;
    fileContent?: string;
    userQuestion?: string;
  }) => {
    setIsDiagnosing(true);
    setDiagnosisError(null);
    setTroubleshooterNotice(null);
    try {
      const result = await diagnoseWithGemini({
        ...payload,
        gpuName: telemetry?.gpuName,
        comfyFlags: telemetry?.comfyFlags,
      });
      setDiagnosis(result);
    } catch (err: unknown) {
      if (connectionMode === 'sandbox') {
        setDiagnosis(SANDBOX_FALLBACK_DIAGNOSIS);
        setTroubleshooterNotice(
          'Live Gemini API unavailable in this environment — showing Sandbox reference diagnosis for the sample H3 crash log.'
        );
      } else {
        setDiagnosisError(
          err instanceof Error ? err.message : 'Gemini diagnosis request failed.'
        );
      }
    } finally {
      setIsDiagnosing(false);
    }
  };

  const handleApproveProposal = async (proposal: RepairProposal) => {
    setApplyingProposalId(proposal.id);
    setDiagnosisError(null);
    setTroubleshooterNotice(null);
    try {
      if (proposal.actionType === 'restart_comfy' && proposal.comfyOptions) {
        const merged: ComfyLaunchOptions = { ...launchOptions, ...proposal.comfyOptions };
        setLaunchOptions(merged);
        await handleRestartComfy(merged);
      } else if (proposal.actionType === 'patch_file' && proposal.filePath) {
        if (connectionMode === 'live') {
          await patchColabFile(
            { tunnelUrl, token: sessionToken },
            {
              path: proposal.filePath,
              content: proposal.newFileContent || proposal.patchedSnippet || '',
            }
          );
        }
      } else if (proposal.actionType === 'install_package' && proposal.packageName) {
        if (connectionMode === 'live') {
          await installColabPackageOrNode(
            { tunnelUrl, token: sessionToken },
            { packageName: proposal.packageName }
          );
        }
      } else if (proposal.actionType === 'clone_node' && proposal.repoUrl) {
        if (connectionMode === 'live') {
          await installColabPackageOrNode(
            { tunnelUrl, token: sessionToken },
            { repoUrl: proposal.repoUrl }
          );
        }
      }

      setDiagnosis((prev) =>
        prev
          ? {
              ...prev,
              proposals: prev.proposals.map((p) =>
                p.id === proposal.id ? { ...p, applied: true, rolledBack: false } : p
              ),
            }
          : prev
      );
      setTroubleshooterNotice(`Applied approved action: "${proposal.title}".`);
    } catch (err: unknown) {
      setDiagnosisError(err instanceof Error ? err.message : 'Failed to apply proposal.');
    } finally {
      setApplyingProposalId(null);
    }
  };

  const handleRollbackProposal = async (proposal: RepairProposal) => {
    if (!proposal.filePath) return;
    setApplyingProposalId(proposal.id);
    try {
      if (connectionMode === 'live') {
        await patchColabFile(
          { tunnelUrl, token: sessionToken },
          { path: proposal.filePath, rollback: true }
        );
      }
      setDiagnosis((prev) =>
        prev
          ? {
              ...prev,
              proposals: prev.proposals.map((p) =>
                p.id === proposal.id ? { ...p, applied: false, rolledBack: true } : p
              ),
            }
          : prev
      );
      setTroubleshooterNotice(`Rolled back ${proposal.filePath} from .h3bak backup.`);
    } catch (err: unknown) {
      setDiagnosisError(err instanceof Error ? err.message : 'Rollback failed.');
    } finally {
      setApplyingProposalId(null);
    }
  };

  const handleAddReference = async (kind: ReferenceMediaKind, file: File) => {
    setDirectorError(null);
    const maxBytes = 30 * 1024 * 1024;
    if (file.size > maxBytes) {
      setDirectorError(
        `File "${file.name}" (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds the 30 MB web upload limit. Compress it under 30 MB or place it directly in /content/ComfyUI/input/ on Colab.`
      );
      return;
    }

    const existingOfKind = references.filter((r) => r.kind === kind);
    const nextAsset: ReferenceAsset = {
      id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind,
      slotIndex: existingOfKind.length + 1,
      name: file.name,
      previewUrl: kind === 'image' ? URL.createObjectURL(file) : undefined,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
    };

    const check = validateH3References([...references, nextAsset]);
    if (!check.valid) {
      setDirectorError(check.error || 'Reference limit exceeded.');
      return;
    }

    if (connectionMode === 'live') {
      if (telemetry && !telemetry.comfyRunning) {
        setDirectorError(
          'ComfyUI is not running on Colab yet. Open Setup & Runtime and run Stage 06 (or click Restart ComfyUI) before uploading reference assets.'
        );
        return;
      }
      setDirectorNotice(`Uploading ${file.name} to Colab ComfyUI...`);
      try {
        const uploaded = await uploadComfyAsset({ tunnelUrl, token: sessionToken }, file);
        nextAsset.uploadedFilename = uploaded.name;
      } catch (err: unknown) {
        setDirectorNotice(null);
        setDirectorError(
          err instanceof Error ? err.message : 'Failed uploading reference asset to Colab ComfyUI.'
        );
        return;
      }
    }

    if (kind === 'image' && file.size <= 6 * 1024 * 1024) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          referenceDataUrlsRef.current.set(nextAsset.id, reader.result);
        }
      };
      reader.readAsDataURL(file);
    }

    setReferences((prev) => [...prev, nextAsset]);
    setDirectorNotice(
      `Attached ${formatReferenceTag(kind, nextAsset.slotIndex)} (${nextAsset.uploadedFilename || file.name}).`
    );
  };

  const handleRemoveReference = (id: string) => {
    referenceDataUrlsRef.current.delete(id);
    setReferences((prev) => {
      const remaining = prev.filter((r) => r.id !== id);
      const counters = { image: 0, video: 0, audio: 0 };
      return remaining.map((item) => {
        counters[item.kind] += 1;
        return { ...item, slotIndex: counters[item.kind] };
      });
    });
  };

  const handleDirectWithQwen4 = async (idea: string) => {
    if (qwen4ConnectionMode === 'disconnected') {
      setDirectorError('Connect Qwen 4 (or launch Qwen 4 Sandbox) in the Qwen 4 Colab tab first.');
      return;
    }
    setIsDirectingPrompt(true);
    setDirectorError(null);
    setDirectorNotice(null);
    try {
      const rawImageDataUrls = references
        .filter((r) => r.kind === 'image')
        .map((r) => referenceDataUrlsRef.current.get(r.id))
        .filter((u): u is string => Boolean(u));
      const imageDataUrls =
        qwen4Config.visionMaxDimension > 0
          ? await Promise.all(
              rawImageDataUrls.map(async (u) => (await downscaleImageDataUrl(u, qwen4Config.visionMaxDimension)).dataUrl)
            )
          : rawImageDataUrls;
      const tags = references.map(
        (r) => `${formatReferenceTag(r.kind, r.slotIndex)} (${r.name})`
      );

      let rawPromptOut = '';
      if (qwen4ConnectionMode === 'sandbox') {
        await new Promise((r) => window.setTimeout(r, 350));
        rawPromptOut = buildSandboxQwen4Reply({
          prompt: idea,
          isDirectorMode: true,
          mode: h3Settings.promptMode,
          durationSeconds: h3Settings.durationSeconds,
          attachmentCount: imageDataUrls.length,
          gpuPreset: qwen4Config.gpuPreset,
          quant: qwen4Config.quant,
          contextSize: qwen4Config.contextSize,
        }).content;
      } else {
        const knowledgeContext = await loadPinnedKnowledgeContext(pinnedKnowledgeIds);
        const messages = buildQwen4DirectorMessages({
          idea,
          mode: h3Settings.promptMode,
          durationSeconds: h3Settings.durationSeconds,
          referenceTags: tags,
          imageDataUrls,
          knowledgeContext,
        });
        const sampling = getQwen4SamplingParams(qwen4Config.reasoning);
        const reply = await sendQwen4Chat(
          { tunnelUrl: qwen4TunnelUrl, apiKey: qwen4ApiKey },
          {
            messages,
            model: qwen4Health?.activeModel || 'qwen4',
            ...sampling,
            max_tokens: 4096,
          }
        );
        rawPromptOut = reply.content;
      }

      if (!rawPromptOut.trim()) {
        throw new Error('Qwen 4 returned an empty prompt response.');
      }

      const cleanedPrompt = normalizeH3Prompt(rawPromptOut, h3Settings.promptMode);
      setH3Settings((prev) => ({
        ...prev,
        useRawPrompt: true,
        rawPrompt: cleanedPrompt,
      }));
      setDirectorNotice(
        `Qwen 4 ${qwen4Config.gpuPreset} (${imageDataUrls.length > 0 ? `${imageDataUrls.length} image(s) inspected + ` : ''}Thinking) formatted your ${h3Settings.promptMode} prompt.`
      );
    } catch (err: unknown) {
      setDirectorError(err instanceof Error ? err.message : 'Qwen 4 prompt rewriting failed.');
    } finally {
      setIsDirectingPrompt(false);
    }
  };

  const handleDirectWithGemini = async (idea: string) => {
    setIsDirectingPrompt(true);
    setDirectorError(null);
    setDirectorNotice(null);
    try {
      const tags = references.map(
        (r) => `${formatReferenceTag(r.kind, r.slotIndex)} (${r.name})`
      );
      const result = await directPromptWithGemini({
        idea,
        mode: h3Settings.promptMode,
        referenceTags: tags,
        durationSeconds: h3Settings.durationSeconds,
      });
      const cleanedPrompt = normalizeH3Prompt(result.prompt, h3Settings.promptMode);
      setH3Settings((prev) => ({
        ...prev,
        useRawPrompt: true,
        rawPrompt: cleanedPrompt,
      }));
      setDirectorNotice(
        `Formatted into official MiniMax H3 ${result.mode} prompt (${h3Settings.durationSeconds.toFixed(2)}s) inside the Direct Prompt editor.`
      );
    } catch (err: unknown) {
      setDirectorError(err instanceof Error ? err.message : 'Gemini prompt rewriting failed.');
    } finally {
      setIsDirectingPrompt(false);
    }
  };

  const handleQueueRender = async () => {
    setIsSubmittingRender(true);
    setDirectorError(null);
    setDirectorNotice(null);
    const compiledPrompt = compileRef2VaPrompt(h3Settings);
    const nowTime = new Date().toTimeString().slice(0, 8);
    const batchCount = Math.max(1, Math.min(4, Math.floor(h3Settings.batchSeedCount || 1)));

    try {
      if (connectionMode === 'sandbox') {
        const baseTs = Date.now();
        const createdJobs: RenderJob[] = Array.from({ length: batchCount }, (_, i) => {
          const runSettings: H3GenerationSettings = {
            ...h3Settings,
            seed: h3Settings.seed + i,
          };
          return {
            id: `job-${baseTs}-${i}`,
            promptId: `sim-${Math.random().toString(16).slice(2, 10)}`,
            createdAt: nowTime,
            status: i === 0 ? 'running' : 'queued',
            phase: i === 0 ? 'sampling' : 'queued',
            progressStep: i === 0 ? 1 : 0,
            totalSteps: runSettings.steps,
            livePercent: i === 0 ? Math.round(18 + (1 / Math.max(1, runSettings.steps)) * 64) : 0,
            secPerIter: i === 0 ? 12.9 : undefined,
            elapsedText: i === 0 ? '00:13' : undefined,
            etaText: i === 0 ? `~${Math.max(13, (runSettings.steps - 1) * 13)}s left` : undefined,
            currentNode: i === 0 ? `Sampling DiT (1/${runSettings.steps})` : 'Queued (Qwen3-VL cached)',
            compiledPrompt,
            settings: runSettings,
            hasAudio: true,
            isSimulated: true,
          };
        });
        setRenderJobs((prev) => [...createdJobs.slice().reverse(), ...prev]);
        setActiveTab('gallery');

        createdJobs.forEach((createdJob, jobIdx) => {
          let step = jobIdx === 0 ? 1 : 0;
          const timer = window.setInterval(() => {
            step += 1;
            setRenderJobs((prev) =>
              prev.map((j) => {
                if (j.id !== createdJob.id || j.status === 'interrupted') return j;
                if (step > j.totalSteps) {
                  window.clearInterval(timer);
                  return {
                    ...j,
                    status: 'completed',
                    phase: 'completed',
                    progressStep: j.totalSteps,
                    livePercent: 100,
                    etaText: undefined,
                    currentNode: 'SaveVideo',
                    outputFilename: `H3_Colab_Ref2VA_${String(prev.length + jobIdx).padStart(5, '0')}_.mp4`,
                    durationRenderedSec: Math.round(j.totalSteps * 13.0),
                  };
                }
                if (step === j.totalSteps) {
                  return {
                    ...j,
                    status: 'running',
                    phase: 'video_vae',
                    progressStep: j.totalSteps,
                    livePercent: 92,
                    secPerIter: 12.9,
                    elapsedText: `00:${String(step * 13).padStart(2, '0')}`,
                    etaText: 'Decoding video frames',
                    currentNode: 'Video VAE Decode',
                  };
                }
                const remainingSec = Math.max(1, (j.totalSteps - step) * 13);
                return {
                  ...j,
                  status: 'running',
                  phase: 'sampling',
                  progressStep: step,
                  livePercent: Math.round(18 + (step / Math.max(1, j.totalSteps)) * 64),
                  secPerIter: 12.9,
                  elapsedText: `00:${String(step * 13).padStart(2, '0')}`,
                  etaText: `~${remainingSec}s left`,
                  currentNode: `Sampling DiT (${step}/${j.totalSteps})`,
                };
              })
            );
          }, 850 + jobIdx * 200);
        });
        return;
      }

      if (connectionMode !== 'live') {
        setDirectorError('Connect to Colab or launch the Interactive Sandbox before queuing.');
        return;
      }

      if (telemetry && !telemetry.comfyRunning) {
        setDirectorError(
          'ComfyUI is not running on Colab yet. Open Setup & Runtime and run Stage 06 (or Restart ComfyUI) first.'
        );
        return;
      }

      const queuedJobs: RenderJob[] = [];
      for (let i = 0; i < batchCount; i += 1) {
        const runSettings: H3GenerationSettings = {
          ...h3Settings,
          seed: h3Settings.seed + i,
        };
        const workflow = buildComfyH3Workflow(runSettings, references);
        const res = await submitComfyWorkflow(
          { tunnelUrl, token: sessionToken },
          workflow,
          clientIdRef.current
        );
        queuedJobs.push({
          id: `job-${Date.now()}-${i}`,
          promptId: res.prompt_id,
          createdAt: nowTime,
          status: 'queued',
          progressStep: 0,
          totalSteps: runSettings.steps,
          currentNode: i === 0 ? 'Queued on Colab ComfyUI' : 'Queued (reuses Qwen3-VL cache)',
          compiledPrompt,
          settings: runSettings,
          hasAudio: true,
          isSimulated: false,
        });
      }

      setRenderJobs((prev) => [...queuedJobs.slice().reverse(), ...prev]);
      setActiveTab('gallery');
      void syncLiveComfyGallery({ tunnelUrl, token: sessionToken });
    } catch (err: unknown) {
      setDirectorError(err instanceof Error ? err.message : 'Failed to submit workflow.');
    } finally {
      setIsSubmittingRender(false);
    }
  };

  const handleInterruptJob = async (jobId: string) => {
    if (connectionMode === 'live') {
      await interruptComfyExecution({ tunnelUrl, token: sessionToken });
    }
    setRenderJobs((prev) =>
      prev.map((j) =>
        j.id === jobId ? { ...j, status: 'interrupted', currentNode: 'Interrupted by user' } : j
      )
    );
  };

  const handleChainNextShot = (job: RenderJob) => {
    const nextPrompt = [
      'For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.',
      `integrated_multimodal_description: [Shot 1] Live-action, continuing seamlessly from the exact subject pose, lighting, and framing established by <Picture 1> (final frame of ${job.outputFilename || job.promptId.slice(0, 8)}). The camera pushes in with small amplitude at slow speed as the scene progresses into the next beat.`,
      `overall_soundscape: ${job.settings.audioPrompt || 'Ambient room tone continues smoothly from the previous take.'}`,
      `non_diegetic_music: ${job.settings.nonDiegeticMusic || 'N/A'}`,
    ].join('\n\n');

    setH3Settings({
      ...job.settings,
      promptMode: 'I2VA',
      useRawPrompt: true,
      rawPrompt: nextPrompt,
      useFirstFrame: true,
      useLastFrame: false,
      seed: job.settings.lockSeed ? job.settings.seed : Math.floor(Math.random() * 999999999),
    });
    setDirectorNotice(
      `Scene chaining ready in I2VA mode: attach the final frame of ${job.outputFilename || 'previous take'} as <Picture 1>.`
    );
    setActiveTab('director');
  };

  const handleDuplicateSettings = (job: RenderJob) => {
    setH3Settings({ ...job.settings });
    setDirectorNotice(`Loaded settings from ${job.outputFilename || 'selected take'}.`);
    setActiveTab('director');
  };

  const activeNavLabel = NAV_ITEMS.find((item) => item.id === activeTab)?.label || 'Workspace';

  const statusText =
    connectionMode === 'live'
      ? 'Live Colab'
      : connectionMode === 'sandbox'
      ? 'Sandbox'
      : 'Disconnected';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Mobile Drawer Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation (256px desktop sticky, drawer mobile) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="h-16 px-6 flex items-center justify-between border-b border-slate-200">
            <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              H3 Colab Studio
            </span>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav aria-label="Workspace sections" className="p-3 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Connection Summary */}
        <div className="p-4 border-t border-slate-200 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">H3 Runtime</span>
            <span
              className={`font-medium ${
                connectionMode === 'live'
                  ? 'text-emerald-700'
                  : connectionMode === 'sandbox'
                  ? 'text-blue-700'
                  : 'text-slate-500'
              }`}
            >
              {statusText}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Qwen 4 ({qwen4Config.gpuPreset})</span>
            <span
              className={`font-medium ${
                qwen4ConnectionMode === 'live'
                  ? 'text-emerald-700'
                  : qwen4ConnectionMode === 'sandbox'
                  ? 'text-blue-700'
                  : 'text-slate-500'
              }`}
            >
              {qwen4ConnectionMode === 'live'
                ? `Live ${qwen4Config.gpuPreset}`
                : qwen4ConnectionMode === 'sandbox'
                ? 'Sandbox'
                : 'Offline'}
            </span>
          </div>
          {telemetry && (
            <p className="font-mono text-[11px] text-slate-500 truncate" title={telemetry.gpuName}>
              {telemetry.gpuName}
            </p>
          )}
          <p className="text-[11px] text-slate-400 leading-snug">
            Disconnect your Colab runtime in Google Colab when finished to stop compute billing.
          </p>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header Contract: Breadcrumbs left, 1-2 primary actions right */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                H3 Colab Studio
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 truncate">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
              {activeTab === 'qwen4'
                ? `${qwen4Config.gpuPreset} · ${qwen4Config.quant}`
                : `${notebookConfig.gpuPreset} · ${statusText}`}
            </span>
            <button
              type="button"
              onClick={
                activeTab === 'qwen4'
                  ? () => handleDownloadQwen4Notebook()
                  : handleDownloadNotebook
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {activeTab === 'qwen4'
                ? `Download Qwen 4 ${qwen4Config.gpuPreset} .ipynb`
                : 'Download .ipynb'}
            </button>
          </div>
        </header>

        {/* Main Workspace Viewport */}
        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'bootstrap' && (
            <BootstrapView
              config={notebookConfig}
              onConfigChange={setNotebookConfig}
              connectionMode={connectionMode}
              tunnelUrl={tunnelUrl}
              sessionToken={sessionToken}
              isConnecting={isConnecting}
              connectionError={connectionError}
              onConnectLive={handleConnectLive}
              onEnterSandbox={handleEnterSandbox}
              onDisconnect={handleDisconnect}
              onDownloadNotebook={handleDownloadNotebook}
            />
          )}

          {activeTab === 'runtime' && (
            <RuntimeView
              connectionMode={connectionMode}
              telemetry={telemetry}
              stages={stages}
              launchOptions={launchOptions}
              onLaunchOptionsChange={setLaunchOptions}
              comfyLogs={comfyLogs}
              setupLogs={setupLogs}
              isBusy={isRuntimeBusy}
              actionFeedback={runtimeFeedback}
              onRefresh={handleRefreshTelemetry}
              onRunSetup={handleRunSetup}
              onRestartComfy={() => handleRestartComfy()}
              onStopComfy={handleStopComfy}
              onFreeVram={handleFreeVram}
              driveModels={driveModels}
              isScanningDrive={isScanningDrive}
              isLinkingDrive={isLinkingDrive}
              isDownloadingBundle={isDownloadingBundle}
              isStagingSsd={isStagingSsd}
              isInstallingSage={isInstallingSage}
              isInstallingFbCache={isInstallingFbCache}
              isInstallingAudioNorm={isInstallingAudioNorm}
              driveError={driveError}
              onScanDrive={handleScanDriveModels}
              onLinkDriveModels={handleLinkDriveModels}
              onDownloadDriveBundle={handleDownloadDriveBundle}
              onStageLocalSsd={handleStageWeightsToLocalSsd}
              onInstallSageAttention={handleInstallSageAttention}
              onInstallFbCache={handleInstallFbCache}
              onInstallAudioNormalizer={handleInstallAudioNormalizer}
              onOpenTroubleshooterWithLogs={(logsText) => {
                setTroubleshooterLogs(logsText);
                setActiveTab('troubleshooter');
              }}
              onGoToBootstrap={() => setActiveTab('bootstrap')}
            />
          )}

          {activeTab === 'troubleshooter' && (
            <TroubleshooterView
              connectionMode={connectionMode}
              telemetry={telemetry}
              logsInput={troubleshooterLogs}
              onLogsInputChange={setTroubleshooterLogs}
              diagnosis={diagnosis}
              isDiagnosing={isDiagnosing}
              diagnosisError={diagnosisError}
              applyingProposalId={applyingProposalId}
              actionNotice={troubleshooterNotice}
              onPullLiveLogs={handlePullLiveLogs}
              onReadColabFile={handleReadColabFile}
              onAnalyze={handleDiagnoseWithGemini}
              onApproveProposal={handleApproveProposal}
              onRollbackProposal={handleRollbackProposal}
            />
          )}

          {activeTab === 'director' && (
            <DirectorView
              connectionMode={connectionMode}
              telemetry={telemetry}
              launchOptions={launchOptions}
              settings={h3Settings}
              onSettingsChange={setH3Settings}
              references={references}
              onAddReference={handleAddReference}
              onRemoveReference={handleRemoveReference}
              onQueueRender={handleQueueRender}
              onDirectWithGemini={handleDirectWithGemini}
              qwen4ConnectionMode={qwen4ConnectionMode}
              onDirectWithQwen4={handleDirectWithQwen4}
              libraryImages={libraryImages}
              isLibrarySyncing={isLibrarySyncing}
              librarySyncProgress={librarySyncProgress}
              libraryError={libraryError}
              onSyncLibraryArchive={handleSyncLibraryArchive}
              onAddUserLibraryFiles={handleAddUserLibraryFiles}
              onDeleteLibraryImage={handleDeleteLibraryImage}
              isSubmitting={isSubmittingRender}
              isDirecting={isDirectingPrompt}
              directorError={directorError}
              directorNotice={directorNotice}
            />
          )}

          {activeTab === 'qwen4' && (
            <Qwen4View
              config={qwen4Config}
              onConfigChange={setQwen4Config}
              onDownloadNotebook={handleDownloadQwen4Notebook}
              connectionMode={qwen4ConnectionMode}
              tunnelUrl={qwen4TunnelUrl}
              apiKey={qwen4ApiKey}
              healthInfo={qwen4Health}
              isConnecting={isConnectingQwen4}
              connectionError={qwen4ConnectionError}
              onConnectLive={handleConnectQwen4Live}
              onEnterSandbox={handleEnterQwen4Sandbox}
              onDisconnect={handleDisconnectQwen4}
              messages={qwen4Messages}
              isSending={isSendingQwen4}
              chatError={qwen4ChatError}
              activeH3Mode={h3Settings.promptMode}
              activeDurationSeconds={h3Settings.durationSeconds}
              pinnedDocIds={pinnedKnowledgeIds}
              onPinnedDocIdsChange={setPinnedKnowledgeIds}
              libraryImages={libraryImages}
              isLibrarySyncing={isLibrarySyncing}
              librarySyncProgress={librarySyncProgress}
              libraryError={libraryError}
              onSyncLibraryArchive={handleSyncLibraryArchive}
              onAddUserLibraryFiles={handleAddUserLibraryFiles}
              onDeleteLibraryImage={handleDeleteLibraryImage}
              onSendMessage={handleSendQwen4Message}
              onClearChat={() => {
                setQwen4Messages([]);
                setQwen4ChatError(null);
              }}
              onLoadPromptIntoDirector={handleLoadQwen4PromptIntoDirector}
            />
          )}

          {activeTab === 'gallery' && (
            <GalleryView
              connectionMode={connectionMode}
              jobs={renderJobs}
              isSyncing={isSyncingGallery}
              onRefreshQueue={() => syncLiveComfyGallery()}
              onInterruptJob={handleInterruptJob}
              onChainNextShot={handleChainNextShot}
              onDuplicateSettings={handleDuplicateSettings}
              onSendToTroubleshooter={(job) => {
                const combined = [
                  job.errorMessage ? `ComfyUI Execution Error: ${job.errorMessage}` : '',
                  ...comfyLogs,
                ]
                  .filter(Boolean)
                  .join('\n');
                setTroubleshooterLogs(combined);
                setActiveTab('troubleshooter');
              }}
              onGoToDirector={() => setActiveTab('director')}
            />
          )}
        </main>
      </div>
    </div>
  );
}
