import {
  AppPreferences,
  CanonicalLibraryState,
  ComposerDraft,
  Composition,
  LibraryBackupPayload,
  StandardAssetExportPayload,
} from '../types';

export const DEFAULT_PREFERENCES: AppPreferences = {
  activeExperience: 'studio',
  hiddenLevels: [],
  showLevelBadges: false,
  presetPriorityEnabled: false,
  assetViewMode: 'grid',
  maxLevel: 20,
  browseLevelPreset: null,
  hideImagesActive: false,
  hideImagesShortcut: 'Ctrl+Shift+H',
  hideImagesButtonVisible: true,
};

export const DEFAULT_BLANK_DRAFT: ComposerDraft = {
  characterId: null,
  attireId: null,
  originalAttireEnabled: false,
  characterWeighted: false,
  characterWeight: 1.4,
  presetId: null,
  fourBlocks: {
    quality: '',
    characterAttire: '',
    bpe: '',
    bgLighting: '',
  },
  activeCompositionId: null,
  quickGenSourceArtworkId: null,
  quickGenNotice: null,
  dirty: false,
};

export type ClassifiedJsonImport =
  | {
      format: 'full-library-backup';
      label: string;
      description: string;
      payload: LibraryBackupPayload;
    }
  | {
      format: 'standard-asset-library';
      label: string;
      description: string;
      payload: StandardAssetExportPayload;
    }
  | {
      format: 'multi-composer-backup';
      label: string;
      description: string;
      compositions: Composition[];
    }
  | {
      format: 'raw-canonical-library';
      label: string;
      description: string;
      payload: LibraryBackupPayload;
    };

function hasCoreLibraryArrays(obj: Record<string, unknown>): boolean {
  return (
    Array.isArray(obj.franchises) &&
    Array.isArray(obj.characters) &&
    Array.isArray(obj.artworks) &&
    Array.isArray(obj.presets) &&
    Array.isArray(obj.attires)
  );
}

export function normalizeCanonicalState(
  raw: Partial<CanonicalLibraryState>,
  fallbackPreferences: AppPreferences = DEFAULT_PREFERENCES
): CanonicalLibraryState {
  const rawPrefs: Partial<AppPreferences> =
    raw.preferences && typeof raw.preferences === 'object' ? raw.preferences : {};
  const rawDraft: Partial<ComposerDraft> =
    raw.composerDraft && typeof raw.composerDraft === 'object' ? raw.composerDraft : {};
  const rawBlocks =
    rawDraft.fourBlocks && typeof rawDraft.fourBlocks === 'object'
      ? rawDraft.fourBlocks
      : DEFAULT_BLANK_DRAFT.fourBlocks;

  return {
    franchises: Array.isArray(raw.franchises) ? raw.franchises : [],
    characters: Array.isArray(raw.characters) ? raw.characters : [],
    attires: Array.isArray(raw.attires) ? raw.attires : [],
    presets: Array.isArray(raw.presets) ? raw.presets : [],
    folders: Array.isArray(raw.folders) ? raw.folders : [],
    artworks: Array.isArray(raw.artworks) ? raw.artworks : [],
    patterns: Array.isArray(raw.patterns) ? raw.patterns : [],
    compositions: Array.isArray(raw.compositions) ? raw.compositions : [],
    favorites: Array.isArray(raw.favorites) ? raw.favorites : [],
    pinned: Array.isArray(raw.pinned) ? raw.pinned : [],
    collections: Array.isArray(raw.collections) ? raw.collections : [],
    arrangements:
      raw.arrangements && typeof raw.arrangements === 'object' && !Array.isArray(raw.arrangements)
        ? raw.arrangements
        : {},
    preferences: {
      activeExperience:
        rawPrefs.activeExperience === 'browse' ||
        rawPrefs.activeExperience === 'mobile' ||
        rawPrefs.activeExperience === 'studio'
          ? rawPrefs.activeExperience
          : fallbackPreferences.activeExperience,
      hiddenLevels: Array.isArray(rawPrefs.hiddenLevels)
        ? rawPrefs.hiddenLevels
        : [...fallbackPreferences.hiddenLevels],
      showLevelBadges:
        typeof rawPrefs.showLevelBadges === 'boolean'
          ? rawPrefs.showLevelBadges
          : fallbackPreferences.showLevelBadges,
      presetPriorityEnabled:
        typeof rawPrefs.presetPriorityEnabled === 'boolean'
          ? rawPrefs.presetPriorityEnabled
          : fallbackPreferences.presetPriorityEnabled,
      assetViewMode:
        rawPrefs.assetViewMode === 'list' ||
        rawPrefs.assetViewMode === 'details' ||
        rawPrefs.assetViewMode === 'grid'
          ? rawPrefs.assetViewMode
          : fallbackPreferences.assetViewMode,
      maxLevel:
        typeof rawPrefs.maxLevel === 'number' && Number.isFinite(rawPrefs.maxLevel)
          ? rawPrefs.maxLevel
          : fallbackPreferences.maxLevel,
      browseLevelPreset:
        typeof rawPrefs.browseLevelPreset === 'number' && Number.isFinite(rawPrefs.browseLevelPreset)
          ? Math.min(20, Math.max(1, Math.round(rawPrefs.browseLevelPreset)))
          : rawPrefs.browseLevelPreset === null
          ? null
          : (fallbackPreferences.browseLevelPreset ?? null),
      hideImagesActive:
        typeof rawPrefs.hideImagesActive === 'boolean'
          ? rawPrefs.hideImagesActive
          : Boolean(fallbackPreferences.hideImagesActive),
      hideImagesShortcut:
        typeof rawPrefs.hideImagesShortcut === 'string'
          ? rawPrefs.hideImagesShortcut
          : fallbackPreferences.hideImagesShortcut ?? 'Ctrl+Shift+H',
      hideImagesButtonVisible:
        typeof rawPrefs.hideImagesButtonVisible === 'boolean'
          ? rawPrefs.hideImagesButtonVisible
          : fallbackPreferences.hideImagesButtonVisible ?? true,
    },
    composerDraft: {
      characterId: typeof rawDraft.characterId === 'string' ? rawDraft.characterId : null,
      attireId: typeof rawDraft.attireId === 'string' ? rawDraft.attireId : null,
      originalAttireEnabled: Boolean(rawDraft.originalAttireEnabled),
      characterWeighted: Boolean(rawDraft.characterWeighted),
      characterWeight:
        typeof rawDraft.characterWeight === 'number' && Number.isFinite(rawDraft.characterWeight)
          ? rawDraft.characterWeight
          : 1.4,
      presetId: typeof rawDraft.presetId === 'string' ? rawDraft.presetId : null,
      fourBlocks: {
        quality: typeof rawBlocks.quality === 'string' ? rawBlocks.quality : '',
        characterAttire:
          typeof rawBlocks.characterAttire === 'string' ? rawBlocks.characterAttire : '',
        bpe: typeof rawBlocks.bpe === 'string' ? rawBlocks.bpe : '',
        bgLighting: typeof rawBlocks.bgLighting === 'string' ? rawBlocks.bgLighting : '',
      },
      activeCompositionId:
        typeof rawDraft.activeCompositionId === 'string' ? rawDraft.activeCompositionId : null,
      quickGenSourceArtworkId:
        typeof rawDraft.quickGenSourceArtworkId === 'string'
          ? rawDraft.quickGenSourceArtworkId
          : null,
      quickGenNotice: typeof rawDraft.quickGenNotice === 'string' ? rawDraft.quickGenNotice : null,
      dirty: Boolean(rawDraft.dirty),
    },
    ...(typeof raw.lastModifiedAt === 'string' ? { lastModifiedAt: raw.lastModifiedAt } : {}),
  };
}

export function classifyJsonImportPayload(parsed: unknown): ClassifiedJsonImport {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Selected JSON file is not a valid Neon Atelier PRO JSON object.');
  }

  const obj = parsed as Record<string, unknown>;
  const appName = typeof obj.app === 'string' ? obj.app.trim() : '';
  const isKnownApp = !appName || appName.toLowerCase().startsWith('neon atelier');

  if (!isKnownApp) {
    throw new Error(`Unsupported backup application "${appName}". Expected a Neon Atelier PRO JSON export.`);
  }

  // 1. Full Library Backup
  if (obj.kind === 'full-library-backup' || (obj.library && typeof obj.library === 'object')) {
    const lib = obj.library as Record<string, unknown> | undefined;
    if (!lib || !hasCoreLibraryArrays(lib)) {
      throw new Error('Full library backup is missing required library collections.');
    }
    const count = lib.artworks && Array.isArray(lib.artworks) ? lib.artworks.length : 0;
    const charCount = lib.characters && Array.isArray(lib.characters) ? lib.characters.length : 0;
    return {
      format: 'full-library-backup',
      label: 'Restore Full Library Backup?',
      description: `Detected a Neon Atelier PRO full library backup (${charCount} character(s), ${count} artwork asset(s)). Restoring replaces your current library state with this snapshot.`,
      payload: obj as unknown as LibraryBackupPayload,
    };
  }

  // 2. Standard Asset Library Export
  if (obj.kind === 'standard-asset-library' || (obj.assets && typeof obj.assets === 'object')) {
    const assets = obj.assets as Record<string, unknown> | undefined;
    if (!assets || !hasCoreLibraryArrays(assets)) {
      throw new Error('Standard asset export is missing required asset collections.');
    }
    const count = Array.isArray(assets.artworks) ? assets.artworks.length : 0;
    const charCount = Array.isArray(assets.characters) ? assets.characters.length : 0;
    return {
      format: 'standard-asset-library',
      label: 'Import Standard Asset Library?',
      description: `Detected a Neon Atelier PRO Standard Asset export (${charCount} character(s), ${count} asset(s)). Importing replaces your assets while preserving your Learned Attire patterns and UI preferences.`,
      payload: obj as unknown as StandardAssetExportPayload,
    };
  }

  // 3. Multi-Composer Backup
  if (obj.kind === 'multi-composer-backup' || Array.isArray(obj.compositions)) {
    if (!Array.isArray(obj.compositions)) {
      throw new Error('Multi-Composer backup does not contain a valid compositions array.');
    }
    // Check that it's purely a compositions export if hasCoreLibraryArrays is false
    if (!hasCoreLibraryArrays(obj)) {
      return {
        format: 'multi-composer-backup',
        label: 'Import Multi-Composer Compositions?',
        description: `Detected a Multi-Composer backup containing ${obj.compositions.length} composition(s). Confirming merges these compositions into your library without overwriting your artworks or characters.`,
        compositions: obj.compositions as Composition[],
      };
    }
  }

  // 4. Raw canonical state snapshot (direct library JSON without wrapper)
  if (hasCoreLibraryArrays(obj)) {
    const wrapped: LibraryBackupPayload = {
      app: 'Neon Atelier PRO',
      kind: 'full-library-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      library: normalizeCanonicalState(obj as unknown as Partial<CanonicalLibraryState>),
      embeddedBlobs:
        obj.embeddedBlobs && typeof obj.embeddedBlobs === 'object'
          ? (obj.embeddedBlobs as Record<string, string>)
          : undefined,
    };
    const artworks = obj.artworks as unknown[];
    const characters = obj.characters as unknown[];
    return {
      format: 'raw-canonical-library',
      label: 'Import Raw Library Snapshot?',
      description: `Detected a Neon Atelier library snapshot (${characters.length} character(s), ${artworks.length} artwork asset(s)). Restoring replaces your current library state cleanly.`,
      payload: wrapped,
    };
  }

  throw new Error(
    'Unrecognized JSON structure. Select a Neon Atelier Full Backup, Standard Asset Export, or Multi-Composer Backup JSON.'
  );
}

export function computeIndexedDbOpenAction(
  existingVersion: number,
  existingStoreNames: string[],
  requiredStores: string[],
  minSchemaVersion: number
): { needsUpgrade: boolean; targetVersion: number } {
  const missingStore = requiredStores.some((name) => !existingStoreNames.includes(name));
  if (!missingStore && existingVersion >= minSchemaVersion) {
    return { needsUpgrade: false, targetVersion: existingVersion };
  }
  const targetVersion = Math.max(existingVersion + 1, minSchemaVersion);
  return { needsUpgrade: true, targetVersion };
}
