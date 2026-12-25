import { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  FileText,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  DEFAULT_PINNED_KNOWLEDGE_IDS,
  QWEN4_KNOWLEDGE_DOCS,
  estimatePinnedKnowledgeTokens,
  fetchKnowledgeDocContent,
  filterKnowledgeDocs,
  type KnowledgeDocCategory,
  type Qwen4KnowledgeDoc,
} from '../utils/qwen4KnowledgeBase';

interface Qwen4KnowledgePanelProps {
  pinnedDocIds: string[];
  onPinnedDocIdsChange: (next: string[]) => void;
}

const CATEGORIES: Array<{ id: KnowledgeDocCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All (13)' },
  { id: 'skill', label: 'Skills' },
  { id: 'lookup', label: 'Lookups' },
  { id: 'guide', label: 'Guides' },
  { id: 'reference', label: 'Official' },
  { id: 'example', label: 'Example' },
];

export function Qwen4KnowledgePanel({
  pinnedDocIds,
  onPinnedDocIdsChange,
}: Qwen4KnowledgePanelProps) {
  const [category, setCategory] = useState<KnowledgeDocCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeDoc, setActiveDoc] = useState<Qwen4KnowledgeDoc | null>(null);
  const [docContent, setDocContent] = useState<string>('');
  const [isLoadingDoc, setIsLoadingDoc] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [copiedDoc, setCopiedDoc] = useState(false);

  const pinnedSet = useMemo(() => new Set(pinnedDocIds), [pinnedDocIds]);
  const pinnedTokens = useMemo(
    () => estimatePinnedKnowledgeTokens(pinnedDocIds),
    [pinnedDocIds]
  );

  const filteredDocs = useMemo(
    () => filterKnowledgeDocs(searchQuery, category),
    [searchQuery, category]
  );

  const togglePin = (id: string) => {
    if (pinnedSet.has(id)) {
      onPinnedDocIdsChange(pinnedDocIds.filter((d) => d !== id));
    } else {
      onPinnedDocIdsChange([...pinnedDocIds, id]);
    }
  };

  const handleOpenDoc = async (doc: Qwen4KnowledgeDoc) => {
    setActiveDoc(doc);
    setDocError(null);
    setIsLoadingDoc(true);
    try {
      const content = await fetchKnowledgeDocContent(doc);
      setDocContent(content);
    } catch (err: unknown) {
      setDocError(err instanceof Error ? err.message : 'Failed loading document.');
      setDocContent('');
    } finally {
      setIsLoadingDoc(false);
    }
  };

  const handleCopyDoc = async () => {
    if (!docContent) return;
    try {
      await navigator.clipboard.writeText(docContent);
      setCopiedDoc(true);
      window.setTimeout(() => setCopiedDoc(false), 1800);
    } catch {
      setCopiedDoc(false);
    }
  };

  return (
    <section
      data-testid="qwen4-knowledge-panel"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <BookOpen className="w-4 h-4 text-blue-600 shrink-0" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Antigravity Qwen 4 Skills, Shorthand &amp; Reference Pack
            </h2>
            <p className="text-xs text-slate-500">
              Checked files are injected automatically into Qwen 4&apos;s 128k system context in both the Workbench and Ref2VA Director.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-mono tabular-nums text-slate-600">
            {pinnedDocIds.length}/{QWEN4_KNOWLEDGE_DOCS.length} pinned · ~{(pinnedTokens / 1000).toFixed(1)}k / 128k ctx
          </span>
          <button
            type="button"
            onClick={() => onPinnedDocIdsChange(DEFAULT_PINNED_KNOWLEDGE_IDS)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Default Pack
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="px-6 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg" role="group" aria-label="Knowledge doc categories">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                category === cat.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Filter Qwen 4 skills and docs"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter skills, guides, shorthand..."
            className="w-full h-8 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-blue-600"
          />
        </div>
      </div>

      {/* Document Grid + Optional Reader */}
      <div className={`grid grid-cols-1 ${activeDoc ? 'xl:grid-cols-12' : ''} divide-y xl:divide-y-0 xl:divide-x divide-slate-200`}>
        <div className={`${activeDoc ? 'xl:col-span-6' : ''} divide-y divide-slate-100 max-h-80 overflow-y-auto`}>
          {filteredDocs.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">
              No Qwen 4 skills or reference files match &ldquo;{searchQuery}&rdquo;.
            </p>
          ) : (
            filteredDocs.map((doc) => {
              const isPinned = pinnedSet.has(doc.id);
              const isOpen = activeDoc?.id === doc.id;
              return (
                <div
                  key={doc.id}
                  className={`flex items-start justify-between gap-3 px-5 py-3 transition-colors ${
                    isOpen ? 'bg-blue-50/50' : 'hover:bg-slate-50/80'
                  }`}
                >
                  <label className="flex items-start gap-2.5 flex-1 min-w-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPinned}
                      onChange={() => togglePin(doc.id)}
                      aria-label={`Pin ${doc.title} to Qwen 4 context`}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono font-semibold text-slate-900 truncate">
                          {doc.title}
                        </span>
                        <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                          ~{(doc.approxTokens / 1000).toFixed(1)}k tok
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 leading-snug">
                        {doc.summary}
                      </p>
                    </div>
                  </label>

                  <button
                    type="button"
                    onClick={() => void handleOpenDoc(doc)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileText className="w-3 h-3 text-slate-400" />
                    Read
                  </button>
                </div>
              );
            })
          )}
        </div>

        {activeDoc && (
          <div className="xl:col-span-6 flex flex-col max-h-80 bg-slate-50/40">
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 bg-white">
              <span className="text-xs font-mono font-semibold text-slate-900 truncate">
                {activeDoc.title}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyDoc()}
                  disabled={!docContent}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md cursor-pointer"
                >
                  {copiedDoc ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      Copy
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDoc(null)}
                  aria-label="Close document viewer"
                  className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {isLoadingDoc ? (
                <p className="text-xs text-slate-500">Loading {activeDoc.title}...</p>
              ) : docError ? (
                <p className="text-xs text-red-600">{docError}</p>
              ) : (
                <pre className="text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {docContent}
                </pre>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
