import type {
  ColabTelemetry,
  ComfyLaunchOptions,
  DiagnosisResult,
  DownloadBundleId,
  DriveModelCategory,
  DriveScanResponse,
  H3PromptMode,
} from '../types/studio';

export interface TunnelCredentials {
  tunnelUrl: string;
  token: string;
}

function buildAuthHeaders(creds: TunnelCredentials, extra?: Record<string, string>): Record<string, string> {
  return {
    'X-Colab-Tunnel-Url': creds.tunnelUrl,
    'X-Colab-Token': creds.token,
    ...extra,
  };
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  const trimmed = text.trim();

  if (
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype html') ||
    trimmed.startsWith('<!DOCTYPE html') ||
    trimmed.startsWith('<html')
  ) {
    if (/cookie check|__secure-aistudio|grantstorageaccess/i.test(trimmed)) {
      throw new Error(
        'Your AI Studio preview session cookie needs a refresh (usually after an app update). Reload this preview page once, reconnect your Colab tunnel, and try again.'
      );
    }
    throw new Error(
      `Received an unexpected HTML response (HTTP ${res.status}) instead of JSON. Reload the preview page and try again.`
    );
  }

  let data: unknown = null;
  try {
    data = trimmed ? JSON.parse(trimmed) : {};
  } catch {
    throw new Error(trimmed.slice(0, 280) || `Request failed with HTTP ${res.status}`);
  }
  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return data as T;
}

function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  return fetch(input, {
    credentials: 'include',
    ...init,
  });
}

export async function fetchColabHealth(creds: TunnelCredentials): Promise<ColabTelemetry> {
  const res = await apiFetch('/api/colab/health', {
    headers: buildAuthHeaders(creds),
  });
  return parseJsonResponse<ColabTelemetry>(res);
}

export async function fetchColabLogs(
  creds: TunnelCredentials,
  target: 'comfyui' | 'setup',
  lines = 200
): Promise<{ target: string; lines: string[] }> {
  const res = await apiFetch(`/api/colab/logs?target=${target}&lines=${lines}`, {
    headers: buildAuthHeaders(creds),
  });
  return parseJsonResponse<{ target: string; lines: string[] }>(res);
}

export async function triggerColabSetup(creds: TunnelCredentials, stage?: string): Promise<{ status: string }> {
  const res = await apiFetch('/api/colab/setup', {
    method: 'POST',
    headers: buildAuthHeaders(creds, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ stage }),
  });
  return parseJsonResponse<{ status: string }>(res);
}

export async function restartColabComfy(
  creds: TunnelCredentials,
  options: ComfyLaunchOptions
): Promise<{ status: string; flags: string[] }> {
  const res = await apiFetch('/api/colab/comfy/restart', {
    method: 'POST',
    headers: buildAuthHeaders(creds, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(options),
  });
  return parseJsonResponse<{ status: string; flags: string[] }>(res);
}

export async function stopColabComfy(creds: TunnelCredentials): Promise<{ status: string }> {
  const res = await apiFetch('/api/colab/comfy/stop', {
    method: 'POST',
    headers: buildAuthHeaders(creds, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({}),
  });
  return parseJsonResponse<{ status: string }>(res);
}

export async function readColabFile(creds: TunnelCredentials, filePath: string): Promise<{ path: string; content: string }> {
  const res = await apiFetch(`/api/colab/files/read?path=${encodeURIComponent(filePath)}`, {
    headers: buildAuthHeaders(creds),
  });
  return parseJsonResponse<{ path: string; content: string }>(res);
}

export async function patchColabFile(
  creds: TunnelCredentials,
  payload: { path: string; content?: string; rollback?: boolean }
): Promise<{ status: string; path: string }> {
  const res = await apiFetch('/api/colab/files/patch', {
    method: 'POST',
    headers: buildAuthHeaders(creds, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<{ status: string; path: string }>(res);
}

export async function installColabPackageOrNode(
  creds: TunnelCredentials,
  payload: { packageName?: string; repoUrl?: string }
): Promise<{ status: string; exitCode: number }> {
  const res = await apiFetch('/api/colab/pip', {
    method: 'POST',
    headers: buildAuthHeaders(creds, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<{ status: string; exitCode: number }>(res);
}

export async function scanColabDriveModels(
  creds: TunnelCredentials,
  query?: string
): Promise<DriveScanResponse> {
  const qs = query?.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
  const res = await apiFetch(`/api/colab/drive/scan${qs}`, {
    headers: buildAuthHeaders(creds),
  });
  return parseJsonResponse<DriveScanResponse>(res);
}

export async function linkColabDriveModels(
  creds: TunnelCredentials,
  items: Array<{ sourcePath: string; category: DriveModelCategory }>
): Promise<{
  linked: Array<{ sourcePath: string; targetPath: string; category: string }>;
  errors: string[];
  installedModels: string[];
}> {
  const res = await apiFetch('/api/colab/drive/link', {
    method: 'POST',
    headers: buildAuthHeaders(creds, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ items }),
  });
  return parseJsonResponse<{
    linked: Array<{ sourcePath: string; targetPath: string; category: string }>;
    errors: string[];
    installedModels: string[];
  }>(res);
}

export async function triggerColabDriveDownload(
  creds: TunnelCredentials,
  bundleId: DownloadBundleId
): Promise<{ status: string; bundleId: string; message?: string }> {
  const res = await apiFetch('/api/colab/drive/download', {
    method: 'POST',
    headers: buildAuthHeaders(creds, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ bundleId }),
  });
  return parseJsonResponse<{ status: string; bundleId: string; message?: string }>(res);
}

export async function triggerColabStageLocalSsd(
  creds: TunnelCredentials
): Promise<{ status: string; message?: string }> {
  const res = await apiFetch('/api/colab/drive/stage-ssd', {
    method: 'POST',
    headers: buildAuthHeaders(creds, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({}),
  });
  return parseJsonResponse<{ status: string; message?: string }>(res);
}

export async function freeComfyMemory(creds: TunnelCredentials): Promise<void> {
  const res = await apiFetch('/api/colab/comfy/api/free', {
    method: 'POST',
    headers: buildAuthHeaders(creds, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ unload_models: true, free_memory: true }),
  });
  if (!res.ok) {
    throw new Error(`Failed to free VRAM (HTTP ${res.status})`);
  }
}

export async function interruptComfyExecution(creds: TunnelCredentials): Promise<void> {
  const res = await apiFetch('/api/colab/comfy/api/interrupt', {
    method: 'POST',
    headers: buildAuthHeaders(creds, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new Error(`Failed to interrupt render (HTTP ${res.status})`);
  }
}

export async function submitComfyWorkflow(
  creds: TunnelCredentials,
  workflow: Record<string, unknown>,
  clientId: string
): Promise<{ prompt_id: string }> {
  const res = await apiFetch('/api/colab/comfy/api/prompt', {
    method: 'POST',
    headers: buildAuthHeaders(creds, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ prompt: workflow, client_id: clientId }),
  });
  return parseJsonResponse<{ prompt_id: string }>(res);
}

export async function uploadComfyAsset(
  creds: TunnelCredentials,
  file: File
): Promise<{ name: string; subfolder?: string; type?: string }> {
  const form = new FormData();
  form.append('image', file);
  form.append('overwrite', 'true');
  const res = await apiFetch('/api/colab/comfy/api/upload/image', {
    method: 'POST',
    headers: buildAuthHeaders(creds),
    body: form,
  });
  return parseJsonResponse<{ name: string; subfolder?: string; type?: string }>(res);
}

export async function fetchComfyQueue(
  creds: TunnelCredentials
): Promise<{ queue_running?: unknown[][]; queue_pending?: unknown[][] }> {
  const res = await apiFetch('/api/colab/comfy/api/queue', {
    headers: buildAuthHeaders(creds),
  });
  return parseJsonResponse<{ queue_running?: unknown[][]; queue_pending?: unknown[][] }>(res);
}

export async function fetchComfyHistory(
  creds: TunnelCredentials,
  promptId?: string
): Promise<Record<string, unknown>> {
  const path = promptId
    ? `/api/colab/comfy/api/history/${encodeURIComponent(promptId)}`
    : '/api/colab/comfy/api/history';
  const res = await apiFetch(path, {
    headers: buildAuthHeaders(creds),
  });
  return parseJsonResponse<Record<string, unknown>>(res);
}

export async function fetchComfyOutputBlobUrl(
  creds: TunnelCredentials,
  filename: string,
  subfolder = '',
  type = 'output'
): Promise<string> {
  const params = new URLSearchParams({
    filename,
    subfolder,
    type,
  });
  const res = await apiFetch(`/api/colab/comfy/api/view?${params.toString()}`, {
    headers: buildAuthHeaders(creds),
  });
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || contentType.includes('text/html') || contentType.includes('application/json')) {
    throw new Error(`Could not load rendered file "${filename}" from ComfyUI (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function diagnoseWithGemini(payload: {
  logs: string;
  gpuName?: string;
  comfyFlags?: string[];
  filePath?: string;
  fileContent?: string;
  userQuestion?: string;
}): Promise<DiagnosisResult> {
  const res = await apiFetch('/api/gemini/diagnose', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<DiagnosisResult>(res);
}

export async function directPromptWithGemini(payload: {
  idea: string;
  mode: H3PromptMode;
  referenceTags: string[];
  durationSeconds: number;
}): Promise<{ prompt: string; mode: H3PromptMode }> {
  const res = await apiFetch('/api/gemini/direct-prompt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<{ prompt: string; mode: H3PromptMode }>(res);
}
