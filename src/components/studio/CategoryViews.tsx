import React, { useMemo, useState } from 'react';
import { Edit3, EyeOff, FolderPlus, Heart, Maximize2, Pin, Plus, Trash2 } from 'lucide-react';
import { ArtworkAsset, StudioRoute } from '../../types';
import { useAtelierStore } from '../../store/useAtelierStore';
import { formatPresetGroupTitle } from '../../utils/promptEngine';
import { AssetImage } from '../shared/AssetImage';
import { ConfirmModal } from '../shared/ConfirmModal';
import { FourBlockEditorModal } from '../shared/FourBlockEditorModal';
import { FullscreenLightbox, LightboxItem } from '../shared/FullscreenLightbox';

interface CategoryViewsProps {
  route: StudioRoute;
  globalSearch: string;
}

export function CategoryViews({ route, globalSearch }: CategoryViewsProps) {
  const {
    state,
    getFranchise,
    getCharacter,
    getPreset,
    getArtworkLevel,
    getCharacterCoverUrl,
    getCharacterCoverAsset,
    selectComposerCharacter,
    selectComposerPreset,
    updatePresetLevel,
    bulkUpdateFullPresets,
    toggleFavorite,
    togglePin,
    createCollection,
    renameCollection,
    deleteCollection,
    addFavoritesToCollection,
    toggleArtworkInCollection,
    setStudioRoute,
  } = useAtelierStore();

  const [inspectedAsset, setInspectedAsset] = useState<ArtworkAsset | null>(null);
  const [newColOpen, setNewColOpen] = useState(false);
  const [renameColTarget, setRenameColTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleteColId, setDeleteColId] = useState<string | null>(null);
  const [openColId, setOpenColId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ items: LightboxItem[]; index: number } | null>(null);
  const [selectedPresetIds, setSelectedPresetIds] = useState<string[]>([]);
  const [bulkPresetModalOpen, setBulkPresetModalOpen] = useState(false);
  const [bulkPresetForm, setBulkPresetForm] = useState({
    applyLevel: false,
    level: '5',
    applyGroup: false,
    groupKey: '',
    applyQuality: false,
    quality: '',
    applyBpe: false,
    bpe: '',
    applyBgLighting: false,
    bgLighting: '',
  });

  const q = globalSearch.trim().toLowerCase();
  const hideImagesActive = Boolean(state.preferences.hideImagesActive);

  // Compute filtered listAssets unconditionally before any early returns (Rules of Hooks)
  const listAssets = useMemo(() => {
    let items: ArtworkAsset[] = [];
    if (route === 'pinned') {
      items = state.artworks.filter((a) => state.pinned.includes(a.id));
    } else if (route === 'favorites') {
      items = state.artworks.filter((a) => state.favorites.includes(a.id));
    } else if (route === 'poses') {
      // Poses surfaces BPE/Full-Preset matched pose records across Characters & Franchises
      items = state.artworks.filter(
        (a) => a.category === 'Poses' || (a.matchedPresetId !== null && a.fourBlocks.bpe.trim())
      );
    } else if (route === 'bpe') {
      items = state.artworks.filter((a) => a.category === 'BPE' || a.fourBlocks.bpe.trim());
    } else if (route === 'backgrounds') {
      items = state.artworks.filter(
        (a) => a.category === 'BG + Lighting' || a.fourBlocks.bgLighting.trim()
      );
    }

    if (q) {
      items = items.filter((a) => {
        const ch = getCharacter(a.characterId)?.name || '';
        const pr = getPreset(a.matchedPresetId)?.title || '';
        return `${a.fileName} ${ch} ${pr} ${a.fourBlocks.bpe} ${a.fourBlocks.bgLighting}`
          .toLowerCase()
          .includes(q);
      });
    }
    return items;
  }, [getCharacter, getPreset, q, route, state.artworks, state.favorites, state.pinned]);

  // 1. Characters View
  if (route === 'characters') {
    const chars = state.characters.filter((c) => {
      const fran = getFranchise(c.franchiseId)?.name || '';
      return !q || `${c.name} ${fran} ${c.characterTags}`.toLowerCase().includes(q);
    });

    return (
      <div className="mx-auto max-w-[1440px] px-5 py-6 pb-14">
        <div className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#d47745]">
          LIBRARY / CHARACTERS ({chars.length})
        </div>
        <h1 className="mt-1 text-2xl font-semibold text-[#e7e9e8]">Characters</h1>
        <p className="mt-1 text-xs text-[#929b9f]">
          Canonical Character identities with Character-only tags, linked Attires, and Artwork.
        </p>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {chars.map((c) => {
            const fran = getFranchise(c.franchiseId);
            const attires = state.attires.filter((a) => a.characterId === c.id);
            const works = state.artworks.filter((a) => a.characterId === c.id);
            return (
              <div
                key={c.id}
                className="flex flex-col justify-between rounded-lg border border-[#3b4448] bg-[#202527] p-4"
              >
                <div className="flex gap-3.5">
                  {!hideImagesActive && (
                    <div className="group relative h-28 w-22 shrink-0 overflow-hidden rounded border border-[#3a4145] bg-[#141719]">
                      <AssetImage
                        src={getCharacterCoverUrl(c.id)}
                        alt={c.name}
                        framing="character"
                        faceFocus={getCharacterCoverAsset(c.id)?.faceFocus}
                      />
                      {getCharacterCoverUrl(c.id) && (
                        <button
                          type="button"
                          onClick={() => {
                            const coverItems: LightboxItem[] = chars
                              .map((chItem) => ({
                                id: chItem.id,
                                imageUrl: getCharacterCoverUrl(chItem.id),
                                title: chItem.name,
                                subtitle: getFranchise(chItem.franchiseId)?.name || 'Character',
                              }))
                              .filter((x) => Boolean(x.imageUrl));
                            const idx = coverItems.findIndex((x) => x.id === c.id);
                            if (coverItems.length) {
                              setLightbox({ items: coverItems, index: Math.max(0, idx) });
                            }
                          }}
                          aria-label={`Fullscreen view for ${c.name}`}
                          className="absolute right-1 top-1 rounded bg-black/70 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100"
                        >
                          <Maximize2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#d9c09a]">
                      {fran?.name || 'Unknown'}
                    </div>
                    <h2 className="mt-0.5 text-base font-semibold text-[#e7e9e8]">{c.name}</h2>
                    <div className="mt-1 font-mono-tabular text-[10px] text-[#929b9f]">
                      {works.length} artworks · {attires.length} attires
                    </div>
                    <p className="mt-2 line-clamp-2 font-mono-tabular text-[10px] text-[#b7c0c2]">
                      {c.characterTags}
                    </p>
                  </div>
                </div>

                {attires.length > 0 && (
                  <div className="mt-3 border-t border-[#343d40] pt-2.5">
                    <div className="font-mono-tabular text-[9px] text-[#818b90]">OWNED ATTIRES</div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {attires.map((att) => (
                        <span
                          key={att.id}
                          className="inline-flex items-center gap-1 rounded border border-[#3a4145] bg-[#171c1e] px-2 py-0.5 text-[10px] text-[#d8ddde]"
                        >
                          {att.name}
                          {att.isOriginal && (
                            <span className="rounded bg-emerald-700/80 px-1 font-mono-tabular text-[8px] font-semibold text-emerald-100">
                              ORIGINAL
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      selectComposerCharacter(c.id);
                      setStudioRoute('composer');
                    }}
                    className="flex-1 rounded border border-[#c56d40] bg-[#a95630] py-1.5 text-xs font-medium text-white hover:bg-[#bc6238]"
                  >
                    Use in Composer
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <FullscreenLightbox
          open={Boolean(lightbox)}
          items={lightbox?.items || []}
          initialIndex={lightbox?.index || 0}
          onClose={() => setLightbox(null)}
        />
      </div>
    );
  }

  // 2. Full Presets View (Grouped by normalized groupKey, Level 1..20 editable)
  if (route === 'presets') {
    const filtered = state.presets.filter(
      (p) => !q || `${p.title} ${p.bpe} ${p.bgLighting}`.toLowerCase().includes(q)
    );
    const groups = new Map<string, typeof filtered>();
    for (const p of filtered) {
      const list = groups.get(p.groupKey) || [];
      list.push(p);
      groups.set(p.groupKey, list);
    }

    const visiblePresetIds = filtered.map((p) => p.id);
    const activeSelectedPresetIds = selectedPresetIds.filter((id) =>
      visiblePresetIds.includes(id)
    );

    const openBulkPresetEditor = () => {
      const sample = state.presets.find((p) => activeSelectedPresetIds.includes(p.id));
      setBulkPresetForm({
        applyLevel: false,
        level: String(sample?.level ?? 5),
        applyGroup: false,
        groupKey: sample?.groupKey ?? '',
        applyQuality: false,
        quality: sample?.quality ?? '',
        applyBpe: false,
        bpe: sample?.bpe ?? '',
        applyBgLighting: false,
        bgLighting: sample?.bgLighting ?? '',
      });
      setBulkPresetModalOpen(true);
    };

    return (
      <div className="mx-auto max-w-[1440px] px-5 py-6 pb-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#d47745]">
              LIBRARY / FULL PRESETS ({filtered.length})
            </div>
            <h1 className="mt-1 text-2xl font-semibold text-[#e7e9e8]">Full Presets</h1>
            <p className="mt-1 text-xs text-[#929b9f]">
              Independent reusable Quality, BPE, and BG + Lighting records grouped by base title.
              Changing a preset Level updates all BPE-matched Character Artwork automatically.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setSelectedPresetIds(
                  activeSelectedPresetIds.length === visiblePresetIds.length ? [] : visiblePresetIds
                )
              }
              className="rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-xs text-[#d8ddde] hover:bg-[#343b3f]"
            >
              {activeSelectedPresetIds.length === visiblePresetIds.length && visiblePresetIds.length > 0
                ? 'Clear Selection'
                : 'Select All'}
            </button>
            <button
              type="button"
              disabled={activeSelectedPresetIds.length === 0}
              onClick={openBulkPresetEditor}
              className="inline-flex items-center gap-1.5 rounded border border-[#c56d40] bg-[#a95630] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#bc6238] disabled:opacity-40"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Bulk Edit ({activeSelectedPresetIds.length})
            </button>
          </div>
        </div>

        <div className="mt-5 space-y-6">
          {Array.from(groups.entries()).map(([groupKey, presets]) => (
            <div key={groupKey}>
              <div className="mb-2.5 flex items-center justify-between border-b border-[#343d40] pb-1.5">
                <h2 className="text-sm font-semibold text-[#d9c09a]">
                  Folder Group: {formatPresetGroupTitle(groupKey)}
                </h2>
                <span className="font-mono-tabular text-[10px] text-[#929b9f]">
                  {presets.length} PRESET(S)
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {presets.map((p) => {
                  const matchCount = state.artworks.filter(
                    (a) => a.matchedPresetId === p.id
                  ).length;
                  const isChecked = activeSelectedPresetIds.includes(p.id);
                  return (
                    <div
                      key={p.id}
                      className={`flex gap-3 rounded-lg border p-3.5 transition-colors ${
                        isChecked
                          ? 'border-[#d47745] bg-[#2c2520]'
                          : 'border-[#3b4448] bg-[#202527]'
                      }`}
                    >
                      {!hideImagesActive && (
                        <div className="group relative h-32 w-24 shrink-0 overflow-hidden rounded bg-[#141719]">
                          <AssetImage src={p.imageUrl} alt={p.title} framing="contain" />
                          {p.imageUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                const presetItems: LightboxItem[] = filtered
                                  .filter((item) => Boolean(item.imageUrl))
                                  .map((item) => ({
                                    id: item.id,
                                    imageUrl: item.imageUrl,
                                    title: item.title,
                                    subtitle: `Full Preset · LVL ${item.level}`,
                                  }));
                                const idx = presetItems.findIndex((item) => item.id === p.id);
                                if (presetItems.length) {
                                  setLightbox({ items: presetItems, index: Math.max(0, idx) });
                                }
                              }}
                              aria-label={`Fullscreen view for ${p.title}`}
                              className="absolute right-1 top-1 rounded bg-black/70 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100"
                            >
                              <Maximize2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <label className="flex min-w-0 cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              aria-label={`Select preset ${p.title}`}
                              checked={isChecked}
                              onChange={() =>
                                setSelectedPresetIds((prev) =>
                                  prev.includes(p.id)
                                    ? prev.filter((id) => id !== p.id)
                                    : [...prev, p.id]
                                )
                              }
                              className="h-3.5 w-3.5 shrink-0 accent-[#d47745]"
                            />
                            <h3 className="truncate text-sm font-semibold text-[#e7e9e8]">
                              {p.title}
                            </h3>
                          </label>
                          <span className="shrink-0 font-mono-tabular text-[10px] text-[#d47745]">
                            Rank #{p.priorityRank}
                          </span>
                        </div>
                        <div className="mt-1 font-mono-tabular text-[10px] text-[#929b9f]">
                          {matchCount} BPE-matched artwork(s)
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-[11px] text-[#b7c0c2]">
                          {p.bpe}
                        </p>

                        <div className="mt-2.5 flex items-center gap-2">
                          <label className="font-mono-tabular text-[10px] text-[#d9c09a]">
                            LVL:
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={p.level}
                            onChange={(e) =>
                              updatePresetLevel(p.id, Number(e.target.value) || 1)
                            }
                            className="w-16 rounded border border-[#41494d] bg-[#171c1e] px-2 py-1 font-mono-tabular text-xs text-[#e7e9e8]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              selectComposerPreset(p.id);
                              setStudioRoute('composer');
                            }}
                            className="ml-auto rounded border border-[#c56d40] bg-[#a95630] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#bc6238]"
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Bulk Edit Full Presets Modal */}
        {bulkPresetModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Bulk Edit Full Presets"
            onClick={(e) => {
              if (e.target === e.currentTarget) setBulkPresetModalOpen(false);
            }}
          >
            <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-[#3b4448] bg-[#202527] p-5 text-[#e7e9e8] shadow-2xl">
              <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#d47745]">
                BULK EDIT FULL PRESETS ({activeSelectedPresetIds.length} SELECTED)
              </div>
              <h3 className="mt-1 text-base font-semibold">Edit Selected Full Presets</h3>
              <p className="mt-1 text-xs text-[#929b9f]">
                Check only the fields you want to update. Unchecked fields remain unchanged for each
                selected preset.
              </p>

              <div className="mt-4 space-y-3">
                <div className="rounded border border-[#343d40] bg-[#171c1e] p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#d9c09a]">
                    <input
                      type="checkbox"
                      checked={bulkPresetForm.applyLevel}
                      onChange={(e) =>
                        setBulkPresetForm((f) => ({ ...f, applyLevel: e.target.checked }))
                      }
                      className="accent-[#d47745]"
                    />
                    Update Level (1–20)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    disabled={!bulkPresetForm.applyLevel}
                    value={bulkPresetForm.level}
                    onChange={(e) =>
                      setBulkPresetForm((f) => ({ ...f, level: e.target.value }))
                    }
                    className="mt-2 w-full rounded border border-[#41494d] bg-[#202527] px-3 py-1.5 text-xs text-[#e7e9e8] disabled:opacity-45"
                  />
                </div>

                <div className="rounded border border-[#343d40] bg-[#171c1e] p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#d9c09a]">
                    <input
                      type="checkbox"
                      checked={bulkPresetForm.applyGroup}
                      onChange={(e) =>
                        setBulkPresetForm((f) => ({ ...f, applyGroup: e.target.checked }))
                      }
                      className="accent-[#d47745]"
                    />
                    Update Folder Group Title
                  </label>
                  <input
                    type="text"
                    disabled={!bulkPresetForm.applyGroup}
                    value={bulkPresetForm.groupKey}
                    onChange={(e) =>
                      setBulkPresetForm((f) => ({ ...f, groupKey: e.target.value }))
                    }
                    placeholder="e.g. standing, dynamic action"
                    className="mt-2 w-full rounded border border-[#41494d] bg-[#202527] px-3 py-1.5 text-xs text-[#e7e9e8] disabled:opacity-45"
                  />
                </div>

                <div className="rounded border border-[#343d40] bg-[#171c1e] p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#d9c09a]">
                    <input
                      type="checkbox"
                      checked={bulkPresetForm.applyQuality}
                      onChange={(e) =>
                        setBulkPresetForm((f) => ({ ...f, applyQuality: e.target.checked }))
                      }
                      className="accent-[#d47745]"
                    />
                    Update Block 01 (Quality)
                  </label>
                  <textarea
                    rows={2}
                    disabled={!bulkPresetForm.applyQuality}
                    value={bulkPresetForm.quality}
                    onChange={(e) =>
                      setBulkPresetForm((f) => ({ ...f, quality: e.target.value }))
                    }
                    className="mt-2 w-full rounded border border-[#41494d] bg-[#202527] p-2 text-xs text-[#e7e9e8] disabled:opacity-45"
                  />
                </div>

                <div className="rounded border border-[#343d40] bg-[#171c1e] p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#d9c09a]">
                    <input
                      type="checkbox"
                      checked={bulkPresetForm.applyBpe}
                      onChange={(e) =>
                        setBulkPresetForm((f) => ({ ...f, applyBpe: e.target.checked }))
                      }
                      className="accent-[#d47745]"
                    />
                    Update Block 03 (Body + Pose + Expression)
                  </label>
                  <textarea
                    rows={2}
                    disabled={!bulkPresetForm.applyBpe}
                    value={bulkPresetForm.bpe}
                    onChange={(e) =>
                      setBulkPresetForm((f) => ({ ...f, bpe: e.target.value }))
                    }
                    className="mt-2 w-full rounded border border-[#41494d] bg-[#202527] p-2 text-xs text-[#e7e9e8] disabled:opacity-45"
                  />
                </div>

                <div className="rounded border border-[#343d40] bg-[#171c1e] p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#d9c09a]">
                    <input
                      type="checkbox"
                      checked={bulkPresetForm.applyBgLighting}
                      onChange={(e) =>
                        setBulkPresetForm((f) => ({ ...f, applyBgLighting: e.target.checked }))
                      }
                      className="accent-[#d47745]"
                    />
                    Update Block 04 (Background + Lighting)
                  </label>
                  <textarea
                    rows={2}
                    disabled={!bulkPresetForm.applyBgLighting}
                    value={bulkPresetForm.bgLighting}
                    onChange={(e) =>
                      setBulkPresetForm((f) => ({ ...f, bgLighting: e.target.value }))
                    }
                    className="mt-2 w-full rounded border border-[#41494d] bg-[#202527] p-2 text-xs text-[#e7e9e8] disabled:opacity-45"
                  />
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBulkPresetModalOpen(false)}
                  className="rounded border border-[#485055] bg-[#2a3033] px-4 py-1.5 text-xs text-[#d8ddde]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    !bulkPresetForm.applyLevel &&
                    !bulkPresetForm.applyGroup &&
                    !bulkPresetForm.applyQuality &&
                    !bulkPresetForm.applyBpe &&
                    !bulkPresetForm.applyBgLighting
                  }
                  onClick={() => {
                    bulkUpdateFullPresets(activeSelectedPresetIds, {
                      ...(bulkPresetForm.applyLevel
                        ? { level: Number(bulkPresetForm.level) || 1 }
                        : {}),
                      ...(bulkPresetForm.applyGroup
                        ? { groupKey: bulkPresetForm.groupKey }
                        : {}),
                      ...(bulkPresetForm.applyQuality
                        ? { quality: bulkPresetForm.quality }
                        : {}),
                      ...(bulkPresetForm.applyBpe ? { bpe: bulkPresetForm.bpe } : {}),
                      ...(bulkPresetForm.applyBgLighting
                        ? { bgLighting: bulkPresetForm.bgLighting }
                        : {}),
                    });
                    setBulkPresetModalOpen(false);
                  }}
                  className="rounded border border-[#c56d40] bg-[#a95630] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#bc6238] disabled:opacity-40"
                >
                  Apply Bulk Changes
                </button>
              </div>
            </div>
          </div>
        )}

        <FullscreenLightbox
          open={Boolean(lightbox)}
          items={lightbox?.items || []}
          initialIndex={lightbox?.index || 0}
          onClose={() => setLightbox(null)}
        />
      </div>
    );
  }

  // 3. Attires View (with clothing-focused crop and ORIGINAL badge)
  if (route === 'attires') {
    const attires = state.attires.filter((a) => {
      const ch = getCharacter(a.characterId)?.name || '';
      return !q || `${a.name} ${a.attireTags} ${ch}`.toLowerCase().includes(q);
    });

    return (
      <div className="mx-auto max-w-[1440px] px-5 py-6 pb-14">
        <div className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#d47745]">
          ASSET CATEGORIES / ATTIRES ({attires.length})
        </div>
        <h1 className="mt-1 text-2xl font-semibold text-[#e7e9e8]">Attires</h1>
        <p className="mt-1 text-xs text-[#929b9f]">
          Character-owned outfit records separated cleanly from Character identity.
        </p>

        {hideImagesActive ? (
          <div
            data-testid="category-images-hidden-notice"
            className="mt-5 flex flex-col items-center justify-center rounded-lg border border-dashed border-[#4a5357] bg-[#1b1e20] p-10 text-center"
          >
            <EyeOff className="h-6 w-6 text-[#e58a42]" />
            <p className="mt-2 text-sm font-medium text-[#e7e9e8]">
              Image cards hidden ({attires.length} attire record(s) preserved)
            </p>
            <p className="mt-1 text-xs text-[#929b9f]">
              Turn off Hide Images to restore all Attire cards in their exact original places.
            </p>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {attires.map((att) => {
              const ch = getCharacter(att.characterId);
              const linkedCount = state.artworks.filter((a) => a.attireId === att.id).length;
              const srcArt = att.sourceArtworkId
                ? state.artworks.find((a) => a.id === att.sourceArtworkId)
                : state.artworks.find((a) => a.attireId === att.id) || null;
              return (
                <div
                  key={att.id}
                  className="overflow-hidden rounded-lg border border-[#3b4448] bg-[#202527]"
                >
                  <div className="group relative aspect-[3/4] bg-[#141719]">
                    <AssetImage
                      src={srcArt?.imageUrl || (ch ? getCharacterCoverUrl(ch.id) : '')}
                      alt={att.name}
                      framing="attire"
                      attireFocus={
                        srcArt?.attireFocus || (ch ? getCharacterCoverAsset(ch.id)?.attireFocus : undefined)
                      }
                    />
                    {att.isOriginal && (
                      <span className="absolute left-2.5 top-2.5 rounded bg-emerald-700/90 px-2 py-0.5 font-mono-tabular text-[9px] font-semibold text-emerald-50">
                        ORIGINAL
                      </span>
                    )}
                    {(srcArt?.imageUrl || (ch ? getCharacterCoverUrl(ch.id) : '')) && (
                      <button
                        type="button"
                        onClick={() => {
                          const attItems: LightboxItem[] = attires
                            .map((aItem) => {
                              const charItem = getCharacter(aItem.characterId);
                              const artItem = aItem.sourceArtworkId
                                ? state.artworks.find((x) => x.id === aItem.sourceArtworkId)
                                : state.artworks.find((x) => x.attireId === aItem.id) || null;
                              const url = artItem?.imageUrl || (charItem ? getCharacterCoverUrl(charItem.id) : '');
                              return {
                                id: aItem.id,
                                imageUrl: url,
                                title: aItem.name,
                                subtitle: charItem?.name || 'Attire',
                              };
                            })
                            .filter((x) => Boolean(x.imageUrl));
                          const idx = attItems.findIndex((x) => x.id === att.id);
                          if (attItems.length) {
                            setLightbox({ items: attItems, index: Math.max(0, idx) });
                          }
                        }}
                        aria-label={`Fullscreen view for ${att.name}`}
                        className="absolute right-2 top-2 rounded bg-black/70 p-1.5 text-white opacity-0 transition-opacity group-hover:opacity-100"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="p-3.5">
                    <div className="flex items-center justify-between gap-2 font-mono-tabular text-[10px] text-[#d9c09a]">
                      <span className="truncate">{ch?.name || 'Unassigned Character'}</span>
                      <span className="shrink-0 text-[#929b9f]">{linkedCount} artwork(s)</span>
                    </div>
                    <h3 className="mt-0.5 text-sm font-semibold text-[#e7e9e8]">{att.name}</h3>
                    <p className="mt-1.5 line-clamp-2 font-mono-tabular text-[10px] text-[#929b9f]">
                      {att.attireTags || 'No separated attire tags yet'}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <FullscreenLightbox
          open={Boolean(lightbox)}
          items={lightbox?.items || []}
          initialIndex={lightbox?.index || 0}
          onClose={() => setLightbox(null)}
        />
      </div>
    );
  }

  // 4. Collections View
  if (route === 'collections') {
    const activeCol = state.collections.find((c) => c.id === openColId) || null;
    return (
      <div className="mx-auto max-w-[1440px] px-5 py-6 pb-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#d47745]">
              PERSONAL / COLLECTIONS ({state.collections.length})
            </div>
            <h1 className="mt-1 text-2xl font-semibold text-[#e7e9e8]">Collections</h1>
            <p className="mt-1 text-xs text-[#929b9f]">
              Named groups of canonical assets shared with Velvet Browse. Deleting a collection
              never deletes source artwork.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setNewColOpen(true)}
            className="inline-flex items-center gap-1.5 rounded border border-[#c56d40] bg-[#a95630] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#bc6238]"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            New Collection
          </button>
        </div>

        {activeCol ? (
          <div className="mt-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#3b4448] bg-[#202527] p-4">
              <div>
                <button
                  type="button"
                  onClick={() => setOpenColId(null)}
                  className="font-mono-tabular text-[11px] text-[#d47745] hover:underline"
                >
                  ← All Collections
                </button>
                <h2 className="mt-1 text-lg font-semibold text-[#e7e9e8]">{activeCol.name}</h2>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => addFavoritesToCollection(activeCol.id)}
                  className="inline-flex items-center gap-1 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-xs text-[#d8ddde]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Favorites ({state.favorites.length})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setRenameColTarget({ id: activeCol.id, name: activeCol.name })
                  }
                  className="rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-xs text-[#d8ddde]"
                >
                  Rename
                </button>
              </div>
            </div>

            {activeCol.artworkIds.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#4a5357] p-10 text-center text-xs text-[#929b9f]">
                This collection is empty. Use "Add Favorites" above or add works from Velvet Browse.
              </div>
            ) : hideImagesActive ? (
              <div
                data-testid="category-images-hidden-notice"
                className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#4a5357] bg-[#1b1e20] p-10 text-center"
              >
                <EyeOff className="h-6 w-6 text-[#e58a42]" />
                <p className="mt-2 text-sm font-medium text-[#e7e9e8]">
                  Image cards hidden ({activeCol.artworkIds.length} member item(s) preserved)
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {activeCol.artworkIds
                  .map((id) => state.artworks.find((a) => a.id === id))
                  .filter((a): a is ArtworkAsset => Boolean(a))
                  .map((art) => (
                    <div
                      key={art.id}
                      className="rounded-md border border-[#394145] bg-[#202527] p-2"
                    >
                      <div
                        onClick={() => setInspectedAsset(art)}
                        className="h-44 cursor-pointer overflow-hidden rounded bg-[#141719]"
                      >
                        <AssetImage src={art.imageUrl} alt={art.fileName} framing="contain" />
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-medium text-[#e7e9e8]">
                          {art.fileName}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleArtworkInCollection(activeCol.id, art.id)}
                          title="Remove from collection"
                          className="text-[11px] text-[#929b9f] hover:text-red-300"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        ) : state.collections.length === 0 ? (
          <div className="mt-6 rounded-lg border border-dashed border-[#4a5357] p-10 text-center text-xs text-[#929b9f]">
            No collections created yet.
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {state.collections.map((col) => (
              <div
                key={col.id}
                className="rounded-lg border border-[#3b4448] bg-[#202527] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-[#e7e9e8]">{col.name}</h3>
                    <div className="mt-0.5 font-mono-tabular text-[11px] text-[#929b9f]">
                      {col.artworkIds.length} member asset(s)
                    </div>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setOpenColId(col.id)}
                    className="rounded border border-[#c56d40] bg-[#a95630] px-3 py-1.5 text-xs font-medium text-white"
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    onClick={() => addFavoritesToCollection(col.id)}
                    className="rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-xs text-[#d8ddde]"
                  >
                    Add Favorites
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenameColTarget({ id: col.id, name: col.name })}
                    className="rounded border border-[#485055] bg-[#2a3033] p-1.5 text-[#d8ddde]"
                    title="Rename collection"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteColId(col.id)}
                    className="rounded border border-[#485055] bg-transparent p-1.5 text-[#929b9f] hover:text-red-400"
                    title="Delete collection"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <ConfirmModal
          open={newColOpen}
          title="New Collection"
          description="Create a named collection of artwork assets."
          confirmLabel="Create"
          inputLabel="Collection Name"
          inputPlaceholder="e.g. Tournament Portraits"
          onConfirm={(name) => {
            setNewColOpen(false);
            if (name) createCollection(name);
          }}
          onCancel={() => setNewColOpen(false)}
        />
        <ConfirmModal
          open={Boolean(renameColTarget)}
          title="Rename Collection"
          description="Update the display name for this collection."
          confirmLabel="Save Name"
          inputLabel="Collection Name"
          inputDefaultValue={renameColTarget?.name || ''}
          onConfirm={(name) => {
            if (renameColTarget && name) renameCollection(renameColTarget.id, name);
            setRenameColTarget(null);
          }}
          onCancel={() => setRenameColTarget(null)}
        />
        <ConfirmModal
          open={Boolean(deleteColId)}
          title="Delete Collection?"
          description="This removes only the collection container. All member artwork assets remain intact in your library."
          confirmLabel="Delete Collection"
          danger
          onConfirm={() => {
            if (deleteColId) deleteCollection(deleteColId);
            if (openColId === deleteColId) setOpenColId(null);
            setDeleteColId(null);
          }}
          onCancel={() => setDeleteColId(null)}
        />
        <FourBlockEditorModal
          asset={inspectedAsset}
          onClose={() => setInspectedAsset(null)}
        />
      </div>
    );
  }

  // 5. Canonical Filtered Views: Pinned, Favorites, Poses, BPE, BG + Lighting
  const titles: Record<string, { title: string; desc: string; framing: 'pose' | 'contain' }> = {
    pinned: {
      title: 'Pinned Assets',
      desc: 'Quick-access pinned records. Unpinning never deletes the canonical asset.',
      framing: 'contain',
    },
    favorites: {
      title: 'Favorites',
      desc: 'Synchronized across Foundry Studio, Desktop Velvet, and Mobile Velvet.',
      framing: 'contain',
    },
    poses: {
      title: 'Poses',
      desc: 'Cross-franchise pose view powered by BPE & Full Preset matching.',
      framing: 'pose',
    },
    bpe: {
      title: 'Body + Pose + Expression (BPE)',
      desc: 'Unified BPE prompt records across your canonical asset library.',
      framing: 'pose',
    },
    backgrounds: {
      title: 'BG + Lighting',
      desc: 'Combined Background and Lighting prompt blocks and assets.',
      framing: 'contain',
    },
  };

  const info = titles[route] || titles.pinned;

  return (
    <div className="mx-auto max-w-[1440px] px-5 py-6 pb-14">
      <div className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#d47745]">
        CANONICAL VIEW / {info.title.toUpperCase()} ({listAssets.length})
      </div>
      <h1 className="mt-1 text-2xl font-semibold text-[#e7e9e8]">{info.title}</h1>
      <p className="mt-1 text-xs text-[#929b9f]">{info.desc}</p>

      {listAssets.length === 0 ? (
        <div className="mt-6 rounded-lg border border-dashed border-[#4a5357] p-12 text-center text-xs text-[#929b9f]">
          No canonical assets match this view yet.
        </div>
      ) : hideImagesActive ? (
        <div
          data-testid="category-images-hidden-notice"
          className="mt-5 flex flex-col items-center justify-center rounded-lg border border-dashed border-[#4a5357] bg-[#1b1e20] p-12 text-center"
        >
          <EyeOff className="h-6 w-6 text-[#e58a42]" />
          <p className="mt-2 text-sm font-medium text-[#e7e9e8]">
            Image cards hidden ({listAssets.length} item(s) preserved)
          </p>
          <p className="mt-1 text-xs text-[#929b9f]">
            Hide Images mode is active across Studio. Toggle Hide Images off to restore all cards.
          </p>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {listAssets.map((art) => {
            const ch = getCharacter(art.characterId);
            const pr = getPreset(art.matchedPresetId);
            const lvl = getArtworkLevel(art);
            const isFav = state.favorites.includes(art.id);
            const isPin = state.pinned.includes(art.id);

            return (
              <div
                key={art.id}
                onClick={() => setInspectedAsset(art)}
                className="group cursor-pointer rounded-md border border-[#394145] bg-[#202527] p-2 hover:border-[#d47745]"
              >
                <div className="relative aspect-[3/4] overflow-hidden rounded bg-[#141719]">
                  <AssetImage
                    src={art.imageUrl}
                    alt={art.fileName}
                    framing={info.framing}
                    faceFocus={art.faceFocus}
                    attireFocus={art.attireFocus}
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const lbItems: LightboxItem[] = listAssets.map((item) => ({
                        id: item.id,
                        imageUrl: item.imageUrl,
                        title: item.fileName,
                        subtitle: `${getCharacter(item.characterId)?.name || item.category}${
                          getPreset(item.matchedPresetId)?.title
                            ? ` · ${getPreset(item.matchedPresetId)?.title}`
                            : ''
                        }`,
                      }));
                      const idx = listAssets.findIndex((x) => x.id === art.id);
                      setLightbox({ items: lbItems, index: Math.max(0, idx) });
                    }}
                    aria-label={`Fullscreen view for ${art.fileName}`}
                    className="absolute right-2 top-2 rounded bg-black/70 p-1.5 text-white opacity-0 transition-opacity group-hover:opacity-100"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                  {lvl !== null && (
                    <span className="absolute bottom-2 right-2 rounded bg-[#141719]/90 px-1.5 py-0.5 font-mono-tabular text-[9px] text-[#d9c09a]">
                      LVL {String(lvl).padStart(2, '0')}
                    </span>
                  )}
                </div>
                <div className="mt-2 truncate text-xs font-medium text-[#e7e9e8]">
                  {art.fileName}
                </div>
                <div className="mt-1 flex items-center justify-between font-mono-tabular text-[9px] text-[#929b9f]">
                  <span className="truncate">
                    {ch?.name || art.category} {pr ? `· ${pr.title}` : ''}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        togglePin(art.id);
                      }}
                      className={isPin ? 'text-[#d47745]' : 'hover:text-white'}
                    >
                      <Pin className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavorite(art.id);
                      }}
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
      )}

      <FourBlockEditorModal asset={inspectedAsset} onClose={() => setInspectedAsset(null)} />
      <FullscreenLightbox
        open={Boolean(lightbox)}
        items={lightbox?.items || []}
        initialIndex={lightbox?.index || 0}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}
