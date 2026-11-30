import { FourBlocks, FullPreset, MatchStatus } from '../types';
import { normalizeTagForComparison, splitPromptTags } from './recognition';

/**
 * Universal Four-Block order:
 * 1. QUALITY
 * 2. CHARACTER + ATTIRE
 * 3. BODY + POSE + EXPRESSION (BPE)
 * 4. BACKGROUND + LIGHTING
 */
export function combineFourBlocks(blocks: FourBlocks): string {
  const ordered = [
    blocks.quality.trim(),
    blocks.characterAttire.trim(),
    blocks.bpe.trim(),
    blocks.bgLighting.trim(),
  ].filter(Boolean);
  return ordered.join('\nBREAK\n');
}

const QUALITY_HINTS = new Set([
  'masterpiece',
  'best quality',
  'high quality',
  'ultra-detailed',
  'ultra detailed',
  'highly detailed',
  'absurdres',
  'highres',
  'sharp focus',
  'newest',
  'year 2024',
  'year 2025',
  'anime style',
  'clean lineart',
  'vivid detail',
]);

const BG_HINTS = [
  'background',
  'lighting',
  'sunlight',
  'moonlight',
  'studio',
  'backdrop',
  'city',
  'rooftop',
  'sky',
  'indoors',
  'outdoors',
  'rim light',
  'key light',
  'fill light',
  'depth of field',
  'bokeh',
  'blue hour',
  'sunset',
  'dawn',
  'shadow',
  'atmosphere',
  'cinematic lighting',
];

const BPE_HINTS = [
  'standing',
  'sitting',
  'fighting',
  'portrait',
  'close-up',
  'closeup',
  'full body',
  'upper body',
  'cowboy shot',
  'smiling',
  'smile',
  'looking at viewer',
  'looking away',
  'confident',
  'crossed arms',
  'dynamic pose',
  'action pose',
  'relaxed',
  'expression',
  'blush',
  'serious',
  'grin',
  'leaning',
  'walking',
  'floating',
];

/**
 * Parses an extracted original prompt into the 4-block working structure
 * WITHOUT modifying the source prompt string.
 */
export function parsePromptToFourBlocks(rawPrompt: string): FourBlocks {
  const trimmed = (rawPrompt || '').trim();
  if (!trimmed) {
    return { quality: '', characterAttire: '', bpe: '', bgLighting: '' };
  }

  // If BREAK separators exist, map directly by canonical block positions
  if (/\bBREAK\b/i.test(trimmed)) {
    const parts = trimmed.split(/\s*\bBREAK\b\s*/i).map((p) => p.replace(/^,\s*|,\s*$/g, '').trim());
    if (parts.length >= 4) {
      return {
        quality: parts[0] || '',
        characterAttire: parts[1] || '',
        bpe: parts[2] || '',
        bgLighting: parts.slice(3).join(', '),
      };
    }
    if (parts.length === 3) {
      return {
        quality: parts[0] || '',
        characterAttire: parts[1] || '',
        bpe: parts[2] || '',
        bgLighting: '',
      };
    }
    if (parts.length === 2) {
      return {
        quality: parts[0] || '',
        characterAttire: parts[1] || '',
        bpe: '',
        bgLighting: '',
      };
    }
  }

  // Heuristic separation for flat comma-separated prompts
  const tags = splitPromptTags(trimmed);
  const quality: string[] = [];
  const characterAttire: string[] = [];
  const bpe: string[] = [];
  const bgLighting: string[] = [];

  for (const tag of tags) {
    const clean = stripWeightWrapper(tag).toLowerCase();
    if (QUALITY_HINTS.has(clean) || clean.includes('quality') || clean.includes('score_')) {
      quality.push(tag);
    } else if (BG_HINTS.some((h) => clean.includes(h))) {
      bgLighting.push(tag);
    } else if (BPE_HINTS.some((h) => clean.includes(h))) {
      bpe.push(tag);
    } else {
      characterAttire.push(tag);
    }
  }

  return {
    quality: quality.join(', '),
    characterAttire: characterAttire.join(', '),
    bpe: bpe.join(', '),
    bgLighting: bgLighting.join(', '),
  };
}

/**
 * Strips ComfyUI/A1111 outer weight wrappers like `(videl (dragon ball):1.4)`
 * ONLY on a temporary string for character/franchise parsing or BPE normalization.
 */
export function stripWeightWrapper(tag: string): string {
  let s = tag.trim();
  let changed = true;
  while (changed) {
    changed = false;
    if (s.startsWith('(') && s.endsWith(')')) {
      let depth = 0;
      let balancedOuter = true;
      for (let i = 0; i < s.length; i++) {
        if (i > 0 && s[i - 1] === '\\') continue;
        if (s[i] === '(') depth++;
        else if (s[i] === ')') {
          depth--;
          if (depth === 0 && i < s.length - 1) {
            balancedOuter = false;
            break;
          }
        }
      }
      if (balancedOuter && depth === 0) {
        s = s.slice(1, -1).trim();
        changed = true;
      }
    }
    const weightMatch = s.match(/^(.*):\s*[-+]?\d+(?:\.\d+)?$/);
    if (weightMatch) {
      s = weightMatch[1].trim();
      changed = true;
    }
  }
  return s.replace(/\\([()])/g, '$1').trim();
}

function toDisplayTitle(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export interface CharacterFranchiseProposal {
  characterName: string;
  franchiseName: string;
  confidence: 'recognized' | 'suggested' | 'unknown';
}

/**
 * Derives proposed Character + Franchise from tags such as:
 * `videl (dragon ball)` or `(videl (dragon ball):1.4)`
 */
export function parseCharacterAndFranchiseFromTags(
  tagsText: string,
  knownCharacters: Array<{ name: string; franchiseName: string }> = []
): CharacterFranchiseProposal {
  const tags = splitPromptTags(tagsText);

  for (const rawTag of tags) {
    const stripped = stripWeightWrapper(rawTag);
    const match = stripped.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
    if (match) {
      const charPart = toDisplayTitle(match[1]);
      const franPart = toDisplayTitle(match[2]);
      if (charPart && franPart) {
        const isKnown = knownCharacters.some(
          (k) =>
            k.name.toLowerCase() === charPart.toLowerCase() &&
            k.franchiseName.toLowerCase() === franPart.toLowerCase()
        );
        return {
          characterName: charPart,
          franchiseName: franPart,
          confidence: isKnown ? 'recognized' : 'suggested',
        };
      }
    }
  }

  for (const rawTag of tags) {
    const stripped = stripWeightWrapper(rawTag).toLowerCase();
    const known = knownCharacters.find((k) => k.name.toLowerCase() === stripped);
    if (known) {
      return {
        characterName: known.name,
        franchiseName: known.franchiseName,
        confidence: 'recognized',
      };
    }
  }

  return {
    characterName: '',
    franchiseName: '',
    confidence: 'unknown',
  };
}

/**
 * Normalizes Full Preset titles for logical folder grouping:
 * `standing`, `Standing 1`, `standing_2` -> `standing`
 */
export function normalizePresetGroupKey(title: string): string {
  const cleaned = (title || '')
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+\d+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'general';
}

export function formatPresetGroupTitle(groupKey: string): string {
  return toDisplayTitle(groupKey || 'General');
}

export interface BpeMatchResult {
  status: MatchStatus;
  matchedPresetId: string | null;
  candidateIds: string[];
}

function normalizeBpeTag(tag: string): string {
  return normalizeTagForComparison(stripWeightWrapper(tag).replace(/_/g, ' '));
}

function extractNormalizedBpeTags(text: string): string[] {
  const rawTags = splitPromptTags(text);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawTags) {
    const norm = normalizeBpeTag(raw);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out;
}

/**
 * Matches Character Artwork's BPE block against Full Presets using BPE content ONLY.
 * Tolerates weights `(tag:1.1)`, underscores `looking_at_viewer`, tag reordering,
 * and ranks specificity so a full-detail preset unambiguously beats a tiny generic subset.
 * Never infers from character name, franchise name, or preset title.
 */
export function matchBpeToPresets(bpeText: string, presets: FullPreset[]): BpeMatchResult {
  const artworkTags = extractNormalizedBpeTags(bpeText);
  if (!artworkTags.length || !presets.length) {
    return { status: 'unmatched', matchedPresetId: null, candidateIds: [] };
  }

  const exactOrderedMatches: string[] = [];
  const exactSetMatches: string[] = [];
  const scoredHits: Array<{
    id: string;
    matchedCount: number;
    f1: number;
    isSubset: boolean;
    combinedScore: number;
  }> = [];

  const artworkJoined = artworkTags.join('|');
  const artworkSorted = [...artworkTags].sort().join('|');
  const artworkSet = new Set(artworkTags);

  for (const preset of presets) {
    const presetTags = extractNormalizedBpeTags(preset.bpe);
    if (!presetTags.length) continue;

    if (presetTags.join('|') === artworkJoined) {
      exactOrderedMatches.push(preset.id);
      continue;
    }

    if (
      presetTags.length === artworkTags.length &&
      [...presetTags].sort().join('|') === artworkSorted
    ) {
      exactSetMatches.push(preset.id);
      continue;
    }

    const matchedCount = presetTags.filter((t) => artworkSet.has(t)).length;
    const isSubset = matchedCount === presetTags.length && presetTags.length >= 2;
    const recall = matchedCount / presetTags.length;
    const precision = matchedCount / artworkTags.length;
    const f1 = recall + precision > 0 ? (2 * recall * precision) / (recall + precision) : 0;

    if (matchedCount >= 2 && (isSubset || f1 >= 0.65)) {
      scoredHits.push({
        id: preset.id,
        matchedCount,
        f1,
        isSubset,
        combinedScore: matchedCount + f1 * 2 + (isSubset ? 0.5 : 0),
      });
    }
  }

  // 1. Exact ordered match
  if (exactOrderedMatches.length === 1) {
    return {
      status: 'matched',
      matchedPresetId: exactOrderedMatches[0],
      candidateIds: exactOrderedMatches,
    };
  }
  if (exactOrderedMatches.length > 1) {
    return {
      status: 'ambiguous',
      matchedPresetId: null,
      candidateIds: exactOrderedMatches,
    };
  }

  // 2. Exact unordered tag-set match
  if (exactSetMatches.length === 1) {
    return {
      status: 'matched',
      matchedPresetId: exactSetMatches[0],
      candidateIds: exactSetMatches,
    };
  }
  if (exactSetMatches.length > 1) {
    return {
      status: 'ambiguous',
      matchedPresetId: null,
      candidateIds: exactSetMatches,
    };
  }

  // 3. Specificity-ranked subset & high-overlap match (more matching tags + higher F1 wins unless tied)
  if (scoredHits.length > 0) {
    scoredHits.sort(
      (a, b) =>
        b.combinedScore - a.combinedScore ||
        b.matchedCount - a.matchedCount ||
        b.f1 - a.f1
    );
    const bestScore = scoredHits[0].combinedScore;
    const topTied = scoredHits.filter((h) => Math.abs(h.combinedScore - bestScore) < 0.03);
    if (topTied.length === 1) {
      return {
        status: 'matched',
        matchedPresetId: topTied[0].id,
        candidateIds: [topTied[0].id],
      };
    }
    return {
      status: 'ambiguous',
      matchedPresetId: null,
      candidateIds: topTied.map((h) => h.id),
    };
  }

  return { status: 'unmatched', matchedPresetId: null, candidateIds: [] };
}
