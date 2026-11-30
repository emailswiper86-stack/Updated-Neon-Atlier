import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  ChevronRight,
  Crosshair,
  Download,
  Edit3,
  EyeOff,
  Folder as FolderIcon,
  FolderPlus,
  Heart,
  Maximize2,
  MoreHorizontal,
  MoveRight,
  Pin,
  Plus,
  SlidersHorizontal,
  Trash2,
  Undo2,
  UserCheck,
} from 'lucide-react';
import { ArtworkAsset, AssetCategory } from '../../types';
import { useAtelierStore } from '../../store/useAtelierStore';
import { AssetImage } from '../shared/AssetImage';
import { ConfirmModal } from '../shared/ConfirmModal';
import { FaceThumbnailModal } from '../shared/FaceThumbnailModal';
import { FocalPointPickerModal } from '../shared/FocalPointPickerModal';
import { FourBlockEditorModal } from '../shared/FourBlockEditorModal';
import { FullscreenLightbox } from '../shared/FullscreenLightbox';
import { findCharacterAttires } from '../../utils/attireAssignment';
import { separateAttireByBoundaries, splitPromptTags } from '../../utils/recognition';

interface AssetManagerViewProps {
  globalSearch: string;
}

const CATEGORIES: Array<'All' | AssetCategory> = [
  'All',
  'Character Artwork',
  'Attire',
  'Full Preset',
  'Poses',
  'BPE',
  'BG + Lighting',
  'Quality',
];

export function AssetManagerView({ globalSearch }: AssetManagerViewProps) {
  const {
    state,
    getCharacter,
    getFranchise,
    getAttire,
    getPreset,
    getArtworkLevel,
    isLevelVisible,
    canUndo,
    undoLabel,
    undoLastAction,
    createFolder,
    renameFolder,
    deleteFolder,
    moveAssetsToFolder,
    renameAsset,
    deleteAssets,
    updateAssetMetadata,
    bulkUpdateAssetsMetadata,
    assignAssetAttire,
    updateAssetFocalPoints,
    setCharacterCoverArtwork,
    resolveAmbiguousPresetMatch,
    updatePresetPriorityOrder,
    toggleFavorite,
    togglePin,
    updatePreferences,
    toggleHiddenLevel,
    exportStandardAssetLibrary,
    setStudioRoute,
    showToast,
  } = useAtelierStore();

  const [currentFolderId, setCurrentFolderId] = useState<string>('fld-root');
  const [categoryFilter, setCategoryFilter] = useState<'All' | AssetCategory>('All');
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'category' | 'level'>('recent');
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);
  const [focusedAssetId, setFocusedAssetId] = useState<string | null>(
    state.artworks[0]?.id || null
  );

  // Popovers & Modals
  const [levelMenuOpen, setLevelMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [priorityModalOpen, setPriorityModalOpen] = useState(false);
  const [newFolderModalOpen, setNewFolderModalOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<{
    kind: 'asset' | 'folder';
    id: string;
    name: string;
  } | null>(null);
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [moveTargetFolderId, setMoveTargetFolderId] = useState<string>('fld-root');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteFolderTargetId, setDeleteFolderTargetId] = useState<string | null>(null);
  const [fourBlockAssetId, setFourBlockAssetId] = useState<string | null>(null);
  const [focalPickerAsset, setFocalPickerAsset] = useState<ArtworkAsset | null>(null);
  const [faceThumbnailTarget, setFaceThumbnailTarget] = useState<{
    characterId: string;
    artworkId: string;
  } | null>(null);
  const [lightboxAssetId, setLightboxAssetId] = useState<string | null>(null);
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkDraft, setBulkDraft] = useState({
    applyCategory: false,
    category: 'Character Artwork' as AssetCategory,
    applyCharacter: false,
    characterId: '',
    applyMatchedPreset: false,
    matchedPresetId: '',
    applyLevel: false,
    isLevelOverridden: true,
    manualLevel: '5',
    applyTags: false,
    addTagsText: '',
    applyPresetLevel: false,
    presetLevel: '5',
    applyPresetQuality: false,
    presetQuality: '',
    applyPresetBpe: false,
    presetBpe: '',
    applyPresetBgLighting: false,
    presetBgLighting: '',
  });
  const hideImagesActive = Boolean(state.preferences.hideImagesActive);
  const [editMetaAsset, setEditMetaAsset] = useState<ArtworkAsset | null>(null);
  const [metaDraft, setMetaDraft] = useState<{
    fileName: string;
    category: AssetCategory;
    characterId: string;
    attireId: string;
    tagsText: string;
    manualLevel: string;
    isLevelOverridden: boolean;
    matchedPresetId: string;
  }>({
    fileName: '',
    category: 'Character Artwork',
    characterId: '',
    attireId: '',
    tagsText: '',
    manualLevel: '',
    isLevelOverridden: false,
    matchedPresetId: '',
  });
  const [attireModalAsset, setAttireModalAsset] = useState<ArtworkAsset | null>(null);
  const [attireDraft, setAttireDraft] = useState<{
    characterId: string;
    mode: 'existing' | 'new';
    attireId: string;
    newName: string;
    newTags: string;
    isOriginal: boolean;
    startIdx: number | null;
    endIdx: number | null;
  }>({
    characterId: '',
    mode: 'existing',
    attireId: '',
    newName: '',
    newTags: '',
    isOriginal: false,
    startIdx: null,
    endIdx: null,
  });

  // Build folder breadcrumb chain
  const breadcrumbs = useMemo(() => {
    const chain = [];
    let cursor = state.folders.find((f) => f.id === currentFolderId) || null;
    while (cursor) {
      chain.unshift(cursor);
      cursor = cursor.parentId
        ? state.folders.find((f) => f.id === cursor!.parentId) || null
        : null;
    }
    return chain;
  }, [currentFolderId, state.folders]);

  const childFolders = useMemo(() => {
    const hasRoot = state.folders.some((f) => f.id === currentFolderId);
    return state.folders
      .filter((f) =>
        hasRoot
          ? f.parentId === currentFolderId
          : currentFolderId === 'fld-root' && f.parentId === null
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [currentFolderId, state.folders]);

  // Descendant folder set so viewing a parent folder surfaces assets within its branch
  const folderBranchIds = useMemo(() => {
    const set = new Set<string>([currentFolderId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const f of state.folders) {
        if (f.parentId && set.has(f.parentId) && !set.has(f.id)) {
          set.add(f.id);
          changed = true;
        }
      }
    }
    return set;
  }, [currentFolderId, state.folders]);

  const countAssetsInBranch = (folderId: string) => {
    const branch = new Set<string>([folderId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const f of state.folders) {
        if (f.parentId && branch.has(f.parentId) && !branch.has(f.id)) {
          branch.add(f.id);
          changed = true;
        }
      }
    }
    return state.artworks.filter((a) => a.folderId && branch.has(a.folderId)).length;
  };

  const filteredAssets = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    const isRoot =
      currentFolderId === 'fld-root' || !state.folders.some((f) => f.id === currentFolderId);

    const list = state.artworks.filter((art) => {
      if (!isRoot && (!art.folderId || !folderBranchIds.has(art.folderId))) {
        return false;
      }
      if (categoryFilter === 'All' && art.category === 'Poses') {
        return false;
      }
      if (categoryFilter !== 'All' && art.category !== categoryFilter) {
        return false;
      }
      const lvl = getArtworkLevel(art);
      if (!isLevelVisible(lvl)) {
        return false;
      }
      if (q) {
        const ch = getCharacter(art.characterId)?.name || '';
        const fran = getFranchise(art.franchiseId)?.name || '';
        const att = getAttire(art.attireId)?.name || '';
        const pr = getPreset(art.matchedPresetId)?.title || '';
        const searchable = `${art.fileName} ${art.category} ${ch} ${fran} ${att} ${pr} ${art.tags.join(' ')}`.toLowerCase();
        if (!searchable.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (state.preferences.presetPriorityEnabled) {
        const rankA = getPreset(a.matchedPresetId)?.priorityRank ?? 9999;
        const rankB = getPreset(b.matchedPresetId)?.priorityRank ?? 9999;
        if (rankA !== rankB) return rankA - rankB;
      }
      if (sortBy === 'name') return a.fileName.localeCompare(b.fileName);
      if (sortBy === 'category') return a.category.localeCompare(b.category);
      if (sortBy === 'level') {
        const la = getArtworkLevel(a) ?? 9999;
        const lb = getArtworkLevel(b) ?? 9999;
        return la - lb;
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });

    return list;
  }, [
    categoryFilter,
    currentFolderId,
    folderBranchIds,
    getArtworkLevel,
    getAttire,
    getCharacter,
    getFranchise,
    getPreset,
    globalSearch,
    isLevelVisible,
    sortBy,
    state.artworks,
    state.preferences.presetPriorityEnabled,
  ]);

  const inspectedAsset = useMemo(
    () =>
      state.artworks.find((a) => a.id === focusedAssetId) ||
      filteredAssets[0] ||
      null,
    [filteredAssets, focusedAssetId, state.artworks]
  );

  const toggleSelectAsset = (id: string, multi: boolean) => {
    setFocusedAssetId(id);
    if (multi) {
      setSelectedAssetIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    } else {
      setSelectedAssetIds([id]);
    }
  };

  const activeTargets = selectedAssetIds.length
    ? selectedAssetIds
    : inspectedAsset
    ? [inspectedAsset.id]
    : [];

  const handleExportAction = async () => {
    if (selectedAssetIds.length > 0) {
      const subset = state.artworks.filter((a) => selectedAssetIds.includes(a.id));
      const payload = {
        app: 'Neon Atelier PRO',
        kind: 'selected-assets-export',
        exportedAt: new Date().toISOString(),
        assets: subset.map((a) => ({
          id: a.id,
          fileName: a.fileName,
          category: a.category,
          character: getCharacter(a.characterId)?.name || null,
          franchise: getFranchise(a.franchiseId)?.name || null,
          preset: getPreset(a.matchedPresetId)?.title || null,
          level: getArtworkLevel(a),
          fourBlocks: a.fourBlocks,
          sourceMetadata: a.sourceMetadata,
        })),
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `neon-atelier-selected-${subset.length}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported ${subset.length} selected asset(s)`);
    } else {
      await exportStandardAssetLibrary();
    }
  };

  const openEditMetadata = (asset: ArtworkAsset) => {
    setEditMetaAsset(asset);
    setMetaDraft({
      fileName: asset.fileName,
      category: asset.category,
      characterId: asset.characterId || '',
      attireId: asset.attireId || '',
      tagsText: asset.tags.join(', '),
      manualLevel:
        asset.manualLevel !== null
          ? String(asset.manualLevel)
          : getArtworkLevel(asset) !== null
          ? String(getArtworkLevel(asset))
          : '',
      isLevelOverridden: asset.isLevelOverridden,
      matchedPresetId: asset.matchedPresetId || '',
    });
  };

  const openAssignAttireModal = (asset: ArtworkAsset) => {
    const defaultCharId = asset.characterId || state.characters[0]?.id || '';
    const charAttires = findCharacterAttires(defaultCharId, state.attires);
    setAttireModalAsset(asset);
    setAttireDraft({
      characterId: defaultCharId,
      mode: charAttires.length > 0 || asset.attireId ? 'existing' : 'new',
      attireId: asset.attireId || '',
      newName: '',
      newTags: '',
      isOriginal: false,
      startIdx: null,
      endIdx: null,
    });
  };

  const sortedPresetsByRank = useMemo(
    () => [...state.presets].sort((a, b) => a.priorityRank - b.priorityRank),
    [state.presets]
  );

  const movePresetRank = (presetId: string, dir: -1 | 1) => {
    const ids = sortedPresetsByRank.map((p) => p.id);
    const idx = ids.indexOf(presetId);
    if (idx < 0) return;
    const swapIdx = idx + dir;
    if (swapIdx < 0 || swapIdx >= ids.length) return;
    const next = [...ids];
    [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
    updatePresetPriorityOrder(next);
  };

  return (
    <div className="flex flex-col">
      {/* Asset Manager Action Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#3a4145] bg-[#202426] px-5 py-2.5">
        <button
          type="button"
          onClick={() => setStudioRoute('import')}
          className="inline-flex items-center gap-1.5 rounded border border-[#c56d40] bg-[#a95630] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#bc6238]"
        >
          <Plus className="h-3.5 w-3.5" />
          Import
        </button>
        <button
          type="button"
          onClick={() => setNewFolderModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-[11px] text-[#d8ddde] hover:bg-[#343b3f]"
        >
          <FolderPlus className="h-3.5 w-3.5" />
          New Folder
        </button>
        <button
          type="button"
          onClick={handleExportAction}
          className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-[11px] text-[#d8ddde] hover:bg-[#343b3f]"
        >
          <Download className="h-3.5 w-3.5" />
          Export
        </button>

        <span className="mx-1 h-5 border-l border-[#42494d]" />

        <button
          type="button"
          disabled={!inspectedAsset}
          onClick={() => {
            if (inspectedAsset) {
              setRenameTarget({
                kind: 'asset',
                id: inspectedAsset.id,
                name: inspectedAsset.fileName,
              });
            }
          }}
          className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-[11px] text-[#d8ddde] hover:bg-[#343b3f] disabled:opacity-40"
        >
          <Edit3 className="h-3.5 w-3.5" />
          Rename
        </button>
        <button
          type="button"
          disabled={activeTargets.length === 0}
          onClick={() => {
            setMoveTargetFolderId(currentFolderId);
            setMoveModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-[11px] text-[#d8ddde] hover:bg-[#343b3f] disabled:opacity-40"
        >
          <MoveRight className="h-3.5 w-3.5" />
          Move
        </button>
        <button
          type="button"
          disabled={activeTargets.length === 0}
          onClick={() => setDeleteConfirmOpen(true)}
          className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-[11px] text-[#d8ddde] hover:border-red-500/60 hover:text-red-300 disabled:opacity-40"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Delete
        </button>
        <button
          type="button"
          disabled={activeTargets.length === 0}
          onClick={() => {
            const firstTarget =
              state.artworks.find((a) => a.id === activeTargets[0]) || null;
            setBulkDraft({
              applyCategory: false,
              category: firstTarget?.category || 'Character Artwork',
              applyCharacter: false,
              characterId: firstTarget?.characterId || '',
              applyMatchedPreset: false,
              matchedPresetId: firstTarget?.matchedPresetId || '',
              applyLevel: false,
              isLevelOverridden: true,
              manualLevel: String(
                (firstTarget ? getArtworkLevel(firstTarget) : null) ?? 5
              ),
              applyTags: false,
              addTagsText: '',
              applyPresetLevel: false,
              presetLevel: String(
                (firstTarget ? getArtworkLevel(firstTarget) : null) ?? 5
              ),
              applyPresetQuality: false,
              presetQuality: firstTarget?.fourBlocks.quality || '',
              applyPresetBpe: false,
              presetBpe: firstTarget?.fourBlocks.bpe || '',
              applyPresetBgLighting: false,
              presetBgLighting: firstTarget?.fourBlocks.bgLighting || '',
            });
            setBulkEditOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-[11px] text-[#d8ddde] hover:border-[#d47745] hover:bg-[#343b3f] disabled:opacity-40"
        >
          <Edit3 className="h-3.5 w-3.5 text-[#d47745]" />
          Bulk Edit ({activeTargets.length})
        </button>

        <button
          type="button"
          disabled={!inspectedAsset}
          onClick={() => inspectedAsset && setFocalPickerAsset(inspectedAsset)}
          className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-[11px] text-[#f1d3bf] hover:border-[#e58a42] hover:bg-[#343b3f] disabled:opacity-40"
        >
          <Crosshair className="h-3.5 w-3.5 text-[#e58a42]" />
          Adjust Focus
        </button>
        <button
          type="button"
          disabled={!inspectedAsset?.characterId}
          title={
            inspectedAsset?.characterId
              ? 'Change this character’s face thumbnail using another image of the same character'
              : 'Assign a Character to this asset first'
          }
          onClick={() =>
            inspectedAsset?.characterId &&
            setFaceThumbnailTarget({
              characterId: inspectedAsset.characterId,
              artworkId: inspectedAsset.id,
            })
          }
          className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-[11px] text-[#f1d3bf] hover:border-[#e58a42] hover:bg-[#343b3f] disabled:opacity-40"
        >
          <UserCheck className="h-3.5 w-3.5 text-[#e58a42]" />
          Face Thumbnail
        </button>

        <span className="mx-1 h-5 border-l border-[#42494d]" />

        <button
          type="button"
          disabled={!canUndo}
          onClick={undoLastAction}
          title={undoLabel ? `Undo ${undoLabel}` : 'Nothing to undo'}
          className="inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-[11px] text-[#aab2b5] hover:bg-[#2a3033] disabled:opacity-35"
        >
          <Undo2 className="h-3.5 w-3.5" />
          Undo
        </button>

        <div className="relative">
          <button
            type="button"
            disabled={!inspectedAsset}
            onClick={() => setMoreMenuOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-[11px] text-[#aab2b5] hover:bg-[#2a3033] disabled:opacity-35"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
            More
          </button>
          {moreMenuOpen && inspectedAsset && (
            <div
              onMouseLeave={() => setMoreMenuOpen(false)}
              className="absolute left-0 top-full z-30 mt-1 w-52 rounded-md border border-[#485055] bg-[#1b1e20] py-1 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setFourBlockAssetId(inspectedAsset.id);
                }}
                className="block w-full px-3 py-2 text-left text-xs text-[#e7e9e8] hover:bg-[#2a3033]"
              >
                Open 4-Block Prompt Editor
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setFocalPickerAsset(inspectedAsset);
                }}
                className="block w-full px-3 py-2 text-left text-xs text-[#e7e9e8] hover:bg-[#2a3033]"
              >
                Adjust Face / Attire Focus
              </button>
              <button
                type="button"
                disabled={!inspectedAsset.characterId}
                onClick={() => {
                  setMoreMenuOpen(false);
                  if (inspectedAsset.characterId) {
                    setFaceThumbnailTarget({
                      characterId: inspectedAsset.characterId,
                      artworkId: inspectedAsset.id,
                    });
                  }
                }}
                className="block w-full px-3 py-2 text-left text-xs text-[#e7e9e8] hover:bg-[#2a3033] disabled:opacity-40"
              >
                Change Face Thumbnail…
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  openAssignAttireModal(inspectedAsset);
                }}
                className="block w-full px-3 py-2 text-left text-xs text-[#e7e9e8] hover:bg-[#2a3033]"
              >
                Assign / Correct Attire
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  openEditMetadata(inspectedAsset);
                }}
                className="block w-full px-3 py-2 text-left text-xs text-[#e7e9e8] hover:bg-[#2a3033]"
              >
                Edit Metadata
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  togglePin(inspectedAsset.id);
                }}
                className="block w-full px-3 py-2 text-left text-xs text-[#e7e9e8] hover:bg-[#2a3033]"
              >
                {state.pinned.includes(inspectedAsset.id) ? 'Unpin Asset' : 'Pin Asset'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  toggleFavorite(inspectedAsset.id);
                }}
                className="block w-full px-3 py-2 text-left text-xs text-[#e7e9e8] hover:bg-[#2a3033]"
              >
                {state.favorites.includes(inspectedAsset.id)
                  ? 'Remove from Favorites'
                  : 'Add to Favorites'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Workspace */}
      <div className="px-5 py-4 pb-14">
        {/* Path Breadcrumbs */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <nav aria-label="Folder breadcrumbs" className="flex flex-wrap items-center gap-1 font-mono-tabular text-[11px] text-[#9da7aa]">
            {breadcrumbs.map((folder, idx) => (
              <React.Fragment key={folder.id}>
                {idx > 0 && <ChevronRight className="h-3 w-3 text-[#697276]" />}
                <button
                  type="button"
                  onClick={() => setCurrentFolderId(folder.id)}
                  className={`rounded px-1.5 py-0.5 hover:bg-[#2a3033] ${
                    idx === breadcrumbs.length - 1
                      ? 'font-semibold text-[#e3e6e5]'
                      : 'text-[#9da7aa]'
                  }`}
                >
                  {folder.name.toUpperCase()}
                </button>
              </React.Fragment>
            ))}
          </nav>
          <span className="font-mono-tabular text-[10px] text-[#929b9f]">
            {state.artworks.length} TOTAL CANONICAL ASSETS
          </span>
        </div>

        {/* Heading + View Switcher */}
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#e7e9e8]">Asset Manager</h1>
            <p className="mt-1 text-xs text-[#929b9f]">
              Manage, inspect, and organize canonical creative resources across folders and views.
            </p>
          </div>
          <div className="flex overflow-hidden rounded border border-[#3a4145]">
            {(
              [
                ['grid', 'Grid'],
                ['list', 'List'],
                ['details', 'Details'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => updatePreferences({ assetViewMode: mode })}
                className={`border-r border-[#3a4145] px-3 py-1.5 text-[11px] last:border-r-0 ${
                  state.preferences.assetViewMode === mode
                    ? 'bg-[#59402f] font-medium text-[#f5d7c1]'
                    : 'bg-[#222729] text-[#9ba4a7] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Folders Strip inside Current Location */}
        {childFolders.length > 0 && (
          <div className="mb-4">
            <div className="mb-2 font-mono-tabular text-[10px] uppercase tracking-wider text-[#818b90]">
              FOLDERS ({childFolders.length})
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {childFolders.map((fld) => (
                <div
                  key={fld.id}
                  className="group flex items-center justify-between gap-1 rounded-md border border-[#394145] bg-[#202527] px-2.5 py-2 hover:border-[#d47745]"
                >
                  <button
                    type="button"
                    onClick={() => setCurrentFolderId(fld.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <FolderIcon className="h-4 w-4 shrink-0 text-[#d9c09a]" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-[#e7e9e8]">
                        {fld.name}
                      </div>
                      <div className="font-mono-tabular text-[9px] text-[#899397]">
                        {countAssetsInBranch(fld.id)} items
                      </div>
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      title="Rename folder"
                      onClick={() =>
                        setRenameTarget({ kind: 'folder', id: fld.id, name: fld.name })
                      }
                      className="rounded p-1 text-[#929b9f] hover:text-white"
                    >
                      <Edit3 className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="Delete folder"
                      onClick={() => setDeleteFolderTargetId(fld.id)}
                      className="rounded p-1 text-[#929b9f] hover:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Layout: Assets Area + Right Inspector */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_290px]">
          <div className="min-w-0">
            {/* Filter & Sort Controls */}
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'All' | AssetCategory)}
                className="na-select rounded border border-[#41494d] bg-[#242a2d] px-3 py-1.5 text-xs text-[#cbd1d2]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c === 'All' ? 'All categories' : c}
                  </option>
                ))}
              </select>

              <select
                aria-label="Sort assets"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'recent' | 'name' | 'category' | 'level')
                }
                className="na-select rounded border border-[#41494d] bg-[#242a2d] px-3 py-1.5 text-xs text-[#cbd1d2]"
              >
                <option value="recent">Recently modified</option>
                <option value="name">Name A–Z</option>
                <option value="category">Category</option>
                <option value="level">Level (Low to High)</option>
              </select>

              {/* Level Visibility Popover (1-20 toggles + badge toggle) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setLevelMenuOpen((o) => !o)}
                  className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs ${
                    state.preferences.hiddenLevels.length > 0 || state.preferences.showLevelBadges
                      ? 'border-[#d47745] bg-[#34302c] text-[#f1d3bf]'
                      : 'border-[#485055] bg-[#2a3033] text-[#d8ddde]'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Level Visibility
                  {state.preferences.hiddenLevels.length > 0 &&
                    ` (${20 - state.preferences.hiddenLevels.length}/20)`}
                </button>
                {levelMenuOpen && (
                  <div className="absolute left-0 top-full z-30 mt-1 w-72 rounded-md border border-[#485055] bg-[#1b1e20] p-3 shadow-2xl">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#d9c09a]">
                        LEVELS 1–20 VISIBILITY
                      </span>
                      <button
                        type="button"
                        onClick={() => updatePreferences({ hiddenLevels: [] })}
                        className="text-[10px] text-[#d47745] hover:underline"
                      >
                        Show All
                      </button>
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {Array.from({ length: 20 }, (_, i) => i + 1).map((lvl) => {
                        const visible = !state.preferences.hiddenLevels.includes(lvl);
                        return (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => toggleHiddenLevel(lvl)}
                            className={`rounded border py-1 font-mono-tabular text-[10px] ${
                              visible
                                ? 'border-[#59402f] bg-[#34302c] text-[#f1d3bf]'
                                : 'border-[#343d40] bg-[#141719] text-[#697276] line-through'
                            }`}
                          >
                            {lvl}
                          </button>
                        );
                      })}
                    </div>
                    <label className="mt-3 flex cursor-pointer items-center gap-2 border-t border-[#343d40] pt-2.5 text-xs text-[#e7e9e8]">
                      <input
                        type="checkbox"
                        checked={state.preferences.showLevelBadges}
                        onChange={(e) =>
                          updatePreferences({ showLevelBadges: e.target.checked })
                        }
                        className="accent-[#d47745]"
                      />
                      Show Level badges on cards
                    </label>
                  </div>
                )}
              </div>

              {/* Preset Priority + Rank Editor */}
              <button
                type="button"
                onClick={() =>
                  updatePreferences({
                    presetPriorityEnabled: !state.preferences.presetPriorityEnabled,
                  })
                }
                className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs ${
                  state.preferences.presetPriorityEnabled
                    ? 'border-[#d47745] bg-[#34302c] text-[#f1d3bf]'
                    : 'border-[#485055] bg-[#2a3033] text-[#d8ddde]'
                }`}
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                Preset Priority: {state.preferences.presetPriorityEnabled ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                onClick={() => setPriorityModalOpen(true)}
                className="rounded border border-[#485055] bg-transparent px-2.5 py-1.5 text-[11px] text-[#929b9f] hover:text-white"
              >
                Edit Ranks
              </button>

              <span className="ml-auto font-mono-tabular text-[10px] text-[#899397]">
                {filteredAssets.length} ITEMS · {selectedAssetIds.length} SELECTED
              </span>
            </div>

            {/* Empty State */}
            {filteredAssets.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#4a5357] p-12 text-center text-xs text-[#929b9f]">
                No assets match the current folder, search, or Level visibility filters.
              </div>
            ) : hideImagesActive && state.preferences.assetViewMode === 'grid' ? (
              <div
                data-testid="assets-images-hidden-notice"
                className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#4a5357] bg-[#1b1e20] p-10 text-center"
              >
                <EyeOff className="h-6 w-6 text-[#e58a42]" />
                <p className="mt-2 text-sm font-medium text-[#e7e9e8]">
                  Image cards hidden ({filteredAssets.length} item(s) preserved)
                </p>
                <p className="mt-1 max-w-md text-xs text-[#929b9f]">
                  Hide Images mode is active across Studio. All folders, tags, and artwork remain
                  intact — toggle Hide Images off or press your shortcut to restore cards.
                </p>
              </div>
            ) : state.preferences.assetViewMode === 'grid' ? (
              /* GRID VIEW */
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {filteredAssets.map((asset) => {
                  const isSelected = selectedAssetIds.includes(asset.id);
                  const isFocused = inspectedAsset?.id === asset.id;
                  const level = getArtworkLevel(asset);
                  const isFav = state.favorites.includes(asset.id);
                  const isPin = state.pinned.includes(asset.id);

                  return (
                    <div
                      key={asset.id}
                      onClick={(e) => toggleSelectAsset(asset.id, e.ctrlKey || e.metaKey)}
                      className={`group cursor-pointer rounded-md border p-2 transition-colors ${
                        isSelected || isFocused
                          ? 'border-[#d47745] bg-[#302923]'
                          : 'border-[#394145] bg-[#222729] hover:border-[#556168]'
                      }`}
                    >
                      <div className="relative aspect-[3/4] overflow-hidden rounded bg-[#15181a]">
                        <AssetImage
                          src={asset.imageUrl}
                          alt={asset.fileName}
                          category={asset.category}
                          faceFocus={asset.faceFocus}
                          attireFocus={asset.attireFocus}
                        />
                        <input
                          type="checkbox"
                          checked={isSelected}
                          aria-label={`Select ${asset.fileName}`}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => toggleSelectAsset(asset.id, true)}
                          className="absolute left-2 top-2 h-3.5 w-3.5 accent-[#d47745]"
                        />
                        {state.preferences.showLevelBadges && level !== null && (
                          <span className="absolute bottom-2 right-2 rounded bg-[#141719]/90 px-1.5 py-0.5 font-mono-tabular text-[9px] text-[#d9c09a]">
                            LVL {String(level).padStart(2, '0')}
                          </span>
                        )}
                        {asset.matchStatus === 'ambiguous' && (
                          <span className="absolute bottom-2 left-2 rounded bg-amber-900/90 px-1.5 py-0.5 font-mono-tabular text-[9px] text-amber-200">
                            AMBIGUOUS BPE
                          </span>
                        )}
                      </div>
                      <div className="mt-2 truncate text-xs font-medium text-[#e7e9e8]">
                        {asset.fileName}
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono-tabular text-[9px] text-[#899397]">
                        <span className="truncate">{asset.category}</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              togglePin(asset.id);
                            }}
                            title="Pin"
                            className={isPin ? 'text-[#d47745]' : 'hover:text-white'}
                          >
                            <Pin className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavorite(asset.id);
                            }}
                            title="Favorite"
                            className={isFav ? 'text-[#d58b9c]' : 'hover:text-white'}
                          >
                            <Heart className={`h-3 w-3 ${isFav ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : state.preferences.assetViewMode === 'list' ? (
              /* LIST VIEW */
              <div className="overflow-hidden rounded-md border border-[#3a4145]">
                <div
                  className={`grid items-center gap-2 border-b border-[#343b3f] bg-[#292f32] px-3 py-2 font-mono-tabular text-[10px] uppercase text-[#8e999d] ${
                    hideImagesActive
                      ? 'grid-cols-[28px_1fr_130px_90px_70px]'
                      : 'grid-cols-[28px_36px_1fr_130px_90px_70px]'
                  }`}
                >
                  <span />
                  {!hideImagesActive && <span />}
                  <span>Name</span>
                  <span>Category</span>
                  <span>Character</span>
                  <span>Level</span>
                </div>
                {filteredAssets.map((asset) => {
                  const isSelected = selectedAssetIds.includes(asset.id);
                  const ch = getCharacter(asset.characterId);
                  const lvl = getArtworkLevel(asset);
                  return (
                    <div
                      key={asset.id}
                      onClick={(e) => toggleSelectAsset(asset.id, e.ctrlKey || e.metaKey)}
                      className={`grid cursor-pointer items-center gap-2 border-b border-[#343b3f] px-3 py-2 text-xs last:border-b-0 ${
                        hideImagesActive
                          ? 'grid-cols-[28px_1fr_130px_90px_70px]'
                          : 'grid-cols-[28px_36px_1fr_130px_90px_70px]'
                      } ${
                        isSelected ? 'bg-[#302923]' : 'bg-[#202527] hover:bg-[#262c2f]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleSelectAsset(asset.id, true)}
                        className="accent-[#d47745]"
                      />
                      {!hideImagesActive && (
                        <div className="h-8 w-8 overflow-hidden rounded bg-[#141719]">
                          <AssetImage
                            src={asset.imageUrl}
                            alt={asset.fileName}
                            category={asset.category}
                            faceFocus={asset.faceFocus}
                            attireFocus={asset.attireFocus}
                          />
                        </div>
                      )}
                      <span className="truncate font-medium text-[#e7e9e8]">{asset.fileName}</span>
                      <span className="truncate text-[#b9c1c3]">{asset.category}</span>
                      <span className="truncate text-[#929b9f]">{ch?.name || '—'}</span>
                      <span className="font-mono-tabular text-[#d9c09a]">
                        {lvl !== null ? String(lvl).padStart(2, '0') : '—'}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* DETAILS TABLE VIEW */
              <div className="overflow-x-auto rounded-md border border-[#3a4145]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#343b3f] bg-[#292f32] font-mono-tabular text-[10px] uppercase text-[#8e999d]">
                      <th className="p-2.5">Name</th>
                      <th className="p-2.5">Category</th>
                      <th className="p-2.5">Character</th>
                      <th className="p-2.5">Attire</th>
                      <th className="p-2.5">Franchise</th>
                      <th className="p-2.5">Full Preset</th>
                      <th className="p-2.5">Level</th>
                      <th className="p-2.5">Dimensions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAssets.map((asset) => {
                      const isSelected = selectedAssetIds.includes(asset.id);
                      const ch = getCharacter(asset.characterId);
                      const att = getAttire(asset.attireId);
                      const fran = getFranchise(asset.franchiseId);
                      const pr = getPreset(asset.matchedPresetId);
                      const lvl = getArtworkLevel(asset);
                      return (
                        <tr
                          key={asset.id}
                          onClick={(e) => toggleSelectAsset(asset.id, e.ctrlKey || e.metaKey)}
                          className={`cursor-pointer border-b border-[#343b3f] last:border-b-0 ${
                            isSelected ? 'bg-[#302923]' : 'bg-[#202527] hover:bg-[#262c2f]'
                          }`}
                        >
                          <td className="p-2.5 font-medium text-[#e7e9e8]">{asset.fileName}</td>
                          <td className="p-2.5 text-[#b9c1c3]">{asset.category}</td>
                          <td className="p-2.5 text-[#b9c1c3]">{ch?.name || '—'}</td>
                          <td className="p-2.5 text-[#e0b18e]">{att?.name || '—'}</td>
                          <td className="p-2.5 text-[#929b9f]">{fran?.name || '—'}</td>
                          <td className="p-2.5 text-[#d9c09a]">{pr?.title || 'Unmatched'}</td>
                          <td className="p-2.5 font-mono-tabular text-[#d9c09a]">
                            {lvl !== null ? String(lvl).padStart(2, '0') : '—'}
                          </td>
                          <td className="p-2.5 font-mono-tabular text-[#929b9f]">
                            {asset.width} × {asset.height}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right Contained Inspector */}
          <aside className="self-start rounded-md border border-[#3b4448] bg-[#202527]">
            <div className="flex items-center justify-between border-b border-[#3a4145] px-4 py-3 font-mono-tabular text-[10px] tracking-[0.1em] text-[#e7e9e8]">
              <span>INSPECTOR</span>
              {inspectedAsset && (
                <span className="text-[#929b9f]">{inspectedAsset.category.toUpperCase()}</span>
              )}
            </div>

            {!inspectedAsset ? (
              <div className="p-6 text-center text-xs text-[#929b9f]">
                Select an asset to inspect its preview, canonical links, and four-block prompt.
              </div>
            ) : (
              <div className="p-3.5">
                {/* Category-framed Inspector Preview (calibrated 2:3 portrait box) */}
                {!hideImagesActive ? (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setLightboxAssetId(inspectedAsset.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setLightboxAssetId(inspectedAsset.id);
                      }
                    }}
                    title="Click to inspect full-screen"
                    className="group relative mx-auto aspect-[2/3] w-full max-w-[236px] cursor-zoom-in overflow-hidden rounded border border-[#323a3e] bg-[#141719]"
                  >
                    <AssetImage
                      src={inspectedAsset.imageUrl}
                      alt={inspectedAsset.fileName}
                      category={inspectedAsset.category}
                      faceFocus={inspectedAsset.faceFocus}
                      attireFocus={inspectedAsset.attireFocus}
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLightboxAssetId(inspectedAsset.id);
                      }}
                      aria-label="Open full-screen preview"
                      className="absolute right-2 top-2 rounded bg-black/70 p-1.5 text-white opacity-0 transition-opacity group-hover:opacity-100"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="rounded border border-dashed border-[#3a4145] bg-[#141719] px-3 py-4 text-center text-[11px] text-[#899397]">
                    Preview hidden while Hide Images is active.
                  </div>
                )}

                {/* Gate "Where is the face?" strictly to low auto-detect confidence */}
                {inspectedAsset.faceFocusConfidence === 'low' ? (
                  <div className="mt-3 rounded border border-[#e58a42]/60 bg-[#322419] p-2.5 text-[11px] text-[#f5d5bb]">
                    <div className="font-medium text-[#f9dec7]">
                      Where is the face? ({inspectedAsset.width} × {inspectedAsset.height})
                    </div>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-[#d9b89c]">
                      Low auto-detection confidence on this composition. Click to position Face and Attire focus.
                    </p>
                    <button
                      type="button"
                      onClick={() => setFocalPickerAsset(inspectedAsset)}
                      className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#e58a42] bg-[#a95630] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-[#e58a42] hover:text-[#141214]"
                    >
                      <Crosshair className="h-3.5 w-3.5" />
                      Set Face &amp; Attire Focus
                    </button>
                  </div>
                ) : (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFocalPickerAsset(inspectedAsset)}
                      className="inline-flex items-center justify-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-2 py-1.5 text-[11px] text-[#d8ddde] hover:border-[#e58a42] hover:text-white"
                    >
                      <Crosshair className="h-3.5 w-3.5 text-[#e58a42]" />
                      Adjust Focus
                    </button>
                    <button
                      type="button"
                      disabled={!inspectedAsset.characterId}
                      title={
                        inspectedAsset.characterId
                          ? 'Choose another image of this character for its face thumbnail'
                          : 'Assign a Character first'
                      }
                      onClick={() =>
                        inspectedAsset.characterId &&
                        setFaceThumbnailTarget({
                          characterId: inspectedAsset.characterId,
                          artworkId: inspectedAsset.id,
                        })
                      }
                      className="inline-flex items-center justify-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-2 py-1.5 text-[11px] text-[#d8ddde] hover:border-[#e58a42] hover:text-white disabled:opacity-40"
                    >
                      <UserCheck className="h-3.5 w-3.5 text-[#e58a42]" />
                      Face Thumbnail
                    </button>
                  </div>
                )}

                <h2 className="mt-3 truncate text-sm font-semibold text-[#e7e9e8]">
                  {inspectedAsset.fileName}
                </h2>
                <div className="mt-0.5 font-mono-tabular text-[10px] text-[#929b9f]">
                  {inspectedAsset.mimeType} · {(inspectedAsset.fileSize / 1024).toFixed(1)} KB ·{' '}
                  {inspectedAsset.width} × {inspectedAsset.height}
                </div>

                <div className="mt-3 space-y-1.5 text-[11px]">
                  <div className="flex justify-between border-t border-[#343d40] pt-2">
                    <span className="text-[#899397]">Category</span>
                    <span className="font-medium text-[#e7e9e8]">{inspectedAsset.category}</span>
                  </div>
                  <div className="flex justify-between border-t border-[#343d40] pt-2">
                    <span className="text-[#899397]">Character</span>
                    <span className="font-medium text-[#e7e9e8]">
                      {getCharacter(inspectedAsset.characterId)?.name || '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-[#343d40] pt-2">
                    <span className="text-[#899397]">Attire</span>
                    <div className="flex min-w-0 items-center gap-2">
                      {(() => {
                        const att = getAttire(inspectedAsset.attireId);
                        return att ? (
                          <span
                            className="truncate font-medium text-[#e0b18e]"
                            title={att.name}
                          >
                            {att.name}
                            {att.isOriginal ? ' (ORIG)' : ''}
                          </span>
                        ) : (
                          <span className="text-[#929b9f]">Unassigned</span>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => openAssignAttireModal(inspectedAsset)}
                        className="shrink-0 rounded border border-[#485055] bg-[#2a3033] px-1.5 py-0.5 text-[10px] font-medium text-[#f1d3bf] hover:border-[#d47745] hover:text-white"
                      >
                        {inspectedAsset.attireId ? 'Change' : 'Assign'}
                      </button>
                    </div>
                  </div>
                  <div className="flex justify-between border-t border-[#343d40] pt-2">
                    <span className="text-[#899397]">Franchise</span>
                    <span className="font-medium text-[#e7e9e8]">
                      {getFranchise(inspectedAsset.franchiseId)?.name || '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-[#343d40] pt-2">
                    <span className="shrink-0 text-[#899397]">Full Preset</span>
                    <select
                      aria-label="Manual Full Preset match"
                      value={inspectedAsset.matchedPresetId || ''}
                      onChange={(e) =>
                        updateAssetMetadata(inspectedAsset.id, {
                          matchedPresetId: e.target.value || null,
                        })
                      }
                      className="na-select min-w-0 max-w-[164px] rounded border border-[#485055] bg-[#171c1e] px-2 py-0.5 text-[11px] font-medium text-[#d9c09a]"
                    >
                      <option value="">
                        {inspectedAsset.matchStatus === 'ambiguous'
                          ? 'Ambiguous match'
                          : 'Unmatched'}
                      </option>
                      {state.presets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title} (LVL {p.level})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex justify-between border-t border-[#343d40] pt-2">
                    <span className="text-[#899397]">Level</span>
                    <span className="font-mono-tabular font-medium text-[#e7e9e8]">
                      {getArtworkLevel(inspectedAsset) !== null
                        ? `${String(getArtworkLevel(inspectedAsset)).padStart(2, '0')} / 20`
                        : '—'}
                    </span>
                  </div>
                </div>

                {/* Ambiguous BPE Match Resolution */}
                {inspectedAsset.matchStatus === 'ambiguous' &&
                  inspectedAsset.ambiguousPresetIds.length > 1 && (
                    <div className="mt-3 rounded border border-amber-500/60 bg-amber-950/35 p-2.5 text-[11px] text-amber-200">
                      <div>Ambiguous BPE match. Confirm intended Full Preset:</div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {inspectedAsset.ambiguousPresetIds.map((pid) => {
                          const p = getPreset(pid);
                          if (!p) return null;
                          return (
                            <button
                              key={pid}
                              type="button"
                              onClick={() => resolveAmbiguousPresetMatch(inspectedAsset.id, pid)}
                              className="rounded border border-amber-400/60 bg-amber-900/50 px-2 py-0.5 text-[10px] hover:bg-amber-800"
                            >
                              {p.title}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {/* Tags */}
                {inspectedAsset.tags.length > 0 && (
                  <div className="mt-3 border-t border-[#343d40] pt-2.5">
                    <div className="font-mono-tabular text-[9px] tracking-wider text-[#818b90]">
                      TAGS
                    </div>
                    <div className="mt-1 text-[11px] text-[#e0b18e]">
                      {inspectedAsset.tags.join(' · ')}
                    </div>
                  </div>
                )}

                {/* Original Source Prompt Read-Only Preview */}
                <div className="mt-3 border-t border-[#343d40] pt-2.5">
                  <div className="font-mono-tabular text-[9px] tracking-wider text-[#818b90]">
                    ORIGINAL SOURCE PROMPT
                  </div>
                  <p className="mt-1 line-clamp-3 font-mono-tabular text-[10px] leading-relaxed text-[#929b9f]">
                    {inspectedAsset.sourceMetadata.positivePrompt ||
                      'Original prompt preserved when present.'}
                  </p>
                </div>

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setFourBlockAssetId(inspectedAsset.id)}
                    className="flex-1 rounded border border-[#485055] bg-[#2a3033] py-2 text-[11px] font-medium text-[#d8ddde] hover:bg-[#343b3f]"
                  >
                    Open asset
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditMetadata(inspectedAsset)}
                    className="flex-1 rounded border border-[#c56d40] bg-[#a95630] py-2 text-[11px] font-medium text-white hover:bg-[#bc6238]"
                  >
                    Edit metadata
                  </button>
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>

      {/* Modals */}
      <FourBlockEditorModal
        asset={
          fourBlockAssetId
            ? state.artworks.find((a) => a.id === fourBlockAssetId) || null
            : null
        }
        onClose={() => setFourBlockAssetId(null)}
      />

      <FocalPointPickerModal
        open={Boolean(focalPickerAsset)}
        imageUrl={focalPickerAsset?.imageUrl || ''}
        title={focalPickerAsset?.fileName || ''}
        width={focalPickerAsset?.width}
        height={focalPickerAsset?.height}
        initialMode={focalPickerAsset?.category === 'Attire' ? 'attire' : 'face'}
        initialFaceFocus={focalPickerAsset?.faceFocus}
        initialAttireFocus={focalPickerAsset?.attireFocus}
        faceConfidence={focalPickerAsset?.faceFocusConfidence}
        onSave={({ faceFocus, attireFocus }) => {
          if (focalPickerAsset) {
            updateAssetFocalPoints(focalPickerAsset.id, {
              faceFocus,
              attireFocus,
              faceFocusConfidence: 'high',
            });
          }
          setFocalPickerAsset(null);
        }}
        onClose={() => setFocalPickerAsset(null)}
      />

      <FaceThumbnailModal
        open={Boolean(faceThumbnailTarget)}
        character={getCharacter(faceThumbnailTarget?.characterId || null)}
        franchise={
          faceThumbnailTarget
            ? getFranchise(
                getCharacter(faceThumbnailTarget.characterId)?.franchiseId || null
              )
            : null
        }
        initialArtworkId={faceThumbnailTarget?.artworkId || null}
        allAssets={state.artworks}
        getAttire={getAttire}
        getPreset={getPreset}
        onApply={(artworkId) => {
          if (faceThumbnailTarget) {
            setCharacterCoverArtwork(faceThumbnailTarget.characterId, artworkId);
          }
        }}
        onClose={() => setFaceThumbnailTarget(null)}
      />

      <FullscreenLightbox
        open={Boolean(lightboxAssetId)}
        items={
          filteredAssets.length > 0
            ? filteredAssets.map((item) => ({
                id: item.id,
                imageUrl: item.imageUrl,
                title: item.fileName,
                subtitle: `${getCharacter(item.characterId)?.name || item.category}${
                  getPreset(item.matchedPresetId)?.title
                    ? ` · ${getPreset(item.matchedPresetId)?.title}`
                    : ''
                }`,
              }))
            : inspectedAsset
            ? [
                {
                  id: inspectedAsset.id,
                  imageUrl: inspectedAsset.imageUrl,
                  title: inspectedAsset.fileName,
                  subtitle: inspectedAsset.category,
                },
              ]
            : []
        }
        initialIndex={Math.max(
          0,
          filteredAssets.findIndex((a) => a.id === lightboxAssetId)
        )}
        onClose={() => setLightboxAssetId(null)}
      />

      {/* New Folder Modal */}
      <ConfirmModal
        open={newFolderModalOpen}
        title="Create New Folder"
        description={`Create a persistent folder inside "${breadcrumbs[breadcrumbs.length - 1]?.name || 'Neon Library'}".`}
        confirmLabel="Create Folder"
        inputLabel="Folder Name"
        inputPlaceholder="e.g. Tournament Arc"
        onConfirm={(name) => {
          setNewFolderModalOpen(false);
          if (!name) return;
          const res = createFolder(name, currentFolderId);
          if (!res.ok && res.error) showToast(res.error);
        }}
        onCancel={() => setNewFolderModalOpen(false)}
      />

      {/* Rename Asset or Folder Modal */}
      <ConfirmModal
        open={Boolean(renameTarget)}
        title={`Rename ${renameTarget?.kind === 'folder' ? 'Folder' : 'Asset'}`}
        description="Renaming updates only the display label; canonical IDs, Character ownership, and Favorites stay intact."
        confirmLabel="Save Name"
        inputLabel="New Name"
        inputDefaultValue={renameTarget?.name || ''}
        onConfirm={(val) => {
          if (!renameTarget || !val) {
            setRenameTarget(null);
            return;
          }
          const res =
            renameTarget.kind === 'folder'
              ? renameFolder(renameTarget.id, val)
              : renameAsset(renameTarget.id, val);
          if (!res.ok && res.error) showToast(res.error);
          setRenameTarget(null);
        }}
        onCancel={() => setRenameTarget(null)}
      />

      {/* Delete Assets Confirmation */}
      <ConfirmModal
        open={deleteConfirmOpen}
        title={`Delete ${activeTargets.length} Asset(s)?`}
        description="This removes the selected asset record(s) from the library and cleans up Favorites, Pins, and Collection references. Character and Attire definitions remain preserved."
        confirmLabel="Delete Permanently"
        danger
        onConfirm={() => {
          deleteAssets(activeTargets);
          setSelectedAssetIds([]);
          setDeleteConfirmOpen(false);
        }}
        onCancel={() => setDeleteConfirmOpen(false)}
      />

      {/* Delete Folder Confirmation */}
      <ConfirmModal
        open={Boolean(deleteFolderTargetId)}
        title="Delete Folder?"
        description="Deleting this folder removes only the folder container. Any assets inside will be safely moved up to the parent folder with all Character and Franchise links intact."
        confirmLabel="Delete Folder"
        danger
        onConfirm={() => {
          if (deleteFolderTargetId) {
            const res = deleteFolder(deleteFolderTargetId);
            if (!res.ok && res.error) showToast(res.error);
          }
          setDeleteFolderTargetId(null);
        }}
        onCancel={() => setDeleteFolderTargetId(null)}
      />

      {/* Move Assets Modal */}
      {moveModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoveModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-xl border border-[#3b4448] bg-[#202527] p-5 text-[#e7e9e8] shadow-2xl">
            <h3 className="text-base font-semibold">Move {activeTargets.length} Asset(s)</h3>
            <p className="mt-1 text-xs text-[#929b9f]">
              Choose destination folder. Moving never detaches an Artwork from its owning Character
              or Franchise.
            </p>
            <select
              value={moveTargetFolderId}
              onChange={(e) => setMoveTargetFolderId(e.target.value)}
              className="na-select mt-4 w-full rounded border border-[#4a5459] bg-[#171c1e] px-3 py-2 text-xs text-[#e7e9e8]"
            >
              {state.folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMoveModalOpen(false)}
                className="rounded border border-[#485055] bg-[#2a3033] px-4 py-1.5 text-xs text-[#d8ddde]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  moveAssetsToFolder(activeTargets, moveTargetFolderId);
                  setMoveModalOpen(false);
                }}
                className="rounded border border-[#c56d40] bg-[#a95630] px-4 py-1.5 text-xs font-medium text-white"
              >
                Move Here
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Metadata Modal (does NOT edit original source prompt) */}
      {editMetaAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditMetaAsset(null);
          }}
        >
          <div className="w-full max-w-md rounded-xl border border-[#3b4448] bg-[#202527] p-5 text-[#e7e9e8] shadow-2xl">
            <h3 className="text-base font-semibold">Edit Asset Metadata</h3>
            <p className="mt-1 text-xs text-[#929b9f]">
              Original embedded source prompt remains preserved. Use "Open asset" to edit the
              four working prompt blocks.
            </p>

            <div className="mt-4 max-h-[65vh] space-y-3 overflow-y-auto pr-1">
              <div>
                <label className="block font-mono-tabular text-[10px] text-[#d9c09a]">
                  DISPLAY TITLE / FILENAME
                </label>
                <input
                  type="text"
                  value={metaDraft.fileName}
                  onChange={(e) => setMetaDraft((d) => ({ ...d, fileName: e.target.value }))}
                  className="mt-1 w-full rounded border border-[#41494d] bg-[#171c1e] px-3 py-2 text-xs text-[#e7e9e8]"
                />
              </div>

              <div>
                <label className="block font-mono-tabular text-[10px] text-[#d9c09a]">
                  CATEGORY
                </label>
                <select
                  value={metaDraft.category}
                  onChange={(e) =>
                    setMetaDraft((d) => ({ ...d, category: e.target.value as AssetCategory }))
                  }
                  className="na-select mt-1 w-full rounded border border-[#4a5459] bg-[#171c1e] px-3 py-2 text-xs text-[#e7e9e8]"
                >
                  {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="block font-mono-tabular text-[10px] text-[#d9c09a]">
                    CHARACTER
                  </label>
                  <select
                    value={metaDraft.characterId}
                    onChange={(e) =>
                      setMetaDraft((d) => ({
                        ...d,
                        characterId: e.target.value,
                        attireId: '',
                      }))
                    }
                    className="na-select mt-1 w-full rounded border border-[#4a5459] bg-[#171c1e] px-3 py-2 text-xs text-[#e7e9e8]"
                  >
                    <option value="">Unassigned</option>
                    {state.characters.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-mono-tabular text-[10px] text-[#d9c09a]">
                    ATTIRE
                  </label>
                  <select
                    value={metaDraft.attireId}
                    onChange={(e) =>
                      setMetaDraft((d) => ({ ...d, attireId: e.target.value }))
                    }
                    disabled={!metaDraft.characterId}
                    className="na-select mt-1 w-full rounded border border-[#4a5459] bg-[#171c1e] px-3 py-2 text-xs text-[#e7e9e8] disabled:opacity-50"
                  >
                    <option value="">Unassigned</option>
                    {findCharacterAttires(metaDraft.characterId || null, state.attires).map(
                      (att) => (
                        <option key={att.id} value={att.id}>
                          {att.name}
                          {att.isOriginal ? ' (ORIGINAL)' : ''}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-mono-tabular text-[10px] text-[#d9c09a]">
                  FULL PRESET ASSOCIATION
                </label>
                <select
                  value={metaDraft.matchedPresetId}
                  onChange={(e) =>
                    setMetaDraft((d) => ({ ...d, matchedPresetId: e.target.value }))
                  }
                  className="na-select mt-1 w-full rounded border border-[#4a5459] bg-[#171c1e] px-3 py-2 text-xs text-[#e7e9e8]"
                >
                  <option value="">Unmatched</option>
                  {state.presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} (LVL {p.level})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-[#e7e9e8]">
                  <input
                    type="checkbox"
                    checked={metaDraft.isLevelOverridden}
                    onChange={(e) =>
                      setMetaDraft((d) => ({ ...d, isLevelOverridden: e.target.checked }))
                    }
                    className="accent-[#d47745]"
                  />
                  Override matched Full Preset Level manually (1–20)
                </label>
                {metaDraft.isLevelOverridden && (
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={metaDraft.manualLevel}
                    onChange={(e) =>
                      setMetaDraft((d) => ({ ...d, manualLevel: e.target.value }))
                    }
                    className="mt-1.5 w-full rounded border border-[#41494d] bg-[#171c1e] px-3 py-1.5 text-xs text-[#e7e9e8]"
                  />
                )}
              </div>

              <div>
                <label className="block font-mono-tabular text-[10px] text-[#d9c09a]">
                  TAGS (COMMA-SEPARATED)
                </label>
                <input
                  type="text"
                  value={metaDraft.tagsText}
                  onChange={(e) => setMetaDraft((d) => ({ ...d, tagsText: e.target.value }))}
                  className="mt-1 w-full rounded border border-[#41494d] bg-[#171c1e] px-3 py-2 text-xs text-[#e7e9e8]"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditMetaAsset(null)}
                className="rounded border border-[#485055] bg-[#2a3033] px-4 py-1.5 text-xs text-[#d8ddde]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const lvlNum = metaDraft.manualLevel
                    ? Math.min(20, Math.max(1, Number(metaDraft.manualLevel) || 1))
                    : null;
                  updateAssetMetadata(editMetaAsset.id, {
                    fileName: metaDraft.fileName.trim() || editMetaAsset.fileName,
                    category: metaDraft.category,
                    tags: metaDraft.tagsText
                      .split(',')
                      .map((t) => t.trim())
                      .filter(Boolean),
                    isLevelOverridden: metaDraft.isLevelOverridden,
                    manualLevel: metaDraft.isLevelOverridden ? lvlNum : null,
                    matchedPresetId: metaDraft.matchedPresetId || null,
                  });
                  if (
                    metaDraft.characterId !== (editMetaAsset.characterId || '') ||
                    metaDraft.attireId !== (editMetaAsset.attireId || '')
                  ) {
                    assignAssetAttire(editMetaAsset.id, {
                      characterId: metaDraft.characterId || null,
                      attireId: metaDraft.attireId || null,
                    });
                  }
                  setEditMetaAsset(null);
                }}
                className="rounded border border-[#c56d40] bg-[#a95630] px-4 py-1.5 text-xs font-medium text-white"
              >
                Save Metadata
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assign or Correct Attire Modal */}
      {attireModalAsset && (() => {
        const availableAttires = findCharacterAttires(
          attireDraft.characterId || null,
          state.attires
        );
        const rawBlockText =
          attireModalAsset.fourBlocks.characterAttire ||
          attireModalAsset.sourceMetadata.positivePrompt ||
          '';
        const tokens = splitPromptTags(rawBlockText);

        const handleModalTokenClick = (idx: number) => {
          let nextStart = attireDraft.startIdx;
          if (
            nextStart === null ||
            (attireDraft.startIdx !== null && attireDraft.endIdx !== null)
          ) {
            setAttireDraft((d) => ({
              ...d,
              startIdx: idx,
              endIdx: null,
            }));
            return;
          }
          const split = separateAttireByBoundaries(tokens, nextStart, idx);
          if (!split) return;
          const tagString = split.attireTags.join(', ');
          setAttireDraft((d) => ({
            ...d,
            startIdx: split.startIndex,
            endIdx: split.endIndex,
            newTags: tagString,
            newName: d.newName || split.attireTags.slice(0, 2).join(' '),
          }));
        };

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="assign-attire-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setAttireModalAsset(null);
            }}
          >
            <div className="w-full max-w-lg rounded-xl border border-[#3b4448] bg-[#202527] p-5 text-[#e7e9e8] shadow-2xl">
              <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#d47745]">
                ATTIRE ORGANIZATION
              </div>
              <h3 id="assign-attire-title" className="mt-0.5 text-base font-semibold">
                Assign or Correct Attire — {attireModalAsset.fileName}
              </h3>
              <p className="mt-1 text-xs text-[#929b9f]">
                Link an existing Character-owned Attire or create a new one without re-importing the
                image. Original embedded source metadata remains untouched.
              </p>

              <div className="mt-4 max-h-[65vh] space-y-3 overflow-y-auto pr-1">
                <div>
                  <label
                    htmlFor="modal-assign-character"
                    className="block font-mono-tabular text-[10px] text-[#d9c09a]"
                  >
                    OWNING CHARACTER
                  </label>
                  <select
                    id="modal-assign-character"
                    value={attireDraft.characterId}
                    onChange={(e) => {
                      const nextCharId = e.target.value;
                      const nextAtts = findCharacterAttires(nextCharId || null, state.attires);
                      setAttireDraft((d) => ({
                        ...d,
                        characterId: nextCharId,
                        attireId: '',
                        mode: nextAtts.length > 0 ? 'existing' : 'new',
                      }));
                    }}
                    className="na-select mt-1 w-full rounded border border-[#4a5459] bg-[#171c1e] px-3 py-2 text-xs text-[#e7e9e8]"
                  >
                    <option value="">Unassigned</option>
                    {state.characters.map((ch) => {
                      const fran = getFranchise(ch.franchiseId);
                      return (
                        <option key={ch.id} value={ch.id}>
                          {ch.name}
                          {fran ? ` (${fran.name})` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Mode Switch */}
                <div className="flex overflow-hidden rounded border border-[#3a4145]">
                  <button
                    type="button"
                    onClick={() => setAttireDraft((d) => ({ ...d, mode: 'existing' }))}
                    className={`flex-1 border-r border-[#3a4145] py-1.5 text-xs ${
                      attireDraft.mode === 'existing'
                        ? 'bg-[#59402f] font-medium text-[#f5d7c1]'
                        : 'bg-[#171c1e] text-[#9ba4a7] hover:text-white'
                    }`}
                  >
                    Select Existing ({availableAttires.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAttireDraft((d) => ({ ...d, mode: 'new' }))}
                    className={`flex-1 py-1.5 text-xs ${
                      attireDraft.mode === 'new'
                        ? 'bg-[#59402f] font-medium text-[#f5d7c1]'
                        : 'bg-[#171c1e] text-[#9ba4a7] hover:text-white'
                    }`}
                  >
                    Create New Attire
                  </button>
                </div>

                {attireDraft.mode === 'existing' ? (
                  <div>
                    <label
                      htmlFor="modal-select-existing-attire"
                      className="block font-mono-tabular text-[10px] text-[#d9c09a]"
                    >
                      ATTIRE RECORD
                    </label>
                    <select
                      id="modal-select-existing-attire"
                      value={attireDraft.attireId}
                      onChange={(e) =>
                        setAttireDraft((d) => ({ ...d, attireId: e.target.value }))
                      }
                      disabled={!attireDraft.characterId}
                      className="na-select mt-1 w-full rounded border border-[#4a5459] bg-[#171c1e] px-3 py-2 text-xs text-[#e7e9e8] disabled:opacity-50"
                    >
                      <option value="">None / Clear Attire</option>
                      {availableAttires.map((att) => (
                        <option key={att.id} value={att.id}>
                          {att.name}
                          {att.isOriginal ? ' (ORIGINAL)' : ''}
                        </option>
                      ))}
                    </select>
                    {attireDraft.attireId && (() => {
                      const picked = availableAttires.find((a) => a.id === attireDraft.attireId);
                      return picked?.attireTags ? (
                        <p className="mt-1.5 rounded border border-[#343d40] bg-[#171c1e] p-2 font-mono-tabular text-[10px] text-[#929b9f]">
                          {picked.attireTags}
                        </p>
                      ) : null;
                    })()}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="modal-new-attire-name"
                        className="block font-mono-tabular text-[10px] text-[#d9c09a]"
                      >
                        NEW ATTIRE NAME
                      </label>
                      <input
                        id="modal-new-attire-name"
                        type="text"
                        value={attireDraft.newName}
                        onChange={(e) =>
                          setAttireDraft((d) => ({ ...d, newName: e.target.value }))
                        }
                        placeholder="e.g. Battle Armor, Casual Hoodie"
                        className="mt-1 w-full rounded border border-[#41494d] bg-[#171c1e] px-3 py-2 text-xs text-[#e7e9e8]"
                      />
                    </div>

                    {tokens.length > 0 && (
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="font-mono-tabular text-[10px] text-[#929b9f]">
                            OPTIONAL: CLICK START &amp; END TAGS TO EXTRACT ATTIRE TAGS
                          </span>
                          {(attireDraft.startIdx !== null || attireDraft.endIdx !== null) && (
                            <button
                              type="button"
                              onClick={() =>
                                setAttireDraft((d) => ({
                                  ...d,
                                  startIdx: null,
                                  endIdx: null,
                                  newTags: '',
                                }))
                              }
                              className="text-[10px] text-[#d47745] hover:underline"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                        <div className="mt-1.5 flex max-h-28 flex-wrap gap-1 overflow-y-auto rounded border border-[#41494d] bg-[#171c1e] p-2">
                          {tokens.map((tag, idx) => {
                            const lo =
                              attireDraft.startIdx !== null && attireDraft.endIdx !== null
                                ? Math.min(attireDraft.startIdx, attireDraft.endIdx)
                                : attireDraft.startIdx;
                            const hi =
                              attireDraft.startIdx !== null && attireDraft.endIdx !== null
                                ? Math.max(attireDraft.startIdx, attireDraft.endIdx)
                                : attireDraft.startIdx;
                            const inRange =
                              lo !== null && hi !== null && idx >= lo && idx <= hi;
                            return (
                              <button
                                key={`${idx}-${tag}`}
                                type="button"
                                onClick={() => handleModalTokenClick(idx)}
                                className={`rounded border px-2 py-0.5 font-mono-tabular text-[10px] ${
                                  inRange
                                    ? 'border-[#bd7046] bg-[#493024] text-[#f3c7a8]'
                                    : 'border-[#4b5559] bg-[#292f32] text-[#d5dcdd]'
                                }`}
                              >
                                {tag}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="modal-new-attire-tags"
                        className="block font-mono-tabular text-[10px] text-[#d9c09a]"
                      >
                        ATTIRE TAGS (OPTIONAL)
                      </label>
                      <textarea
                        id="modal-new-attire-tags"
                        rows={2}
                        value={attireDraft.newTags}
                        onChange={(e) =>
                          setAttireDraft((d) => ({ ...d, newTags: e.target.value }))
                        }
                        placeholder="e.g. red ribbon, denim jacket, white shirt"
                        className="mt-1 w-full rounded border border-[#41494d] bg-[#171c1e] p-2 font-mono-tabular text-[11px] text-[#e7e9e8]"
                      />
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[#e7e9e8]">
                      <input
                        type="checkbox"
                        checked={attireDraft.isOriginal}
                        onChange={(e) =>
                          setAttireDraft((d) => ({ ...d, isOriginal: e.target.checked }))
                        }
                        className="accent-emerald-500"
                      />
                      <span>
                        Mark as <strong className="text-emerald-400">ORIGINAL</strong> Attire
                      </span>
                    </label>
                  </div>
                )}
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAttireModalAsset(null)}
                  className="rounded border border-[#485055] bg-[#2a3033] px-4 py-1.5 text-xs text-[#d8ddde]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res =
                      attireDraft.mode === 'new'
                        ? assignAssetAttire(attireModalAsset.id, {
                            characterId: attireDraft.characterId || null,
                            newAttire: {
                              name: attireDraft.newName,
                              attireTags: attireDraft.newTags,
                              isOriginal: attireDraft.isOriginal,
                            },
                          })
                        : assignAssetAttire(attireModalAsset.id, {
                            characterId: attireDraft.characterId || null,
                            attireId: attireDraft.attireId || null,
                          });
                    if (!res.ok) {
                      showToast(res.error || 'Could not assign Attire.');
                      return;
                    }
                    setAttireModalAsset(null);
                  }}
                  className="rounded border border-[#c56d40] bg-[#a95630] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#bc6238]"
                >
                  Save Attire
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Full Preset Priority Rank Editor Modal */}
      {priorityModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPriorityModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-xl border border-[#3b4448] bg-[#202527] p-5 text-[#e7e9e8] shadow-2xl">
            <h3 className="text-base font-semibold">Full Preset Priority Rank Editor</h3>
            <p className="mt-1 text-xs text-[#929b9f]">
              Higher-ranked presets appear first when Preset Priority sorting is enabled in Asset
              Manager and Velvet Browse.
            </p>
            <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
              {sortedPresetsByRank.map((preset, idx) => (
                <div
                  key={preset.id}
                  className="flex items-center justify-between gap-3 rounded border border-[#343d40] bg-[#171c1e] px-3 py-2"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-tabular text-xs text-[#d47745]">
                      #{String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="text-xs font-medium">{preset.title}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => movePresetRank(preset.id, -1)}
                      className="rounded border border-[#485055] bg-[#2a3033] px-2 py-0.5 text-[11px] disabled:opacity-35"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={idx === sortedPresetsByRank.length - 1}
                      onClick={() => movePresetRank(preset.id, 1)}
                      className="rounded border border-[#485055] bg-[#2a3033] px-2 py-0.5 text-[11px] disabled:opacity-35"
                    >
                      ↓
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setPriorityModalOpen(false)}
                className="inline-flex items-center gap-1 rounded border border-[#c56d40] bg-[#a95630] px-4 py-1.5 text-xs font-medium text-white"
              >
                <Check className="h-3.5 w-3.5" />
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Edit Assets / Full Presets Modal */}
      {bulkEditOpen && (() => {
        const selectedArts = state.artworks.filter((a) => activeTargets.includes(a.id));
        const hasFullPresets = selectedArts.some((a) => a.category === 'Full Preset');
        const hasAnyField =
          bulkDraft.applyCategory ||
          bulkDraft.applyCharacter ||
          bulkDraft.applyMatchedPreset ||
          bulkDraft.applyLevel ||
          bulkDraft.applyTags ||
          (hasFullPresets &&
            (bulkDraft.applyPresetLevel ||
              bulkDraft.applyPresetQuality ||
              bulkDraft.applyPresetBpe ||
              bulkDraft.applyPresetBgLighting));

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Bulk Edit Assets"
            onClick={(e) => {
              if (e.target === e.currentTarget) setBulkEditOpen(false);
            }}
          >
            <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-[#3b4448] bg-[#202527] p-5 text-[#e7e9e8] shadow-2xl">
              <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#d47745]">
                BULK EDIT ({selectedArts.length} ASSET{selectedArts.length === 1 ? '' : 'S'})
              </div>
              <h3 className="mt-1 text-base font-semibold">Edit Selected Assets</h3>
              <p className="mt-1 text-xs text-[#929b9f]">
                Enable only the fields you want to change. Unchecked fields preserve every selected
                asset&apos;s existing metadata.
              </p>

              <div className="mt-4 space-y-3">
                <div className="rounded border border-[#343d40] bg-[#171c1e] p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#d9c09a]">
                    <input
                      type="checkbox"
                      checked={bulkDraft.applyCategory}
                      onChange={(e) =>
                        setBulkDraft((d) => ({ ...d, applyCategory: e.target.checked }))
                      }
                      className="accent-[#d47745]"
                    />
                    Change Category
                  </label>
                  <select
                    disabled={!bulkDraft.applyCategory}
                    value={bulkDraft.category}
                    onChange={(e) =>
                      setBulkDraft((d) => ({
                        ...d,
                        category: e.target.value as AssetCategory,
                      }))
                    }
                    className="na-select mt-2 w-full rounded border border-[#41494d] bg-[#202527] px-3 py-1.5 text-xs text-[#e7e9e8] disabled:opacity-45"
                  >
                    {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="rounded border border-[#343d40] bg-[#171c1e] p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#d9c09a]">
                    <input
                      type="checkbox"
                      checked={bulkDraft.applyCharacter}
                      onChange={(e) =>
                        setBulkDraft((d) => ({ ...d, applyCharacter: e.target.checked }))
                      }
                      className="accent-[#d47745]"
                    />
                    Assign Character
                  </label>
                  <select
                    disabled={!bulkDraft.applyCharacter}
                    value={bulkDraft.characterId}
                    onChange={(e) =>
                      setBulkDraft((d) => ({ ...d, characterId: e.target.value }))
                    }
                    className="na-select mt-2 w-full rounded border border-[#41494d] bg-[#202527] px-3 py-1.5 text-xs text-[#e7e9e8] disabled:opacity-45"
                  >
                    <option value="">Unassigned</option>
                    {state.characters.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="rounded border border-[#343d40] bg-[#171c1e] p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#d9c09a]">
                    <input
                      type="checkbox"
                      checked={bulkDraft.applyMatchedPreset}
                      onChange={(e) =>
                        setBulkDraft((d) => ({ ...d, applyMatchedPreset: e.target.checked }))
                      }
                      className="accent-[#d47745]"
                    />
                    Assign Matched Full Preset
                  </label>
                  <select
                    disabled={!bulkDraft.applyMatchedPreset}
                    value={bulkDraft.matchedPresetId}
                    onChange={(e) =>
                      setBulkDraft((d) => ({ ...d, matchedPresetId: e.target.value }))
                    }
                    className="na-select mt-2 w-full rounded border border-[#41494d] bg-[#202527] px-3 py-1.5 text-xs text-[#e7e9e8] disabled:opacity-45"
                  >
                    <option value="">Unmatched</option>
                    {state.presets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} (LVL {String(p.level).padStart(2, '0')})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="rounded border border-[#343d40] bg-[#171c1e] p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#d9c09a]">
                    <input
                      type="checkbox"
                      checked={bulkDraft.applyLevel}
                      onChange={(e) =>
                        setBulkDraft((d) => ({ ...d, applyLevel: e.target.checked }))
                      }
                      className="accent-[#d47745]"
                    />
                    Set Manual Level Override (1–20)
                  </label>
                  <div className="mt-2 flex items-center gap-3">
                    <label className="flex items-center gap-1.5 text-xs text-[#cbd1d2]">
                      <input
                        type="checkbox"
                        disabled={!bulkDraft.applyLevel}
                        checked={bulkDraft.isLevelOverridden}
                        onChange={(e) =>
                          setBulkDraft((d) => ({ ...d, isLevelOverridden: e.target.checked }))
                        }
                        className="accent-[#d47745]"
                      />
                      Override Level
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      disabled={!bulkDraft.applyLevel || !bulkDraft.isLevelOverridden}
                      value={bulkDraft.manualLevel}
                      onChange={(e) =>
                        setBulkDraft((d) => ({ ...d, manualLevel: e.target.value }))
                      }
                      className="w-24 rounded border border-[#41494d] bg-[#202527] px-2.5 py-1 text-xs text-[#e7e9e8] disabled:opacity-45"
                    />
                  </div>
                </div>

                <div className="rounded border border-[#343d40] bg-[#171c1e] p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#d9c09a]">
                    <input
                      type="checkbox"
                      checked={bulkDraft.applyTags}
                      onChange={(e) =>
                        setBulkDraft((d) => ({ ...d, applyTags: e.target.checked }))
                      }
                      className="accent-[#d47745]"
                    />
                    Append Tags (comma-separated, preserves existing tags)
                  </label>
                  <input
                    type="text"
                    disabled={!bulkDraft.applyTags}
                    value={bulkDraft.addTagsText}
                    onChange={(e) =>
                      setBulkDraft((d) => ({ ...d, addTagsText: e.target.value }))
                    }
                    placeholder="e.g. dynamic, portrait, favorite"
                    className="mt-2 w-full rounded border border-[#41494d] bg-[#202527] px-3 py-1.5 text-xs text-[#e7e9e8] disabled:opacity-45"
                  />
                </div>

                {hasFullPresets && (
                  <div className="space-y-2 rounded border border-[#59402f] bg-[#231d19] p-3">
                    <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#f1a875]">
                      FULL PRESET RECORD FIELDS
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[#d9c09a]">
                      <input
                        type="checkbox"
                        checked={bulkDraft.applyPresetLevel}
                        onChange={(e) =>
                          setBulkDraft((d) => ({ ...d, applyPresetLevel: e.target.checked }))
                        }
                        className="accent-[#d47745]"
                      />
                      Update Linked Full Preset Level
                    </label>
                    {bulkDraft.applyPresetLevel && (
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={bulkDraft.presetLevel}
                        onChange={(e) =>
                          setBulkDraft((d) => ({ ...d, presetLevel: e.target.value }))
                        }
                        className="w-28 rounded border border-[#41494d] bg-[#171c1e] px-2.5 py-1 text-xs text-[#e7e9e8]"
                      />
                    )}
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[#d9c09a]">
                      <input
                        type="checkbox"
                        checked={bulkDraft.applyPresetQuality}
                        onChange={(e) =>
                          setBulkDraft((d) => ({ ...d, applyPresetQuality: e.target.checked }))
                        }
                        className="accent-[#d47745]"
                      />
                      Update Quality Block
                    </label>
                    {bulkDraft.applyPresetQuality && (
                      <textarea
                        rows={2}
                        value={bulkDraft.presetQuality}
                        onChange={(e) =>
                          setBulkDraft((d) => ({ ...d, presetQuality: e.target.value }))
                        }
                        className="w-full rounded border border-[#41494d] bg-[#171c1e] p-2 text-xs text-[#e7e9e8]"
                      />
                    )}
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[#d9c09a]">
                      <input
                        type="checkbox"
                        checked={bulkDraft.applyPresetBpe}
                        onChange={(e) =>
                          setBulkDraft((d) => ({ ...d, applyPresetBpe: e.target.checked }))
                        }
                        className="accent-[#d47745]"
                      />
                      Update BPE Block
                    </label>
                    {bulkDraft.applyPresetBpe && (
                      <textarea
                        rows={2}
                        value={bulkDraft.presetBpe}
                        onChange={(e) =>
                          setBulkDraft((d) => ({ ...d, presetBpe: e.target.value }))
                        }
                        className="w-full rounded border border-[#41494d] bg-[#171c1e] p-2 text-xs text-[#e7e9e8]"
                      />
                    )}
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-[#d9c09a]">
                      <input
                        type="checkbox"
                        checked={bulkDraft.applyPresetBgLighting}
                        onChange={(e) =>
                          setBulkDraft((d) => ({
                            ...d,
                            applyPresetBgLighting: e.target.checked,
                          }))
                        }
                        className="accent-[#d47745]"
                      />
                      Update BG + Lighting Block
                    </label>
                    {bulkDraft.applyPresetBgLighting && (
                      <textarea
                        rows={2}
                        value={bulkDraft.presetBgLighting}
                        onChange={(e) =>
                          setBulkDraft((d) => ({ ...d, presetBgLighting: e.target.value }))
                        }
                        className="w-full rounded border border-[#41494d] bg-[#171c1e] p-2 text-xs text-[#e7e9e8]"
                      />
                    )}
                  </div>
                )}
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBulkEditOpen(false)}
                  className="rounded border border-[#485055] bg-[#2a3033] px-4 py-1.5 text-xs text-[#d8ddde]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!hasAnyField}
                  onClick={() => {
                    bulkUpdateAssetsMetadata(activeTargets, {
                      ...(bulkDraft.applyCategory ? { category: bulkDraft.category } : {}),
                      ...(bulkDraft.applyCharacter
                        ? { characterId: bulkDraft.characterId || null }
                        : {}),
                      ...(bulkDraft.applyMatchedPreset
                        ? { matchedPresetId: bulkDraft.matchedPresetId || null }
                        : {}),
                      ...(bulkDraft.applyLevel
                        ? {
                            isLevelOverridden: bulkDraft.isLevelOverridden,
                            manualLevel: bulkDraft.isLevelOverridden
                              ? Number(bulkDraft.manualLevel) || 1
                              : null,
                          }
                        : {}),
                      ...(bulkDraft.applyTags
                        ? { addTags: splitPromptTags(bulkDraft.addTagsText) }
                        : {}),
                      ...(hasFullPresets &&
                      (bulkDraft.applyPresetLevel ||
                        bulkDraft.applyPresetQuality ||
                        bulkDraft.applyPresetBpe ||
                        bulkDraft.applyPresetBgLighting)
                        ? {
                            presetFields: {
                              ...(bulkDraft.applyPresetLevel
                                ? { level: Number(bulkDraft.presetLevel) || 1 }
                                : {}),
                              ...(bulkDraft.applyPresetQuality
                                ? { quality: bulkDraft.presetQuality }
                                : {}),
                              ...(bulkDraft.applyPresetBpe ? { bpe: bulkDraft.presetBpe } : {}),
                              ...(bulkDraft.applyPresetBgLighting
                                ? { bgLighting: bulkDraft.presetBgLighting }
                                : {}),
                            },
                          }
                        : {}),
                    });
                    setBulkEditOpen(false);
                  }}
                  className="rounded border border-[#c56d40] bg-[#a95630] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#bc6238] disabled:opacity-40"
                >
                  Apply Bulk Changes
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
