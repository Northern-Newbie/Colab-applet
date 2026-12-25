import type { Qwen4HealthInfo } from '../types/studio';
import type { OpenAiMessage, ParsedQwen4Reply } from '../utils/qwen4Director';
import { parseQwen4ChatResponse } from '../utils/qwen4Director';

export interface QwenTunnelCredentials {
  tunnelUrl: string;
  apiKey?: string;
}

function buildQwenHeaders(
  creds: QwenTunnelCredentials,
  extra?: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Qwen-Tunnel-Url': creds.tunnelUrl,
    ...extra,
  };
  if (creds.apiKey && creds.apiKey.trim()) {
    headers['X-Qwen-Api-Key'] = creds.apiKey.trim();
  }
  return headers;
}

async function parseJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  const trimmed = text.trim();
  const contentType = res.headers.get('content-type') || '';

  if (
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype html') ||
    trimmed.startsWith('<!DOCTYPE html') ||
    trimmed.startsWith('<html')
  ) {
    throw new Error(
      `Received HTML instead of JSON (HTTP ${res.status}). Reload the preview page or confirm your Qwen 4 Cloudflare tunnel is still active.`
    );
  }

  let data: unknown = null;
  try {
    data = trimmed ? JSON.parse(trimmed) : {};
  } catch {
    throw new Error(trimmed.slice(0, 240) || `Qwen 4 request failed (HTTP ${res.status}).`);
  }

  if (!res.ok) {
    const errObj = data as { error?: unknown };
    let errMsg = `Qwen 4 request failed (HTTP ${res.status}).`;
    if (typeof errObj?.error === 'string') {
      errMsg = errObj.error;
    } else if (
      errObj?.error &&
      typeof errObj.error === 'object' &&
      'message' in errObj.error &&
      typeof (errObj.error as { message: unknown }).message === 'string'
    ) {
      errMsg = (errObj.error as { message: string }).message;
    }
    throw new Error(errMsg);
  }

  return data as T;
}

export async function fetchQwen4Health(creds: QwenTunnelCredentials): Promise<Qwen4HealthInfo> {
  const res = await fetch('/api/qwen/health', {
    credentials: 'include',
    headers: buildQwenHeaders(creds),
  });
  return parseJson<Qwen4HealthInfo>(res);
}

export async function sendQwen4Chat(
  creds: QwenTunnelCredentials,
  payload: {
    messages: OpenAiMessage[];
    model?: string;
    temperature?: number;
    top_p?: number;
    top_k?: number;
    min_p?: number;
    presence_penalty?: number;
    max_tokens?: number;
  }
): Promise<ParsedQwen4Reply> {
  const res = await fetch('/api/qwen/chat', {
    method: 'POST',
    credentials: 'include',
    headers: buildQwenHeaders(creds, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const raw = await parseJson<unknown>(res);
  return parseQwen4ChatResponse(raw);
}
