import React, { useEffect, useState } from 'react';
import { X, Copy, Check, RotateCcw, Maximize2 } from 'lucide-react';
import { ArtworkAsset, FourBlocks } from '../../types';
import { combineFourBlocks } from '../../utils/promptEngine';
import { useAtelierStore } from '../../store/useAtelierStore';
import { AssetImage } from './AssetImage';
import { FullscreenLightbox } from './FullscreenLightbox';
import { findCharacterAttires } from '../../utils/attireAssignment';

interface FourBlockEditorModalProps {
  asset: ArtworkAsset | null;
  onClose: () => void;
}

export function FourBlockEditorModal({ asset, onClose }: FourBlockEditorModalProps) {
  const {
    state,
    updateAssetFourBlocks,
    updateAssetMetadata,
    assignAssetAttire,
    getFranchise,
    getPreset,
    getArtworkLevel,
    showToast,
  } = useAtelierStore();

  const [blocks, setBlocks] = useState<FourBlocks>({
    quality: '',
    characterAttire: '',
    bpe: '',
    bgLighting: '',
  });
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showSource, setShowSource] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [draftCharacterId, setDraftCharacterId] = useState<string>('');
  const [draftAttireValue, setDraftAttireValue] = useState<string>('');
  const [draftPresetId, setDraftPresetId] = useState<string>('');
  const [newAttireName, setNewAttireName] = useState<string>('');
  const [newAttireTags, setNewAttireTags] = useState<string>('');

  useEffect(() => {
    if (asset) {
      setBlocks({ ...asset.fourBlocks });
      setDraftCharacterId(asset.characterId || '');
      setDraftAttireValue(asset.attireId || '');
      setDraftPresetId(asset.matchedPresetId || '');
      setNewAttireName('');
      setNewAttireTags('');
      setShowSource(false);
      setFullscreenOpen(false);
    }
  }, [asset]);

  useEffect(() => {
    if (!asset) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [asset, onClose]);

  if (!asset) return null;

  const selectedChar = state.characters.find((c) => c.id === draftCharacterId) || null;
  const fran = getFranchise(selectedChar?.franchiseId || asset.franchiseId);
  const availableAttires = findCharacterAttires(draftCharacterId || null, state.attires);
  const preset = getPreset(asset.matchedPresetId);
  const level = getArtworkLevel(asset);
  const combined = combineFourBlocks(blocks);
  const hideImagesActive =
    state.preferences.activeExperience === 'studio' &&
    Boolean(state.preferences.hideImagesActive);

  const handleCopy = (label: string, text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(label);
      showToast(`Copied ${label}`);
      window.setTimeout(() => setCopiedKey(null), 1400);
    });
  };

  const handleSave = () => {
    const blocksChanged =
      blocks.quality !== asset.fourBlocks.quality ||
      blocks.characterAttire !== asset.fourBlocks.characterAttire ||
      blocks.bpe !== asset.fourBlocks.bpe ||
      blocks.bgLighting !== asset.fourBlocks.bgLighting;

    const charChanged = draftCharacterId !== (asset.characterId || '');
    const creatingNew = draftAttireValue === '__new__';
    const attireChanged = creatingNew || draftAttireValue !== (asset.attireId || '');

    if (charChanged || attireChanged) {
      const res = creatingNew
        ? assignAssetAttire(asset.id, {
            characterId: draftCharacterId || null,
            newAttire: {
              name: newAttireName,
              attireTags: newAttireTags,
            },
          })
        : assignAssetAttire(asset.id, {
            characterId: draftCharacterId || null,
            attireId: draftAttireValue || null,
          });
      if (!res.ok) {
        showToast(res.error || 'Could not update Attire.');
        return;
      }
    }

    const presetChanged = draftPresetId !== (asset.matchedPresetId || '');

    if (blocksChanged || (!charChanged && !attireChanged && !presetChanged)) {
      updateAssetFourBlocks(asset.id, blocks);
    }
    if (presetChanged) {
      updateAssetMetadata(asset.id, { matchedPresetId: draftPresetId || null });
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="four-block-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-[#3b4448] bg-[#1b1e20] text-[#e7e9e8] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#3a4145] px-5 py-3.5">
          <div>
            <p className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#d47745]">
              ASSET PROMPT EDITOR · UNIVERSAL 4-BLOCK STRUCTURE
            </p>
            <h2 id="four-block-title" className="mt-0.5 text-lg font-semibold">
              {asset.fileName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close four-block editor"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[#485055] bg-[#2a3033] text-[#d8ddde] hover:bg-[#343b3f]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 lg:grid-cols-[280px_1fr]">
          {/* Left: Contained Preview + Canonical Identity */}
          <div className="space-y-4">
            {!hideImagesActive ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => setFullscreenOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setFullscreenOpen(true);
                  }
                }}
                aria-label={`View ${asset.fileName} fullscreen`}
                className="group relative h-64 cursor-zoom-in overflow-hidden rounded-lg border border-[#3a4145] bg-[#131618] p-2"
              >
                <AssetImage src={asset.imageUrl} alt={asset.fileName} framing="contain" />
                <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded border border-white/25 bg-black/75 px-2 py-1 text-[10px] text-white opacity-85 transition-opacity group-hover:opacity-100">
                  <Maximize2 className="h-3 w-3" />
                  Fullscreen
                </span>
              </div>
            ) : (
              <div className="flex h-28 items-center justify-center rounded-lg border border-dashed border-[#3a4145] bg-[#131618] p-4 text-center text-xs text-[#899397]">
                Preview hidden while Studio Hide Images mode is active.
              </div>
            )}

            <div className="space-y-2 rounded-lg border border-[#3a4145] bg-[#202527] p-3 text-xs">
              <div className="flex justify-between gap-2 border-b border-[#343d40] pb-1.5">
                <span className="text-[#929b9f]">Category</span>
                <span className="font-medium">{asset.category}</span>
              </div>
              <div className="flex justify-between gap-2 border-b border-[#343d40] pb-1.5">
                <span className="text-[#929b9f]">Franchise</span>
                <span className="font-medium">{fran?.name || '—'}</span>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-[#343d40] pb-1.5">
                <label htmlFor="four-block-char" className="text-[#929b9f]">
                  Character
                </label>
                <select
                  id="four-block-char"
                  value={draftCharacterId}
                  onChange={(e) => {
                    setDraftCharacterId(e.target.value);
                    setDraftAttireValue('');
                  }}
                  className="na-select max-w-[165px] rounded border border-[#41494d] bg-[#171c1e] px-2 py-1 text-[11px] font-medium text-[#e7e9e8]"
                >
                  <option value="">Unassigned</option>
                  {state.characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2 border-b border-[#343d40] pb-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="four-block-attire" className="text-[#929b9f]">
                    Attire
                  </label>
                  <select
                    id="four-block-attire"
                    value={draftAttireValue}
                    disabled={!draftCharacterId}
                    onChange={(e) => setDraftAttireValue(e.target.value)}
                    className="na-select max-w-[165px] rounded border border-[#41494d] bg-[#171c1e] px-2 py-1 text-[11px] font-medium text-[#e0b18e] disabled:opacity-50"
                  >
                    <option value="">Unassigned</option>
                    {availableAttires.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                        {a.isOriginal ? ' (ORIG)' : ''}
                      </option>
                    ))}
                    {draftCharacterId && <option value="__new__">+ Create new Attire…</option>}
                  </select>
                </div>
                {draftAttireValue === '__new__' && (
                  <div className="space-y-1.5 rounded border border-[#41494d] bg-[#171c1e] p-2">
                    <input
                      type="text"
                      value={newAttireName}
                      onChange={(e) => setNewAttireName(e.target.value)}
                      placeholder="New Attire name…"
                      className="w-full rounded border border-[#41494d] bg-[#202527] px-2 py-1 text-[11px] text-[#e7e9e8]"
                    />
                    <input
                      type="text"
                      value={newAttireTags}
                      onChange={(e) => setNewAttireTags(e.target.value)}
                      placeholder="Attire tags (optional)…"
                      className="w-full rounded border border-[#41494d] bg-[#202527] px-2 py-1 font-mono-tabular text-[10px] text-[#cbd1d2]"
                    />
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-[#343d40] pb-1.5">
                <label htmlFor="four-block-preset" className="text-[#929b9f]">
                  Full Preset
                </label>
                <select
                  id="four-block-preset"
                  value={draftPresetId}
                  onChange={(e) => setDraftPresetId(e.target.value)}
                  className="na-select max-w-[165px] rounded border border-[#41494d] bg-[#171c1e] px-2 py-1 text-[11px] font-medium text-[#d9c09a]"
                >
                  <option value="">{preset ? 'Unmatch Preset' : 'Unmatched'}</option>
                  {state.presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} (LVL {p.level})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#929b9f]">Level</span>
                <span className="font-mono-tabular font-medium">
                  {level !== null ? `LVL ${String(level).padStart(2, '0')}` : '—'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowSource((s) => !s)}
              className="w-full rounded-md border border-[#485055] bg-[#2a3033] px-3 py-2 text-left text-[11px] font-medium text-[#d8ddde] hover:bg-[#343b3f]"
            >
              {showSource ? '▾ Hide Immutable Source Metadata' : '▸ Inspect Immutable Source Metadata'}
            </button>

            {showSource && (
              <div className="space-y-2 rounded-lg border border-[#3a4145] bg-[#141719] p-3 text-[11px]">
                <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#d9c09a]">
                  ORIGINAL POSITIVE PROMPT (READ-ONLY)
                </div>
                <p className="whitespace-pre-wrap break-words font-mono-tabular text-[10px] leading-relaxed text-[#b7c0c2]">
                  {asset.sourceMetadata.positivePrompt || 'None embedded'}
                </p>
                {asset.sourceMetadata.negativePrompt && (
                  <>
                    <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#d9c09a]">
                      NEGATIVE PROMPT
                    </div>
                    <p className="whitespace-pre-wrap break-words font-mono-tabular text-[10px] leading-relaxed text-[#929b9f]">
                      {asset.sourceMetadata.negativePrompt}
                    </p>
                  </>
                )}
                <div className="grid grid-cols-2 gap-1 pt-1 font-mono-tabular text-[10px] text-[#929b9f]">
                  <span>Model: {asset.sourceMetadata.model || '—'}</span>
                  <span>Sampler: {asset.sourceMetadata.sampler || '—'}</span>
                  <span>Steps: {asset.sourceMetadata.steps || '—'}</span>
                  <span>CFG: {asset.sourceMetadata.cfg || '—'}</span>
                  <span className="col-span-2">Seed: {asset.sourceMetadata.seed || '—'}</span>
                </div>
              </div>
            )}
          </div>

          {/* Right: Four Separate Editable Blocks */}
          <div className="space-y-3">
            {[
              {
                key: 'quality' as const,
                label: '01 / QUALITY',
                note: 'Quality & style tags',
              },
              {
                key: 'characterAttire' as const,
                label: '02 / CHARACTER + ATTIRE',
                note: 'Identity & clothing tags',
              },
              {
                key: 'bpe' as const,
                label: '03 / BODY + POSE + EXPRESSION (BPE)',
                note: 'Used for Full Preset matching',
              },
              {
                key: 'bgLighting' as const,
                label: '04 / BACKGROUND + LIGHTING',
                note: 'Environment & lighting tags',
              },
            ].map((field) => (
              <div
                key={field.key}
                className="rounded-lg border border-[#3b4448] bg-[#202527] p-3"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="font-mono-tabular text-[10px] tracking-wider text-[#e0b18e]">
                    {field.label}
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-[10px] text-[#899397]">
                      {field.note}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(field.label, blocks[field.key])}
                      className="inline-flex items-center gap-1 rounded border border-[#485055] bg-[#2a3033] px-2 py-0.5 text-[10px] text-[#d8ddde] hover:bg-[#343b3f]"
                    >
                      {copiedKey === field.label ? (
                        <Check className="h-3 w-3 text-[#d47745]" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      Copy
                    </button>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={blocks[field.key]}
                  onChange={(e) =>
                    setBlocks((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  className="w-full resize-y rounded border border-[#41494d] bg-[#171c1e] p-2.5 text-xs leading-relaxed text-[#e7e9e8] outline-none focus:border-[#d47745]"
                />
              </div>
            ))}

            {/* Derived Combined Preview */}
            <div className="rounded-lg border border-[#3b4448] bg-[#171c1e] p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#d9c09a]">
                  DERIVED COMBINED PROMPT (BREAK-SEPARATED)
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('Combined Prompt', combined)}
                  className="inline-flex items-center gap-1 rounded border border-[#485055] bg-[#2a3033] px-2.5 py-1 text-[10px] text-[#d8ddde] hover:bg-[#343b3f]"
                >
                  <Copy className="h-3 w-3" />
                  Copy Combined
                </button>
              </div>
              <pre className="whitespace-pre-wrap break-words font-mono-tabular text-[11px] leading-relaxed text-[#cbd1d2]">
                {combined || 'Empty'}
              </pre>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#3a4145] bg-[#202426] px-5 py-3">
          <button
            type="button"
            onClick={() => setBlocks({ ...asset.fourBlocks })}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-xs text-[#d8ddde] hover:bg-[#343b3f]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Revert Unsaved Changes
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#485055] bg-[#2a3033] px-4 py-1.5 text-xs text-[#d8ddde] hover:bg-[#343b3f]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded-md border border-[#c56d40] bg-[#a95630] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#bc6238]"
            >
              Save Changes
            </button>
          </div>
        </div>
      </div>

      <FullscreenLightbox
        open={fullscreenOpen}
        items={[
          {
            id: asset.id,
            imageUrl: asset.imageUrl,
            title: asset.fileName,
            subtitle: `${selectedChar?.name || asset.category} · ${preset?.title || 'Unmatched'}`,
          },
        ]}
        onClose={() => setFullscreenOpen(false)}
      />
    </div>
  );
}
