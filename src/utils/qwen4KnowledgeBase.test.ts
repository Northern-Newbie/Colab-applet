import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_PINNED_KNOWLEDGE_IDS,
  QWEN4_KNOWLEDGE_DOCS,
  estimatePinnedKnowledgeTokens,
  filterKnowledgeDocs,
  formatKnowledgeContextBlock,
} from './qwen4KnowledgeBase';
import {
  ANTIGRAVITY_ARCHIVE_IMAGES,
  filterLibraryImages,
  getLibraryCollections,
} from './antigravityImageCatalog';
import { buildQwen4DirectorMessages } from './qwen4Director';

test('QWEN4_KNOWLEDGE_DOCS contains all 13 archive skills/docs and every asset exists on disk', () => {
  assert.equal(QWEN4_KNOWLEDGE_DOCS.length, 13);
  assert.ok(DEFAULT_PINNED_KNOWLEDGE_IDS.includes('anime-h3-r2v-director'));
  assert.ok(DEFAULT_PINNED_KNOWLEDGE_IDS.includes('h3-prompt-writing'));
  assert.ok(DEFAULT_PINNED_KNOWLEDGE_IDS.includes('h3-shorthand'));

  for (const doc of QWEN4_KNOWLEDGE_DOCS) {
    const diskPath = path.resolve(process.cwd(), 'public', doc.assetUrl.replace(/^\/+/, ''));
    assert.ok(fs.existsSync(diskPath), `Missing doc asset on disk: ${diskPath}`);
  }
});

test('estimatePinnedKnowledgeTokens and filterKnowledgeDocs work accurately', () => {
  const defaultTokens = estimatePinnedKnowledgeTokens(DEFAULT_PINNED_KNOWLEDGE_IDS);
  assert.ok(defaultTokens > 2000 && defaultTokens < 10000);

  const skillsOnly = filterKnowledgeDocs('', 'skill');
  assert.equal(skillsOnly.length, 3);

  const shorthandMatches = filterKnowledgeDocs('shorthand', 'all');
  assert.equal(shorthandMatches.length, 1);
  assert.equal(shorthandMatches[0].id, 'h3-shorthand');
});

test('formatKnowledgeContextBlock wraps docs cleanly and integrates into buildQwen4DirectorMessages', () => {
  const block = formatKnowledgeContextBlock([
    { title: 'SHORTHAND.md', content: 'Rule 1: Six sections in order.' },
  ]);
  assert.ok(block.includes('<antigravity_doc title="SHORTHAND.md">'));
  assert.ok(block.includes('Rule 1: Six sections in order.'));

  const msgs = buildQwen4DirectorMessages({
    idea: 'Test shot',
    mode: 'Ref2VA',
    durationSeconds: 5.17,
    knowledgeContext: block,
  });
  assert.ok(String(msgs[0].content).includes('SHORTHAND.md'));
});

test('ANTIGRAVITY_ARCHIVE_IMAGES contains all 32 deduplicated archive images on disk across collections', () => {
  assert.equal(ANTIGRAVITY_ARCHIVE_IMAGES.length, 32);
  const ids = new Set(ANTIGRAVITY_ARCHIVE_IMAGES.map((i) => i.id));
  assert.equal(ids.size, 32);

  const collections = getLibraryCollections(ANTIGRAVITY_ARCHIVE_IMAGES);
  assert.ok(collections.includes('Chocolate drop'));
  assert.ok(collections.includes('Gold slathering'));
  assert.ok(collections.includes('Toki Blue Archive Mud Bath'));
  assert.ok(collections.includes('Qwen 4 Working Folder'));

  const tokiOnly = filterLibraryImages(
    ANTIGRAVITY_ARCHIVE_IMAGES,
    'Toki Blue Archive Mud Bath',
    ''
  );
  assert.equal(tokiOnly.length, 5);

  for (const img of ANTIGRAVITY_ARCHIVE_IMAGES) {
    const diskPath = path.resolve(process.cwd(), 'public', img.assetUrl.replace(/^\/+/, ''));
    assert.ok(fs.existsSync(diskPath), `Missing archive image on disk: ${diskPath}`);
  }
});
