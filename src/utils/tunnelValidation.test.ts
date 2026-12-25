import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateTunnelUrl,
  validateSessionToken,
  validateComfySubpath,
  validateColabProjectPath,
  validateDriveModelPath,
} from './tunnelValidation';

test('validateTunnelUrl accepts valid trycloudflare HTTPS URLs and normalizes trailing slashes', () => {
  const res = validateTunnelUrl('https://cool-river-alpha-99.trycloudflare.com///');
  assert.equal(res.valid, true);
  assert.equal(res.normalizedUrl, 'https://cool-river-alpha-99.trycloudflare.com');
});

test('validateTunnelUrl blocks HTTP, localhost, private IPs, and cloud metadata endpoints', () => {
  assert.equal(validateTunnelUrl('http://cool-river.trycloudflare.com').valid, false);
  assert.equal(validateTunnelUrl('https://127.0.0.1:8188').valid, false);
  assert.equal(validateTunnelUrl('https://localhost:8765').valid, false);
  assert.equal(validateTunnelUrl('https://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateTunnelUrl('https://192.168.1.50').valid, false);
  assert.equal(validateTunnelUrl('https://evil.example.com').valid, false);
  assert.equal(validateTunnelUrl('').valid, false);
});

test('validateSessionToken enforces minimum length and safe token characters', () => {
  assert.equal(validateSessionToken('short').valid, false);
  assert.equal(validateSessionToken('abc def 1234567890123456').valid, false);
  const ok = validateSessionToken('  h3_token_ABCDEF0123456789_-  ');
  assert.equal(ok.valid, true);
  assert.equal(ok.token, 'h3_token_ABCDEF0123456789_-');
});

test('validateComfySubpath blocks path traversal and disallowed characters', () => {
  assert.equal(validateComfySubpath('/prompt').valid, true);
  assert.equal(validateComfySubpath('object_info').cleanPath, '/object_info');
  assert.equal(validateComfySubpath('/../agent/health').valid, false);
  assert.equal(validateComfySubpath('//evil.com/x').valid, false);
});

test('validateColabProjectPath confines paths strictly to ComfyUI and h3_scripts', () => {
  assert.equal(validateColabProjectPath('/content/ComfyUI/main.py').valid, true);
  assert.equal(validateColabProjectPath('/content/h3_scripts/patch.py').valid, true);
  assert.equal(validateColabProjectPath('/etc/passwd').valid, false);
  assert.equal(validateColabProjectPath('/content/ComfyUI/../../etc/passwd').valid, false);
});

test('validateDriveModelPath confines model symlinks to MyDrive and valid weight extensions', () => {
  assert.equal(
    validateDriveModelPath('/content/drive/MyDrive/Prism/eromax_singularity.safetensors').valid,
    true
  );
  assert.equal(
    validateDriveModelPath('/content/drive/MyDrive/Prism/h3_prism.gguf').valid,
    true
  );
  assert.equal(
    validateDriveModelPath('/content/drive/MyDrive/notes.txt').valid,
    false
  );
  assert.equal(
    validateDriveModelPath('/content/drive/MyDrive/../../etc/passwd.safetensors').valid,
    false
  );
  assert.equal(validateDriveModelPath('/etc/shadow.safetensors').valid, false);
});

