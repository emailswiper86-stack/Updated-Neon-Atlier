import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppPreferences,
  ArtworkAsset,
  AssetCategory,
  Attire,
  CanonicalLibraryState,
  Character,
  ComposerDraft,
  Composition,
  ExperienceMode,
  FocalPoint,
  Folder,
  FourBlocks,
  Franchise,
  FullPreset,
  GallerySlotConfig,
  RecognitionPattern,
  SourceMetadata,
  StudioRoute,
  UserCollection,
} from '../types';
import {
  buildFullLibraryBackup,
  buildStandardAssetExport,
  clearAllAssetBlobs,
  loadCanonicalState,
  loadServerLibraryState,
  restoreFullLibraryBackup,
  restoreStandardAssetExport,
  saveBlob,
  saveCanonicalState,
  saveServerLibraryState,
} from '../db/indexedDb';
import { createSeedLibraryState } from '../db/seedData';
import {
  formatPresetGroupTitle,
  matchBpeToPresets,
  normalizePresetGroupKey,
} from '../utils/promptEngine';
import { buildLevelPresetSlotConfigs } from '../utils/framing';
import { exactCompositionEqual, normalizeTagForComparison, splitPromptTags } from '../utils/recognition';
import { findCharacterForImport, resolveReassignedFolderId, syncAssetTagsForAssignment } from '../utils/attireAssignment';
import { shouldReplaceCharacterCoverOnImport, validateCharacterCoverSelection } from '../utils/faceThumbnail';
import {
  applyCharacterWeightingToBlock,
  clampTagWeight,
  DEFAULT_CHARACTER_WEIGHT,
} from '../utils/promptWeighting';

export interface ImportCommitItem {
  id: string;
  file?: File | Blob;
  previewUrl: string;
  fileName: string;
  fileHash: string;
  mimeType: string;
  fileSize: number;
  width: number;
  height: number;
  category: AssetCategory;
  sourceMetadata: SourceMetadata;
  fourBlocks: FourBlocks;
  franchiseName: string;
  characterName: string;
  characterTagsOnly: string;
  attireName: string;
  attireTags: string;
  isOriginalAttire: boolean;
  saveRecognitionPattern: boolean;
  patternName: string;
  matchedPatternId: string | null;
  presetTitle: string;
  presetLevel: number;
  faceFocus?: FocalPoint;
  attireFocus?: FocalPoint;
  faceFocusConfidence?: 'high' | 'medium' | 'low';
  duplicateResolution: 'new' | 'skip' | 'keep-separate' | 'update-metadata';
  existingDuplicateId?: string | null;
  replaceCharacterThumbnail?: boolean;
}

export interface UndoEntry {
  label: string;
  state: CanonicalLibraryState;
}

export interface ShowcaseSlotResolved {
  slotIndex: number;
  config: GallerySlotConfig;
  preset: FullPreset | null;
  artwork: ArtworkAsset | null;
  noMatchNotice: string | null;
}

interface AtelierContextValue {
  state: CanonicalLibraryState;
  isLoading: boolean;
  studioRoute: StudioRoute;
  setStudioRoute: (route: StudioRoute) => void;
  setExperience: (mode: ExperienceMode) => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;

  // Derived helpers
  getFranchise: (id: string | null) => Franchise | null;
  getCharacter: (id: string | null) => Character | null;
  getAttire: (id: string | null) => Attire | null;
  getPreset: (id: string | null) => FullPreset | null;
  getArtworkLevel: (art: ArtworkAsset) => number | null;
  getCharacterArtworks: (characterId: string) => ArtworkAsset[];
  getCharacterAttires: (characterId: string) => Attire[];
  getCharacterCoverUrl: (characterId: string) => string;
  getCharacterCoverAsset: (characterId: string) => ArtworkAsset | null;
  resolveShowcaseSlots: (characterId: string) => ShowcaseSlotResolved[];
  isLevelVisible: (level: number | null) => boolean;

  // Asset Manager & Folder operations
  canUndo: boolean;
  undoLabel: string | null;
  undoLastAction: () => void;
  createFolder: (name: string, parentId: string | null) => { ok: boolean; error?: string; folder?: Folder };
  renameFolder: (folderId: string, newName: string) => { ok: boolean; error?: string };
  deleteFolder: (folderId: string) => { ok: boolean; error?: string };
  moveAssetsToFolder: (assetIds: string[], targetFolderId: string | null) => void;
  renameAsset: (assetId: string, newName: string) => { ok: boolean; error?: string };
  deleteAssets: (assetIds: string[]) => void;
  updateAssetMetadata: (
    assetId: string,
    patch: {
      fileName?: string;
      category?: AssetCategory;
      tags?: string[];
      manualLevel?: number | null;
      isLevelOverridden?: boolean;
      matchedPresetId?: string | null;
    }
  ) => void;
  assignAssetAttire: (
    assetId: string,
    input: {
      characterId?: string | null;
      attireId?: string | null;
      newAttire?: {
        name: string;
        attireTags?: string;
        isOriginal?: boolean;
      } | null;
    }
  ) => { ok: boolean; attire?: Attire; error?: string };
  updateAssetFourBlocks: (assetId: string, blocks: FourBlocks) => void;
  updateAssetFocalPoints: (
    assetId: string,
    patch: { faceFocus?: FocalPoint; attireFocus?: FocalPoint; faceFocusConfidence?: 'high' | 'medium' | 'low' }
  ) => void;
  setCharacterCoverArtwork: (
    characterId: string,
    artworkId: string
  ) => { ok: boolean; error?: string };
  resolveAmbiguousPresetMatch: (assetId: string, presetId: string) => void;

  // Import & Recognition
  commitBatchImport: (
    items: ImportCommitItem[]
  ) => Promise<{
    succeededIds: string[];
    skippedIds: string[];
    errors: Array<{ itemId: string; fileName: string; message: string }>;
  }>;
  deleteRecognitionPattern: (patternId: string) => void;

  // Presets, Bulk Editing & Priority
  updatePresetLevel: (presetId: string, level: number) => void;
  updatePresetPriorityOrder: (orderedPresetIds: string[]) => void;
  bulkUpdateFullPresets: (
    presetIds: string[],
    patch: {
      level?: number;
      groupKey?: string;
      quality?: string;
      bpe?: string;
      bgLighting?: string;
    }
  ) => void;
  bulkUpdateAssetsMetadata: (
    assetIds: string[],
    patch: {
      category?: AssetCategory;
      characterId?: string | null;
      matchedPresetId?: string | null;
      isLevelOverridden?: boolean;
      manualLevel?: number | null;
      addTags?: string[];
      presetFields?: {
        level?: number;
        quality?: string;
        bpe?: string;
        bgLighting?: string;
      };
    }
  ) => void;

  // Personal: Favorites, Pinned, Collections
  toggleFavorite: (artworkId: string) => void;
  togglePin: (assetId: string) => void;
  createCollection: (name: string) => UserCollection | null;
  renameCollection: (collectionId: string, newName: string) => void;
  deleteCollection: (collectionId: string) => void;
  addFavoritesToCollection: (collectionId: string) => number;
  toggleArtworkInCollection: (collectionId: string, artworkId: string) => void;

  // Composer & Multi-Composer
  selectComposerCharacter: (characterId: string | null) => void;
  selectComposerAttire: (attireId: string | null) => void;
  toggleComposerOriginalAttire: (enabled: boolean) => void;
  setComposerCharacterWeighting: (weighted: boolean, weight?: number) => void;
  selectComposerPreset: (presetId: string | null) => void;
  updateComposerBlocks: (blocks: FourBlocks) => void;
  saveComposerDraft: () => void;
  resetComposerDraft: () => void;
  saveOrUpdateComposition: (customTitle?: string) => {
    ok: boolean;
    duplicateComposition?: Composition;
    composition?: Composition;
    error?: string;
  };
  loadCompositionIntoComposer: (compositionId: string) => void;
  openCombinationInComposer: (input: {
    characterId: string | null;
    attireId: string | null;
    originalAttireEnabled: boolean;
    characterWeighted?: boolean;
    characterWeight?: number;
    presetId: string | null;
    fourBlocks: FourBlocks;
  }) => void;
  createCustomComposition: (input: {
    title?: string;
    characterId?: string | null;
    attireId?: string | null;
    originalAttireEnabled?: boolean;
    characterWeighted?: boolean;
    characterWeight?: number;
    presetId?: string | null;
    fourBlocks: FourBlocks;
  }) => {
    ok: boolean;
    duplicateComposition?: Composition;
    composition?: Composition;
    error?: string;
  };
  deleteComposition: (compositionId: string) => void;
  importCompositionsBackup: (compositions: Composition[], mode: 'replace' | 'merge') => void;
  triggerQuickGen: (artworkId: string) => void;

  // Browse Showcase Arrangement
  updateArrangementSlot: (characterId: string, slotIndex: number, patch: Partial<GallerySlotConfig>) => void;
  promoteArtworkToShowcaseMain: (characterId: string, artworkId: string) => void;
  resetArrangementAllAuto: (characterId: string) => void;
  applyBrowseLevelPreset: (level: number | null, characterId?: string) => void;

  // Preferences, Backups & Nuke Mode
  updatePreferences: (patch: Partial<AppPreferences>) => void;
  toggleHiddenLevel: (level: number) => void;
  clearPreferencesOnly: () => void;
  exportStandardAssetLibrary: () => Promise<void>;
  importStandardAssetLibrary: (payload: unknown) => Promise<void>;
  exportFullLibraryBackup: () => Promise<void>;
  importFullLibraryBackup: (payload: unknown) => Promise<void>;
  nukeAssetLibrary: () => Promise<void>;
  resetEntireApplication: () => Promise<void>;
}

const AtelierContext = createContext<AtelierContextValue | null>(null);

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function buildCharacterAttireBlock(
  character: Character | null,
  attire: Attire | null,
  options?: { weighted?: boolean; weight?: number; franchiseName?: string }
): string {
  if (!character && !attire) return '';
  const combined =
    character && attire
      ? [character.characterTags.trim(), attire.attireTags.trim()].filter(Boolean).join(', ')
      : character
      ? character.characterTags.trim()
      : attire?.attireTags.trim() || '';
  if (!combined) return '';
  return applyCharacterWeightingToBlock(combined, {
    weighted: Boolean(options?.weighted),
    weight: options?.weight ?? DEFAULT_CHARACTER_WEIGHT,
    characterName: character?.name,
    franchiseName: options?.franchiseName,
    attireTagsText: attire?.attireTags || '',
  });
}

export function AtelierProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<CanonicalLibraryState>(() => createSeedLibraryState());
  const [isLoading, setIsLoading] = useState(true);
  const [studioRoute, setStudioRouteState] = useState<StudioRoute>('composer');
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const hydratedRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2600);
  }, []);

  const setStudioRoute = useCallback((route: StudioRoute) => {
    setStudioRouteState(route === 'collections' ? 'favorites' : route);
  }, []);

  // Re-evaluate strictly unmatched Character Artworks when upgraded BPE matcher can match existing presets
  const backfillUnmatchedBpe = useCallback((lib: CanonicalLibraryState): CanonicalLibraryState => {
    if (!lib.presets.length || !lib.artworks.length) return lib;
    let changed = false;
    const nextArtworks = lib.artworks.map((art) => {
      if (
        art.category === 'Character Artwork' &&
        !art.matchedPresetId &&
        art.matchStatus === 'unmatched' &&
        art.fourBlocks.bpe.trim()
      ) {
        const res = matchBpeToPresets(art.fourBlocks.bpe, lib.presets);
        if (res.status === 'matched' && res.matchedPresetId) {
          changed = true;
          return {
            ...art,
            matchedPresetId: res.matchedPresetId,
            matchStatus: 'matched' as const,
            ambiguousPresetIds: res.candidateIds,
          };
        }
        if (res.status === 'ambiguous' && res.candidateIds.length > 1) {
          changed = true;
          return {
            ...art,
            matchStatus: 'ambiguous' as const,
            ambiguousPresetIds: res.candidateIds,
          };
        }
      }
      return art;
    });
    return changed ? { ...lib, artworks: nextArtworks } : lib;
  }, []);

  // Load persisted IndexedDB & server LAN snapshot on mount (newest wins so mobile never serves stale starter images)
  useEffect(() => {
    let mounted = true;
    Promise.all([
      loadCanonicalState().catch(() => null),
      loadServerLibraryState().catch(() => null),
    ])
      .then(([localLoaded, serverLoaded]) => {
        if (!mounted) return;
        let chosen: CanonicalLibraryState | null = null;
        if (localLoaded && serverLoaded) {
          const localTime = Date.parse(localLoaded.lastModifiedAt || '') || 0;
          const serverTime = Date.parse(serverLoaded.lastModifiedAt || '') || 0;
          const localBlobCount = localLoaded.artworks.filter((a) => Boolean(a.blobKey)).length;
          const serverBlobCount = serverLoaded.artworks.filter((a) => Boolean(a.blobKey)).length;
          if (serverTime > localTime || (serverTime === localTime && serverBlobCount > localBlobCount)) {
            chosen = serverLoaded;
            saveCanonicalState(serverLoaded).catch(() => {});
          } else {
            chosen = localLoaded;
            if (localTime > serverTime || localBlobCount > serverBlobCount) {
              saveServerLibraryState(localLoaded).catch(() => {});
            }
          }
        } else if (serverLoaded) {
          chosen = serverLoaded;
          saveCanonicalState(serverLoaded).catch(() => {});
        } else if (localLoaded) {
          chosen = localLoaded;
          saveServerLibraryState(localLoaded).catch(() => {});
        }

        if (chosen) {
          const updated = backfillUnmatchedBpe(chosen);
          setState(updated);
        } else {
          const seed = {
            ...createSeedLibraryState(),
            lastModifiedAt: new Date().toISOString(),
          };
          setState(seed);
          saveCanonicalState(seed).catch(() => {});
          saveServerLibraryState(seed).catch(() => {});
        }
      })
      .finally(() => {
        if (mounted) {
          hydratedRef.current = true;
          setIsLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, [backfillUnmatchedBpe]);

  // Persist changes to IndexedDB + server LAN library after hydration
  useEffect(() => {
    if (!hydratedRef.current) return;
    saveCanonicalState(state).catch(() => {});
    saveServerLibraryState(state).catch(() => {});
  }, [state]);

  const commitState = useCallback(
    (updater: (prev: CanonicalLibraryState) => CanonicalLibraryState, undoLabel?: string) => {
      setState((prev) => {
        if (undoLabel) {
          setUndoStack((stack) => [{ label: undoLabel, state: prev }, ...stack.slice(0, 14)]);
        }
        const next = updater(prev);
        return {
          ...next,
          lastModifiedAt: new Date().toISOString(),
        };
      });
    },
    []
  );

  const undoLastAction = useCallback(() => {
    setUndoStack((stack) => {
      if (!stack.length) return stack;
      const [latest, ...rest] = stack;
      setState(latest.state);
      showToast(`Undid: ${latest.label}`);
      return rest;
    });
  }, [showToast]);

  const setExperience = useCallback(
    (mode: ExperienceMode) => {
      commitState((prev) => ({
        ...prev,
        preferences: { ...prev.preferences, activeExperience: mode },
      }));
    },
    [commitState]
  );

  const getFranchise = useCallback(
    (id: string | null) => (id ? state.franchises.find((f) => f.id === id) || null : null),
    [state.franchises]
  );

  const getCharacter = useCallback(
    (id: string | null) => (id ? state.characters.find((c) => c.id === id) || null : null),
    [state.characters]
  );

  const getAttire = useCallback(
    (id: string | null) => (id ? state.attires.find((a) => a.id === id) || null : null),
    [state.attires]
  );

  const getPreset = useCallback(
    (id: string | null) => (id ? state.presets.find((p) => p.id === id) || null : null),
    [state.presets]
  );

  const getArtworkLevel = useCallback(
    (art: ArtworkAsset): number | null => {
      if (art.isLevelOverridden && art.manualLevel !== null) return art.manualLevel;
      if (art.matchedPresetId) {
        const preset = state.presets.find((p) => p.id === art.matchedPresetId);
        if (preset) return preset.level;
      }
      return art.manualLevel ?? null;
    },
    [state.presets]
  );

  const isLevelVisible = useCallback(
    (level: number | null): boolean => {
      if (level === null) return true;
      return !state.preferences.hiddenLevels.includes(level);
    },
    [state.preferences.hiddenLevels]
  );

  const getCharacterArtworks = useCallback(
    (characterId: string) => state.artworks.filter((a) => a.characterId === characterId),
    [state.artworks]
  );

  const getCharacterAttires = useCallback(
    (characterId: string) => state.attires.filter((a) => a.characterId === characterId),
    [state.attires]
  );

  const getCharacterCoverAsset = useCallback(
    (characterId: string): ArtworkAsset | null => {
      const ch = state.characters.find((c) => c.id === characterId);
      if (ch?.coverArtworkId) {
        const cov = state.artworks.find((a) => a.id === ch.coverArtworkId);
        if (cov) return cov;
      }
      return state.artworks.find((a) => a.characterId === characterId) || null;
    },
    [state.artworks, state.characters]
  );

  const getCharacterCoverUrl = useCallback(
    (characterId: string) => getCharacterCoverAsset(characterId)?.imageUrl || '',
    [getCharacterCoverAsset]
  );

  const resolveShowcaseSlots = useCallback(
    (characterId: string): ShowcaseSlotResolved[] => {
      const charWorks = state.artworks.filter((a) => a.characterId === characterId);
      const savedSlots = state.arrangements[characterId];
      const sortedPresets = [...state.presets].sort((a, b) => a.priorityRank - b.priorityRank);
      const charMatchedSet = new Set(
        charWorks.map((a) => a.matchedPresetId).filter((id): id is string => Boolean(id))
      );
      const charMatchedPresetIds = sortedPresets
        .filter((p) => charMatchedSet.has(p.id))
        .map((p) => p.id);
      const fallbackPresetIds = [
        ...charMatchedPresetIds,
        ...sortedPresets.map((p) => p.id).filter((id) => !charMatchedSet.has(id)),
      ].slice(0, 5);

      return [0, 1, 2, 3, 4].map((slotIndex) => {
        const config: GallerySlotConfig = savedSlots?.[slotIndex] || {
          mode: 'auto',
          presetId: fallbackPresetIds[slotIndex] || null,
          artworkId: null,
        };
        const preset = config.presetId
          ? state.presets.find((p) => p.id === config.presetId) || null
          : null;

        if (config.mode === 'cleared') {
          return {
            slotIndex,
            config,
            preset,
            artwork: null,
            noMatchNotice: 'Slot cleared',
          };
        }

        if (config.mode === 'manual') {
          const manualArt = config.artworkId
            ? charWorks.find((a) => a.id === config.artworkId) || null
            : null;
          return {
            slotIndex,
            config,
            preset,
            artwork: manualArt,
            noMatchNotice: manualArt ? null : 'Selected artwork is no longer available.',
          };
        }

        if (!config.presetId) {
          return {
            slotIndex,
            config,
            preset: null,
            artwork: null,
            noMatchNotice: 'No Full Preset assigned to this slot.',
          };
        }

        const matchedExact = charWorks.find((a) => a.matchedPresetId === config.presetId) || null;
        const matchedByGroup =
          !matchedExact && preset
            ? charWorks.find((a) => {
                if (!a.matchedPresetId) return false;
                const artPreset = state.presets.find((p) => p.id === a.matchedPresetId);
                return artPreset?.groupKey === preset.groupKey;
              }) || null
            : null;
        const matched = matchedExact || matchedByGroup;

        return {
          slotIndex,
          config,
          preset,
          artwork: matched,
          noMatchNotice: matched
            ? null
            : `No artwork for this character matches "${preset?.title || 'selected preset'}".`,
        };
      });
    },
    [state.arrangements, state.artworks, state.presets]
  );

  // Folder & Asset Manager Actions
  const createFolder = useCallback(
    (name: string, parentId: string | null) => {
      const trimmed = name.trim();
      if (!trimmed) return { ok: false, error: 'Folder name cannot be empty.' };
      const duplicate = state.folders.some(
        (f) => f.parentId === parentId && f.name.toLowerCase() === trimmed.toLowerCase()
      );
      if (duplicate) return { ok: false, error: 'A folder with that name already exists here.' };

      const folder: Folder = {
        id: makeId('fld'),
        name: trimmed,
        parentId,
        createdAt: new Date().toISOString(),
      };
      commitState((prev) => ({ ...prev, folders: [...prev.folders, folder] }), `Create folder "${trimmed}"`);
      showToast(`Created folder "${trimmed}"`);
      return { ok: true, folder };
    },
    [commitState, showToast, state.folders]
  );

  const renameFolder = useCallback(
    (folderId: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed) return { ok: false, error: 'Folder name cannot be empty.' };
      const target = state.folders.find((f) => f.id === folderId);
      if (!target) return { ok: false, error: 'Folder not found.' };
      const conflict = state.folders.some(
        (f) =>
          f.id !== folderId &&
          f.parentId === target.parentId &&
          f.name.toLowerCase() === trimmed.toLowerCase()
      );
      if (conflict) return { ok: false, error: 'A sibling folder with that name already exists.' };

      commitState(
        (prev) => ({
          ...prev,
          folders: prev.folders.map((f) => (f.id === folderId ? { ...f, name: trimmed } : f)),
        }),
        `Rename folder "${target.name}"`
      );
      showToast(`Renamed folder to "${trimmed}"`);
      return { ok: true };
    },
    [commitState, showToast, state.folders]
  );

  const deleteFolder = useCallback(
    (folderId: string) => {
      const target = state.folders.find((f) => f.id === folderId);
      if (!target) return { ok: false, error: 'Folder not found.' };
      if (target.parentId === null) {
        return { ok: false, error: 'The root library folder cannot be deleted.' };
      }

      // Collect folder + descendants
      const toRemove = new Set<string>([folderId]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const f of state.folders) {
          if (f.parentId && toRemove.has(f.parentId) && !toRemove.has(f.id)) {
            toRemove.add(f.id);
            changed = true;
          }
        }
      }

      // Safely move contained assets up to parent folder so canonical artwork & character links are NEVER destroyed!
      const fallbackParent = target.parentId || 'fld-root';

      commitState(
        (prev) => ({
          ...prev,
          folders: prev.folders.filter((f) => !toRemove.has(f.id)),
          artworks: prev.artworks.map((a) =>
            a.folderId && toRemove.has(a.folderId) ? { ...a, folderId: fallbackParent } : a
          ),
        }),
        `Delete folder "${target.name}"`
      );
      showToast(`Deleted folder "${target.name}" (assets preserved in parent folder)`);
      return { ok: true };
    },
    [commitState, showToast, state.folders]
  );

  const moveAssetsToFolder = useCallback(
    (assetIds: string[], targetFolderId: string | null) => {
      if (!assetIds.length) return;
      const idSet = new Set(assetIds);
      commitState(
        (prev) => ({
          ...prev,
          artworks: prev.artworks.map((a) =>
            idSet.has(a.id)
              ? { ...a, folderId: targetFolderId, updatedAt: new Date().toISOString() }
              : a
          ),
        }),
        `Move ${assetIds.length} asset(s)`
      );
      showToast(`Moved ${assetIds.length} asset(s) while preserving character links`);
    },
    [commitState, showToast]
  );

  const renameAsset = useCallback(
    (assetId: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed) return { ok: false, error: 'Asset name cannot be empty.' };
      commitState(
        (prev) => ({
          ...prev,
          artworks: prev.artworks.map((a) =>
            a.id === assetId
              ? { ...a, fileName: trimmed, updatedAt: new Date().toISOString() }
              : a
          ),
        }),
        `Rename asset`
      );
      showToast(`Renamed to "${trimmed}"`);
      return { ok: true };
    },
    [commitState, showToast]
  );

  const deleteAssets = useCallback(
    (assetIds: string[]) => {
      if (!assetIds.length) return;
      const idSet = new Set(assetIds);
      commitState((prev) => {
        // Clean references in favorites, pinned, collections, character covers, and arrangements
        const nextArrangements: Record<string, GallerySlotConfig[]> = {};
        for (const [charId, slots] of Object.entries(prev.arrangements)) {
          nextArrangements[charId] = slots.map((s) =>
            s.artworkId && idSet.has(s.artworkId)
              ? { ...s, mode: 'auto', artworkId: null }
              : s
          );
        }
        return {
          ...prev,
          artworks: prev.artworks.filter((a) => !idSet.has(a.id)),
          favorites: prev.favorites.filter((id) => !idSet.has(id)),
          pinned: prev.pinned.filter((id) => !idSet.has(id)),
          collections: prev.collections.map((c) => ({
            ...c,
            artworkIds: c.artworkIds.filter((id) => !idSet.has(id)),
          })),
          characters: prev.characters.map((ch) =>
            ch.coverArtworkId && idSet.has(ch.coverArtworkId)
              ? { ...ch, coverArtworkId: null }
              : ch
          ),
          arrangements: nextArrangements,
        };
      }, `Delete ${assetIds.length} asset(s)`);
      showToast(`Removed ${assetIds.length} asset(s) from library`);
    },
    [commitState, showToast]
  );

  const updateAssetMetadata = useCallback(
    (
      assetId: string,
      patch: {
        fileName?: string;
        category?: AssetCategory;
        tags?: string[];
        manualLevel?: number | null;
        isLevelOverridden?: boolean;
        matchedPresetId?: string | null;
      }
    ) => {
      commitState(
        (prev) => ({
          ...prev,
          artworks: prev.artworks.map((a) => {
            if (a.id !== assetId) return a;
            const presetStatusPatch =
              patch.matchedPresetId !== undefined
                ? {
                    matchStatus: (patch.matchedPresetId ? 'matched' : 'unmatched') as
                      | 'matched'
                      | 'unmatched',
                    ambiguousPresetIds: patch.matchedPresetId ? [patch.matchedPresetId] : [],
                  }
                : {};
            return {
              ...a,
              ...patch,
              ...presetStatusPatch,
              updatedAt: new Date().toISOString(),
            };
          }),
        }),
        'Edit asset metadata'
      );
      showToast('Asset metadata saved');
    },
    [commitState, showToast]
  );

  const assignAssetAttire = useCallback(
    (
      assetId: string,
      input: {
        characterId?: string | null;
        attireId?: string | null;
        newAttire?: {
          name: string;
          attireTags?: string;
          isOriginal?: boolean;
        } | null;
      }
    ): { ok: boolean; attire?: Attire; error?: string } => {
      const current = stateRef.current;
      const asset = current.artworks.find((a) => a.id === assetId);
      if (!asset) return { ok: false, error: 'Asset not found.' };

      const nextCharId =
        input.characterId !== undefined ? input.characterId : asset.characterId;
      const nextChar = nextCharId
        ? current.characters.find((c) => c.id === nextCharId) || null
        : null;
      const prevChar = asset.characterId
        ? current.characters.find((c) => c.id === asset.characterId) || null
        : null;
      const prevAttire = asset.attireId
        ? current.attires.find((a) => a.id === asset.attireId) || null
        : null;
      const prevFranchise = asset.franchiseId
        ? current.franchises.find((f) => f.id === asset.franchiseId) || null
        : null;
      const nextFranchise = nextChar?.franchiseId
        ? current.franchises.find((f) => f.id === nextChar.franchiseId) || null
        : null;

      let resolvedAttire: Attire | null = null;
      let createdAttire: Attire | null = null;
      const now = new Date().toISOString();

      if (input.newAttire) {
        if (!nextChar) {
          return { ok: false, error: 'Assign a Character before creating a new Attire.' };
        }
        const cleanName = input.newAttire.name.trim();
        if (!cleanName) {
          return { ok: false, error: 'Attire name cannot be empty.' };
        }
        const cleanTags = (input.newAttire.attireTags || '').trim();
        const existingMatch = current.attires.find(
          (at) =>
            at.characterId === nextChar.id &&
            at.name.toLowerCase() === cleanName.toLowerCase() &&
            at.attireTags.toLowerCase() === cleanTags.toLowerCase()
        );
        if (existingMatch) {
          resolvedAttire = existingMatch;
        } else {
          createdAttire = {
            id: makeId('att'),
            characterId: nextChar.id,
            name: cleanName,
            attireTags: cleanTags,
            isOriginal: Boolean(input.newAttire.isOriginal),
            sourceArtworkId: asset.id,
            patternId: null,
            createdAt: now,
          };
          resolvedAttire = createdAttire;
        }
      } else if (input.attireId) {
        const picked = current.attires.find((a) => a.id === input.attireId) || null;
        if (!picked) {
          return { ok: false, error: 'Selected Attire was not found.' };
        }
        if (!nextChar || picked.characterId !== nextChar.id) {
          return {
            ok: false,
            error: 'Selected Attire belongs to a different Character.',
          };
        }
        resolvedAttire = picked;
      }

      const undoLabel = resolvedAttire
        ? `Assign Attire "${resolvedAttire.name}"`
        : 'Update asset Attire & Character';

      commitState((prev) => {
        let nextAttires = [...prev.attires];
        if (createdAttire) {
          if (createdAttire.isOriginal && nextChar) {
            nextAttires = nextAttires.map((at) =>
              at.characterId === nextChar.id ? { ...at, isOriginal: false } : at
            );
          }
          nextAttires = [...nextAttires, createdAttire];
        } else if (resolvedAttire) {
          const markOrig = Boolean(input.newAttire?.isOriginal);
          nextAttires = nextAttires.map((at) => {
            if (markOrig && nextChar && at.characterId === nextChar.id) {
              return {
                ...at,
                isOriginal: at.id === resolvedAttire!.id,
                sourceArtworkId:
                  at.id === resolvedAttire!.id && !at.sourceArtworkId
                    ? asset.id
                    : at.sourceArtworkId,
              };
            }
            if (at.id === resolvedAttire!.id && !at.sourceArtworkId) {
              return { ...at, sourceArtworkId: asset.id };
            }
            return at;
          });
        }

        const nextCharacters =
          nextChar && !nextChar.coverArtworkId
            ? prev.characters.map((ch) =>
                ch.id === nextChar.id ? { ...ch, coverArtworkId: asset.id } : ch
              )
            : prev.characters;

        return {
          ...prev,
          attires: nextAttires,
          characters: nextCharacters,
          artworks: prev.artworks.map((a) => {
            if (a.id !== assetId) return a;
            const nextFolderId = resolveReassignedFolderId(
              a.folderId,
              prevChar?.id || null,
              nextChar?.id || null,
              prev.folders
            );
            const nextTags = syncAssetTagsForAssignment(a.tags, {
              previousAttireName: prevAttire?.name,
              nextAttireName: resolvedAttire?.name || null,
              previousCharacterName: prevChar?.name,
              nextCharacterName: nextChar?.name || null,
              previousFranchiseName: prevFranchise?.name,
              nextFranchiseName: nextFranchise?.name || null,
            });
            return {
              ...a,
              characterId: nextChar?.id || null,
              franchiseId: nextChar?.franchiseId || null,
              attireId: resolvedAttire?.id || null,
              folderId: nextFolderId,
              tags: nextTags,
              updatedAt: now,
            };
          }),
        };
      }, undoLabel);

      if (resolvedAttire) {
        showToast(`Assigned Attire "${resolvedAttire.name}" to "${asset.fileName}"`);
      } else if (nextChar && nextChar.id !== prevChar?.id) {
        showToast(`Updated Character to "${nextChar.name}"`);
      } else {
        showToast(`Cleared Attire assignment on "${asset.fileName}"`);
      }
      return { ok: true, attire: resolvedAttire || undefined };
    },
    [commitState, showToast]
  );

  const updateAssetFocalPoints = useCallback(
    (
      assetId: string,
      patch: {
        faceFocus?: FocalPoint;
        attireFocus?: FocalPoint;
        faceFocusConfidence?: 'high' | 'medium' | 'low';
      }
    ) => {
      commitState(
        (prev) => ({
          ...prev,
          artworks: prev.artworks.map((a) =>
            a.id === assetId
              ? {
                  ...a,
                  ...(patch.faceFocus ? { faceFocus: patch.faceFocus } : {}),
                  ...(patch.attireFocus ? { attireFocus: patch.attireFocus } : {}),
                  ...(patch.faceFocusConfidence
                    ? { faceFocusConfidence: patch.faceFocusConfidence }
                    : { faceFocusConfidence: 'high' as const }),
                  updatedAt: new Date().toISOString(),
                }
              : a
          ),
        }),
        'Update asset framing focus'
      );
      showToast('Face & Attire framing updated');
    },
    [commitState, showToast]
  );

  const setCharacterCoverArtwork = useCallback(
    (characterId: string, artworkId: string): { ok: boolean; error?: string } => {
      const current = stateRef.current;
      const character = current.characters.find((c) => c.id === characterId) || null;
      const artwork = current.artworks.find((a) => a.id === artworkId) || null;
      const validation = validateCharacterCoverSelection(character, artwork);
      if (!validation.valid || !character || !artwork) {
        if (validation.error) showToast(validation.error);
        return { ok: false, error: validation.error || 'Unable to set face thumbnail.' };
      }

      commitState(
        (prev) => ({
          ...prev,
          characters: prev.characters.map((ch) =>
            ch.id === character.id ? { ...ch, coverArtworkId: artwork.id } : ch
          ),
        }),
        `Change ${character.name} face thumbnail`
      );
      showToast(`Updated ${character.name} face thumbnail to "${artwork.fileName}"`);
      return { ok: true };
    },
    [commitState, showToast]
  );

  const updateAssetFourBlocks = useCallback(
    (assetId: string, blocks: FourBlocks) => {
      commitState((prev) => {
        const nextPresets = prev.presets;
        const bpeMatch = matchBpeToPresets(blocks.bpe, nextPresets);
        return {
          ...prev,
          artworks: prev.artworks.map((a) =>
            a.id === assetId
              ? {
                  ...a,
                  fourBlocks: { ...blocks },
                  matchedPresetId: bpeMatch.matchedPresetId ?? a.matchedPresetId,
                  matchStatus:
                    bpeMatch.status !== 'unmatched' ? bpeMatch.status : a.matchStatus,
                  ambiguousPresetIds: bpeMatch.candidateIds,
                  updatedAt: new Date().toISOString(),
                }
              : a
          ),
        };
      }, 'Update 4-block prompt');
      showToast('Four-block prompt updated (original source prompt preserved)');
    },
    [commitState, showToast]
  );

  const resolveAmbiguousPresetMatch = useCallback(
    (assetId: string, presetId: string) => {
      commitState(
        (prev) => ({
          ...prev,
          artworks: prev.artworks.map((a) =>
            a.id === assetId
              ? {
                  ...a,
                  matchedPresetId: presetId,
                  matchStatus: 'matched',
                  ambiguousPresetIds: [presetId],
                  updatedAt: new Date().toISOString(),
                }
              : a
          ),
        }),
        'Confirm Full Preset match'
      );
      showToast('Full Preset match confirmed');
    },
    [commitState, showToast]
  );

  // Batch Import & Recognition Commit
  const commitBatchImport = useCallback(
    async (items: ImportCommitItem[]) => {
      const succeededIds: string[] = [];
      const skippedIds: string[] = [];
      const errors: Array<{ itemId: string; fileName: string; message: string }> = [];
      let replacedThumbCount = 0;

      // Persist binary blobs first per-item so one failure never aborts the batch
      const blobMap = new Map<string, string>();
      for (const item of items) {
        if (item.duplicateResolution === 'skip') {
          skippedIds.push(item.id);
          continue;
        }
        if (item.duplicateResolution === 'update-metadata' && item.existingDuplicateId) {
          const existing = stateRef.current.artworks.find((a) => a.id === item.existingDuplicateId);
          if (existing?.blobKey) {
            continue;
          }
        }
        if (item.file) {
          try {
            const bKey = makeId('blob');
            await saveBlob(bKey, item.file);
            blobMap.set(item.id, bKey);
          } catch (err) {
            errors.push({
              itemId: item.id,
              fileName: item.fileName,
              message: err instanceof Error ? err.message : 'Failed to store file binary.',
            });
          }
        }
      }

      const errorIds = new Set(errors.map((e) => e.itemId));

      commitState((prev) => {
        let franchises = [...prev.franchises];
        let characters = [...prev.characters];
        let attires = [...prev.attires];
        let presets = [...prev.presets];
        let folders = [...prev.folders];
        let artworks = [...prev.artworks];
        let patterns = [...prev.patterns];
        let arrangements = { ...prev.arrangements };

        const ensureRootFolders = () => {
          const ts = new Date().toISOString();
          if (!folders.some((f) => f.id === 'fld-root')) {
            folders = [
              ...folders,
              { id: 'fld-root', name: 'Neon Library', parentId: null, createdAt: ts },
            ];
          }
          if (!folders.some((f) => f.id === 'fld-franchises')) {
            folders = [
              ...folders,
              { id: 'fld-franchises', name: 'Franchises', parentId: 'fld-root', createdAt: ts },
            ];
          }
          if (!folders.some((f) => f.id === 'fld-presets')) {
            folders = [
              ...folders,
              { id: 'fld-presets', name: 'Full Presets', parentId: 'fld-root', createdAt: ts },
            ];
          }
        };

        const ensureFranchise = (name: string): { franchise: Franchise; folder: Folder } => {
          ensureRootFolders();
          const cleanName = name.trim() || 'Original Worlds';
          let fran = franchises.find(
            (f) => f.name.toLowerCase() === cleanName.toLowerCase()
          );
          if (!fran) {
            fran = {
              id: makeId('fran'),
              name: cleanName,
              kind: 'Series',
              description: `Character artworks and galleries from ${cleanName}.`,
              createdAt: new Date().toISOString(),
            };
            franchises = [...franchises, fran];
          }
          let franFolder = folders.find((fld) => fld.franchiseId === fran!.id && !fld.characterId);
          if (!franFolder) {
            const franchisesRoot =
              folders.find((f) => f.id === 'fld-franchises') ||
              folders.find((f) => f.parentId === null);
            franFolder = {
              id: makeId('fld'),
              name: fran.name,
              parentId: franchisesRoot?.id || null,
              franchiseId: fran.id,
              createdAt: new Date().toISOString(),
            };
            folders = [...folders, franFolder];
          }
          return { franchise: fran, folder: franFolder };
        };

        const ensureCharacter = (
          charName: string,
          franchise: Franchise,
          franFolder: Folder,
          charTags: string
        ): { character: Character; folder: Folder } => {
          const cleanChar = charName.trim() || 'Unnamed Character';
          let ch = characters.find(
            (c) =>
              c.franchiseId === franchise.id &&
              c.name.toLowerCase() === cleanChar.toLowerCase()
          );
          if (!ch) {
            ch = {
              id: makeId('char'),
              franchiseId: franchise.id,
              name: cleanChar,
              characterTags: charTags.trim() || cleanChar.toLowerCase(),
              subtitle: `${franchise.name} · Imported character series`,
              description: `Curated character artwork and attire records for ${cleanChar}.`,
              accent: '#d47745',
              coverArtworkId: null,
              createdAt: new Date().toISOString(),
            };
            characters = [...characters, ch];
            // Initialize 5-slot arrangement for new character sorted by priorityRank
            const defaultSlotPresets = [...presets]
              .sort((a, b) => a.priorityRank - b.priorityRank)
              .slice(0, 5)
              .map((p) => p.id);
            arrangements[ch.id] = [0, 1, 2, 3, 4].map((idx) => ({
              mode: 'auto',
              presetId: defaultSlotPresets[idx] || null,
              artworkId: null,
            }));
          } else if (charTags.trim() && !ch.characterTags.trim()) {
            ch = { ...ch, characterTags: charTags.trim() };
            characters = characters.map((x) => (x.id === ch!.id ? ch! : x));
          }

          let charFolder = folders.find((fld) => fld.characterId === ch!.id);
          if (!charFolder) {
            charFolder = {
              id: makeId('fld'),
              name: ch.name,
              parentId: franFolder.id,
              franchiseId: franchise.id,
              characterId: ch.id,
              createdAt: new Date().toISOString(),
            };
            folders = [...folders, charFolder];
          }
          return { character: ch, folder: charFolder };
        };

        for (const item of items) {
          if (item.duplicateResolution === 'skip' || errorIds.has(item.id)) continue;

          const now = new Date().toISOString();

          // Handle duplicate update-metadata without creating a duplicate record
          if (
            item.duplicateResolution === 'update-metadata' &&
            item.existingDuplicateId
          ) {
            const backfillBlobKey = blobMap.get(item.id);
            artworks = artworks.map((a) =>
              a.id === item.existingDuplicateId
                ? {
                    ...a,
                    ...(backfillBlobKey && !a.blobKey
                      ? { blobKey: backfillBlobKey, imageUrl: item.previewUrl }
                      : {}),
                    fourBlocks: { ...item.fourBlocks },
                    sourceMetadata: item.sourceMetadata,
                    ...(item.faceFocus ? { faceFocus: item.faceFocus } : {}),
                    ...(item.attireFocus ? { attireFocus: item.attireFocus } : {}),
                    ...(item.faceFocusConfidence ? { faceFocusConfidence: item.faceFocusConfidence } : {}),
                    updatedAt: now,
                  }
                : a
            );
            if (item.replaceCharacterThumbnail) {
              const updatedDup = artworks.find((a) => a.id === item.existingDuplicateId);
              if (updatedDup?.characterId) {
                const targetChar = characters.find((c) => c.id === updatedDup.characterId);
                if (targetChar && targetChar.coverArtworkId !== updatedDup.id) {
                  const hadExisting = Boolean(targetChar.coverArtworkId);
                  characters = characters.map((c) =>
                    c.id === targetChar.id ? { ...c, coverArtworkId: updatedDup.id } : c
                  );
                  if (hadExisting) replacedThumbCount++;
                }
              }
            }
            succeededIds.push(item.id);
            continue;
          }

          const blobKey = blobMap.get(item.id) || null;

          // Case 1: Full Preset import (independent from Character/Franchise!)
          if (item.category === 'Full Preset') {
            ensureRootFolders();
            const presetTitle =
              item.presetTitle.trim() ||
              item.fileName.replace(/\.[^.]+$/, '') ||
              'Untitled Preset';
            const groupKey = normalizePresetGroupKey(presetTitle);
            let groupFolder = folders.find(
              (f) => f.presetGroupKey === groupKey && f.parentId === 'fld-presets'
            );
            if (!groupFolder) {
              const presetsRoot = folders.find((f) => f.id === 'fld-presets') || folders[0];
              groupFolder = {
                id: makeId('fld'),
                name: formatPresetGroupTitle(groupKey),
                parentId: presetsRoot?.id || null,
                presetGroupKey: groupKey,
                createdAt: now,
              };
              folders = [...folders, groupFolder];
            }

            const newPreset: FullPreset = {
              id: makeId('preset'),
              title: presetTitle,
              groupKey,
              imageUrl: item.previewUrl,
              quality: item.fourBlocks.quality,
              bpe: item.fourBlocks.bpe,
              bgLighting: item.fourBlocks.bgLighting,
              level: Math.min(20, Math.max(1, item.presetLevel || 5)),
              priorityRank: presets.length + 1,
              createdAt: now,
            };
            presets = [...presets, newPreset];

            const presetAsset: ArtworkAsset = {
              id: makeId('art'),
              fileName: presetTitle,
              fileHash: item.fileHash,
              mimeType: item.mimeType,
              fileSize: item.fileSize,
              width: item.width,
              height: item.height,
              imageUrl: item.previewUrl,
              blobKey,
              category: 'Full Preset',
              folderId: groupFolder.id,
              franchiseId: null,
              characterId: null,
              attireId: null,
              matchedPresetId: newPreset.id,
              matchStatus: 'matched',
              ambiguousPresetIds: [newPreset.id],
              manualLevel: newPreset.level,
              isLevelOverridden: false,
              sourceMetadata: item.sourceMetadata,
              fourBlocks: {
                quality: newPreset.quality,
                characterAttire: '',
                bpe: newPreset.bpe,
                bgLighting: newPreset.bgLighting,
              },
              tags: ['full preset', groupKey],
              createdAt: now,
              updatedAt: now,
            };
            artworks = [presetAsset, ...artworks];

            // Re-run BPE matching across existing Character Artworks!
            artworks = artworks.map((art) => {
              if (art.category !== 'Character Artwork') return art;
              const match = matchBpeToPresets(art.fourBlocks.bpe, presets);
              if (match.status === 'matched' && match.matchedPresetId) {
                return {
                  ...art,
                  matchedPresetId: match.matchedPresetId,
                  matchStatus: 'matched',
                  ambiguousPresetIds: match.candidateIds,
                };
              }
              if (match.status === 'ambiguous') {
                return {
                  ...art,
                  matchStatus: 'ambiguous',
                  ambiguousPresetIds: match.candidateIds,
                };
              }
              return art;
            });

            succeededIds.push(item.id);
            continue;
          }

          // Case 2: Character Artwork or Attire (needs Character/Franchise organization)
          if (item.category === 'Character Artwork' || item.category === 'Attire') {
            const matchedExistingByName =
              !item.franchiseName.trim() && item.characterName.trim()
                ? findCharacterForImport(item.characterName, '', characters, franchises)
                : null;
            const resolvedFranchiseName =
              item.franchiseName.trim() ||
              (matchedExistingByName
                ? franchises.find((f) => f.id === matchedExistingByName.franchiseId)?.name || ''
                : '');
            const { franchise, folder: franFolder } = ensureFranchise(resolvedFranchiseName);
            const { character, folder: charFolder } = ensureCharacter(
              item.characterName,
              franchise,
              franFolder,
              item.characterTagsOnly || item.fourBlocks.characterAttire
            );

            // Handle Pattern Saving (deliberately learned knowledge, separate from Attire ownership)
            let usedPatternId = item.matchedPatternId;
            if (item.saveRecognitionPattern && item.attireTags.trim()) {
              const norm = splitPromptTags(item.attireTags).map(normalizeTagForComparison);
              const existingPat = patterns.find(
                (p) => JSON.stringify(p.normalizedTags) === JSON.stringify(norm)
              );
              if (existingPat) {
                usedPatternId = existingPat.id;
              } else if (norm.length > 0) {
                const newPat: RecognitionPattern = {
                  id: makeId('pat'),
                  name: item.patternName.trim() || item.attireName.trim() || 'Learned Attire',
                  normalizedTags: norm,
                  examplePrompt: item.sourceMetadata.positivePrompt || item.fourBlocks.characterAttire,
                  createdAt: now,
                };
                patterns = [...patterns, newPat];
                usedPatternId = newPat.id;
              }
            }

            // Create/Reuse Character-owned Attire record if attire tags were separated
            let linkedAttireId: string | null = null;
            if (item.attireTags.trim()) {
              const attireTitle = item.attireName.trim() || 'Custom Outfit';
              const existingAttire = attires.find(
                (at) =>
                  at.characterId === character.id &&
                  at.name.toLowerCase() === attireTitle.toLowerCase() &&
                  at.attireTags.toLowerCase() === item.attireTags.trim().toLowerCase()
              );
              if (existingAttire) {
                linkedAttireId = existingAttire.id;
              } else {
                const newAttire: Attire = {
                  id: makeId('att'),
                  characterId: character.id,
                  name: attireTitle,
                  attireTags: item.attireTags.trim(),
                  isOriginal: item.isOriginalAttire,
                  sourceArtworkId: null,
                  patternId: usedPatternId,
                  createdAt: now,
                };
                if (item.isOriginalAttire) {
                  attires = attires.map((a) =>
                    a.characterId === character.id ? { ...a, isOriginal: false } : a
                  );
                }
                attires = [...attires, newAttire];
                linkedAttireId = newAttire.id;
              }
            }

            // BPE Matching against Full Presets
            const bpeMatch = matchBpeToPresets(item.fourBlocks.bpe, presets);
            const newAssetId = makeId('art');

            // Naming convention: `Character (Franchise)` when no distinctive custom file title, or preserve user filename
            const baseFileTitle = item.fileName.replace(/\.[^.]+$/, '').trim();
            const displayTitle =
              baseFileTitle && !/^image[-_\s]?\d*$/i.test(baseFileTitle)
                ? baseFileTitle
                : `${character.name} (${franchise.name})`;

            const initialTags = [
              character.name.toLowerCase(),
              franchise.name.toLowerCase(),
              ...(item.attireName ? [item.attireName.toLowerCase()] : []),
            ];

            const newAsset: ArtworkAsset = {
              id: newAssetId,
              fileName: displayTitle,
              fileHash: item.fileHash,
              mimeType: item.mimeType,
              fileSize: item.fileSize,
              width: item.width,
              height: item.height,
              imageUrl: item.previewUrl,
              blobKey,
              category: item.category,
              folderId: charFolder.id,
              franchiseId: franchise.id,
              characterId: character.id,
              attireId: linkedAttireId,
              matchedPresetId: bpeMatch.matchedPresetId,
              matchStatus: bpeMatch.status,
              ambiguousPresetIds: bpeMatch.candidateIds,
              manualLevel: null,
              isLevelOverridden: false,
              sourceMetadata: item.sourceMetadata,
              fourBlocks: { ...item.fourBlocks },
              tags: initialTags,
              ...(item.faceFocus ? { faceFocus: item.faceFocus } : {}),
              ...(item.attireFocus ? { attireFocus: item.attireFocus } : {}),
              ...(item.faceFocusConfidence ? { faceFocusConfidence: item.faceFocusConfidence } : {}),
              createdAt: now,
              updatedAt: now,
            };

            if (linkedAttireId) {
              attires = attires.map((a) =>
                a.id === linkedAttireId && !a.sourceArtworkId
                  ? { ...a, sourceArtworkId: newAssetId }
                  : a
              );
            }
            const hadExistingCover = Boolean(character.coverArtworkId);
            if (
              shouldReplaceCharacterCoverOnImport({
                existingCoverArtworkId: character.coverArtworkId,
                replaceCharacterThumbnail: item.replaceCharacterThumbnail,
                duplicateResolution: item.duplicateResolution,
              })
            ) {
              characters = characters.map((c) =>
                c.id === character.id ? { ...c, coverArtworkId: newAssetId } : c
              );
              if (hadExistingCover && item.replaceCharacterThumbnail) {
                replacedThumbCount++;
              }
            }

            artworks = [newAsset, ...artworks];
            succeededIds.push(item.id);
            continue;
          }

          // Case 3: Poses, BPE, BG + Lighting, Quality
          const rootFolder = folders.find((f) => f.id === 'fld-root') || folders[0];
          const newAsset: ArtworkAsset = {
            id: makeId('art'),
            fileName: item.fileName.replace(/\.[^.]+$/, '') || item.category,
            fileHash: item.fileHash,
            mimeType: item.mimeType,
            fileSize: item.fileSize,
            width: item.width,
            height: item.height,
            imageUrl: item.previewUrl,
            blobKey,
            category: item.category,
            folderId: rootFolder?.id || null,
            franchiseId: null,
            characterId: null,
            attireId: null,
            matchedPresetId: null,
            matchStatus: 'unmatched',
            ambiguousPresetIds: [],
            manualLevel: null,
            isLevelOverridden: false,
            sourceMetadata: item.sourceMetadata,
            fourBlocks: { ...item.fourBlocks },
            tags: [item.category.toLowerCase()],
            ...(item.faceFocus ? { faceFocus: item.faceFocus } : {}),
            ...(item.attireFocus ? { attireFocus: item.attireFocus } : {}),
            ...(item.faceFocusConfidence ? { faceFocusConfidence: item.faceFocusConfidence } : {}),
            createdAt: now,
            updatedAt: now,
          };
          artworks = [newAsset, ...artworks];
          succeededIds.push(item.id);
        }

        return {
          ...prev,
          franchises,
          characters,
          attires,
          presets,
          folders,
          artworks,
          patterns,
          arrangements,
        };
      });

      if (succeededIds.length > 0) {
        showToast(
          `Imported ${succeededIds.length} asset(s)${
            replacedThumbCount
              ? ` · Updated ${replacedThumbCount} character thumbnail${replacedThumbCount > 1 ? 's' : ''}`
              : ''
          }${skippedIds.length ? `, skipped ${skippedIds.length}` : ''}`
        );
      }

      return { succeededIds, skippedIds, errors };
    },
    [commitState, showToast]
  );

  const deleteRecognitionPattern = useCallback(
    (patternId: string) => {
      commitState(
        (prev) => ({
          ...prev,
          patterns: prev.patterns.filter((p) => p.id !== patternId),
        }),
        'Delete recognition pattern'
      );
      showToast('Recognition pattern deleted');
    },
    [commitState, showToast]
  );

  // Full Preset Levels & Priority Rank
  const updatePresetLevel = useCallback(
    (presetId: string, level: number) => {
      const clamped = Math.min(state.preferences.maxLevel || 20, Math.max(1, Math.round(level)));
      commitState(
        (prev) => ({
          ...prev,
          presets: prev.presets.map((p) => (p.id === presetId ? { ...p, level: clamped } : p)),
        }),
        'Update Full Preset Level'
      );
      showToast(`Full Preset Level updated to ${clamped} (matched artwork updated)`);
    },
    [commitState, showToast, state.preferences.maxLevel]
  );

  const updatePresetPriorityOrder = useCallback(
    (orderedPresetIds: string[]) => {
      const rankMap = new Map<string, number>();
      orderedPresetIds.forEach((id, idx) => rankMap.set(id, idx + 1));
      commitState(
        (prev) => ({
          ...prev,
          presets: prev.presets.map((p) => ({
            ...p,
            priorityRank: rankMap.get(p.id) ?? p.priorityRank,
          })),
        }),
        'Update Full Preset Priority Ranks'
      );
      showToast('Full Preset priority order saved');
    },
    [commitState, showToast]
  );

  const bulkUpdateFullPresets = useCallback(
    (
      presetIds: string[],
      patch: {
        level?: number;
        groupKey?: string;
        quality?: string;
        bpe?: string;
        bgLighting?: string;
      }
    ) => {
      if (!presetIds.length) return;
      const idSet = new Set(presetIds);
      const maxLevel = state.preferences.maxLevel || 20;
      const clampedLevel =
        typeof patch.level === 'number' && Number.isFinite(patch.level)
          ? Math.min(maxLevel, Math.max(1, Math.round(patch.level)))
          : undefined;
      const nextGroupKey =
        patch.groupKey !== undefined && patch.groupKey.trim()
          ? normalizePresetGroupKey(patch.groupKey)
          : undefined;

      commitState((prev) => {
        const nextFolders = [...prev.folders];
        let targetGroupFolderId: string | null = null;
        if (nextGroupKey) {
          const existingGroupFolder = nextFolders.find(
            (f) => f.presetGroupKey === nextGroupKey && f.parentId === 'fld-presets'
          );
          if (existingGroupFolder) {
            targetGroupFolderId = existingGroupFolder.id;
          } else {
            const presetsRoot =
              nextFolders.find((f) => f.id === 'fld-presets') || nextFolders[0];
            const createdFolder: Folder = {
              id: makeId('fld'),
              name: formatPresetGroupTitle(nextGroupKey),
              parentId: presetsRoot?.id || null,
              presetGroupKey: nextGroupKey,
              createdAt: new Date().toISOString(),
            };
            nextFolders.push(createdFolder);
            targetGroupFolderId = createdFolder.id;
          }
        }

        const updatedPresetMap = new Map<string, FullPreset>();
        const nextPresets = prev.presets.map((p) => {
          if (!idSet.has(p.id)) return p;
          const nextPreset: FullPreset = {
            ...p,
            ...(clampedLevel !== undefined ? { level: clampedLevel } : {}),
            ...(nextGroupKey !== undefined ? { groupKey: nextGroupKey } : {}),
            ...(patch.quality !== undefined ? { quality: patch.quality.trim() } : {}),
            ...(patch.bpe !== undefined ? { bpe: patch.bpe.trim() } : {}),
            ...(patch.bgLighting !== undefined ? { bgLighting: patch.bgLighting.trim() } : {}),
          };
          updatedPresetMap.set(p.id, nextPreset);
          return nextPreset;
        });

        const now = new Date().toISOString();
        const nextArtworks = prev.artworks.map((art) => {
          if (art.category !== 'Full Preset' || !art.matchedPresetId) return art;
          const updatedPreset = updatedPresetMap.get(art.matchedPresetId);
          if (!updatedPreset) return art;
          return {
            ...art,
            ...(targetGroupFolderId ? { folderId: targetGroupFolderId } : {}),
            ...(clampedLevel !== undefined && !art.isLevelOverridden
              ? { manualLevel: clampedLevel }
              : {}),
            fourBlocks: {
              ...art.fourBlocks,
              quality: updatedPreset.quality,
              bpe: updatedPreset.bpe,
              bgLighting: updatedPreset.bgLighting,
            },
            ...(nextGroupKey !== undefined ? { tags: ['full preset', nextGroupKey] } : {}),
            updatedAt: now,
          };
        });

        return {
          ...prev,
          presets: nextPresets,
          folders: nextFolders,
          artworks: nextArtworks,
        };
      }, `Bulk edit ${presetIds.length} Full Preset(s)`);
      showToast(`Updated ${presetIds.length} Full Preset(s)`);
    },
    [commitState, showToast, state.preferences.maxLevel]
  );

  const bulkUpdateAssetsMetadata = useCallback(
    (
      assetIds: string[],
      patch: {
        category?: AssetCategory;
        characterId?: string | null;
        matchedPresetId?: string | null;
        isLevelOverridden?: boolean;
        manualLevel?: number | null;
        addTags?: string[];
        presetFields?: {
          level?: number;
          quality?: string;
          bpe?: string;
          bgLighting?: string;
        };
      }
    ) => {
      if (!assetIds.length) return;
      const idSet = new Set(assetIds);
      const maxLevel = state.preferences.maxLevel || 20;
      const now = new Date().toISOString();
      const extraTags = (patch.addTags || [])
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

      commitState((prev) => {
        const nextChar =
          patch.characterId !== undefined && patch.characterId !== null
            ? prev.characters.find((c) => c.id === patch.characterId) || null
            : null;
        const affectedPresetIds = new Set<string>();
        const nextArtworks = prev.artworks.map((art) => {
          if (!idSet.has(art.id)) return art;

          if (art.category === 'Full Preset' && art.matchedPresetId && patch.presetFields) {
            affectedPresetIds.add(art.matchedPresetId);
          }

          let nextTags = art.tags;
          if (extraTags.length > 0) {
            const seen = new Set(art.tags.map((t) => t.trim().toLowerCase()));
            nextTags = [...art.tags];
            for (const tag of extraTags) {
              if (!seen.has(tag)) {
                seen.add(tag);
                nextTags.push(tag);
              }
            }
          }

          const charPatch =
            patch.characterId !== undefined
              ? {
                  characterId: nextChar ? nextChar.id : null,
                  franchiseId: nextChar ? nextChar.franchiseId : null,
                  attireId:
                    art.characterId === (nextChar?.id ?? null) ? art.attireId : null,
                  folderId: resolveReassignedFolderId(
                    art.folderId,
                    art.characterId,
                    nextChar ? nextChar.id : null,
                    prev.folders
                  ),
                }
              : {};

          const presetPatch =
            patch.matchedPresetId !== undefined
              ? {
                  matchedPresetId: patch.matchedPresetId,
                  matchStatus: (patch.matchedPresetId ? 'matched' : 'unmatched') as
                    | 'matched'
                    | 'unmatched',
                  ambiguousPresetIds: patch.matchedPresetId ? [patch.matchedPresetId] : [],
                }
              : {};

          const levelPatch =
            patch.isLevelOverridden !== undefined || patch.manualLevel !== undefined
              ? {
                  isLevelOverridden:
                    patch.isLevelOverridden !== undefined
                      ? patch.isLevelOverridden
                      : art.isLevelOverridden,
                  manualLevel:
                    patch.manualLevel !== undefined
                      ? patch.manualLevel === null
                        ? null
                        : Math.min(maxLevel, Math.max(1, Math.round(patch.manualLevel)))
                      : art.manualLevel,
                }
              : {};

          const pf =
            art.category === 'Full Preset' && patch.presetFields ? patch.presetFields : undefined;

          return {
            ...art,
            ...(patch.category !== undefined ? { category: patch.category } : {}),
            ...charPatch,
            ...presetPatch,
            ...levelPatch,
            tags: nextTags,
            ...(pf
              ? {
                  fourBlocks: {
                    ...art.fourBlocks,
                    ...(pf.quality !== undefined ? { quality: pf.quality.trim() } : {}),
                    ...(pf.bpe !== undefined ? { bpe: pf.bpe.trim() } : {}),
                    ...(pf.bgLighting !== undefined
                      ? { bgLighting: pf.bgLighting.trim() }
                      : {}),
                  },
                }
              : {}),
            updatedAt: now,
          };
        });

        let nextPresets = prev.presets;
        if (affectedPresetIds.size > 0 && patch.presetFields) {
          const pf = patch.presetFields;
          nextPresets = prev.presets.map((p) => {
            if (!affectedPresetIds.has(p.id)) return p;
            return {
              ...p,
              ...(pf.level !== undefined
                ? { level: Math.min(maxLevel, Math.max(1, Math.round(pf.level))) }
                : {}),
              ...(pf.quality !== undefined ? { quality: pf.quality.trim() } : {}),
              ...(pf.bpe !== undefined ? { bpe: pf.bpe.trim() } : {}),
              ...(pf.bgLighting !== undefined ? { bgLighting: pf.bgLighting.trim() } : {}),
            };
          });
        }

        return {
          ...prev,
          artworks: nextArtworks,
          presets: nextPresets,
        };
      }, `Bulk edit ${assetIds.length} asset(s)`);
      showToast(`Bulk updated ${assetIds.length} asset(s)`);
    },
    [commitState, showToast, state.preferences.maxLevel]
  );

  // Favorites, Pinned & Collections
  const toggleFavorite = useCallback(
    (artworkId: string) => {
      let added = false;
      commitState((prev) => {
        const exists = prev.favorites.includes(artworkId);
        added = !exists;
        return {
          ...prev,
          favorites: exists
            ? prev.favorites.filter((id) => id !== artworkId)
            : [...prev.favorites, artworkId],
        };
      });
      showToast(added ? 'Added to Favorites' : 'Removed from Favorites');
    },
    [commitState, showToast]
  );

  const togglePin = useCallback(
    (assetId: string) => {
      let added = false;
      commitState((prev) => {
        const exists = prev.pinned.includes(assetId);
        added = !exists;
        return {
          ...prev,
          pinned: exists
            ? prev.pinned.filter((id) => id !== assetId)
            : [...prev.pinned, assetId],
        };
      });
      showToast(added ? 'Pinned for quick access' : 'Removed from Pinned');
    },
    [commitState, showToast]
  );

  const createCollection = useCallback(
    (name: string): UserCollection | null => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const col: UserCollection = {
        id: makeId('col'),
        name: trimmed,
        artworkIds: [],
        createdAt: new Date().toISOString(),
      };
      commitState((prev) => ({ ...prev, collections: [...prev.collections, col] }));
      showToast(`Collection "${trimmed}" created`);
      return col;
    },
    [commitState, showToast]
  );

  const renameCollection = useCallback(
    (collectionId: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      commitState((prev) => ({
        ...prev,
        collections: prev.collections.map((c) =>
          c.id === collectionId ? { ...c, name: trimmed } : c
        ),
      }));
      showToast(`Collection renamed to "${trimmed}"`);
    },
    [commitState, showToast]
  );

  const deleteCollection = useCallback(
    (collectionId: string) => {
      commitState((prev) => ({
        ...prev,
        collections: prev.collections.filter((c) => c.id !== collectionId),
      }));
      showToast('Collection deleted (artwork assets preserved)');
    },
    [commitState, showToast]
  );

  const addFavoritesToCollection = useCallback(
    (collectionId: string): number => {
      let addedCount = 0;
      commitState((prev) => ({
        ...prev,
        collections: prev.collections.map((c) => {
          if (c.id !== collectionId) return c;
          const existing = new Set(c.artworkIds);
          const additions = prev.favorites.filter((id) => !existing.has(id));
          addedCount = additions.length;
          return { ...c, artworkIds: [...c.artworkIds, ...additions] };
        }),
      }));
      showToast(
        addedCount > 0
          ? `Added ${addedCount} favorite(s) to collection`
          : 'All favorites are already in this collection'
      );
      return addedCount;
    },
    [commitState, showToast]
  );

  const toggleArtworkInCollection = useCallback(
    (collectionId: string, artworkId: string) => {
      commitState((prev) => ({
        ...prev,
        collections: prev.collections.map((c) => {
          if (c.id !== collectionId) return c;
          const has = c.artworkIds.includes(artworkId);
          return {
            ...c,
            artworkIds: has
              ? c.artworkIds.filter((id) => id !== artworkId)
              : [...c.artworkIds, artworkId],
          };
        }),
      }));
    },
    [commitState]
  );

  // Composer Actions (Strict 4-Block Isolation!)
  const selectComposerCharacter = useCallback(
    (characterId: string | null) => {
      commitState((prev) => {
        if (!characterId) {
          return {
            ...prev,
            composerDraft: {
              ...prev.composerDraft,
              characterId: null,
              attireId: null,
              fourBlocks: { ...prev.composerDraft.fourBlocks, characterAttire: '' },
              dirty: true,
            },
          };
        }
        const ch = prev.characters.find((c) => c.id === characterId) || null;
        if (!ch) return prev;
        const fr = prev.franchises.find((f) => f.id === ch.franchiseId) || null;
        // Clear incompatible attire; auto-pick Original Attire ONLY if toggle is enabled
        const originalAttire = prev.composerDraft.originalAttireEnabled
          ? prev.attires.find((a) => a.characterId === ch.id && a.isOriginal) || null
          : null;

        return {
          ...prev,
          composerDraft: {
            ...prev.composerDraft,
            characterId: ch.id,
            attireId: originalAttire?.id || null,
            fourBlocks: {
              ...prev.composerDraft.fourBlocks, // Quality, BPE, BG + Lighting strictly untouched!
              characterAttire: buildCharacterAttireBlock(ch, originalAttire, {
                weighted: Boolean(prev.composerDraft.characterWeighted),
                weight: prev.composerDraft.characterWeight ?? DEFAULT_CHARACTER_WEIGHT,
                franchiseName: fr?.name,
              }),
            },
            dirty: true,
          },
        };
      });
    },
    [commitState]
  );

  const selectComposerAttire = useCallback(
    (attireId: string | null) => {
      commitState((prev) => {
        const ch = prev.composerDraft.characterId
          ? prev.characters.find((c) => c.id === prev.composerDraft.characterId) || null
          : null;
        const fr = ch ? prev.franchises.find((f) => f.id === ch.franchiseId) || null : null;
        const att = attireId
          ? prev.attires.find(
              (a) => a.id === attireId && (!ch || a.characterId === ch.id)
            ) || null
          : null;
        return {
          ...prev,
          composerDraft: {
            ...prev.composerDraft,
            attireId: att?.id || null,
            fourBlocks: {
              ...prev.composerDraft.fourBlocks,
              characterAttire: buildCharacterAttireBlock(ch, att, {
                weighted: Boolean(prev.composerDraft.characterWeighted),
                weight: prev.composerDraft.characterWeight ?? DEFAULT_CHARACTER_WEIGHT,
                franchiseName: fr?.name,
              }),
            },
            dirty: true,
          },
        };
      });
    },
    [commitState]
  );

  const toggleComposerOriginalAttire = useCallback(
    (enabled: boolean) => {
      commitState((prev) => {
        const ch = prev.composerDraft.characterId
          ? prev.characters.find((c) => c.id === prev.composerDraft.characterId) || null
          : null;
        const fr = ch ? prev.franchises.find((f) => f.id === ch.franchiseId) || null : null;
        let nextAttire: Attire | null = null;
        if (ch && enabled) {
          nextAttire = prev.attires.find((a) => a.characterId === ch.id && a.isOriginal) || null;
        } else if (ch && !enabled) {
          // Keep non-original attire if currently selected, else clear original attire
          const currentAtt = prev.composerDraft.attireId
            ? prev.attires.find((a) => a.id === prev.composerDraft.attireId) || null
            : null;
          nextAttire = currentAtt && !currentAtt.isOriginal ? currentAtt : null;
        }
        return {
          ...prev,
          composerDraft: {
            ...prev.composerDraft,
            originalAttireEnabled: enabled,
            attireId: ch ? nextAttire?.id || null : prev.composerDraft.attireId,
            fourBlocks: {
              ...prev.composerDraft.fourBlocks,
              characterAttire: ch
                ? buildCharacterAttireBlock(ch, nextAttire, {
                    weighted: Boolean(prev.composerDraft.characterWeighted),
                    weight: prev.composerDraft.characterWeight ?? DEFAULT_CHARACTER_WEIGHT,
                    franchiseName: fr?.name,
                  })
                : prev.composerDraft.fourBlocks.characterAttire,
            },
            dirty: true,
          },
        };
      });
    },
    [commitState]
  );

  const setComposerCharacterWeighting = useCallback(
    (weighted: boolean, weight?: number) => {
      commitState((prev) => {
        const nextWeight =
          weight !== undefined
            ? clampTagWeight(weight)
            : prev.composerDraft.characterWeight ?? DEFAULT_CHARACTER_WEIGHT;
        const ch = prev.composerDraft.characterId
          ? prev.characters.find((c) => c.id === prev.composerDraft.characterId) || null
          : null;
        const fr = ch ? prev.franchises.find((f) => f.id === ch.franchiseId) || null : null;
        const att = prev.composerDraft.attireId
          ? prev.attires.find((a) => a.id === prev.composerDraft.attireId) || null
          : null;
        const nextCharacterAttire = applyCharacterWeightingToBlock(
          prev.composerDraft.fourBlocks.characterAttire,
          {
            weighted,
            weight: nextWeight,
            characterName: ch?.name,
            franchiseName: fr?.name,
            attireTagsText: att?.attireTags || '',
          }
        );

        return {
          ...prev,
          composerDraft: {
            ...prev.composerDraft,
            characterWeighted: weighted,
            characterWeight: nextWeight,
            fourBlocks: {
              ...prev.composerDraft.fourBlocks,
              characterAttire: nextCharacterAttire,
            },
            dirty: true,
          },
        };
      });
    },
    [commitState]
  );

  const selectComposerPreset = useCallback(
    (presetId: string | null) => {
      commitState((prev) => {
        if (!presetId) {
          return {
            ...prev,
            composerDraft: {
              ...prev.composerDraft,
              presetId: null,
              fourBlocks: {
                ...prev.composerDraft.fourBlocks, // Character + Attire untouched!
                quality: '',
                bpe: '',
                bgLighting: '',
              },
              dirty: true,
            },
          };
        }
        const preset = prev.presets.find((p) => p.id === presetId);
        if (!preset) return prev;
        return {
          ...prev,
          composerDraft: {
            ...prev.composerDraft,
            presetId: preset.id,
            fourBlocks: {
              ...prev.composerDraft.fourBlocks, // Character + Attire strictly untouched!
              quality: preset.quality,
              bpe: preset.bpe,
              bgLighting: preset.bgLighting,
            },
            dirty: true,
          },
        };
      });
    },
    [commitState]
  );

  const updateComposerBlocks = useCallback(
    (blocks: FourBlocks) => {
      commitState((prev) => ({
        ...prev,
        composerDraft: {
          ...prev.composerDraft,
          fourBlocks: { ...blocks },
          dirty: true,
        },
      }));
    },
    [commitState]
  );

  const saveComposerDraft = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      composerDraft: { ...prev.composerDraft, dirty: false },
    }));
    showToast('Draft saved locally');
  }, [commitState, showToast]);

  const resetComposerDraft = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      composerDraft: {
        characterId: null,
        attireId: null,
        originalAttireEnabled: prev.composerDraft.originalAttireEnabled,
        characterWeighted: false,
        characterWeight: DEFAULT_CHARACTER_WEIGHT,
        presetId: null,
        fourBlocks: { quality: '', characterAttire: '', bpe: '', bgLighting: '' },
        activeCompositionId: null,
        quickGenSourceArtworkId: null,
        quickGenNotice: null,
        dirty: false,
      },
    }));
    showToast('Composer draft cleared');
  }, [commitState, showToast]);

  const saveOrUpdateComposition = useCallback(
    (customTitle?: string) => {
      const draft = state.composerDraft;
      if (!draft.fourBlocks.characterAttire.trim()) {
        return {
          ok: false,
          error: 'Select a Character or enter Character + Attire tags before saving a composition.',
        };
      }

      // Multi-Composer strict exact-string deduplication (never uses tolerant Attire recognition!)
      const duplicate = state.compositions.find(
        (c) =>
          c.id !== draft.activeCompositionId &&
          exactCompositionEqual(c.fourBlocks.characterAttire, draft.fourBlocks.characterAttire)
      );
      if (duplicate) {
        return { ok: false, duplicateComposition: duplicate };
      }

      const ch = draft.characterId
        ? state.characters.find((c) => c.id === draft.characterId) || null
        : null;
      const pr = draft.presetId
        ? state.presets.find((p) => p.id === draft.presetId) || null
        : null;

      const defaultTitle =
        customTitle?.trim() ||
        [ch?.name, pr?.title].filter(Boolean).join(' · ') ||
        `Composition ${state.compositions.length + 1}`;
      const now = new Date().toISOString();

      let savedComp: Composition;
      if (draft.activeCompositionId) {
        const existing = state.compositions.find((c) => c.id === draft.activeCompositionId);
        savedComp = {
          id: existing?.id || makeId('comp'),
          title: customTitle?.trim() || existing?.title || defaultTitle,
          characterId: draft.characterId,
          attireId: draft.attireId,
          originalAttireEnabled: draft.originalAttireEnabled,
          characterWeighted: Boolean(draft.characterWeighted),
          characterWeight: draft.characterWeight ?? DEFAULT_CHARACTER_WEIGHT,
          presetId: draft.presetId,
          fourBlocks: { ...draft.fourBlocks },
          createdAt: existing?.createdAt || now,
          updatedAt: now,
        };
        commitState((prev) => ({
          ...prev,
          compositions: prev.compositions.map((c) =>
            c.id === savedComp.id ? savedComp : c
          ),
          composerDraft: {
            ...prev.composerDraft,
            activeCompositionId: savedComp.id,
            dirty: false,
          },
        }));
        showToast(`Updated "${savedComp.title}"`);
      } else {
        savedComp = {
          id: makeId('comp'),
          title: defaultTitle,
          characterId: draft.characterId,
          attireId: draft.attireId,
          originalAttireEnabled: draft.originalAttireEnabled,
          characterWeighted: Boolean(draft.characterWeighted),
          characterWeight: draft.characterWeight ?? DEFAULT_CHARACTER_WEIGHT,
          presetId: draft.presetId,
          fourBlocks: { ...draft.fourBlocks },
          createdAt: now,
          updatedAt: now,
        };
        commitState((prev) => ({
          ...prev,
          compositions: [...prev.compositions, savedComp],
          composerDraft: {
            ...prev.composerDraft,
            activeCompositionId: savedComp.id,
            dirty: false,
          },
        }));
        showToast(`Saved "${savedComp.title}" to Multi-Composer`);
      }

      return { ok: true, composition: savedComp };
    },
    [commitState, showToast, state.characters, state.compositions, state.composerDraft, state.presets]
  );

  const loadCompositionIntoComposer = useCallback(
    (compositionId: string) => {
      const comp = state.compositions.find((c) => c.id === compositionId);
      if (!comp) return;
      commitState((prev) => ({
        ...prev,
        composerDraft: {
          characterId: comp.characterId,
          attireId: comp.attireId,
          originalAttireEnabled: comp.originalAttireEnabled,
          characterWeighted: Boolean(comp.characterWeighted),
          characterWeight: comp.characterWeight ?? DEFAULT_CHARACTER_WEIGHT,
          presetId: comp.presetId,
          fourBlocks: { ...comp.fourBlocks },
          activeCompositionId: comp.id,
          quickGenSourceArtworkId: null,
          quickGenNotice: null,
          dirty: false,
        },
      }));
      setStudioRoute('composer');
      showToast(`Editing "${comp.title}"`);
    },
    [commitState, showToast, state.compositions]
  );

  const openCombinationInComposer = useCallback(
    (input: {
      characterId: string | null;
      attireId: string | null;
      originalAttireEnabled: boolean;
      characterWeighted?: boolean;
      characterWeight?: number;
      presetId: string | null;
      fourBlocks: FourBlocks;
    }) => {
      commitState((prev) => ({
        ...prev,
        composerDraft: {
          characterId: input.characterId,
          attireId: input.attireId,
          originalAttireEnabled: input.originalAttireEnabled,
          characterWeighted: Boolean(input.characterWeighted),
          characterWeight: input.characterWeight ?? DEFAULT_CHARACTER_WEIGHT,
          presetId: input.presetId,
          fourBlocks: { ...input.fourBlocks },
          activeCompositionId: null,
          quickGenSourceArtworkId: null,
          quickGenNotice: null,
          dirty: true,
        },
      }));
      setStudioRoute('composer');
      showToast('Loaded combination into Prompt Composer');
    },
    [commitState, showToast]
  );

  const createCustomComposition = useCallback(
    (input: {
      title?: string;
      characterId?: string | null;
      attireId?: string | null;
      originalAttireEnabled?: boolean;
      characterWeighted?: boolean;
      characterWeight?: number;
      presetId?: string | null;
      fourBlocks: FourBlocks;
    }) => {
      const blocks: FourBlocks = {
        quality: input.fourBlocks.quality.trim(),
        characterAttire: input.fourBlocks.characterAttire.trim(),
        bpe: input.fourBlocks.bpe.trim(),
        bgLighting: input.fourBlocks.bgLighting.trim(),
      };
      if (!blocks.quality && !blocks.characterAttire && !blocks.bpe && !blocks.bgLighting) {
        return {
          ok: false,
          error: 'Enter prompt tags in at least one block before creating a composition.',
        };
      }

      if (blocks.characterAttire) {
        const duplicate = stateRef.current.compositions.find((c) =>
          exactCompositionEqual(c.fourBlocks.characterAttire, blocks.characterAttire)
        );
        if (duplicate) {
          return { ok: false, duplicateComposition: duplicate };
        }
      }

      const ch = input.characterId
        ? stateRef.current.characters.find((c) => c.id === input.characterId) || null
        : null;
      const pr = input.presetId
        ? stateRef.current.presets.find((p) => p.id === input.presetId) || null
        : null;

      const resolvedTitle =
        input.title?.trim() ||
        [ch?.name, pr?.title].filter(Boolean).join(' · ') ||
        `Composition ${stateRef.current.compositions.length + 1}`;
      const now = new Date().toISOString();

      const newComp: Composition = {
        id: makeId('comp'),
        title: resolvedTitle,
        characterId: input.characterId ?? null,
        attireId: input.attireId ?? null,
        originalAttireEnabled: Boolean(input.originalAttireEnabled),
        characterWeighted: Boolean(input.characterWeighted),
        characterWeight: input.characterWeight ?? DEFAULT_CHARACTER_WEIGHT,
        presetId: input.presetId ?? null,
        fourBlocks: blocks,
        createdAt: now,
        updatedAt: now,
      };

      commitState((prev) => ({
        ...prev,
        compositions: [...prev.compositions, newComp],
      }));
      showToast(`Created "${newComp.title}" in Multi-Composer`);
      return { ok: true, composition: newComp };
    },
    [commitState, showToast]
  );

  const deleteComposition = useCallback(
    (compositionId: string) => {
      commitState((prev) => ({
        ...prev,
        compositions: prev.compositions.filter((c) => c.id !== compositionId),
        composerDraft:
          prev.composerDraft.activeCompositionId === compositionId
            ? { ...prev.composerDraft, activeCompositionId: null }
            : prev.composerDraft,
      }));
      showToast('Composition deleted');
    },
    [commitState, showToast]
  );

  const importCompositionsBackup = useCallback(
    (incoming: Composition[], mode: 'replace' | 'merge') => {
      commitState((prev) => {
        if (mode === 'replace') {
          return { ...prev, compositions: incoming };
        }
        const existingIds = new Set(prev.compositions.map((c) => c.id));
        const merged = [...prev.compositions];
        for (const item of incoming) {
          if (existingIds.has(item.id)) {
            merged.push({ ...item, id: makeId('comp') });
          } else {
            merged.push(item);
          }
        }
        return { ...prev, compositions: merged };
      });
      showToast(`Restored ${incoming.length} composition(s)`);
    },
    [commitState, showToast]
  );

  // Quick Gen Handoff (Confirmed Decision 1: Open Studio Composer with new draft)
  const triggerQuickGen = useCallback(
    (artworkId: string) => {
      const art = state.artworks.find((a) => a.id === artworkId);
      if (!art) return;

      const blocks = { ...art.fourBlocks };
      const missingBlocks =
        !blocks.quality.trim() || !blocks.characterAttire.trim() || !blocks.bpe.trim();
      const notice = missingBlocks
        ? `Quick Gen seeded from "${art.fileName}". Some prompt blocks were empty in the source asset and can be completed below.`
        : `Quick Gen seeded a new Composer draft from "${art.fileName}" without overwriting saved compositions.`;

      commitState((prev) => ({
        ...prev,
        preferences: { ...prev.preferences, activeExperience: 'studio' },
        composerDraft: {
          characterId: art.characterId,
          attireId: art.attireId,
          originalAttireEnabled: prev.composerDraft.originalAttireEnabled,
          presetId: art.matchedPresetId, // Only valid explicit association; never inferred
          fourBlocks: blocks,
          activeCompositionId: null, // Always new draft so saved compositions are untouched
          quickGenSourceArtworkId: art.id,
          quickGenNotice: notice,
          dirty: true,
        },
      }));
      setStudioRoute('composer');
      showToast(`Sent "${art.fileName}" to Studio Composer`);
    },
    [commitState, showToast, state.artworks]
  );

  // Browse Gallery Arrangement (5 slots per Character)
  const updateArrangementSlot = useCallback(
    (characterId: string, slotIndex: number, patch: Partial<GallerySlotConfig>) => {
      commitState((prev) => {
        const defaultPresetIds = [...prev.presets]
          .sort((a, b) => a.priorityRank - b.priorityRank)
          .slice(0, 5)
          .map((p) => p.id);
        const currentSlots: GallerySlotConfig[] =
          prev.arrangements[characterId] ||
          [0, 1, 2, 3, 4].map((idx) => ({
            mode: 'auto',
            presetId: defaultPresetIds[idx] || null,
            artworkId: null,
          }));
        const nextSlots = currentSlots.map((slot, idx) =>
          idx === slotIndex ? { ...slot, ...patch } : slot
        );
        return {
          ...prev,
          arrangements: { ...prev.arrangements, [characterId]: nextSlots },
        };
      });
    },
    [commitState]
  );

  const promoteArtworkToShowcaseMain = useCallback(
    (characterId: string, artworkId: string) => {
      updateArrangementSlot(characterId, 0, { mode: 'manual', artworkId });
    },
    [updateArrangementSlot]
  );

  const applyBrowseLevelPreset = useCallback(
    (level: number | null, characterId?: string) => {
      commitState((prev) => {
        const nextSlots = buildLevelPresetSlotConfigs(prev.presets, level);
        const nextArrangements = { ...prev.arrangements };
        if (characterId) {
          nextArrangements[characterId] = nextSlots;
        } else {
          for (const ch of prev.characters) {
            nextArrangements[ch.id] = nextSlots;
          }
        }
        return {
          ...prev,
          arrangements: nextArrangements,
          preferences: {
            ...prev.preferences,
            browseLevelPreset: level,
          },
        };
      });
      showToast(
        level === null
          ? 'Browse Level Preset cleared (All Levels)'
          : `Browse Showcase synced to Level ${String(level).padStart(2, '0')} presets`
      );
    },
    [commitState, showToast]
  );

  const resetArrangementAllAuto = useCallback(
    (characterId: string) => {
      commitState((prev) => {
        const defaultPresetIds = [...prev.presets]
          .sort((a, b) => a.priorityRank - b.priorityRank)
          .slice(0, 5)
          .map((p) => p.id);
        const existing = prev.arrangements[characterId];
        const resetSlots: GallerySlotConfig[] = [0, 1, 2, 3, 4].map((idx) => ({
          mode: 'auto',
          presetId: existing?.[idx]?.presetId ?? defaultPresetIds[idx] ?? null,
          artworkId: null,
        }));
        return {
          ...prev,
          arrangements: { ...prev.arrangements, [characterId]: resetSlots },
        };
      });
      showToast('All showcase slots reset to Auto Match');
    },
    [commitState, showToast]
  );

  // Preferences & Backups
  const updatePreferences = useCallback(
    (patch: Partial<AppPreferences>) => {
      commitState((prev) => ({
        ...prev,
        preferences: { ...prev.preferences, ...patch },
      }));
    },
    [commitState]
  );

  const toggleHiddenLevel = useCallback(
    (level: number) => {
      commitState((prev) => {
        const hidden = prev.preferences.hiddenLevels;
        const nextHidden = hidden.includes(level)
          ? hidden.filter((l) => l !== level)
          : [...hidden, level].sort((a, b) => a - b);
        return {
          ...prev,
          preferences: { ...prev.preferences, hiddenLevels: nextHidden },
        };
      });
    },
    [commitState]
  );

  const clearPreferencesOnly = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      preferences: {
        activeExperience: prev.preferences.activeExperience,
        hiddenLevels: [],
        showLevelBadges: false,
        presetPriorityEnabled: false,
        assetViewMode: 'grid',
        maxLevel: 20,
        hideImagesActive: false,
        hideImagesShortcut: prev.preferences.hideImagesShortcut ?? 'Ctrl+Shift+H',
        hideImagesButtonVisible: prev.preferences.hideImagesButtonVisible ?? true,
      },
    }));
    showToast('Preferences reset (your library assets and compositions are preserved)');
  }, [commitState, showToast]);

  const exportStandardAssetLibrary = useCallback(async () => {
    const payload = await buildStandardAssetExport(state);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `neon-atelier-assets-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Standard asset library exported (Learned Attire patterns excluded)');
  }, [showToast, state]);

  const importStandardAssetLibrary = useCallback(
    async (payload: unknown) => {
      const restored = await restoreStandardAssetExport(payload, state);
      setState(restored);
      setUndoStack([]);
      showToast('Standard asset library imported (Learned Attire patterns preserved)');
    },
    [showToast, state]
  );

  const exportFullLibraryBackup = useCallback(async () => {
    const payload = await buildFullLibraryBackup(state);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `neon-atelier-pro-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Full disaster backup exported');
  }, [showToast, state]);

  const importFullLibraryBackup = useCallback(
    async (payload: unknown) => {
      const restored = await restoreFullLibraryBackup(payload);
      setState(restored);
      setUndoStack([]);
      showToast('Full library backup restored cleanly');
    },
    [showToast]
  );

  /**
   * Nuke Mode — Permanently clears the asset library and all stored blobs,
   * leaving 0 assets/folders/references while keeping preferences & learned recognition intact.
   */
  const nukeAssetLibrary = useCallback(async () => {
    const current = stateRef.current;
    for (const art of current.artworks) {
      if (art.blobKey && art.imageUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(art.imageUrl);
        } catch {
          // ignore
        }
      }
    }
    await clearAllAssetBlobs();
    const emptyLibrary: CanonicalLibraryState = {
      franchises: [],
      characters: [],
      attires: [],
      presets: [],
      folders: [],
      artworks: [],
      patterns: current.patterns, // Preserved recognition knowledge
      compositions: [],
      favorites: [],
      pinned: [],
      collections: [],
      arrangements: {},
      preferences: current.preferences, // Preserved UI settings
      composerDraft: {
        characterId: null,
        attireId: null,
        originalAttireEnabled: current.composerDraft.originalAttireEnabled,
        presetId: null,
        fourBlocks: { quality: '', characterAttire: '', bpe: '', bgLighting: '' },
        activeCompositionId: null,
        quickGenSourceArtworkId: null,
        quickGenNotice: null,
        dirty: false,
      },
      lastModifiedAt: new Date().toISOString(),
    };
    await saveCanonicalState(emptyLibrary);
    await saveServerLibraryState(emptyLibrary);
    setUndoStack([]);
    setState(emptyLibrary);
    showToast('Nuke Mode complete — asset library cleared cleanly');
  }, [showToast]);

  /**
   * Factory Reset — Distinct from Nuke Mode: resets the entire application back
   * to its initial starter state, including preferences, learned patterns, and sample library.
   */
  const resetEntireApplication = useCallback(async () => {
    const current = stateRef.current;
    for (const art of current.artworks) {
      if (art.blobKey && art.imageUrl.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(art.imageUrl);
        } catch {
          // ignore
        }
      }
    }
    await clearAllAssetBlobs();
    const freshSeed = {
      ...createSeedLibraryState(),
      lastModifiedAt: new Date().toISOString(),
    };
    await saveCanonicalState(freshSeed);
    await saveServerLibraryState(freshSeed);
    setUndoStack([]);
    setState(freshSeed);
    showToast('Application reset to initial state');
  }, [showToast]);

  const value = useMemo<AtelierContextValue>(
    () => ({
      state,
      isLoading,
      studioRoute,
      setStudioRoute,
      setExperience,
      toastMessage,
      showToast,
      getFranchise,
      getCharacter,
      getAttire,
      getPreset,
      getArtworkLevel,
      getCharacterArtworks,
      getCharacterAttires,
      getCharacterCoverUrl,
      getCharacterCoverAsset,
      resolveShowcaseSlots,
      isLevelVisible,
      canUndo: undoStack.length > 0,
      undoLabel: undoStack[0]?.label || null,
      undoLastAction,
      createFolder,
      renameFolder,
      deleteFolder,
      moveAssetsToFolder,
      renameAsset,
      deleteAssets,
      updateAssetMetadata,
      assignAssetAttire,
      updateAssetFourBlocks,
      updateAssetFocalPoints,
      setCharacterCoverArtwork,
      resolveAmbiguousPresetMatch,
      commitBatchImport,
      deleteRecognitionPattern,
      updatePresetLevel,
      updatePresetPriorityOrder,
      bulkUpdateFullPresets,
      bulkUpdateAssetsMetadata,
      toggleFavorite,
      togglePin,
      createCollection,
      renameCollection,
      deleteCollection,
      addFavoritesToCollection,
      toggleArtworkInCollection,
      selectComposerCharacter,
      selectComposerAttire,
      toggleComposerOriginalAttire,
      setComposerCharacterWeighting,
      selectComposerPreset,
      updateComposerBlocks,
      saveComposerDraft,
      resetComposerDraft,
      saveOrUpdateComposition,
      loadCompositionIntoComposer,
      openCombinationInComposer,
      createCustomComposition,
      deleteComposition,
      importCompositionsBackup,
      triggerQuickGen,
      updateArrangementSlot,
      promoteArtworkToShowcaseMain,
      resetArrangementAllAuto,
      applyBrowseLevelPreset,
      updatePreferences,
      toggleHiddenLevel,
      clearPreferencesOnly,
      exportStandardAssetLibrary,
      importStandardAssetLibrary,
      exportFullLibraryBackup,
      importFullLibraryBackup,
      nukeAssetLibrary,
      resetEntireApplication,
    }),
    [
      state,
      isLoading,
      studioRoute,
      setStudioRoute,
      setExperience,
      toastMessage,
      showToast,
      getFranchise,
      getCharacter,
      getAttire,
      getPreset,
      getArtworkLevel,
      getCharacterArtworks,
      getCharacterAttires,
      getCharacterCoverUrl,
      getCharacterCoverAsset,
      resolveShowcaseSlots,
      isLevelVisible,
      undoStack,
      undoLastAction,
      createFolder,
      renameFolder,
      deleteFolder,
      moveAssetsToFolder,
      renameAsset,
      deleteAssets,
      updateAssetMetadata,
      assignAssetAttire,
      updateAssetFourBlocks,
      updateAssetFocalPoints,
      setCharacterCoverArtwork,
      resolveAmbiguousPresetMatch,
      commitBatchImport,
      deleteRecognitionPattern,
      updatePresetLevel,
      updatePresetPriorityOrder,
      bulkUpdateFullPresets,
      bulkUpdateAssetsMetadata,
      toggleFavorite,
      togglePin,
      createCollection,
      renameCollection,
      deleteCollection,
      addFavoritesToCollection,
      toggleArtworkInCollection,
      selectComposerCharacter,
      selectComposerAttire,
      toggleComposerOriginalAttire,
      setComposerCharacterWeighting,
      selectComposerPreset,
      updateComposerBlocks,
      saveComposerDraft,
      resetComposerDraft,
      saveOrUpdateComposition,
      loadCompositionIntoComposer,
      openCombinationInComposer,
      createCustomComposition,
      deleteComposition,
      importCompositionsBackup,
      triggerQuickGen,
      updateArrangementSlot,
      promoteArtworkToShowcaseMain,
      resetArrangementAllAuto,
      applyBrowseLevelPreset,
      updatePreferences,
      toggleHiddenLevel,
      clearPreferencesOnly,
      exportStandardAssetLibrary,
      importStandardAssetLibrary,
      exportFullLibraryBackup,
      importFullLibraryBackup,
      nukeAssetLibrary,
      resetEntireApplication,
    ]
  );

  return <AtelierContext.Provider value={value}>{children}</AtelierContext.Provider>;
}

export function useAtelierStore(): AtelierContextValue {
  const ctx = useContext(AtelierContext);
  if (!ctx) throw new Error('useAtelierStore must be used inside AtelierProvider');
  return ctx;
}
