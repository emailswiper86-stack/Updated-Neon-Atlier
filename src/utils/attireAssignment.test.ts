import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCombinationPreview,
  findCharacterAttires,
  findCharacterForImport,
  resolveReassignedFolderId,
  syncAssetTagsForAssignment,
} from './attireAssignment.ts';
import type { Attire, Character, Folder, Franchise } from '../types.ts';

const franchises: Franchise[] = [
  { id: 'fran-db', name: 'Dragon Ball', kind: 'Anime', description: '', createdAt: '' },
  { id: 'fran-kof', name: 'Fatal Fury', kind: 'Game', description: '', createdAt: '' },
];

const characters: Character[] = [
  {
    id: 'char-videl',
    franchiseId: 'fran-db',
    name: 'Videl',
    characterTags: '1girl, videl',
    subtitle: '',
    description: '',
    accent: '#d47745',
    coverArtworkId: null,
    createdAt: '',
  },
  {
    id: 'char-mai',
    franchiseId: 'fran-kof',
    name: 'Mai Shiranui',
    characterTags: '1girl, mai',
    subtitle: '',
    description: '',
    accent: '#d47745',
    coverArtworkId: null,
    createdAt: '',
  },
];

const attires: Attire[] = [
  {
    id: 'att-videl-1',
    characterId: 'char-videl',
    name: 'White Shirt & Blue Shorts',
    attireTags: 'white shirt, denim shorts',
    isOriginal: true,
    sourceArtworkId: null,
    patternId: null,
    createdAt: '',
  },
  {
    id: 'att-videl-2',
    characterId: 'char-videl',
    name: 'Orange Star High Gi',
    attireTags: 'orange gi, white boots',
    isOriginal: false,
    sourceArtworkId: null,
    patternId: null,
    createdAt: '',
  },
  {
    id: 'att-mai-1',
    characterId: 'char-mai',
    name: 'Classic Kunoichi',
    attireTags: 'red kimono',
    isOriginal: true,
    sourceArtworkId: null,
    patternId: null,
    createdAt: '',
  },
];

const folders: Folder[] = [
  { id: 'fld-root', name: 'Neon Library', parentId: null, createdAt: '' },
  { id: 'fld-videl', name: 'Videl', parentId: 'fld-root', characterId: 'char-videl', createdAt: '' },
  { id: 'fld-mai', name: 'Mai Shiranui', parentId: 'fld-root', characterId: 'char-mai', createdAt: '' },
  { id: 'fld-custom', name: 'Favorites Staging', parentId: 'fld-root', createdAt: '' },
];

test('findCharacterForImport matches by character + franchise case-insensitively', () => {
  const found = findCharacterForImport('  videl ', 'dragon ball', characters, franchises);
  assert.equal(found?.id, 'char-videl');
  assert.equal(findCharacterForImport('Unknown', 'Dragon Ball', characters, franchises), null);
});

test('findCharacterAttires scopes attires strictly to owning character', () => {
  const videlAttires = findCharacterAttires('char-videl', attires);
  assert.equal(videlAttires.length, 2);
  assert.equal(videlAttires[0].id, 'att-videl-1');
  assert.deepEqual(findCharacterAttires(null, attires), []);
});

test('syncAssetTagsForAssignment replaces stale attire/character tags and adds new ones without duplicates', () => {
  const next = syncAssetTagsForAssignment(
    ['videl', 'dragon ball', 'white shirt & blue shorts', 'custom tag'],
    {
      previousAttireName: 'White Shirt & Blue Shorts',
      nextAttireName: 'Tournament Gi',
      previousCharacterName: 'Videl',
      nextCharacterName: 'Videl',
      previousFranchiseName: 'Dragon Ball',
      nextFranchiseName: 'Dragon Ball',
    }
  );
  assert.deepEqual(next, ['videl', 'dragon ball', 'custom tag', 'tournament gi']);
});

test('syncAssetTagsForAssignment clears removed attire tag when unassigning', () => {
  const next = syncAssetTagsForAssignment(['videl', 'dragon ball', 'tournament gi'], {
    previousAttireName: 'Tournament Gi',
    nextAttireName: null,
    previousCharacterName: 'Videl',
    nextCharacterName: 'Videl',
    previousFranchiseName: 'Dragon Ball',
    nextFranchiseName: 'Dragon Ball',
  });
  assert.deepEqual(next, ['videl', 'dragon ball']);
});

test('resolveReassignedFolderId moves default character folder assets while preserving custom folders', () => {
  assert.equal(
    resolveReassignedFolderId('fld-videl', 'char-videl', 'char-mai', folders),
    'fld-mai'
  );
  assert.equal(
    resolveReassignedFolderId('fld-custom', 'char-videl', 'char-mai', folders),
    'fld-custom'
  );
  assert.equal(
    resolveReassignedFolderId('fld-root', null, 'char-videl', folders),
    'fld-videl'
  );
});

test('buildCombinationPreview updates dynamically for Character, Attire, Original toggle, None, and Full Preset', () => {
  const presetA = {
    id: 'p1',
    title: 'Standing',
    quality: 'masterpiece',
    bpe: 'standing, calm smile',
    bgLighting: 'studio light',
  };
  const presetB = {
    id: 'p2',
    title: 'Dynamic Action',
    quality: 'masterpiece, ultra-detailed',
    bpe: 'jumping, fighting stance',
    bgLighting: 'dramatic rim light',
  };

  // Explicit non-original attire
  const altPreview = buildCombinationPreview({
    character: characters[0],
    attires,
    selectedAttireId: 'att-videl-2',
    originalAttireEnabled: false,
    preset: presetA,
  });
  assert.equal(altPreview.title, 'Videl · Standing');
  assert.equal(altPreview.attire?.id, 'att-videl-2');
  assert.equal(altPreview.fourBlocks.characterAttire, '1girl, videl, orange gi, white boots');
  assert.equal(altPreview.fourBlocks.bpe, 'standing, calm smile');

  // Switching to None (Character-only)
  const nonePreview = buildCombinationPreview({
    character: characters[0],
    attires,
    selectedAttireId: '',
    originalAttireEnabled: false,
    preset: presetB,
  });
  assert.equal(nonePreview.title, 'Videl · Dynamic Action');
  assert.equal(nonePreview.attire, null);
  assert.equal(nonePreview.fourBlocks.characterAttire, '1girl, videl');
  assert.equal(nonePreview.fourBlocks.bpe, 'jumping, fighting stance');

  // Switching Character + Original Attire mode
  const maiPreview = buildCombinationPreview({
    character: characters[1],
    attires,
    selectedAttireId: '',
    originalAttireEnabled: true,
    preset: presetB,
  });
  assert.equal(maiPreview.title, 'Mai Shiranui · Dynamic Action');
  assert.equal(maiPreview.attire?.id, 'att-mai-1');
  assert.equal(maiPreview.fourBlocks.characterAttire, '1girl, mai, red kimono');
});
