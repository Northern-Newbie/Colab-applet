import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_QWEN4_CONFIG,
  L4_DEFAULT_QWEN4_CONFIG,
  QWEN4_HF_REPO,
  QWEN4_MMPROJ_PATH,
  QWEN4_MODEL_SOURCES,
  buildQwen4LlamaServerArgs,
  estimateQwen4Memory,
  generateQwen4DriveCell,
  generateQwen4LaunchCell,
  generateQwen4NotebookJson,
  generateQwen4SetupPython,
  generateQwen4TunnelCell,
  getQwen4PresetConfig,
  getQwen4SourcePresetConfig,
  normalizeQwen4Config,
} from './qwen4NotebookGenerator';
import {
  buildQwen4DirectorMessages,
  buildSandboxQwen4Reply,
  getQwen4SamplingParams,
  looksLikeH3Prompt,
  parseQwen4ChatResponse,
} from './qwen4Director';
import { formatKnowledgeContextBlock } from './qwen4KnowledgeBase';
import { computeScaledDimensions } from './imageResize';

test('generateQwen4NotebookJson produces valid 5-cell notebooks across HauhauCS A100, Heretic v3 L4, and Legacy huihui-ai in exact Drive -> Tunnel -> Write -> Load order', () => {
  const legacyCfg = getQwen4SourcePresetConfig('huihui_legacy', DEFAULT_QWEN4_CONFIG);

  for (const cfg of [DEFAULT_QWEN4_CONFIG, L4_DEFAULT_QWEN4_CONFIG, legacyCfg]) {
    const nb = generateQwen4NotebookJson(cfg);
    assert.equal(nb.nbformat, 4);
    const meta = nb.metadata as Record<string, unknown>;
    const colab = meta.colab as Record<string, unknown>;
    assert.equal(colab.gpuType, cfg.gpuPreset);
    assert.equal(colab.machine_shape, 'hm');
    assert.equal(meta.accelerator, 'GPU');

    const cells = nb.cells as Array<{ cell_type: string; source: string[] }>;
    assert.equal(cells.length, 5);
    assert.equal(cells[0].cell_type, 'markdown');

    const c1 = cells[1].source.join('');
    const c2 = cells[2].source.join('');
    const c3 = cells[3].source.join('');
    const c4 = cells[4].source.join('');

    // Cell 1: Mount Google Drive FIRST
    assert.ok(c1.includes("drive.mount('/content/drive'"));
    assert.ok(!c1.includes('cloudflared'));

    // Cell 2: Establish Cloudflare tunnel BEFORE downloading/loading Qwen 4
    assert.ok(c2.includes('cloudflared-linux-amd64'));
    assert.ok(c2.includes('qwen4_status_stub.py'));
    assert.ok(c2.includes('Connection", "close"'));
    assert.ok(c2.includes('trycloudflare'));
    assert.ok(!c2.includes('hf_hub_download'));
    assert.ok(!c2.includes('colab_qwen4_setup.py'));

    // Cell 3: Write setup/loader script strictly starting with %%writefile on line 1
    assert.ok(c3.startsWith('%%writefile /content/colab_qwen4_setup.py\n'));

    // Cell 4: Check Drive, download if missing, zero-stall eager load & boot
    assert.ok(c4.includes('python3", "/content/colab_qwen4_setup.py"'));
  }
});

test('A100 default boots HauhauCS Balanced Q4_K_P at 262k with MTP, KV slot caching, large batch, and Heretic v3 L4 auto-fallback', () => {
  assert.equal(DEFAULT_QWEN4_CONFIG.gpuPreset, 'A100');
  assert.equal(DEFAULT_QWEN4_CONFIG.modelSource, 'hauhaucs_balanced');
  assert.equal(DEFAULT_QWEN4_CONFIG.quant, 'Q4_K_P');
  assert.equal(DEFAULT_QWEN4_CONFIG.contextSize, 262144);
  assert.equal(DEFAULT_QWEN4_CONFIG.kvCacheQuant, 'q8_0');
  assert.equal(DEFAULT_QWEN4_CONFIG.enableMtpSpeculative, true);
  assert.equal(DEFAULT_QWEN4_CONFIG.visionMaxDimension, 1280);

  const py = generateQwen4SetupPython(DEFAULT_QWEN4_CONFIG);
  assert.ok(py.includes(QWEN4_MODEL_SOURCES.hauhaucs_balanced.repoId));
  assert.ok(py.includes('Qwen4-35B-A3B-Uncensored-HauhauCS-Balanced-Q4_K_P.gguf'));
  assert.ok(py.includes('mmproj-Qwen4-35B-A3B-Uncensored-HauhauCS-Balanced-f16.gguf'));
  assert.ok(py.includes('CONTEXT_SIZE = 262144'));
  assert.ok(py.includes('ENABLE_MTP_SPEC = True'));
  assert.ok(py.includes('--spec-type'));
  assert.ok(py.includes('draft-mtp'));
  assert.ok(py.includes('--slot-save-path'));
  assert.ok(py.includes('"-b", str(BATCH_SIZE)'));
  assert.ok(py.includes('BATCH_SIZE = 4096'));
  assert.ok(py.includes('UBATCH_SIZE = 2048'));
  assert.ok(py.includes('"--temp", "1.0" if REASONING_MODE != "off" else "0.7"'));
  assert.ok(py.includes('"--presence-penalty", "0.0" if REASONING_MODE != "off" else "1.5"'));
  // Drive-first + zero-stall loading + atomic .part copy + HF .cache cleanup
  assert.ok(py.includes('[DRIVE HIT]'));
  assert.ok(py.includes('def fast_buffered_copy('));
  assert.ok(py.includes('tmp = dst + ".part"'));
  assert.ok(py.includes('os.replace(tmp, dst)'));
  assert.ok(py.includes('ThreadPoolExecutor'));
  assert.ok(py.includes('POSIX_FADV_WILLNEED'));
  assert.ok(py.includes('def stop_status_stub()'));
  assert.ok(py.includes('"--no-mmap" if use_eager_no_mmap else "--mmap"'));
  assert.ok(py.includes('def warmup_running_server('));
  // Auto-fallback to Heretic v3 GSQ-RCO-IQ3_XXS + asymmetric KV when Colab assigns L4
  assert.ok(py.includes('OS-Software/Qwen4-35B-A3B-Uncensored-Heretic-v3-GGUF'));
  assert.ok(py.includes('GSQ-RCO-IQ3_XXS'));
  assert.ok(py.includes('AUTO_FALLBACK_L4 = True'));
});

test('L4 default boots Heretic v3 GSQ-RCO-IQ3_XXS (2 shards) at 262k with asymmetric Q8 K / Q4 V KV cache and MTP', () => {
  assert.equal(L4_DEFAULT_QWEN4_CONFIG.gpuPreset, 'L4');
  assert.equal(L4_DEFAULT_QWEN4_CONFIG.modelSource, 'heretic_v3');
  assert.equal(L4_DEFAULT_QWEN4_CONFIG.quant, 'GSQ-RCO-IQ3_XXS');
  assert.equal(L4_DEFAULT_QWEN4_CONFIG.contextSize, 262144);
  assert.equal(L4_DEFAULT_QWEN4_CONFIG.kvCacheQuant, 'q8_k_q4_v');
  assert.equal(L4_DEFAULT_QWEN4_CONFIG.enableMtpSpeculative, true);

  const pyL4 = generateQwen4SetupPython(L4_DEFAULT_QWEN4_CONFIG);
  assert.ok(pyL4.includes(QWEN4_MODEL_SOURCES.heretic_v3.repoId));
  assert.ok(pyL4.includes('Qwen4-35B-A3B-Uncensored-Heretic-v3-GSQ-RCO-IQ3_XXS-00001-of-00002.gguf'));
  assert.ok(pyL4.includes('Qwen4-35B-A3B-Uncensored-Heretic-v3-GSQ-RCO-IQ3_XXS-00002-of-00002.gguf'));
  assert.ok(pyL4.includes('mmproj-Qwen4-35B-A3B-BF16.gguf'));
  assert.ok(pyL4.includes('KV_CACHE_K = "q8_0"'));
  assert.ok(pyL4.includes('KV_CACHE_V = "q4_0"'));
  assert.ok(pyL4.includes('BATCH_SIZE = 2048'));
  assert.ok(pyL4.includes('UBATCH_SIZE = 1024'));
  assert.ok(!pyL4.includes('[Qwen4 A100]'));
});

test('Legacy huihui-ai source preserves unsloth/ path, legacy flat Drive cache lookup, and disables MTP', () => {
  const legacyA100 = getQwen4SourcePresetConfig('huihui_legacy', DEFAULT_QWEN4_CONFIG);
  assert.equal(legacyA100.modelSource, 'huihui_legacy');
  assert.equal(legacyA100.quant, 'UD-Q4_K_M');
  assert.equal(legacyA100.enableMtpSpeculative, false);

  const pyLegacy = generateQwen4SetupPython(legacyA100);
  assert.ok(pyLegacy.includes(QWEN4_HF_REPO));
  assert.ok(pyLegacy.includes(`MMPROJ_PATH = "${QWEN4_MMPROJ_PATH}"`));
  assert.ok(pyLegacy.includes('ENABLE_MTP_SPEC = False'));
  assert.ok(pyLegacy.includes('legacy_drive_dir'));

  const argsLegacy = buildQwen4LlamaServerArgs(legacyA100);
  assert.ok(!argsLegacy.includes('--spec-type'));
});

test('estimateQwen4Memory validates 262k VRAM & RAM budgets for HauhauCS A100 and Heretic v3 L4', () => {
  const a100Default = estimateQwen4Memory(DEFAULT_QWEN4_CONFIG);
  assert.equal(a100Default.status, 'ok');
  assert.equal(a100Default.vramLimitGiB, 38.5);
  assert.ok(a100Default.vramUsedGiB < 34.0);
  assert.ok(a100Default.hostRamUsedGiB > 20.0 && a100Default.hostRamUsedGiB < 35.0);

  const l4Default = estimateQwen4Memory(L4_DEFAULT_QWEN4_CONFIG);
  assert.ok(l4Default.status === 'ok' || l4Default.status === 'tight');
  assert.equal(l4Default.vramLimitGiB, 22.5);
  assert.ok(l4Default.vramUsedGiB < 22.5);
  assert.ok(l4Default.hostRamUsedGiB < 20.0);

  const l4NoOffload = estimateQwen4Memory({
    ...L4_DEFAULT_QWEN4_CONFIG,
    offloadEngramToCpu: false,
  });
  assert.equal(l4NoOffload.status, 'oom');
  assert.ok(l4NoOffload.note.includes('Engram CPU offload'));

  const l4WithA100Quant = estimateQwen4Memory({
    ...L4_DEFAULT_QWEN4_CONFIG,
    modelSource: 'hauhaucs_balanced',
    quant: 'Q4_K_P',
  });
  assert.equal(l4WithA100Quant.status, 'oom');

  const switchedL4 = getQwen4PresetConfig('L4', { driveCacheFolder: 'custom/q4', requireApiKey: true });
  assert.equal(switchedL4.gpuPreset, 'L4');
  assert.equal(switchedL4.modelSource, 'heretic_v3');
  assert.equal(switchedL4.quant, 'GSQ-RCO-IQ3_XXS');
  assert.equal(switchedL4.kvCacheQuant, 'q8_k_q4_v');
  assert.equal(switchedL4.contextSize, 262144);
  assert.equal(switchedL4.driveCacheFolder, 'custom/q4');
  assert.equal(switchedL4.requireApiKey, true);
});

test('normalizeQwen4Config safely migrates old saved configs to split defaults and fixes invalid source/quant combos', () => {
  // Old saved config before modelSource existed upgrades smoothly to HauhauCS A100 while preserving preferences
  const migratedOld = normalizeQwen4Config({
    gpuPreset: 'A100',
    quant: 'UD-Q4_K_M',
    contextSize: 128000,
    kvCacheQuant: 'q8_0',
    driveCacheFolder: 'custom/qwen',
  });
  assert.equal(migratedOld.modelSource, 'hauhaucs_balanced');
  assert.equal(migratedOld.quant, 'Q4_K_P');
  assert.equal(migratedOld.contextSize, 262144);
  assert.equal(migratedOld.enableMtpSpeculative, true);
  assert.equal(migratedOld.visionMaxDimension, 1280);
  assert.equal(migratedOld.driveCacheFolder, 'custom/qwen');

  // Explicit huihui_legacy choice is preserved with MTP disabled
  const explicitLegacy = normalizeQwen4Config({
    gpuPreset: 'A100',
    modelSource: 'huihui_legacy',
    quant: 'UD-Q4_K_M',
  });
  assert.equal(explicitLegacy.modelSource, 'huihui_legacy');
  assert.equal(explicitLegacy.quant, 'UD-Q4_K_M');
  assert.equal(explicitLegacy.enableMtpSpeculative, false);

  // Mismatched source + quant auto-snaps to valid quant for the chosen source
  const fixedMismatch = normalizeQwen4Config({
    gpuPreset: 'L4',
    modelSource: 'heretic_v3',
    quant: 'Q4_K_P',
  });
  assert.equal(fixedMismatch.modelSource, 'heretic_v3');
  assert.equal(fixedMismatch.quant, 'GSQ-RCO-IQ3_XXS');
});

test('buildQwen4LlamaServerArgs reflects asymmetric KV cache, MTP, KV slots, and batch size flags', () => {
  const argsL4 = buildQwen4LlamaServerArgs(L4_DEFAULT_QWEN4_CONFIG);
  assert.ok(argsL4.includes('--no-mmap'));
  assert.ok(argsL4.includes('--cache-type-k'));
  assert.equal(argsL4[argsL4.indexOf('--cache-type-k') + 1], 'q8_0');
  assert.equal(argsL4[argsL4.indexOf('--cache-type-v') + 1], 'q4_0');
  assert.equal(argsL4[argsL4.indexOf('-c') + 1], '262144');
  assert.equal(argsL4[argsL4.indexOf('-b') + 1], '2048');
  assert.equal(argsL4[argsL4.indexOf('-ub') + 1], '1024');
  assert.ok(argsL4.includes('--spec-type'));
  assert.ok(argsL4.includes('draft-mtp'));
  assert.ok(argsL4.includes('--slot-save-path'));
  assert.ok(argsL4.includes('per_layer_token_embd=CPU'));

  const argsA100 = buildQwen4LlamaServerArgs({
    ...DEFAULT_QWEN4_CONFIG,
    loadStrategy: 'nvme_mmap',
    enableMtpSpeculative: false,
    reasoning: 'off',
  });
  assert.ok(argsA100.includes('--mmap'));
  assert.ok(!argsA100.includes('--no-mmap'));
  assert.ok(!argsA100.includes('--spec-type'));
  assert.equal(argsA100[argsA100.indexOf('-b') + 1], '4096');
  assert.equal(argsA100[argsA100.indexOf('-ub') + 1], '2048');
});

test('generateQwen4TunnelCell & generateQwen4LaunchCell produce clean tunnel-first cells and sanitize Drive path', () => {
  const tunnelCell = generateQwen4TunnelCell(L4_DEFAULT_QWEN4_CONFIG);
  assert.ok(tunnelCell.includes('cloudflared-linux-amd64'));
  assert.ok(tunnelCell.includes('--no-autoupdate'));
  assert.ok(tunnelCell.includes('"http2"'));
  assert.ok(tunnelCell.includes('trycloudflare'));
  assert.ok(tunnelCell.includes('qwen4_status_stub.py'));
  assert.ok(!tunnelCell.includes('localtunnel'));

  const launchCell = generateQwen4LaunchCell(L4_DEFAULT_QWEN4_CONFIG);
  assert.ok(launchCell.includes('Eager Resident --no-mmap'));
  assert.ok(launchCell.includes('colab_qwen4_setup.py'));

  const driveCell = generateQwen4DriveCell({
    ...DEFAULT_QWEN4_CONFIG,
    driveCacheFolder: '../../etc/passwd',
  });
  assert.ok(!driveCell.includes('..'));
});

test('deterministic KV prefix caching keeps system prompt & knowledge block byte-identical across duration, mode, and doc order changes', () => {
  const knowledgeA = formatKnowledgeContextBlock([
    { title: 'SHORTHAND.md', content: 'Rule B' },
    { title: 'QWEN.md', content: 'Rule A' },
  ]);
  const knowledgeB = formatKnowledgeContextBlock([
    { title: 'QWEN.md', content: 'Rule A' },
    { title: 'SHORTHAND.md', content: 'Rule B' },
  ]);
  assert.equal(knowledgeA, knowledgeB);

  const msgs5sRef = buildQwen4DirectorMessages({
    idea: 'Samurai duels in rain',
    mode: 'Ref2VA',
    durationSeconds: 5,
    referenceTags: ['<Picture 1> (hero.png)'],
    imageDataUrls: ['data:image/png;base64,iVBORw0KGgo='],
    knowledgeContext: knowledgeA,
  });
  const msgs10sFl = buildQwen4DirectorMessages({
    idea: 'Samurai duels in rain',
    mode: 'FL2VA',
    durationSeconds: 10,
    knowledgeContext: knowledgeB,
  });

  // System prompt prefix MUST be 100% byte-identical for KV cache hit!
  assert.equal(msgs5sRef[0].content, msgs10sFl[0].content);
  assert.ok(String(msgs5sRef[0].content).includes('CRITICAL CHARACTER-SHEET RULE'));

  // Dynamic duration & alignment live in the user turn instead
  assert.ok(String(msgs10sFl[1].content).includes('Duration: 10.00s'));
  assert.ok(String(msgs10sFl[1].content).includes('aligns with the 10.00-second mark'));
  assert.ok(Array.isArray(msgs5sRef[1].content));
  const parts = msgs5sRef[1].content as Array<{ type: string }>;
  assert.equal(parts.length, 2);
  assert.equal(parts[1].type, 'image_url');
});

test('getQwen4SamplingParams returns official Qwen 4 thinking and non-thinking presets', () => {
  const thinking = getQwen4SamplingParams('on');
  assert.deepEqual(thinking, {
    temperature: 1.0,
    top_p: 0.95,
    top_k: 20,
    min_p: 0.0,
    presence_penalty: 0.0,
  });

  const nonThinking = getQwen4SamplingParams('off');
  assert.deepEqual(nonThinking, {
    temperature: 0.7,
    top_p: 0.8,
    top_k: 20,
    min_p: 0.0,
    presence_penalty: 1.5,
  });
});

test('computeScaledDimensions caps longest edge at 1280px while preserving aspect ratio', () => {
  assert.deepEqual(computeScaledDimensions(2560, 1440, 1280), {
    width: 1280,
    height: 720,
    originalWidth: 2560,
    originalHeight: 1440,
    resized: true,
  });
  assert.deepEqual(computeScaledDimensions(1500, 3000, 1280), {
    width: 640,
    height: 1280,
    originalWidth: 1500,
    originalHeight: 3000,
    resized: true,
  });
  assert.deepEqual(computeScaledDimensions(1024, 768, 1280), {
    width: 1024,
    height: 768,
    originalWidth: 1024,
    originalHeight: 768,
    resized: false,
  });
  assert.deepEqual(computeScaledDimensions(3840, 2160, 0), {
    width: 3840,
    height: 2160,
    originalWidth: 3840,
    originalHeight: 2160,
    resized: false,
  });
});

test('parseQwen4ChatResponse & buildSandboxQwen4Reply work cleanly with new defaults', () => {
  const fromField = parseQwen4ChatResponse({
    model: 'qwen4-hauhaucs',
    choices: [
      {
        message: {
          reasoning_content: 'Step 1: check character sheet.',
          content: '```text\nsubject_definitions:\n<Subject 1> is hero.\n```',
        },
      },
    ],
  });
  assert.equal(fromField.reasoning, 'Step 1: check character sheet.');
  assert.equal(fromField.content, 'subject_definitions:\n<Subject 1> is hero.');

  const reply = buildSandboxQwen4Reply({
    prompt: 'Cyberpunk courier leaping across rooftops',
    isDirectorMode: true,
    mode: 'Ref2VA',
    durationSeconds: 6,
    attachmentCount: 1,
    gpuPreset: 'L4',
    quant: 'GSQ-RCO-IQ3_XXS',
    contextSize: 262144,
  });
  assert.ok(reply.model.includes('GSQ-RCO-IQ3_XXS'));
  assert.ok(reply.reasoning.length > 20);
  assert.equal(looksLikeH3Prompt(reply.content), true);
});
