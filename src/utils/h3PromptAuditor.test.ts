import test from 'node:test';
import assert from 'node:assert/strict';
import {
  H3_VFX_EMBEDDINGS,
  PIKA_FLEX_MANUAL_SIGMAS,
  auditH3Prompt,
  buildRef2VaRecipeTemplate,
  normalizeH3Prompt,
} from './h3PromptAuditor';

test('H3_VFX_EMBEDDINGS lists all 10 official zero-VRAM MiniMax H3 embeddings', () => {
  assert.equal(H3_VFX_EMBEDDINGS.length, 10);
  const tokens = new Set(H3_VFX_EMBEDDINGS.map((e) => e.token));
  assert.ok(tokens.has('embedding:minimaxh3_bullet_time'));
  assert.ok(tokens.has('embedding:minimaxh3_art_is_explosion'));
  assert.ok(tokens.has('embedding:minimaxh3_truman_show'));
  assert.equal(PIKA_FLEX_MANUAL_SIGMAS.split(',').length, 7);
});

test('normalizeH3Prompt deterministically fixes code fences, [Shot 1] timestamps, missing summary role, and (S1) in retention_analysis', () => {
  const broken = [
    '```text',
    'subject_definitions:',
    '<Subject 1> is the heroine in <Picture 1>.',
    '',
    'summary:',
    '<Subject 1> walks through a neon alley.',
    '',
    'retention_analysis:',
    '<Subject 1> (S1) (appears in [Shot 1]): fully_preserved - keep exact face.',
    '',
    'detailed_description:',
    'Cinematic anime framing.',
    '[Shot 1] At 00:00.000, <Subject 1> (S1) walks forward and says: <d>[English] Ready.</d>',
    '',
    'overall_soundscape:',
    'Soft footsteps on wet asphalt.',
    '',
    'non_diegetic_music:',
    'N/A',
    '```',
  ].join('\n');

  const beforeAudit = auditH3Prompt(broken, 'Ref2VA', 5);
  assert.equal(beforeAudit.valid, false);
  assert.equal(beforeAudit.fixable, true);
  assert.ok(beforeAudit.issues.some((i) => i.includes('code fences')));
  assert.ok(beforeAudit.issues.some((i) => i.includes('[Shot 1]')));
  assert.ok(beforeAudit.issues.some((i) => i.includes('summary:')));
  assert.ok(beforeAudit.issues.some((i) => i.includes('retention_analysis')));

  const fixed = normalizeH3Prompt(broken, 'Ref2VA');
  const afterAudit = auditH3Prompt(fixed, 'Ref2VA', 5);
  assert.equal(afterAudit.valid, true, `Expected clean audit, got: ${afterAudit.issues.join('; ')}`);
  assert.ok(fixed.includes('[reference generation] <Subject 1>'));
  assert.equal(fixed.includes('[Shot 1] At 00:00.000'), false);
  assert.equal(/retention_analysis:[\s\S]*\(S1\)[\s\S]*detailed_description:/.test(fixed), false);
});

test('auditH3Prompt catches out-of-range shot timestamps, unbalanced <d> tags, and orphan character-sheet <Picture 1> lines', () => {
  const badTiming = [
    'subject_definitions:',
    '<Subject 1> is the pilot shown in <Picture 1>.',
    '',
    'summary:',
    '[reference generation] <Subject 1> prepares for launch.',
    '',
    'retention_analysis:',
    '<Subject 1> (appears in [Shot 1]): fully_preserved - keep suit.',
    '<Picture 1>: fully_preserved - orphan duplicate line.',
    '',
    'detailed_description:',
    'Sci-fi cinematic style.',
    '[Shot 1] <Subject 1> (S1) says: <d>[English] Launch!',
    '[Shot 2] At 00:07.500, camera cuts to cockpit.',
    '',
    'overall_soundscape:',
    'Engine hum.',
    '',
    'non_diegetic_music:',
    'N/A',
  ].join('\n');

  const res = auditH3Prompt(badTiming, 'Ref2VA', 5);
  assert.equal(res.valid, false);
  assert.ok(res.issues.some((i) => i.includes('Unbalanced dialogue tags')));
  assert.ok(res.issues.some((i) => i.includes('exceeds the snapped')));
  assert.ok(res.warnings.some((w) => w.includes('<picture 1>')));
});

test('buildRef2VaRecipeTemplate produces spec-clean prompts for character_sheet, motion_transfer, and character_swap', () => {
  for (const recipe of ['character_sheet', 'motion_transfer', 'character_swap'] as const) {
    const prompt = buildRef2VaRecipeTemplate(recipe, 5, [
      { id: '1', kind: 'image', slotIndex: 1, name: 'hero_sheet.png', mimeType: 'image/png', sizeBytes: 1000 },
      { id: '2', kind: 'audio', slotIndex: 1, name: 'voice.wav', mimeType: 'audio/wav', sizeBytes: 2000 },
    ]);
    const audit = auditH3Prompt(prompt, 'Ref2VA', 5);
    assert.equal(audit.valid, true, `Recipe ${recipe} failed audit: ${audit.issues.join('; ')}`);
    assert.equal(audit.warnings.length, 0, `Recipe ${recipe} had warnings: ${audit.warnings.join('; ')}`);
  }
});
