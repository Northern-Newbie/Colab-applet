import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_H3_SETTINGS,
  buildAlignmentInstruction,
  buildOfficialH3Template,
  compileH3Prompt,
  compileStructuredH3Prompt,
  resolveDimensions,
  snapH3Frames,
  validateH3References,
  buildComfyH3Workflow,
  formatReferenceTag,
} from './h3WorkflowBuilder';
import type { ReferenceAsset } from '../types/studio';

test('buildAlignmentInstruction emits exact official base-en headers for I2VA, FL2VA, L2VA', () => {
  assert.equal(buildAlignmentInstruction('T2VA', 2, 5), '');
  assert.equal(buildAlignmentInstruction('Ref2VA', 2, 5), '');
  assert.equal(
    buildAlignmentInstruction('I2VA', 1, 5),
    'For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.'
  );
  assert.equal(
    buildAlignmentInstruction('FL2VA', 1, 8),
    'How the reference pictures align with the target video — Picture 1 (from Shot 1) aligns with the 0.00-second mark of the target video; Picture 2 (from Shot 1) aligns with the 8.00-second mark of the target video.'
  );
  assert.equal(
    buildAlignmentInstruction('L2VA', 2, 6),
    'How the reference pictures align with the target video — <Picture 1> (from [Shot 2]) aligns with the 6.00-second mark of the target video.'
  );
});

test('compileStructuredH3Prompt strictly follows official base-en and ref-en section orders', () => {
  const t2va = compileStructuredH3Prompt({ ...DEFAULT_H3_SETTINGS, promptMode: 'T2VA', useRawPrompt: false });
  assert.ok(t2va.startsWith('integrated_multimodal_description: [Shot 1]'));
  assert.ok(t2va.includes('[Shot 2] At 00:03.000,'));
  assert.ok(t2va.includes('\n\noverall_soundscape: '));
  assert.ok(t2va.includes('\n\nnon_diegetic_music: '));
  assert.ok(t2va.includes('<d>[English]'));

  const i2va = compileStructuredH3Prompt({ ...DEFAULT_H3_SETTINGS, promptMode: 'I2VA', useRawPrompt: false });
  assert.ok(
    i2va.startsWith(
      'For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.\n\nintegrated_multimodal_description:'
    )
  );

  const ref2va = compileStructuredH3Prompt({ ...DEFAULT_H3_SETTINGS, promptMode: 'Ref2VA', useRawPrompt: false });
  const sectionOrder = [
    'subject_definitions:',
    'summary:',
    'retention_analysis:',
    'detailed_description:',
    'overall_soundscape:',
    'non_diegetic_music:',
  ];
  let lastIdx = -1;
  for (const marker of sectionOrder) {
    const idx = ref2va.indexOf(marker);
    assert.ok(idx > lastIdx, `Expected ${marker} in official Ref2VA order`);
    lastIdx = idx;
  }
});

test('compileH3Prompt passes rawPrompt verbatim when useRawPrompt is true', () => {
  const custom = 'integrated_multimodal_description: [Shot 1] Custom verbatim prompt.\n\noverall_soundscape: N/A\n\nnon_diegetic_music: N/A';
  const compiled = compileH3Prompt({ ...DEFAULT_H3_SETTINGS, useRawPrompt: true, rawPrompt: custom });
  assert.equal(compiled, custom);

  const templateRef = buildOfficialH3Template('Ref2VA', 8, [
    { id: '1', kind: 'image', slotIndex: 1, name: 'hero.png', mimeType: 'image/png', sizeBytes: 100 },
    { id: '2', kind: 'audio', slotIndex: 1, name: 'voice.wav', mimeType: 'audio/wav', sizeBytes: 200 },
  ]);
  assert.ok(templateRef.includes('subject_definitions:'));
  assert.ok(templateRef.includes('<Audio 1>'));
  assert.ok(templateRef.includes('fully_preserved'));
});

test('resolveDimensions aligns width and height to multiples of 32', () => {
  const d169 = resolveDimensions('720p', '16:9');
  assert.equal(d169.width % 32, 0);
  assert.equal(d169.height % 32, 0);
  assert.ok(d169.width > d169.height);

  const d916 = resolveDimensions('720p', '9:16');
  assert.equal(d916.width % 32, 0);
  assert.equal(d916.height % 32, 0);
  assert.ok(d916.height > d916.width);
});

test('snapH3Frames enforces MiniMax H3 17k+5 frame grid with 107 frame minimum', () => {
  const f4 = snapH3Frames(4, 24);
  assert.equal(f4, 107);
  assert.equal(f4 % 17, 5);

  const f5 = snapH3Frames(5, 24);
  assert.equal(f5, 124);
  assert.equal(f5 % 17, 5);

  const f8 = snapH3Frames(8, 24);
  assert.equal(f8 % 17, 5);
  assert.ok(f8 >= 192);
});

test('validateH3References enforces MiniMax H3 9 image / 3 video / 3 audio limits', () => {
  const tenImages: ReferenceAsset[] = Array.from({ length: 10 }, (_, idx) => ({
    id: `img-${idx}`,
    kind: 'image',
    slotIndex: idx + 1,
    name: `char_${idx}.png`,
    mimeType: 'image/png',
    sizeBytes: 1024,
  }));
  assert.equal(validateH3References(tenImages).valid, false);
  assert.equal(validateH3References(tenImages.slice(0, 9)).valid, true);
  assert.equal(formatReferenceTag('image', 2), '<Picture 2>');
  assert.equal(formatReferenceTag('video', 1), '<Video 1>');
  assert.equal(formatReferenceTag('audio', 3), '<Audio 3>');
});

test('buildComfyH3Workflow wires official MiniMaxH3ReferenceToVideo PRISM graph and Pika Flex switching', () => {
  const assets: ReferenceAsset[] = [
    { id: '1', kind: 'image', slotIndex: 1, name: 'hero.png', mimeType: 'image/png', sizeBytes: 500 },
    { id: '2', kind: 'audio', slotIndex: 1, name: 'voice.wav', mimeType: 'audio/wav', sizeBytes: 900 },
  ];
  const graph = buildComfyH3Workflow(DEFAULT_H3_SETTINGS, assets);
  assert.equal(graph['1'].class_type, 'UNETLoader');
  assert.equal(graph['1'].inputs.unet_name, 'Minimax-h3_Singularity_x_10Eros-Max_PRISM_int8.safetensors');
  assert.equal(graph['2'].class_type, 'CLIPLoader');
  assert.equal(graph['2'].inputs.type, 'minimax');
  assert.equal(graph['4'].inputs.vae_name, 'minimax_h3_audio_vae_fp32.safetensors');
  assert.equal(graph['6'].class_type, 'MiniMaxLowVRAMAttention');
  assert.equal(graph['7'].class_type, 'MiniMaxChunkFeedForward');
  assert.equal(graph['50'].class_type, 'MiniMaxH3ReferenceToVideo');
  assert.deepEqual(graph['50'].inputs['ref_images.ref_image_0'], ['100', 0]);
  assert.deepEqual(graph['50'].inputs['ref_audios.ref_audio_0'], ['101', 0]);
  assert.equal(graph['53'].inputs.sampler_name, 'euler');
  assert.equal(graph['54'].class_type, 'BasicScheduler');
  assert.equal(graph['55'].class_type, 'SamplerCustomAdvanced');
  assert.equal(graph['58'].class_type, 'CreateVideo');
  assert.equal(graph['59'].class_type, 'SaveVideo');
  assert.equal(graph['59'].inputs.format, 'mp4');
  assert.equal(graph['59'].inputs['format.codec'], 'h264');

  const pikaGraph = buildComfyH3Workflow(
    { ...DEFAULT_H3_SETTINGS, loraName: 'pika_h3_flex_ref2va_v1_bf16.safetensors', loraStrength: 1.0 },
    assets
  );
  assert.equal(pikaGraph['5'].class_type, 'LoraLoaderModelOnly');
  assert.deepEqual(pikaGraph['6'].inputs.model, ['5', 0]);
  assert.equal(pikaGraph['53'].inputs.sampler_name, 'lcm');
  assert.equal(pikaGraph['54'].class_type, 'ManualSigmas');
});

test('buildComfyH3Workflow wires SageAttention patch, tunable LowVRAM chunks, and Lanczos/RealESRGAN 1080p post-DiT upscale', () => {
  const lanczosGraph = buildComfyH3Workflow(
    {
      ...DEFAULT_H3_SETTINGS,
      resolution: '480p',
      aspectRatio: '16:9',
      lowVramAttentionChunks: 0,
      useChunkFeedForward: false,
      useSageAttentionPatch: true,
      postUpscale: 'lanczos_1080p',
    },
    []
  );
  assert.equal(lanczosGraph['8'].class_type, 'MiniMaxH3MemoryEfficientSageAttentionPatch');
  assert.equal(lanczosGraph['6'], undefined, 'LowVRAMAttention should be omitted when chunks=0');
  assert.equal(lanczosGraph['7'], undefined, 'ChunkFeedForward should be omitted when disabled');
  assert.deepEqual(lanczosGraph['52'].inputs.model, ['8', 0]);
  assert.equal(lanczosGraph['62'].class_type, 'ImageScale');
  assert.equal(lanczosGraph['62'].inputs.width, 1920);
  assert.equal(lanczosGraph['62'].inputs.height, 1080);
  assert.deepEqual(lanczosGraph['58'].inputs.images, ['62', 0]);

  const animeGraph = buildComfyH3Workflow(
    {
      ...DEFAULT_H3_SETTINGS,
      resolution: '480p',
      aspectRatio: '9:16',
      lowVramAttentionChunks: 4,
      useChunkFeedForward: true,
      postUpscale: 'realesrgan_anime_1080p',
    },
    []
  );
  assert.equal(animeGraph['6'].inputs.head_chunks, 4);
  assert.equal(animeGraph['60'].class_type, 'UpscaleModelLoader');
  assert.equal(animeGraph['60'].inputs.model_name, 'RealESRGAN_x4plus_anime_6B.pth');
  assert.equal(animeGraph['61'].class_type, 'ImageUpscaleWithModel');
  assert.equal(animeGraph['62'].class_type, 'ImageScale');
  assert.equal(animeGraph['62'].inputs.width, 1080);
  assert.equal(animeGraph['62'].inputs.height, 1920);
  assert.deepEqual(animeGraph['58'].inputs.images, ['62', 0]);
});

test('buildComfyH3Workflow wires FlowMatch shift, FBCache, CFGGuider, GGUF CLIP, detail-blended upscale, and audio mastering', () => {
  const proGraph = buildComfyH3Workflow(
    {
      ...DEFAULT_H3_SETTINGS,
      resolution: '480p',
      aspectRatio: '16:9',
      cfg: 2.5,
      samplerName: 'res_multistep',
      schedulerName: 'manual',
      manualSigmas: '1.0, 0.85, 0.55, 0.25, 0.0',
      flowMatchShift: 5,
      fbCacheThreshold: 0.12,
      textEncoder: 'qwen3vl_32b_q4_k_m.gguf',
      postUpscale: 'realesrgan_blended_1080p',
      audioNormalize: true,
      audioGainDb: 3,
      lowVramAttentionChunks: 0,
      useChunkFeedForward: false,
    },
    []
  );
  assert.equal(proGraph['2'].class_type, 'CLIPLoaderGGUF');
  assert.equal(proGraph['9'].class_type, 'ModelSamplingSD3');
  assert.equal(proGraph['9'].inputs.shift, 5);
  assert.equal(proGraph['10'].class_type, 'ApplyFBCacheOnModel');
  assert.equal(proGraph['10'].inputs.object_to_patch, 'diffusion_model');
  assert.equal(proGraph['10'].inputs.residual_diff_threshold, 0.12);
  assert.equal(proGraph['49'].class_type, 'ConditioningZeroOut');
  assert.equal(proGraph['52'].class_type, 'CFGGuider');
  assert.equal(proGraph['52'].inputs.cfg, 2.5);
  assert.equal(proGraph['53'].inputs.sampler_name, 'res_multistep');
  assert.equal(proGraph['54'].class_type, 'ManualSigmas');
  assert.equal(proGraph['54'].inputs.sigmas, '1.0, 0.85, 0.55, 0.25, 0.0');
  assert.equal(proGraph['65'].class_type, 'ImageBlend');
  assert.equal(proGraph['65'].inputs.blend_factor, 0.65);
  assert.deepEqual(proGraph['58'].inputs.images, ['65', 0]);
  assert.equal(proGraph['66'].class_type, 'H3AudioNormalize');
  assert.equal(proGraph['67'].class_type, 'AudioAdjustVolume');
  assert.equal(proGraph['67'].inputs.volume, 3);
  assert.deepEqual(proGraph['58'].inputs.audio, ['67', 0]);

  const sharpGraph = buildComfyH3Workflow(
    {
      ...DEFAULT_H3_SETTINGS,
      postUpscale: 'lanczos_sharpen_1080p',
    },
    []
  );
  assert.equal(sharpGraph['62'].class_type, 'ImageScale');
  assert.equal(sharpGraph['63'].class_type, 'ImageSharpen');
  assert.deepEqual(sharpGraph['58'].inputs.images, ['63', 0]);
});

