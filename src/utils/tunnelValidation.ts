const ALLOWED_TUNNEL_SUFFIXES = [
  '.trycloudflare.com',
  '.ngrok-free.app',
  '.ngrok-free.dev',
  '.ngrok.io',
];

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  '::1',
  '[::1]',
  'metadata.google.internal',
  '169.254.169.254',
]);

const IPV4_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export interface TunnelValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  error?: string;
}

/**
 * Strictly validates a Colab tunnel URL to prevent SSRF against internal,
 * loopback, private network, or metadata endpoints.
 */
export function validateTunnelUrl(rawUrl: string): TunnelValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter the HTTPS tunnel URL printed by your Colab notebook.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Invalid URL format. Expected https://<subdomain>.trycloudflare.com' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only HTTPS tunnel URLs are allowed (plain HTTP is blocked).' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Tunnel URL must not embed credentials.' };
  }

  const hostname = parsed.hostname.toLowerCase();

  if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    return { valid: false, error: 'Local and internal network addresses are not permitted.' };
  }

  if (IPV4_PATTERN.test(hostname) || hostname.includes(':')) {
    return { valid: false, error: 'Direct IP addresses are blocked. Use your Cloudflare Tunnel hostname.' };
  }

  const isAllowedSuffix = ALLOWED_TUNNEL_SUFFIXES.some(
    (suffix) => hostname.endsWith(suffix) && hostname.length > suffix.length + 1
  );

  if (!isAllowedSuffix) {
    return {
      valid: false,
      error: 'Host must be a valid Cloudflare Quick Tunnel (*.trycloudflare.com) or ngrok HTTPS tunnel.',
    };
  }

  if (parsed.port && parsed.port !== '443') {
    return { valid: false, error: 'Custom ports are not allowed on tunnel URLs.' };
  }

  const normalizedUrl = `https://${hostname}`;
  return { valid: true, normalizedUrl };
}

/**
 * Validates the per-session Colab agent bearer token format.
 */
export function validateSessionToken(rawToken: string): { valid: boolean; token?: string; error?: string } {
  const token = rawToken.trim();
  if (token.length < 16) {
    return { valid: false, error: 'Session token must be at least 16 characters (copied from Cell 2 output).' };
  }
  if (!/^[A-Za-z0-9_\-.]+$/.test(token)) {
    return { valid: false, error: 'Session token contains invalid characters.' };
  }
  return { valid: true, token };
}

/**
 * Validates a relative ComfyUI API subpath before proxying.
 */
export function validateComfySubpath(subpath: string): { valid: boolean; cleanPath?: string; error?: string } {
  const normalized = subpath.startsWith('/') ? subpath : `/${subpath}`;
  if (normalized.includes('..') || normalized.includes('\\') || normalized.includes('@') || normalized.startsWith('//')) {
    return { valid: false, error: 'Invalid ComfyUI API path.' };
  }
  if (!/^\/[A-Za-z0-9_\-./]*$/.test(normalized)) {
    return { valid: false, error: 'ComfyUI path contains disallowed characters.' };
  }
  return { valid: true, cleanPath: normalized };
}

/**
 * Validates a file path requested for inspection/patching inside Colab.
 */
export function validateColabProjectPath(filePath: string): { valid: boolean; cleanPath?: string; error?: string } {
  const trimmed = filePath.trim();
  if (!trimmed || trimmed.includes('..') || trimmed.includes('\\') || trimmed.includes('\0')) {
    return { valid: false, error: 'Invalid file path.' };
  }
  const allowedPrefixes = ['/content/ComfyUI/', '/content/h3_scripts/'];
  if (!allowedPrefixes.some((prefix) => trimmed.startsWith(prefix))) {
    return {
      valid: false,
      error: 'File operations are strictly restricted to /content/ComfyUI/ and /content/h3_scripts/.',
    };
  }
  return { valid: true, cleanPath: trimmed };
}

export const ALLOWED_DRIVE_MODEL_CATEGORIES = new Set([
  'diffusion_models',
  'checkpoints',
  'vae',
  'text_encoders',
  'loras',
  'upscale_models',
  'embeddings',
]);

const ALLOWED_MODEL_EXTS = ['.safetensors', '.gguf', '.ckpt', '.pt', '.pth', '.bin', '.sft'];

/**
 * Strictly confines Google Drive model symlink sources to /content/drive/MyDrive/
 * with recognized weight file extensions.
 */
export function validateDriveModelPath(filePath: string): {
  valid: boolean;
  cleanPath?: string;
  error?: string;
} {
  const trimmed = filePath.trim();
  if (!trimmed || trimmed.includes('..') || trimmed.includes('\\') || trimmed.includes('\0')) {
    return { valid: false, error: 'Invalid Google Drive file path.' };
  }
  if (!trimmed.startsWith('/content/drive/MyDrive/')) {
    return {
      valid: false,
      error: 'Model source path must reside inside /content/drive/MyDrive/.',
    };
  }
  const lower = trimmed.toLowerCase();
  if (!ALLOWED_MODEL_EXTS.some((ext) => lower.endsWith(ext))) {
    return {
      valid: false,
      error: 'Only model weight files (.safetensors, .gguf, .ckpt, .pt, .pth, .bin, .sft) can be linked.',
    };
  }
  return { valid: true, cleanPath: trimmed };
}

