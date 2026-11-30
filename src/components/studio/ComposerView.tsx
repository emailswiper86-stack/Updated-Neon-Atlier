import React, { useMemo, useState } from 'react';
import { Check, Copy, RotateCcw, Sparkles, X } from 'lucide-react';
import { useAtelierStore } from '../../store/useAtelierStore';
import { combineFourBlocks } from '../../utils/promptEngine';
import {
  clampTagWeight,
  DEFAULT_CHARACTER_WEIGHT,
  MAX_TAG_WEIGHT,
  MIN_TAG_WEIGHT,
  WEIGHT_STEP,
} from '../../utils/promptWeighting';
import { AssetImage } from '../shared/AssetImage';
import { BlockTagWeightStrip } from '../shared/BlockTagWeightStrip';
import { ConfirmModal } from '../shared/ConfirmModal';

export function ComposerView() {
  const {
    state,
    getCharacter,
    getAttire,
    getPreset,
    getFranchise,
    getCharacterCoverUrl,
    getCharacterCoverAsset,
    selectComposerCharacter,
    selectComposerAttire,
    toggleComposerOriginalAttire,
    setComposerCharacterWeighting,
    selectComposerPreset,
    updateComposerBlocks,
    saveComposerDraft,
    resetComposerDraft,
    saveOrUpdateComposition,
    setStudioRoute,
    showToast,
  } = useAtelierStore();

  const draft = state.composerDraft;
  const selectedChar = getCharacter(draft.characterId);
  const selectedFran = selectedChar ? getFranchise(selectedChar.franchiseId) : null;
  const selectedAttire = getAttire(draft.attireId);
  const selectedPreset = getPreset(draft.presetId);
  const hideImagesActive = Boolean(state.preferences.hideImagesActive);

  const [charQuery, setCharQuery] = useState('');
  const [charFocused, setCharFocused] = useState(false);
  const [attireQuery, setAttireQuery] = useState('');
  const [attireFocused, setAttireFocused] = useState(false);
  const [presetQuery, setPresetQuery] = useState('');
  const [presetFocused, setPresetFocused] = useState(false);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClearChar, setConfirmClearChar] = useState(false);
  const [duplicateAlert, setDuplicateAlert] = useState<string | null>(null);

  const charSuggestions = useMemo(() => {
    const q = charQuery.trim().toLowerCase();
    return state.characters.filter((c) => {
      const fran = getFranchise(c.franchiseId)?.name || '';
      return !q || `${c.name} ${fran} ${c.characterTags}`.toLowerCase().includes(q);
    });
  }, [charQuery, getFranchise, state.characters]);

  const scopedAttires = useMemo(() => {
    if (!selectedChar) return [];
    const q = attireQuery.trim().toLowerCase();
    return state.attires.filter(
      (a) =>
        a.characterId === selectedChar.id &&
        (!q || `${a.name} ${a.attireTags}`.toLowerCase().includes(q))
    );
  }, [attireQuery, selectedChar, state.attires]);

  const presetSuggestions = useMemo(() => {
    const q = presetQuery.trim().toLowerCase();
    return state.presets.filter(
      (p) => !q || `${p.title} ${p.bpe} ${p.bgLighting}`.toLowerCase().includes(q)
    );
  }, [presetQuery, state.presets]);

  const combined = combineFourBlocks(draft.fourBlocks);

  const handleCopy = (label: string, text: string) => {
    if (!text.trim()) {
      showToast(`${label} is empty`);
      return;
    }
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(label);
      showToast(`Copied ${label}`);
      window.setTimeout(() => setCopiedKey(null), 1300);
    });
  };

  const handleSaveComposition = () => {
    setDuplicateAlert(null);
    const res = saveOrUpdateComposition();
    if (!res.ok) {
      if (res.duplicateComposition) {
        setDuplicateAlert(
          `Exact Character + Attire string already exists in "${res.duplicateComposition.title}". Edit that composition in Multi-Composer or adjust the exact Character + Attire text.`
        );
      } else if (res.error) {
        showToast(res.error);
      }
      return;
    }
    setStudioRoute('multi');
  };

  return (
    <div className="mx-auto max-w-[1440px] px-5 py-6 pb-14">
      <div className="mb-1 font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#d47745]">
        CREATIVE WORKSPACE / 01
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#e7e9e8]">Prompt Composer</h1>
          <p className="mt-1 text-xs text-[#929b9f]">
            Choose a character and attire, then apply a Full Preset. Each source updates only its
            assigned prompt blocks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setStudioRoute('multi')}
          className="rounded-md border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-xs text-[#d8ddde] hover:bg-[#343b3f]"
        >
          View Multi-Composer ({state.compositions.length})
        </button>
      </div>

      {draft.quickGenNotice && (
        <div className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-[#76543d] bg-[#302720] px-4 py-2.5 text-xs text-[#e7c2a5]">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-[#d47745]" />
            <span>{draft.quickGenNotice}</span>
          </div>
          <button
            type="button"
            onClick={() =>
              updateComposerBlocks(draft.fourBlocks) // Keep text, dismiss banner
            }
            className="text-[11px] text-[#d9c09a] underline"
          >
            Got it
          </button>
        </div>
      )}

      {duplicateAlert && (
        <div className="mt-4 rounded-lg border border-amber-600/60 bg-amber-950/40 px-4 py-2.5 text-xs text-amber-200">
          {duplicateAlert}
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-4 xl:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          {/* Source Pickers Row */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {/* Source 01: Character + Attire */}
            <div className="rounded-lg border border-[#3b4448] bg-[#202527] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-tabular text-[10px] tracking-[0.13em] text-[#929b9f]">
                  SOURCE 01 / CHARACTER + ATTIRE
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#e0b18e]">
                    <input
                      type="checkbox"
                      aria-label="Weight character tag"
                      checked={Boolean(draft.characterWeighted)}
                      onChange={(e) =>
                        setComposerCharacterWeighting(
                          e.target.checked,
                          draft.characterWeight ?? DEFAULT_CHARACTER_WEIGHT
                        )
                      }
                      className="accent-[#d47745]"
                    />
                    Weighted Char
                  </label>
                  {draft.characterWeighted && (
                    <input
                      type="number"
                      aria-label="Character weight"
                      min={MIN_TAG_WEIGHT}
                      max={MAX_TAG_WEIGHT}
                      step={WEIGHT_STEP}
                      value={Number((draft.characterWeight ?? DEFAULT_CHARACTER_WEIGHT).toFixed(2))}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          setComposerCharacterWeighting(true, clampTagWeight(val));
                        }
                      }}
                      className="w-14 rounded border border-[#594638] bg-[#171c1e] px-1.5 py-0.5 text-center font-mono-tabular text-[11px] text-[#f1a875] outline-none focus:border-[#d47745]"
                    />
                  )}
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[#d9c09a]">
                    <input
                      type="checkbox"
                      checked={draft.originalAttireEnabled}
                      onChange={(e) => toggleComposerOriginalAttire(e.target.checked)}
                      className="accent-[#d47745]"
                    />
                    Original Attire
                  </label>
                </div>
              </div>

              <div className="mt-2 flex items-center gap-3">
                {selectedChar && !hideImagesActive ? (
                  <div className="h-12 w-10 shrink-0 overflow-hidden rounded border border-[#41494d] bg-[#171c1e]">
                    <AssetImage
                      src={getCharacterCoverUrl(selectedChar.id)}
                      alt={selectedChar.name}
                      framing="character"
                      faceFocus={getCharacterCoverAsset(selectedChar.id)?.faceFocus}
                    />
                  </div>
                ) : null}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-[#e7e9e8]">
                    {selectedChar ? selectedChar.name : 'No character selected'}
                  </div>
                  <div className="truncate font-mono-tabular text-[10px] text-[#929b9f]">
                    {selectedFran ? selectedFran.name : 'Type below to select a saved character'}
                    {selectedAttire ? ` · ${selectedAttire.name}` : ''}
                  </div>
                </div>
                {selectedChar && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearChar(true)}
                    title="Clear character and attire source"
                    className="rounded border border-[#485055] p-1 text-[#929b9f] hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Character Card Search Autocomplete */}
              <div className="relative mt-3">
                <input
                  type="text"
                  value={charQuery}
                  onFocus={() => setCharFocused(true)}
                  onBlur={() => window.setTimeout(() => setCharFocused(false), 160)}
                  onChange={(e) => {
                    setCharQuery(e.target.value);
                    setCharFocused(true);
                  }}
                  placeholder="Search characters (shows card suggestions)…"
                  className="w-full rounded border border-[#41494d] bg-[#171c1e] px-3 py-2 text-xs text-[#e7e9e8] outline-none focus:border-[#d47745]"
                />
                {charFocused && (
                  <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-md border border-[#485055] bg-[#1b1e20] shadow-2xl">
                    {charSuggestions.length === 0 ? (
                      <div className="p-3 text-xs text-[#929b9f]">No matching characters</div>
                    ) : (
                      charSuggestions.map((c) => {
                        const f = getFranchise(c.franchiseId);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              selectComposerCharacter(c.id);
                              setCharQuery('');
                              setCharFocused(false);
                            }}
                            className={`flex w-full items-center gap-2.5 border-b border-[#2b3135] px-3 py-2 text-left hover:bg-[#2a3033] ${
                              selectedChar?.id === c.id ? 'bg-[#34302c]' : ''
                            }`}
                          >
                            {!hideImagesActive && (
                              <div className="h-9 w-8 shrink-0 overflow-hidden rounded bg-[#141719]">
                                <AssetImage
                                  src={getCharacterCoverUrl(c.id)}
                                  alt={c.name}
                                  framing="character"
                                  faceFocus={getCharacterCoverAsset(c.id)?.faceFocus}
                                />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-medium text-[#e7e9e8]">
                                {c.name}
                              </div>
                              <div className="truncate font-mono-tabular text-[10px] text-[#929b9f]">
                                {f?.name || 'Unknown'} · {state.attires.filter((a) => a.characterId === c.id).length} attires
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {/* Scoped Attire Card Search Autocomplete */}
              <div className="relative mt-2.5">
                <input
                  type="text"
                  disabled={!selectedChar}
                  value={attireQuery}
                  onFocus={() => setAttireFocused(true)}
                  onBlur={() => window.setTimeout(() => setAttireFocused(false), 160)}
                  onChange={(e) => {
                    setAttireQuery(e.target.value);
                    setAttireFocused(true);
                  }}
                  placeholder={
                    selectedChar
                      ? `Search ${selectedChar.name}'s attires…`
                      : 'Select a character first to choose attire'
                  }
                  className="w-full rounded border border-[#41494d] bg-[#171c1e] px-3 py-2 text-xs text-[#e7e9e8] outline-none focus:border-[#d47745] disabled:opacity-50"
                />
                {attireFocused && selectedChar && (
                  <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-md border border-[#485055] bg-[#1b1e20] shadow-2xl">
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        selectComposerAttire(null);
                        setAttireQuery('');
                        setAttireFocused(false);
                      }}
                      className="block w-full border-b border-[#2b3135] px-3 py-2 text-left text-[11px] text-[#929b9f] hover:bg-[#2a3033]"
                    >
                      No attire (Character-only tags)
                    </button>
                    {scopedAttires.length === 0 ? (
                      <div className="p-3 text-xs text-[#929b9f]">
                        No saved attires for {selectedChar.name}
                      </div>
                    ) : (
                      scopedAttires.map((att) => {
                        const srcArt = att.sourceArtworkId
                          ? state.artworks.find((a) => a.id === att.sourceArtworkId)
                          : null;
                        return (
                          <button
                            key={att.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              selectComposerAttire(att.id);
                              setAttireQuery('');
                              setAttireFocused(false);
                            }}
                            className={`flex w-full items-center gap-2.5 border-b border-[#2b3135] px-3 py-2 text-left hover:bg-[#2a3033] ${
                              selectedAttire?.id === att.id ? 'bg-[#34302c]' : ''
                            }`}
                          >
                            {!hideImagesActive && (
                              <div className="h-9 w-8 shrink-0 overflow-hidden rounded bg-[#141719]">
                                <AssetImage
                                  src={srcArt?.imageUrl || getCharacterCoverUrl(selectedChar.id)}
                                  alt={att.name}
                                  framing="attire"
                                  attireFocus={
                                    srcArt?.attireFocus ||
                                    getCharacterCoverAsset(selectedChar.id)?.attireFocus
                                  }
                                />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-xs font-medium text-[#e7e9e8]">
                                  {att.name}
                                </span>
                                {att.isOriginal && (
                                  <span className="rounded bg-emerald-700/80 px-1.5 py-0.5 font-mono-tabular text-[9px] font-semibold text-emerald-100">
                                    ORIGINAL
                                  </span>
                                )}
                              </div>
                              <div className="truncate font-mono-tabular text-[10px] text-[#929b9f]">
                                {att.attireTags}
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Source 02: Full Preset */}
            <div className="rounded-lg border border-[#3b4448] bg-[#202527] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tabular text-[10px] tracking-[0.13em] text-[#929b9f]">
                  SOURCE 02 / FULL PRESET
                </span>
                <span className="font-mono-tabular text-[10px] text-[#899397]">
                  UPDATES 3 BLOCKS ONLY
                </span>
              </div>

              <div className="mt-2 flex items-center gap-3">
                {selectedPreset && !hideImagesActive ? (
                  <div className="h-12 w-10 shrink-0 overflow-hidden rounded border border-[#41494d] bg-[#171c1e]">
                    <AssetImage
                      src={selectedPreset.imageUrl}
                      alt={selectedPreset.title}
                      framing="contain"
                    />
                  </div>
                ) : null}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-[#e7e9e8]">
                    {selectedPreset ? selectedPreset.title : 'No Full Preset selected'}
                  </div>
                  <div className="truncate font-mono-tabular text-[10px] text-[#929b9f]">
                    {selectedPreset
                      ? `Level ${String(selectedPreset.level).padStart(2, '0')} · Quality, BPE, BG + Lighting`
                      : 'Never overwrites Character + Attire'}
                  </div>
                </div>
                {selectedPreset && (
                  <button
                    type="button"
                    onClick={() => selectComposerPreset(null)}
                    title="Clear Full Preset source"
                    className="rounded border border-[#485055] p-1 text-[#929b9f] hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Full Preset Card Search Autocomplete */}
              <div className="relative mt-3">
                <input
                  type="text"
                  value={presetQuery}
                  onFocus={() => setPresetFocused(true)}
                  onBlur={() => window.setTimeout(() => setPresetFocused(false), 160)}
                  onChange={(e) => {
                    setPresetQuery(e.target.value);
                    setPresetFocused(true);
                  }}
                  placeholder="Search Full Presets (shows card suggestions)…"
                  className="w-full rounded border border-[#41494d] bg-[#171c1e] px-3 py-2 text-xs text-[#e7e9e8] outline-none focus:border-[#d47745]"
                />
                {presetFocused && (
                  <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-md border border-[#485055] bg-[#1b1e20] shadow-2xl">
                    {presetSuggestions.length === 0 ? (
                      <div className="p-3 text-xs text-[#929b9f]">No matching presets</div>
                    ) : (
                      presetSuggestions.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            selectComposerPreset(p.id);
                            setPresetQuery('');
                            setPresetFocused(false);
                          }}
                          className={`flex w-full items-center gap-2.5 border-b border-[#2b3135] px-3 py-2 text-left hover:bg-[#2a3033] ${
                            selectedPreset?.id === p.id ? 'bg-[#34302c]' : ''
                          }`}
                        >
                          {!hideImagesActive && (
                            <div className="h-9 w-8 shrink-0 overflow-hidden rounded bg-[#141719]">
                              <AssetImage src={p.imageUrl} alt={p.title} framing="contain" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-medium text-[#e7e9e8]">
                                {p.title}
                              </span>
                              <span className="font-mono-tabular text-[10px] text-[#d9c09a]">
                                LVL {String(p.level).padStart(2, '0')}
                              </span>
                            </div>
                            <div className="truncate font-mono-tabular text-[10px] text-[#929b9f]">
                              {p.bpe}
                            </div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setStudioRoute('characters')}
                  className="rounded border border-[#485055] bg-[#2a3033] px-2.5 py-1 text-[11px] text-[#d8ddde] hover:bg-[#343b3f]"
                >
                  Browse Characters
                </button>
                <button
                  type="button"
                  onClick={() => setStudioRoute('presets')}
                  className="rounded border border-[#485055] bg-[#2a3033] px-2.5 py-1 text-[11px] text-[#d8ddde] hover:bg-[#343b3f]"
                >
                  Browse Full Presets
                </button>
              </div>
            </div>
          </div>

          {/* Four Universal Prompt Blocks */}
          <div className="rounded-lg border border-[#3b4448] bg-[#202527] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-mono-tabular text-[10px] tracking-[0.16em] text-[#d47745]">
                  UNIVERSAL 4-BLOCK PROMPT STRUCTURE
                </div>
                <p className="mt-0.5 text-xs text-[#929b9f]">
                  Edit each block independently. Combined output joins non-empty blocks with BREAK.
                </p>
              </div>
              <span className="font-mono-tabular text-[10px] text-[#d9c09a]">
                {draft.dirty ? 'LOCAL DRAFT · UNSAVED' : 'SAVED LOCALLY'}
              </span>
            </div>

            <div className="space-y-3">
              {[
                {
                  key: 'quality' as const,
                  label: '01 / QUALITY',
                  source: 'FULL PRESET SOURCE',
                  placeholder: 'masterpiece, best quality, sharp focus...',
                },
                {
                  key: 'characterAttire' as const,
                  label: '02 / CHARACTER + ATTIRE',
                  source: 'CHARACTER & ATTIRE SOURCES',
                  placeholder: 'Character-only tags + selected Attire tags...',
                },
                {
                  key: 'bpe' as const,
                  label: '03 / BODY + POSE + EXPRESSION (BPE)',
                  source: 'FULL PRESET SOURCE',
                  placeholder: 'standing, looking at viewer, calm expression...',
                },
                {
                  key: 'bgLighting' as const,
                  label: '04 / BACKGROUND + LIGHTING',
                  source: 'FULL PRESET SOURCE',
                  placeholder: 'studio backdrop, softbox key light, rim light...',
                },
              ].map((block) => (
                <div
                  key={block.key}
                  className="rounded-md border border-[#3b4448] bg-[#1b1f21] p-3"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="font-mono-tabular text-[10px] tracking-wider text-[#e0b18e]">
                      {block.label}
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-[9px] text-[#899397]">
                        {block.source}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(block.label, draft.fourBlocks[block.key])}
                        className="inline-flex items-center gap-1 rounded border border-[#485055] bg-[#2a3033] px-2 py-0.5 text-[10px] text-[#d8ddde] hover:bg-[#343b3f]"
                      >
                        {copiedKey === block.label ? (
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
                    value={draft.fourBlocks[block.key]}
                    placeholder={block.placeholder}
                    onChange={(e) =>
                      updateComposerBlocks({
                        ...draft.fourBlocks,
                        [block.key]: e.target.value,
                      })
                    }
                    className="w-full resize-y rounded border border-[#41494d] bg-[#15191b] p-2.5 text-xs leading-relaxed text-[#e7e9e8] outline-none focus:border-[#d47745]"
                  />
                  <BlockTagWeightStrip
                    blockKey={block.key}
                    blockText={draft.fourBlocks[block.key]}
                    onChangeBlockText={(nextText) =>
                      updateComposerBlocks({
                        ...draft.fourBlocks,
                        [block.key]: nextText,
                      })
                    }
                    characterName={selectedChar?.name}
                    franchiseName={selectedFran?.name}
                    attireTagsText={selectedAttire?.attireTags}
                  />
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={saveComposerDraft}
                className="rounded border border-[#c56d40] bg-[#a95630] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#bc6238]"
              >
                Save Draft
              </button>
              <button
                type="button"
                onClick={handleSaveComposition}
                className="rounded border border-[#485055] bg-[#2a3033] px-3.5 py-2 text-xs text-[#d8ddde] hover:bg-[#343b3f]"
              >
                {draft.activeCompositionId ? 'Update Composition' : 'Save to Multi-Composer'}
              </button>
              <button
                type="button"
                onClick={() => handleCopy('Combined Prompt', combined)}
                className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3.5 py-2 text-xs text-[#d8ddde] hover:bg-[#343b3f]"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Combined Prompt
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-transparent px-3 py-2 text-xs text-[#aab2b5] hover:bg-[#2a3033]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Draft
              </button>
            </div>

            <div className="mt-4">
              <div className="mb-1.5 font-mono-tabular text-[10px] tracking-[0.14em] text-[#d9c09a]">
                COMBINED PROMPT PREVIEW
              </div>
              <pre className="min-h-[72px] whitespace-pre-wrap break-words rounded-md border border-[#41494d] bg-[#15191b] p-3 font-mono-tabular text-[11px] leading-relaxed text-[#cbd1d2]">
                {combined || 'Your combined four-block prompt will appear here.'}
              </pre>
            </div>
          </div>
        </div>

        {/* Right Rule & Context Rail */}
        <aside className="space-y-3">
          <div className="rounded-lg border border-[#41494d] bg-[#252b2e] p-4">
            <div className="font-mono-tabular text-[11px] font-medium text-[#d9c09a]">
              SOURCE ISOLATION
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#a4adaf]">
              Selecting a Character updates only the Character portion of Block 02. Choosing an
              Attire replaces only the clothing tags. Applying a Full Preset fills Quality, BPE,
              and BG + Lighting without touching Character + Attire.
            </p>
          </div>
          <div className="rounded-lg border border-[#41494d] bg-[#252b2e] p-4">
            <div className="font-mono-tabular text-[11px] font-medium text-[#d9c09a]">
              CANONICAL PERSISTENCE
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#a4adaf]">
              All drafts, saved compositions, and character-to-attire records persist locally in
              NeonAtelierDB across restarts.
            </p>
          </div>
        </aside>
      </div>

      <ConfirmModal
        open={confirmReset}
        title="Reset Composer Draft?"
        description="This clears all four prompt blocks and detaches the current draft sources. Saved Multi-Composer compositions remain untouched."
        confirmLabel="Reset Draft"
        danger
        onConfirm={() => {
          setConfirmReset(false);
          resetComposerDraft();
        }}
        onCancel={() => setConfirmReset(false)}
      />

      <ConfirmModal
        open={confirmClearChar}
        title="Clear Character + Attire Source?"
        description="This clears Block 02 (Character + Attire) in the current draft without modifying your Quality, BPE, or BG + Lighting blocks."
        confirmLabel="Clear Source"
        onConfirm={() => {
          setConfirmClearChar(false);
          selectComposerCharacter(null);
        }}
        onCancel={() => setConfirmClearChar(false)}
      />
    </div>
  );
}
