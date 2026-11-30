import { RecognitionPattern } from '../types';

/**
 * Splits prompt text by commas while preserving exact tag wording and original order.
 */
export function splitPromptTags(raw: string): string[] {
  return String(raw || '')
    .split(/[,，]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/**
 * Normalized comparison form used ONLY by Attire Recognition.
 * Tolerates extra spaces, missing spaces, and casing for comparison without altering stored tags.
 */
export function normalizeTagForComparison(tag: string): string {
  return tag.replace(/\s+/g, ' ').trim().toLowerCase();
}

export interface AttireSplitResult {
  characterTags: string[];
  attireTags: string[];
  startIndex: number;
  endIndex: number;
}

/**
 * Inclusive Start/End separation preserving exact tag order in both sections.
 */
export function separateAttireByBoundaries(
  tags: string[],
  startIdx: number,
  endIdx: number
): AttireSplitResult | null {
  if (!tags.length) return null;
  if (startIdx < 0 || endIdx < 0 || startIdx >= tags.length || endIdx >= tags.length) return null;

  const lo = Math.min(startIdx, endIdx);
  const hi = Math.max(startIdx, endIdx);

  const attireTags = tags.slice(lo, hi + 1);
  const characterTags = tags.filter((_, idx) => idx < lo || idx > hi);

  if (!attireTags.length) return null;

  return {
    characterTags,
    attireTags,
    startIndex: lo,
    endIndex: hi,
  };
}

export interface PatternMatchHit {
  pattern: RecognitionPattern;
  startIndex: number;
  endIndex: number;
}

export interface PatternRecognitionOutcome {
  status: 'recognized' | 'ambiguous' | 'none';
  bestMatch: PatternMatchHit | null;
  allMatches: PatternMatchHit[];
}

/**
 * Matches ordered contiguous sequences of normalized tags against learned Attire patterns.
 * Does NOT merge unrelated patterns or ignore meaningful tag differences.
 */
export function matchLearnedPatterns(
  rawTags: string[],
  patterns: RecognitionPattern[]
): PatternRecognitionOutcome {
  if (!rawTags.length || !patterns.length) {
    return { status: 'none', bestMatch: null, allMatches: [] };
  }

  const hay = rawTags.map(normalizeTagForComparison);
  const hits: PatternMatchHit[] = [];

  for (const pattern of patterns) {
    const needle = pattern.normalizedTags;
    if (!needle.length || needle.length > hay.length) continue;

    for (let i = 0; i <= hay.length - needle.length; i++) {
      let ok = true;
      for (let j = 0; j < needle.length; j++) {
        if (hay[i + j] !== needle[j]) {
          ok = false;
          break;
        }
      }
      if (ok) {
        hits.push({
          pattern,
          startIndex: i,
          endIndex: i + needle.length - 1,
        });
        break;
      }
    }
  }

  if (!hits.length) {
    return { status: 'none', bestMatch: null, allMatches: [] };
  }

  // Sort longest match first
  hits.sort((a, b) => b.pattern.normalizedTags.length - a.pattern.normalizedTags.length);

  if (hits.length === 1) {
    return { status: 'recognized', bestMatch: hits[0], allMatches: hits };
  }

  // Check if top two matches have equal length or non-contained ambiguity
  const topLen = hits[0].pattern.normalizedTags.length;
  const tiedTop = hits.filter((h) => h.pattern.normalizedTags.length === topLen);
  if (tiedTop.length > 1) {
    return { status: 'ambiguous', bestMatch: null, allMatches: hits };
  }

  // Even if one is longer, if another distinct pattern matched elsewhere (non-overlapping), flag ambiguous for confirmation
  const top = hits[0];
  const disjointOther = hits.some(
    (h, idx) =>
      idx > 0 && (h.endIndex < top.startIndex || h.startIndex > top.endIndex)
  );
  if (disjointOther) {
    return { status: 'ambiguous', bestMatch: null, allMatches: hits };
  }

  return { status: 'recognized', bestMatch: top, allMatches: hits };
}

/**
 * Multi-Composer exact-string deduplication.
 * Intentionally strict: never uses Attire recognition normalization.
 */
export function exactCompositionEqual(a: string, b: string): boolean {
  return a === b;
}
