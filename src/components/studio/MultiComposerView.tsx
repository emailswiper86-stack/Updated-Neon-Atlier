import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Download, Plus, Trash2, Upload, Edit3 } from 'lucide-react';
import { Composition, CompositionBackupPayload, FourBlocks } from '../../types';
import { useAtelierStore } from '../../store/useAtelierStore';
import { buildCombinationPreview } from '../../utils/attireAssignment';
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

export function MultiComposerView() {
  const {
    state,
    getCharacter,
    getFranchise,
    getAttire,
    getPreset,
    getCharacterCoverUrl,
    getCharacterCoverAsset,
    loadCompositionIntoComposer,
    openCombinationInComposer,
    createCustomComposition,
    deleteComposition,
    importCompositionsBackup,
    saveOrUpdateComposition,
    showToast,
  } = useAtelierStore();

  const initialCharId = state.characters[0]?.id || '';
  const initialOrigAttireId =
    state.attires.find((a) => a.characterId === initialCharId && a.isOriginal)?.id || '';

  const [quickCharId, setQuickCharId] = useState<string>(initialCharId);
  const [quickAttireId, setQuickAttireId] = useState<string>(initialOrigAttireId);
  const [quickOriginal, setQuickOriginal] = useState<boolean>(Boolean(initialOrigAttireId));
  const [quickCharWeighted, setQuickCharWeighted] = useState<boolean>(false);
  const [quickCharWeight, setQuickCharWeight] = useState<number>(DEFAULT_CHARACTER_WEIGHT);
  const [quickBlockOverrides, setQuickBlockOverrides] = useState<Partial<FourBlocks>>({});
  const [quickPresetId, setQuickPresetId] = useState<string>(state.presets[0]?.id || '');
  const [quickPresetLevelFilter, setQuickPresetLevelFilter] = useState<number | ''>('');
  const [quickCharSearch, setQuickCharSearch] = useState('');
  const [quickAttireSearch, setQuickAttireSearch] = useState('');
  const [quickPresetSearch, setQuickPresetSearch] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Composition | null>(null);
  const [pendingRestore, setPendingRestore] = useState<Composition[] | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hideImagesActive = Boolean(state.preferences.hideImagesActive);

  const availablePresetLevels = useMemo(() => {
    const levels = Array.from(new Set(state.presets.map((p) => p.level))).sort((a, b) => a - b);
    return levels;
  }, [state.presets]);

  const filteredQuickPresets = useMemo(() => {
    const q = quickPresetSearch.trim().toLowerCase();
    return state.presets.filter((p) => {
      if (quickPresetLevelFilter !== '' && p.level !== quickPresetLevelFilter) return false;
      if (q && !p.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [quickPresetLevelFilter, quickPresetSearch, state.presets]);

  // Keep selections valid if library or level filter changes
  useEffect(() => {
    const validChar = state.characters.find((c) => c.id === quickCharId);
    const nextCharId = validChar ? validChar.id : state.characters[0]?.id || '';
    if (nextCharId !== quickCharId) {
      setQuickCharId(nextCharId);
      const nextOrig = state.attires.find((a) => a.characterId === nextCharId && a.isOriginal);
      setQuickAttireId(nextOrig?.id || '');
      setQuickOriginal(Boolean(nextOrig));
    } else if (quickAttireId) {
      const validAttire = state.attires.find(
        (a) => a.id === quickAttireId && a.characterId === nextCharId
      );
      if (!validAttire) {
        const nextOrig = state.attires.find((a) => a.characterId === nextCharId && a.isOriginal);
        setQuickAttireId(nextOrig?.id || '');
        setQuickOriginal(Boolean(nextOrig));
      }
    }

    const levelPool =
      quickPresetLevelFilter === ''
        ? state.presets
        : state.presets.filter((p) => p.level === quickPresetLevelFilter);
    if (!levelPool.some((p) => p.id === quickPresetId)) {
      setQuickPresetId(levelPool[0]?.id || '');
    }
  }, [
    quickAttireId,
    quickCharId,
    quickPresetId,
    quickPresetLevelFilter,
    state.attires,
    state.characters,
    state.presets,
  ]);

  // Clear per-tag overrides whenever the underlying base combination changes
  useEffect(() => {
    setQuickBlockOverrides({});
  }, [quickCharId, quickAttireId, quickOriginal, quickPresetId, quickCharWeighted, quickCharWeight]);

  const selectedQuickChar = getCharacter(quickCharId);
  const selectedQuickFran = selectedQuickChar ? getFranchise(selectedQuickChar.franchiseId) : null;
  const selectedQuickPreset = getPreset(quickPresetId);

  const quickCharAttires = useMemo(
    () => state.attires.filter((a) => a.characterId === quickCharId),
    [quickCharId, state.attires]
  );

  const filteredQuickAttires = useMemo(() => {
    const q = quickAttireSearch.trim().toLowerCase();
    return quickCharAttires.filter(
      (a) => !q || `${a.name} ${a.attireTags}`.toLowerCase().includes(q)
    );
  }, [quickAttireSearch, quickCharAttires]);

  const filteredQuickChars = useMemo(() => {
    const q = quickCharSearch.trim().toLowerCase();
    return state.characters.filter((c) => {
      const fran = getFranchise(c.franchiseId)?.name || '';
      return !q || `${c.name} ${fran}`.toLowerCase().includes(q);
    });
  }, [getFranchise, quickCharSearch, state.characters]);

  const preview = useMemo(() => {
    const base = buildCombinationPreview({
      character: selectedQuickChar,
      attires: state.attires,
      selectedAttireId: quickAttireId,
      originalAttireEnabled: quickOriginal,
      preset: selectedQuickPreset,
      characterWeighted: quickCharWeighted,
      characterWeight: quickCharWeight,
      franchiseName: selectedQuickFran?.name,
    });
    return {
      ...base,
      fourBlocks: {
        quality: quickBlockOverrides.quality ?? base.fourBlocks.quality,
        characterAttire: quickBlockOverrides.characterAttire ?? base.fourBlocks.characterAttire,
        bpe: quickBlockOverrides.bpe ?? base.fourBlocks.bpe,
        bgLighting: quickBlockOverrides.bgLighting ?? base.fourBlocks.bgLighting,
      },
    };
  }, [
    quickAttireId,
    quickBlockOverrides,
    quickCharWeight,
    quickCharWeighted,
    quickOriginal,
    selectedQuickChar,
    selectedQuickFran?.name,
    selectedQuickPreset,
    state.attires,
  ]);

  const handleSelectCharacter = (charId: string) => {
    setDuplicateWarning(null);
    setQuickCharId(charId);
    setQuickAttireSearch('');
    const origAttire = state.attires.find((a) => a.characterId === charId && a.isOriginal) || null;
    if (origAttire) {
      setQuickAttireId(origAttire.id);
      setQuickOriginal(true);
    } else {
      const firstAttire = state.attires.find((a) => a.characterId === charId) || null;
      setQuickAttireId(firstAttire?.id || '');
      setQuickOriginal(false);
    }
  };

  const handleSelectAttire = (attireId: string) => {
    setDuplicateWarning(null);
    setQuickAttireId(attireId);
    if (!attireId) {
      setQuickOriginal(false);
      return;
    }
    const att = quickCharAttires.find((a) => a.id === attireId) || null;
    setQuickOriginal(Boolean(att?.isOriginal));
  };

  const handleToggleOriginalCheckbox = (checked: boolean) => {
    setDuplicateWarning(null);
    setQuickOriginal(checked);
    const origAttire = quickCharAttires.find((a) => a.isOriginal) || null;
    if (checked) {
      if (origAttire) {
        setQuickAttireId(origAttire.id);
      }
    } else if (origAttire && quickAttireId === origAttire.id) {
      setQuickAttireId('');
    }
  };

  const handleOpenInComposer = () => {
    setDuplicateWarning(null);
    if (!selectedQuickChar && !selectedQuickPreset) {
      showToast('Select a Character or Full Preset card first');
      return;
    }
    openCombinationInComposer({
      characterId: selectedQuickChar?.id || null,
      attireId: preview.attire?.id || null,
      originalAttireEnabled: quickOriginal,
      characterWeighted: quickCharWeighted,
      characterWeight: quickCharWeight,
      presetId: selectedQuickPreset?.id || null,
      fourBlocks: preview.fourBlocks,
    });
  };

  const handleQuickAddComposition = () => {
    setDuplicateWarning(null);
    if (!selectedQuickChar || !selectedQuickPreset) {
      showToast('Select both a Character and a Full Preset');
      return;
    }

    const res = createCustomComposition({
      title: preview.title,
      characterId: selectedQuickChar.id,
      attireId: preview.attire?.id || null,
      originalAttireEnabled: quickOriginal,
      characterWeighted: quickCharWeighted,
      characterWeight: quickCharWeight,
      presetId: selectedQuickPreset.id,
      fourBlocks: preview.fourBlocks,
    });
    if (!res.ok) {
      if (res.duplicateComposition) {
        setDuplicateWarning(
          `Exact Character + Attire block already exists in "${res.duplicateComposition.title}". Multi-Composer uses exact string equality and will not silently merge compositions.`
        );
      } else if (res.error) {
        showToast(res.error);
      }
    }
  };

  const handleExportCompositions = () => {
    const payload: CompositionBackupPayload = {
      app: 'Neon Atelier PRO',
      kind: 'multi-composer-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      compositions: state.compositions,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `neon-atelier-compositions-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Multi-Composer backup exported');
  };

  const handleBackupFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as Partial<CompositionBackupPayload>;
        if (
          parsed.app !== 'Neon Atelier PRO' ||
          parsed.kind !== 'multi-composer-backup' ||
          !Array.isArray(parsed.compositions)
        ) {
          throw new Error('Not a valid Multi-Composer composition backup file.');
        }
        setPendingRestore(parsed.compositions);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Invalid composition backup JSON.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-5 py-6 pb-14">
      <div className="mb-1 font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#d47745]">
        CREATIVE WORKSPACE / 02
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#e7e9e8]">Multi-Composer</h1>
          <p className="mt-1 text-xs text-[#929b9f]">
            Manage independent prompt compositions. Switching, editing, or deleting one composition
            never affects another.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenInComposer}
            title="Open the selected Character, Attire, and Full Preset combination in Prompt Composer"
            className="inline-flex items-center gap-1.5 rounded border border-[#c56d40] bg-[#a95630] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#bc6238]"
          >
            <Plus className="h-3.5 w-3.5" />
            New Composition
          </button>
          <button
            type="button"
            onClick={() => {
              const res = saveOrUpdateComposition();
              if (!res.ok) {
                if (res.duplicateComposition) {
                  setDuplicateWarning(
                    `Exact Character + Attire duplicate found in "${res.duplicateComposition.title}".`
                  );
                } else if (res.error) {
                  showToast(res.error);
                }
              }
            }}
            className="rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-xs text-[#d8ddde] hover:bg-[#343b3f]"
          >
            Save Current Draft
          </button>
          <button
            type="button"
            onClick={handleExportCompositions}
            className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-xs text-[#d8ddde] hover:bg-[#343b3f]"
          >
            <Download className="h-3.5 w-3.5" />
            Export Backup
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-xs text-[#d8ddde] hover:bg-[#343b3f]"
          >
            <Upload className="h-3.5 w-3.5" />
            Restore Backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json,text/json"
            onChange={handleBackupFileChange}
            hidden
          />
        </div>
      </div>

      {/* Independent Card-Selection Builder */}
      <div className="mt-5 rounded-lg border border-[#3b4448] bg-[#202527] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-mono-tabular text-[10px] tracking-[0.14em] text-[#d9c09a]">
              CREATE COMBINATION FROM SAVED CARDS
            </div>
            <p className="mt-0.5 text-xs text-[#929b9f]">
              Combine any Character + Attire with any Full Preset. Preview updates live below before
              saving or opening in Prompt Composer.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#e0b18e]">
              <input
                type="checkbox"
                aria-label="Weight character tag"
                checked={quickCharWeighted}
                onChange={(e) => setQuickCharWeighted(e.target.checked)}
                className="accent-[#d47745]"
              />
              Weighted Character
            </label>
            {quickCharWeighted && (
              <input
                type="number"
                aria-label="Character weight"
                min={MIN_TAG_WEIGHT}
                max={MAX_TAG_WEIGHT}
                step={WEIGHT_STEP}
                value={Number(quickCharWeight.toFixed(2))}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) setQuickCharWeight(clampTagWeight(val));
                }}
                className="w-16 rounded border border-[#594638] bg-[#171c1e] px-1.5 py-0.5 text-center font-mono-tabular text-xs text-[#f1a875] outline-none focus:border-[#d47745]"
              />
            )}
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#d9c09a]">
              <input
                type="checkbox"
                checked={quickOriginal}
                onChange={(e) => handleToggleOriginalCheckbox(e.target.checked)}
                className="accent-[#d47745]"
              />
              Use Character Original Attire
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* 1. Character Card Picker */}
          <div className="rounded border border-[#343d40] bg-[#171c1e] p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono-tabular text-[10px] text-[#e0b18e]">1. CHARACTER</span>
              <input
                type="text"
                value={quickCharSearch}
                onChange={(e) => setQuickCharSearch(e.target.value)}
                placeholder="Filter…"
                className="w-28 rounded border border-[#41494d] bg-[#202527] px-2 py-1 text-[11px] text-[#e7e9e8] outline-none"
              />
            </div>
            <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
              {filteredQuickChars.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectCharacter(c.id)}
                  className={`flex items-center gap-2 rounded border p-1.5 text-left ${
                    quickCharId === c.id
                      ? 'border-[#d47745] bg-[#302923]'
                      : 'border-[#343d40] bg-[#202527] hover:border-[#485055]'
                  }`}
                >
                  {!hideImagesActive && (
                    <div className="h-8 w-7 shrink-0 overflow-hidden rounded bg-[#141719]">
                      <AssetImage
                        src={getCharacterCoverUrl(c.id)}
                        alt={c.name}
                        framing="character"
                        faceFocus={getCharacterCoverAsset(c.id)?.faceFocus}
                      />
                    </div>
                  )}
                  <span className="truncate text-[11px] font-medium text-[#e7e9e8]">{c.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 2. Attire Selection & Display Panel (always interactive and scoped to selected Character) */}
          <div className="rounded border border-[#343d40] bg-[#171c1e] p-3" data-testid="mc-attire-panel">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="truncate font-mono-tabular text-[10px] text-[#e0b18e]">
                2. ATTIRE ({selectedQuickChar?.name || 'Select Character'})
              </span>
              <input
                type="text"
                value={quickAttireSearch}
                onChange={(e) => setQuickAttireSearch(e.target.value)}
                placeholder="Filter…"
                className="w-24 shrink-0 rounded border border-[#41494d] bg-[#202527] px-2 py-1 text-[11px] text-[#e7e9e8] outline-none"
              />
            </div>

            {!selectedQuickChar ? (
              <div className="rounded border border-dashed border-[#343d40] p-4 text-center text-[11px] text-[#929b9f]">
                Select a Character to choose an Attire.
              </div>
            ) : (
              <div className="grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto pr-1">
                <button
                  type="button"
                  onClick={() => handleSelectAttire('')}
                  className={`rounded border px-2.5 py-1.5 text-left text-[11px] ${
                    !preview.attire
                      ? 'border-[#d47745] bg-[#302923] text-[#f1d3bf]'
                      : 'border-[#343d40] bg-[#202527] text-[#929b9f] hover:border-[#485055]'
                  }`}
                >
                  None (Character-only tags)
                </button>
                {filteredQuickAttires.map((att) => {
                  const srcArt = att.sourceArtworkId
                    ? state.artworks.find((a) => a.id === att.sourceArtworkId)
                    : state.artworks.find((a) => a.attireId === att.id) || null;
                  const isSelected = preview.attire?.id === att.id;
                  return (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => handleSelectAttire(att.id)}
                      className={`flex items-center justify-between gap-2 rounded border px-2 py-1.5 text-left text-[11px] ${
                        isSelected
                          ? 'border-[#d47745] bg-[#302923] text-[#f1d3bf]'
                          : 'border-[#343d40] bg-[#202527] text-[#e7e9e8] hover:border-[#485055]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {!hideImagesActive && (
                          <div className="h-8 w-7 shrink-0 overflow-hidden rounded bg-[#141719]">
                            <AssetImage
                              src={
                                srcArt?.imageUrl ||
                                getCharacterCoverUrl(selectedQuickChar.id)
                              }
                              alt={att.name}
                              framing="attire"
                              attireFocus={
                                srcArt?.attireFocus ||
                                getCharacterCoverAsset(selectedQuickChar.id)?.attireFocus
                              }
                            />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="truncate font-medium">{att.name}</div>
                          {att.attireTags && (
                            <div className="truncate font-mono-tabular text-[9px] text-[#929b9f]">
                              {att.attireTags}
                            </div>
                          )}
                        </div>
                      </div>
                      {att.isOriginal && (
                        <span className="shrink-0 rounded bg-emerald-700/80 px-1.5 py-0.5 font-mono-tabular text-[9px] text-emerald-100">
                          ORIGINAL
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Full Preset Card Picker */}
          <div className="rounded border border-[#343d40] bg-[#171c1e] p-3" data-testid="mc-preset-panel">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
              <span className="font-mono-tabular text-[10px] text-[#e0b18e]">3. FULL PRESET</span>
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Filter Full Presets by Level"
                  value={quickPresetLevelFilter}
                  onChange={(e) => {
                    const val = e.target.value;
                    setQuickPresetLevelFilter(val === '' ? '' : Number(val));
                  }}
                  className="rounded border border-[#41494d] bg-[#202527] px-2 py-1 font-mono-tabular text-[11px] text-[#d9c09a] outline-none focus:border-[#d47745]"
                >
                  <option value="">All Levels ({state.presets.length})</option>
                  {availablePresetLevels.map((lvl) => {
                    const count = state.presets.filter((p) => p.level === lvl).length;
                    return (
                      <option key={lvl} value={lvl}>
                        LVL {String(lvl).padStart(2, '0')} ({count})
                      </option>
                    );
                  })}
                </select>
                <input
                  type="text"
                  value={quickPresetSearch}
                  onChange={(e) => setQuickPresetSearch(e.target.value)}
                  placeholder="Filter…"
                  className="w-24 rounded border border-[#41494d] bg-[#202527] px-2 py-1 text-[11px] text-[#e7e9e8] outline-none"
                />
              </div>
            </div>
            {filteredQuickPresets.length === 0 ? (
              <div className="rounded border border-dashed border-[#343d40] p-4 text-center text-[11px] text-[#929b9f]">
                {quickPresetLevelFilter !== ''
                  ? `No Full Presets assigned to Level ${String(quickPresetLevelFilter).padStart(2, '0')}.`
                  : 'No matching Full Presets.'}
              </div>
            ) : (
              <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
                {filteredQuickPresets.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setDuplicateWarning(null);
                      setQuickPresetId(p.id);
                    }}
                    className={`flex items-center justify-between gap-2 rounded border p-1.5 text-left ${
                      quickPresetId === p.id
                        ? 'border-[#d47745] bg-[#302923]'
                        : 'border-[#343d40] bg-[#202527] hover:border-[#485055]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {!hideImagesActive && (
                        <div className="h-8 w-7 shrink-0 overflow-hidden rounded bg-[#141719]">
                          <AssetImage src={p.imageUrl} alt={p.title} framing="contain" />
                        </div>
                      )}
                      <span className="truncate text-[11px] font-medium text-[#e7e9e8]">
                        {p.title}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono-tabular text-[9px] text-[#d9c09a]">
                      L{String(p.level).padStart(2, '0')}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Live Composition Preview Card (updates dynamically before saving) */}
        <div
          data-testid="mc-live-preview-card"
          className="mt-4 rounded-lg border border-[#d47745]/70 bg-[#171c1e] p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-[#302923] px-1.5 py-0.5 font-mono-tabular text-[9px] uppercase tracking-wider text-[#f1a875]">
                  LIVE PREVIEW · UNSAVED
                </span>
                <span className="font-mono-tabular text-[10px] text-[#929b9f]">
                  Updates live as you select cards
                </span>
              </div>
              <h3 className="mt-1.5 text-sm font-semibold text-[#e7e9e8]">{preview.title}</h3>
              <div className="mt-0.5 font-mono-tabular text-[10px] text-[#d9c09a]">
                {preview.character?.name || 'No Character'} ·{' '}
                {preview.attire?.name || 'Character-only (No Attire)'} ·{' '}
                {preview.preset?.title || 'No Full Preset'}
              </div>
            </div>

            <button
              type="button"
              onClick={handleQuickAddComposition}
              className="inline-flex items-center gap-1.5 rounded border border-[#c56d40] bg-[#a95630] px-4 py-2 text-xs font-medium text-white hover:bg-[#bc6238]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Composition
            </button>
          </div>

          <div className="mt-3 space-y-2 border-t border-[#2c3336] pt-3 text-[11px] text-[#b7c0c2]">
            <div>
              <p className="line-clamp-1">
                <span className="font-mono-tabular text-[10px] text-[#929b9f]">01 Quality: </span>
                {preview.fourBlocks.quality || '—'}
              </p>
              <BlockTagWeightStrip
                compact
                blockKey="quality"
                blockText={preview.fourBlocks.quality}
                onChangeBlockText={(nextText) =>
                  setQuickBlockOverrides((prev) => ({ ...prev, quality: nextText }))
                }
              />
            </div>
            <div>
              <p className="line-clamp-2">
                <span className="font-mono-tabular text-[10px] text-[#929b9f]">02 Char+Attire: </span>
                {preview.fourBlocks.characterAttire || '—'}
              </p>
              <BlockTagWeightStrip
                compact
                blockKey="characterAttire"
                blockText={preview.fourBlocks.characterAttire}
                onChangeBlockText={(nextText) =>
                  setQuickBlockOverrides((prev) => ({ ...prev, characterAttire: nextText }))
                }
                characterName={selectedQuickChar?.name}
                franchiseName={selectedQuickFran?.name}
                attireTagsText={preview.attire?.attireTags}
              />
            </div>
            <div>
              <p className="line-clamp-1">
                <span className="font-mono-tabular text-[10px] text-[#929b9f]">03 BPE: </span>
                {preview.fourBlocks.bpe || '—'}
              </p>
              <BlockTagWeightStrip
                compact
                blockKey="bpe"
                blockText={preview.fourBlocks.bpe}
                onChangeBlockText={(nextText) =>
                  setQuickBlockOverrides((prev) => ({ ...prev, bpe: nextText }))
                }
              />
            </div>
            <div>
              <p className="line-clamp-1">
                <span className="font-mono-tabular text-[10px] text-[#929b9f]">04 BG+Light: </span>
                {preview.fourBlocks.bgLighting || '—'}
              </p>
              <BlockTagWeightStrip
                compact
                blockKey="bgLighting"
                blockText={preview.fourBlocks.bgLighting}
                onChangeBlockText={(nextText) =>
                  setQuickBlockOverrides((prev) => ({ ...prev, bgLighting: nextText }))
                }
              />
            </div>
          </div>
        </div>

        {duplicateWarning && (
          <div className="mt-3 rounded border border-amber-600/60 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
            {duplicateWarning}
          </div>
        )}
      </div>

      {/* Stored Compositions Grid */}
      <div className="mt-6">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#929b9f]">
            SAVED COMPOSITIONS ({state.compositions.length})
          </span>
        </div>

        {state.compositions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#4a5357] p-10 text-center text-xs text-[#929b9f]">
            No compositions saved yet. Click "Add Composition" above or save your active Composer
            draft.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {state.compositions.map((comp) => {
              const isActive = comp.id === state.composerDraft.activeCompositionId;
              const ch = getCharacter(comp.characterId);
              const att = getAttire(comp.attireId);
              const pr = getPreset(comp.presetId);
              return (
                <div
                  key={comp.id}
                  className={`rounded-lg border p-4 ${
                    isActive
                      ? 'border-[#d47745] bg-[#262321]'
                      : 'border-[#3b4448] bg-[#202527]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[#e7e9e8]">{comp.title}</h3>
                      <div className="mt-0.5 font-mono-tabular text-[10px] text-[#d9c09a]">
                        {ch ? ch.name : 'Custom'}
                        {att ? ` · ${att.name}` : ''} · {pr ? pr.title : 'Custom Preset'}
                      </div>
                    </div>
                    {isActive && (
                      <span className="font-mono-tabular text-[10px] text-[#d47745]">
                        ACTIVE IN COMPOSER
                      </span>
                    )}
                  </div>

                  <div className="mt-3 space-y-1.5 text-[11px] text-[#b7c0c2]">
                    <p className="line-clamp-1">
                      <span className="font-mono-tabular text-[10px] text-[#929b9f]">
                        01 Quality:{' '}
                      </span>
                      {comp.fourBlocks.quality || '—'}
                    </p>
                    <p className="line-clamp-1">
                      <span className="font-mono-tabular text-[10px] text-[#929b9f]">
                        02 Char+Attire:{' '}
                      </span>
                      {comp.fourBlocks.characterAttire || '—'}
                    </p>
                    <p className="line-clamp-1">
                      <span className="font-mono-tabular text-[10px] text-[#929b9f]">03 BPE: </span>
                      {comp.fourBlocks.bpe || '—'}
                    </p>
                    <p className="line-clamp-1">
                      <span className="font-mono-tabular text-[10px] text-[#929b9f]">
                        04 BG+Light:{' '}
                      </span>
                      {comp.fourBlocks.bgLighting || '—'}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => loadCompositionIntoComposer(comp.id)}
                      className="inline-flex items-center gap-1 rounded border border-[#c56d40] bg-[#a95630] px-3 py-1.5 text-[11px] font-medium text-white hover:bg-[#bc6238]"
                    >
                      <Edit3 className="h-3 w-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard
                          ?.writeText(combineFourBlocks(comp.fourBlocks))
                          .then(() => showToast(`Copied "${comp.title}" prompt`));
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-[11px] text-[#d8ddde] hover:bg-[#343b3f]"
                    >
                      <Copy className="h-3 w-3" />
                      Copy Prompt
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(comp)}
                      className="inline-flex items-center gap-1 rounded border border-[#485055] bg-transparent px-3 py-1.5 text-[11px] text-[#aab2b5] hover:border-red-500/60 hover:text-red-300"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="mt-4 rounded border border-[#76543d] bg-[#302720] px-4 py-2.5 text-[11px] text-[#e7c2a5]">
        Exact-string equality (`===`) governs Multi-Composer deduplication. Harmless whitespace or
        case differences create distinct compositions and never trigger Attire recognition merging.
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.title || ''}"?`}
        description="This deletes only this Multi-Composer composition. Your Characters, Attires, and Artwork assets remain untouched."
        confirmLabel="Delete Composition"
        danger
        onConfirm={() => {
          if (deleteTarget) deleteComposition(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmModal
        open={Boolean(pendingRestore)}
        title="Restore Multi-Composer Backup"
        description={`Validated ${pendingRestore?.length || 0} composition(s). Choose whether to merge them alongside your existing compositions or replace your current Multi-Composer list.`}
        confirmLabel="Merge Into Existing"
        cancelLabel="Cancel"
        onConfirm={() => {
          if (pendingRestore) importCompositionsBackup(pendingRestore, 'merge');
          setPendingRestore(null);
        }}
        onCancel={() => setPendingRestore(null)}
      />
    </div>
  );
}
