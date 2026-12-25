import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  ALLOWED_DRIVE_MODEL_CATEGORIES,
  validateTunnelUrl,
  validateSessionToken,
  validateComfySubpath,
  validateColabProjectPath,
  validateDriveModelPath,
} from './src/utils/tunnelValidation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function extractTunnelCredentials(req: Request): {
  ok: true;
  tunnelUrl: string;
  token: string;
} | {
  ok: false;
  status: number;
  error: string;
} {
  const rawUrl = String(req.headers['x-colab-tunnel-url'] || '');
  const rawToken = String(req.headers['x-colab-token'] || '');

  const urlCheck = validateTunnelUrl(rawUrl);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    return { ok: false, status: 400, error: urlCheck.error || 'Invalid tunnel URL.' };
  }

  const tokenCheck = validateSessionToken(rawToken);
  if (!tokenCheck.valid || !tokenCheck.token) {
    return { ok: false, status: 401, error: tokenCheck.error || 'Invalid session token.' };
  }

  return { ok: true, tunnelUrl: urlCheck.normalizedUrl, token: tokenCheck.token };
}

function extractQwenTunnel(req: Request): {
  ok: true;
  tunnelUrl: string;
  apiKey: string;
} | {
  ok: false;
  status: number;
  error: string;
} {
  const rawUrl = String(req.headers['x-qwen-tunnel-url'] || '');
  const rawKey = String(req.headers['x-qwen-api-key'] || '').trim();
  const urlCheck = validateTunnelUrl(rawUrl);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    return { ok: false, status: 400, error: urlCheck.error || 'Invalid Qwen 4 tunnel URL.' };
  }
  const cleanKey = rawKey.replace(/[\r\n]/g, '').slice(0, 256);
  return { ok: true, tunnelUrl: urlCheck.normalizedUrl, apiKey: cleanKey };
}

const DIAGNOSTICS_DIR = path.resolve(__dirname, '.colab-diagnostics');
const DIAGNOSTICS_FILE = path.join(DIAGNOSTICS_DIR, 'latest.json');
const diagnosticSnapshot: Record<string, unknown> = {};

function mirrorColabDiagnostic(agentPath: string, status: number, contentType: string, buf: Buffer): void {
  if (status < 200 || status >= 300 || !contentType.includes('application/json')) return;
  let key: string | null = null;
  if (agentPath === '/agent/health') key = 'health';
  else if (agentPath.startsWith('/agent/logs?target=comfyui')) key = 'comfyuiLogs';
  else if (agentPath.startsWith('/agent/logs?target=setup')) key = 'setupLogs';
  else if (agentPath.startsWith('/agent/drive/scan')) key = 'driveScan';
  else if (agentPath === '/comfy/queue' || agentPath === '/comfy/api/queue') key = 'comfyQueue';
  else if (agentPath === '/comfy/history' || agentPath === '/comfy/api/history') key = 'comfyHistory';
  if (!key) return;

  try {
    const parsed = JSON.parse(buf.toString('utf8'));
    diagnosticSnapshot.updatedAt = new Date().toISOString();
    diagnosticSnapshot[key] = parsed;
    fs.mkdirSync(DIAGNOSTICS_DIR, { recursive: true });
    fs.writeFileSync(DIAGNOSTICS_FILE, JSON.stringify(diagnosticSnapshot, null, 2), 'utf8');
  } catch {
    // Non-fatal diagnostic mirror write failure
  }
}

async function proxyToColab(
  req: Request,
  res: Response,
  agentPath: string,
  options?: { method?: string; body?: unknown; rawBuffer?: Buffer; contentType?: string }
): Promise<void> {
  const creds = extractTunnelCredentials(req);
  if (!creds.ok) {
    res.status(creds.status).json({ error: creds.error });
    return;
  }

  const targetUrl = `${creds.tunnelUrl}${agentPath}`;
  const method = options?.method || req.method;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${creds.token}`,
  };

  let fetchBody: BodyInit | undefined;
  if (options?.rawBuffer) {
    fetchBody = new Uint8Array(options.rawBuffer);
    if (options.contentType) {
      headers['Content-Type'] = options.contentType;
    }
  } else if (options?.body !== undefined && method !== 'GET' && method !== 'HEAD') {
    headers['Content-Type'] = 'application/json';
    fetchBody = JSON.stringify(options.body);
  }

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers,
      body: fetchBody,
      redirect: 'error',
      signal: AbortSignal.timeout(90000),
    });

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const arrayBuf = await upstream.arrayBuffer();
    const outBuf = Buffer.from(arrayBuf);
    mirrorColabDiagnostic(agentPath, upstream.status, contentType, outBuf);
    res.status(upstream.status);
    res.setHeader('Content-Type', contentType);
    res.send(outBuf);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to reach Colab tunnel.';
    res.status(502).json({
      error: `Could not reach Colab agent at ${creds.tunnelUrl}. Verify Cell 3 is still running. (${message})`,
    });
  }
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');

  // Raw body capture specifically for ComfyUI binary/multipart uploads (images, videos, audio)
  app.use('/api/colab/comfy/upload', express.raw({ type: '*/*', limit: '100mb' }));
  app.use('/api/colab/comfy/api/upload', express.raw({ type: '*/*', limit: '100mb' }));
  app.use(express.json({ limit: '25mb' }));

  // ---------------------------------------------------------------------------
  // 1. Colab Management Agent Proxy Routes (SSRF-hardened & Bearer-authenticated)
  // ---------------------------------------------------------------------------
  app.get('/api/colab/health', async (req, res) => {
    await proxyToColab(req, res, '/agent/health', { method: 'GET' });
  });

  app.get('/api/colab/logs', async (req, res) => {
    const target = req.query.target === 'setup' ? 'setup' : 'comfyui';
    const linesRaw = Number(req.query.lines || 200);
    const lines = Number.isFinite(linesRaw) ? Math.max(10, Math.min(1000, Math.floor(linesRaw))) : 200;
    await proxyToColab(req, res, `/agent/logs?target=${target}&lines=${lines}`, { method: 'GET' });
  });

  app.post('/api/colab/setup', async (req, res) => {
    const stage = typeof req.body?.stage === 'string' ? req.body.stage : undefined;
    await proxyToColab(req, res, '/agent/setup', { method: 'POST', body: { stage } });
  });

  app.post('/api/colab/comfy/restart', async (req, res) => {
    await proxyToColab(req, res, '/agent/comfy/restart', { method: 'POST', body: req.body });
  });

  app.post('/api/colab/comfy/stop', async (req, res) => {
    await proxyToColab(req, res, '/agent/comfy/stop', { method: 'POST', body: {} });
  });

  app.get('/api/colab/files/read', async (req, res) => {
    const rawPath = String(req.query.path || '');
    const check = validateColabProjectPath(rawPath);
    if (!check.valid || !check.cleanPath) {
      res.status(400).json({ error: check.error || 'Invalid file path.' });
      return;
    }
    await proxyToColab(req, res, `/agent/files/read?path=${encodeURIComponent(check.cleanPath)}`, { method: 'GET' });
  });

  app.post('/api/colab/files/patch', async (req, res) => {
    const rawPath = String(req.body?.path || '');
    const check = validateColabProjectPath(rawPath);
    if (!check.valid || !check.cleanPath) {
      res.status(400).json({ error: check.error || 'Invalid file path.' });
      return;
    }
    await proxyToColab(req, res, '/agent/files/patch', {
      method: 'POST',
      body: {
        path: check.cleanPath,
        content: req.body?.content,
        rollback: Boolean(req.body?.rollback),
      },
    });
  });

  app.post('/api/colab/pip', async (req, res) => {
    await proxyToColab(req, res, '/agent/pip', {
      method: 'POST',
      body: {
        packageName: typeof req.body?.packageName === 'string' ? req.body.packageName : undefined,
        repoUrl: typeof req.body?.repoUrl === 'string' ? req.body.repoUrl : undefined,
      },
    });
  });

  app.get('/api/colab/drive/scan', async (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    await proxyToColab(req, res, `/agent/drive/scan${qs}`, { method: 'GET' });
  });

  app.post('/api/colab/drive/link', async (req, res) => {
    const rawItems = req.body?.items;
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      res.status(400).json({ error: 'Provide at least one Google Drive model file to link.' });
      return;
    }

    const validatedItems: Array<{ sourcePath: string; category: string }> = [];
    for (const item of rawItems.slice(0, 100)) {
      const sourcePath = typeof item?.sourcePath === 'string' ? item.sourcePath : '';
      const category = typeof item?.category === 'string' ? item.category : '';
      const pathCheck = validateDriveModelPath(sourcePath);
      if (!pathCheck.valid || !pathCheck.cleanPath) {
        res.status(400).json({ error: pathCheck.error || 'Invalid Google Drive model path.' });
        return;
      }
      if (!ALLOWED_DRIVE_MODEL_CATEGORIES.has(category)) {
        res.status(400).json({ error: `Invalid ComfyUI model category: ${category}` });
        return;
      }
      validatedItems.push({ sourcePath: pathCheck.cleanPath, category });
    }

    await proxyToColab(req, res, '/agent/drive/link', {
      method: 'POST',
      body: { items: validatedItems },
    });
  });

  app.post('/api/colab/drive/download', async (req, res) => {
    const allowedBundles = new Set([
      'prism_and_companions',
      'prism_int8',
      'companions',
      'pika_loras',
      'anime_upscaler',
      'vfx_embeddings',
      'qwen3vl_q4_gguf',
    ]);
    const bundleId = typeof req.body?.bundleId === 'string' ? req.body.bundleId.trim() : '';
    if (!allowedBundles.has(bundleId)) {
      res.status(400).json({ error: 'Invalid model download bundle.' });
      return;
    }
    await proxyToColab(req, res, '/agent/drive/download', {
      method: 'POST',
      body: { bundleId },
    });
  });

  app.post('/api/colab/drive/stage-ssd', async (req, res) => {
    await proxyToColab(req, res, '/agent/drive/stage_ssd', {
      method: 'POST',
      body: {},
    });
  });

  // Reverse-proxy ComfyUI API endpoints through the Colab agent (/comfy/*)
  // Using app.use('/api/colab/comfy', ...) so Express 4 matches multi-segment paths like /upload/image cleanly.
  app.use('/api/colab/comfy', async (req, res) => {
    const rawSub = req.path || '/';
    const check = validateComfySubpath(rawSub);
    if (!check.valid || !check.cleanPath) {
      res.status(400).json({ error: check.error || 'Invalid ComfyUI path.' });
      return;
    }
    const qsIndex = req.originalUrl.indexOf('?');
    const querySuffix = qsIndex >= 0 ? req.originalUrl.slice(qsIndex) : '';
    const agentPath = `/comfy${check.cleanPath}${querySuffix}`;

    if (Buffer.isBuffer(req.body)) {
      await proxyToColab(req, res, agentPath, {
        method: req.method,
        rawBuffer: req.body,
        contentType: req.headers['content-type'],
      });
      return;
    }

    await proxyToColab(req, res, agentPath, {
      method: req.method,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : req.body,
    });
  });

  // ---------------------------------------------------------------------------
  // 1b. Qwen 4 A100 llama-server OpenAI Proxy Routes (SSRF-hardened)
  // ---------------------------------------------------------------------------
  app.get('/api/qwen/health', async (req, res) => {
    const creds = extractQwenTunnel(req);
    if (!creds.ok) {
      res.status(creds.status).json({ error: creds.error });
      return;
    }

    const headers: Record<string, string> = {};
    if (creds.apiKey) {
      headers.Authorization = `Bearer ${creds.apiKey}`;
    }

    try {
      const [healthRes, modelsRes] = await Promise.all([
        fetch(`${creds.tunnelUrl}/health`, {
          method: 'GET',
          headers,
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
        }),
        fetch(`${creds.tunnelUrl}/v1/models`, {
          method: 'GET',
          headers,
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
        }).catch(() => null),
      ]);

      const healthText = await healthRes.text();
      if (healthRes.status === 503) {
        let detail =
          'Qwen 4 tunnel is reachable, and Colab is still loading model weights into GPU VRAM. Retry in 15–30 seconds.';
        try {
          const parsed = JSON.parse(healthText) as { message?: string; phase?: string };
          if (typeof parsed?.message === 'string' && parsed.message.trim()) {
            detail = `Tunnel connected — Colab status: ${parsed.message.trim()}`;
          }
        } catch {
          // Non-JSON 503 from llama-server; use default message
        }
        res.status(503).json({ error: detail });
        return;
      }

      if (!healthRes.ok) {
        res.status(healthRes.status === 401 ? 401 : 502).json({
          error:
            healthRes.status === 401
              ? 'Qwen 4 server rejected authorization. Enter the API Key printed by Colab Cell 3.'
              : `Qwen 4 /health returned HTTP ${healthRes.status}: ${healthText.slice(0, 180)}`,
        });
        return;
      }

      let models: string[] = [];
      if (modelsRes && modelsRes.ok) {
        try {
          const parsed = (await modelsRes.json()) as {
            data?: Array<{ id?: string }>;
            models?: Array<{ name?: string; model?: string }>;
          };
          if (Array.isArray(parsed.data)) {
            models = parsed.data.map((m) => String(m.id || '')).filter(Boolean);
          } else if (Array.isArray(parsed.models)) {
            models = parsed.models.map((m) => String(m.name || m.model || '')).filter(Boolean);
          }
        } catch {
          // Non-fatal: health already succeeded
        }
      }

      res.json({
        healthy: true,
        statusText: healthText.trim().slice(0, 120) || 'ok',
        models,
        activeModel: models[0] || 'Qwen4-35B-A3B-abliterated',
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unable to reach Qwen 4 tunnel.';
      res.status(502).json({
        error: `Could not reach Qwen 4 llama-server at ${creds.tunnelUrl}. Verify Colab Cell 3 is running. (${message})`,
      });
    }
  });

  app.post('/api/qwen/chat', async (req, res) => {
    const creds = extractQwenTunnel(req);
    if (!creds.ok) {
      res.status(creds.status).json({ error: creds.error });
      return;
    }

    const rawMessages = req.body?.messages;
    if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
      res.status(400).json({ error: 'Provide at least one chat message.' });
      return;
    }

    const temperatureRaw = Number(req.body?.temperature);
    const temperature = Number.isFinite(temperatureRaw) ? Math.max(0, Math.min(2, temperatureRaw)) : 1.0;
    const maxTokensRaw = Number(req.body?.max_tokens);
    const max_tokens = Number.isFinite(maxTokensRaw) ? Math.max(64, Math.min(16384, Math.floor(maxTokensRaw))) : 4096;

    const payload: Record<string, unknown> = {
      model: typeof req.body?.model === 'string' && req.body.model.trim() ? req.body.model.trim() : 'qwen4',
      messages: rawMessages.slice(-40),
      temperature,
      max_tokens,
      stream: false,
    };

    if (req.body?.top_p !== undefined) {
      const v = Number(req.body.top_p);
      if (Number.isFinite(v)) payload.top_p = Math.max(0.05, Math.min(1, v));
    }
    if (req.body?.top_k !== undefined) {
      const v = Number(req.body.top_k);
      if (Number.isFinite(v)) payload.top_k = Math.max(0, Math.min(200, Math.floor(v)));
    }
    if (req.body?.min_p !== undefined) {
      const v = Number(req.body.min_p);
      if (Number.isFinite(v)) payload.min_p = Math.max(0, Math.min(1, v));
    }
    if (req.body?.presence_penalty !== undefined) {
      const v = Number(req.body.presence_penalty);
      if (Number.isFinite(v)) payload.presence_penalty = Math.max(-2, Math.min(2, v));
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (creds.apiKey) {
      headers.Authorization = `Bearer ${creds.apiKey}`;
    }

    try {
      const upstream = await fetch(`${creds.tunnelUrl}/v1/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        redirect: 'error',
        signal: AbortSignal.timeout(240000),
      });

      const contentType = upstream.headers.get('content-type') || 'application/json';
      const text = await upstream.text();
      res.status(upstream.status);
      res.setHeader('Content-Type', contentType);
      res.send(text);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Qwen 4 chat request failed.';
      res.status(502).json({
        error: `Qwen 4 request failed (${message}). Check /content/llama_server.log on Colab if generation timed out.`,
      });
    }
  });

  // ---------------------------------------------------------------------------
  // 2. Server-Side Gemini Interactions API Routes (Diagnostics & Prompt Directing)
  // ---------------------------------------------------------------------------
  app.post('/api/gemini/diagnose', async (req, res) => {
    try {
      const logs = typeof req.body?.logs === 'string' ? req.body.logs.slice(-24000) : '';
      const gpuName = typeof req.body?.gpuName === 'string' ? req.body.gpuName : 'Unknown GPU';
      const comfyFlags = Array.isArray(req.body?.comfyFlags) ? req.body.comfyFlags : [];
      const filePath = typeof req.body?.filePath === 'string' ? req.body.filePath : '';
      const fileContent = typeof req.body?.fileContent === 'string' ? req.body.fileContent.slice(0, 24000) : '';
      const userQuestion = typeof req.body?.userQuestion === 'string' ? req.body.userQuestion.trim() : '';

      if (!logs.trim() && !userQuestion) {
        res.status(400).json({ error: 'Provide Colab logs or a diagnostic question.' });
        return;
      }

      const ai = getGeminiClient();
      const prompt = [
        `Target Hardware: ${gpuName}`,
        `Active ComfyUI Launch Flags: ${comfyFlags.join(' ') || '(none)'}`,
        userQuestion ? `User Question: ${userQuestion}` : '',
        filePath ? `Inspected File (${filePath}):\n\`\`\`\n${fileContent}\n\`\`\`` : '',
        logs ? `Recent Colab / ComfyUI Logs:\n\`\`\`\n${logs}\n\`\`\`` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are an expert PyTorch, ComfyUI, and MiniMax H3 (Ref2VA) systems engineer debugging a Google Colab L4/A100 runtime. ' +
          'Analyze logs carefully—do not chase red herrings (note: 32000 Hz audio is natively valid for AAC; EINVAL 22 in avcodec_send_frame usually comes from NaN/Inf waveforms caused by FP16 DiT overflow or missing FP32 VAE; L4 24GB needs quantized FP8/INT8 pruned H3 checkpoints and --lowvram / --reserve-vram). ' +
          'Return concrete, actionable proposals confined to /content/ComfyUI/ or /content/h3_scripts/ paths, safe ComfyUI launch flags, or allowlisted pip packages / GitHub custom nodes.',
        input: prompt,
        generation_config: {
          thinking_level: 'high',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string', description: 'Short 1-2 sentence diagnosis headline.' },
              rootCause: { type: 'string', description: 'Detailed technical explanation of the exact root cause.' },
              severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
              affectedComponent: { type: 'string', description: 'Component name such as ComfyUI Audio Muxer, VRAM Allocator, or Custom Node.' },
              steps: {
                type: 'array',
                items: { type: 'string' },
                description: 'Ordered plain-language remediation steps.',
              },
              proposals: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    title: { type: 'string' },
                    rationale: { type: 'string' },
                    actionType: {
                      type: 'string',
                      enum: ['patch_file', 'restart_comfy', 'install_package', 'clone_node'],
                    },
                    filePath: { type: 'string' },
                    originalSnippet: { type: 'string' },
                    patchedSnippet: { type: 'string' },
                    newFileContent: { type: 'string' },
                    packageName: { type: 'string' },
                    repoUrl: { type: 'string' },
                    comfyOptions: {
                      type: 'object',
                      properties: {
                        vramMode: { type: 'string', enum: ['normalvram', 'lowvram', 'highvram'] },
                        bf16Unet: { type: 'boolean' },
                        fp32Vae: { type: 'boolean' },
                        fastMode: { type: 'boolean' },
                        useSageAttention: { type: 'boolean' },
                        reserveVramGb: { type: 'number' },
                        previewMethod: { type: 'string', enum: ['none', 'auto', 'latent2rgb'] },
                      },
                    },
                  },
                  required: ['id', 'title', 'rationale', 'actionType'],
                },
              },
            },
            required: ['summary', 'rootCause', 'severity', 'affectedComponent', 'steps', 'proposals'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty diagnostic response.' });
        return;
      }

      const diagnosis = JSON.parse(rawText);
      res.json(diagnosis);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gemini diagnosis request failed.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/gemini/direct-prompt', async (req, res) => {
    try {
      const idea = typeof req.body?.idea === 'string' ? req.body.idea.trim() : '';
      const rawMode = typeof req.body?.mode === 'string' ? req.body.mode.trim() : 'T2VA';
      const allowedModes = new Set(['T2VA', 'I2VA', 'FL2VA', 'L2VA', 'Ref2VA']);
      const mode = allowedModes.has(rawMode) ? rawMode : 'T2VA';
      const referenceTags = Array.isArray(req.body?.referenceTags)
        ? req.body.referenceTags.filter((t: unknown): t is string => typeof t === 'string')
        : [];
      const durationRaw = Number(req.body?.durationSeconds || 5);
      const durationSeconds = Number.isFinite(durationRaw) ? Math.max(4, Math.min(15, durationRaw)) : 5;
      const durationFormatted = durationSeconds.toFixed(2);

      if (!idea) {
        res.status(400).json({ error: 'Enter a scene idea or draft before asking Gemini to rewrite it into MiniMax H3 format.' });
        return;
      }

      const sharedRules = [
        'Write all sections in English. Preserve the original language only for spoken dialogue/lyrics inside <d>[Language] ...</d> and visible on-screen text inside English double quotes "...".',
        'Shots & cuts: [Shot 1] has NO timestamp. Every subsequent shot begins with a strictly increasing timestamp within the total duration: "[Shot N] At MM:SS.mmm, the camera cuts to ..." (or "the shot cuts to").',
        'Camera motion: Write naturally inside the shot using official terms (Zoom In/Out, Push In/Pull Out, Pan Left/Right, Truck Left/Right, Tilt Up/Down, Pedestal Up/Down, Arc Shot, Tracking Shot, Static Shot, Shake Slightly/Strongly, POV, Roll Clockwise/Counterclockwise) plus optional amplitude ("with small amplitude" / "with large amplitude") and speed ("at slow speed" / "at fast speed").',
        'Speakers & dialogue: Assign stable speaker IDs (S1), (S2) only to speaking/singing sources; compound (S1,S2) for unison. Place speaker identity, ID, action, and delivery outside <d>. Inside <d>, include only the language tag and exact spoken words: <d>[English] ...</d>. For voiceover use "says in an off-screen voiceover: <d>...</d> while his/her lips remain completely closed." Use <scenetrans> when speech crosses a cut and <cutoff> when truncated at the end.',
        'overall_soundscape: 1-4 English sentences summarizing ambient sound, physical action sounds, and non-verbal human sounds across the full video (no dialogue/singing here; use N/A only for complete silence).',
        'non_diegetic_music: 1-3 English sentences describing instrumentation, tempo, rhythm, and dynamics of audience-only background music (avoid abstract mood words; use N/A if none).',
        'Prefer concrete visual and audible details over vague buzzwords. Match the timeline strictly to the requested duration.',
      ].join('\n');

      const modeRules =
        mode === 'Ref2VA'
          ? [
              'TASK MODE: Full-Reference Mode (Ref2VA). Output EXACTLY six sections in this exact order:',
              '1. subject_definitions: Define each tracked <Subject N>, standalone frame-anchor <Picture N>, whole-video <Video N>, and <Audio N> on its own line. CRITICAL CHARACTER-SHEET RULE: If an image (including turnaround or expression sheets) only defines a character, outfit, prop, or style, merge it into `<Subject N>` (e.g. "<Subject 1> is the character shown in <Picture 1>...") and NEVER create a standalone `<Picture N>` line in subject_definitions or retention_analysis. Bind voice-timbre <Audio N> to the target speaker global ID like "<Audio 1> is the voice-timbre reference for <Subject 1> (S1).".',
              '2. summary: One short English paragraph starting with a square-bracketed task-type prefix combining only applicable types with " + " from: keyframe completion, reference generation, video editing, video continuation, audio reuse, audio reference (e.g., "[reference generation + audio reference] ...").',
              '3. retention_analysis: One line per label from subject_definitions. For <Subject N>/<Picture N>/<Video N> use ONLY one of: fully_preserved, partially_preserved, attribute_transfer, weak_reference (format: "<Subject 1> (appears in [Shot 1], [Shot 2]): fully_preserved - ..."). Use weak_reference on <Video N> for motion/camera-only transfer without copying its subject/background, and attribute_transfer on <Subject N> for character/outfit swaps. For <Audio N> use ONLY one of: fully_copy, partially_copy, reference, weak_reference. NEVER write speaker IDs like (S1) inside retention_analysis.',
              '4. detailed_description: Start with 1-2 English style-opening sentences BEFORE [Shot 1]. Then write detailed shot-by-shot descriptions ([Shot 1] with NO timestamp, [Shot 2] At MM:SS.mmm, ...) inserting <Subject N>, <Picture N>, <Video N>, and <Audio N> where they take effect. When a defined subject speaks, always pair both subject and speaker ID as "<Subject N> (Sx)" and close dialogue sentences cleanly with ., ?, or ! before </d>.',
              '5. overall_soundscape:',
              '6. non_diegetic_music:',
            ].join('\n')
          : [
              `TASK MODE: Base Mode (${mode}).`,
              mode === 'T2VA'
                ? 'Start directly with the three core fields (NO alignment line before integrated_multimodal_description).'
                : mode === 'I2VA'
                ? 'First line MUST be literally:\nFor the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.\nFollowed by one blank line, then the three core fields. Begin [Shot 1] from the composition/subject of <Picture 1> and develop forward.'
                : mode === 'FL2VA'
                ? `First line MUST be literally (replacing N with the final shot index, usually 1):\nHow the reference pictures align with the target video — Picture 1 (from Shot 1) aligns with the 0.00-second mark of the target video; Picture 2 (from Shot N) aligns with the ${durationFormatted}-second mark of the target video.\nFollowed by one blank line, then the three core fields. Favor a continuous single shot connecting Picture 1 to Picture 2.`
                : `First line MUST be literally (replacing N with the final shot index):\nHow the reference pictures align with the target video — <Picture 1> (from [Shot N]) aligns with the ${durationFormatted}-second mark of the target video.\nFollowed by one blank line, then the three core fields. Establish a plausible earlier state and converge smoothly onto <Picture 1> by the end.`,
              'Core fields MUST appear in this EXACT order with these EXACT labels (each separated by a blank line):',
              'integrated_multimodal_description: [Shot 1] <style>, <initial framing>... [Shot 2] At MM:SS.mmm, ...',
              'overall_soundscape: ...',
              'non_diegetic_music: ...',
            ].join('\n');

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction: `You are an official MiniMax H3 video & audio prompt writer following the exact MiniMax H3 prompt specification.\n\n${modeRules}\n\nSHARED RULES:\n${sharedRules}\n\nReturn ONLY the final formatted MiniMax H3 prompt text in the JSON "prompt" field (no markdown code fences, no commentary).`,
        input: `Requested Mode: ${mode}\nTarget Video Duration: ${durationFormatted} seconds\nAttached Reference Assets: ${referenceTags.length > 0 ? referenceTags.join(', ') : 'None attached yet'}\n\nUser Idea / Draft:\n${idea}`,
        generation_config: {
          thinking_level: 'medium',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              prompt: {
                type: 'string',
                description: 'The complete, ready-to-render MiniMax H3 prompt formatted strictly per the specification.',
              },
            },
            required: ['prompt'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini returned an empty prompt response.' });
        return;
      }

      const parsed = JSON.parse(rawText) as { prompt?: string };
      if (!parsed.prompt || !parsed.prompt.trim()) {
        res.status(502).json({ error: 'Gemini did not return a formatted MiniMax H3 prompt.' });
        return;
      }

      res.json({ prompt: parsed.prompt.trim(), mode });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gemini prompt rewriting failed.';
      res.status(500).json({ error: message });
    }
  });

  // ---------------------------------------------------------------------------
  // 3. Vite Dev Middleware / Production Static Serving
  // ---------------------------------------------------------------------------
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`H3 Colab Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
