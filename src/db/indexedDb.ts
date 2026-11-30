import {
  CanonicalLibraryState,
  LibraryBackupPayload,
  StandardAssetExportPayload,
} from '../types';
import {
  computeIndexedDbOpenAction,
  DEFAULT_PREFERENCES,
  normalizeCanonicalState,
} from '../utils/backupImport';

const DB_NAME = 'NeonAtelierDB';
export const DB_SCHEMA_VERSION = 6;
const STORE_STATE = 'library_state';
const STORE_BLOBS = 'asset_blobs';
const STATE_KEY = 'canonical';

let activeDbPromise: Promise<IDBDatabase> | null = null;

function ensureObjectStores(db: IDBDatabase) {
  if (!db.objectStoreNames.contains(STORE_STATE)) {
    db.createObjectStore(STORE_STATE);
  }
  if (!db.objectStoreNames.contains(STORE_BLOBS)) {
    db.createObjectStore(STORE_BLOBS);
  }
}

function attachDbLifecycle(db: IDBDatabase) {
  db.onversionchange = () => {
    activeDbPromise = null;
    try {
      db.close();
    } catch {
      // ignore
    }
  };
  db.onclose = () => {
    activeDbPromise = null;
  };
}

function openDatabaseInternal(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment'));
      return;
    }

    // Open without specifying a version first so an existing higher version (e.g. v5) never triggers VersionError.
    const probeReq = indexedDB.open(DB_NAME);
    probeReq.onupgradeneeded = () => {
      ensureObjectStores(probeReq.result);
    };
    probeReq.onblocked = () => {
      reject(new Error('IndexedDB open was blocked by another tab or pending connection.'));
    };
    probeReq.onerror = () => {
      reject(probeReq.error || new Error('Failed to open NeonAtelierDB'));
    };
    probeReq.onsuccess = () => {
      const existingDb = probeReq.result;
      const plan = computeIndexedDbOpenAction(
        existingDb.version,
        Array.from(existingDb.objectStoreNames),
        [STORE_STATE, STORE_BLOBS],
        DB_SCHEMA_VERSION
      );

      if (!plan.needsUpgrade) {
        attachDbLifecycle(existingDb);
        resolve(existingDb);
        return;
      }

      // Close probe connection before upgrading to targetVersion so we never self-block.
      try {
        existingDb.close();
      } catch {
        // ignore
      }

      const upgradeReq = indexedDB.open(DB_NAME, plan.targetVersion);
      upgradeReq.onupgradeneeded = () => {
        ensureObjectStores(upgradeReq.result);
      };
      upgradeReq.onblocked = () => {
        reject(new Error('IndexedDB upgrade was blocked by another open tab.'));
      };
      upgradeReq.onerror = () => {
        reject(upgradeReq.error || new Error('Failed to upgrade NeonAtelierDB'));
      };
      upgradeReq.onsuccess = () => {
        const upgradedDb = upgradeReq.result;
        attachDbLifecycle(upgradedDb);
        resolve(upgradedDb);
      };
    };
  });
}

function openDatabase(): Promise<IDBDatabase> {
  if (!activeDbPromise) {
    activeDbPromise = openDatabaseInternal().catch((err) => {
      activeDbPromise = null;
      throw err;
    });
  }
  return activeDbPromise;
}

export async function pushBlobToServer(blobKey: string, blob: Blob): Promise<void> {
  if (typeof fetch === 'undefined') return;
  await fetch(`/api/blobs/${encodeURIComponent(blobKey)}`, {
    method: 'PUT',
    headers: { 'Content-Type': blob.type || 'application/octet-stream' },
    body: blob,
  });
}

export async function fetchBlobFromServer(blobKey: string): Promise<Blob | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const res = await fetch(`/api/blobs/${encodeURIComponent(blobKey)}`);
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

export async function clearServerBlobs(): Promise<void> {
  if (typeof fetch === 'undefined') return;
  try {
    await fetch('/api/blobs', { method: 'DELETE' });
  } catch {
    // ignore network failure when running offline
  }
}

export async function hydrateCanonicalStateBlobs(
  normalized: CanonicalLibraryState,
  existingDb?: IDBDatabase
): Promise<CanonicalLibraryState> {
  const db = existingDb || (await openDatabase().catch(() => null));

  const hydratedArtworks = await Promise.all(
    normalized.artworks.map(async (art) => {
      if (art.blobKey) {
        try {
          if (db) {
            const localBlob = await loadBlob(art.blobKey, db);
            if (localBlob) {
              const detached = await ensureDetachedBlob(localBlob);
              if (detached !== localBlob) {
                await saveBlob(art.blobKey, detached).catch(() => {});
              }
              return { ...art, imageUrl: URL.createObjectURL(detached) };
            }
          }
          // Not in this browser's IndexedDB (e.g. mobile LAN browser): fetch from server app_data/blobs
          const remoteBlob = await fetchBlobFromServer(art.blobKey);
          if (remoteBlob) {
            if (db) {
              await saveBlobLocalOnly(art.blobKey, remoteBlob, db).catch(() => {});
            }
            return { ...art, imageUrl: URL.createObjectURL(remoteBlob) };
          }
          return {
            ...art,
            imageUrl: art.imageUrl || `/api/blobs/${encodeURIComponent(art.blobKey)}`,
          };
        } catch {
          // Keep existing imageUrl if blob lookup fails
        }
      }
      return art;
    })
  );

  const hydratedPresets = normalized.presets.map((preset) => {
    if (preset.imageUrl && !preset.imageUrl.startsWith('blob:')) return preset;
    const matchArt = hydratedArtworks.find(
      (a) => a.category === 'Full Preset' && a.matchedPresetId === preset.id && a.imageUrl
    );
    return matchArt ? { ...preset, imageUrl: matchArt.imageUrl } : preset;
  });

  return {
    ...normalized,
    presets: hydratedPresets,
    artworks: hydratedArtworks,
  };
}

function serializeStateForPersistence(state: CanonicalLibraryState): CanonicalLibraryState {
  const artworkBlobUrlByPreset = new Set(
    state.artworks
      .filter((a) => a.blobKey && a.matchedPresetId)
      .map((a) => a.matchedPresetId)
  );
  return {
    ...state,
    presets: state.presets.map((p) =>
      p.imageUrl && p.imageUrl.startsWith('blob:') && artworkBlobUrlByPreset.has(p.id)
        ? { ...p, imageUrl: '' }
        : p
    ),
    artworks: state.artworks.map((a) => ({
      ...a,
      imageUrl: a.blobKey ? '' : a.imageUrl,
    })),
  };
}

export async function loadServerLibraryState(): Promise<CanonicalLibraryState | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const res = await fetch('/api/library', { cache: 'no-store' });
    if (!res.ok) return null;
    const json = (await res.json()) as { exists?: boolean; library?: Partial<CanonicalLibraryState> | null };
    if (!json?.exists || !json.library) return null;
    const normalized = normalizeCanonicalState(json.library);
    return await hydrateCanonicalStateBlobs(normalized);
  } catch {
    return null;
  }
}

export async function saveServerLibraryState(state: CanonicalLibraryState): Promise<void> {
  if (typeof fetch === 'undefined') return;
  try {
    const serializable = serializeStateForPersistence(state);
    await fetch('/api/library', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(serializable),
    });
  } catch {
    // ignore offline/static mode
  }
}

export async function loadCanonicalState(): Promise<CanonicalLibraryState | null> {
  const db = await openDatabase();
  const state = await new Promise<CanonicalLibraryState | null>((resolve, reject) => {
    const tx = db.transaction(STORE_STATE, 'readonly');
    const req = tx.objectStore(STORE_STATE).get(STATE_KEY);
    req.onsuccess = () => resolve((req.result as CanonicalLibraryState) || null);
    req.onerror = () => reject(req.error);
  });

  if (!state) return null;
  const normalized = normalizeCanonicalState(state);
  return await hydrateCanonicalStateBlobs(normalized, db);
}

export async function saveCanonicalState(state: CanonicalLibraryState): Promise<void> {
  const db = await openDatabase();
  const serializable = serializeStateForPersistence(state);

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_STATE, 'readwrite');
    tx.objectStore(STORE_STATE).put(serializable, STATE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to persist state'));
  });
}

export async function ensureDetachedBlob(input: Blob): Promise<Blob> {
  const isFileLike =
    (typeof File !== 'undefined' && input instanceof File) ||
    input.constructor?.name === 'File';
  if (!isFileLike) {
    return input;
  }
  const buf = await input.arrayBuffer();
  return new Blob([buf], { type: input.type || 'application/octet-stream' });
}

async function saveBlobLocalOnly(blobKey: string, blob: Blob, existingDb?: IDBDatabase): Promise<Blob> {
  const detached = await ensureDetachedBlob(blob);
  const db = existingDb || (await openDatabase());
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    tx.objectStore(STORE_BLOBS).put(detached, blobKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to store image blob'));
  });
  return detached;
}

export async function saveBlob(blobKey: string, blob: Blob): Promise<void> {
  const detached = await saveBlobLocalOnly(blobKey, blob);
  await pushBlobToServer(blobKey, detached).catch(() => {});
}

async function loadBlob(blobKey: string, existingDb?: IDBDatabase): Promise<Blob | null> {
  const db = existingDb || (await openDatabase());
  return new Promise<Blob | null>((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readonly');
    const req = tx.objectStore(STORE_BLOBS).get(blobKey);
    req.onsuccess = () => resolve((req.result as Blob) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteBlob(blobKey: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    tx.objectStore(STORE_BLOBS).delete(blobKey);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllAssetBlobs(): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BLOBS, 'readwrite');
    tx.objectStore(STORE_BLOBS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to clear stored image blobs'));
  });
  await clearServerBlobs();
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

export async function buildFullLibraryBackup(
  state: CanonicalLibraryState
): Promise<LibraryBackupPayload> {
  const db = await openDatabase();
  const embeddedBlobs: Record<string, string> = {};

  for (const art of state.artworks) {
    if (art.blobKey) {
      const blob = await loadBlob(art.blobKey, db);
      if (blob) {
        embeddedBlobs[art.blobKey] = await blobToDataUrl(blob);
      }
    }
  }

  return {
    app: 'Neon Atelier PRO',
    kind: 'full-library-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    library: {
      ...state,
      artworks: state.artworks.map((a) => ({
        ...a,
        imageUrl: a.blobKey ? '' : a.imageUrl,
      })),
    },
    embeddedBlobs,
  };
}

export async function restoreFullLibraryBackup(
  payload: unknown
): Promise<CanonicalLibraryState> {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Backup file is not a valid JSON object.');
  }
  const p = payload as Partial<LibraryBackupPayload>;
  const appValid =
    !p.app || (typeof p.app === 'string' && p.app.toLowerCase().startsWith('neon atelier'));
  if (!appValid || !p.library) {
    throw new Error('File is not a supported Neon Atelier PRO full library backup.');
  }
  const lib = p.library;
  if (
    !Array.isArray(lib.franchises) ||
    !Array.isArray(lib.characters) ||
    !Array.isArray(lib.artworks) ||
    !Array.isArray(lib.presets) ||
    !Array.isArray(lib.attires)
  ) {
    throw new Error('Backup library structure is incomplete or corrupted.');
  }

  // Restore blobs first before committing state
  const blobs = p.embeddedBlobs || {};
  for (const [blobKey, dataUrl] of Object.entries(blobs)) {
    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:')) {
      const blob = await dataUrlToBlob(dataUrl);
      await saveBlob(blobKey, blob);
    }
  }

  // Hydrate URLs for restored artworks
  const hydratedArtworks = await Promise.all(
    lib.artworks.map(async (art) => {
      if (art.blobKey) {
        const blob = await loadBlob(art.blobKey);
        if (blob) {
          return { ...art, imageUrl: URL.createObjectURL(blob) };
        }
      }
      return art;
    })
  );

  const hydratedPresets = lib.presets.map((preset) => {
    if (typeof preset.imageUrl === 'string' && preset.imageUrl && !preset.imageUrl.startsWith('blob:')) {
      return preset;
    }
    const matchArt = hydratedArtworks.find(
      (a) => a.category === 'Full Preset' && a.matchedPresetId === preset.id && a.imageUrl
    );
    return matchArt ? { ...preset, imageUrl: matchArt.imageUrl } : preset;
  });

  const restoredState = normalizeCanonicalState(
    {
      ...lib,
      presets: hydratedPresets,
      artworks: hydratedArtworks,
    },
    DEFAULT_PREFERENCES
  );

  await saveCanonicalState(restoredState);
  return restoredState;
}

/**
 * Standard Asset Library Export — deliberately excludes Learned Attire Recognition patterns
 * and UI preferences so recognition knowledge is never treated as ordinary exportable assets.
 */
export async function buildStandardAssetExport(
  state: CanonicalLibraryState
): Promise<StandardAssetExportPayload> {
  const db = await openDatabase();
  const embeddedBlobs: Record<string, string> = {};

  for (const art of state.artworks) {
    if (art.blobKey) {
      const blob = await loadBlob(art.blobKey, db);
      if (blob) {
        embeddedBlobs[art.blobKey] = await blobToDataUrl(blob);
      }
    }
  }

  return {
    app: 'Neon Atelier PRO',
    kind: 'standard-asset-library',
    version: 1,
    exportedAt: new Date().toISOString(),
    assets: {
      franchises: state.franchises,
      characters: state.characters,
      attires: state.attires,
      presets: state.presets.map((p) => ({
        ...p,
        imageUrl: p.imageUrl.startsWith('blob:') ? '' : p.imageUrl,
      })),
      folders: state.folders,
      artworks: state.artworks.map((a) => ({
        ...a,
        imageUrl: a.blobKey ? '' : a.imageUrl,
      })),
      compositions: state.compositions,
      favorites: state.favorites,
      pinned: state.pinned,
      collections: state.collections,
      arrangements: state.arrangements,
    },
    embeddedBlobs,
  };
}

/**
 * Standard Asset Library Import — imports standard library assets while preserving
 * existing Learned Attire Recognition patterns and UI preferences untouched.
 */
export async function restoreStandardAssetExport(
  payload: unknown,
  currentState: CanonicalLibraryState
): Promise<CanonicalLibraryState> {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Asset export file is not a valid JSON object.');
  }
  const p = payload as Partial<StandardAssetExportPayload>;
  const appValid =
    !p.app || (typeof p.app === 'string' && p.app.toLowerCase().startsWith('neon atelier'));
  if (!appValid || !p.assets) {
    throw new Error('File is not a supported Neon Atelier PRO standard asset export.');
  }
  const assets = p.assets;
  if (
    !Array.isArray(assets.franchises) ||
    !Array.isArray(assets.characters) ||
    !Array.isArray(assets.artworks) ||
    !Array.isArray(assets.presets) ||
    !Array.isArray(assets.attires)
  ) {
    throw new Error('Standard asset export structure is incomplete or corrupted.');
  }

  const blobs = p.embeddedBlobs || {};
  for (const [blobKey, dataUrl] of Object.entries(blobs)) {
    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:')) {
      const blob = await dataUrlToBlob(dataUrl);
      await saveBlob(blobKey, blob);
    }
  }

  const hydratedArtworks = await Promise.all(
    assets.artworks.map(async (art) => {
      if (art.blobKey) {
        const blob = await loadBlob(art.blobKey);
        if (blob) {
          return { ...art, imageUrl: URL.createObjectURL(blob) };
        }
      }
      return art;
    })
  );

  const hydratedPresets = assets.presets.map((preset) => {
    if (typeof preset.imageUrl === 'string' && preset.imageUrl && !preset.imageUrl.startsWith('blob:')) {
      return preset;
    }
    const matchArt = hydratedArtworks.find(
      (a) => a.category === 'Full Preset' && a.matchedPresetId === preset.id && a.imageUrl
    );
    return matchArt ? { ...preset, imageUrl: matchArt.imageUrl } : preset;
  });

  const nextState: CanonicalLibraryState = normalizeCanonicalState(
    {
      ...currentState,
      franchises: assets.franchises,
      characters: assets.characters,
      attires: assets.attires,
      presets: hydratedPresets,
      folders: Array.isArray(assets.folders) ? assets.folders : [],
      artworks: hydratedArtworks,
      compositions: Array.isArray(assets.compositions) ? assets.compositions : [],
      favorites: Array.isArray(assets.favorites) ? assets.favorites : [],
      pinned: Array.isArray(assets.pinned) ? assets.pinned : [],
      collections: Array.isArray(assets.collections) ? assets.collections : [],
      arrangements: assets.arrangements || {},
      // Explicitly preserve learned recognition patterns & preferences
      patterns: currentState.patterns,
      preferences: currentState.preferences,
    },
    currentState.preferences
  );

  await saveCanonicalState(nextState);
  return nextState;
}

export async function getStorageEstimateInfo(): Promise<{
  usageBytes: number;
  quotaBytes: number;
  dbName: string;
}> {
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return {
        usageBytes: est.usage || 0,
        quotaBytes: est.quota || 0,
        dbName: DB_NAME,
      };
    } catch {
      // ignore
    }
  }
  return { usageBytes: 0, quotaBytes: 0, dbName: DB_NAME };
}
