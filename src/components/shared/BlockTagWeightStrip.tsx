import React, { useMemo, useState } from 'react';
import { Minus, Plus, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { FourBlocks } from '../../types';
import {
  clampTagWeight,
  DEFAULT_CHARACTER_WEIGHT,
  formatWeightNumber,
  listEditableBlockTags,
  MAX_TAG_WEIGHT,
  MIN_TAG_WEIGHT,
  updateTagWeightInBlock,
  WEIGHT_STEP,
} from '../../utils/promptWeighting';

interface BlockTagWeightStripProps {
  blockKey: keyof FourBlocks;
  blockText: string;
  onChangeBlockText: (nextText: string) => void;
  characterName?: string | null;
  franchiseName?: string | null;
  attireTagsText?: string | null;
  compact?: boolean;
}

const ROLE_STYLES: Record<string, string> = {
  count: 'border-[#4b5a63] bg-[#1e262b] text-[#9eb4bf]',
  identity: 'border-[#c56d40]/70 bg-[#3a261d] text-[#f2b88f]',
  descriptive: 'border-[#3e474b] bg-[#1d2224] text-[#cbd1d2]',
  attire: 'border-[#4d5b49] bg-[#212b20] text-[#b8d4ad]',
};

const ROLE_LABELS: Record<string, string> = {
  count: 'COUNT',
  identity: 'CHAR',
  descriptive: 'DESC',
  attire: 'ATTIRE',
};

export function BlockTagWeightStrip({
  blockKey,
  blockText,
  onChangeBlockText,
  characterName,
  franchiseName,
  attireTagsText,
  compact = false,
}: BlockTagWeightStripProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const tags = useMemo(
    () =>
      listEditableBlockTags(blockText, blockKey, {
        characterName,
        franchiseName,
        attireTagsText,
      }),
    [attireTagsText, blockKey, blockText, characterName, franchiseName]
  );

  if (!tags.length) return null;

  const activeTag =
    selectedIdx !== null && selectedIdx >= 0 && selectedIdx < tags.length
      ? tags[selectedIdx]
      : null;

  const currentWeight = activeTag?.weight ?? 1.0;

  return (
    <div className={compact ? 'mt-1.5' : 'mt-2 border-t border-[#2b3235] pt-2'}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 font-mono-tabular text-[9px] uppercase tracking-wider text-[#8d9699]">
          <SlidersHorizontal className="h-2.5 w-2.5 text-[#d47745]" />
          Individual Tag Weights (click tag to adjust)
        </span>
        {activeTag && (
          <button
            type="button"
            onClick={() => setSelectedIdx(null)}
            className="font-mono-tabular text-[9px] text-[#929b9f] hover:text-white"
          >
            Done
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1">
        {tags.map((tag) => {
          const isSelected = activeTag?.index === tag.index;
          const isWeighted = tag.weight !== null && Math.abs(tag.weight - 1) >= 0.005;
          const roleClass = tag.role
            ? ROLE_STYLES[tag.role] || ROLE_STYLES.descriptive
            : 'border-[#3e474b] bg-[#1d2224] text-[#cbd1d2]';

          return (
            <button
              key={`${blockKey}-${tag.index}-${tag.displayBody}`}
              type="button"
              onClick={() => setSelectedIdx(isSelected ? null : tag.index)}
              title={
                isWeighted
                  ? `${tag.displayBody} (weight ${formatWeightNumber(tag.weight!)}) — click to adjust`
                  : `${tag.displayBody} — click to weight`
              }
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] transition-colors ${roleClass} ${
                isSelected ? 'ring-1 ring-[#d47745]' : 'hover:border-[#707b80]'
              }`}
            >
              {tag.role && (
                <span className="font-mono-tabular text-[8px] opacity-75">
                  {ROLE_LABELS[tag.role]}
                </span>
              )}
              <span className="max-w-[200px] truncate">{tag.displayBody}</span>
              {isWeighted && (
                <span className="rounded bg-black/35 px-1 font-mono-tabular text-[9px] font-semibold text-[#f1a875]">
                  {formatWeightNumber(tag.weight!)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeTag && (
        <div
          data-testid={`tag-weight-editor-${blockKey}`}
          className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded border border-[#4a392d] bg-[#1c1a18] px-2.5 py-1.5"
        >
          <div className="min-w-0 flex-1">
            <span className="font-mono-tabular text-[9px] uppercase text-[#d9c09a]">
              Editing tag:
            </span>{' '}
            <span className="truncate text-[11px] font-medium text-[#e7e9e8]">
              {activeTag.displayBody}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-label={`Decrease weight for ${activeTag.displayBody}`}
              onClick={() => {
                const next = clampTagWeight(currentWeight - WEIGHT_STEP);
                onChangeBlockText(updateTagWeightInBlock(blockText, activeTag.index, next));
              }}
              className="rounded border border-[#485055] bg-[#2a3033] p-1 text-[#d8ddde] hover:bg-[#343b3f]"
            >
              <Minus className="h-3 w-3" />
            </button>
            <input
              type="number"
              aria-label={`Weight value for ${activeTag.displayBody}`}
              min={MIN_TAG_WEIGHT}
              max={MAX_TAG_WEIGHT}
              step={WEIGHT_STEP}
              value={Number(currentWeight.toFixed(2))}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (!Number.isFinite(parsed)) return;
                const next = Math.abs(parsed - 1) < 0.005 ? null : clampTagWeight(parsed);
                onChangeBlockText(updateTagWeightInBlock(blockText, activeTag.index, next));
              }}
              className="w-16 rounded border border-[#485055] bg-[#15191b] px-1.5 py-0.5 text-center font-mono-tabular text-[11px] text-[#e7e9e8] outline-none focus:border-[#d47745]"
            />
            <button
              type="button"
              aria-label={`Increase weight for ${activeTag.displayBody}`}
              onClick={() => {
                const next = clampTagWeight(currentWeight + WEIGHT_STEP);
                onChangeBlockText(updateTagWeightInBlock(blockText, activeTag.index, next));
              }}
              className="rounded border border-[#485055] bg-[#2a3033] p-1 text-[#d8ddde] hover:bg-[#343b3f]"
            >
              <Plus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeBlockText(
                  updateTagWeightInBlock(blockText, activeTag.index, DEFAULT_CHARACTER_WEIGHT)
                )
              }
              className="rounded border border-[#594638] bg-[#302720] px-2 py-0.5 font-mono-tabular text-[10px] text-[#f1a875] hover:bg-[#3e3229]"
            >
              {DEFAULT_CHARACTER_WEIGHT}
            </button>
            <button
              type="button"
              onClick={() =>
                onChangeBlockText(updateTagWeightInBlock(blockText, activeTag.index, null))
              }
              disabled={activeTag.weight === null}
              title="Reset tag to unweighted (1.0)"
              className="inline-flex items-center gap-1 rounded border border-[#485055] bg-[#2a3033] px-2 py-0.5 text-[10px] text-[#d8ddde] hover:bg-[#343b3f] disabled:opacity-40"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              Clear (1.0)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
