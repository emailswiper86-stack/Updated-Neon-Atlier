import React, { useEffect, useMemo, useState } from 'react';
import { Check, UserCheck, X } from 'lucide-react';
import { ArtworkAsset, Attire, Character, Franchise, FullPreset } from '../../types';
import { filterSameCharacterArtworks } from '../../utils/faceThumbnail';
import { AssetImage } from './AssetImage';

interface FaceThumbnailModalProps {
  open: boolean;
  character: Character | null;
  franchise?: Franchise | null;
  initialArtworkId?: string | null;
  allAssets: ArtworkAsset[];
  getAttire: (id: string | null) => Attire | null;
  getPreset: (id: string | null) => FullPreset | null;
  onApply: (artworkId: string) => void;
  onClose: () => void;
}

export function FaceThumbnailModal({
  open,
  character,
  franchise,
  initialArtworkId,
  allAssets,
  getAttire,
  getPreset,
  onApply,
  onClose,
}: FaceThumbnailModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedArtworkId, setSelectedArtworkId] = useState<string>('');

  // Strictly same-character images only (no cross-character candidates)
  const sameCharacterAssets = useMemo(
    () => filterSameCharacterArtworks(character?.id, allAssets),
    [character?.id, allAssets]
  );

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sameCharacterAssets;
    return sameCharacterAssets.filter((art) => {
      const att = getAttire(art.attireId)?.name || '';
      const pr = getPreset(art.matchedPresetId)?.title || '';
      return `${art.fileName} ${att} ${pr} ${art.tags.join(' ')}`.toLowerCase().includes(q);
    });
  }, [getAttire, getPreset, sameCharacterAssets, searchQuery]);

  const currentCoverAsset = useMemo(() => {
    if (!character) return null;
    return (
      sameCharacterAssets.find((a) => a.id === character.coverArtworkId) ||
      sameCharacterAssets[0] ||
      null
    );
  }, [character, sameCharacterAssets]);

  const selectedAsset = useMemo(
    () =>
      sameCharacterAssets.find((a) => a.id === selectedArtworkId) ||
      currentCoverAsset ||
      null,
    [currentCoverAsset, sameCharacterAssets, selectedArtworkId]
  );

  useEffect(() => {
    if (!open || !character) return;
    setSearchQuery('');
    const initialValid = sameCharacterAssets.find((a) => a.id === initialArtworkId);
    const coverValid = sameCharacterAssets.find((a) => a.id === character.coverArtworkId);
    setSelectedArtworkId(
      initialValid?.id || coverValid?.id || sameCharacterAssets[0]?.id || ''
    );
  }, [open, character?.id, initialArtworkId, sameCharacterAssets]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !character) return null;

  const isUnchanged = Boolean(selectedAsset && selectedAsset.id === currentCoverAsset?.id);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Change Face Thumbnail for ${character.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#3b4448] bg-[#1b1e20] text-[#e7e9e8] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#3a4145] px-5 py-4">
          <div>
            <div className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#e58a42]">
              ASSET MANAGER · FACE THUMBNAIL REPLACEMENT
            </div>
            <h2 className="mt-1 text-base font-semibold">
              Change Face Thumbnail — {character.name}
              {franchise ? ` (${franchise.name})` : ''}
            </h2>
            <p className="mt-0.5 text-xs text-[#929b9f]">
              Choose any existing artwork belonging to {character.name} to serve as this
              character&apos;s face thumbnail. No image pixels or other characters are altered.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close face thumbnail picker"
            className="rounded-md border border-[#485055] bg-[#2a3033] p-1.5 text-[#a2adad] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 lg:grid-cols-[1.25fr_0.85fr]">
          {/* Left: Same-character existing images */}
          <div className="flex flex-col rounded-lg border border-[#3a4145] bg-[#141719] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#d9c09a]">
                {character.name.toUpperCase()} ARTWORKS ONLY ({filteredAssets.length})
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by file, attire, preset…"
                className="w-52 rounded border border-[#41494d] bg-[#1d2225] px-2.5 py-1 text-xs text-[#e7e9e8] outline-none focus:border-[#e58a42]"
              />
            </div>

            {filteredAssets.length === 0 ? (
              <div className="mt-4 rounded border border-dashed border-[#3a4145] p-8 text-center text-xs text-[#929b9f]">
                No matching artworks found for {character.name}.
              </div>
            ) : (
              <div className="mt-3 grid max-h-[420px] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3">
                {filteredAssets.map((art) => {
                  const isCurrentCover = art.id === character.coverArtworkId;
                  const isSelected = art.id === selectedAsset?.id;
                  const attire = getAttire(art.attireId);
                  const preset = getPreset(art.matchedPresetId);
                  return (
                    <button
                      key={art.id}
                      type="button"
                      onClick={() => setSelectedArtworkId(art.id)}
                      className={`group flex flex-col overflow-hidden rounded-lg border p-1.5 text-left transition-colors ${
                        isSelected
                          ? 'border-[#e58a42] bg-[#302720]'
                          : 'border-[#343b3f] bg-[#1c2023] hover:border-[#556168]'
                      }`}
                    >
                      <div className="relative aspect-[3/4] w-full overflow-hidden rounded bg-[#111416]">
                        <AssetImage
                          src={art.imageUrl}
                          alt={art.fileName}
                          framing="character"
                          faceFocus={art.faceFocus}
                        />
                        {isCurrentCover && (
                          <span className="absolute left-1.5 top-1.5 rounded bg-emerald-700/90 px-1.5 py-0.5 font-mono-tabular text-[8px] font-semibold text-emerald-50">
                            CURRENT
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 w-full truncate text-[11px] font-medium text-[#e7e9e8]">
                        {art.fileName}
                      </div>
                      <div className="w-full truncate font-mono-tabular text-[9px] text-[#929b9f]">
                        {preset?.title || attire?.name || art.category}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Current vs New Thumbnail Preview */}
          <div className="flex flex-col justify-between gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-[#3a4145] bg-[#141719] p-3">
                <div className="mb-2 font-mono-tabular text-[10px] text-[#929b9f]">
                  CURRENT THUMBNAIL
                </div>
                <div className="aspect-[3/4] w-full overflow-hidden rounded bg-[#0f1113]">
                  {currentCoverAsset ? (
                    <AssetImage
                      src={currentCoverAsset.imageUrl}
                      alt={currentCoverAsset.fileName}
                      framing="character"
                      faceFocus={currentCoverAsset.faceFocus}
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[11px] text-[#818b90]">
                      None
                    </div>
                  )}
                </div>
                <div className="mt-1.5 truncate font-mono-tabular text-[10px] text-[#929b9f]">
                  {currentCoverAsset?.fileName || 'Unassigned'}
                </div>
              </div>

              <div className="rounded-lg border border-[#e58a42]/60 bg-[#141719] p-3">
                <div className="mb-2 font-mono-tabular text-[10px] text-[#e58a42]">
                  SELECTED THUMBNAIL
                </div>
                <div className="aspect-[3/4] w-full overflow-hidden rounded bg-[#0f1113]">
                  {selectedAsset ? (
                    <AssetImage
                      src={selectedAsset.imageUrl}
                      alt={selectedAsset.fileName}
                      framing="character"
                      faceFocus={selectedAsset.faceFocus}
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-[11px] text-[#818b90]">
                      None
                    </div>
                  )}
                </div>
                <div className="mt-1.5 truncate font-mono-tabular text-[10px] text-[#e7e9e8]">
                  {selectedAsset?.fileName || 'Select an image'}
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-[#3a4145] bg-[#202527] p-3 text-xs text-[#b7c0c2]">
              <div className="flex items-start gap-2">
                <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#e58a42]" />
                <span>
                  Updating the character face thumbnail updates how{' '}
                  <strong className="text-[#e7e9e8]">{character.name}</strong> appears in Characters,
                  Composer pickers, Search, and Showcase cards using the asset&apos;s saved Face Focus.
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#3a4145] pt-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded border border-[#485055] bg-transparent px-4 py-1.5 text-xs text-[#a2adad] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedAsset || isUnchanged}
                onClick={() => {
                  if (selectedAsset) {
                    onApply(selectedAsset.id);
                    onClose();
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded border border-[#c56d40] bg-[#a95630] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#bc6238] disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {isUnchanged ? 'Already Current Thumbnail' : 'Set Face Thumbnail'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
