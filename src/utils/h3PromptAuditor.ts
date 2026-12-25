import type { H3PromptMode, ReferenceAsset } from '../types/studio';
import { snapH3Frames } from './h3WorkflowBuilder';

export interface H3VfxEmbedding {
  id: string;
  label: string;
  token: string;
  filename: string;
  hint: string;
}

export const H3_VFX_EMBEDDINGS: readonly H3VfxEmbedding[] = [
  {
    id: 'art_is_explosion',
    label: 'Explosion',
    token: 'embedding:minimaxh3_art_is_explosion',
    filename: 'minimaxh3_art_is_explosion.safetensors',
    hint: 'High-impact shockwaves, embers, and dramatic smoke plumes',
  },
  {
    id: 'bullet_time',
    label: 'Bullet Time',
    token: 'embedding:minimaxh3_bullet_time',
    filename: 'minimaxh3_bullet_time.safetensors',
    hint: 'Time-dilated orbit camera around mid-action motion',
  },
  {
    id: 'dark_magic',
    label: 'Dark Magic',
    token: 'embedding:minimaxh3_dark_magic',
    filename: 'minimaxh3_dark_magic.safetensors',
    hint: 'Shadowy arcane runes, violet-black wisps, and energy rings',
  },
  {
    id: 'storm_magic',
    label: 'Storm Magic',
    token: 'embedding:minimaxh3_storm_magic',
    filename: 'minimaxh3_storm_magic.safetensors',
    hint: 'Crackling lightning arcs, swirling wind gusts, and storm aura',
  },
  {
    id: 'fire_breath',
    label: 'Fire Breath',
    token: 'embedding:minimaxh3_fire_breath',
    filename: 'minimaxh3_fire_breath.safetensors',
    hint: 'Roaring directional flames, heat shimmer, and sparks',
  },
  {
    id: 'blooming_flowers',
    label: 'Blooming Flowers',
    token: 'embedding:minimaxh3_blooming_flowers',
    filename: 'minimaxh3_blooming_flowers.safetensors',
    hint: 'Petals and blossoms bursting smoothly across the scene',
  },
  {
    id: 'spiral_ascent',
    label: 'Spiral Ascent',
    token: 'embedding:minimaxh3_spiral_ascent',
    filename: 'minimaxh3_spiral_ascent.safetensors',
    hint: 'Dynamic upward corkscrew camera & energy rise',
  },
  {
    id: 'four_seasons',
    label: 'Four Seasons',
    token: 'embedding:minimaxh3_four_seasons',
    filename: 'minimaxh3_four_seasons.safetensors',
    hint: 'Seamless environmental timelapse cycling spring through winter',
  },
  {
    id: 'kiss_camera',
    label: 'Kiss Camera',
    token: 'embedding:minimaxh3_kiss_camera',
    filename: 'minimaxh3_kiss_camera.safetensors',
    hint: 'Intimate close-focus orbital romantic framing',
  },
  {
    id: 'truman_show',
    label: 'Truman Show',
    token: 'embedding:minimaxh3_truman_show',
    filename: 'minimaxh3_truman_show.safetensors',
    hint: 'Surreal stage-reveal pull-out breaking the fourth wall',
  },
] as const;

export const PIKA_FLEX_MANUAL_SIGMAS =
  '1.0, 0.972973, 0.923077, 0.8, 0.571429, 0.333333, 0.0';

export const REQUIRED_REF2VA_SECTIONS = [
  'subject_definitions:',
  'summary:',
  'retention_analysis:',
  'detailed_description:',
  'overall_soundscape:',
  'non_diegetic_music:',
] as const;

export const VALID_SUMMARY_ROLES = new Set([
  'keyframe completion',
  'reference generation',
  'video editing',
  'video continuation',
  'audio reuse',
  'audio reference',
]);

export const VALID_RETENTION_MARKERS = [
  'fully_preserved',
  'partially_preserved',
  'attribute_transfer',
  'weak_reference',
  'fully_copy',
  'partially_copy',
  'reference',
] as const;

export interface PromptAuditResult {
  valid: boolean;
  issues: string[];
  warnings: string[];
  fixable: boolean;
}

/**
 * Deterministically fixes common MiniMax H3 syntax slips (code fences,
 * illegal [Shot 1] timestamps, missing Ref2VA summary [role] prefix,
 * and illegal (Sx) speaker tags inside retention_analysis).
 */
export function normalizeH3Prompt(
  text: string,
  mode: H3PromptMode,
  defaultRole = 'reference generation'
): string {
  let out = text.trim();
  if (!out) return '';

  // Strip outer markdown code fences if pasted from an LLM
  out = out.replace(/^```[a-zA-Z0-9_-]*\s*\n/, '');
  out = out.replace(/\n```\s*$/, '').trim();

  // Remove prohibited timestamp on [Shot 1] (e.g. "[Shot 1] At 00:00.000, " -> "[Shot 1] ")
  out = out.replace(
    /(\[Shot\s+1\])\s+At\s+\d{2}:\d{2}\.\d{3},?\s*/gi,
    '$1 '
  );

  if (mode === 'Ref2VA') {
    // Ensure summary: starts with a square-bracketed role prefix
    out = out.replace(
      /(summary:\s*\n+\s*)(.)/i,
      (match, header: string, firstChar: string) => {
        if (firstChar === '[') return match;
        return `${header}[${defaultRole}] ${firstChar}`;
      }
    );

    // Strip accidental speaker IDs (S1)/(S2) inside retention_analysis:
    out = out.replace(
      /(retention_analysis:\s*)([\s\S]*?)(\n\s*detailed_description:)/i,
      (_match, prefix: string, body: string, suffix: string) => {
        const cleaned = body.replace(/\s*\(S\d+(?:\s*,\s*S\d+)*\)/g, '');
        return `${prefix}${cleaned}${suffix}`;
      }
    );
  }

  return out;
}

/**
 * Deterministic pre-queue MiniMax H3 prompt auditor ported from the Antigravity
 * suite orchestrator + Anime H3 Ref2VA specialist checklist.
 */
export function auditH3Prompt(
  text: string,
  mode: H3PromptMode,
  durationSeconds: number,
  fps = 24
): PromptAuditResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return {
      valid: false,
      issues: ['Prompt is empty. Load a template or write a MiniMax H3 prompt before queuing.'],
      warnings: [],
      fixable: false,
    };
  }

  const issues: string[] = [];
  const warnings: string[] = [];
  const lower = trimmed.toLowerCase();
  const snappedDuration = snapH3Frames(durationSeconds, fps) / fps;

  if (/^```/.test(trimmed) || /```$/.test(trimmed)) {
    issues.push('Remove markdown code fences (```) around the prompt.');
  }

  // Balanced <d>...</d> dialogue tags
  const openD = (trimmed.match(/<d>/gi) || []).length;
  const closeD = (trimmed.match(/<\/d>/gi) || []).length;
  if (openD !== closeD) {
    issues.push(`Unbalanced dialogue tags: found ${openD} <d> and ${closeD} </d>.`);
  }

  // Shot timestamp checks (applies across all modes)
  const shotRegex = /\[Shot\s+(\d+)\](?:\s+At\s+(\d{2}):(\d{2}\.\d{3}))?/gi;
  let lastTimestampSec = -1;
  let match: RegExpExecArray | null;
  while ((match = shotRegex.exec(trimmed)) !== null) {
    const shotNum = Number(match[1]);
    if (match[2] !== undefined && match[3] !== undefined) {
      const secVal = Number(match[2]) * 60 + Number(match[3]);
      if (shotNum === 1) {
        issues.push('[Shot 1] must NOT include an "At MM:SS.mmm" timestamp.');
      } else {
        if (secVal >= snappedDuration) {
          issues.push(
            `[Shot ${shotNum}] timestamp ${secVal.toFixed(2)}s exceeds the snapped ${snappedDuration.toFixed(2)}s clip length.`
          );
        }
        if (lastTimestampSec >= 0 && secVal <= lastTimestampSec) {
          issues.push(
            `[Shot ${shotNum}] timestamp ${secVal.toFixed(2)}s must be strictly greater than previous cut (${lastTimestampSec.toFixed(2)}s).`
          );
        }
        lastTimestampSec = secVal;
      }
    }
  }

  if (mode === 'Ref2VA') {
    // 1. Exact 6-section presence & order
    const positions: number[] = [];
    for (const sec of REQUIRED_REF2VA_SECTIONS) {
      const idx = lower.indexOf(sec);
      if (idx === -1) {
        issues.push(`Missing required Ref2VA section header "${sec}".`);
      } else {
        positions.push(idx);
      }
    }
    if (positions.length === REQUIRED_REF2VA_SECTIONS.length) {
      const isSorted = positions.every((pos, i) => i === 0 || pos > positions[i - 1]);
      if (!isSorted) {
        issues.push('Ref2VA sections are out of the mandatory 6-section order.');
      }
    }

    // 2. Square-bracketed summary task roles
    const sumMatch = trimmed.match(/summary:\s*\n+\s*\[([^\]]+)\]/i);
    if (!sumMatch) {
      issues.push('summary: must start with a bracketed task role, e.g. [reference generation].');
    } else {
      const roles = sumMatch[1].split('+').map((r) => r.trim().toLowerCase());
      const badRoles = roles.filter((r) => !VALID_SUMMARY_ROLES.has(r));
      if (badRoles.length > 0) {
        issues.push(`Invalid summary role(s): ${badRoles.join(', ')}.`);
      }
    }

    // 3. retention_analysis checks
    const retMatch = trimmed.match(/retention_analysis:\s*([\s\S]*?)\n\s*detailed_description:/i);
    if (retMatch) {
      const retBody = retMatch[1];
      if (/\(S\d+(?:\s*,\s*S\d+)*\)/.test(retBody)) {
        issues.push('Speaker IDs like (S1) must NOT appear inside retention_analysis:.');
      }
      const hasMarker = VALID_RETENTION_MARKERS.some((marker) => retBody.includes(marker));
      if (!hasMarker) {
        issues.push(
          'Add at least one official retention marker (fully_preserved, weak_reference, attribute_transfer, reference, etc.) in retention_analysis:.'
        );
      }

      // Character sheet check: warn if <Picture N> is already cited inside a <Subject M> definition AND also listed standalone in retention_analysis
      const subDefMatch = trimmed.match(/subject_definitions:\s*([\s\S]*?)\n\s*summary:/i);
      if (subDefMatch) {
        const subLines = subDefMatch[1].split('\n');
        const pictureBoundToSubject = new Set<string>();
        for (const line of subLines) {
          if (/<Subject\s+\d+>/i.test(line)) {
            const pics = line.match(/<Picture\s+\d+>/gi) || [];
            for (const p of pics) pictureBoundToSubject.add(p.toLowerCase());
          }
        }
        for (const picTag of pictureBoundToSubject) {
          const standaloneRe = new RegExp(
            `^\\s*${picTag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|:|\\(|$)`,
            'im'
          );
          if (standaloneRe.test(retBody)) {
            warnings.push(
              `${picTag} is already bound to a <Subject N>; remove its standalone retention_analysis line unless it is a first/last frame anchor.`
            );
          }
        }
      }
    }
  } else {
    // Base modes: T2VA, I2VA, FL2VA, L2VA
    const baseSections = [
      'integrated_multimodal_description:',
      'overall_soundscape:',
      'non_diegetic_music:',
    ];
    const positions: number[] = [];
    for (const sec of baseSections) {
      const idx = lower.indexOf(sec);
      if (idx === -1) {
        warnings.push(`Base ${mode} prompts work best with the "${sec}" section.`);
      } else {
        positions.push(idx);
      }
    }
    if (positions.length === baseSections.length) {
      const isSorted = positions.every((pos, i) => i === 0 || pos > positions[i - 1]);
      if (!isSorted) {
        issues.push('Base prompt sections must follow: integrated_multimodal_description → overall_soundscape → non_diegetic_music.');
      }
    }

    if (mode === 'I2VA' && !lower.includes('0.00 seconds')) {
      warnings.push('I2VA prompts should start with the 0.00-second <Picture 1> alignment line.');
    } else if (mode === 'FL2VA' && (!lower.includes('picture 1') || !lower.includes('picture 2'))) {
      warnings.push('FL2VA prompts should reference both Picture 1 (0.00s) and Picture 2 (end frame).');
    } else if (mode === 'L2VA' && !lower.includes('aligns with the')) {
      warnings.push('L2VA prompts should start with the end-frame <Picture 1> alignment line.');
    }
  }

  const normalized = normalizeH3Prompt(trimmed, mode);
  const fixable = normalized !== trimmed;

  return {
    valid: issues.length === 0,
    issues,
    warnings,
    fixable,
  };
}

export type Ref2VaRecipeId = 'character_sheet' | 'motion_transfer' | 'character_swap';

/**
 * Generates zero-risk specialized Ref2VA prompt templates ported from the
 * Antigravity Anime/Cinema workflow pack (Character Sheet, Motion Transfer,
 * and Character/Outfit Swap).
 */
export function buildRef2VaRecipeTemplate(
  recipe: Ref2VaRecipeId,
  durationSeconds = 5,
  assets: ReferenceAsset[] = []
): string {
  const dur = Math.max(4, durationSeconds);
  const midCutSec = Math.max(2, Math.min(dur - 1.5, Math.round(dur * 0.54 * 2) / 2));
  const midCutStamp = `00:${midCutSec.toFixed(3).padStart(6, '0')}`;

  const images = assets.filter((a) => a.kind === 'image');
  const audios = assets.filter((a) => a.kind === 'audio');
  const hasAudio = audios.length > 0;
  const img1Name = images[0]?.name ? ` (${images[0].name})` : '';
  const audioDef = hasAudio
    ? `\n<Audio 1> is the voice-timbre reference for <Subject 1> (S1).`
    : '';
  const audioRet = hasAudio
    ? `\n<Audio 1>: reference - match the vocal timbre and delivery cadence of <Audio 1> without copying the original clip.`
    : '';
  const voicePhrase = hasAudio ? ' in the voice referenced from <Audio 1>' : '';

  if (recipe === 'motion_transfer') {
    const taskRoles = ['reference generation', ...(hasAudio ? ['audio reference'] : [])].join(' + ');
    return [
      `subject_definitions:\n<Subject 1> is the character shown in <Picture 1>${img1Name}, keeping exact facial features, hairstyle, proportions, and outfit details.\n<Video 1> supplies the camera choreography, motion timing, and pacing reference only.${audioDef}`,
      `summary:\n[${taskRoles}] <Subject 1> performs the dynamic movement choreography guided by <Video 1> inside a newly rendered atmospheric environment.`,
      `retention_analysis:\n<Subject 1> (appears in [Shot 1], [Shot 2]): fully_preserved - maintain exact face, hair silhouette, outfit colors, and proportions across all motion.\n<Video 1> (motion and camera guide): weak_reference - transfer camera movement, blocking, and timing rhythm only; do not carry over its original subject or background.${audioRet}`,
      `detailed_description:\nCrisp cinematic framing with clean lighting, sharp motion arcs, and fluid cloth and hair secondary physics.\n[Shot 1] Following the camera sweep and kinetic timing of <Video 1>, a medium-wide tracking shot follows <Subject 1> dashing forward across a wind-swept rooftop at twilight as their coat snaps in the breeze. The camera tracks smoothly at fast speed.\n[Shot 2] At ${midCutStamp}, the camera cuts to a tight dramatic close-up as <Subject 1> (S1) plants their stance, locks eyes toward the lens, and speaks firmly${voicePhrase}: <d>[English] Right on time.</d>`,
      `overall_soundscape:\nSharp wind gusts rush across the rooftop as boots strike concrete and fabric snaps crisply in motion.`,
      `non_diegetic_music:\nDriving percussive pulse with taut low strings building steadily into the final close-up.`,
    ].join('\n\n');
  }

  if (recipe === 'character_swap') {
    const taskRoles = ['video editing', ...(hasAudio ? ['audio reference'] : [])].join(' + ');
    return [
      `subject_definitions:\n<Video 1> is the source video whose background setting, lighting direction, camera motion, and body timing are kept.\n<Subject 1> is the replacement character and outfit shown in <Picture 1>${img1Name}.${audioDef}`,
      `summary:\n[${taskRoles}] Replaces the performer in <Video 1> with <Subject 1> from <Picture 1> while preserving the source clip's camera movement, background environment, and timing.`,
      `retention_analysis:\n<Video 1> (appears in [Shot 1]): partially_preserved - keep the original environment, lighting, camera trajectory, and action timing while swapping the foreground character.\n<Subject 1> (appears in [Shot 1]): attribute_transfer - transfer <Subject 1>'s face, hair, and full outfit onto the performer in <Video 1> with consistent lighting integration.${audioRet}`,
      `detailed_description:\nSeamless lighting-matched edit preserving the exact lens perspective, color grading, and motion cadence of <Video 1>.\n[Shot 1] Matching the framing and camera movement of <Video 1>, <Subject 1> seamlessly takes the place of the original subject in the scene, moving in sync with the source timing while shadows and rim light wrap naturally across their clothing and hair. <Subject 1> (S1) glances toward the camera and says${voicePhrase}: <d>[English] Much better.</d>`,
      `overall_soundscape:\nNatural ambient room tone and synchronized footsteps matching the physical pacing of <Video 1>.`,
      `non_diegetic_music:\nN/A`,
    ].join('\n\n');
  }

  // Default: character_sheet (Turnaround / Expression Sheet Ref2VA — merges <Picture 1> strictly into <Subject 1>)
  const taskRoles = ['reference generation', ...(hasAudio ? ['audio reference'] : [])].join(' + ');
  return [
    `subject_definitions:\n<Subject 1> is the character shown across the turnaround and expression reference in <Picture 1>${img1Name}, keeping exact facial geometry, hairstyle, eye color, outfit silhouette, and accessories.${audioDef}`,
    `summary:\n[${taskRoles}] Brings <Subject 1> from the character sheet into a two-shot cinematic scene with faithful identity lock and synchronized audio.`,
    `retention_analysis:\n<Subject 1> (appears in [Shot 1], [Shot 2]): fully_preserved - retain exact facial structure, hair highlights, outfit details, and silhouette from <Picture 1> without turning the shot into a static reference sheet.${audioRet}`,
    `detailed_description:\nClean cinematic framing with crisp line/surface clarity, natural directional rim lighting, and cohesive color harmony.\n[Shot 1] A medium-wide shot frames <Subject 1> stepping out onto a sunlit balcony overlooking a distant skyline as gentle wind lifts strands of hair. The camera pushes in with small amplitude at slow speed as <Subject 1> turns toward the view.\n[Shot 2] At ${midCutStamp}, the camera cuts to a medium close-up of <Subject 1> (S1) smiling with bright eyes and speaking clearly${voicePhrase}: <d>[English] Everything looks clear from up here.</d> They relax their shoulders as sunlight glints across the railing.`,
    `overall_soundscape:\nSoft breeze rustles clothing and hair over faint distant city ambience and a gentle step against stone.`,
    `non_diegetic_music:\nWarm acoustic piano arpeggio at a moderate tempo with light strings swelling softly at the end.`,
  ].join('\n\n');
}
