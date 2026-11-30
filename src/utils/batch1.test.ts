import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCharacterAndFranchiseFromTags, stripWeightWrapper } from './promptEngine';
import {
  applyCharacterWeightingToBlock,
  classifyBlock02Tags,
  formatWeightedTag,
  inspectCharacterWeighting,
  parseWeightedTag,
  updateTagWeightInBlock,
} from './promptWeighting';
import { buildCombinationPreview } from './attireAssignment';
import {
  computeCenteredViewportRect,
  resolveCharacterCardFocus,
  sortArtworksByPresetPriority,
} from './framing';
import {
  clampLightboxPan,
  clampLightboxScale,
  computeFitImageSize,
  computePinchGesture,
  isLightboxPannable,
  MIN_LIGHTBOX_SCALE,
} from './lightboxMath';
import { ArtworkAsset, FullPreset } from '../types';

test('stripWeightWrapper handles escaped parentheses cleanly both weighted and unweighted', () => {
  assert.equal(
    stripWeightWrapper('android 18 \\(dragon ball\\)'),
    'android 18 (dragon ball)'
  );
  assert.equal(
    stripWeightWrapper('(android 18 \\(dragon ball\\):1.4)'),
    'android 18 (dragon ball)'
  );
  assert.equal(
    stripWeightWrapper('(goku \\(dragon ball\\):1.5)'),
    'goku (dragon ball)'
  );

  const proposal = parseCharacterAndFranchiseFromTags(
    '1girl, (android 18 \\(dragon ball\\):1.4), blonde hair, short hair'
  );
  assert.equal(proposal.characterName, 'Android 18');
  assert.equal(proposal.franchiseName, 'Dragon Ball');
});

test('promptWeighting classifies count, identity, descriptive, and attire tags generically', () => {
  const sample =
    '1girl, android 18 \\(dragon ball\\), blonde hair, short hair, bob cut, blue eyes, black vest, white shirt, long sleeves, black skirt, pearl necklace';
  const attire = 'black vest, white shirt, long sleeves, black skirt, pearl necklace';

  const classified = classifyBlock02Tags(sample, {
    characterName: 'Android 18',
    franchiseName: 'Dragon Ball',
    attireTagsText: attire,
  });

  assert.equal(classified[0].role, 'count');
  assert.equal(classified[0].displayBody, '1girl');
  assert.equal(classified[1].role, 'identity');
  assert.equal(classified[1].rawBody, 'android 18 \\(dragon ball\\)');
  assert.equal(classified[2].role, 'descriptive');
  assert.equal(classified[5].role, 'descriptive'); // blue eyes
  assert.equal(classified[6].role, 'attire'); // black vest
  assert.equal(classified[10].role, 'attire'); // pearl necklace
});

test('promptWeighting toggles character weighting cleanly without mutating descriptive/attire weights', () => {
  const unweightedBlock =
    '1girl, android 18 \\(dragon ball\\), blonde hair, (blue eyes:1.15), black vest, black skirt';
  const weightedBlock = applyCharacterWeightingToBlock(unweightedBlock, {
    weighted: true,
    weight: 1.4,
    characterName: 'Android 18',
    franchiseName: 'Dragon Ball',
    attireTagsText: 'black vest, black skirt',
  });

  assert.equal(
    weightedBlock,
    '1girl, (android 18 \\(dragon ball\\):1.4), blonde hair, (blue eyes:1.15), black vest, black skirt'
  );

  const infoWeighted = inspectCharacterWeighting(weightedBlock, {
    characterName: 'Android 18',
    franchiseName: 'Dragon Ball',
  });
  assert.equal(infoWeighted.hasIdentityTags, true);
  assert.equal(infoWeighted.isWeighted, true);
  assert.equal(infoWeighted.weight, 1.4);

  const toggledBack = applyCharacterWeightingToBlock(weightedBlock, {
    weighted: false,
    characterName: 'Android 18',
    franchiseName: 'Dragon Ball',
    attireTagsText: 'black vest, black skirt',
  });
  assert.equal(toggledBack, unweightedBlock);

  // Arbitrary other character without franchise parens
  const miku = applyCharacterWeightingToBlock('1girl, hatsune miku \\(vocaloid\\), twintails', {
    weighted: true,
    weight: 1.35,
  });
  assert.equal(miku, '1girl, (hatsune miku \\(vocaloid\\):1.35), twintails');
});

test('parseWeightedTag, formatWeightedTag, and updateTagWeightInBlock edit individual tag weights cleanly', () => {
  const parsed = parseWeightedTag('(android 18 \\(dragon ball\\):1.4)');
  assert.equal(parsed.rawBody, 'android 18 \\(dragon ball\\)');
  assert.equal(parsed.weight, 1.4);
  assert.equal(formatWeightedTag(parsed.rawBody, 1.0), 'android 18 \\(dragon ball\\)');
  assert.equal(formatWeightedTag(parsed.rawBody, 1.25), '(android 18 \\(dragon ball\\):1.25)');

  const updated = updateTagWeightInBlock('masterpiece, best quality, anime style', 1, 1.2);
  assert.equal(updated, 'masterpiece, (best quality:1.2), anime style');

  const cleared = updateTagWeightInBlock(updated, 1, null);
  assert.equal(cleared, 'masterpiece, best quality, anime style');
});

test('buildCombinationPreview supports Multi-Composer character weighting toggle cleanly', () => {
  const char = {
    id: 'c1',
    franchiseId: 'f1',
    name: 'Android 18',
    characterTags: '1girl, android 18 \\(dragon ball\\), blonde hair, bob cut, blue eyes',
    subtitle: 'Android',
    description: '',
    accent: 'violet',
    coverArtworkId: null,
    createdAt: '',
  };
  const attires = [
    {
      id: 'a1',
      characterId: 'c1',
      name: 'Office',
      attireTags: 'black vest, white shirt, black skirt',
      isOriginal: true,
      sourceArtworkId: null,
      patternId: null,
      createdAt: '',
    },
  ];
  const preset = {
    id: 'p1',
    title: 'Standing',
    quality: 'masterpiece',
    bpe: 'standing',
    bgLighting: 'indoors',
  };

  const previewWeighted = buildCombinationPreview({
    character: char,
    attires,
    selectedAttireId: 'a1',
    originalAttireEnabled: true,
    preset,
    characterWeighted: true,
    characterWeight: 1.4,
    franchiseName: 'Dragon Ball',
  });
  assert.equal(
    previewWeighted.fourBlocks.characterAttire,
    '1girl, (android 18 \\(dragon ball\\):1.4), blonde hair, bob cut, blue eyes, black vest, white shirt, black skirt'
  );

  const previewPlain = buildCombinationPreview({
    character: char,
    attires,
    selectedAttireId: 'a1',
    originalAttireEnabled: true,
    preset,
    characterWeighted: false,
    franchiseName: 'Dragon Ball',
  });
  assert.equal(
    previewPlain.fourBlocks.characterAttire,
    '1girl, android 18 \\(dragon ball\\), blonde hair, bob cut, blue eyes, black vest, white shirt, black skirt'
  );
});

test('resolveCharacterCardFocus preserves hair headroom and zero edge gaps for Goku/Android 18/Videl', () => {
  const cases = [
    { name: 'Goku', focus: { x: 51.4, y: 20.3, zoom: 2.85 } },
    { name: 'Android 18', focus: { x: 49.1, y: 17.5, zoom: 2.95 } },
    { name: 'Videl', focus: { x: 52.6, y: 13.2, zoom: 3.4 } },
  ];

  for (const c of cases) {
    const resolved = resolveCharacterCardFocus(
      c.focus,
      { w: 1024, h: 1536 },
      { w: 300, h: 400 }
    );
    assert.ok(resolved.zoom && resolved.zoom >= 1.26 && resolved.zoom <= 1.52, c.name);
    const rect = computeCenteredViewportRect(resolved, 1024, 1536, 300, 400);
    assert.ok(rect.leftPct >= -0.05, `${c.name} left edge gap`);
    assert.ok(rect.rightPct <= 100.05, `${c.name} right edge gap`);
    assert.ok(rect.topPct >= -0.05, `${c.name} top edge gap`);
    assert.ok(rect.bottomPct <= 100.05, `${c.name} bottom edge gap`);
    // Top of visible crop should reach close to the crown (topPct <= 6%) so spiky/tall hair stays framed
    assert.ok(rect.topPct <= 6, `${c.name} topPct=${rect.topPct} should include crown`);
  }
});

test('sortArtworksByPresetPriority sorts strictly by priorityRank when enabled', () => {
  const presets = [
    { id: 'p-low', priorityRank: 10 },
    { id: 'p-top', priorityRank: 1 },
    { id: 'p-mid', priorityRank: 4 },
  ] as unknown as FullPreset[];
  const arts = [
    { id: 'a1', fileName: 'z.png', matchedPresetId: 'p-low' },
    { id: 'a2', fileName: 'b.png', matchedPresetId: null },
    { id: 'a3', fileName: 'c.png', matchedPresetId: 'p-top' },
    { id: 'a4', fileName: 'd.png', matchedPresetId: 'p-mid' },
  ] as unknown as ArtworkAsset[];

  const sorted = sortArtworksByPresetPriority(arts, presets, true);
  assert.deepEqual(
    sorted.map((a) => a.id),
    ['a3', 'a4', 'a1', 'a2']
  );

  const unsorted = sortArtworksByPresetPriority(arts, presets, false);
  assert.deepEqual(
    unsorted.map((a) => a.id),
    ['a1', 'a2', 'a3', 'a4']
  );
});

test('lightboxMath enforces minScale=1, no pan at 1x, strict edge-clamped pan, and pinch math', () => {
  assert.equal(MIN_LIGHTBOX_SCALE, 1);
  assert.equal(clampLightboxScale(0.45), 1);
  assert.equal(clampLightboxScale(1.0), 1);

  const stage = { width: 1200, height: 800 };
  const fit = computeFitImageSize({ width: 1024, height: 1536 }, stage); // ~533.33 x 800
  assert.equal(isLightboxPannable(1, fit, stage), false);
  assert.deepEqual(clampLightboxPan({ x: 300, y: -250 }, 1, fit, stage), { x: 0, y: 0 });

  // At 1.5x, scaled image is ~800 x 1200 -> X still fits inside 1200px stage (maxPan.x = 0), Y overflows (maxPan.y = 200)
  assert.equal(isLightboxPannable(1.5, fit, stage), true);
  const clamped15 = clampLightboxPan({ x: 500, y: 900 }, 1.5, fit, stage);
  assert.equal(clamped15.x, 0);
  assert.equal(clamped15.y, 200);

  // Two-finger pinch zoom-in expands scale and clamps pan within bounds
  const pinched = computePinchGesture({
    startScale: 1,
    startPan: { x: 0, y: 0 },
    startDistance: 100,
    currentDistance: 250,
    startMidpoint: { x: 600, y: 400 },
    currentMidpoint: { x: 600, y: 400 },
    stageCenter: { x: 600, y: 400 },
    fitSize: fit,
    stageSize: stage,
  });
  assert.equal(pinched.scale, 2.5);
  assert.deepEqual(pinched.pan, { x: 0, y: 0 });
});
