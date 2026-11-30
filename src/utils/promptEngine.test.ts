import test from 'node:test';
import assert from 'node:assert/strict';
import { FullPreset } from '../types';
import { matchBpeToPresets } from './promptEngine';

const samplePresets: FullPreset[] = [
  {
    id: 'pre-standing',
    title: 'Standing 1',
    groupKey: 'standing',
    imageUrl: '',
    quality: 'masterpiece',
    bpe: 'full body, standing, relaxed posture, looking at viewer, calm expression',
    bgLighting: 'studio',
    level: 2,
    priorityRank: 1,
    createdAt: '',
  },
  {
    id: 'pre-generic-look',
    title: 'Generic Standing',
    groupKey: 'generic',
    imageUrl: '',
    quality: 'masterpiece',
    bpe: 'standing, looking at viewer',
    bgLighting: 'studio',
    level: 1,
    priorityRank: 2,
    createdAt: '',
  },
  {
    id: 'pre-sitting',
    title: 'Sitting',
    groupKey: 'sitting',
    imageUrl: '',
    quality: 'masterpiece',
    bpe: 'full body, sitting on chair, crossed legs, looking at viewer',
    bgLighting: 'studio',
    level: 4,
    priorityRank: 3,
    createdAt: '',
  },
];

test('matchBpeToPresets normalizes ComfyUI weights, underscores, and tag order', () => {
  const res = matchBpeToPresets(
    '(standing:1.15), full_body, looking_at_viewer, calm expression, relaxed posture',
    samplePresets
  );
  assert.equal(res.status, 'matched');
  assert.equal(res.matchedPresetId, 'pre-standing');
});

test('matchBpeToPresets ranks subset specificity instead of false ambiguity', () => {
  const res = matchBpeToPresets(
    'full body, standing, relaxed posture, looking at viewer, calm expression, cowboy shot',
    samplePresets
  );
  assert.equal(res.status, 'matched');
  assert.equal(res.matchedPresetId, 'pre-standing');
});

test('matchBpeToPresets matches high-similarity weighted BPE with minor missing tag', () => {
  const res = matchBpeToPresets(
    'full body, (standing:1.1), relaxed posture, looking at viewer',
    samplePresets
  );
  assert.equal(res.status, 'matched');
  assert.equal(res.matchedPresetId, 'pre-standing');
});

test('matchBpeToPresets preserves ambiguous status when two presets have identical BPE', () => {
  const duplicated: FullPreset[] = [
    ...samplePresets,
    { ...samplePresets[0], id: 'pre-standing-dup', title: 'Standing Variant' },
  ];
  const res = matchBpeToPresets(
    'full body, standing, relaxed posture, looking at viewer, calm expression',
    duplicated
  );
  assert.equal(res.status, 'ambiguous');
  assert.equal(res.matchedPresetId, null);
  assert.deepEqual(res.candidateIds, ['pre-standing', 'pre-standing-dup']);
});
