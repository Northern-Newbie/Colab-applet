import type { H3GenerationSettings, H3PromptMode, ReferenceAsset } from '../types/studio';

export const H3_REFERENCE_LIMITS = {
  image: 9,
  video: 3,
  audio: 3,
} as const;

export const H3_CAMERA_MOTIONS = [
  'The camera holds a static shot.',
  'The camera pushes in with small amplitude at slow speed.',
  'The camera pulls out with small amplitude at slow speed.',
  'The camera trucks right with small amplitude at slow speed.',
  'The camera trucks left with small amplitude at slow speed.',
  'The camera pans right with small amplitude at slow speed.',
  'The camera pans left with small amplitude at slow speed.',
  'The camera tilts up with small amplitude at slow speed.',
  'The camera tilts down with small amplitude at slow speed.',
  'The camera zooms in with small amplitude at slow speed.',
  'The camera follows the subject in a smooth tracking shot.',
  'The camera moves in an arc shot around the subject at slow speed.',
] as const;

export function formatReferenceTag(kind: ReferenceAsset['kind'], slotIndex: number): string {
  if (kind === 'image') return `<Picture ${slotIndex}>`;
  if (kind === 'video') return `<Video ${slotIndex}>`;
  return `<Audio ${slotIndex}>`;
}

export function snapH3Frames(durationSeconds: number, fps = 24): number {
  const raw = Math.max(107, Math.round(durationSeconds * fps));
  return Math.max(107, raw + ((5 - (raw % 17)) % 17));
}

export function resolveDimensions(
  resolution: H3GenerationSettings['resolution'],
  aspectRatio: H3GenerationSettings['aspectRatio']
): { width: number; height: number } {
  const shortEdge = resolution === '480p' ? 480 : resolution === '768p' ? 768 : 704;
  if (aspectRatio === '1:1') {
    const dim = Math.round(shortEdge / 32) * 32;
    return { width: dim, height: dim };
  }
  const longEdge = Math.round(((shortEdge * 16) / 9) / 32) * 32;
  const alignedShort = Math.round(shortEdge / 32) * 32;
  return aspectRatio === '16:9'
    ? { width: longEdge, height: alignedShort }
    : { width: alignedShort, height: longEdge };
}

export function resolveUpscaleDimensions(
  aspectRatio: H3GenerationSettings['aspectRatio']
): { width: number; height: number } {
  if (aspectRatio === '1:1') return { width: 1088, height: 1088 };
  return aspectRatio === '16:9' ? { width: 1920, height: 1080 } : { width: 1080, height: 1920 };
}

/**
 * Returns the exact Part One keyframe alignment line required by the official
 * MiniMax H3 Video Prompt Writing Guide (base-en).
 */
export function buildAlignmentInstruction(
  mode: H3PromptMode,
  finalShotIndex: number,
  durationSeconds: number
): string {
  const safeN = Math.max(1, Math.floor(finalShotIndex));
  const dur = Math.max(4, durationSeconds).toFixed(2);
  if (mode === 'I2VA') {
    return 'For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.';
  }
  if (mode === 'FL2VA') {
    return `How the reference pictures align with the target video — Picture 1 (from Shot 1) aligns with the 0.00-second mark of the target video; Picture 2 (from Shot ${safeN}) aligns with the ${dur}-second mark of the target video.`;
  }
  if (mode === 'L2VA') {
    return `How the reference pictures align with the target video — <Picture 1> (from [Shot ${safeN}]) aligns with the ${dur}-second mark of the target video.`;
  }
  return '';
}

/**
 * Generates an authentic, spec-compliant MiniMax H3 starter prompt template for
 * any of the five official modes (T2VA / I2VA / FL2VA / L2VA / Ref2VA).
 */
export function buildOfficialH3Template(
  mode: H3PromptMode,
  durationSeconds = 5,
  assets: ReferenceAsset[] = []
): string {
  const dur = Math.max(4, durationSeconds);
  const midCutSec = Math.max(2, Math.min(dur - 1.5, Math.round((dur * 0.55) * 2) / 2));
  const midCutStamp = `00:${midCutSec.toFixed(3).padStart(6, '0')}`;

  if (mode === 'T2VA') {
    return [
      `integrated_multimodal_description: [Shot 1] Live-action, a medium-wide shot frames a baker lifting the wooden shutters of a small street bakery before sunrise. The camera pushes in with small amplitude at slow speed as the middle-aged baker with a calm, slightly raspy voice (S1) sets a warm loaf on the oak counter and says: <d>[English] First batch of the morning.</d> [Shot 2] At ${midCutStamp}, the camera cuts to a close-up of steam rising from the sliced crust while the baker's final words carry over from the previous shot.`,
      `overall_soundscape: Wooden shutters scrape open over a quiet street as metal trays clink softly inside the bakery. Light footsteps cross the tiled floor, followed by the crisp sound of bread being sliced.`,
      `non_diegetic_music: A soft acoustic-guitar pattern at a moderate tempo, joined by sparse upright-bass notes that fade gently at the end.`,
    ].join('\n\n');
  }

  if (mode === 'I2VA') {
    const header = buildAlignmentInstruction('I2VA', 1, dur);
    return [
      header,
      `integrated_multimodal_description: [Shot 1] Live-action, the subject shown in <Picture 1> begins in the exact pose, clothing, lighting, and framing established by the reference image. The camera trucks right with small amplitude at slow speed as the subject lifts their gaze toward the window, shifts weight naturally, and with a quiet, measured voice (S1) says: <d>[English] We leave at dusk.</d> They fold their hands slowly as reflections drift across the glass.`,
      `overall_soundscape: Low room tone continues steadily underneath faint rain tapping on the window glass and the soft rustle of fabric.`,
      `non_diegetic_music: Sustained cello notes at a slow tempo with widely spaced piano tones, gradually decreasing in volume.`,
    ].join('\n\n');
  }

  if (mode === 'FL2VA') {
    const header = buildAlignmentInstruction('FL2VA', 1, dur);
    return [
      header,
      `integrated_multimodal_description: [Shot 1] Live-action, the scene begins in the exact subject position, lighting, and framing established by Picture 1. The camera pulls out with small amplitude at slow speed as the subject completes a continuous physical movement across the frame, shifting posture and orientation smoothly while background lighting transitions naturally until the subject and camera settle into the exact pose, spacing, and final composition established by Picture 2 at the end of the shot.`,
      `overall_soundscape: Steady outdoor ambience continues beneath light footsteps, fabric movement, and natural environmental motion.`,
      `non_diegetic_music: N/A`,
    ].join('\n\n');
  }

  if (mode === 'L2VA') {
    const header = buildAlignmentInstruction('L2VA', 1, dur);
    return [
      header,
      `integrated_multimodal_description: [Shot 1] Live-action, a medium shot opens moments earlier in the same setting and lighting established by <Picture 1>. The camera pushes in with small amplitude at slow speed as the subject steps forward, adjusts their hands and gaze, and settles smoothly into the exact posture, object placement, camera angle, and final composition established by <Picture 1>.`,
      `overall_soundscape: Quiet ambient room tone accompanies light footsteps and subtle fabric movement before settling into stillness.`,
      `non_diegetic_music: A restrained solo-piano motif at a slow tempo, ending cleanly on the final frame.`,
    ].join('\n\n');
  }

  // Full-Reference Mode (Ref2VA) strictly per ref-en
  const images = assets.filter((a) => a.kind === 'image');
  const videos = assets.filter((a) => a.kind === 'video');
  const audios = assets.filter((a) => a.kind === 'audio');

  const subjectLines: string[] = [];
  if (images.length > 0) {
    images.forEach((img, idx) => {
      subjectLines.push(
        `<Subject ${idx + 1}> is the character or visual element shown in <Picture ${img.slotIndex}> (${img.name}), preserving their appearance, clothing, and key visual details.`
      );
    });
  } else {
    subjectLines.push(
      `<Subject 1> is the main character in <Picture 1>, preserving their facial identity, hairstyle, and clothing.`
    );
  }
  if (videos.length > 0) {
    videos.forEach((vid) => {
      subjectLines.push(
        `<Video ${vid.slotIndex}> (${vid.name}) provides the motion rhythm and camera-movement reference for the target video.`
      );
    });
  }
  if (audios.length > 0) {
    audios.forEach((aud, idx) => {
      subjectLines.push(
        `<Audio ${aud.slotIndex}> is the voice-timbre reference for <Subject 1> (S${idx + 1}), containing a spoken vocal layer.`
      );
    });
  }

  const taskTypes = ['reference generation', ...(audios.length > 0 ? ['audio reference'] : [])].join(' + ');

  const retentionLines: string[] = [];
  const subjectCount = Math.max(1, images.length);
  for (let i = 1; i <= subjectCount; i += 1) {
    retentionLines.push(
      `<Subject ${i}> (appears in [Shot 1], [Shot 2]): fully_preserved - key appearance, proportions, and clothing details are retained across both shots.`
    );
  }
  videos.forEach((vid) => {
    retentionLines.push(
      `<Video ${vid.slotIndex}> (motion and pacing reference): weak_reference - camera pacing and motion rhythm guide the target video.`
    );
  });
  audios.forEach((aud) => {
    retentionLines.push(
      `<Audio ${aud.slotIndex}>: reference - vocal timbre and measured delivery guide <Subject 1>'s dialogue without copying the original signal.`
    );
  });

  const audioCue = audios.length > 0 ? ` using the voice timbre referenced from <Audio 1>` : '';

  return [
    `subject_definitions:\n${subjectLines.join('\n')}`,
    `summary:\n[${taskTypes}] The target video follows <Subject 1> across a two-shot sequence in a grounded indoor setting${audios.length > 0 ? ', using <Audio 1> as the voice-timbre reference' : ''}.`,
    `retention_analysis:\n${retentionLines.join('\n')}`,
    `detailed_description:\nThe target video is live-action with natural directional lighting and balanced color contrast.\n[Shot 1] A medium-wide shot establishes <Subject 1> standing beside a wooden table in a softly lit room. The camera pushes in with small amplitude at slow speed as <Subject 1> (S1) looks forward and,${audioCue} says in a calm voice: <d>[English] Everything is in place.</d>\n[Shot 2] At ${midCutStamp}, the shot cuts to a close-up of <Subject 1> as they lower their gaze and adjust an object on the table while the room stays quiet.`,
    `overall_soundscape:\nQuiet indoor room tone continues throughout the scene, accompanied by light footsteps and soft fabric movement.`,
    `non_diegetic_music:\nN/A`,
  ].join('\n\n');
}

export const DEFAULT_H3_SETTINGS: H3GenerationSettings = {
  promptMode: 'T2VA',
  useRawPrompt: true,
  rawPrompt: buildOfficialH3Template('T2VA', 5),
  overallStyle: 'Live-action, natural directional morning lighting with balanced color contrast.',
  subjectDefinitions:
    '<Subject 1> is the main character in <Picture 1>, preserving their facial identity, hairstyle, and clothing.',
  refSummary:
    '[reference generation] The target video follows <Subject 1> across a two-shot sequence with synchronized ambient sound and dialogue.',
  retentionAnalysis:
    '<Subject 1> (appears in [Shot 1], [Shot 2]): fully_preserved - facial identity, hairstyle, and clothing details are retained.',
  shots: [
    {
      id: 'shot-1',
      label: '[Shot 1]',
      cutTime: '',
      description:
        'Live-action, a medium-wide shot frames a baker lifting the wooden shutters of a small street bakery before sunrise. The middle-aged baker with a calm, slightly raspy voice (S1) sets a warm loaf on the oak counter and says: <d>[English] First batch of the morning.</d>',
      cameraMove: 'The camera pushes in with small amplitude at slow speed.',
    },
    {
      id: 'shot-2',
      label: '[Shot 2]',
      cutTime: '00:03.000',
      description:
        "the camera cuts to a close-up of steam rising from the sliced crust while the baker's final words carry over from the previous shot.",
      cameraMove: 'The camera holds a static shot.',
    },
  ],
  audioPrompt:
    'Wooden shutters scrape open over a quiet street as metal trays clink softly inside the bakery. Light footsteps cross the tiled floor, followed by the crisp sound of bread being sliced.',
  nonDiegeticMusic:
    'A soft acoustic-guitar pattern at a moderate tempo, joined by sparse upright-bass notes that fade gently at the end.',
  resolution: '720p',
  aspectRatio: '16:9',
  durationSeconds: 5,
  fps: 24,
  steps: 8,
  cfg: 1.0,
  seed: 424242,
  lockSeed: false,
  fidelityStrategy: 'match',
  useFirstFrame: false,
  useLastFrame: false,
  checkpoint: 'Minimax-h3_Singularity_x_10Eros-Max_PRISM_int8.safetensors',
  textEncoder: 'qwen3vl_32b_minimax_h3_int8_convrot.safetensors',
  loraName: '',
  loraStrength: 1.0,
  samplerName: 'euler',
  schedulerName: 'beta',
  flowMatchShift: 0,
  manualSigmas: '1.0, 0.972973, 0.923077, 0.8, 0.571429, 0.333333, 0.0',
  fbCacheThreshold: 0,
  useSageAttentionPatch: false,
  lowVramAttentionChunks: 2,
  useChunkFeedForward: true,
  postUpscale: 'none',
  audioGainDb: 0,
  audioNormalize: false,
  batchSeedCount: 1,
};

/**
 * Compiles structured UI fields strictly according to the official MiniMax H3
 * guides (base-en for T2VA/I2VA/FL2VA/L2VA, ref-en for Ref2VA).
 */
export function compileStructuredH3Prompt(settings: H3GenerationSettings): string {
  const activeShots = settings.shots.filter((shot) => shot.description.trim().length > 0);
  const finalShotIndex = Math.max(1, activeShots.length);

  const shotTextList = activeShots.map((shot, idx) => {
    const num = idx + 1;
    const desc = shot.description.trim();
    const cam = shot.cameraMove.trim();
    const body = cam && !desc.toLowerCase().includes(cam.toLowerCase()) ? `${desc} ${cam}` : desc;
    if (num === 1) {
      return `[Shot 1] ${body}`;
    }
    const stamp = shot.cutTime.trim() || `00:${Math.min(settings.durationSeconds - 0.5, num * 2).toFixed(3).padStart(6, '0')}`;
    const needsLead = !/^at\s+\d{2}:\d{2}\.\d{3}/i.test(body);
    return needsLead ? `[Shot ${num}] At ${stamp}, ${body}` : `[Shot ${num}] ${body}`;
  });

  const soundscape = settings.audioPrompt.trim() || 'N/A';
  const music = settings.nonDiegeticMusic.trim() || 'N/A';

  if (settings.promptMode === 'Ref2VA') {
    const sections: string[] = [];
    if (settings.subjectDefinitions.trim()) {
      sections.push(`subject_definitions:\n${settings.subjectDefinitions.trim()}`);
    }
    if (settings.refSummary.trim()) {
      sections.push(`summary:\n${settings.refSummary.trim()}`);
    }
    if (settings.retentionAnalysis.trim()) {
      sections.push(`retention_analysis:\n${settings.retentionAnalysis.trim()}`);
    }
    const styleLine = settings.overallStyle.trim();
    const detailedLines = [styleLine, ...shotTextList].filter(Boolean).join('\n');
    sections.push(`detailed_description:\n${detailedLines}`);
    sections.push(`overall_soundscape:\n${soundscape}`);
    sections.push(`non_diegetic_music:\n${music}`);
    return sections.join('\n\n');
  }

  // Base Modes: T2VA / I2VA / FL2VA / L2VA
  const sections: string[] = [];
  const alignHeader = buildAlignmentInstruction(
    settings.promptMode,
    finalShotIndex,
    settings.durationSeconds
  );
  if (alignHeader) {
    sections.push(alignHeader);
  }
  const stylePrefix = settings.overallStyle.trim();
  let joinedShots = shotTextList.join(' ');
  if (
    stylePrefix &&
    joinedShots.startsWith('[Shot 1] ') &&
    !joinedShots.toLowerCase().includes(stylePrefix.toLowerCase().slice(0, 18))
  ) {
    joinedShots = `[Shot 1] ${stylePrefix} ${joinedShots.slice('[Shot 1] '.length)}`;
  }
  sections.push(`integrated_multimodal_description: ${joinedShots}`);
  sections.push(`overall_soundscape: ${soundscape}`);
  sections.push(`non_diegetic_music: ${music}`);
  return sections.join('\n\n');
}

/**
 * Returns the final MiniMax H3 prompt sent to ComfyUI's MiniMaxH3ReferenceToVideo node.
 * When `useRawPrompt` is enabled, returns the user's direct prompt verbatim.
 */
export function compileH3Prompt(settings: H3GenerationSettings): string {
  if (settings.useRawPrompt) {
    return settings.rawPrompt.trim();
  }
  return compileStructuredH3Prompt(settings);
}

// Backwards-compatible export alias
export const compileRef2VaPrompt = compileH3Prompt;

export function validateH3References(assets: ReferenceAsset[]): { valid: boolean; error?: string } {
  const counts = { image: 0, video: 0, audio: 0 };
  for (const asset of assets) {
    counts[asset.kind] += 1;
  }
  if (counts.image > H3_REFERENCE_LIMITS.image) {
    return { valid: false, error: `MiniMax H3 supports at most ${H3_REFERENCE_LIMITS.image} reference images.` };
  }
  if (counts.video > H3_REFERENCE_LIMITS.video) {
    return { valid: false, error: `MiniMax H3 supports at most ${H3_REFERENCE_LIMITS.video} reference videos.` };
  }
  if (counts.audio > H3_REFERENCE_LIMITS.audio) {
    return { valid: false, error: `MiniMax H3 supports at most ${H3_REFERENCE_LIMITS.audio} reference audio tracks.` };
  }
  return { valid: true };
}

/**
 * Compiles an official ComfyUI API-format workflow graph for MiniMax H3 PRISM Ref2VA
 * using MiniMaxH3ReferenceToVideo, SamplerCustomAdvanced, 17k+5 frame snapping,
 * FP16 Video VAE, and FP32 32 kHz Audio VAE.
 */
export function buildComfyH3Workflow(
  settings: H3GenerationSettings,
  assets: ReferenceAsset[]
): Record<string, { class_type: string; inputs: Record<string, unknown> }> {
  const { width, height } = resolveDimensions(settings.resolution, settings.aspectRatio);
  const frameCount = snapH3Frames(settings.durationSeconds, settings.fps);
  const compiledPrompt = compileH3Prompt(settings);

  const images = assets.filter((a) => a.kind === 'image').slice(0, H3_REFERENCE_LIMITS.image);
  const videos = assets.filter((a) => a.kind === 'video').slice(0, H3_REFERENCE_LIMITS.video);
  const audios = assets.filter((a) => a.kind === 'audio').slice(0, H3_REFERENCE_LIMITS.audio);

  const isPikaFlex = settings.loraName.toLowerCase().includes('pika_h3_flex');

  const clipName = settings.textEncoder?.trim() || 'qwen3vl_32b_minimax_h3_int8_convrot.safetensors';
  const isGgufClip = clipName.toLowerCase().endsWith('.gguf');

  const graph: Record<string, { class_type: string; inputs: Record<string, unknown> }> = {
    '1': {
      class_type: 'UNETLoader',
      inputs: {
        unet_name: settings.checkpoint,
        weight_dtype: 'default',
      },
    },
    '2': isGgufClip
      ? {
          class_type: 'CLIPLoaderGGUF',
          inputs: {
            clip_name: clipName,
            type: 'minimax',
          },
        }
      : {
          class_type: 'CLIPLoader',
          inputs: {
            clip_name: clipName,
            type: 'minimax',
            device: 'default',
          },
        },
    '3': {
      class_type: 'VAELoader',
      inputs: {
        vae_name: 'minimax_h3_video_vae_fp16.safetensors',
      },
    },
    '4': {
      class_type: 'VAELoader',
      inputs: {
        vae_name: 'minimax_h3_audio_vae_fp32.safetensors',
      },
    },
  };

  let modelSource: [string, number] = ['1', 0];
  if (settings.loraName.trim() && settings.loraStrength > 0) {
    graph['5'] = {
      class_type: 'LoraLoaderModelOnly',
      inputs: {
        model: ['1', 0],
        lora_name: settings.loraName.trim(),
        strength_model: settings.loraStrength,
      },
    };
    modelSource = ['5', 0];
  }

  // Optional FlowMatch timestep shift (ComfyUI Core ModelSamplingSD3 — sharpens motion & contrast at 4-8 steps)
  if (typeof settings.flowMatchShift === 'number' && settings.flowMatchShift > 0) {
    graph['9'] = {
      class_type: 'ModelSamplingSD3',
      inputs: {
        model: modelSource,
        shift: Number(settings.flowMatchShift.toFixed(2)),
      },
    };
    modelSource = ['9', 0];
  }

  // Optional First-Block Residual Cache (Comfy-WaveSpeed ApplyFBCacheOnModel — 1.4x-2.0x DiT speedup)
  if (typeof settings.fbCacheThreshold === 'number' && settings.fbCacheThreshold > 0) {
    graph['10'] = {
      class_type: 'ApplyFBCacheOnModel',
      inputs: {
        model: modelSource,
        object_to_patch: 'diffusion_model',
        residual_diff_threshold: Number(settings.fbCacheThreshold.toFixed(3)),
        start: 0.15,
        end: 0.9,
        max_consecutive_cache_hits: 2,
      },
    };
    modelSource = ['10', 0];
  }

  // Optional native ComfyUI MiniMax H3 SageAttention patch (requires sageattention on sm_89/sm_80)
  if (settings.useSageAttentionPatch) {
    graph['8'] = {
      class_type: 'MiniMaxH3MemoryEfficientSageAttentionPatch',
      inputs: {
        model: modelSource,
      },
    };
    modelSource = ['8', 0];
  }

  // Tunable ComfyUI MiniMax H3 low-VRAM attention & chunked FFN patches
  if (settings.lowVramAttentionChunks > 0) {
    graph['6'] = {
      class_type: 'MiniMaxLowVRAMAttention',
      inputs: {
        model: modelSource,
        head_chunks: settings.lowVramAttentionChunks,
      },
    };
    modelSource = ['6', 0];
  }

  if (settings.useChunkFeedForward) {
    graph['7'] = {
      class_type: 'MiniMaxChunkFeedForward',
      inputs: {
        model: modelSource,
        chunks: 2,
        seq_threshold: 4096,
      },
    };
    modelSource = ['7', 0];
  }

  let nextNodeId = 100;
  const refInputs: Record<string, unknown> = {
    clip: ['2', 0],
    vae: ['3', 0],
    audio_vae: ['4', 0],
    prompt: compiledPrompt,
    width,
    height,
    length: frameCount,
    ref_image_size: settings.fidelityStrategy,
  };

  // ComfyUI V3 COMFY_AUTOGROW_V3 requires dotted "<autogrow_id>.<prefix><index>" keys
  images.forEach((img, index) => {
    const id = String(nextNodeId++);
    graph[id] = {
      class_type: 'LoadImage',
      inputs: {
        image: img.uploadedFilename || img.name,
      },
    };
    refInputs[`ref_images.ref_image_${index}`] = [id, 0];
  });

  videos.forEach((vid, index) => {
    const loadId = String(nextNodeId++);
    const splitId = String(nextNodeId++);
    graph[loadId] = {
      class_type: 'LoadVideo',
      inputs: {
        file: vid.uploadedFilename || vid.name,
      },
    };
    graph[splitId] = {
      class_type: 'GetVideoComponents',
      inputs: {
        video: [loadId, 0],
      },
    };
    refInputs[`ref_videos.ref_video_${index}`] = [splitId, 0];
  });

  audios.forEach((aud, index) => {
    const id = String(nextNodeId++);
    graph[id] = {
      class_type: 'LoadAudio',
      inputs: {
        audio: aud.uploadedFilename || aud.name,
      },
    };
    refInputs[`ref_audios.ref_audio_${index}`] = [id, 0];
  });

  graph['50'] = {
    class_type: 'MiniMaxH3ReferenceToVideo',
    inputs: refInputs,
  };

  graph['51'] = {
    class_type: 'RandomNoise',
    inputs: {
      noise_seed: settings.seed,
    },
  };

  // Use CFGGuider + ConditioningZeroOut when cfg > 1.0 (zero extra Qwen3-VL pass), otherwise BasicGuider
  if (settings.cfg > 1.01) {
    graph['49'] = {
      class_type: 'ConditioningZeroOut',
      inputs: {
        conditioning: ['50', 0],
      },
    };
    graph['52'] = {
      class_type: 'CFGGuider',
      inputs: {
        model: modelSource,
        positive: ['50', 0],
        negative: ['49', 0],
        cfg: Number(settings.cfg.toFixed(2)),
      },
    };
  } else {
    graph['52'] = {
      class_type: 'BasicGuider',
      inputs: {
        model: modelSource,
        conditioning: ['50', 0],
      },
    };
  }

  const effectiveSampler = isPikaFlex ? 'lcm' : settings.samplerName || 'euler';
  graph['53'] = {
    class_type: 'KSamplerSelect',
    inputs: {
      sampler_name: effectiveSampler,
    },
  };

  const useManualSigmas = isPikaFlex || settings.schedulerName === 'manual';
  const customSigmasStr =
    !isPikaFlex && settings.manualSigmas?.trim()
      ? settings.manualSigmas.trim()
      : '1.0, 0.972973, 0.923077, 0.8, 0.571429, 0.333333, 0.0';

  graph['54'] = useManualSigmas
    ? {
        class_type: 'ManualSigmas',
        inputs: {
          sigmas: customSigmasStr,
        },
      }
    : {
        class_type: 'BasicScheduler',
        inputs: {
          model: modelSource,
          scheduler: settings.schedulerName || 'beta',
          steps: settings.steps,
          denoise: 1.0,
        },
      };

  graph['55'] = {
    class_type: 'SamplerCustomAdvanced',
    inputs: {
      noise: ['51', 0],
      guider: ['52', 0],
      sampler: ['53', 0],
      sigmas: ['54', 0],
      latent_image: ['50', 1],
    },
  };

  graph['56'] = {
    class_type: 'VAEDecode',
    inputs: {
      samples: ['55', 0],
      vae: ['3', 0],
    },
  };

  graph['57'] = {
    class_type: 'VAEDecodeAudio',
    inputs: {
      samples: ['55', 0],
      vae: ['4', 0],
    },
  };

  // Post-DiT Upscale & Detailer (100% ComfyUI Core nodes: ImageScale, ImageSharpen, ImageBlend, UpscaleModelLoader)
  let videoImagesSource: [string, number] = ['56', 0];
  if (settings.postUpscale === 'lanczos_1080p') {
    const upDims = resolveUpscaleDimensions(settings.aspectRatio);
    graph['62'] = {
      class_type: 'ImageScale',
      inputs: {
        image: ['56', 0],
        upscale_method: 'lanczos',
        width: upDims.width,
        height: upDims.height,
        crop: 'disabled',
      },
    };
    videoImagesSource = ['62', 0];
  } else if (settings.postUpscale === 'lanczos_sharpen_1080p') {
    const upDims = resolveUpscaleDimensions(settings.aspectRatio);
    graph['62'] = {
      class_type: 'ImageScale',
      inputs: {
        image: ['56', 0],
        upscale_method: 'lanczos',
        width: upDims.width,
        height: upDims.height,
        crop: 'disabled',
      },
    };
    graph['63'] = {
      class_type: 'ImageSharpen',
      inputs: {
        image: ['62', 0],
        sharpen_radius: 1,
        sigma: 0.85,
        alpha: 0.35,
      },
    };
    videoImagesSource = ['63', 0];
  } else if (settings.postUpscale === 'realesrgan_anime_1080p') {
    const upDims = resolveUpscaleDimensions(settings.aspectRatio);
    graph['60'] = {
      class_type: 'UpscaleModelLoader',
      inputs: {
        model_name: 'RealESRGAN_x4plus_anime_6B.pth',
      },
    };
    graph['61'] = {
      class_type: 'ImageUpscaleWithModel',
      inputs: {
        upscale_model: ['60', 0],
        image: ['56', 0],
      },
    };
    graph['62'] = {
      class_type: 'ImageScale',
      inputs: {
        image: ['61', 0],
        upscale_method: 'lanczos',
        width: upDims.width,
        height: upDims.height,
        crop: 'disabled',
      },
    };
    videoImagesSource = ['62', 0];
  } else if (settings.postUpscale === 'realesrgan_blended_1080p') {
    const upDims = resolveUpscaleDimensions(settings.aspectRatio);
    graph['60'] = {
      class_type: 'UpscaleModelLoader',
      inputs: {
        model_name: 'RealESRGAN_x4plus_anime_6B.pth',
      },
    };
    graph['61'] = {
      class_type: 'ImageUpscaleWithModel',
      inputs: {
        upscale_model: ['60', 0],
        image: ['56', 0],
      },
    };
    graph['62'] = {
      class_type: 'ImageScale',
      inputs: {
        image: ['61', 0],
        upscale_method: 'lanczos',
        width: upDims.width,
        height: upDims.height,
        crop: 'disabled',
      },
    };
    graph['64'] = {
      class_type: 'ImageScale',
      inputs: {
        image: ['56', 0],
        upscale_method: 'lanczos',
        width: upDims.width,
        height: upDims.height,
        crop: 'disabled',
      },
    };
    graph['65'] = {
      class_type: 'ImageBlend',
      inputs: {
        image1: ['64', 0],
        image2: ['62', 0],
        blend_factor: 0.65,
        blend_mode: 'normal',
      },
    };
    videoImagesSource = ['65', 0];
  }

  // Post-Audio-VAE Loudness Normalization (H3AudioNormalize) & Native Gain (AudioAdjustVolume)
  let audioSource: [string, number] = ['57', 0];
  if (settings.audioNormalize) {
    graph['66'] = {
      class_type: 'H3AudioNormalize',
      inputs: {
        audio: audioSource,
        target_rms_db: -16.0,
        peak_ceiling_db: -1.0,
        highpass_hz: 60.0,
      },
    };
    audioSource = ['66', 0];
  }
  const roundedGainDb = Math.round(settings.audioGainDb || 0);
  if (roundedGainDb !== 0) {
    graph['67'] = {
      class_type: 'AudioAdjustVolume',
      inputs: {
        audio: audioSource,
        volume: Math.max(-18, Math.min(18, roundedGainDb)),
      },
    };
    audioSource = ['67', 0];
  }

  graph['58'] = {
    class_type: 'CreateVideo',
    inputs: {
      images: videoImagesSource,
      audio: audioSource,
      fps: settings.fps,
    },
  };

  graph['59'] = {
    class_type: 'SaveVideo',
    inputs: {
      video: ['58', 0],
      filename_prefix: 'video/H3_PRISM_Ref2VA',
      format: 'mp4',
      'format.codec': 'h264',
      'format.codec.encoding': 'auto',
    },
  };

  return graph;
}
