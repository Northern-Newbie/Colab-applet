import { useMemo, useRef, useState } from 'react';
import {
  Check,
  Database,
  FolderOpen,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { LibraryImageView } from '../services/localImageLibrary';
import {
  ANTIGRAVITY_ARCHIVE_IMAGES,
  filterLibraryImages,
  getLibraryCollections,
} from '../utils/antigravityImageCatalog';

interface LocalImageLibraryPanelProps {
  images: LibraryImageView[];
  isSyncing: boolean;
  syncProgress: { loaded: number; total: number } | null;
  libraryError: string | null;
  actionLabel: string;
  onSelectImage: (image: LibraryImageView) => Promise<void> | void;
  onSyncArchive: () => Promise<void>;
  onAddUserFiles: (files: FileList) => Promise<void>;
  onDeleteImage: (id: string) => Promise<void>;
  compact?: boolean;
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function LocalImageLibraryPanel({
  images,
  isSyncing,
  syncProgress,
  libraryError,
  actionLabel,
  onSelectImage,
  onSyncArchive,
  onAddUserFiles,
  onDeleteImage,
  compact = false,
}: LocalImageLibraryPanelProps) {
  const [selectedCollection, setSelectedCollection] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [justSelectedId, setJustSelectedId] = useState<string | null>(null);
  const uploadRef = useRef<HTMLInputElement | null>(null);

  const collections = useMemo(() => getLibraryCollections(images), [images]);
  const filtered = useMemo(
    () => filterLibraryImages(images, selectedCollection, searchQuery),
    [images, selectedCollection, searchQuery]
  );

  const totalMb = useMemo(
    () => (images.reduce((acc, i) => acc + i.sizeBytes, 0) / (1024 * 1024)).toFixed(1),
    [images]
  );

  const missingArchiveCount = useMemo(() => {
    const storedIds = new Set(images.map((i) => i.id));
    return ANTIGRAVITY_ARCHIVE_IMAGES.filter((img) => !storedIds.has(img.id)).length;
  }, [images]);

  const handlePick = async (img: LibraryImageView) => {
    await onSelectImage(img);
    setJustSelectedId(img.id);
    window.setTimeout(() => {
      setJustSelectedId((prev) => (prev === img.id ? null : prev));
    }, 1200);
  };

  return (
    <div
      data-testid="local-image-library"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
        <div className="flex items-center gap-2.5 min-w-0">
          <Database className="w-4 h-4 text-blue-600 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-slate-900">
              Local Browser Ref2VA Image Library (IndexedDB)
            </h3>
            <p className="text-[11px] text-slate-500">
              {images.length} images stored locally ({totalMb} MB) · persists across reloads for instant &lt;Picture N&gt; attachment.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={uploadRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void onAddUserFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => uploadRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Save Local Images
          </button>

          <button
            type="button"
            disabled={isSyncing}
            onClick={() => void onSyncArchive()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing && syncProgress
              ? `Importing ${syncProgress.loaded}/${syncProgress.total}...`
              : missingArchiveCount > 0
                ? `Pull ${missingArchiveCount} Archive Images`
                : 'Archive Synced (32/32)'}
          </button>
        </div>
      </div>

      {libraryError && (
        <div role="alert" className="mx-4 mt-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {libraryError}
        </div>
      )}

      {/* Collection & Search Filter */}
      <div className="px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Image collections">
          <button
            type="button"
            onClick={() => setSelectedCollection('all')}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              selectedCollection === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({images.length})
          </button>
          {collections.map((col) => {
            const count = images.filter((i) => i.collection === col).length;
            return (
              <button
                key={col}
                type="button"
                onClick={() => setSelectedCollection(col)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  selectedCollection === col
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                {col} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-52">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Search stored reference images"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search filenames..."
            className="w-full h-8 pl-8 pr-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-blue-600"
          />
        </div>
      </div>

      {/* Thumbnail Grid */}
      <div className={`p-4 overflow-y-auto ${compact ? 'max-h-72' : 'max-h-96'}`}>
        {filtered.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <FolderOpen className="w-6 h-6 text-slate-300 mx-auto" />
            <p className="text-xs text-slate-500">
              {isSyncing
                ? 'Pulling Antigravity archive images into local browser storage...'
                : 'No stored images match this filter. Click "Pull Archive Images" above to load all 32 archive references.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {filtered.map((img) => {
              const isJustSelected = justSelectedId === img.id;
              return (
                <div
                  key={img.id}
                  className="group border border-slate-200 rounded-lg overflow-hidden bg-white flex flex-col"
                >
                  <div className="relative aspect-square bg-slate-100 overflow-hidden">
                    <img
                      src={img.previewUrl}
                      alt={img.name}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => void onDeleteImage(img.id)}
                      aria-label={`Remove ${img.name} from browser storage`}
                      title="Remove from local browser storage"
                      className="absolute top-1.5 right-1.5 p-1 rounded bg-slate-900/70 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="p-2 flex-1 flex flex-col justify-between gap-2">
                    <div className="min-w-0">
                      <p
                        className="text-[11px] font-medium text-slate-800 truncate"
                        title={img.name}
                      >
                        {img.filename}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">
                        {img.collection} · {formatSize(img.sizeBytes)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handlePick(img)}
                      className={`w-full inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        isJustSelected
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 hover:bg-blue-600 text-slate-800 hover:text-white'
                      }`}
                    >
                      {isJustSelected ? (
                        <>
                          <Check className="w-3 h-3" />
                          Attached
                        </>
                      ) : (
                        <>
                          <Plus className="w-3 h-3" />
                          {actionLabel}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
