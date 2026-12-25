export type KnowledgeDocCategory = 'skill' | 'lookup' | 'guide' | 'reference' | 'example';

export interface Qwen4KnowledgeDoc {
  id: string;
  title: string;
  category: KnowledgeDocCategory;
  defaultPinned: boolean;
  summary: string;
  assetUrl: string;
  bytes: number;
  approxTokens: number;
}

export const QWEN4_KNOWLEDGE_DOCS: Qwen4KnowledgeDoc[] = [
  {
    "id": "qwen-core",
    "title": "QWEN.md",
    "category": "skill",
    "defaultPinned": true,
    "summary": "Qwen 4 workspace core instructions & skill routing.",
    "assetUrl": "/assets/qwen4-docs/qwen-core.md",
    "bytes": 1623,
    "approxTokens": 405
  },
  {
    "id": "anime-h3-r2v-director",
    "title": "anime-h3-r2v-director/SKILL.md",
    "category": "skill",
    "defaultPinned": true,
    "summary": "Anime & Manga Ref2VA specialist: turnaround rules, sakuga motion transfer, VFX embeddings & 5-point audit.",
    "assetUrl": "/assets/qwen4-docs/anime-h3-r2v-director.md",
    "bytes": 6825,
    "approxTokens": 1700
  },
  {
    "id": "h3-prompt-writing",
    "title": "h3-prompt-writing/SKILL.md",
    "category": "skill",
    "defaultPinned": true,
    "summary": "Official MiniMax H3 workflow skill covering T2VA, I2VA, FL2VA, L2VA & Ref2VA.",
    "assetUrl": "/assets/qwen4-docs/h3-prompt-writing.md",
    "bytes": 2663,
    "approxTokens": 655
  },
  {
    "id": "h3-shorthand",
    "title": "SHORTHAND.md",
    "category": "lookup",
    "defaultPinned": true,
    "summary": "Fast lookup cheatsheet: 6 sections, labels, summary roles, retention markers, camera tags & swap recipe.",
    "assetUrl": "/assets/qwen4-docs/h3-shorthand.md",
    "bytes": 5705,
    "approxTokens": 1410
  },
  {
    "id": "h3-quick-run",
    "title": "MINIMAX_H3_QUICK_RUN.md",
    "category": "lookup",
    "defaultPinned": false,
    "summary": "Frame-lattice (17k+5), reference limits, models, extensions, and VFX embeddings reference.",
    "assetUrl": "/assets/qwen4-docs/h3-quick-run.md",
    "bytes": 3378,
    "approxTokens": 842
  },
  {
    "id": "ref-en-guide",
    "title": "VIDEO_PROMPT_WRITING_GUIDE_ref_en.md",
    "category": "guide",
    "defaultPinned": false,
    "summary": "Complete official MiniMax H3 Full-Reference (Ref2VA) prompt writing specification.",
    "assetUrl": "/assets/qwen4-docs/ref-en-guide.md",
    "bytes": 23553,
    "approxTokens": 5888
  },
  {
    "id": "base-en-guide",
    "title": "VIDEO_PROMPT_WRITING_GUIDE_base_en.md",
    "category": "guide",
    "defaultPinned": false,
    "summary": "Complete official MiniMax H3 Base (T2VA/I2VA/FL2VA/L2VA) prompt writing specification.",
    "assetUrl": "/assets/qwen4-docs/base-en-guide.md",
    "bytes": 15773,
    "approxTokens": 3934
  },
  {
    "id": "prompting-pro-digest",
    "title": "prompting-pro-digest.md",
    "category": "guide",
    "defaultPinned": false,
    "summary": "Distilled pro prompting patterns, camera commands, and official gallery structures.",
    "assetUrl": "/assets/qwen4-docs/prompting-pro-digest.md",
    "bytes": 7344,
    "approxTokens": 1823
  },
  {
    "id": "h3-feature-highlights",
    "title": "h3-feature-highlights.md",
    "category": "guide",
    "defaultPinned": false,
    "summary": "Official MiniMax H3 capability matrix and full showcase prompt examples.",
    "assetUrl": "/assets/qwen4-docs/h3-feature-highlights.md",
    "bytes": 13347,
    "approxTokens": 3332
  },
  {
    "id": "pixforge-extract",
    "title": "pixforge-h3-guide-extract.txt",
    "category": "lookup",
    "defaultPinned": false,
    "summary": "Concise PixForge H3 label roles, retention terms, and worked Ref2VA example.",
    "assetUrl": "/assets/qwen4-docs/pixforge-extract.txt",
    "bytes": 3348,
    "approxTokens": 837
  },
  {
    "id": "local-deploy-h3",
    "title": "official/local-deploy-h3.md",
    "category": "reference",
    "defaultPinned": false,
    "summary": "Official local deployment, ComfyUI node wiring, and hardware documentation.",
    "assetUrl": "/assets/qwen4-docs/local-deploy-h3.md",
    "bytes": 33536,
    "approxTokens": 8370
  },
  {
    "id": "h3-models",
    "title": "official/models.md",
    "category": "reference",
    "defaultPinned": false,
    "summary": "MiniMax H3 model variants, durations, resolutions, and file limits.",
    "assetUrl": "/assets/qwen4-docs/h3-models.md",
    "bytes": 6027,
    "approxTokens": 1505
  },
  {
    "id": "ref2va-sakuga-example",
    "title": "examples/ref2va_sakuga_example.txt",
    "category": "example",
    "defaultPinned": false,
    "summary": "Verified 5.17s anime sakuga Ref2VA prompt example with 5 timed shots & Japanese dialogue.",
    "assetUrl": "/assets/qwen4-docs/ref2va-sakuga-example.txt",
    "bytes": 4080,
    "approxTokens": 1008
  }
];

export const DEFAULT_PINNED_KNOWLEDGE_IDS: string[] = QWEN4_KNOWLEDGE_DOCS
  .filter((d) => d.defaultPinned)
  .map((d) => d.id);

export function estimatePinnedKnowledgeTokens(docIds: string[]): number {
  const idSet = new Set(docIds);
  return QWEN4_KNOWLEDGE_DOCS.reduce(
    (sum, doc) => (idSet.has(doc.id) ? sum + doc.approxTokens : sum),
    0
  );
}

export function filterKnowledgeDocs(
  query: string,
  category: KnowledgeDocCategory | 'all' = 'all'
): Qwen4KnowledgeDoc[] {
  const q = query.trim().toLowerCase();
  return QWEN4_KNOWLEDGE_DOCS.filter((doc) => {
    if (category !== 'all' && doc.category !== category) return false;
    if (!q) return true;
    return (
      doc.title.toLowerCase().includes(q) ||
      doc.summary.toLowerCase().includes(q) ||
      doc.id.toLowerCase().includes(q)
    );
  });
}

export function formatKnowledgeContextBlock(
  docsToInject: Array<{ title: string; content: string }>
): string {
  if (docsToInject.length === 0) return '';
  const blocks = [...docsToInject]
    .filter((d) => d.content.trim().length > 0)
    .sort((a, b) => (a.title < b.title ? -1 : a.title > b.title ? 1 : 0))
    .map(
      (d) => `<antigravity_doc title="${d.title}">\n${d.content.trim()}\n</antigravity_doc>`
    );
  if (blocks.length === 0) return '';
  return (
    'The following Antigravity Qwen 4 skills, shorthand lookups, and MiniMax H3 documentation are loaded into your active context. Follow their exact syntax, rules, and constraints:\n\n' +
    blocks.join('\n\n')
  );
}

const docTextCache = new Map<string, string>();

export async function fetchKnowledgeDocContent(doc: Qwen4KnowledgeDoc): Promise<string> {
  const cached = docTextCache.get(doc.id);
  if (cached !== undefined) return cached;
  const res = await fetch(doc.assetUrl);
  if (!res.ok) {
    throw new Error(`Failed to load ${doc.title} (HTTP ${res.status}).`);
  }
  const text = await res.text();
  docTextCache.set(doc.id, text);
  return text;
}

export async function loadPinnedKnowledgeContext(pinnedIds: string[]): Promise<string> {
  const idSet = new Set(pinnedIds);
  const selected = QWEN4_KNOWLEDGE_DOCS
    .filter((d) => idSet.has(d.id))
    .sort((a, b) => (a.title < b.title ? -1 : a.title > b.title ? 1 : 0));
  if (selected.length === 0) return '';
  const loaded = await Promise.all(
    selected.map(async (doc) => ({
      title: doc.title,
      content: await fetchKnowledgeDocContent(doc).catch(() => ''),
    }))
  );
  return formatKnowledgeContextBlock(loaded);
}
