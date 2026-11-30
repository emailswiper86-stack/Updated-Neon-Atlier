import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Download,
  Plus,
  Sparkles,
  Upload,
  UploadCloud,
  UserCheck,
} from 'lucide-react';
import { AssetCategory, FourBlocks, SourceMetadata } from '../../types';
import { ImportCommitItem, useAtelierStore } from '../../store/useAtelierStore';
import { parseImportedImageFile } from '../../utils/pngParser';
import {
  parseCharacterAndFranchiseFromTags,
  parsePromptToFourBlocks,
} from '../../utils/promptEngine';
import {
  matchLearnedPatterns,
  separateAttireByBoundaries,
  splitPromptTags,
} from '../../utils/recognition';
import { AssetImage } from '../shared/AssetImage';
import { ConfirmModal } from '../shared/ConfirmModal';
import { FocalPointPickerModal } from '../shared/FocalPointPickerModal';
import { autoDetectFocusForImageUrl } from '../../utils/autoFocus';
import { findExistingCharacterMatchForImport } from '../../utils/faceThumbnail';
import { classifyBlock02Tags, formatWeightNumber } from '../../utils/promptWeighting';

interface StagedImportRow extends ImportCommitItem {
  selected: boolean;
  confidence: 'recognized' | 'suggested' | 'unknown';
  tagTokens: string[];
  startIdx: number | null;
  endIdx: number | null;
  patternStatus: 'recognized' | 'ambiguous' | 'none';
  patternMessage: string;
  commitError: string | null;
}

const CATEGORIES: AssetCategory[] = [
  'Character Artwork',
  'Attire',
  'Full Preset',
  'Poses',
  'BPE',
  'BG + Lighting',
  'Quality',
];

export function ImportView() {
  const {
    state,
    commitBatchImport,
    exportStandardAssetLibrary,
    importStandardAssetLibrary,
    getCharacterCoverAsset,
    getCharacterCoverUrl,
    showToast,
    setStudioRoute,
  } = useAtelierStore();

  const [staged, setStaged] = useState<StagedImportRow[]>([]);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [bulkCategory, setBulkCategory] = useState<AssetCategory>('Character Artwork');
  const [isProcessingFiles, setIsProcessingFiles] = useState(false);
  const [isSavingBatch, setIsSavingBatch] = useState(false);
  const [focalPickerOpen, setFocalPickerOpen] = useState(false);
  const [pendingAssetExportPayload, setPendingAssetExportPayload] = useState<unknown | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const assetJsonInputRef = useRef<HTMLInputElement>(null);
  const hideImagesActive = Boolean(state.preferences.hideImagesActive);

  const knownCharLookup = useMemo(
    () =>
      state.characters.map((c) => ({
        name: c.name,
        franchiseName: state.franchises.find((f) => f.id === c.franchiseId)?.name || '',
      })),
    [state.characters, state.franchises]
  );

  const buildStagedRowFromParsed = (
    parsed: Awaited<ReturnType<typeof parseImportedImageFile>>,
    manualPromptOverride?: string
  ): StagedImportRow => {
    const promptToParse = manualPromptOverride ?? parsed.sourceMetadata.positivePrompt;
    const fourBlocks = parsePromptToFourBlocks(promptToParse);
    const charProposal = parseCharacterAndFranchiseFromTags(
      fourBlocks.characterAttire || promptToParse,
      knownCharLookup
    );

    const dup = state.artworks.find((a) => a.fileHash === parsed.fileHash);
    const tokens = splitPromptTags(fourBlocks.characterAttire || promptToParse);
    const patternOutcome = matchLearnedPatterns(tokens, state.patterns);

    let startIdx: number | null = null;
    let endIdx: number | null = null;
    let charOnly = fourBlocks.characterAttire;
    let attireTags = '';
    let attireName = '';
    let matchedPatternId: string | null = null;
    let patternMessage = 'No learned Attire pattern matched. Select Start and End tags if separating clothing.';

    if (patternOutcome.status === 'recognized' && patternOutcome.bestMatch) {
      startIdx = patternOutcome.bestMatch.startIndex;
      endIdx = patternOutcome.bestMatch.endIndex;
      const split = separateAttireByBoundaries(tokens, startIdx, endIdx);
      if (split) {
        charOnly = split.characterTags.join(', ');
        attireTags = split.attireTags.join(', ');
        attireName = patternOutcome.bestMatch.pattern.name;
        matchedPatternId = patternOutcome.bestMatch.pattern.id;
        patternMessage = `Recognized learned pattern "${patternOutcome.bestMatch.pattern.name}". Review highlighted range.`;
      }
    } else if (patternOutcome.status === 'ambiguous') {
      patternMessage = `Multiple learned patterns matched (${patternOutcome.allMatches
        .map((m) => m.pattern.name)
        .join(', ')}). Select Start/End tags manually to confirm.`;
    }

    const matchedExistingChar = !charProposal.franchiseName && charProposal.characterName
      ? findExistingCharacterMatchForImport({
          category: 'Character Artwork',
          characterName: charProposal.characterName,
          franchiseName: '',
          characters: state.characters,
          franchises: state.franchises,
        })
      : null;

    return {
      id: `imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      file: undefined,
      previewUrl: parsed.previewUrl,
      fileName: parsed.fileName,
      fileHash: parsed.fileHash,
      mimeType: parsed.mimeType,
      fileSize: parsed.fileSize,
      width: parsed.width,
      height: parsed.height,
      category: 'Character Artwork',
      sourceMetadata: parsed.sourceMetadata,
      fourBlocks,
      franchiseName: charProposal.franchiseName || matchedExistingChar?.franchise?.name || '',
      characterName: charProposal.characterName,
      characterTagsOnly: charOnly,
      attireName,
      attireTags,
      isOriginalAttire: false,
      saveRecognitionPattern: false,
      patternName: attireName,
      matchedPatternId,
      presetTitle: parsed.fileName.replace(/\.[^.]+$/, ''),
      presetLevel: 5,
      duplicateResolution: dup ? 'skip' : 'new',
      existingDuplicateId: dup?.id || null,
      replaceCharacterThumbnail: false,
      selected: true,
      confidence: charProposal.confidence,
      tagTokens: tokens,
      startIdx,
      endIdx,
      patternStatus: patternOutcome.status,
      patternMessage,
      commitError: null,
    };
  };

  const handleFilesAdded = async (files: FileList | File[]) => {
    const fileArr = Array.from(files).filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name));
    if (!fileArr.length) {
      showToast('Please select image files (PNG, JPG, WEBP)');
      return;
    }

    setIsProcessingFiles(true);
    const newRows: StagedImportRow[] = [];

    for (const file of fileArr) {
      try {
        const parsed = await parseImportedImageFile(file);
        const row = buildStagedRowFromParsed(parsed);
        row.file = parsed.imageBlob;
        const auto = await autoDetectFocusForImageUrl(row.previewUrl);
        row.faceFocus = auto.faceFocus;
        row.attireFocus = auto.attireFocus;
        row.faceFocusConfidence = auto.confidence;
        newRows.push(row);
      } catch (err) {
        const fallbackMeta: SourceMetadata = {
          positivePrompt: '',
          negativePrompt: '',
          model: '',
          sampler: '',
          steps: '',
          cfg: '',
          seed: '',
          scheduler: '',
          rawPromptJson: '',
          rawWorkflowJson: '',
          extractionStatus: 'error',
          extractionNote:
            err instanceof Error ? err.message : 'Unexpected failure parsing image file.',
        };
        const fallbackUrl = URL.createObjectURL(file);
        const auto = await autoDetectFocusForImageUrl(fallbackUrl);
        newRows.push({
          id: `imp-err-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          file,
          previewUrl: fallbackUrl,
          fileName: file.name,
          fileHash: `err-${file.name}-${file.size}`,
          mimeType: file.type || 'image/png',
          fileSize: file.size,
          width: 0,
          height: 0,
          category: 'Character Artwork',
          sourceMetadata: fallbackMeta,
          fourBlocks: { quality: '', characterAttire: '', bpe: '', bgLighting: '' },
          franchiseName: '',
          characterName: '',
          characterTagsOnly: '',
          attireName: '',
          attireTags: '',
          isOriginalAttire: false,
          saveRecognitionPattern: false,
          patternName: '',
          matchedPatternId: null,
          presetTitle: file.name.replace(/\.[^.]+$/, ''),
          presetLevel: 5,
          faceFocus: auto.faceFocus,
          attireFocus: auto.attireFocus,
          faceFocusConfidence: auto.confidence,
          duplicateResolution: 'new',
          existingDuplicateId: null,
          replaceCharacterThumbnail: false,
          selected: true,
          confidence: 'unknown',
          tagTokens: [],
          startIdx: null,
          endIdx: null,
          patternStatus: 'none',
          patternMessage: 'Enter a prompt manually to classify and separate Attire.',
          commitError: null,
        });
      }
    }

    setStaged((prev) => {
      const merged = [...prev, ...newRows];
      if (!focusedId && merged.length > 0) setFocusedId(merged[0].id);
      return merged;
    });
    setIsProcessingFiles(false);
  };

  const activeRow = useMemo(
    () => staged.find((r) => r.id === focusedId) || staged[0] || null,
    [focusedId, staged]
  );

  const activeExistingMatch = useMemo(() => {
    if (!activeRow) return null;
    return findExistingCharacterMatchForImport({
      category: activeRow.category,
      characterName: activeRow.characterName,
      franchiseName: activeRow.franchiseName,
      characters: state.characters,
      franchises: state.franchises,
    });
  }, [activeRow, state.characters, state.franchises]);

  const activeExistingCoverAsset = activeExistingMatch
    ? getCharacterCoverAsset(activeExistingMatch.character.id)
    : null;
  const activeExistingCoverUrl = activeExistingMatch
    ? getCharacterCoverUrl(activeExistingMatch.character.id)
    : '';

  const updateRow = (id: string, patch: Partial<StagedImportRow>) => {
    setStaged((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const setRowReplaceThumbnail = (rowId: string, characterId: string, replace: boolean) => {
    setStaged((prev) =>
      prev.map((r) => {
        if (r.id === rowId) {
          return { ...r, replaceCharacterThumbnail: replace };
        }
        if (replace) {
          const siblingMatch = findExistingCharacterMatchForImport({
            category: r.category,
            characterName: r.characterName,
            franchiseName: r.franchiseName,
            characters: state.characters,
            franchises: state.franchises,
          });
          if (siblingMatch?.character.id === characterId) {
            return { ...r, replaceCharacterThumbnail: false };
          }
        }
        return r;
      })
    );
  };

  const handleBoundaryClick = (row: StagedImportRow, idx: number) => {
    let nextStart = row.startIdx;
    let nextEnd = row.endIdx;
    if (nextStart === null || (nextStart !== null && nextEnd !== null)) {
      nextStart = idx;
      nextEnd = null;
      updateRow(row.id, {
        startIdx: nextStart,
        endIdx: null,
        attireTags: '',
        characterTagsOnly: row.tagTokens.join(', '),
      });
      return;
    }

    nextEnd = idx;
    const split = separateAttireByBoundaries(row.tagTokens, nextStart, nextEnd);
    if (!split) return;
    const attireStr = split.attireTags.join(', ');
    updateRow(row.id, {
      startIdx: split.startIndex,
      endIdx: split.endIndex,
      characterTagsOnly: split.characterTags.join(', '),
      attireTags: attireStr,
      attireName: row.attireName || split.attireTags.slice(0, 2).join(' '),
      patternName: row.patternName || split.attireTags.slice(0, 2).join(' '),
    });
  };

  const handleManualPromptChange = (row: StagedImportRow, newPrompt: string) => {
    const fourBlocks = parsePromptToFourBlocks(newPrompt);
    const charProposal = parseCharacterAndFranchiseFromTags(
      fourBlocks.characterAttire || newPrompt,
      knownCharLookup
    );
    const tokens = splitPromptTags(fourBlocks.characterAttire || newPrompt);
    const patOutcome = matchLearnedPatterns(tokens, state.patterns);

    let startIdx: number | null = null;
    let endIdx: number | null = null;
    let charOnly = fourBlocks.characterAttire;
    let attireTags = '';
    let matchedPatternId: string | null = null;

    if (patOutcome.status === 'recognized' && patOutcome.bestMatch) {
      startIdx = patOutcome.bestMatch.startIndex;
      endIdx = patOutcome.bestMatch.endIndex;
      const split = separateAttireByBoundaries(tokens, startIdx, endIdx);
      if (split) {
        charOnly = split.characterTags.join(', ');
        attireTags = split.attireTags.join(', ');
        matchedPatternId = patOutcome.bestMatch.pattern.id;
      }
    }

    updateRow(row.id, {
      sourceMetadata: { ...row.sourceMetadata, positivePrompt: newPrompt },
      fourBlocks,
      tagTokens: tokens,
      startIdx,
      endIdx,
      characterTagsOnly: charOnly,
      attireTags,
      matchedPatternId,
      franchiseName: row.franchiseName || charProposal.franchiseName,
      characterName: row.characterName || charProposal.characterName,
      confidence: charProposal.confidence,
    });
  };

  const applyBulkCategory = () => {
    setStaged((prev) =>
      prev.map((r) => (r.selected ? { ...r, category: bulkCategory } : r))
    );
    showToast(`Applied "${bulkCategory}" to selected items`);
  };

  const handleCommitBatch = async () => {
    const selectedRows = staged.filter((r) => r.selected);
    if (!selectedRows.length) {
      showToast('Select at least one image to import');
      return;
    }

    setIsSavingBatch(true);
    const res = await commitBatchImport(selectedRows);
    setIsSavingBatch(false);

    const errorMap = new Map(res.errors.map((e) => [e.itemId, e.message]));
    const doneSet = new Set([...res.succeededIds, ...res.skippedIds]);

    // Keep only failed items so user can recover without re-importing!
    setStaged((prev) =>
      prev
        .filter((r) => !doneSet.has(r.id))
        .map((r) =>
          errorMap.has(r.id) ? { ...r, commitError: errorMap.get(r.id) || 'Failed' } : r
        )
    );

    if (!res.errors.length && res.succeededIds.length > 0 && staged.length === selectedRows.length) {
      setFocusedId(null);
    }
  };

  const isBatchMode = staged.length > 1;

  return (
    <div className="mx-auto max-w-[1440px] px-5 py-6 pb-14">
      <div className="mb-1 font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#d47745]">
        TOOLS / IMPORT & RECOGNITION
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#e7e9e8]">
            Import, ComfyUI Extraction & Attire Recognition
          </h1>
          <p className="mt-1 text-xs text-[#929b9f]">
            Drop one or many PNG/image files. Embedded ComfyUI metadata is extracted cleanly,
            organized into 4 blocks, and separated into Character identity vs Attire without
            altering your original prompt.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {staged.length > 0 && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-xs text-[#d8ddde] hover:bg-[#343b3f]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add More Files
            </button>
          )}
          <button
            type="button"
            onClick={() => setStudioRoute('assets')}
            className="rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-xs text-[#d8ddde] hover:bg-[#343b3f]"
          >
            Open Asset Manager
          </button>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files?.length) handleFilesAdded(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        className={`mt-5 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
          dragOver
            ? 'border-[#d47745] bg-[#302923]'
            : 'border-[#3b4448] bg-[#202527] hover:border-[#556168]'
        }`}
      >
        <UploadCloud className="h-7 w-7 text-[#d47745]" />
        <p className="mt-2 text-sm font-medium text-[#e7e9e8]">
          {isProcessingFiles
            ? 'Inspecting images and extracting ComfyUI chunks…'
            : 'Drag & drop single or bulk images here, or click to select'}
        </p>
        <p className="mt-1 font-mono-tabular text-[11px] text-[#929b9f]">
          PNG ComfyUI tEXt/iTXt/zTXt chunks · Automatic 4-block parsing · Weighted tag recognition
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) handleFilesAdded(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {staged.length > 0 && (
        <div className="mt-5 grid grid-cols-1 gap-5 xl:grid-cols-[360px_1fr]">
          {/* Left Batch Queue & Bulk Actions */}
          <div className="space-y-3">
            <div className="rounded-lg border border-[#3b4448] bg-[#202527] p-3.5">
              <div className="flex items-center justify-between">
                <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#d9c09a]">
                  {isBatchMode ? `BATCH REVIEW (${staged.length} FILES)` : 'STAGED IMPORT (1 FILE)'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStaged([]);
                    setFocusedId(null);
                  }}
                  className="text-[11px] text-[#929b9f] hover:text-white"
                >
                  Clear All
                </button>
              </div>

              {/* Bulk Classification Controls */}
              {isBatchMode && (
                <div className="mt-3 space-y-2 border-t border-[#343d40] pt-3">
                  <div className="flex items-center gap-2">
                    <select
                      value={bulkCategory}
                      onChange={(e) => setBulkCategory(e.target.value as AssetCategory)}
                      className="na-select flex-1 rounded border border-[#4a5459] bg-[#242a2d] px-2.5 py-1.5 text-xs text-[#e7e9e8]"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={applyBulkCategory}
                      className="rounded border border-[#485055] bg-[#2a3033] px-2.5 py-1.5 text-[11px] text-[#d8ddde] hover:bg-[#343b3f]"
                    >
                      Apply to Selected
                    </button>
                  </div>
                </div>
              )}

              {/* Item List */}
              <div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1">
                {staged.map((row) => {
                  const isFocus = activeRow?.id === row.id;
                  const rowExistingMatch = findExistingCharacterMatchForImport({
                    category: row.category,
                    characterName: row.characterName,
                    franchiseName: row.franchiseName,
                    characters: state.characters,
                    franchises: state.franchises,
                  });
                  return (
                    <div
                      key={row.id}
                      onClick={() => setFocusedId(row.id)}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-md border p-2 transition-colors ${
                        isFocus
                          ? 'border-[#d47745] bg-[#302923]'
                          : 'border-[#343d40] bg-[#171c1e] hover:border-[#485055]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => updateRow(row.id, { selected: e.target.checked })}
                        className="accent-[#d47745]"
                      />
                      {!hideImagesActive && (
                        <div className="h-11 w-9 shrink-0 overflow-hidden rounded bg-[#131618]">
                          <AssetImage
                            src={row.previewUrl}
                            alt={row.fileName}
                            faceFocus={row.faceFocus}
                            attireFocus={row.attireFocus}
                            framing={
                              row.category === 'Attire'
                                ? 'attire'
                                : row.category === 'Character Artwork'
                                ? 'character'
                                : 'contain'
                            }
                          />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-[#e7e9e8]">
                          {row.fileName}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono-tabular text-[10px]">
                          <span className="text-[#d9c09a]">{row.category}</span>
                          <span>·</span>
                          <span
                            className={
                              row.confidence === 'recognized'
                                ? 'text-emerald-400'
                                : row.confidence === 'suggested'
                                ? 'text-amber-300'
                                : 'text-[#929b9f]'
                            }
                          >
                            {row.confidence.toUpperCase()}
                          </span>
                        </div>
                        {rowExistingMatch && (
                          <div className="mt-0.5 truncate font-mono-tabular text-[9px] text-sky-300">
                            EXISTING CHAR: {rowExistingMatch.character.name.toUpperCase()}
                            {rowExistingMatch.character.coverArtworkId
                              ? row.replaceCharacterThumbnail
                                ? ' · REPLACE THUMB'
                                : ' · KEEP THUMB'
                              : ' · SET THUMB'}
                          </div>
                        )}
                        {row.existingDuplicateId && (
                          <div className="mt-0.5 font-mono-tabular text-[9px] text-amber-300">
                            DUPLICATE HASH ({row.duplicateResolution.toUpperCase()})
                          </div>
                        )}
                        {row.commitError && (
                          <div className="mt-0.5 text-[10px] text-red-400">{row.commitError}</div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={isSavingBatch}
                onClick={handleCommitBatch}
                className="mt-4 w-full rounded-md border border-[#c56d40] bg-[#a95630] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#bc6238] disabled:opacity-50"
              >
                {isSavingBatch
                  ? 'Saving & Organizing…'
                  : `Confirm & Import Selected (${staged.filter((r) => r.selected).length})`}
              </button>
            </div>

            {/* Standard Asset Export / Import Note */}
            <div className="rounded-lg border border-[#3b4448] bg-[#202527] p-3.5">
              <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#d9c09a]">
                STANDARD ASSET EXPORT / IMPORT
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#929b9f]">
                Export or import standard library assets (artworks, characters, attires, presets,
                folders). Learned Attire Recognition knowledge is managed in Settings and excluded
                here.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={exportStandardAssetLibrary}
                  className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-[11px] text-[#e7e9e8] hover:border-[#d47745]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Assets
                </button>
                <button
                  type="button"
                  onClick={() => assetJsonInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-[11px] text-[#e7e9e8] hover:border-[#d47745]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Import Assets JSON
                </button>
              </div>
            </div>
          </div>

          {/* Right Detailed Inspector & Attire Boundary Picker for Focused Image */}
          {activeRow && (
            <div className="space-y-4">
              {/* Header + Extraction Status */}
              <div className="rounded-lg border border-[#3b4448] bg-[#202527] p-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-[176px_1fr]">
                  <div className="space-y-2">
                    {!hideImagesActive ? (
                      <div className="mx-auto aspect-[2/3] w-full max-w-[176px] overflow-hidden rounded border border-[#3a4145] bg-[#131618]">
                        <AssetImage
                          src={activeRow.previewUrl}
                          alt={activeRow.fileName}
                          faceFocus={activeRow.faceFocus}
                          attireFocus={activeRow.attireFocus}
                          framing={
                            activeRow.category === 'Attire'
                              ? 'attire'
                              : activeRow.category === 'Character Artwork'
                              ? 'character'
                              : 'contain'
                          }
                        />
                      </div>
                    ) : (
                      <div className="mx-auto flex aspect-[2/3] w-full max-w-[176px] items-center justify-center rounded border border-dashed border-[#3a4145] bg-[#131618] p-3 text-center text-[11px] text-[#899397]">
                        Preview hidden while Hide Images is active.
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setFocalPickerOpen(true)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-2.5 py-1.5 text-[11px] text-[#e7e9e8] hover:border-[#e58a42]"
                    >
                      <Crosshair className="h-3.5 w-3.5 text-[#e58a42]" />
                      Adjust Focus
                    </button>
                  </div>
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h2 className="text-base font-semibold text-[#e7e9e8]">
                          {activeRow.fileName}
                        </h2>
                        <div className="mt-0.5 font-mono-tabular text-[10px] text-[#929b9f]">
                          {activeRow.width} × {activeRow.height} ·{' '}
                          {(activeRow.fileSize / 1024).toFixed(1)} KB · {activeRow.mimeType}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-1 font-mono-tabular text-[10px] ${
                          activeRow.sourceMetadata.extractionStatus === 'success'
                            ? 'bg-emerald-950/60 text-emerald-300'
                            : activeRow.sourceMetadata.extractionStatus === 'error'
                            ? 'bg-red-950/60 text-red-300'
                            : 'bg-amber-950/60 text-amber-300'
                        }`}
                      >
                        {activeRow.sourceMetadata.extractionStatus === 'success' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <AlertTriangle className="h-3 w-3" />
                        )}
                        {activeRow.sourceMetadata.extractionStatus.toUpperCase()}
                      </span>
                    </div>

                    <p className="text-xs text-[#b7c0c2]">{activeRow.sourceMetadata.extractionNote}</p>

                    {activeRow.width > 0 &&
                      activeRow.height > 0 &&
                      activeRow.faceFocusConfidence === 'low' && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#e58a42]/60 bg-[#322419] p-2.5 text-xs text-[#f5d5bb]">
                          <div>
                            <strong className="text-[#f9dec7]">Where is the face?</strong>{' '}
                            Auto-detection had low confidence on this {activeRow.width}×{activeRow.height}{' '}
                            composition.
                          </div>
                          <button
                            type="button"
                            onClick={() => setFocalPickerOpen(true)}
                            className="inline-flex items-center gap-1 rounded border border-[#e58a42] bg-[#a95630] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#e58a42] hover:text-[#141214]"
                          >
                            <Crosshair className="h-3 w-3" />
                            Mark Face &amp; Attire
                          </button>
                        </div>
                      )}

                    {/* Duplicate Resolution Banner */}
                    {activeRow.existingDuplicateId && (
                      <div className="rounded border border-amber-500/60 bg-amber-950/35 p-2.5 text-xs text-amber-200">
                        <div className="font-medium">
                          Exact file duplicate detected in library. Choose how to proceed:
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {(
                            [
                              ['skip', 'Skip Import'],
                              ['keep-separate', 'Retain Separately'],
                              ['update-metadata', 'Update Metadata Only'],
                            ] as const
                          ).map(([mode, label]) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() =>
                                updateRow(activeRow.id, { duplicateResolution: mode })
                              }
                              className={`rounded border px-2.5 py-1 text-[11px] ${
                                activeRow.duplicateResolution === mode
                                  ? 'border-amber-400 bg-amber-700/60 text-white'
                                  : 'border-amber-600/50 bg-transparent text-amber-200'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Existing Character Notification & Opt-In Face Thumbnail Choice */}
                    {activeExistingMatch && (
                      <div
                        data-testid="existing-character-notice"
                        className="rounded border border-sky-500/55 bg-sky-950/30 p-3 text-xs text-sky-100"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 font-medium text-sky-200">
                            <UserCheck className="h-4 w-4 text-sky-400" />
                            <span>
                              Character already in library: {activeExistingMatch.character.name}
                              {activeExistingMatch.franchise
                                ? ` (${activeExistingMatch.franchise.name})`
                                : ''}
                            </span>
                          </div>
                          {activeExistingMatch.franchise &&
                            activeRow.franchiseName.trim() &&
                            activeRow.franchiseName.trim().toLowerCase() !==
                              activeExistingMatch.franchise.name.toLowerCase() && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateRow(activeRow.id, {
                                    franchiseName: activeExistingMatch.franchise!.name,
                                  })
                                }
                                className="rounded border border-sky-500/60 bg-sky-900/40 px-2 py-0.5 text-[10px] text-sky-200 hover:bg-sky-800/60"
                              >
                                Match Franchise ({activeExistingMatch.franchise.name})
                              </button>
                            )}
                        </div>

                        <p className="mt-1.5 text-[11px] leading-relaxed text-sky-200/90">
                          {activeExistingMatch.character.coverArtworkId
                            ? `${activeExistingMatch.character.name} has already been added. This image will be linked to the existing character without creating a duplicate. Keep the current face thumbnail or choose to replace it with this image.`
                            : `${activeExistingMatch.character.name} has already been added and currently has no face thumbnail set. This image will be linked without creating a duplicate character.`}
                        </p>

                        {activeExistingMatch.character.coverArtworkId &&
                          activeRow.duplicateResolution !== 'skip' && (
                            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 border-t border-sky-500/30 pt-2.5">
                              {!hideImagesActive && (
                                <div className="flex items-center gap-2.5">
                                  <div className="text-center">
                                    <div className="h-14 w-11 overflow-hidden rounded border border-[#485055] bg-[#131618]">
                                      <AssetImage
                                        src={activeExistingCoverUrl}
                                        alt="Current character thumbnail"
                                        framing="character"
                                        faceFocus={activeExistingCoverAsset?.faceFocus}
                                      />
                                    </div>
                                    <div className="mt-0.5 font-mono-tabular text-[9px] text-sky-300">
                                      Current
                                    </div>
                                  </div>
                                  <span className="font-mono-tabular text-[11px] text-sky-400">
                                    →
                                  </span>
                                  <div className="text-center">
                                    <div className="h-14 w-11 overflow-hidden rounded border border-[#485055] bg-[#131618]">
                                      <AssetImage
                                        src={activeRow.previewUrl}
                                        alt="New candidate thumbnail"
                                        framing="character"
                                        faceFocus={activeRow.faceFocus}
                                      />
                                    </div>
                                    <div className="mt-0.5 font-mono-tabular text-[9px] text-[#e58a42]">
                                      New
                                    </div>
                                  </div>
                                </div>
                              )}

                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRowReplaceThumbnail(
                                      activeRow.id,
                                      activeExistingMatch.character.id,
                                      false
                                    )
                                  }
                                  className={`rounded border px-2.5 py-1.5 text-[11px] transition-colors ${
                                    !activeRow.replaceCharacterThumbnail
                                      ? 'border-sky-400 bg-sky-700/60 font-medium text-white'
                                      : 'border-sky-600/50 bg-transparent text-sky-200 hover:bg-sky-900/40'
                                  }`}
                                >
                                  Keep Existing Thumbnail
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRowReplaceThumbnail(
                                      activeRow.id,
                                      activeExistingMatch.character.id,
                                      true
                                    )
                                  }
                                  className={`rounded border px-2.5 py-1.5 text-[11px] transition-colors ${
                                    activeRow.replaceCharacterThumbnail
                                      ? 'border-[#e58a42] bg-[#a95630] font-medium text-white'
                                      : 'border-[#c56d40]/60 bg-transparent text-[#f3c7a8] hover:bg-[#302720]'
                                  }`}
                                >
                                  Replace Face Thumbnail with This Image
                                </button>
                              </div>
                            </div>
                          )}
                      </div>
                    )}

                    {/* Classification & Assignment */}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <div>
                        <label className="block font-mono-tabular text-[10px] text-[#d9c09a]">
                          CLASSIFICATION
                        </label>
                        <select
                          value={activeRow.category}
                          onChange={(e) =>
                            updateRow(activeRow.id, {
                              category: e.target.value as AssetCategory,
                            })
                          }
                          className="na-select mt-1 w-full rounded border border-[#4a5459] bg-[#242a2d] px-2.5 py-1.5 text-xs text-[#e7e9e8]"
                        >
                          {CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      {activeRow.category === 'Full Preset' ? (
                        <>
                          <div>
                            <label className="block font-mono-tabular text-[10px] text-[#d9c09a]">
                              FULL PRESET TITLE
                            </label>
                            <input
                              type="text"
                              value={activeRow.presetTitle}
                              onChange={(e) =>
                                updateRow(activeRow.id, { presetTitle: e.target.value })
                              }
                              placeholder="e.g. Standing 1"
                              className="mt-1 w-full rounded border border-[#41494d] bg-[#171c1e] px-2.5 py-1.5 text-xs text-[#e7e9e8] outline-none focus:border-[#d47745]"
                            />
                          </div>
                          <div>
                            <label className="block font-mono-tabular text-[10px] text-[#d9c09a]">
                              PRESET LEVEL (1–20)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={20}
                              value={activeRow.presetLevel}
                              onChange={(e) =>
                                updateRow(activeRow.id, {
                                  presetLevel: Math.min(
                                    20,
                                    Math.max(1, Number(e.target.value) || 1)
                                  ),
                                })
                              }
                              className="mt-1 w-full rounded border border-[#41494d] bg-[#171c1e] px-2.5 py-1.5 text-xs text-[#e7e9e8] outline-none focus:border-[#d47745]"
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <label className="block font-mono-tabular text-[10px] text-[#d9c09a]">
                              FRANCHISE / WORLD
                            </label>
                            <input
                              type="text"
                              value={activeRow.franchiseName}
                              onChange={(e) =>
                                updateRow(activeRow.id, { franchiseName: e.target.value })
                              }
                              placeholder="e.g. Dragon Ball"
                              className="mt-1 w-full rounded border border-[#41494d] bg-[#171c1e] px-2.5 py-1.5 text-xs text-[#e7e9e8] outline-none focus:border-[#d47745]"
                            />
                          </div>
                          <div>
                            <label className="block font-mono-tabular text-[10px] text-[#d9c09a]">
                              CHARACTER NAME
                            </label>
                            <input
                              type="text"
                              value={activeRow.characterName}
                              onChange={(e) =>
                                updateRow(activeRow.id, { characterName: e.target.value })
                              }
                              placeholder="e.g. Videl"
                              className="mt-1 w-full rounded border border-[#41494d] bg-[#171c1e] px-2.5 py-1.5 text-xs text-[#e7e9e8] outline-none focus:border-[#d47745]"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Original Source Prompt (Manual Entry / Inspection) */}
              <div className="rounded-lg border border-[#3b4448] bg-[#202527] p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#d9c09a]">
                    ORIGINAL SOURCE PROMPT (PRESERVED VERBATIM)
                  </span>
                  <span className="font-mono-tabular text-[10px] text-[#929b9f]">
                    Model: {activeRow.sourceMetadata.model || '—'} · Steps:{' '}
                    {activeRow.sourceMetadata.steps || '—'} · CFG:{' '}
                    {activeRow.sourceMetadata.cfg || '—'}
                  </span>
                </div>
                <textarea
                  rows={3}
                  value={activeRow.sourceMetadata.positivePrompt}
                  onChange={(e) => handleManualPromptChange(activeRow, e.target.value)}
                  placeholder="Extracted ComfyUI positive prompt appears here, or paste prompt text manually if missing…"
                  className="w-full resize-y rounded border border-[#41494d] bg-[#171c1e] p-2.5 font-mono-tabular text-[11px] leading-relaxed text-[#e7e9e8] outline-none focus:border-[#d47745]"
                />
              </div>

              {/* Four-Block Working Representation Preview */}
              <div className="rounded-lg border border-[#3b4448] bg-[#202527] p-4">
                <div className="mb-2 font-mono-tabular text-[10px] uppercase tracking-wider text-[#d9c09a]">
                  ORGANIZED 4-BLOCK WORKING REPRESENTATION
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(
                    [
                      ['quality', '01 / QUALITY'],
                      ['characterAttire', '02 / CHARACTER + ATTIRE'],
                      ['bpe', '03 / BPE'],
                      ['bgLighting', '04 / BG + LIGHTING'],
                    ] as Array<[keyof FourBlocks, string]>
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label className="block font-mono-tabular text-[10px] text-[#e0b18e]">
                        {label}
                      </label>
                      <textarea
                        rows={2}
                        value={activeRow.fourBlocks[key]}
                        onChange={(e) => {
                          const nextBlocks = {
                            ...activeRow.fourBlocks,
                            [key]: e.target.value,
                          };
                          const patch: Partial<StagedImportRow> = { fourBlocks: nextBlocks };
                          if (key === 'characterAttire') {
                            patch.tagTokens = splitPromptTags(e.target.value);
                            patch.startIdx = null;
                            patch.endIdx = null;
                            patch.characterTagsOnly = e.target.value;
                            patch.attireTags = '';
                          }
                          updateRow(activeRow.id, patch);
                        }}
                        className="mt-1 w-full rounded border border-[#41494d] bg-[#171c1e] p-2 text-[11px] text-[#e7e9e8] outline-none focus:border-[#d47745]"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Attire Boundary Recognition Picker (for Character Artwork & Attire) */}
              {(activeRow.category === 'Character Artwork' ||
                activeRow.category === 'Attire') && (
                <div className="rounded-lg border border-[#3b4448] bg-[#202527] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 font-mono-tabular text-[10px] uppercase tracking-wider text-[#d47745]">
                        <Sparkles className="h-3.5 w-3.5" />
                        ATTIRE BOUNDARY RECOGNITION & OWNERSHIP SEPARATION
                      </div>
                      <p className="mt-1 text-xs text-[#929b9f]">
                        Click the first Attire tag (Start) and last Attire tag (End) to separate
                        clothing cleanly from Character identity.
                      </p>
                    </div>
                    {(activeRow.startIdx !== null || activeRow.endIdx !== null) && (
                      <button
                        type="button"
                        onClick={() =>
                          updateRow(activeRow.id, {
                            startIdx: null,
                            endIdx: null,
                            attireTags: '',
                            characterTagsOnly: activeRow.tagTokens.join(', '),
                          })
                        }
                        className="rounded border border-[#485055] bg-[#2a3033] px-2.5 py-1 text-[11px] text-[#d8ddde]"
                      >
                        Reset Boundaries
                      </button>
                    )}
                  </div>

                  <div className="mt-2 rounded border border-[#76543d] bg-[#302720] px-3 py-2 text-[11px] text-[#e7c2a5]">
                    {activeRow.patternMessage}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5 rounded-md border border-[#41494d] bg-[#171c1e] p-3">
                    {activeRow.tagTokens.length === 0 ? (
                      <span className="text-xs text-[#929b9f]">
                        No tags available in Block 02 yet.
                      </span>
                    ) : (
                      activeRow.tagTokens.map((tag, idx) => {
                        const lo =
                          activeRow.startIdx !== null && activeRow.endIdx !== null
                            ? Math.min(activeRow.startIdx, activeRow.endIdx)
                            : activeRow.startIdx;
                        const hi =
                          activeRow.startIdx !== null && activeRow.endIdx !== null
                            ? Math.max(activeRow.startIdx, activeRow.endIdx)
                            : activeRow.startIdx;
                        const inRange = lo !== null && hi !== null && idx >= lo && idx <= hi;
                        const isStart = idx === lo;
                        const isEnd = idx === hi && activeRow.endIdx !== null;

                        return (
                          <button
                            key={`${idx}-${tag}`}
                            type="button"
                            onClick={() => handleBoundaryClick(activeRow, idx)}
                            className={`rounded border px-2.5 py-1 font-mono-tabular text-[11px] transition-colors ${
                              inRange
                                ? 'border-[#bd7046] bg-[#493024] text-[#f3c7a8]'
                                : 'border-[#4b5559] bg-[#292f32] text-[#d5dcdd] hover:border-[#88959b]'
                            }`}
                          >
                            {isStart && (
                              <span className="mr-1 font-semibold text-[#f1a875]">START ·</span>
                            )}
                            {tag}
                            {isEnd && (
                              <span className="ml-1 font-semibold text-[#f1a875]">· END</span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Live Split Preview & Generic Tag Classification */}
                  <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
                    <div className="rounded border border-[#41494d] bg-[#171c1e] p-3">
                      <div className="font-mono-tabular text-[10px] text-[#d9a47f]">
                        CHARACTER-ONLY TAGS (IDENTITY + DESCRIPTIVE)
                      </div>
                      <p className="mt-1.5 break-words font-mono-tabular text-[11px] leading-relaxed text-[#d9dede]">
                        {activeRow.characterTagsOnly || '—'}
                      </p>
                    </div>
                    <div className="rounded border border-[#41494d] bg-[#171c1e] p-3">
                      <div className="font-mono-tabular text-[10px] text-[#d9a47f]">
                        SEPARATED ATTIRE TAGS
                      </div>
                      <p className="mt-1.5 break-words font-mono-tabular text-[11px] leading-relaxed text-[#d9dede]">
                        {activeRow.attireTags || 'Select Start and End tags above'}
                      </p>
                    </div>
                  </div>

                  {activeRow.fourBlocks.characterAttire.trim() && (
                    <div
                      data-testid="import-tag-classification"
                      className="mt-3 rounded border border-[#343d40] bg-[#171c1e] p-3"
                    >
                      <div className="mb-1.5 font-mono-tabular text-[10px] uppercase tracking-wider text-[#d9c09a]">
                        BLOCK 02 TAG ORGANIZATION (COUNT / IDENTITY / DESCRIPTIVE / ATTIRE)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {classifyBlock02Tags(activeRow.fourBlocks.characterAttire, {
                          characterName: activeRow.characterName,
                          franchiseName: activeRow.franchiseName,
                          attireTagsText: activeRow.attireTags,
                        }).map((t) => {
                          const badgeStyle =
                            t.role === 'identity'
                              ? 'border-[#c56d40]/70 bg-[#3a261d] text-[#f2b88f]'
                              : t.role === 'count'
                              ? 'border-[#4b5a63] bg-[#1e262b] text-[#9eb4bf]'
                              : t.role === 'attire'
                              ? 'border-[#4d5b49] bg-[#212b20] text-[#b8d4ad]'
                              : 'border-[#3e474b] bg-[#22272a] text-[#cbd1d2]';
                          const roleLabel =
                            t.role === 'identity'
                              ? 'CHAR'
                              : t.role === 'count'
                              ? 'COUNT'
                              : t.role === 'attire'
                              ? 'ATTIRE'
                              : 'DESC';
                          return (
                            <span
                              key={`cls-${t.index}-${t.rawTag}`}
                              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono-tabular text-[10px] ${badgeStyle}`}
                            >
                              <span className="text-[8px] opacity-75">{roleLabel}</span>
                              <span>{t.displayBody}</span>
                              {t.weight !== null && (
                                <span className="rounded bg-black/35 px-1 text-[9px] text-[#f1a875]">
                                  {formatWeightNumber(t.weight)}
                                </span>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {activeRow.attireTags && (
                    <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#343d40] pt-3 sm:grid-cols-2">
                      <div>
                        <label className="block font-mono-tabular text-[10px] text-[#d9c09a]">
                          ATTIRE RECORD NAME
                        </label>
                        <input
                          type="text"
                          value={activeRow.attireName}
                          onChange={(e) =>
                            updateRow(activeRow.id, { attireName: e.target.value })
                          }
                          placeholder="e.g. Casual Denim Jacket"
                          className="mt-1 w-full rounded border border-[#41494d] bg-[#171c1e] px-2.5 py-1.5 text-xs text-[#e7e9e8]"
                        />
                        <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-[#e7e9e8]">
                          <input
                            type="checkbox"
                            checked={activeRow.isOriginalAttire}
                            onChange={(e) =>
                              updateRow(activeRow.id, { isOriginalAttire: e.target.checked })
                            }
                            className="accent-emerald-500"
                          />
                          <span>
                            Mark as <strong className="text-emerald-400">ORIGINAL</strong> Attire
                            for {activeRow.characterName || 'this character'}
                          </span>
                        </label>
                      </div>
                      <div>
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-[#e7e9e8]">
                          <input
                            type="checkbox"
                            checked={activeRow.saveRecognitionPattern}
                            onChange={(e) =>
                              updateRow(activeRow.id, {
                                saveRecognitionPattern: e.target.checked,
                              })
                            }
                            className="accent-[#d47745]"
                          />
                          <span>Save ordered tag sequence as reusable Recognition Pattern</span>
                        </label>
                        {activeRow.saveRecognitionPattern && (
                          <input
                            type="text"
                            value={activeRow.patternName}
                            onChange={(e) =>
                              updateRow(activeRow.id, { patternName: e.target.value })
                            }
                            placeholder="Pattern name (e.g. Red Ribbon Denim)"
                            className="mt-2 w-full rounded border border-[#41494d] bg-[#171c1e] px-2.5 py-1.5 text-xs text-[#e7e9e8]"
                          />
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {!staged.length && (
        <div className="mt-6 rounded-lg border border-[#3b4448] bg-[#202527] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#d9c09a]">
                STANDARD ASSET LIBRARY EXPORT / IMPORT
              </div>
              <p className="mt-1 text-xs text-[#929b9f]">
                Export or import your regular asset library (artworks, characters, attires,
                presets, folders, and compositions). Learned Attire Recognition knowledge is
                preserved separately in Settings and excluded from standard asset transfers.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={exportStandardAssetLibrary}
                className="inline-flex items-center gap-1.5 rounded border border-[#c56d40] bg-[#a95630] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#bc6238]"
              >
                <Download className="h-3.5 w-3.5" />
                Export Standard Assets
              </button>
              <button
                type="button"
                onClick={() => assetJsonInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3.5 py-2 text-xs text-[#d8ddde] hover:bg-[#343b3f]"
              >
                <Upload className="h-3.5 w-3.5" />
                Import Assets JSON
              </button>
            </div>
          </div>
        </div>
      )}

      <input
        ref={assetJsonInputRef}
        type="file"
        accept=".json,application/json,text/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const parsed = JSON.parse(String(reader.result || '{}'));
              if (
                !parsed ||
                parsed.app !== 'Neon Atelier PRO' ||
                parsed.kind !== 'standard-asset-library'
              ) {
                throw new Error('File is not a supported Neon Atelier PRO standard asset export.');
              }
              setPendingAssetExportPayload(parsed);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Invalid asset export file.');
            }
          };
          reader.readAsText(file);
        }}
      />

      <ConfirmModal
        open={Boolean(pendingAssetExportPayload)}
        title="Import Standard Asset Library?"
        description="This replaces your current library assets with the exported asset package while keeping your Learned Attire Recognition patterns and UI preferences intact."
        confirmLabel="Import Assets"
        danger
        onConfirm={async () => {
          const payload = pendingAssetExportPayload;
          setPendingAssetExportPayload(null);
          if (!payload) return;
          try {
            await importStandardAssetLibrary(payload);
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Standard asset import failed.');
          }
        }}
        onCancel={() => setPendingAssetExportPayload(null)}
      />

      <FocalPointPickerModal
        open={focalPickerOpen && Boolean(activeRow)}
        imageUrl={activeRow?.previewUrl || ''}
        title={activeRow?.fileName || ''}
        width={activeRow?.width}
        height={activeRow?.height}
        initialMode={activeRow?.category === 'Attire' ? 'attire' : 'face'}
        initialFaceFocus={activeRow?.faceFocus}
        initialAttireFocus={activeRow?.attireFocus}
        faceConfidence={activeRow?.faceFocusConfidence}
        onSave={({ faceFocus, attireFocus }) => {
          if (activeRow) {
            updateRow(activeRow.id, { faceFocus, attireFocus, faceFocusConfidence: 'high' });
          }
          setFocalPickerOpen(false);
        }}
        onClose={() => setFocalPickerOpen(false)}
      />
    </div>
  );
}
