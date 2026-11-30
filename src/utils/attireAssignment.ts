import { Attire, Character, Folder, Franchise } from '../types';
import { applyCharacterWeightingToBlock, DEFAULT_CHARACTER_WEIGHT } from './promptWeighting';

export function findCharacterForImport(
  characterName: string,
  franchiseName: string,
  characters: Character[],
  franchises: Franchise[]
): Character | null {
  const cleanChar = characterName.trim().toLowerCase();
  if (!cleanChar) return null;
  const cleanFran = franchiseName.trim().toLowerCase();

  if (cleanFran) {
    const fran = franchises.find((f) => f.name.trim().toLowerCase() === cleanFran);
    if (fran) {
      const exactMatch = characters.find(
        (c) => c.franchiseId === fran.id && c.name.trim().toLowerCase() === cleanChar
      );
      if (exactMatch) return exactMatch;
    }
  }

  return characters.find((c) => c.name.trim().toLowerCase() === cleanChar) || null;
}

export function syncAssetTagsForAssignment(
  existingTags: string[],
  options: {
    previousAttireName?: string | null;
    nextAttireName?: string | null;
    previousCharacterName?: string | null;
    nextCharacterName?: string | null;
    previousFranchiseName?: string | null;
    nextFranchiseName?: string | null;
  }
): string[] {
  const toRemove = new Set(
    [
      options.previousAttireName,
      options.previousCharacterName,
      options.previousFranchiseName,
    ]
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim().toLowerCase())
  );

  // Keep tags unless they matched a replaced entity (don't remove if next name equals previous)
  const keepSet = new Set(
    [options.nextAttireName, options.nextCharacterName, options.nextFranchiseName]
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim().toLowerCase())
  );

  const filtered = existingTags.filter((tag) => {
    const lower = tag.trim().toLowerCase();
    if (!lower) return false;
    if (toRemove.has(lower) && !keepSet.has(lower)) return false;
    return true;
  });

  const seen = new Set(filtered.map((t) => t.trim().toLowerCase()));
  const result = [...filtered];
  for (const addition of [
    options.nextCharacterName,
    options.nextFranchiseName,
    options.nextAttireName,
  ]) {
    const clean = addition?.trim().toLowerCase();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
}

export function resolveReassignedFolderId(
  currentFolderId: string | null,
  previousCharacterId: string | null,
  nextCharacterId: string | null,
  folders: Folder[]
): string | null {
  if (!nextCharacterId || nextCharacterId === previousCharacterId) {
    return currentFolderId;
  }
  const nextCharFolder = folders.find((f) => f.characterId === nextCharacterId);
  if (!nextCharFolder) return currentFolderId;

  const prevCharFolder = previousCharacterId
    ? folders.find((f) => f.characterId === previousCharacterId)
    : null;

  if (
    !currentFolderId ||
    currentFolderId === 'fld-root' ||
    (prevCharFolder && currentFolderId === prevCharFolder.id)
  ) {
    return nextCharFolder.id;
  }
  return currentFolderId;
}

export function findCharacterAttires(characterId: string | null, attires: Attire[]): Attire[] {
  if (!characterId) return [];
  return attires.filter((a) => a.characterId === characterId);
}

export interface CombinationPreviewResult {
  title: string;
  character: Character | null;
  attire: Attire | null;
  preset: {
    id: string;
    title: string;
    quality: string;
    bpe: string;
    bgLighting: string;
  } | null;
  fourBlocks: {
    quality: string;
    characterAttire: string;
    bpe: string;
    bgLighting: string;
  };
}

export function buildCombinationPreview<
  TPreset extends {
    id: string;
    title: string;
    quality: string;
    bpe: string;
    bgLighting: string;
  }
>(input: {
  character: Character | null;
  attires: Attire[];
  selectedAttireId: string;
  originalAttireEnabled: boolean;
  preset: TPreset | null;
  characterWeighted?: boolean;
  characterWeight?: number;
  franchiseName?: string;
}): CombinationPreviewResult {
  const {
    character,
    attires,
    selectedAttireId,
    originalAttireEnabled,
    preset,
    characterWeighted = false,
    characterWeight = DEFAULT_CHARACTER_WEIGHT,
    franchiseName,
  } = input;
  const charAttires = character
    ? attires.filter((a) => a.characterId === character.id)
    : [];

  let chosenAttire: Attire | null = null;
  if (character) {
    if (selectedAttireId) {
      chosenAttire = charAttires.find((a) => a.id === selectedAttireId) || null;
    } else if (originalAttireEnabled) {
      chosenAttire = charAttires.find((a) => a.isOriginal) || null;
    }
  }

  const rawCombined = character
    ? [character.characterTags.trim(), chosenAttire?.attireTags.trim() || '']
        .filter(Boolean)
        .join(', ')
    : '';

  const characterAttire = character
    ? applyCharacterWeightingToBlock(rawCombined, {
        weighted: characterWeighted,
        weight: characterWeight,
        characterName: character.name,
        franchiseName,
        attireTagsText: chosenAttire?.attireTags || '',
      })
    : '';

  const title =
    [character?.name, preset?.title].filter(Boolean).join(' · ') ||
    'Select Character & Full Preset';

  return {
    title,
    character,
    attire: chosenAttire,
    preset,
    fourBlocks: {
      quality: preset?.quality || '',
      characterAttire,
      bpe: preset?.bpe || '',
      bgLighting: preset?.bgLighting || '',
    },
  };
}

