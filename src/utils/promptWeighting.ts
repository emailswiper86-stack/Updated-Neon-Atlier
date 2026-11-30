import { FourBlocks } from '../types';
import { normalizeTagForComparison, splitPromptTags } from './recognition';

export const DEFAULT_CHARACTER_WEIGHT = 1.4;
export const MIN_TAG_WEIGHT = 0.1;
export const MAX_TAG_WEIGHT = 2.5;
export const WEIGHT_STEP = 0.05;

export interface ParsedWeightedTag {
  rawTag: string;
  rawBody: string;
  displayBody: string;
  weight: number | null;
  isWrapped: boolean;
}

export type Block02TagRole = 'count' | 'identity' | 'descriptive' | 'attire';

export interface ClassifiedBlock02Tag extends ParsedWeightedTag {
  index: number;
  role: Block02TagRole;
}

export interface EditablePromptTag extends ParsedWeightedTag {
  index: number;
  role?: Block02TagRole;
}

export function clampTagWeight(weight: number): number {
  if (!Number.isFinite(weight)) return DEFAULT_CHARACTER_WEIGHT;
  const clamped = Math.min(MAX_TAG_WEIGHT, Math.max(MIN_TAG_WEIGHT, weight));
  return Math.round(clamped * 100) / 100;
}

export function formatWeightNumber(weight: number): string {
  const clamped = clampTagWeight(weight);
  return Number(clamped.toFixed(2)).toString();
}

function hasBalancedOuterParens(s: string): boolean {
  if (!s.startsWith('(') || !s.endsWith(')')) return false;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && s[i - 1] === '\\') continue;
    if (s[i] === '(') depth++;
    else if (s[i] === ')') {
      depth--;
      if (depth === 0 && i < s.length - 1) {
        return false;
      }
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

export function unescapePromptParens(text: string): string {
  return text.replace(/\\([()])/g, '$1').replace(/\s+/g, ' ').trim();
}

/**
 * Parses a prompt tag such as:
 * - `(android 18 \(dragon ball\):1.4)` -> rawBody `android 18 \(dragon ball\)`, weight `1.4`
 * - `android 18 \(dragon ball\)` -> rawBody `android 18 \(dragon ball\)`, weight `null`
 * - `(blonde hair:1.2)` -> rawBody `blonde hair`, weight `1.2`
 */
export function parseWeightedTag(rawTag: string): ParsedWeightedTag {
  const trimmed = String(rawTag || '').trim();
  if (!trimmed) {
    return {
      rawTag: '',
      rawBody: '',
      displayBody: '',
      weight: null,
      isWrapped: false,
    };
  }

  let current = trimmed;
  let weight: number | null = null;
  let isWrapped = false;

  while (hasBalancedOuterParens(current)) {
    isWrapped = true;
    const inner = current.slice(1, -1).trim();
    const weightMatch = inner.match(/^([\s\S]+?):\s*([-+]?\d+(?:\.\d+)?)$/);
    if (weightMatch && !weightMatch[1].endsWith('\\')) {
      const parsedNum = Number(weightMatch[2]);
      if (Number.isFinite(parsedNum) && parsedNum > 0) {
        if (weight === null) {
          weight = Math.round(parsedNum * 100) / 100;
        }
        current = weightMatch[1].trim();
        continue;
      }
    }
    current = inner;
  }

  // Handle rare unwrapped `tag:1.2` notation safely
  if (!isWrapped) {
    const bareMatch = current.match(/^([\s\S]+?):\s*([-+]?\d+(?:\.\d+)?)$/);
    if (bareMatch && !bareMatch[1].endsWith('\\')) {
      const parsedNum = Number(bareMatch[2]);
      if (Number.isFinite(parsedNum) && parsedNum > 0) {
        weight = Math.round(parsedNum * 100) / 100;
        current = bareMatch[1].trim();
      }
    }
  }

  return {
    rawTag: trimmed,
    rawBody: current,
    displayBody: unescapePromptParens(current),
    weight,
    isWrapped,
  };
}

/**
 * Formats a tag body with or without a numeric weight wrapper.
 * Weight of null or ~1.0 returns the unwrapped rawBody.
 */
export function formatWeightedTag(rawBody: string, weight: number | null): string {
  const cleanBody = String(rawBody || '').trim();
  if (!cleanBody) return '';
  if (weight === null || !Number.isFinite(weight) || Math.abs(weight - 1) < 0.005) {
    return cleanBody;
  }
  return `(${cleanBody}:${formatWeightNumber(weight)})`;
}

const COUNT_TAG_EXACT = new Set([
  'solo',
  'solo focus',
  '1girl',
  '2girls',
  '3girls',
  '4girls',
  '5girls',
  '6+girls',
  'multiple girls',
  '1boy',
  '2boys',
  '3boys',
  '4boys',
  '5boys',
  '6+boys',
  'multiple boys',
  '1other',
  '2others',
  'multiple others',
  'couple',
  'duo',
  'trio',
  'group',
]);

export function isCountTag(tagOrBody: string): boolean {
  const clean = parseWeightedTag(tagOrBody).displayBody.toLowerCase();
  if (!clean) return false;
  if (COUNT_TAG_EXACT.has(clean)) return true;
  return /^\d+(?:\+)?(?:girl|girls|boy|boys|other|others)$/.test(clean);
}

const GARMENT_OR_MODIFIER_WORDS = new Set([
  'shirt',
  'skirt',
  'dress',
  'pants',
  'shorts',
  'jacket',
  'vest',
  'coat',
  'hoodie',
  'sweater',
  'blouse',
  'bra',
  'panties',
  'bikini',
  'swimsuit',
  'bodysuit',
  'jumpsuit',
  'leotard',
  'uniform',
  'costume',
  'outfit',
  'armor',
  'gloves',
  'boots',
  'shoes',
  'socks',
  'stockings',
  'thighhighs',
  'hat',
  'cap',
  'ribbon',
  'bow',
  'tie',
  'necklace',
  'earrings',
  'glasses',
  'hair',
  'eyes',
  'skin',
  'cosplay',
  'style',
  'pose',
]);

function normalizeEntityText(text?: string | null): string {
  return String(text || '')
    .replace(/\\([()])/g, '$1')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export interface CharacterTagMatchOptions {
  characterName?: string | null;
  franchiseName?: string | null;
}

/**
 * Determines whether a Block 02 tag identifies the character subject
 * (such as `android 18 \(dragon ball\)`, `(goku \(dragon ball\):1.4)`, or known character name)
 * generically without depending on hardcoded character lists.
 */
export function isCharacterIdentityTag(
  rawTag: string,
  options: CharacterTagMatchOptions = {}
): boolean {
  const parsed = parseWeightedTag(rawTag);
  const displayLower = parsed.displayBody.toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!displayLower || isCountTag(displayLower)) return false;

  const charNorm = normalizeEntityText(options.characterName);
  const franNorm = normalizeEntityText(options.franchiseName);

  // Explicit match against known Character name
  if (charNorm) {
    if (displayLower === charNorm) return true;
    if (displayLower.startsWith(`${charNorm} (`) && displayLower.endsWith(')')) return true;
    const charWords = charNorm.split(' ').filter(Boolean);
    const tailWord = charWords[charWords.length - 1];
    if (charWords.length > 1 && tailWord.length >= 4 && displayLower === tailWord) {
      return true;
    }
  }

  // Generic Danbooru / NovelAI `name (franchise)` pattern
  const parenMatch = displayLower.match(/^(.+?)\s*\(([^()]+)\)$/);
  if (parenMatch) {
    const basePart = parenMatch[1].trim();
    const qualifierPart = parenMatch[2].trim();
    if (!basePart || !qualifierPart) return false;

    if (franNorm && qualifierPart === franNorm) {
      return true;
    }

    const baseWords = basePart.split(/\s+/);
    const qualWords = qualifierPart.split(/\s+/);
    const baseIsGarment = baseWords.some((w) => GARMENT_OR_MODIFIER_WORDS.has(w));
    const qualIsModifier = qualWords.some((w) => GARMENT_OR_MODIFIER_WORDS.has(w));
    if (!baseIsGarment && !qualIsModifier) {
      return true;
    }
  }

  return false;
}

export interface ClassifyBlock02Options extends CharacterTagMatchOptions {
  attireTagsText?: string | null;
}

/**
 * Classifies Block 02 tags into:
 * - `count`: `1girl`, `1boy`, `solo`, etc.
 * - `identity`: character identity tag (`android 18 \(dragon ball\)`, etc.)
 * - `attire`: separated attire tags if combined with attire
 * - `descriptive`: hair, eyes, body, physical traits (`blonde hair`, `bob cut`, `blue eyes`)
 */
export function classifyBlock02Tags(
  blockText: string,
  options: ClassifyBlock02Options = {}
): ClassifiedBlock02Tag[] {
  const tags = splitPromptTags(blockText);
  const attireSet = new Set(
    splitPromptTags(options.attireTagsText || '').map((t) =>
      normalizeTagForComparison(parseWeightedTag(t).displayBody)
    )
  );

  return tags.map((rawTag, index) => {
    const parsed = parseWeightedTag(rawTag);
    const normDisplay = normalizeTagForComparison(parsed.displayBody);

    let role: Block02TagRole = 'descriptive';
    if (attireSet.has(normDisplay)) {
      role = 'attire';
    } else if (isCountTag(parsed.displayBody)) {
      role = 'count';
    } else if (isCharacterIdentityTag(rawTag, options)) {
      role = 'identity';
    }

    return {
      ...parsed,
      index,
      role,
    };
  });
}

export interface CharacterWeightToggleOptions extends ClassifyBlock02Options {
  weighted: boolean;
  weight?: number;
}

/**
 * Toggles character identity tags inside Block 02 between weighted `(name \(series\):1.4)`
 * and non-weighted `name \(series\)` while leaving count, descriptive, and attire tags
 * (and their individual weights) untouched.
 */
export function applyCharacterWeightingToBlock(
  blockText: string,
  options: CharacterWeightToggleOptions
): string {
  const classified = classifyBlock02Tags(blockText, options);
  if (!classified.length) return '';

  const targetWeight = options.weighted
    ? clampTagWeight(options.weight ?? DEFAULT_CHARACTER_WEIGHT)
    : null;

  return classified
    .map((tag) => {
      if (tag.role === 'identity') {
        return formatWeightedTag(tag.rawBody, targetWeight);
      }
      return tag.rawTag;
    })
    .filter(Boolean)
    .join(', ');
}

/**
 * Inspects whether Block 02 currently has weighted character identity tag(s).
 */
export function inspectCharacterWeighting(
  blockText: string,
  options: ClassifyBlock02Options = {}
): {
  hasIdentityTags: boolean;
  isWeighted: boolean;
  weight: number;
} {
  const classified = classifyBlock02Tags(blockText, options);
  const identityTags = classified.filter((t) => t.role === 'identity');
  if (!identityTags.length) {
    return {
      hasIdentityTags: false,
      isWeighted: false,
      weight: DEFAULT_CHARACTER_WEIGHT,
    };
  }
  const weightedTag = identityTags.find(
    (t) => t.weight !== null && Math.abs(t.weight - 1) >= 0.005
  );
  return {
    hasIdentityTags: true,
    isWeighted: Boolean(weightedTag),
    weight: weightedTag?.weight ?? DEFAULT_CHARACTER_WEIGHT,
  };
}

/**
 * Lists tags in any block with parsed weight metadata (and Block 02 roles if specified).
 */
export function listEditableBlockTags(
  blockText: string,
  blockKey: keyof FourBlocks,
  options: ClassifyBlock02Options = {}
): EditablePromptTag[] {
  if (blockKey === 'characterAttire') {
    return classifyBlock02Tags(blockText, options);
  }
  return splitPromptTags(blockText).map((rawTag, index) => ({
    ...parseWeightedTag(rawTag),
    index,
  }));
}

/**
 * Updates the weight of a single tag at `tagIndex` inside a block string cleanly.
 */
export function updateTagWeightInBlock(
  blockText: string,
  tagIndex: number,
  newWeight: number | null
): string {
  const tags = splitPromptTags(blockText);
  if (tagIndex < 0 || tagIndex >= tags.length) return blockText;

  const updated = tags.map((raw, idx) => {
    if (idx !== tagIndex) return raw;
    const parsed = parseWeightedTag(raw);
    return formatWeightedTag(parsed.rawBody, newWeight);
  });

  return updated.filter(Boolean).join(', ');
}
