import test from 'node:test';
import assert from 'node:assert/strict';
import { ArtworkAsset, Character, Franchise } from '../types';
import {
  filterSameCharacterArtworks,
  findExistingCharacterMatchForImport,
  shouldReplaceCharacterCoverOnImport,
  validateCharacterCoverSelection,
} from './faceThumbnail';

function makeArt(id: string, characterId: string): ArtworkAsset {
  return {
    id,
    fileName: `${id}.png`,
    fileHash: id,
    mimeType: 'image/png',
    fileSize: 1000,
    width: 1024,
    height: 1536,
    blobKey: '',
    imageUrl: `/assets/${id}.png`,
    category: 'Character Artwork',
    franchiseId: 'fran-1',
    characterId,
    attireId: null,
    matchedPresetId: null,
    matchStatus: 'unmatched',
    ambiguousPresetIds: [],
    manualLevel: null,
    isLevelOverridden: false,
    folderId: null,
    tags: [],
    fourBlocks: { quality: '', characterAttire: '', bpe: '', bgLighting: '' },
    sourceMetadata: {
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
      extractionStatus: 'success',
      extractionNote: '',
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const FRANCHISES: Franchise[] = [
  {
    id: 'fran-1',
    name: 'Dragon Ball',
    kind: 'Anime',
    description: '',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

const CHAR_A: Character = {
  id: 'char-a',
  franchiseId: 'fran-1',
  name: 'Android 18',
  characterTags: '1girl, android 18',
  subtitle: '',
  description: '',
  accent: '#d47745',
  coverArtworkId: 'art-1',
  createdAt: '2026-01-01T00:00:00.000Z',
};

test('filterSameCharacterArtworks strictly excludes artworks from other characters', () => {
  const artworks = [
    makeArt('art-1', 'char-a'),
    makeArt('art-2', 'char-b'),
    makeArt('art-3', 'char-a'),
    makeArt('art-4', 'char-c'),
  ];
  const filtered = filterSameCharacterArtworks('char-a', artworks);
  assert.deepEqual(
    filtered.map((a) => a.id),
    ['art-1', 'art-3']
  );
});

test('validateCharacterCoverSelection accepts same-character artwork and rejects other characters', () => {
  const same = makeArt('art-3', 'char-a');
  const other = makeArt('art-2', 'char-b');

  assert.equal(validateCharacterCoverSelection(CHAR_A, same).valid, true);
  const rejected = validateCharacterCoverSelection(CHAR_A, other);
  assert.equal(rejected.valid, false);
  assert.match(rejected.error || '', /Android 18/);
});

test('findExistingCharacterMatchForImport detects existing characters for Character Artwork & Attire only', () => {
  const match = findExistingCharacterMatchForImport({
    category: 'Character Artwork',
    characterName: 'android 18',
    franchiseName: 'Dragon Ball',
    characters: [CHAR_A],
    franchises: FRANCHISES,
  });
  assert.equal(match?.character.id, 'char-a');
  assert.equal(match?.franchise?.name, 'Dragon Ball');

  const presetNonMatch = findExistingCharacterMatchForImport({
    category: 'Full Preset',
    characterName: 'android 18',
    franchiseName: 'Dragon Ball',
    characters: [CHAR_A],
    franchises: FRANCHISES,
  });
  assert.equal(presetNonMatch, null);
});

test('shouldReplaceCharacterCoverOnImport preserves existing thumbnail unless user explicitly opts in', () => {
  // Existing cover + default (not opted in) => keep existing
  assert.equal(
    shouldReplaceCharacterCoverOnImport({
      existingCoverArtworkId: 'art-1',
      replaceCharacterThumbnail: false,
      duplicateResolution: 'new',
    }),
    false
  );

  // Existing cover + explicit opt-in => replace
  assert.equal(
    shouldReplaceCharacterCoverOnImport({
      existingCoverArtworkId: 'art-1',
      replaceCharacterThumbnail: true,
      duplicateResolution: 'new',
    }),
    true
  );

  // Skipped duplicate must never replace even if toggle was set
  assert.equal(
    shouldReplaceCharacterCoverOnImport({
      existingCoverArtworkId: 'art-1',
      replaceCharacterThumbnail: true,
      duplicateResolution: 'skip',
    }),
    false
  );

  // Character with no existing cover gets assigned automatically
  assert.equal(
    shouldReplaceCharacterCoverOnImport({
      existingCoverArtworkId: null,
      replaceCharacterThumbnail: false,
      duplicateResolution: 'new',
    }),
    true
  );
});
