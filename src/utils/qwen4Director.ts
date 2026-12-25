import type { H3PromptMode, Qwen4ReasoningMode } from '../types/studio';

export interface OpenAiContentPart {
  type: 'text' | 'image_url';
  text?: string;
  image_url?: { url: string };
}

export interface OpenAiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | OpenAiContentPart[];
}

export interface ParsedQwen4Reply {
  content: string;
  reasoning: string;
  model: string;
}

export interface Qwen4SamplingParams {
  temperature: number;
  top_p: number;
  top_k: number;
  min_p: number;
  presence_penalty: number;
}

/**
 * Official Qwen 4 35B-A3B sampling presets (matching HauhauCS / Heretic v3 model cards):
 * - Thinking ON / Auto: temp=1.0, top_p=0.95, top_k=20, min_p=0.0, presence_penalty=0.0
 * - Thinking OFF:       temp=0.7, top_p=0.80, top_k=20, min_p=0.0, presence_penalty=1.5
 */
export function getQwen4SamplingParams(reasoningMode: Qwen4ReasoningMode): Qwen4SamplingParams {
  if (reasoningMode === 'off') {
    return {
      temperature: 0.7,
      top_p: 0.8,
      top_k: 20,
      min_p: 0.0,
      presence_penalty: 1.5,
    };
  }
  return {
    temperature: 1.0,
    top_p: 0.95,
    top_k: 20,
    min_p: 0.0,
    presence_penalty: 0.0,
  };
}

const STATIC_SHARED_RULES = [
  'Write all sections in English. Preserve original language only inside <d>[Language] ...</d> and on-screen text in English double quotes "...".',
  'Shots & cuts: [Shot 1] has NO timestamp. Subsequent shots begin with strictly increasing timestamps inside the requested duration: "[Shot N] At MM:SS.mmm, the camera cuts to ...".',
  'Camera motion: Use official terms naturally inside shots (Zoom In/Out, Push In/Pull Out, Pan Left/Right, Truck Left/Right, Tilt Up/Down, Pedestal Up/Down, Arc Shot, Tracking Shot, Static Shot, Shake Slightly/Strongly, POV, Roll Clockwise/Counterclockwise) with amplitude/speed.',
  'Speakers & dialogue: Stable IDs (S1), (S2) only for speaking/singing sources; delivery outside <d>, only language tag + exact words inside <d>[English] ...</d>, closing cleanly with ., ?, or ! before </d>.',
  'overall_soundscape: 1-4 English sentences summarizing ambient & physical action sounds (no dialogue here; N/A only for silence).',
  'non_diegetic_music: 1-3 English sentences describing instrumentation, tempo, rhythm, and dynamics of audience-only score (or N/A).',
].join('\n');

const STATIC_DIRECTOR_SYSTEM_PROMPT = [
  'You are an expert MiniMax H3 multimodal director writing official MiniMax H3 video & audio prompts.',
  'Inspect any attached reference images carefully and preserve exact costume, face, hair, colors, and props.',
  'Follow the target Mode, Duration, and Alignment Header specified in the user message, and output ONLY the formatted prompt (no markdown fences, no extra prose).',
  '',
  'WHEN MODE IS Ref2VA (Full-Reference) — Output ONLY these 6 official sections in exact order:',
  '1. subject_definitions: Define each <Subject N>, standalone frame-anchor <Picture N>, <Video N>, <Audio N>. CRITICAL CHARACTER-SHEET RULE: If an image (turnaround or character sheet) defines a character/outfit/prop, merge it into `<Subject N>` (e.g. "<Subject 1> is the character shown in <Picture 1>...") and NEVER emit a standalone `<Picture N>` line in subject_definitions or retention_analysis.',
  '2. summary: One short paragraph starting with a bracketed task-type prefix from [keyframe completion / reference generation / video editing / video continuation / audio reuse / audio reference].',
  '3. retention_analysis: One line per label from subject_definitions using ONLY fully_preserved, partially_preserved, attribute_transfer, or weak_reference (for <Audio N>: fully_copy, partially_copy, reference, weak_reference). NEVER put speaker IDs like (S1) in retention_analysis.',
  '4. detailed_description: 1-2 style-opening sentences BEFORE [Shot 1], then [Shot 1]..[Shot N]. Always pair defined speakers as "<Subject N> (Sx)".',
  '5. overall_soundscape:',
  '6. non_diegetic_music:',
  '',
  'WHEN MODE IS BASE (T2VA / I2VA / FL2VA / L2VA) — Follow the required Alignment Header from the user message, then output these 3 sections in exact order separated by blank lines:',
  'integrated_multimodal_description: [Shot 1] ...',
  'overall_soundscape: ...',
  'non_diegetic_music: ...',
  '',
  'SHARED RULES:',
  STATIC_SHARED_RULES,
].join('\n');

/**
 * Returns a 100% static, byte-deterministic system prompt so llama.cpp's KV prefix cache
 * stays warm across turns even when duration or mode changes. Dynamic parameters (mode,
 * duration, and exact alignment headers) are injected in the user turn instead.
 */
export function buildQwen4DirectorSystemPrompt(
  _mode?: H3PromptMode,
  _durationSeconds?: number
): string {
  return STATIC_DIRECTOR_SYSTEM_PROMPT;
}

export function buildModeAlignmentInstruction(mode: H3PromptMode, durationSeconds: number): string {
  const dur = Math.max(4, Math.min(15, Number(durationSeconds) || 5)).toFixed(2);
  if (mode === 'Ref2VA') {
    return 'Format Requirement: Output the 6 official Ref2VA sections (subject_definitions, summary, retention_analysis, detailed_description, overall_soundscape, non_diegetic_music).';
  }
  if (mode === 'T2VA') {
    return 'Alignment Header: None (start directly with integrated_multimodal_description).';
  }
  if (mode === 'I2VA') {
    return 'Alignment Header (Line 1 MUST be): For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.';
  }
  if (mode === 'FL2VA') {
    return `Alignment Header (Line 1 MUST be): How the reference pictures align with the target video — Picture 1 (from Shot 1) aligns with the 0.00-second mark of the target video; Picture 2 (from Shot 1) aligns with the ${dur}-second mark of the target video.`;
  }
  return `Alignment Header (Line 1 MUST be): How the reference pictures align with the target video — <Picture 1> (from [Shot 1]) aligns with the ${dur}-second mark of the target video.`;
}

export function buildQwen4DirectorMessages(params: {
  idea: string;
  mode: H3PromptMode;
  durationSeconds: number;
  referenceTags?: string[];
  imageDataUrls?: string[];
  knowledgeContext?: string;
}): OpenAiMessage[] {
  const {
    idea,
    mode,
    durationSeconds,
    referenceTags = [],
    imageDataUrls = [],
    knowledgeContext = '',
  } = params;
  const clampedDur = Math.max(4, Math.min(15, Number(durationSeconds) || 5));
  const baseSystem = buildQwen4DirectorSystemPrompt(mode, clampedDur);
  const system = knowledgeContext.trim()
    ? `${baseSystem}\n\n${knowledgeContext.trim()}`
    : baseSystem;
  const userText = [
    `Mode: ${mode}`,
    `Duration: ${clampedDur.toFixed(2)}s`,
    buildModeAlignmentInstruction(mode, clampedDur),
    `Attached References: ${referenceTags.length > 0 ? referenceTags.join(', ') : 'None'}`,
    '',
    `Scene Idea / Direction:\n${idea.trim()}`,
  ].join('\n');

  if (imageDataUrls.length === 0) {
    return [
      { role: 'system', content: system },
      { role: 'user', content: userText },
    ];
  }

  const parts: OpenAiContentPart[] = [{ type: 'text', text: userText }];
  for (const url of imageDataUrls.slice(0, 4)) {
    if (url.startsWith('data:image/')) {
      parts.push({ type: 'image_url', image_url: { url } });
    }
  }

  return [
    { role: 'system', content: system },
    { role: 'user', content: parts },
  ];
}

/**
 * Extracts separate reasoning and visible answer from OpenAI-compatible llama.cpp responses,
 * supporting both `reasoning_content` (llama-server `--reasoning on`) and inline `<think>...</think>`.
 */
export function parseQwen4ChatResponse(payload: unknown): ParsedQwen4Reply {
  const obj = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  const choices = Array.isArray(obj.choices) ? obj.choices : [];
  const first = (choices[0] && typeof choices[0] === 'object' ? choices[0] : {}) as Record<string, unknown>;
  const message = (first.message && typeof first.message === 'object' ? first.message : {}) as Record<string, unknown>;

  let content = typeof message.content === 'string' ? message.content.trim() : '';
  let reasoning =
    typeof message.reasoning_content === 'string'
      ? message.reasoning_content.trim()
      : typeof message.reasoning === 'string'
      ? message.reasoning.trim()
      : '';

  // Fallback: extract inline <think>...</think> blocks if server emitted them in content
  if (!reasoning && content.includes('<think>')) {
    const thinkMatches: string[] = [];
    content = content
      .replace(/<think>([\s\S]*?)<\/think>/gi, (_m, inner: string) => {
        if (inner.trim()) thinkMatches.push(inner.trim());
        return '';
      })
      .trim();
    if (thinkMatches.length > 0) {
      reasoning = thinkMatches.join('\n\n');
    }
  }

  // Strip stray outer markdown code fences if Qwen wrapped a prompt
  const fenceMatch = content.match(/^```[a-zA-Z0-9_-]*\n([\s\S]*?)\n```$/);
  if (fenceMatch) {
    content = fenceMatch[1].trim();
  }

  const model = typeof obj.model === 'string' ? obj.model : 'Qwen4-35B-A3B-abliterated';
  return { content, reasoning, model };
}

export function looksLikeH3Prompt(text: string): boolean {
  return (
    /(?:^|\n)(?:subject_definitions|integrated_multimodal_description)\s*:/i.test(text) &&
    /(?:^|\n)overall_soundscape\s*:/i.test(text)
  );
}

export function buildSandboxQwen4Reply(params: {
  prompt: string;
  isDirectorMode: boolean;
  mode: H3PromptMode;
  durationSeconds: number;
  attachmentCount: number;
  gpuPreset?: 'A100' | 'L4';
  quant?: string;
  contextSize?: number;
}): ParsedQwen4Reply {
  const dur = Math.max(4, Math.min(15, params.durationSeconds || 5)).toFixed(2);
  const half = (Number(dur) / 2).toFixed(3).padStart(6, '0');
  const idea = params.prompt.trim() || 'A cinematic anime swordswoman drawing her blade in neon rain';
  const gpu = params.gpuPreset || 'A100';
  const quant = params.quant || (gpu === 'L4' ? 'GSQ-RCO-IQ3_XXS' : 'Q4_K_P');
  const ctxLabel = params.contextSize ? `${Math.round(params.contextSize / 1024)}k` : '256k';
  const modelLabel = `Qwen4-35B-A3B-${quant} (Sandbox ${gpu})`;

  if (!params.isDirectorMode) {
    return {
      model: modelLabel,
      reasoning: [
        `Analyzing user query (${params.attachmentCount} image attachment${params.attachmentCount === 1 ? '' : 's'}).`,
        `Verifying Qwen 4 35B-A3B MoE Vision + Thinking pipeline on simulated Colab ${gpu} (${quant}, ${ctxLabel} context, CPU-offloaded Engram table, MTP speculative decoding).`,
        'Structuring a concise, direct response.',
      ].join('\n'),
      content:
        params.attachmentCount > 0
          ? `Inspected ${params.attachmentCount} attached image(s) via multimodal mmproj. Ready to analyze composition, character identity, outfits, or rewrite "${idea.slice(0, 120)}" into a spec-clean MiniMax H3 prompt. Switch to "MiniMax H3 Director" mode above to generate a 1-click Ref2VA prompt.`
          : `Qwen 4 35B-A3B ${quant} (Sandbox ${gpu} · Vision + Thinking) received your message: "${idea.slice(0, 140)}". Connect a live Colab ${gpu} Cloudflare URL above to run real inference, or switch to "MiniMax H3 Director" mode to test the 1-click Ref2VA prompt bridge.`,
    };
  }

  const visionNote =
    params.attachmentCount > 0
      ? `Cross-checking ${params.attachmentCount} attached <Picture N> reference(s) via mmproj and merging character sheet details into <Subject 1> so no standalone <Picture 1> line appears in subject_definitions.`
      : 'No reference image attached; constructing clean <Subject 1> definition ready for <Picture 1> binding.';

  if (params.mode === 'Ref2VA') {
    return {
      model: modelLabel,
      reasoning: [
        `Target mode: Ref2VA (${dur}s).`,
        visionNote,
        `Planning 2 shots with strictly increasing timestamp 00:${half} inside ${dur}s, natural official camera moves, and clean retention_analysis labels (no speaker IDs in retention_analysis).`,
      ].join('\n'),
      content: [
        'subject_definitions:',
        `<Subject 1> is the lead character depicted in <Picture 1>, preserving their exact face, hairstyle, silhouette, and outfit details throughout the scene.`,
        '',
        'summary:',
        `[reference generation] The target video brings <Subject 1> into a richly lit ${dur}-second sequence built around: ${idea}.`,
        '',
        'retention_analysis:',
        `<Subject 1> (appears in [Shot 1], [Shot 2]): fully_preserved - maintain exact facial structure, hair styling, and outfit materials from <Picture 1>.`,
        '',
        'detailed_description:',
        'High-contrast cinematic anime production with crisp hand-drawn linework, dramatic rim lighting, and atmospheric depth.',
        `[Shot 1] Wide establishing frame of <Subject 1> framed against a rain-slicked backdrop as they enact the opening beat of ${idea}. The camera executes a Push In with small amplitude at slow speed while fine particles drift through volumetric light.`,
        `[Shot 2] At 00:${half}, the camera cuts to a dynamic medium close-up of <Subject 1> turning sharply toward the lens with intense focus, speaking clearly as <Subject 1> (S1): <d>[English] Let's finish this now.</d> The camera performs an Arc Shot with small amplitude at medium speed to heighten dramatic tension.`,
        '',
        'overall_soundscape:',
        'Steady rainfall pattering across wet stone and metal surfaces, crisp cloth rustle as the subject shifts stance, and subtle low atmospheric rumble.',
        '',
        'non_diegetic_music:',
        'Taut hybrid orchestral strings with a deep pulsing synth bass at 112 BPM, swelling smoothly into the final frame.',
      ].join('\n'),
    };
  }

  return {
    model: modelLabel,
    reasoning: [
      `Target mode: ${params.mode} (${dur}s).`,
      'Applying base-en alignment header and 3-field integrated_multimodal_description structure.',
    ].join('\n'),
    content: [
      ...(params.mode === 'I2VA'
        ? [
            'For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.',
            '',
          ]
        : []),
      `integrated_multimodal_description: [Shot 1] Cinematic anime style, continuing fluidly into ${idea}. The camera performs a Tracking Shot with small amplitude at slow speed as lighting shifts across the foreground.`,
      '',
      'overall_soundscape: Crisp environmental ambience, subtle fabric movement, and natural spatial acoustics matching the scene.',
      '',
      'non_diegetic_music: Subtle atmospheric piano arpeggios layered over warm sustained strings at 90 BPM.',
    ].join('\n'),
  };
}
