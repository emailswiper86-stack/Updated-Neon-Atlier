import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyJsonImportPayload,
  computeIndexedDbOpenAction,
  normalizeCanonicalState,
} from './backupImport';

test('computeIndexedDbOpenAction upgrades v5 DB cleanly to v6 without VersionError', () => {
  const plan = computeIndexedDbOpenAction(
    5,
    ['library_state', 'asset_blobs'],
    ['library_state', 'asset_blobs'],
    6
  );
  assert.deepEqual(plan, { needsUpgrade: true, targetVersion: 6 });
});

test('computeIndexedDbOpenAction upgrades even if existing DB version >= minSchemaVersion when store is missing', () => {
  const plan = computeIndexedDbOpenAction(
    8,
    ['library_state'],
    ['library_state', 'asset_blobs'],
    6
  );
  assert.deepEqual(plan, { needsUpgrade: true, targetVersion: 9 });
});

test('computeIndexedDbOpenAction skips upgrade when schema version and stores are satisfied', () => {
  const plan = computeIndexedDbOpenAction(
    6,
    ['library_state', 'asset_blobs'],
    ['library_state', 'asset_blobs'],
    6
  );
  assert.deepEqual(plan, { needsUpgrade: false, targetVersion: 6 });
});

test('classifyJsonImportPayload accepts full-library-backup, standard-asset-library, multi-composer-backup, and raw snapshot', () => {
  const baseArrays = {
    franchises: [],
    characters: [],
    artworks: [],
    presets: [],
    attires: [],
  };

  assert.equal(
    classifyJsonImportPayload({
      app: 'Neon Atelier PRO',
      kind: 'full-library-backup',
      version: 1,
      library: baseArrays,
    }).format,
    'full-library-backup'
  );

  assert.equal(
    classifyJsonImportPayload({
      app: 'Neon Atelier PRO',
      kind: 'standard-asset-library',
      version: 1,
      assets: baseArrays,
    }).format,
    'standard-asset-library'
  );

  assert.equal(
    classifyJsonImportPayload({
      app: 'Neon Atelier PRO',
      kind: 'multi-composer-backup',
      version: 1,
      compositions: [],
    }).format,
    'multi-composer-backup'
  );

  assert.equal(
    classifyJsonImportPayload(baseArrays).format,
    'raw-canonical-library'
  );
});

test('normalizeCanonicalState fills missing optional collections and preferences safely', () => {
  const normalized = normalizeCanonicalState({
    franchises: [],
    characters: [],
    attires: [],
    presets: [],
    artworks: [],
  });
  assert.deepEqual(normalized.folders, []);
  assert.deepEqual(normalized.compositions, []);
  assert.equal(normalized.preferences.maxLevel, 20);
  assert.equal(normalized.composerDraft.fourBlocks.quality, '');
});
