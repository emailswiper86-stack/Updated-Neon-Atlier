import { ArtworkAsset, AssetCategory, Character, Franchise } from '../types';
import { findCharacterForImport } from './attireAssignment';

export interface SameCharacterCandidateResult {
  valid: boolean;
  error?: string;
}

export interface ExistingCharacterImportMatch {
  character: Character;
  franchise: Franchise | null;
}

/**
 * Return ONLY existing images belonging to the specified character.
 * Cross-character selection is strictly disallowed.
 */
export function filterSameCharacterArtworks(
  characterId: string | null | undefined,
  artworks: ArtworkAsset[]
): ArtworkAsset[] {
  if (!characterId) return [];
  return artworks.filter((art) => art.characterId === characterId && Boolean(art.imageUrl));
}

export function validateCharacterCoverSelection(
  character: Character | null | undefined,
  artwork: ArtworkAsset | null | undefined
): SameCharacterCandidateResult {
  if (!character) {
    return { valid: false, error: 'Character not found.' };
  }
  if (!artwork) {
    return { valid: false, error: 'Selected artwork not found.' };
  }
  if (artwork.characterId !== character.id) {
    return {
      valid: false,
      error: `Face thumbnail must belong to ${character.name}. Cross-character images are not allowed.`,
    };
  }
  return { valid: true };
}

/**
 * Checks whether an imported Character Artwork or Attire item matches a character
 * already registered in the library.
 */
export function findExistingCharacterMatchForImport(input: {
  category: AssetCategory;
  characterName: string;
  franchiseName: string;
  characters: Character[];
  franchises: Franchise[];
}): ExistingCharacterImportMatch | null {
  if (input.category !== 'Character Artwork' && input.category !== 'Attire') {
    return null;
  }
  const matched = findCharacterForImport(
    input.characterName,
    input.franchiseName,
    input.characters,
    input.franchises
  );
  if (!matched) return null;
  const franchise = input.franchises.find((f) => f.id === matched.franchiseId) || null;
  return { character: matched, franchise };
}

/**
 * Determines whether committing an imported artwork should assign/replace the character's
 * face thumbnail (`coverArtworkId`). Existing thumbnails are never replaced automatically
 * unless the user explicitly opts in.
 */
export function shouldReplaceCharacterCoverOnImport(options: {
  existingCoverArtworkId: string | null | undefined;
  replaceCharacterThumbnail?: boolean;
  duplicateResolution: 'new' | 'skip' | 'keep-separate' | 'update-metadata';
}): boolean {
  if (options.duplicateResolution === 'skip') return false;
  if (!options.existingCoverArtworkId) return true;
  return Boolean(options.replaceCharacterThumbnail);
}

