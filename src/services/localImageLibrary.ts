import {
  ANTIGRAVITY_ARCHIVE_IMAGES,
  type AntigravityArchiveImage,
} from '../utils/antigravityImageCatalog';

export interface StoredLibraryImage {
  id: string;
  name: string;
  filename: string;
  collection: string;
  mimeType: string;
  sizeBytes: number;
  source: 'antigravity' | 'user';
  addedAt: string;
  blob: Blob;
}

export interface LibraryImageView extends Omit<StoredLibraryImage, 'blob'> {
  blob: Blob;
  previewUrl: string;
}

const DB_NAME = 'h3_colab_studio_local_refs_v1';
const DB_VERSION = 1;
const STORE_NAME = 'images';

function openImageDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser context.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open local image storage.'));
  });
}

function getAllRecords(db: IDBDatabase): Promise<StoredLibraryImage[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result as StoredLibraryImage[]) || []);
    req.onerror = () => reject(req.error || new Error('Failed reading stored images.'));
  });
}

function putRecord(db: IDBDatabase, item: StoredLibraryImage): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error(`Failed saving "${item.name}" to browser storage.`));
  });
}

function deleteRecord(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed deleting image from browser storage.'));
  });
}

export async function listStoredLibraryImages(): Promise<StoredLibraryImage[]> {
  const db = await openImageDb();
  try {
    const all = await getAllRecords(db);
    return all.sort((a, b) => {
      if (a.collection !== b.collection) return a.collection.localeCompare(b.collection);
      return a.name.localeCompare(b.name);
    });
  } finally {
    db.close();
  }
}

export async function syncAntigravityArchiveToBrowserStorage(
  onProgress?: (loaded: number, total: number) => void
): Promise<{ imported: number; totalStored: number }> {
  const db = await openImageDb();
  try {
    const existing = await getAllRecords(db);
    const existingIds = new Set(existing.map((i) => i.id));
    const missing: AntigravityArchiveImage[] = ANTIGRAVITY_ARCHIVE_IMAGES.filter(
      (img) => !existingIds.has(img.id)
    );

    if (missing.length === 0) {
      onProgress?.(ANTIGRAVITY_ARCHIVE_IMAGES.length, ANTIGRAVITY_ARCHIVE_IMAGES.length);
      return { imported: 0, totalStored: existing.length };
    }

    let imported = 0;
    const total = missing.length;
    const now = new Date().toISOString();

    // Fetch in small batches of 4 to avoid saturating browser connections
    for (let i = 0; i < missing.length; i += 4) {
      const batch = missing.slice(i, i + 4);
      const fetched = await Promise.all(
        batch.map(async (item) => {
          const res = await fetch(item.assetUrl);
          if (!res.ok) {
            throw new Error(`Failed fetching archive image ${item.name} (HTTP ${res.status})`);
          }
          const blob = await res.blob();
          return {
            id: item.id,
            name: item.name,
            filename: item.filename,
            collection: item.collection,
            mimeType: blob.type || item.mimeType,
            sizeBytes: blob.size || item.sizeBytes,
            source: 'antigravity' as const,
            addedAt: now,
            blob,
          };
        })
      );

      for (const record of fetched) {
        await putRecord(db, record);
        imported += 1;
        onProgress?.(imported, total);
      }
    }

    const finalAll = await getAllRecords(db);
    return { imported, totalStored: finalAll.length };
  } finally {
    db.close();
  }
}

export async function saveUserFilesToLocalLibrary(
  files: FileList | File[],
  collection = 'My Uploads'
): Promise<StoredLibraryImage[]> {
  const db = await openImageDb();
  const saved: StoredLibraryImage[] = [];
  try {
    const list = Array.from(files);
    for (const file of list) {
      if (!file.type.startsWith('image/')) continue;
      const record: StoredLibraryImage = {
        id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        filename: file.name,
        collection,
        mimeType: file.type || 'image/png',
        sizeBytes: file.size,
        source: 'user',
        addedAt: new Date().toISOString(),
        blob: file,
      };
      await putRecord(db, record);
      saved.push(record);
    }
    return saved;
  } finally {
    db.close();
  }
}

export async function deleteStoredLibraryImage(id: string): Promise<void> {
  const db = await openImageDb();
  try {
    await deleteRecord(db, id);
  } finally {
    db.close();
  }
}

export function storedImageToFile(item: Pick<StoredLibraryImage, 'filename' | 'mimeType' | 'blob'>): File {
  return new File([item.blob], item.filename, {
    type: item.mimeType || item.blob.type || 'image/png',
  });
}

export function storedImageToDataUrl(item: Pick<StoredLibraryImage, 'blob'>): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed converting stored image to data URL.'));
    reader.readAsDataURL(item.blob);
  });
}
