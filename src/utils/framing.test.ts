import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampFocalPoint,
  clampFramingZoom,
  computeCenteredViewportRect,
  DEFAULT_ATTIRE_FOCUS,
  DEFAULT_FACE_FOCUS,
  resolveFramingStyle,
} from './framing';

test('clampFocalPoint clamps coordinates and preserves valid zoom', () => {
  const pt = clampFocalPoint({ x: -12, y: 140, zoom: 2.25 }, DEFAULT_FACE_FOCUS);
  assert.deepEqual(pt, { x: 0, y: 100, zoom: 2.25 });
});

test('clampFramingZoom bounds crop zoom to [1, 3.5]', () => {
  assert.equal(clampFramingZoom(0.4, 1.38), 1);
  assert.equal(clampFramingZoom(6.2, 1.38), 3.5);
  assert.equal(clampFramingZoom(undefined, 1.48), 1.48);
});

test('resolveFramingStyle anchors focal points 1:1 to container center (50%, 50%)', () => {
  const faceStyle = resolveFramingStyle(
    'Character Artwork',
    'character',
    { x: 42, y: 28, zoom: 2.4 },
    null,
    { w: 1024, h: 1536 },
    { w: 150, h: 200 }
  );
  assert.equal(faceStyle?.position, 'absolute');
  assert.equal(faceStyle?.left, '50%');
  assert.equal(faceStyle?.top, '50%');
  assert.equal(faceStyle?.width, '240%');
  assert.equal(faceStyle?.height, 'auto');
  assert.equal(faceStyle?.transform, 'translate(-42%, -28%)');

  // Wide landscape image inside 3:4 portrait box uses height scaling so it covers height cleanly
  const wideAttire = resolveFramingStyle(
    'Attire',
    'attire',
    null,
    { x: 55, y: 66, zoom: 1.9 },
    { w: 1600, h: 900 },
    { w: 150, h: 200 }
  );
  assert.equal(wideAttire?.width, 'auto');
  assert.equal(wideAttire?.height, '190%');
  assert.equal(wideAttire?.transform, 'translate(-55%, -66%)');

  const fallbackFace = resolveFramingStyle('Character Artwork', 'character', null, null);
  assert.equal(fallbackFace?.width, `${(DEFAULT_FACE_FOCUS.zoom ?? 2.25) * 100}%`);
  assert.equal(
    resolveFramingStyle('Attire', 'attire', null, null)?.width,
    `${(DEFAULT_ATTIRE_FOCUS.zoom ?? 1.35) * 100}%`
  );
});

test('computeCenteredViewportRect places chosen focal point at exact geometric midpoint', () => {
  const pt = { x: 51.5, y: 10.6, zoom: 3.5 };
  const rect = computeCenteredViewportRect(pt, 1024, 1536, 150, 200);
  assert.ok(Math.abs((rect.leftPct + rect.rightPct) / 2 - pt.x) < 1e-6);
  assert.ok(Math.abs((rect.topPct + rect.bottomPct) / 2 - pt.y) < 1e-6);

  // Goku Clothes/Attire reference crop (center ~64%, zoom 1.30x on 2:3 in 3:4 excludes top ~29% head)
  const clothes = computeCenteredViewportRect({ x: 50, y: 64, zoom: 1.3 }, 1024, 1536, 300, 400);
  assert.ok(clothes.topPct >= 25 && clothes.topPct <= 33, `Expected clothes top near 29%, got ${clothes.topPct}`);
  assert.ok(clothes.bottomPct >= 95, `Expected boots visible near bottom, got ${clothes.bottomPct}`);
});
