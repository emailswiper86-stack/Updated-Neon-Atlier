import test from 'node:test';
import assert from 'node:assert/strict';
import { detectFocusFromImageData } from './autoFocus';
import { computeCenteredViewportRect } from './framing';

function fillRect(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
  g: number,
  b: number
) {
  const rx0 = Math.max(0, Math.round(x0));
  const rx1 = Math.min(w, Math.round(x1));
  const ry0 = Math.max(0, Math.round(y0));
  const ry1 = Math.min(h, Math.round(y1));
  for (let y = ry0; y < ry1; y++) {
    for (let x = rx0; x < rx1; x++) {
      const idx = (y * w + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
}

/**
 * Simulates a 2:3 full-body anime scene with bookshelves/window backdrop, dark hair,
 * face at (fx, fy), extended arms, gi torso, pants, and boots down to bottom.
 */
function makeFullBodyPortraitScene(
  w: number,
  h: number,
  faceCenterXRatio: number,
  faceCenterYRatio: number
) {
  const data = new Uint8ClampedArray(w * h * 4);
  // Teal bookshelf backdrop left + beige curtain right + red floor
  fillRect(data, w, h, 0, 0, w * 0.72, h * 0.76, 22, 74, 82);
  fillRect(data, w, h, w * 0.72, 0, w, h * 0.76, 175, 165, 138);
  fillRect(data, w, h, 0, h * 0.76, w, h, 145, 58, 52);

  const fx = w * faceCenterXRatio;
  const fy = h * faceCenterYRatio;

  // Dark spiky hair crown above face
  fillRect(data, w, h, fx - w * 0.08, fy - h * 0.14, fx + w * 0.08, fy - h * 0.03, 18, 20, 26);

  // Face skin oval + symmetric dark eyes + mouth
  const rx = w * 0.055;
  const ry = h * 0.05;
  fillRect(data, w, h, fx - rx, fy - ry, fx + rx, fy + ry, 238, 194, 168);
  fillRect(data, w, h, fx - rx * 0.55, fy - ry * 0.25, fx - rx * 0.18, fy + ry * 0.05, 18, 22, 32);
  fillRect(data, w, h, fx + rx * 0.18, fy - ry * 0.25, fx + rx * 0.55, fy + ry * 0.05, 18, 22, 32);
  fillRect(data, w, h, fx - rx * 0.22, fy + ry * 0.52, fx + rx * 0.22, fy + ry * 0.64, 155, 85, 78);

  // Torso orange gi + blue undershirt + both outstretched arms
  const torsoTop = fy + ry * 1.1;
  const torsoBottom = h * 0.62;
  fillRect(data, w, h, fx - w * 0.10, torsoTop, fx + w * 0.10, torsoBottom, 242, 118, 24);
  fillRect(data, w, h, fx - w * 0.05, torsoTop, fx + w * 0.05, torsoTop + h * 0.08, 30, 58, 148);
  // Left & right bare forearms
  fillRect(data, w, h, fx - w * 0.16, torsoTop + h * 0.03, fx - w * 0.10, torsoTop + h * 0.22, 234, 186, 158);
  fillRect(data, w, h, fx + w * 0.10, torsoTop + h * 0.03, fx + w * 0.16, torsoTop + h * 0.22, 234, 186, 158);

  // Pants & boots down to y = 95%
  fillRect(data, w, h, fx - w * 0.10, torsoBottom, fx + w * 0.10, h * 0.85, 240, 112, 22);
  fillRect(data, w, h, fx - w * 0.10, h * 0.85, fx + w * 0.10, h * 0.95, 32, 48, 128);

  return data;
}

test('detectFocusFromImageData centers face tightly on full-body portrait & preserves arms/legs in attire without head', () => {
  const w = 160;
  const h = 240;
  const rgba = makeFullBodyPortraitScene(w, h, 0.5, 0.24);
  const res = detectFocusFromImageData(rgba, w, h);

  assert.equal(res.confidence, 'high');
  assert.ok(Math.abs(res.faceFocus.x - 50) <= 6, `Expected face x near 50, got ${res.faceFocus.x}`);
  assert.ok(Math.abs(res.faceFocus.y - 24) <= 6, `Expected face y near 24, got ${res.faceFocus.y}`);
  assert.ok((res.faceFocus.zoom ?? 0) >= 2.0, `Expected tight face zoom >= 2.0, got ${res.faceFocus.zoom}`);

  // Attire horizontal center should span balanced across both arms (~50%, NOT locked on one thigh)
  assert.ok(Math.abs(res.attireFocus.x - 50) <= 9, `Expected centered attire x near 50, got ${res.attireFocus.x}`);

  // Verify Clothes viewport preserves arms + boots while strictly excluding head above mouth (~26.5%)
  const attireRect = computeCenteredViewportRect(res.attireFocus, w, h, 3, 4);
  const mouthYApprox = 26.5;
  assert.ok(
    attireRect.topPct >= mouthYApprox - 1.5,
    `Clothes top (${attireRect.topPct.toFixed(1)}%) must not crop above mouth (${mouthYApprox}%)`
  );
  assert.ok(
    attireRect.leftPct <= 35 && attireRect.rightPct >= 65,
    `Clothes horizontally (${attireRect.leftPct.toFixed(1)}..${attireRect.rightPct.toFixed(1)}) must preserve both arms`
  );
  assert.ok(
    attireRect.bottomPct >= 88 && attireRect.bottomPct <= 100.5,
    `Clothes bottom (${attireRect.bottomPct.toFixed(1)}%) should preserve full pants/boots without void`
  );
});

test('detectFocusFromImageData works for off-center half-body characters', () => {
  const w = 160;
  const h = 240;
  const rgba = makeFullBodyPortraitScene(w, h, 0.34, 0.25);
  const res = detectFocusFromImageData(rgba, w, h);

  assert.equal(res.confidence, 'high');
  assert.ok(Math.abs(res.faceFocus.x - 34) <= 8, `Expected off-center face x near 34, got ${res.faceFocus.x}`);
  assert.ok(Math.abs(res.attireFocus.x - 34) <= 10, `Expected off-center attire x near 34, got ${res.attireFocus.x}`);
  const attireRect = computeCenteredViewportRect(res.attireFocus, w, h, 3, 4);
  assert.ok(
    attireRect.bottomPct <= 100.5,
    `Off-center attire bottom (${attireRect.bottomPct.toFixed(1)}%) must not leave black gap`
  );
});

test('detectFocusFromImageData fills bust-up attire crop cleanly without bottom void or above-mouth head', () => {
  const w = 160;
  const h = 240;
  // Bust portrait: face centered near 43%, mouth around 53%
  const rgba = makeFullBodyPortraitScene(w, h, 0.5, 0.43);
  const res = detectFocusFromImageData(rgba, w, h);
  const attireRect = computeCenteredViewportRect(res.attireFocus, w, h, 3, 4);

  assert.ok(
    attireRect.topPct >= res.faceFocus.y + 2.5,
    `Bust attire top (${attireRect.topPct.toFixed(1)}%) must stay below eye center (${res.faceFocus.y}%)`
  );
  assert.ok(
    attireRect.bottomPct <= 100.1,
    `Bust attire bottom (${attireRect.bottomPct.toFixed(1)}%) must not leave bottom black void`
  );
});

test('detectFocusFromImageData accurately centers split-lit asymmetrical full-body portraits without curtain/chest drift', () => {
  const w = 168;
  const h = 252;
  const data = new Uint8ClampedArray(w * h * 4);

  // Split-lit room: dark teal shelf left (0..45%), warm wood bookcase center-right (45..88%), bright sunlit curtain right (88..100%), red rug bottom (76..100%)
  fillRect(data, w, h, 0, 0, w * 0.45, h * 0.76, 18, 68, 76);
  fillRect(data, w, h, w * 0.45, 0, w * 0.88, h * 0.76, 128, 92, 62);
  fillRect(data, w, h, w * 0.88, 0, w, h * 0.76, 238, 232, 214);
  fillRect(data, w, h, 0, h * 0.76, w, h, 152, 52, 48);

  const fx = w * 0.5;
  const fy = h * 0.21;
  const rx = w * 0.058;
  const ry = h * 0.048;

  // Tall asymmetrical black spiky hair crown + bangs over left forehead
  fillRect(data, w, h, fx - w * 0.11, fy - h * 0.13, fx + w * 0.10, fy - h * 0.02, 16, 18, 22);
  fillRect(data, w, h, fx - rx * 0.8, fy - ry * 0.8, fx - rx * 0.1, fy - ry * 0.1, 16, 18, 22);

  // Split-lit face: slightly cooler left cheek, sunlit warm right cheek, symmetric dark eyes
  fillRect(data, w, h, fx - rx, fy - ry * 0.55, fx, fy + ry * 0.9, 204, 156, 134);
  fillRect(data, w, h, fx, fy - ry * 0.55, fx + rx, fy + ry * 0.9, 242, 196, 168);
  fillRect(data, w, h, fx - rx * 0.55, fy - ry * 0.2, fx - rx * 0.15, fy + ry * 0.12, 16, 18, 26);
  fillRect(data, w, h, fx + rx * 0.15, fy - ry * 0.2, fx + rx * 0.55, fy + ry * 0.12, 16, 18, 26);

  // Exposed chest skin below chin (must NOT drag face downward or pull right)
  fillRect(data, w, h, fx - w * 0.055, fy + ry * 0.95, fx + w * 0.055, h * 0.35, 236, 188, 158);

  // Orange gi torso + blue undershirt + wide outstretched fists (28%..72%)
  fillRect(data, w, h, fx - w * 0.12, h * 0.30, fx + w * 0.12, h * 0.62, 238, 114, 22);
  fillRect(data, w, h, fx - w * 0.045, h * 0.33, fx + w * 0.045, h * 0.42, 28, 56, 146);
  // Outstretched left & right forearms/fists
  fillRect(data, w, h, w * 0.28, h * 0.36, w * 0.38, h * 0.54, 234, 186, 158);
  fillRect(data, w, h, w * 0.62, h * 0.36, w * 0.72, h * 0.54, 234, 186, 158);
  // Orange pants + blue boots down to y = 95%
  fillRect(data, w, h, w * 0.36, h * 0.62, w * 0.64, h * 0.84, 238, 114, 22);
  fillRect(data, w, h, w * 0.35, h * 0.84, w * 0.46, h * 0.95, 28, 48, 132);
  fillRect(data, w, h, w * 0.54, h * 0.84, w * 0.65, h * 0.95, 28, 48, 132);

  const res = detectFocusFromImageData(data, w, h);
  assert.equal(res.confidence, 'high');
  assert.ok(
    Math.abs(res.faceFocus.x - 50) <= 3.0,
    `Split-lit face X drifted: expected ~50, got ${res.faceFocus.x}`
  );
  assert.ok(
    Math.abs(res.faceFocus.y - 20.5) <= 3.5,
    `Split-lit face Y drifted: expected ~20.5, got ${res.faceFocus.y}`
  );
  assert.ok(
    (res.faceFocus.zoom ?? 0) >= 2.6,
    `Split-lit face zoom should frame tightly (>= 2.6x), got ${res.faceFocus.zoom}`
  );
  assert.ok(
    Math.abs(res.attireFocus.x - 50) <= 3.0,
    `Split-lit attire X drifted toward bookcase/curtain: expected ~50, got ${res.attireFocus.x}`
  );
  assert.ok(
    (res.attireFocus.zoom ?? 0) >= 1.15 && (res.attireFocus.zoom ?? 0) <= 1.5,
    `Split-lit attire zoom should frame full body (~1.25x), got ${res.attireFocus.zoom}`
  );

  const attireRect = computeCenteredViewportRect(res.attireFocus, w, h, 3, 4);
  assert.ok(
    attireRect.leftPct <= 27 && attireRect.rightPct >= 73,
    `Clothes (${attireRect.leftPct.toFixed(1)}..${attireRect.rightPct.toFixed(1)}%) must include both outstretched fists (28..72%)`
  );
  assert.ok(
    attireRect.bottomPct >= 94 && attireRect.bottomPct <= 100.2,
    `Clothes bottom (${attireRect.bottomPct.toFixed(1)}%) must include boots without bottom void`
  );
});

test('detectFocusFromImageData flags low confidence on flat blank frame', () => {
  const w = 64;
  const h = 64;
  const flat = new Uint8ClampedArray(w * h * 4).fill(20);
  for (let i = 3; i < flat.length; i += 4) flat[i] = 255;

  const res = detectFocusFromImageData(flat, w, h);
  assert.equal(res.confidence, 'low');
});

test('detectFocusFromImageData zooms out cleanly to keep tall & wide spiky hair intact without clipping', () => {
  const w = 168;
  const h = 252;
  const data = new Uint8ClampedArray(w * h * 4);
  // Teal room left + warm curtain right + red rug
  fillRect(data, w, h, 0, 0, w * 0.72, h * 0.78, 28, 86, 94);
  fillRect(data, w, h, w * 0.72, 0, w, h * 0.78, 210, 198, 172);
  fillRect(data, w, h, 0, h * 0.78, w, h, 148, 56, 50);

  const fx = w * 0.51;
  const eyeY = h * 0.205;
  const rx = w * 0.065;
  const ry = h * 0.055;

  // Tall spiky black hair reaching y = 2% and lateral spikes spanning 32%..70%
  fillRect(data, w, h, fx - w * 0.09, h * 0.10, fx + w * 0.09, eyeY - ry * 0.2, 18, 20, 26);
  // Top tall spikes
  fillRect(data, w, h, fx - w * 0.035, h * 0.02, fx + w * 0.025, h * 0.12, 18, 20, 26);
  // Wide lateral spikes
  fillRect(data, w, h, w * 0.32, h * 0.11, fx, h * 0.18, 18, 20, 26);
  fillRect(data, w, h, fx, h * 0.11, w * 0.70, h * 0.18, 18, 20, 26);

  // Face + eyes + chin (chin ~27%)
  fillRect(data, w, h, fx - rx, eyeY - ry * 0.5, fx + rx, h * 0.27, 238, 194, 168);
  fillRect(data, w, h, fx - rx * 0.56, eyeY - ry * 0.18, fx - rx * 0.16, eyeY + ry * 0.14, 18, 20, 28);
  fillRect(data, w, h, fx + rx * 0.16, eyeY - ry * 0.18, fx + rx * 0.56, eyeY + ry * 0.14, 18, 20, 28);

  // Gi body below
  fillRect(data, w, h, fx - w * 0.13, h * 0.30, fx + w * 0.13, h * 0.85, 240, 114, 22);

  const res = detectFocusFromImageData(data, w, h);
  const faceRect = computeCenteredViewportRect(res.faceFocus, w, h, 3, 4);

  assert.ok(
    faceRect.topPct <= 2.5,
    `Top spiky hair (2%) clipped: viewport top is ${faceRect.topPct.toFixed(1)}% (zoom ${res.faceFocus.zoom}x, y=${res.faceFocus.y}%)`
  );
  assert.ok(
    faceRect.leftPct <= 32.5 && faceRect.rightPct >= 69.5,
    `Side spiky hair (32..70%) clipped: viewport X is ${faceRect.leftPct.toFixed(1)}..${faceRect.rightPct.toFixed(1)}% (zoom ${res.faceFocus.zoom}x)`
  );
  assert.ok(
    faceRect.bottomPct >= 27.5,
    `Chin (27%) clipped: viewport bottom is ${faceRect.bottomPct.toFixed(1)}%`
  );
  assert.ok(
    res.faceFocus.y >= 17.5 && res.faceFocus.y <= 21.0,
    `Expected face Y near slightly above eyes (~19%), got ${res.faceFocus.y}%`
  );
});

test('detectFocusFromImageData centers between eyes (slightly higher) and fits tall exposed forehead + blonde hair against sunlit wall', () => {
  const w = 168;
  const h = 252;
  const data = new Uint8ClampedArray(w * h * 4);
  // Dark bookcase left, teal wall center, sunlit beige curtain right
  fillRect(data, w, h, 0, 0, w * 0.36, h * 0.85, 58, 38, 24);
  fillRect(data, w, h, w * 0.36, 0, w * 0.78, h * 0.85, 44, 96, 102);
  fillRect(data, w, h, w * 0.78, 0, w, h * 0.85, 232, 224, 206);
  fillRect(data, w, h, 0, h * 0.85, w, h, 198, 186, 168);

  const fx = w * 0.49;
  const eyeY = h * 0.192;
  const rx = w * 0.085;
  const ry = h * 0.072;

  // Golden blonde bob hair crown reaching y = 3%
  fillRect(data, w, h, fx - rx * 1.45, h * 0.03, fx + rx * 1.45, h * 0.29, 236, 204, 118);
  // Large exposed forehead (9%..19%) + cheeks + chin (28%)
  fillRect(data, w, h, fx - rx, h * 0.09, fx + rx, h * 0.28, 240, 198, 178);
  // Symmetric dark/blue eyes at 19.2%
  fillRect(data, w, h, fx - rx * 0.58, eyeY - ry * 0.14, fx - rx * 0.18, eyeY + ry * 0.14, 26, 62, 118);
  fillRect(data, w, h, fx + rx * 0.18, eyeY - ry * 0.14, fx + rx * 0.58, eyeY + ry * 0.14, 26, 62, 118);
  // Mouth at 24.5%
  fillRect(data, w, h, fx - rx * 0.20, h * 0.242, fx + rx * 0.20, h * 0.252, 176, 102, 102);

  // Outfit below
  fillRect(data, w, h, fx - w * 0.16, h * 0.33, fx + w * 0.16, h * 0.62, 236, 236, 240);
  fillRect(data, w, h, fx - w * 0.15, h * 0.62, fx + w * 0.15, h * 0.90, 26, 28, 34);

  const res = detectFocusFromImageData(data, w, h);
  const faceRect = computeCenteredViewportRect(res.faceFocus, w, h, 3, 4);

  assert.ok(
    Math.abs(res.faceFocus.x - 49) <= 3.5,
    `Face X drifted toward sunlit curtain: expected ~49, got ${res.faceFocus.x}`
  );
  assert.ok(
    res.faceFocus.y >= 15.5 && res.faceFocus.y <= 19.2,
    `Expected face Y between eyes/slightly higher (15.5..19.2%), got ${res.faceFocus.y}%`
  );
  assert.ok(
    faceRect.topPct <= 3.5,
    `Blonde hair crown & large forehead (3%) clipped: viewport top is ${faceRect.topPct.toFixed(1)}%`
  );
  assert.ok(
    faceRect.bottomPct >= 28.0,
    `Chin (28%) clipped: viewport bottom is ${faceRect.bottomPct.toFixed(1)}%`
  );
});

test('detectFocusFromImageData avoids over-zooming or locking on dark bangs on upper-body portraits', () => {
  const w = 168;
  const h = 252;
  const data = new Uint8ClampedArray(w * h * 4);
  // Dark bookcase left, warm floor/curtain right
  fillRect(data, w, h, 0, 0, w * 0.62, h, 52, 34, 24);
  fillRect(data, w, h, w * 0.62, 0, w, h, 188, 176, 152);

  const fx = w * 0.52;
  const eyeY = h * 0.188;
  const rx = w * 0.095;
  const ry = h * 0.08;

  // Black hair crown + bangs covering forehead down to 15.5%
  fillRect(data, w, h, fx - rx * 1.38, h * 0.02, fx + rx * 1.38, h * 0.28, 18, 20, 24);
  // Face below bangs (15.5%..28%)
  fillRect(data, w, h, fx - rx, h * 0.155, fx + rx, h * 0.28, 242, 198, 176);
  // Eyes at 18.8%
  fillRect(data, w, h, fx - rx * 0.56, eyeY - ry * 0.14, fx - rx * 0.16, eyeY + ry * 0.14, 24, 72, 132);
  fillRect(data, w, h, fx + rx * 0.16, eyeY - ry * 0.14, fx + rx * 0.56, eyeY + ry * 0.14, 24, 72, 132);
  // Smile at 24.5%
  fillRect(data, w, h, fx - rx * 0.24, h * 0.242, fx + rx * 0.24, h * 0.254, 180, 96, 98);

  // White shirt + red pants below
  fillRect(data, w, h, fx - w * 0.18, h * 0.34, fx + w * 0.18, h * 0.62, 238, 240, 242);
  fillRect(data, w, h, fx - w * 0.17, h * 0.62, fx + w * 0.17, h * 0.96, 168, 28, 24);

  const res = detectFocusFromImageData(data, w, h);
  const faceRect = computeCenteredViewportRect(res.faceFocus, w, h, 3, 4);

  assert.ok(
    res.faceFocus.y >= 15.5 && res.faceFocus.y <= 19.2,
    `Locked onto bangs instead of slightly above eyes: got face y=${res.faceFocus.y}%`
  );
  assert.ok(
    (res.faceFocus.zoom ?? 0) <= 2.95,
    `Over-zoomed on upper-body portrait: got ${res.faceFocus.zoom}x`
  );
  assert.ok(
    faceRect.topPct <= 2.8 && faceRect.bottomPct >= 28.0,
    `Expected full hair crown (2%) and chin (28%) inside frame, got ${faceRect.topPct.toFixed(1)}..${faceRect.bottomPct.toFixed(1)}% (zoom ${res.faceFocus.zoom}x)`
  );
});
