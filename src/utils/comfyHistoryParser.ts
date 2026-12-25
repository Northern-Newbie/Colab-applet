import type { H3GenerationSettings, RenderJob } from '../types/studio';
import { DEFAULT_H3_SETTINGS } from './h3WorkflowBuilder';
import { parseLiveComfyProgress } from './renderTelemetry';

export interface ComfyQueuePayload {
  queue_running?: unknown[][];
  queue_pending?: unknown[][];
}

export interface ComfyOutputFile {
  filename: string;
  subfolder: string;
  type: string;
}

export interface ComfyHistoryEntry {
  prompt?: unknown[];
  outputs?: Record<
    string,
    {
      videos?: Array<{ filename?: string; subfolder?: string; type?: string }>;
      gifs?: Array<{ filename?: string; subfolder?: string; type?: string }>;
      images?: Array<{ filename?: string; subfolder?: string; type?: string }>;
    }
  >;
  status?: {
    status_str?: string;
    completed?: boolean;
    messages?: Array<[string, Record<string, unknown>?]>;
  };
}

export type ComfyHistoryMap = Record<string, ComfyHistoryEntry>;

/**
 * Extracts the primary saved video/media output from a ComfyUI /history entry.
 * Prefers SaveVideo (`videos`), then VHS_VideoCombine (`gifs`), then `images`.
 */
export function extractComfyOutputAsset(entry?: ComfyHistoryEntry): ComfyOutputFile | null {
  if (!entry?.outputs || typeof entry.outputs !== 'object') return null;

  const buckets: Array<'videos' | 'gifs' | 'images'> = ['videos', 'gifs', 'images'];
  for (const bucket of buckets) {
    for (const nodeOut of Object.values(entry.outputs)) {
      const list = nodeOut?.[bucket];
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (item && typeof item.filename === 'string' && item.filename.trim()) {
          return {
            filename: item.filename.trim(),
            subfolder: typeof item.subfolder === 'string' ? item.subfolder : '',
            type: typeof item.type === 'string' && item.type ? item.type : 'output',
          };
        }
      }
    }
  }
  return null;
}

/**
 * Extracts a human-readable execution error from a ComfyUI /history entry if it failed.
 */
export function extractComfyExecutionError(entry?: ComfyHistoryEntry): string | null {
  if (!entry?.status) return null;
  const messages = Array.isArray(entry.status.messages) ? entry.status.messages : [];
  for (const msg of messages) {
    if (!Array.isArray(msg) || msg[0] !== 'execution_error') continue;
    const detail = msg[1];
    if (detail && typeof detail === 'object') {
      const nodeType = typeof detail.node_type === 'string' ? detail.node_type : '';
      const excType = typeof detail.exception_type === 'string' ? detail.exception_type : '';
      const excMsg = typeof detail.exception_message === 'string' ? detail.exception_message.trim() : '';
      const prefix = [nodeType, excType].filter(Boolean).join(' · ');
      if (excMsg) {
        return prefix ? `${prefix}: ${excMsg}` : excMsg;
      }
      if (prefix) return `${prefix} failed during ComfyUI execution.`;
    }
  }

  if (entry.status.status_str === 'error') {
    return 'ComfyUI reported an execution error. Check comfyui.log in Setup & Runtime or send it to AI Troubleshooter.';
  }
  return null;
}

function extractQueuePromptIds(rows?: unknown[][]): Set<string> {
  const ids = new Set<string>();
  if (!Array.isArray(rows)) return ids;
  for (const row of rows) {
    if (Array.isArray(row) && typeof row[1] === 'string' && row[1]) {
      ids.add(row[1]);
    }
  }
  return ids;
}

function extractPromptTextFromWorkflow(entry?: ComfyHistoryEntry): string {
  const workflow = Array.isArray(entry?.prompt) ? entry?.prompt?.[2] : null;
  if (!workflow || typeof workflow !== 'object') return 'Recorded on live Colab ComfyUI session.';
  for (const node of Object.values(workflow as Record<string, { inputs?: Record<string, unknown> }>)) {
    const promptText = node?.inputs?.prompt ?? node?.inputs?.text;
    if (typeof promptText === 'string' && promptText.trim()) {
      return promptText.trim();
    }
  }
  return 'Recorded on live Colab ComfyUI session.';
}

/**
 * Reconciles live RenderJob state against ComfyUI /queue, /history, and live comfyui.log progress.
 * Always filters out simulated Sandbox jobs so fake demos never appear in Live Colab.
 */
export function reconcileLiveRenderJobs(
  existingJobs: RenderJob[],
  queueData: ComfyQueuePayload | null,
  historyData: ComfyHistoryMap | null,
  fallbackSettings: H3GenerationSettings = DEFAULT_H3_SETTINGS,
  liveLogLines?: string[]
): RenderJob[] {
  const runningIds = extractQueuePromptIds(queueData?.queue_running);
  const pendingIds = extractQueuePromptIds(queueData?.queue_pending);
  const history = historyData && typeof historyData === 'object' ? historyData : {};

  // Strip any simulated sandbox jobs immediately
  const realJobs = existingJobs.filter((j) => !j.isSimulated);
  const seenPromptIds = new Set<string>();

  const updated: RenderJob[] = realJobs.map((job) => {
    seenPromptIds.add(job.promptId);
    const histEntry = history[job.promptId];

    if (histEntry) {
      const execErr = extractComfyExecutionError(histEntry);
      if (execErr) {
        return {
          ...job,
          status: 'failed',
          currentNode: 'ComfyUI execution failed',
          errorMessage: execErr,
        };
      }
      const asset = extractComfyOutputAsset(histEntry);
      if (asset || histEntry.status?.completed || histEntry.status?.status_str === 'success') {
        return {
          ...job,
          status: 'completed',
          phase: 'completed',
          progressStep: job.totalSteps,
          livePercent: 100,
          etaText: undefined,
          currentNode: 'SaveVideo',
          outputFilename: asset?.filename || job.outputFilename,
          outputSubfolder: asset ? asset.subfolder : job.outputSubfolder,
          outputType: asset?.type || job.outputType || 'output',
          errorMessage: undefined,
        };
      }
    }

    if (runningIds.has(job.promptId)) {
      const live = liveLogLines ? parseLiveComfyProgress(liveLogLines, job.totalSteps) : null;
      return {
        ...job,
        status: 'running',
        phase: live?.phase || job.phase || 'encoding',
        progressStep: live ? live.step : job.progressStep,
        totalSteps: live ? live.totalSteps : job.totalSteps,
        livePercent: live?.percent ?? job.livePercent,
        secPerIter: live?.secPerIter ?? job.secPerIter,
        elapsedText: live?.elapsedText ?? job.elapsedText,
        etaText: live?.etaText ?? job.etaText,
        currentNode: live?.phaseLabel || 'Executing on Colab GPU...',
      };
    }

    if (pendingIds.has(job.promptId)) {
      return {
        ...job,
        status: 'queued',
        phase: 'queued',
        currentNode: 'Waiting in ComfyUI queue...',
      };
    }

    return job;
  });

  // Also surface recent real ComfyUI history jobs from this Colab session not yet in local list
  const discovered: RenderJob[] = [];
  for (const [promptId, entry] of Object.entries(history)) {
    if (seenPromptIds.has(promptId)) continue;
    const asset = extractComfyOutputAsset(entry);
    const execErr = extractComfyExecutionError(entry);
    if (!asset && !execErr) continue;

    discovered.push({
      id: `colab-${promptId.slice(0, 12)}`,
      promptId,
      createdAt: 'Colab history',
      status: execErr ? 'failed' : 'completed',
      progressStep: execErr ? 0 : fallbackSettings.steps,
      totalSteps: fallbackSettings.steps,
      currentNode: execErr ? 'ComfyUI execution failed' : 'SaveVideo',
      compiledPrompt: extractPromptTextFromWorkflow(entry),
      settings: fallbackSettings,
      outputFilename: asset?.filename,
      outputSubfolder: asset?.subfolder,
      outputType: asset?.type || 'output',
      hasAudio: true,
      errorMessage: execErr || undefined,
      isSimulated: false,
    });
  }

  return [...updated, ...discovered];
}
