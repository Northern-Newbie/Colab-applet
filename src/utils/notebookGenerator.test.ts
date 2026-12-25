import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_NOTEBOOK_CONFIG,
  generateBootstrapCell1,
  generateBootstrapCell2,
  generateColabAgentPython,
  generateColabNotebookJson,
} from './notebookGenerator';

test('generateColabAgentPython includes cryptographic token check, path confinement, Drive scanner, and zero shell=True', () => {
  const py = generateColabAgentPython(DEFAULT_NOTEBOOK_CONFIG);
  assert.ok(py.includes('from __future__ import annotations'), 'must support older Python typing syntax');
  assert.ok(py.includes('hmac.compare_digest'), 'must use constant-time token comparison');
  assert.ok(py.includes('os.path.realpath'), 'must normalize paths with realpath');
  assert.ok(py.includes('shell=False'), 'must use parameterized subprocess with shell=False');
  assert.equal(py.includes('shell=True'), false, 'must never invoke shell=True');
  assert.ok(py.includes('--bf16-unet'), 'must default to native BF16 UNet on Colab L4/A100');
  assert.ok(py.includes('--fast'), 'must default to --fast mode for Ada Lovelace throughput');
  assert.ok(py.includes('--use-sage-attention'), 'must support --use-sage-attention launch flag');
  assert.ok(py.includes('/agent/drive/scan'), 'must expose Google Drive model scan endpoint');
  assert.ok(py.includes('/agent/drive/link'), 'must expose Google Drive model symlink endpoint');
  assert.ok(py.includes('/agent/drive/download'), 'must expose Hugging Face to Drive download endpoint');
  assert.ok(py.includes('/agent/drive/stage_ssd'), 'must expose local NVMe SSD weight staging endpoint');
  assert.ok(py.includes('RealESRGAN_x4plus_anime_6B.pth'), 'must include RealESRGAN anime upscaler bundle');
  assert.ok(
    py.includes('OliviaRossi/Minimax-h3_Singularity-x-10Eros-Max_PRISM'),
    'must include PRISM INT8 Hugging Face repo'
  );
  assert.ok(py.includes('extra_model_paths.yaml'), 'must write ComfyUI extra_model_paths.yaml');
  assert.ok(py.includes('is_default: false'), 'must let local NVMe models take precedence over Drive FUSE');
  assert.ok(py.includes('HF_XET_HIGH_PERFORMANCE'), 'must enable HF Xet fast transfers');
  assert.ok(py.includes('fp8_matrix_mult'), 'must support --fast fp8_matrix_mult on L4 Ada');
  assert.ok(py.includes('Comfy-WaveSpeed'), 'must support Comfy-WaveSpeed First-Block Cache');
  assert.ok(py.includes('ComfyUI-GGUF'), 'must install ComfyUI-GGUF for Qwen3-VL GGUF text encoders');
  assert.ok(py.includes('H3AudioNormalize'), 'must include H3AudioNormalize custom node');
  assert.ok(py.includes('minimaxh3_bullet_time.safetensors'), 'must include official 10 VFX embeddings bundle');
  assert.ok(py.includes('qwen3vl_32b_minimax_h3-Q4_K_M.gguf'), 'must include lighter Qwen3-VL Q4_K_M GGUF bundle');
  assert.ok(py.includes('embeddings: embeddings/'), 'must map embeddings/ in extra_model_paths.yaml');
  assert.ok(py.includes('"1.3.2"'), 'must report updated agent version 1.3.2');
});

test('generateBootstrapCell1 places %%writefile strictly on line 1', () => {
  const cell = generateBootstrapCell1({ ...DEFAULT_NOTEBOOK_CONFIG, enableDriveCache: true });
  assert.ok(cell.startsWith('%%writefile /content/colab_h3_agent.py\n'), '%%writefile must be on line 1');
});

test('generateBootstrapCell2 uses pure Python background launcher with health check and HTTP/2 fallback', () => {
  const launcher = generateBootstrapCell2(DEFAULT_NOTEBOOK_CONFIG);
  assert.equal(launcher.includes('%%bash'), false, 'must not rely on blocking %%bash magic');
  assert.ok(launcher.includes('start_new_session=True'), 'must detach background services cleanly');
  assert.ok(launcher.includes('/agent/health'), 'must verify local agent health before starting tunnel');
  assert.ok(launcher.includes('--no-autoupdate'), 'must pass --no-autoupdate to cloudflared');
  assert.ok(launcher.includes('protocol="http2"'), 'must retry with HTTP/2 if QUIC stalls');
  assert.ok(launcher.includes('https://api.'), 'must filter out api.trycloudflare.com');
});

test('generateColabNotebookJson outputs valid Jupyter nbformat 4 structure for L4 and A100', () => {
  const nbL4 = generateColabNotebookJson({ ...DEFAULT_NOTEBOOK_CONFIG, gpuPreset: 'L4', enableDriveCache: true });
  assert.equal(nbL4.nbformat, 4);
  assert.equal((nbL4.metadata.colab as { gpuType: string }).gpuType, 'L4');
  assert.equal(nbL4.cells.length, 4);
  assert.ok(nbL4.cells[1].source.join('').includes("drive.mount('/content/drive')"));
  assert.ok(nbL4.cells[2].source[0].startsWith('%%writefile /content/colab_h3_agent.py'));
  assert.equal(nbL4.cells[3].source[0].includes('%%bash'), false);

  const nbA100 = generateColabNotebookJson({
    ...DEFAULT_NOTEBOOK_CONFIG,
    gpuPreset: 'A100',
    enableDriveCache: false,
  });
  assert.equal((nbA100.metadata.colab as { gpuType: string }).gpuType, 'A100');
  assert.equal(nbA100.cells[1].source.join('').includes('drive.mount'), false);
});

