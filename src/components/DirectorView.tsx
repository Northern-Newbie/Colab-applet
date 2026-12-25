import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clapperboard,
  Code2,
  Database,
  Dices,
  Eraser,
  FileText,
  Film,
  Image as ImageIcon,
  Music,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  Wrench,
  Zap,
} from 'lucide-react';
import type {
  ColabTelemetry,
  ComfyLaunchOptions,
  ConnectionMode,
  H3GenerationSettings,
  H3PromptMode,
  H3SamplerName,
  H3SchedulerName,
  PostUpscaleMode,
  ReferenceAsset,
  ReferenceMediaKind,
} from '../types/studio';
import {
  H3_CAMERA_MOTIONS,
  H3_REFERENCE_LIMITS,
  buildAlignmentInstruction,
  buildComfyH3Workflow,
  buildOfficialH3Template,
  compileH3Prompt,
  compileStructuredH3Prompt,
  formatReferenceTag,
  resolveDimensions,
  snapH3Frames,
} from '../utils/h3WorkflowBuilder';
import { estimateL4RenderProfile } from '../utils/renderTelemetry';
import {
  H3_VFX_EMBEDDINGS,
  PIKA_FLEX_MANUAL_SIGMAS,
  auditH3Prompt,
  buildRef2VaRecipeTemplate,
  normalizeH3Prompt,
  type Ref2VaRecipeId,
} from '../utils/h3PromptAuditor';
import { LocalImageLibraryPanel } from './LocalImageLibraryPanel';
import {
  storedImageToFile,
  type LibraryImageView,
} from '../services/localImageLibrary';

interface DirectorViewProps {
  connectionMode: ConnectionMode;
  telemetry: ColabTelemetry | null;
  launchOptions: ComfyLaunchOptions;
  settings: H3GenerationSettings;
  onSettingsChange: (next: H3GenerationSettings) => void;
  references: ReferenceAsset[];
  onAddReference: (kind: ReferenceMediaKind, file: File) => Promise<void>;
  onRemoveReference: (id: string) => void;
  onQueueRender: () => Promise<void>;
  onDirectWithGemini: (idea: string) => Promise<void>;
  qwen4ConnectionMode: ConnectionMode;
  onDirectWithQwen4: (idea: string) => Promise<void>;
  libraryImages: LibraryImageView[];
  isLibrarySyncing: boolean;
  librarySyncProgress: { loaded: number; total: number } | null;
  libraryError: string | null;
  onSyncLibraryArchive: () => Promise<void>;
  onAddUserLibraryFiles: (files: FileList) => Promise<void>;
  onDeleteLibraryImage: (id: string) => Promise<void>;
  isSubmitting: boolean;
  isDirecting: boolean;
  directorError: string | null;
  directorNotice: string | null;
}

const PROMPT_MODES: Array<{ id: H3PromptMode; label: string; hint: string }> = [
  {
    id: 'T2VA',
    label: 'T2VA',
    hint: 'Text-to-Video+Audio: integrated_multimodal_description ([Shot 1]...) + overall_soundscape + non_diegetic_music.',
  },
  {
    id: 'I2VA',
    label: 'I2VA',
    hint: 'First Frame (<Picture 1> at 0.00s): Part 1 alignment line + integrated_multimodal_description + overall_soundscape + non_diegetic_music.',
  },
  {
    id: 'FL2VA',
    label: 'FL2VA',
    hint: 'First & Last Frame (Picture 1 at 0.00s → Picture 2 at end): continuous transition path + soundscape + non_diegetic_music.',
  },
  {
    id: 'L2VA',
    label: 'L2VA',
    hint: 'Last Frame (<Picture 1> at end): infer plausible opening and converge smoothly onto <Picture 1>.',
  },
  {
    id: 'Ref2VA',
    label: 'Ref2VA',
    hint: 'Full-Reference 6-section format: subject_definitions → summary → retention_analysis → detailed_description → overall_soundscape → non_diegetic_music.',
  },
];

export function DirectorView({
  connectionMode,
  telemetry,
  launchOptions,
  settings,
  onSettingsChange,
  references,
  onAddReference,
  onRemoveReference,
  onQueueRender,
  onDirectWithGemini,
  qwen4ConnectionMode,
  onDirectWithQwen4,
  libraryImages,
  isLibrarySyncing,
  librarySyncProgress,
  libraryError,
  onSyncLibraryArchive,
  onAddUserLibraryFiles,
  onDeleteLibraryImage,
  isSubmitting,
  isDirecting,
  directorError,
  directorNotice,
}: DirectorViewProps) {
  const [sceneIdea, setSceneIdea] = useState('');
  const [directorEngine, setDirectorEngine] = useState<'gemini' | 'qwen4'>(
    qwen4ConnectionMode !== 'disconnected' ? 'qwen4' : 'gemini'
  );
  const [showJson, setShowJson] = useState(false);
  const [showLocalLibrary, setShowLocalLibrary] = useState(false);
  const [activeShotIndex, setActiveShotIndex] = useState(0);
  const rawPromptRef = useRef<HTMLTextAreaElement | null>(null);
  const effectiveEngine =
    qwen4ConnectionMode === 'disconnected' ? 'gemini' : directorEngine;

  const dims = useMemo(
    () => resolveDimensions(settings.resolution, settings.aspectRatio),
    [settings.resolution, settings.aspectRatio]
  );

  const frameCount = useMemo(
    () => snapH3Frames(settings.durationSeconds, settings.fps),
    [settings.durationSeconds, settings.fps]
  );

  const compiledPrompt = useMemo(() => compileH3Prompt(settings), [settings]);
  const structuredPreview = useMemo(() => compileStructuredH3Prompt(settings), [settings]);
  const workflowJson = useMemo(
    () => buildComfyH3Workflow(settings, references),
    [settings, references]
  );

  const images = references.filter((r) => r.kind === 'image');
  const videos = references.filter((r) => r.kind === 'video');
  const audios = references.filter((r) => r.kind === 'audio');

  const runtimeEstimate = useMemo(
    () => estimateL4RenderProfile(settings, telemetry, launchOptions, images.length > 0),
    [settings, telemetry, launchOptions, images.length]
  );

  const promptAudit = useMemo(
    () => auditH3Prompt(compiledPrompt, settings.promptMode, settings.durationSeconds, settings.fps),
    [compiledPrompt, settings.promptMode, settings.durationSeconds, settings.fps]
  );

  const installedEmbeddings = useMemo(() => {
    const names = (telemetry?.installedModels || [])
      .filter((m) => m.startsWith('embeddings/'))
      .map((m) => m.split('/').pop() || m);
    return new Set(names);
  }, [telemetry]);

  const availableCheckpoints = useMemo(() => {
    const detected = (telemetry?.installedModels || [])
      .filter((m) => m.startsWith('diffusion_models/') || m.startsWith('checkpoints/'))
      .map((m) => m.split('/').pop() || m);
    const base = new Set<string>([
      'Minimax-h3_Singularity_x_10Eros-Max_PRISM_int8.safetensors',
      'minimax_h3_20b_fp8_pruned.safetensors',
      'minimax_h3_20b_int8_pruned.safetensors',
      ...detected,
    ]);
    return Array.from(base);
  }, [telemetry]);

  const availableLoras = useMemo(() => {
    const detected = (telemetry?.installedModels || [])
      .filter((m) => m.startsWith('loras/'))
      .map((m) => m.split('/').pop() || m);
    const base = new Set<string>([
      '',
      'pika_h3_flex_ref2va_v1_bf16.safetensors',
      'minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors',
      ...detected,
    ]);
    return Array.from(base);
  }, [telemetry]);

  const availableTextEncoders = useMemo(() => {
    const detected = (telemetry?.installedModels || [])
      .filter((m) => m.startsWith('text_encoders/'))
      .map((m) => m.split('/').pop() || m);
    const base = new Set<string>([
      'qwen3vl_32b_minimax_h3_int8_convrot.safetensors',
      ...detected,
    ]);
    if (settings.textEncoder?.trim()) {
      base.add(settings.textEncoder.trim());
    }
    return Array.from(base);
  }, [telemetry, settings.textEncoder]);

  const fbCacheInstalled = Boolean(
    telemetry?.fbCacheInstalled || telemetry?.installedNodes?.includes('Comfy-WaveSpeed')
  );
  const audioNormInstalled = Boolean(
    telemetry?.audioNormalizerInstalled ||
      telemetry?.installedNodes?.includes('ComfyUI-H3StudioPost')
  );

  const insertIntoRawPrompt = (snippet: string) => {
    const textarea = rawPromptRef.current;
    const current = settings.rawPrompt;
    if (textarea && typeof textarea.selectionStart === 'number') {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd ?? start;
      const before = current.slice(0, start);
      const after = current.slice(end);
      const needsLeadSpace =
        before.length > 0 && !/\s$/.test(before) && !/^\s/.test(snippet);
      const needsTrailSpace =
        after.length > 0 && !/^\s/.test(after) && !/\s$/.test(snippet);
      const padded = `${needsLeadSpace ? ' ' : ''}${snippet}${needsTrailSpace ? ' ' : ''}`;
      const next = `${before}${padded}${after}`;
      onSettingsChange({ ...settings, useRawPrompt: true, rawPrompt: next });
      window.requestAnimationFrame(() => {
        textarea.focus();
        const cursor = start + padded.length;
        textarea.setSelectionRange(cursor, cursor);
      });
      return;
    }
    const separator = current.endsWith(' ') || current.endsWith('\n') || !current ? '' : ' ';
    onSettingsChange({
      ...settings,
      useRawPrompt: true,
      rawPrompt: `${current}${separator}${snippet}`,
    });
  };

  const handleInsertTag = (tag: string, target: 'shot' | 'audio') => {
    if (settings.useRawPrompt) {
      insertIntoRawPrompt(tag);
      return;
    }
    if (target === 'audio') {
      onSettingsChange({
        ...settings,
        audioPrompt: settings.audioPrompt ? `${settings.audioPrompt} ${tag}` : tag,
      });
      return;
    }
    const idx = Math.min(activeShotIndex, Math.max(0, settings.shots.length - 1));
    const nextShots = settings.shots.map((shot, i) =>
      i === idx
        ? { ...shot, description: shot.description ? `${shot.description} ${tag}` : tag }
        : shot
    );
    onSettingsChange({ ...settings, shots: nextShots });
  };

  const handleSelectMode = (mode: H3PromptMode) => {
    const nextUseFirst = mode === 'I2VA' || mode === 'FL2VA';
    const nextUseLast = mode === 'FL2VA' || mode === 'L2VA';
    onSettingsChange({
      ...settings,
      promptMode: mode,
      useFirstFrame: nextUseFirst,
      useLastFrame: nextUseLast,
    });
  };

  const handleLoadOfficialTemplate = () => {
    const template = buildOfficialH3Template(settings.promptMode, settings.durationSeconds, references);
    onSettingsChange({
      ...settings,
      useRawPrompt: true,
      rawPrompt: template,
    });
  };

  const handleLoadRef2VaRecipe = (recipe: Ref2VaRecipeId) => {
    const template = buildRef2VaRecipeTemplate(recipe, settings.durationSeconds, references);
    onSettingsChange({
      ...settings,
      promptMode: 'Ref2VA',
      useRawPrompt: true,
      rawPrompt: template,
    });
  };

  const handleAutoFixPrompt = () => {
    const source = settings.useRawPrompt ? settings.rawPrompt : structuredPreview;
    const fixed = normalizeH3Prompt(source, settings.promptMode);
    onSettingsChange({
      ...settings,
      useRawPrompt: true,
      rawPrompt: fixed,
    });
  };

  const handleAddShot = () => {
    const nextNum = settings.shots.length + 1;
    const defaultSec = Math.min(
      Math.max(1, settings.durationSeconds - 1),
      Math.round((settings.durationSeconds * (nextNum - 1)) / (nextNum))
    );
    const nextShots = [
      ...settings.shots,
      {
        id: `shot-${Date.now()}`,
        label: `[Shot ${nextNum}]`,
        cutTime: `00:${defaultSec.toFixed(3).padStart(6, '0')}`,
        description: 'the camera cuts to a close-up of...',
        cameraMove: 'The camera holds a static shot.',
      },
    ];
    onSettingsChange({ ...settings, shots: nextShots });
    setActiveShotIndex(nextShots.length - 1);
  };

  const handleRemoveShot = (id: string) => {
    if (settings.shots.length <= 1) return;
    const filtered = settings.shots
      .filter((s) => s.id !== id)
      .map((s, idx) => ({
        ...s,
        label: `[Shot ${idx + 1}]`,
        cutTime: idx === 0 ? '' : s.cutTime || `00:${(idx * 2).toFixed(3).padStart(6, '0')}`,
      }));
    onSettingsChange({ ...settings, shots: filtered });
    setActiveShotIndex((prev) => Math.max(0, Math.min(prev, filtered.length - 1)));
  };

  const handleFilePick = async (kind: ReferenceMediaKind, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await onAddReference(kind, file);
  };

  const handleRunGeminiDirector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sceneIdea.trim()) return;
    if (effectiveEngine === 'qwen4') {
      await onDirectWithQwen4(sceneIdea);
      return;
    }
    await onDirectWithGemini(sceneIdea);
  };

  const activeModeMeta = PROMPT_MODES.find((m) => m.id === settings.promptMode) || PROMPT_MODES[0];
  const activeWordCount = compiledPrompt ? compiledPrompt.split(/\s+/).filter(Boolean).length : 0;
  const alignmentPreview = buildAlignmentInstruction(
    settings.promptMode,
    Math.max(1, settings.shots.filter((s) => s.description.trim()).length),
    settings.durationSeconds
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            MiniMax H3 · {settings.promptMode} · {dims.width}×{dims.height}
            {settings.postUpscale !== 'none' ? ' → 1080p' : ''} · {settings.durationSeconds}s ({frameCount} frames) @ {settings.fps} fps · 32 kHz Audio
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Ref2VA Multi-Shot Director
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowJson((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            {showJson ? 'Hide Workflow JSON' : 'Inspect Workflow JSON'}
          </button>

          <button
            type="button"
            onClick={onQueueRender}
            disabled={isSubmitting || connectionMode === 'disconnected' || !compiledPrompt}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {isSubmitting
              ? 'Queuing on Colab...'
              : settings.batchSeedCount > 1
              ? `Queue ${settings.batchSeedCount} H3 Renders`
              : 'Queue H3 Render'}
          </button>
        </div>
      </div>

      {directorError && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
          {directorError}
        </div>
      )}

      {directorNotice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
          {directorNotice}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left 8 Cols: Reference Bank + Direct H3 Prompt Editor + Gemini Rewriter */}
        <div className="xl:col-span-8 space-y-6">
          {/* Multimodal Reference Bank */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Multimodal Reference Bank
                </h2>
                <p className="text-xs text-slate-500">
                  Images {images.length}/{H3_REFERENCE_LIMITS.image} · Videos {videos.length}/{H3_REFERENCE_LIMITS.video} · Audio {audios.length}/{H3_REFERENCE_LIMITS.audio}. Click any reference tag to insert it at your prompt cursor.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowLocalLibrary((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showLocalLibrary
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'text-blue-700 bg-blue-50 hover:bg-blue-100 border-blue-200/80'
                  }`}
                >
                  <Database className="w-3.5 h-3.5" />
                  Local Library ({libraryImages.length})
                </button>

                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                  <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                  Add Image
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    disabled={images.length >= H3_REFERENCE_LIMITS.image}
                    onChange={(e) => handleFilePick('image', e)}
                  />
                </label>

                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                  <Film className="w-3.5 h-3.5 text-slate-500" />
                  Add Video
                  <input
                    type="file"
                    accept="video/*"
                    className="sr-only"
                    disabled={videos.length >= H3_REFERENCE_LIMITS.video}
                    onChange={(e) => handleFilePick('video', e)}
                  />
                </label>

                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                  <Music className="w-3.5 h-3.5 text-slate-500" />
                  Add Audio
                  <input
                    type="file"
                    accept="audio/*"
                    className="sr-only"
                    disabled={audios.length >= H3_REFERENCE_LIMITS.audio}
                    onChange={(e) => handleFilePick('audio', e)}
                  />
                </label>
              </div>
            </div>

            {showLocalLibrary && (
              <LocalImageLibraryPanel
                images={libraryImages}
                isSyncing={isLibrarySyncing}
                syncProgress={librarySyncProgress}
                libraryError={libraryError}
                actionLabel={`Attach <Picture ${images.length + 1}>`}
                onSelectImage={async (img) => {
                  const file = storedImageToFile(img);
                  await onAddReference('image', file);
                }}
                onSyncArchive={onSyncLibraryArchive}
                onAddUserFiles={onAddUserLibraryFiles}
                onDeleteImage={onDeleteLibraryImage}
              />
            )}

            {references.length === 0 ? (
              <div className="p-5 border border-dashed border-slate-200 rounded-lg text-center text-xs text-slate-500 space-y-1">
                <Upload className="w-5 h-5 text-slate-400 mx-auto" />
                <p>No reference assets attached yet. Use T2VA for pure text-to-video+audio, or upload images/videos/audio for I2VA, FL2VA, L2VA, or Ref2VA.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {references.map((asset) => {
                  const tag = formatReferenceTag(asset.kind, asset.slotIndex);
                  return (
                    <div
                      key={asset.id}
                      className="flex items-center justify-between gap-3 p-2.5 border border-slate-200 rounded-lg bg-slate-50/70"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {asset.kind === 'image' && asset.previewUrl ? (
                          <img
                            src={asset.previewUrl}
                            alt={asset.name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded bg-slate-200/70 flex items-center justify-center text-slate-600 shrink-0">
                            {asset.kind === 'video' ? (
                              <Film className="w-4 h-4" />
                            ) : asset.kind === 'audio' ? (
                              <Music className="w-4 h-4" />
                            ) : (
                              <ImageIcon className="w-4 h-4" />
                            )}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleInsertTag(tag, asset.kind === 'audio' ? 'audio' : 'shot')}
                              className="text-xs font-mono font-semibold text-blue-700 hover:underline cursor-pointer"
                              title={`Insert ${tag} into prompt`}
                            >
                              {tag}
                            </button>
                            {asset.uploadedFilename && (
                              <CheckCircle2
                                className="w-3 h-3 text-emerald-600 shrink-0"
                                aria-label="Uploaded to ComfyUI"
                              />
                            )}
                          </div>
                          <p className="text-xs text-slate-600 truncate" title={asset.uploadedFilename || asset.name}>
                            {asset.name}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveReference(asset.id)}
                        aria-label={`Remove ${asset.name}`}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Official MiniMax H3 Prompt Window & Structured Builder */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            {/* Top Bar: Task Mode + Editor Mode Switch */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-900">H3 Mode:</span>
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="MiniMax H3 Task Mode">
                  {PROMPT_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleSelectMode(m.id)}
                      className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        settings.promptMode === m.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="tablist" aria-label="Prompt editor mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={settings.useRawPrompt}
                  onClick={() => onSettingsChange({ ...settings, useRawPrompt: true })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    settings.useRawPrompt
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Direct H3 Prompt
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={!settings.useRawPrompt}
                  onClick={() => onSettingsChange({ ...settings, useRawPrompt: false })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    !settings.useRawPrompt
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Clapperboard className="w-3.5 h-3.5" />
                  Structured Builder
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">{activeModeMeta.hint}</p>
              {settings.promptMode === 'Ref2VA' && (
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Ref2VA workflow recipes">
                  <span className="text-[11px] font-medium text-slate-500">Recipes:</span>
                  {(
                    [
                      { id: 'character_sheet', label: 'Character Sheet' },
                      { id: 'motion_transfer', label: 'Motion Transfer' },
                      { id: 'character_swap', label: 'Character Swap' },
                    ] as const
                  ).map((recipe) => (
                    <button
                      key={recipe.id}
                      type="button"
                      onClick={() => handleLoadRef2VaRecipe(recipe.id)}
                      className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {recipe.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* DIRECT PROMPT EDITOR (Paste / Drop / Edit Verbatim H3 Prompt) */}
            {settings.useRawPrompt ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleLoadOfficialTemplate}
                      className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Load {settings.promptMode} Template
                    </button>
                    <button
                      type="button"
                      onClick={() => insertIntoRawPrompt('\n[Shot 2] At 00:03.000, the camera cuts to ')}
                      className="px-2 py-1 text-xs font-mono text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      +[Shot N]
                    </button>
                    <button
                      type="button"
                      onClick={() => insertIntoRawPrompt('<d>[English] </d>')}
                      className="px-2 py-1 text-xs font-mono text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      +&lt;d&gt;
                    </button>
                    {settings.promptMode === 'Ref2VA' && (
                      <button
                        type="button"
                        onClick={() => insertIntoRawPrompt('<Subject 1>')}
                        className="px-2 py-1 text-xs font-mono text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                      >
                        +&lt;Subject 1&gt;
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSettingsChange({ ...settings, rawPrompt: '' })}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-500 hover:text-red-600 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Eraser className="w-3 h-3" />
                      Clear
                    </button>
                  </div>

                  <span className="text-xs font-mono tabular-nums text-slate-400">
                    {activeWordCount} words · sent verbatim to ComfyUI
                  </span>
                </div>

                <div>
                  <label htmlFor="h3-direct-prompt" className="sr-only">
                    Direct MiniMax H3 Prompt
                  </label>
                  <textarea
                    ref={rawPromptRef}
                    id="h3-direct-prompt"
                    rows={15}
                    value={settings.rawPrompt}
                    onChange={(e) =>
                      onSettingsChange({
                        ...settings,
                        useRawPrompt: true,
                        rawPrompt: e.target.value,
                      })
                    }
                    placeholder={`Paste or write your official MiniMax H3 ${settings.promptMode} prompt directly here...\n\nExample (${settings.promptMode === 'Ref2VA' ? 'Ref2VA' : 'T2VA'}):\n${settings.promptMode === 'Ref2VA' ? 'subject_definitions:\n<Subject 1> is ...\n\nsummary:\n[reference generation] ...\n\nretention_analysis:\n<Subject 1> (appears in [Shot 1]): fully_preserved - ...\n\ndetailed_description:\n...\n[Shot 1] ...\n\noverall_soundscape:\n...\n\nnon_diegetic_music:\nN/A' : 'integrated_multimodal_description: [Shot 1] Live-action, ...\n\noverall_soundscape: ...\n\nnon_diegetic_music: N/A'}`}
                    className="w-full p-3.5 text-[13px] font-mono leading-relaxed bg-slate-50/60 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:bg-white"
                  />
                </div>
              </div>
            ) : (
              /* STRUCTURED OFFICIAL H3 BUILDER */
              <div className="space-y-4">
                {alignmentPreview && (
                  <div className="p-3 bg-blue-50/70 border border-blue-200/80 rounded-lg">
                    <p className="text-[11px] font-semibold text-blue-800 uppercase tracking-wide mb-1">
                      Part 1 · Auto-Generated {settings.promptMode} Alignment Line
                    </p>
                    <p className="text-xs font-mono text-blue-950">{alignmentPreview}</p>
                  </div>
                )}

                {settings.promptMode === 'Ref2VA' && (
                  <div className="space-y-3 p-4 bg-slate-50/70 border border-slate-200 rounded-lg">
                    <div>
                      <label htmlFor="h3-subject-defs" className="block text-xs font-mono font-semibold text-slate-800 mb-1">
                        subject_definitions:
                      </label>
                      <textarea
                        id="h3-subject-defs"
                        rows={3}
                        value={settings.subjectDefinitions}
                        onChange={(e) =>
                          onSettingsChange({ ...settings, subjectDefinitions: e.target.value })
                        }
                        placeholder="<Subject 1> is the woman in <Picture 1>...&#10;<Audio 1> is the voice-timbre reference for <Subject 1> (S1)."
                        className="w-full p-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
                      />
                    </div>
                    <div>
                      <label htmlFor="h3-ref-summary" className="block text-xs font-mono font-semibold text-slate-800 mb-1">
                        summary:
                      </label>
                      <textarea
                        id="h3-ref-summary"
                        rows={2}
                        value={settings.refSummary}
                        onChange={(e) =>
                          onSettingsChange({ ...settings, refSummary: e.target.value })
                        }
                        placeholder="[reference generation + audio reference] The target video shows <Subject 1>..."
                        className="w-full p-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
                      />
                    </div>
                    <div>
                      <label htmlFor="h3-retention" className="block text-xs font-mono font-semibold text-slate-800 mb-1">
                        retention_analysis:
                      </label>
                      <textarea
                        id="h3-retention"
                        rows={3}
                        value={settings.retentionAnalysis}
                        onChange={(e) =>
                          onSettingsChange({ ...settings, retentionAnalysis: e.target.value })
                        }
                        placeholder="<Subject 1> (appears in [Shot 1], [Shot 2]): fully_preserved - ...&#10;<Audio 1>: reference - ..."
                        className="w-full p-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="overall-style" className="block text-xs font-medium text-slate-700 mb-1">
                    {settings.promptMode === 'Ref2VA'
                      ? 'Style Opening (1–2 sentences before [Shot 1])'
                      : 'Visual Style Prefix (opening of [Shot 1])'}
                  </label>
                  <input
                    id="overall-style"
                    type="text"
                    value={settings.overallStyle}
                    onChange={(e) => onSettingsChange({ ...settings, overallStyle: e.target.value })}
                    className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600"
                  />
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-semibold text-slate-800">
                      {settings.promptMode === 'Ref2VA'
                        ? 'detailed_description ([Shot 1]..[Shot N]):'
                        : 'integrated_multimodal_description ([Shot 1]..[Shot N]):'}
                    </span>
                    <button
                      type="button"
                      onClick={handleAddShot}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add [Shot {settings.shots.length + 1}]
                    </button>
                  </div>

                  {settings.shots.map((shot, idx) => (
                    <div
                      key={shot.id}
                      onFocus={() => setActiveShotIndex(idx)}
                      className={`p-3.5 rounded-lg border transition-colors space-y-2.5 ${
                        activeShotIndex === idx
                          ? 'border-blue-300 bg-blue-50/20'
                          : 'border-slate-200 bg-slate-50/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-semibold text-slate-900">
                            [Shot {idx + 1}]
                          </span>
                          {idx > 0 && (
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs text-slate-500">At</span>
                              <input
                                type="text"
                                aria-label={`Shot ${idx + 1} cut timestamp`}
                                value={shot.cutTime}
                                onChange={(e) => {
                                  const next = settings.shots.map((s) =>
                                    s.id === shot.id ? { ...s, cutTime: e.target.value } : s
                                  );
                                  onSettingsChange({ ...settings, shots: next });
                                }}
                                placeholder="00:03.000"
                                className="w-24 h-7 px-2 text-xs font-mono bg-white border border-slate-200 rounded text-slate-900"
                              />
                            </div>
                          )}
                        </div>
                        {settings.shots.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveShot(shot.id)}
                            aria-label={`Delete Shot ${idx + 1}`}
                            className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <textarea
                        rows={3}
                        aria-label={`Shot ${idx + 1} description`}
                        value={shot.description}
                        onChange={(e) => {
                          const next = settings.shots.map((s) =>
                            s.id === shot.id ? { ...s, description: e.target.value } : s
                          );
                          onSettingsChange({ ...settings, shots: next });
                        }}
                        placeholder="Describe framing, subject, actions, (S1) speaker dialogue <d>[English] ...</d>, and <Picture N> / <Subject N>..."
                        className="w-full p-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          aria-label={`Shot ${idx + 1} camera motion preset`}
                          value={
                            (H3_CAMERA_MOTIONS as readonly string[]).includes(shot.cameraMove)
                              ? shot.cameraMove
                              : ''
                          }
                          onChange={(e) => {
                            if (!e.target.value) return;
                            const next = settings.shots.map((s) =>
                              s.id === shot.id ? { ...s, cameraMove: e.target.value } : s
                            );
                            onSettingsChange({ ...settings, shots: next });
                          }}
                          className="h-8 px-2 text-xs bg-white border border-slate-200 rounded-md text-slate-700"
                        >
                          <option value="">Official H3 Camera Motion Presets...</option>
                          {H3_CAMERA_MOTIONS.map((motion) => (
                            <option key={motion} value={motion}>
                              {motion}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          aria-label={`Shot ${idx + 1} custom camera motion`}
                          value={shot.cameraMove}
                          onChange={(e) => {
                            const next = settings.shots.map((s) =>
                              s.id === shot.id ? { ...s, cameraMove: e.target.value } : s
                            );
                            onSettingsChange({ ...settings, shots: next });
                          }}
                          placeholder="Natural English camera movement..."
                          className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="h3-soundscape" className="block text-xs font-mono font-semibold text-slate-800 mb-1">
                      overall_soundscape:
                    </label>
                    <textarea
                      id="h3-soundscape"
                      rows={3}
                      value={settings.audioPrompt}
                      onChange={(e) => onSettingsChange({ ...settings, audioPrompt: e.target.value })}
                      placeholder="1-4 English sentences summarizing ambience & physical action sounds (no dialogue here; or N/A)."
                      className="w-full p-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="h3-non-diegetic-music" className="block text-xs font-mono font-semibold text-slate-800 mb-1">
                      non_diegetic_music:
                    </label>
                    <textarea
                      id="h3-non-diegetic-music"
                      rows={3}
                      value={settings.nonDiegeticMusic}
                      onChange={(e) =>
                        onSettingsChange({ ...settings, nonDiegeticMusic: e.target.value })
                      }
                      placeholder="Instrumentation, tempo, rhythm, dynamics of audience-only score (or N/A)."
                      className="w-full p-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500">
                      Compiled Official {settings.promptMode} Prompt
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onSettingsChange({
                          ...settings,
                          useRawPrompt: true,
                          rawPrompt: structuredPreview,
                        })
                      }
                      className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 rounded-md transition-colors cursor-pointer"
                    >
                      Edit in Direct Prompt
                    </button>
                  </div>
                  <pre className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-700 whitespace-pre-wrap max-h-60 overflow-y-auto">
                    {structuredPreview}
                  </pre>
                </div>
              </div>
            )}

            {/* Pre-Queue Prompt Spec Auditor & 1-Click Auto-Fix */}
            <div
              data-testid="prompt-audit-bar"
              className={`rounded-lg border px-3.5 py-2.5 text-xs space-y-1.5 ${
                !promptAudit.valid
                  ? 'bg-red-50/70 border-red-200 text-red-900'
                  : promptAudit.warnings.length > 0
                  ? 'bg-amber-50/70 border-amber-200 text-amber-900'
                  : 'bg-emerald-50/60 border-emerald-200/80 text-emerald-900'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-medium">
                  {promptAudit.valid && promptAudit.warnings.length === 0 ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span>
                        Prompt Spec OK · {settings.promptMode} ({frameCount}f / {(frameCount / settings.fps).toFixed(2)}s)
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 ${
                          !promptAudit.valid ? 'text-red-700' : 'text-amber-700'
                        }`}
                      />
                      <span>
                        {!promptAudit.valid
                          ? `${promptAudit.issues.length} Prompt Issue${promptAudit.issues.length > 1 ? 's' : ''} Detected`
                          : `${promptAudit.warnings.length} Spec Tip${promptAudit.warnings.length > 1 ? 's' : ''}`}
                      </span>
                    </>
                  )}
                </div>

                {promptAudit.fixable && (
                  <button
                    type="button"
                    onClick={handleAutoFixPrompt}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Wrench className="w-3 h-3" />
                    Auto-Fix Prompt
                  </button>
                )}
              </div>

              {(promptAudit.issues.length > 0 || promptAudit.warnings.length > 0) && (
                <ul className="space-y-0.5 pl-5 list-disc text-[11px] leading-snug">
                  {promptAudit.issues.slice(0, 4).map((msg, i) => (
                    <li key={`iss-${i}`}>{msg}</li>
                  ))}
                  {promptAudit.warnings.slice(0, 2).map((msg, i) => (
                    <li key={`warn-${i}`}>{msg}</li>
                  ))}
                </ul>
              )}
            </div>

            {/* Official Zero-VRAM VFX / Style Embeddings Strip */}
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-800">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  <span>Zero-VRAM VFX Embeddings</span>
                  <span className="text-[11px] font-normal text-slate-500">
                    ({installedEmbeddings.size}/10 installed)
                  </span>
                </div>
                <span className="text-[11px] text-slate-500">
                  Click to insert <span className="font-mono text-slate-700">embedding:minimaxh3_...</span>
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {H3_VFX_EMBEDDINGS.map((emb) => {
                  const isInstalled = installedEmbeddings.has(emb.filename);
                  return (
                    <button
                      key={emb.id}
                      type="button"
                      title={`${emb.token} — ${emb.hint}`}
                      onClick={() => handleInsertTag(emb.token, 'shot')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 border border-slate-200 hover:border-blue-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          isInstalled ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                        aria-hidden="true"
                      />
                      {emb.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Official H3 Prompt Rewriter (Gemini or Connected Qwen 4 A100 Vision + Thinking) */}
          <form onSubmit={handleRunGeminiDirector} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="gemini-scene-idea" className="text-sm font-semibold text-slate-900">
                Rewrite Idea into Official {settings.promptMode} Prompt
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {qwen4ConnectionMode !== 'disconnected' ? (
                  <div
                    className="inline-flex p-0.5 bg-slate-100 rounded-lg"
                    role="group"
                    aria-label="Prompt rewriter model"
                  >
                    <button
                      type="button"
                      onClick={() => setDirectorEngine('qwen4')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        effectiveEngine === 'qwen4'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Qwen 4 (Vision+Think)
                    </button>
                    <button
                      type="button"
                      onClick={() => setDirectorEngine('gemini')}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        effectiveEngine === 'gemini'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Gemini
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-500">
                    Gemini · ({settings.promptMode === 'Ref2VA' ? 'ref-en' : 'base-en'}, {settings.durationSeconds.toFixed(2)}s)
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="gemini-scene-idea"
                type="text"
                value={sceneIdea}
                onChange={(e) => setSceneIdea(e.target.value)}
                placeholder={
                  effectiveEngine === 'qwen4'
                    ? `Describe your scene — Qwen 4 Vision inspects ${images.length} attached image(s) and writes ${settings.promptMode}...`
                    : `Describe your scene or paste rough notes to format as ${settings.promptMode}...`
                }
                className="flex-1 h-10 px-3 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-blue-600"
              />
              <button
                type="submit"
                disabled={isDirecting || !sceneIdea.trim()}
                className="inline-flex items-center justify-center gap-2 px-4 h-10 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                {isDirecting
                  ? effectiveEngine === 'qwen4'
                    ? `Qwen 4 Thinking...`
                    : `Formatting ${settings.promptMode}...`
                  : effectiveEngine === 'qwen4'
                    ? `Rewrite with Qwen 4`
                    : `Rewrite to ${settings.promptMode}`}
              </button>
            </div>
          </form>
        </div>

        {/* Right 4 Cols: Generation Parameters */}
        <aside className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Sampling &amp; Model Parameters
            </h2>

            {/* Calibrated Pre-Queue L4 Runtime & VRAM Estimator */}
            <div
              className={`p-3 rounded-lg border space-y-1.5 ${
                runtimeEstimate.vramRisk === 'high'
                  ? 'bg-red-50/70 border-red-200'
                  : runtimeEstimate.vramRisk === 'moderate'
                  ? 'bg-amber-50/70 border-amber-200'
                  : 'bg-slate-50 border-slate-200/80'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-600">
                  Est. Runtime{settings.batchSeedCount > 1 ? ` (${settings.batchSeedCount} takes)` : ''}
                </span>
                <span
                  className={`text-[11px] font-semibold ${
                    runtimeEstimate.vramRisk === 'high'
                      ? 'text-red-700'
                      : runtimeEstimate.vramRisk === 'moderate'
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {runtimeEstimate.riskLabel}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                <span className="text-base font-semibold text-slate-900">
                  {runtimeEstimate.formattedBatch}
                </span>
                <span className="text-[11px] text-slate-600">
                  ~{runtimeEstimate.secPerIter} s/it
                  {settings.batchSeedCount > 1 ? ` · ${runtimeEstimate.formattedSingle}/take` : ''}
                </span>
              </div>
              {runtimeEstimate.tip && (
                <p className="text-[11px] leading-snug text-slate-600">
                  {runtimeEstimate.tip}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="h3-resolution" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Resolution
                </label>
                <select
                  id="h3-resolution"
                  value={settings.resolution}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      resolution: e.target.value as H3GenerationSettings['resolution'],
                    })
                  }
                  className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value="480p">480p (Fast Draft)</option>
                  <option value="720p">720p (Balanced L4)</option>
                  <option value="768p">768p (Native H3)</option>
                </select>
              </div>

              <div>
                <label htmlFor="h3-aspect" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Aspect Ratio
                </label>
                <select
                  id="h3-aspect"
                  value={settings.aspectRatio}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      aspectRatio: e.target.value as H3GenerationSettings['aspectRatio'],
                    })
                  }
                  className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value="16:9">16:9 Landscape</option>
                  <option value="9:16">9:16 Vertical</option>
                  <option value="1:1">1:1 Square</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="h3-duration" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Duration (s)
                </label>
                <select
                  id="h3-duration"
                  value={settings.durationSeconds}
                  onChange={(e) =>
                    onSettingsChange({ ...settings, durationSeconds: Number(e.target.value) })
                  }
                  className="w-full h-9 px-2 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value={4}>4s</option>
                  <option value={5}>5s</option>
                  <option value={6}>6s</option>
                  <option value={8}>8s</option>
                  <option value={10}>10s</option>
                  <option value={12}>12s</option>
                  <option value={15}>15s</option>
                </select>
              </div>

              <div>
                <label htmlFor="h3-steps" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Steps
                </label>
                <input
                  id="h3-steps"
                  type="number"
                  min={2}
                  max={50}
                  value={settings.steps}
                  onChange={(e) =>
                    onSettingsChange({ ...settings, steps: Math.max(2, Number(e.target.value) || 8) })
                  }
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="h3-cfg" className="block text-xs font-medium text-slate-700 mb-1.5">
                  CFG
                </label>
                <input
                  id="h3-cfg"
                  type="number"
                  step={0.5}
                  min={1}
                  max={12}
                  value={settings.cfg}
                  onChange={(e) =>
                    onSettingsChange({ ...settings, cfg: Number(e.target.value) || 1.0 })
                  }
                  className="w-full h-9 px-2.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900"
                />
              </div>
            </div>

            <div>
              <label htmlFor="h3-seed" className="block text-xs font-medium text-slate-700 mb-1.5">
                Seed
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="h3-seed"
                  type="number"
                  value={settings.seed}
                  onChange={(e) =>
                    onSettingsChange({ ...settings, seed: Number(e.target.value) || 0 })
                  }
                  className="flex-1 h-9 px-3 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-lg text-slate-900"
                />
                <button
                  type="button"
                  onClick={() =>
                    onSettingsChange({
                      ...settings,
                      seed: Math.floor(Math.random() * 999999999),
                    })
                  }
                  aria-label="Randomize seed"
                  className="h-9 px-2.5 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg text-slate-600 cursor-pointer"
                >
                  <Dices className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div>
                <label htmlFor="h3-checkpoint" className="block text-xs font-medium text-slate-700 mb-1.5">
                  MiniMax H3 DiT Checkpoint
                </label>
                <select
                  id="h3-checkpoint"
                  value={settings.checkpoint}
                  onChange={(e) => onSettingsChange({ ...settings, checkpoint: e.target.value })}
                  className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  {availableCheckpoints.map((ckpt) => (
                    <option key={ckpt} value={ckpt}>
                      {ckpt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="h3-text-encoder" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Qwen3-VL Text Encoder
                </label>
                <select
                  id="h3-text-encoder"
                  value={settings.textEncoder}
                  onChange={(e) => onSettingsChange({ ...settings, textEncoder: e.target.value })}
                  className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  {availableTextEncoders.map((enc) => (
                    <option key={enc} value={enc}>
                      {enc}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  Link a lighter FP8/GGUF Qwen3-VL in Drive Scanner to avoid 53 GB RAM paging.
                </p>
              </div>

              <div>
                <label htmlFor="h3-lora" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Speed / Style LoRA
                </label>
                <select
                  id="h3-lora"
                  value={settings.loraName}
                  onChange={(e) => onSettingsChange({ ...settings, loraName: e.target.value })}
                  className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  {availableLoras.map((lora) => (
                    <option key={lora || 'none'} value={lora}>
                      {lora || 'None (Base Diffusion)'}
                    </option>
                  ))}
                </select>
              </div>

              {/* Sampler, Scheduler & FlowMatch Shift */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="h3-sampler" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Sampler
                  </label>
                  <select
                    id="h3-sampler"
                    value={settings.samplerName}
                    onChange={(e) =>
                      onSettingsChange({
                        ...settings,
                        samplerName: e.target.value as H3SamplerName,
                      })
                    }
                    className="w-full h-9 px-2 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
                  >
                    <option value="euler">euler</option>
                    <option value="res_multistep">res_multistep</option>
                    <option value="uni_pc">uni_pc</option>
                    <option value="dpmpp_2m">dpmpp_2m</option>
                    <option value="lcm">lcm (Pika)</option>
                    <option value="heun">heun (2-eval)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="h3-scheduler" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Scheduler
                  </label>
                  <select
                    id="h3-scheduler"
                    value={settings.schedulerName}
                    onChange={(e) =>
                      onSettingsChange({
                        ...settings,
                        schedulerName: e.target.value as H3SchedulerName,
                      })
                    }
                    className="w-full h-9 px-2 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
                  >
                    <option value="beta">beta (Default)</option>
                    <option value="simple">simple</option>
                    <option value="sgm_uniform">sgm_uniform</option>
                    <option value="normal">normal</option>
                    <option value="ddim_uniform">ddim_uniform</option>
                    <option value="manual">Manual Sigmas</option>
                  </select>
                </div>
              </div>

              {settings.schedulerName === 'manual' && (
                <div>
                  <label htmlFor="h3-manual-sigmas" className="block text-xs font-medium text-slate-700 mb-1">
                    Manual Sigma Schedule
                  </label>
                  <input
                    id="h3-manual-sigmas"
                    type="text"
                    value={settings.manualSigmas}
                    onChange={(e) => onSettingsChange({ ...settings, manualSigmas: e.target.value })}
                    placeholder="1.0, 0.97, 0.92, 0.8, 0.57, 0.33, 0.0"
                    className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
                  />
                </div>
              )}

              <div>
                <label htmlFor="h3-flow-shift" className="block text-xs font-medium text-slate-700 mb-1.5">
                  FlowMatch Shift (ModelSamplingSD3)
                </label>
                <select
                  id="h3-flow-shift"
                  value={settings.flowMatchShift}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      flowMatchShift: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value={0}>Auto (Model Default)</option>
                  <option value={3}>3.0 — Subtle Motion Clarity</option>
                  <option value={5}>5.0 — Crisp Motion &amp; Contrast (Recommended)</option>
                  <option value={7}>7.0 — High Motion / Low-Step Sharpness</option>
                  <option value={9}>9.0 — Aggressive 4-Step Detail</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Reference Fidelity Strategy
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['match', 'max'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onSettingsChange({ ...settings, fidelityStrategy: mode })}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        settings.fidelityStrategy === mode
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {mode === 'match' ? 'Match (Faster)' : 'Max (2048px Ref)'}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Match keeps 480p/720p fast; Max (2048px) is 4×–6× slower.
                </p>
              </div>
            </div>

            {/* L4 Throughput & Acceleration */}
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-900">
                  L4 Throughput &amp; Quality Presets
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const hasTurbo = availableLoras.includes(
                        'minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors'
                      );
                      onSettingsChange({
                        ...settings,
                        resolution: '480p',
                        steps: 4,
                        cfg: 1.0,
                        samplerName: 'res_multistep',
                        schedulerName: 'beta',
                        flowMatchShift: 5,
                        fbCacheThreshold: fbCacheInstalled ? 0.12 : 0,
                        fidelityStrategy: 'match',
                        lowVramAttentionChunks: 0,
                        useChunkFeedForward: true,
                        postUpscale: 'lanczos_sharpen_1080p',
                        loraName: hasTurbo
                          ? 'minimax_h3_ref2v_turbo_4step_v0.1_comfyui_bf16.safetensors'
                          : settings.loraName,
                        loraStrength: 1.0,
                      });
                    }}
                    className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Zap className="w-3 h-3 shrink-0" />
                    4-Step Turbo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSettingsChange({
                        ...settings,
                        resolution: '480p',
                        steps: 6,
                        cfg: 1.0,
                        samplerName: 'lcm',
                        schedulerName: 'manual',
                        manualSigmas: PIKA_FLEX_MANUAL_SIGMAS,
                        flowMatchShift: 0,
                        fbCacheThreshold: 0,
                        fidelityStrategy: 'match',
                        lowVramAttentionChunks: 0,
                        useChunkFeedForward: true,
                        postUpscale: 'lanczos_sharpen_1080p',
                        loraName: 'pika_h3_flex_ref2va_v1_bf16.safetensors',
                        loraStrength: 1.0,
                      });
                    }}
                    className="inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-800 bg-slate-100 hover:bg-slate-200/80 border border-slate-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 shrink-0 text-blue-600" />
                    Pika Flex 6-Step
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="h3-fbcache" className="block text-xs font-medium text-slate-700 mb-1.5">
                  First-Block Residual Cache (FBCache)
                </label>
                <select
                  id="h3-fbcache"
                  value={settings.fbCacheThreshold}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      fbCacheThreshold: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value={0}>Off (Full DiT Every Step)</option>
                  <option value={0.06}>0.06 — Subtle (~1.3× faster, highest fidelity)</option>
                  <option value={0.12}>0.12 — Balanced (~1.6× faster, recommended)</option>
                  <option value={0.2}>0.20 — Aggressive (~1.9× faster draft)</option>
                </select>
                {settings.fbCacheThreshold > 0 && !fbCacheInstalled && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    Click Install FBCache (Comfy-WaveSpeed) in Setup &amp; Runtime and restart ComfyUI first.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="h3-post-upscale" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Post-DiT 1080p Upscale &amp; Detailer
                </label>
                <select
                  id="h3-post-upscale"
                  value={settings.postUpscale}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      postUpscale: e.target.value as PostUpscaleMode,
                    })
                  }
                  className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value="none">None (Native DiT Resolution)</option>
                  <option value="lanczos_1080p">Lanczos 1080p (~2s, zero VRAM)</option>
                  <option value="lanczos_sharpen_1080p">Lanczos 1080p + Crisp Detailer (~3s, flicker-free)</option>
                  <option value="realesrgan_anime_1080p">RealESRGAN Anime 1080p (~10s)</option>
                  <option value="realesrgan_blended_1080p">RealESRGAN + Color-Matched Blend 1080p (HQ)</option>
                </select>
                {(settings.postUpscale === 'realesrgan_anime_1080p' ||
                  settings.postUpscale === 'realesrgan_blended_1080p') &&
                  !(telemetry?.installedModels || []).some((m) =>
                    m.includes('RealESRGAN_x4plus_anime_6B.pth')
                  ) && (
                    <p className="text-[11px] text-amber-700 mt-1">
                      Download the 17 MB Anime 1080p Upscaler in Setup &amp; Runtime before running.
                    </p>
                  )}
              </div>

              <div>
                <label htmlFor="h3-batch-seeds" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Batch Seed Variations (Qwen3-VL Cache)
                </label>
                <select
                  id="h3-batch-seeds"
                  value={settings.batchSeedCount}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      batchSeedCount: Math.max(1, Math.min(4, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value={1}>1 Take (Single Seed)</option>
                  <option value={2}>2 Takes (Reuses Qwen3-VL cache)</option>
                  <option value={3}>3 Takes (Reuses Qwen3-VL cache)</option>
                  <option value={4}>4 Takes (Reuses Qwen3-VL cache)</option>
                </select>
              </div>

              <div>
                <label htmlFor="h3-lowvram-chunks" className="block text-xs font-medium text-slate-700 mb-1.5">
                  LowVRAM Attention Chunks
                </label>
                <select
                  id="h3-lowvram-chunks"
                  value={settings.lowVramAttentionChunks}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      lowVramAttentionChunks: Number(e.target.value) as 0 | 2 | 4,
                    })
                  }
                  className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value={0}>Off (Fastest — ideal for 480p)</option>
                  <option value={2}>2 Chunks (Balanced L4 24 GB)</option>
                  <option value={4}>4 Chunks (Max VRAM — 720p / 15s)</option>
                </select>
              </div>

              <div className="space-y-2 pt-0.5">
                <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.useChunkFeedForward}
                    onChange={(e) =>
                      onSettingsChange({ ...settings, useChunkFeedForward: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>Chunked FeedForward (saves VRAM)</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.useSageAttentionPatch}
                    onChange={(e) =>
                      onSettingsChange({ ...settings, useSageAttentionPatch: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>SageAttention H3 Model Patch (sm_89)</span>
                </label>
              </div>
            </div>

            {/* Audio Mastering (32 kHz) */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <span className="block text-xs font-semibold text-slate-900">
                Audio Mastering (32 kHz Stereo)
              </span>

              <div>
                <label htmlFor="h3-audio-gain" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Output Volume Gain (Native Core)
                </label>
                <select
                  id="h3-audio-gain"
                  value={settings.audioGainDb}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      audioGainDb: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  <option value={-6}>-6 dB (Quieter)</option>
                  <option value={-3}>-3 dB</option>
                  <option value={0}>0 dB (Unity Default)</option>
                  <option value={3}>+3 dB (Punchy Dialogue)</option>
                  <option value={6}>+6 dB (Loud)</option>
                  <option value={9}>+9 dB (Boost Quiet Audio)</option>
                </select>
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.audioNormalize}
                  onChange={(e) =>
                    onSettingsChange({ ...settings, audioNormalize: e.target.checked })
                  }
                  className="h-4 w-4 mt-0.5 rounded border-slate-300 text-blue-600"
                />
                <span>
                  Auto Loudness Normalizer &amp; -1 dBFS Soft Limiter (60 Hz rumble filter)
                </span>
              </label>
              {settings.audioNormalize && !audioNormInstalled && (
                <p className="text-[11px] text-amber-700">
                  Click Install Audio Limiter in Setup &amp; Runtime and restart ComfyUI to activate H3AudioNormalize.
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Expandable ComfyUI Workflow JSON Inspector */}
      {showJson && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-900">
              Compiled ComfyUI API Workflow Graph (POST /prompt)
            </h2>
            <span className="text-xs font-mono text-slate-500">
              {Object.keys(workflowJson).length} nodes · {frameCount} frames · 32000 Hz Audio VAE FP32
            </span>
          </div>
          <pre className="p-4 bg-slate-900 text-slate-100 text-xs font-mono max-h-80 overflow-auto">
            <code>{JSON.stringify(workflowJson, null, 2)}</code>
          </pre>
        </section>
      )}
    </div>
  );
}
