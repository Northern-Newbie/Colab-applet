import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CopyPlus,
  Download,
  Film,
  OctagonX,
  RefreshCw,
  Search,
  Stethoscope,
  Volume2,
} from 'lucide-react';
import type { ConnectionMode, RenderJob, RenderPhase } from '../types/studio';

const PIPELINE_STEPS: Array<{ id: string; label: string; phases: RenderPhase[] }> = [
  { id: 'encode', label: 'Qwen3-VL', phases: ['encoding', 'loading_dit'] },
  { id: 'sample', label: 'DiT Sampling', phases: ['sampling'] },
  { id: 'vae', label: 'VAE Decode', phases: ['audio_vae', 'video_vae'] },
  { id: 'upscale', label: 'Upscale', phases: ['upscaling'] },
  { id: 'mux', label: 'SaveVideo', phases: ['muxing', 'completed'] },
];

function getPhaseRank(phase?: RenderPhase): number {
  switch (phase) {
    case 'encoding':
    case 'loading_dit':
      return 0;
    case 'sampling':
      return 1;
    case 'audio_vae':
    case 'video_vae':
      return 2;
    case 'upscaling':
      return 3;
    case 'muxing':
    case 'completed':
      return 4;
    default:
      return -1;
  }
}

interface GalleryViewProps {
  connectionMode: ConnectionMode;
  jobs: RenderJob[];
  isSyncing?: boolean;
  onRefreshQueue?: () => Promise<void>;
  onInterruptJob: (jobId: string) => Promise<void>;
  onChainNextShot: (job: RenderJob) => void;
  onDuplicateSettings: (job: RenderJob) => void;
  onSendToTroubleshooter?: (job: RenderJob) => void;
  onGoToDirector: () => void;
}

export function GalleryView({
  connectionMode,
  jobs,
  isSyncing = false,
  onRefreshQueue,
  onInterruptJob,
  onChainNextShot,
  onDuplicateSettings,
  onSendToTroubleshooter,
  onGoToDirector,
}: GalleryViewProps) {
  const [selectedJobId, setSelectedJobId] = useState<string | null>(jobs[0]?.id ?? null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredJobs = useMemo(() => {
    return jobs.filter((job) => {
      if (statusFilter === 'active' && job.status !== 'queued' && job.status !== 'running') {
        return false;
      }
      if (statusFilter === 'completed' && job.status !== 'completed') {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          job.compiledPrompt.toLowerCase().includes(q) ||
          (job.outputFilename || '').toLowerCase().includes(q) ||
          String(job.settings.seed).includes(q)
        );
      }
      return true;
    });
  }, [jobs, statusFilter, searchQuery]);

  const activeJob =
    filteredJobs.find((j) => j.id === selectedJobId) || filteredJobs[0] || null;

  const isActiveSimulated = Boolean(activeJob?.isSimulated || connectionMode === 'sandbox');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {connectionMode === 'live'
              ? 'Live Colab ComfyUI Queue & Output Archive'
              : connectionMode === 'sandbox'
              ? 'Simulated Sandbox Queue & Archive'
              : 'ComfyUI Queue & Output Archive'}{' '}
            · {jobs.length} total takes
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Render Queue &amp; Gallery
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {connectionMode === 'live' && onRefreshQueue && (
            <button
              type="button"
              onClick={() => void onRefreshQueue()}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing Queue...' : 'Sync Live Queue'}
            </button>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'all', label: 'All Takes' },
              { id: 'active', label: 'Active Queue' },
              { id: 'completed', label: 'Completed' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id as 'all' | 'active' | 'completed')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="gallery-search" className="sr-only">Search renders</label>
            <input
              id="gallery-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search prompts or seeds..."
              className="h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 w-52 focus-visible:outline-2 focus-visible:outline-blue-600"
            />
          </div>
        </div>
      </div>

      {filteredJobs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <Film className="w-7 h-7 text-slate-400 mx-auto" />
          <h2 className="text-base font-semibold text-slate-900">
            {connectionMode === 'live' ? 'No Live Colab Renders Yet' : 'No Matching Renders'}
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {connectionMode === 'live'
              ? 'Queue a MiniMax H3 generation from the Director to track live ComfyUI execution, stream the finished MP4 directly here, and save outputs to your Google Drive cache.'
              : 'Queue a MiniMax H3 generation from the Director to track progress and inspect the muxed video and audio here.'}
          </p>
          <button
            type="button"
            onClick={onGoToDirector}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Open Ref2VA Director
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Queue & Render List */}
          <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
            {filteredJobs.map((job) => {
              const stepPct =
                job.totalSteps > 0
                  ? Math.min(100, Math.round((job.progressStep / job.totalSteps) * 100))
                  : 0;
              const barPct = typeof job.livePercent === 'number' ? job.livePercent : stepPct;
              const isSelected = activeJob?.id === job.id;
              const simulated = Boolean(job.isSimulated || connectionMode === 'sandbox');

              return (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => setSelectedJobId(job.id)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer space-y-2 ${
                    isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-semibold text-slate-900 truncate">
                      {job.outputFilename || `Prompt ${job.promptId.slice(0, 8)}`}
                    </span>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        job.status === 'completed'
                          ? simulated
                            ? 'text-blue-700'
                            : 'text-emerald-700'
                          : job.status === 'running' || job.status === 'queued'
                          ? 'text-blue-700'
                          : 'text-red-700'
                      }`}
                    >
                      {job.status === 'completed'
                        ? simulated
                          ? 'Simulated (Sandbox)'
                          : 'Completed'
                        : job.status === 'running'
                        ? job.phase === 'video_vae'
                          ? 'Video VAE Decode'
                          : job.phase === 'audio_vae'
                          ? 'Audio VAE Decode'
                          : job.phase === 'upscaling'
                          ? 'Upscaling 1080p'
                          : job.phase === 'muxing'
                          ? 'Muxing MP4'
                          : job.progressStep > 0
                          ? `Step ${job.progressStep}/${job.totalSteps}`
                          : job.phase === 'loading_dit'
                          ? 'Loading DiT'
                          : 'Encoding Prompt'
                        : job.status === 'queued'
                        ? 'Queued'
                        : job.status === 'interrupted'
                        ? 'Interrupted'
                        : 'Failed'}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 line-clamp-2">{job.compiledPrompt}</p>

                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                    <span>
                      {job.settings.resolution} · {job.settings.aspectRatio} · {job.settings.durationSeconds}s · Seed {job.settings.seed}
                    </span>
                    <span>{job.createdAt}</span>
                  </div>

                  {job.status === 'running' && (job.secPerIter || job.etaText) && (
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-blue-700">
                      <span>{job.secPerIter ? `${job.secPerIter}s/it` : job.currentNode}</span>
                      <span>{job.etaText || `${barPct}%`}</span>
                    </div>
                  )}

                  {(job.status === 'running' || job.status === 'queued') && (
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full bg-blue-600 rounded-full transition-all duration-300 ${
                          barPct === 0 ? 'animate-pulse w-1/4' : ''
                        }`}
                        style={barPct > 0 ? { width: `${barPct}%` } : undefined}
                      />
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right: Cinema Preview & Take Inspector */}
          {activeJob && (
            <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
              {/* Dark Cinema Viewport */}
              <div className="bg-slate-950 aspect-video flex flex-col items-center justify-center p-6 text-center relative">
                {activeJob.outputUrl ? (
                  <video
                    src={activeJob.outputUrl}
                    controls
                    playsInline
                    className="w-full h-full object-contain rounded"
                  />
                ) : activeJob.status === 'running' || activeJob.status === 'queued' ? (
                  <div className="space-y-4 w-full max-w-lg">
                    <div className="space-y-1.5">
                      <Clock className="w-6 h-6 text-blue-400 mx-auto" />
                      <p className="text-sm font-semibold text-white">
                        {activeJob.currentNode || 'Sampling MiniMax H3 DiT'}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-mono tabular-nums text-slate-300">
                        {activeJob.progressStep > 0 && (
                          <span>
                            Step {activeJob.progressStep}/{activeJob.totalSteps}
                          </span>
                        )}
                        {activeJob.secPerIter && <span>{activeJob.secPerIter} s/it</span>}
                        {activeJob.elapsedText && <span>Elapsed {activeJob.elapsedText}</span>}
                        {activeJob.etaText && (
                          <span className="text-blue-300 font-medium">{activeJob.etaText}</span>
                        )}
                      </div>
                    </div>

                    {/* Live Progress Bar */}
                    <div className="space-y-1.5">
                      <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full bg-blue-500 rounded-full transition-all duration-500 ${
                            !activeJob.livePercent ? 'animate-pulse w-1/5' : ''
                          }`}
                          style={
                            activeJob.livePercent ? { width: `${activeJob.livePercent}%` } : undefined
                          }
                        />
                      </div>

                      {/* 5-Stage Pipeline Stepper */}
                      <div className="grid grid-cols-5 gap-1 pt-1">
                        {PIPELINE_STEPS.map((stage, idx) => {
                          const currentRank = getPhaseRank(activeJob.phase);
                          const isDone = currentRank > idx;
                          const isActive = currentRank === idx;
                          return (
                            <div
                              key={stage.id}
                              className={`text-[10px] font-mono py-1 px-1 rounded border truncate ${
                                isActive
                                  ? 'bg-blue-950/90 border-blue-500 text-blue-200 font-semibold'
                                  : isDone
                                  ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-300'
                                  : 'bg-slate-900/80 border-slate-800 text-slate-500'
                              }`}
                            >
                              {stage.label}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <p className="text-xs text-slate-400">
                      {isActiveSimulated
                        ? 'Simulating MiniMax H3 pipeline stages & ETA inside local Sandbox mode.'
                        : 'Live step progress & ETA synced from Colab comfyui.log every 4s.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => onInterruptJob(activeJob.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-red-200 bg-red-950/80 border border-red-800 hover:bg-red-900 rounded-lg cursor-pointer"
                    >
                      <OctagonX className="w-3.5 h-3.5" />
                      Interrupt Render
                    </button>
                  </div>
                ) : activeJob.status === 'failed' ? (
                  <div className="space-y-3 max-w-md">
                    <AlertTriangle className="w-7 h-7 text-red-400 mx-auto" />
                    <p className="text-sm font-medium text-white">
                      ComfyUI Execution Failed
                    </p>
                    <p className="text-xs text-red-200/90 leading-relaxed font-mono break-words">
                      {activeJob.errorMessage || 'ComfyUI aborted this workflow. Inspect comfyui.log for the full traceback.'}
                    </p>
                    {onSendToTroubleshooter && (
                      <button
                        type="button"
                        onClick={() => onSendToTroubleshooter(activeJob)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                      >
                        <Stethoscope className="w-3.5 h-3.5" />
                        Diagnose in AI Troubleshooter
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5 max-w-md">
                    <CheckCircle2
                      className={`w-7 h-7 mx-auto ${
                        isActiveSimulated ? 'text-blue-400' : 'text-emerald-400'
                      }`}
                    />
                    <p className="text-sm font-medium text-white font-mono">
                      {activeJob.outputFilename || 'H3_Colab_Ref2VA.mp4'}
                    </p>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {isActiveSimulated
                        ? 'Simulated Sandbox demo take (not rendered on Google Colab). Connect your live Colab tunnel and queue a render from the Director to produce real MP4 files.'
                        : `Saved on Colab ComfyUI (${activeJob.outputSubfolder ? `${activeJob.outputSubfolder}/` : ''}${activeJob.outputFilename || 'output'}). Click Sync Live Queue to load the MP4 preview stream.`}
                    </p>
                    <div className="flex items-center justify-center gap-4 pt-2 text-xs font-mono tabular-nums text-slate-300">
                      <span>{activeJob.settings.resolution} · {activeJob.settings.aspectRatio}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                        32 kHz AAC
                      </span>
                      {activeJob.durationRenderedSec && (
                        <>
                          <span>·</span>
                          <span>{activeJob.durationRenderedSec}s render</span>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Take Metadata & Scene Chaining Controls */}
              <div className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 font-mono">
                      {activeJob.outputFilename || activeJob.promptId}
                    </h2>
                    <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      {isActiveSimulated ? 'Simulated Sandbox · ' : ''}
                      {activeJob.settings.checkpoint} · Steps {activeJob.settings.steps} · CFG {activeJob.settings.cfg} · Seed {activeJob.settings.seed}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onChainNextShot(activeJob)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <CopyPlus className="w-3.5 h-3.5" />
                      Chain Next Shot
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateSettings(activeJob)}
                      className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Load in Director
                    </button>
                    {activeJob.outputUrl && (
                      <a
                        href={activeJob.outputUrl}
                        download={activeJob.outputFilename || 'minimax_h3.mp4'}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download MP4
                      </a>
                    )}
                  </div>
                </div>

                {activeJob.errorMessage && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-mono break-words">
                    {activeJob.errorMessage}
                  </div>
                )}

                <div className="pt-3 border-t border-slate-100">
                  <p className="text-xs font-medium text-slate-500 mb-1.5">Compiled Prompt</p>
                  <pre className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-700 whitespace-pre-wrap">
                    {activeJob.compiledPrompt}
                  </pre>
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
