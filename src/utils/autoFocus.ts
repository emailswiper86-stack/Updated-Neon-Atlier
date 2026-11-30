import { FocalPoint } from '../types';
import {
  DEFAULT_ATTIRE_FOCUS,
  DEFAULT_FACE_FOCUS,
  clampFocalPoint,
  computeCenteredViewportRect,
  isStandardPortrait23,
} from './framing';

export interface AutoFocusDetectionResult {
  faceFocus: FocalPoint;
  attireFocus: FocalPoint;
  confidence: 'high' | 'medium' | 'low';
  reason: string;
}

/**
 * Downsamples RGBA buffer into a clean perceptual working grid (up to 84x126)
 * computing integral images (summed area tables) for O(1) multi-scale face & body queries.
 */
export function detectFocusFromImageData(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): AutoFocusDetectionResult {
  if (!rgba.length || width < 16 || height < 16) {
    return {
      faceFocus: { ...DEFAULT_FACE_FOCUS },
      attireFocus: { ...DEFAULT_ATTIRE_FOCUS },
      confidence: 'low',
      reason: 'Image dimensions too small for subject detection.',
    };
  }

  const maxWorkW = 84;
  const maxWorkH = 126;
  const scale = Math.min(1, maxWorkW / width, maxWorkH / height);
  const gw = Math.max(24, Math.min(width, Math.round(width * scale)));
  const gh = Math.max(24, Math.min(height, Math.round(height * scale)));
  const nPixels = gw * gh;

  const rArr = new Float32Array(nPixels);
  const gArr = new Float32Array(nPixels);
  const bArr = new Float32Array(nPixels);
  const lumaArr = new Float32Array(nPixels);
  const chromaArr = new Float32Array(nPixels);
  const warmSkinArr = new Float32Array(nPixels);
  const coolSkinArr = new Float32Array(nPixels);
  const darkArr = new Float32Array(nPixels);
  const edgeArr = new Float32Array(nPixels);

  let validCount = 0;
  let totalChroma = 0;
  let meanR = 0;
  let meanLuma = 0;
  let lumaSq = 0;

  for (let gy = 0; gy < gh; gy++) {
    const sy0 = Math.floor((gy * height) / gh);
    const sy1 = Math.max(sy0 + 1, Math.floor(((gy + 1) * height) / gh));
    for (let gx = 0; gx < gw; gx++) {
      const sx0 = Math.floor((gx * width) / gw);
      const sx1 = Math.max(sx0 + 1, Math.floor(((gx + 1) * width) / gw));

      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let cnt = 0;
      const stepY = Math.max(1, Math.floor((sy1 - sy0) / 3));
      const stepX = Math.max(1, Math.floor((sx1 - sx0) / 3));
      for (let sy = sy0; sy < sy1; sy += stepY) {
        for (let sx = sx0; sx < sx1; sx += stepX) {
          const i = (sy * width + sx) * 4;
          if (rgba[i + 3] < 25) continue;
          sumR += rgba[i];
          sumG += rgba[i + 1];
          sumB += rgba[i + 2];
          cnt++;
        }
      }

      const idx = gy * gw + gx;
      if (cnt === 0) continue;

      const R = sumR / cnt;
      const G = sumG / cnt;
      const B = sumB / cnt;
      rArr[idx] = R;
      gArr[idx] = G;
      bArr[idx] = B;

      const luma = (0.299 * R + 0.587 * G + 0.114 * B) / 255;
      const maxC = Math.max(R, G, B);
      const minC = Math.min(R, G, B);
      const chroma = (maxC - minC) / 255;

      lumaArr[idx] = luma;
      chromaArr[idx] = chroma;

      // Warm peach/tan/fair/deep anime & photo skin cue (excludes super-saturated neon orange gi, blonde hair & yellow walls)
      const rbDiff = (R - B) / 255;
      const rgDiff = (R - G) / 255;
      const gbDiff = (G - B) / 255;
      const isWarmSkin =
        R > 92 &&
        G > 62 &&
        R >= G - 6 &&
        G >= B - 8 &&
        rbDiff >= 0.045 &&
        rbDiff <= 0.48 &&
        rgDiff >= -0.02 &&
        rgDiff <= 0.34 &&
        gbDiff <= Math.max(0.035, rgDiff * 1.05) &&
        chroma <= 0.52 &&
        luma >= 0.32 &&
        luma <= 0.96
          ? Math.max(0.2, 1 - Math.abs(chroma - 0.24) * 1.4)
          : 0;

      // Cool / pale illustration skin cue (e.g. light-blue / lavender / alabaster character skin)
      const isCoolPaleSkin =
        isWarmSkin === 0 &&
        luma >= 0.52 &&
        luma <= 0.95 &&
        chroma <= 0.42 &&
        B >= G - 8 &&
        G >= R - 10
          ? 0.55
          : 0;

      warmSkinArr[idx] = isWarmSkin;
      coolSkinArr[idx] = isCoolPaleSkin;
      darkArr[idx] = luma < 0.3 ? Math.min(1, (0.35 - luma) * 3) : 0;

      validCount++;
      totalChroma += chroma;
      meanR += R;
      meanLuma += luma;
      lumaSq += luma * luma;
    }
  }

  if (validCount < 16) {
    return {
      faceFocus: { ...DEFAULT_FACE_FOCUS },
      attireFocus: { ...DEFAULT_ATTIRE_FOCUS },
      confidence: 'low',
      reason: 'Image contains insufficient opaque pixels.',
    };
  }

  const avgLuma = meanLuma / validCount;
  const globalLumaVar = Math.max(0, lumaSq / validCount - avgLuma * avgLuma);

  // Edge gradient map across downsampled working grid
  let totalEdge = 0;
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const idx = y * gw + x;
      const idxR = y * gw + Math.min(gw - 1, x + 1);
      const idxD = Math.min(gh - 1, y + 1) * gw + x;
      const dX =
        (Math.abs(rArr[idx] - rArr[idxR]) +
          Math.abs(gArr[idx] - gArr[idxR]) +
          Math.abs(bArr[idx] - bArr[idxR])) /
        (255 * 3);
      const dY =
        (Math.abs(rArr[idx] - rArr[idxD]) +
          Math.abs(gArr[idx] - gArr[idxD]) +
          Math.abs(bArr[idx] - bArr[idxD])) /
        (255 * 3);
      const e = Math.min(1, dX + dY);
      edgeArr[idx] = e;
      totalEdge += e;
    }
  }

  if (globalLumaVar < 0.002 && totalEdge / validCount < 0.015 && totalChroma / validCount < 0.04) {
    return {
      faceFocus: { ...DEFAULT_FACE_FOCUS },
      attireFocus: { ...DEFAULT_ATTIRE_FOCUS },
      confidence: 'low',
      reason: 'Flat or near-uniform image detected; position Face and Attire manually.',
    };
  }

  // Build summed area tables (stride gw + 1)
  const satW = gw + 1;
  const makeSat = (src: Float32Array): Float64Array => {
    const sat = new Float64Array((gh + 1) * satW);
    for (let y = 1; y <= gh; y++) {
      let rowSum = 0;
      const srcRow = (y - 1) * gw;
      const curRow = y * satW;
      const prevRow = (y - 1) * satW;
      for (let x = 1; x <= gw; x++) {
        rowSum += src[srcRow + (x - 1)];
        sat[curRow + x] = sat[prevRow + x] + rowSum;
      }
    }
    return sat;
  };

  // Precompute per-row left & right background margin colors + top corners so split rooms
  // (e.g., dark bookcase left + bright sunlit curtain right + colored floor) do NOT masquerade as skin/arms.
  const marginCols = Math.max(2, Math.floor(gw * 0.06));
  const leftBgR = new Float32Array(gh);
  const leftBgG = new Float32Array(gh);
  const leftBgB = new Float32Array(gh);
  const rightBgR = new Float32Array(gh);
  const rightBgG = new Float32Array(gh);
  const rightBgB = new Float32Array(gh);

  for (let y = 0; y < gh; y++) {
    let lr = 0, lg = 0, lb = 0, lc = 0;
    let rr = 0, rg = 0, rb = 0, rc = 0;
    const y0 = Math.max(0, y - 2);
    const y1 = Math.min(gh - 1, y + 2);
    for (let yy = y0; yy <= y1; yy++) {
      for (let x = 0; x < marginCols; x++) {
        const li = yy * gw + x;
        lr += rArr[li]; lg += gArr[li]; lb += bArr[li]; lc++;
        const ri = yy * gw + (gw - 1 - x);
        rr += rArr[ri]; rg += gArr[ri]; rb += bArr[ri]; rc++;
      }
    }
    leftBgR[y] = lr / Math.max(1, lc);
    leftBgG[y] = lg / Math.max(1, lc);
    leftBgB[y] = lb / Math.max(1, lc);
    rightBgR[y] = rr / Math.max(1, rc);
    rightBgG[y] = rg / Math.max(1, rc);
    rightBgB[y] = rb / Math.max(1, rc);
  }

  const topLeftBg = { r: leftBgR[Math.min(gh - 1, Math.floor(gh * 0.08))], g: leftBgG[Math.min(gh - 1, Math.floor(gh * 0.08))], b: leftBgB[Math.min(gh - 1, Math.floor(gh * 0.08))] };
  const topRightBg = { r: rightBgR[Math.min(gh - 1, Math.floor(gh * 0.08))], g: rightBgG[Math.min(gh - 1, Math.floor(gh * 0.08))], b: rightBgB[Math.min(gh - 1, Math.floor(gh * 0.08))] };

  const bgDistArr = new Float32Array(nPixels);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      const r = rArr[i];
      const g = gArr[i];
      const b = bArr[i];
      const dL = (Math.abs(r - leftBgR[y]) + Math.abs(g - leftBgG[y]) + Math.abs(b - leftBgB[y])) / (255 * 3);
      const dR = (Math.abs(r - rightBgR[y]) + Math.abs(g - rightBgG[y]) + Math.abs(b - rightBgB[y])) / (255 * 3);
      const dTL = (Math.abs(r - topLeftBg.r) + Math.abs(g - topLeftBg.g) + Math.abs(b - topLeftBg.b)) / (255 * 3);
      const dTR = (Math.abs(r - topRightBg.r) + Math.abs(g - topRightBg.g) + Math.abs(b - topRightBg.b)) / (255 * 3);
      bgDistArr[i] = Math.min(dL, dR, dTL, dTR);
    }
  }

  const satWarm = makeSat(warmSkinArr);
  const satCool = makeSat(coolSkinArr);
  const satDark = makeSat(darkArr);
  const satEdge = makeSat(edgeArr);
  const satLuma = makeSat(lumaArr);
  const satChroma = makeSat(chromaArr);
  const satBgDist = makeSat(bgDistArr);

  const boxMean = (sat: Float64Array, x0: number, y0: number, x1: number, y1: number): number => {
    const ax = Math.max(0, Math.min(gw, Math.round(x0)));
    const ay = Math.max(0, Math.min(gh, Math.round(y0)));
    const bx = Math.max(0, Math.min(gw, Math.round(x1)));
    const by = Math.max(0, Math.min(gh, Math.round(y1)));
    if (bx <= ax || by <= ay) return 0;
    const area = (bx - ax) * (by - ay);
    const sum = sat[by * satW + bx] - sat[ay * satW + bx] - sat[by * satW + ax] + sat[ay * satW + ax];
    return sum / area;
  };

  // Determine whether the image has meaningful warm skin overall; if none, fall back softly to cool anime skin
  const totalWarmMean = boxMean(satWarm, 0, 0, gw, gh);
  const useCoolFallback = totalWarmMean < 0.012;

  // Pixel-wise bilateral facial mirror symmetry helper around (cx, cy) within (rx, ry)
  const computeMirrorSymmetry = (cx: number, cy: number, rx: number, ry: number): number => {
    const dxMax = Math.max(2, Math.round(rx * 0.82));
    const dyMin = -Math.round(ry * 0.55);
    const dyMax = Math.round(ry * 0.65);
    let diffSum = 0;
    let skinMatchSum = 0;
    let count = 0;
    for (let dy = dyMin; dy <= dyMax; dy++) {
      const py = Math.round(cy + dy);
      if (py < 0 || py >= gh) continue;
      for (let dx = 1; dx <= dxMax; dx++) {
        const lx = Math.round(cx - dx);
        const rxCol = Math.round(cx + dx);
        if (lx < 0 || rxCol >= gw) continue;
        const li = py * gw + lx;
        const ri = py * gw + rxCol;
        const lSkin = warmSkinArr[li] + (useCoolFallback ? coolSkinArr[li] * 0.8 : 0);
        const rSkin = warmSkinArr[ri] + (useCoolFallback ? coolSkinArr[ri] * 0.8 : 0);
        const lumaDiff = Math.abs(lumaArr[li] - lumaArr[ri]);
        const skinDiff = Math.abs(lSkin - rSkin);
        diffSum += lumaDiff * 0.65 + skinDiff * 0.55;
        skinMatchSum += Math.min(lSkin, rSkin);
        count++;
      }
    }
    if (count === 0) return 0.4;
    const avgDiff = diffSum / count;
    const sharedSkin = skinMatchSum / count;
    return Math.max(0.25, Math.min(1.25, 1.0 - avgDiff * 1.4 + sharedSkin * 0.35));
  };

  // Multi-scale Face Detector sweeping head half-widths across scales
  const minDim = Math.min(gw, gh);
  const candidateRadii = [
    Math.max(3, Math.round(minDim * 0.055)), // Full-body portrait head
    Math.max(4, Math.round(minDim * 0.072)), // Full/3-quarter head
    Math.max(5, Math.round(minDim * 0.095)), // Three-quarter figure head
    Math.max(7, Math.round(minDim * 0.135)), // Half-body / waist-up figure
    Math.max(10, Math.round(minDim * 0.21)), // Close-up shoulder/bust
    Math.max(13, Math.round(minDim * 0.30)), // Extreme portrait close-up
  ];

  interface FacePeak {
    score: number;
    cx: number;
    cy: number;
    rx: number;
    ry: number;
  }
  const topPeaks: FacePeak[] = [];
  const stepGrid = Math.max(1, Math.round(gw / 48));

  const scoreFaceCandidate = (cx: number, cy: number, rx: number, ry: number, usePixelSym: boolean): number => {
    const warmCore = boxMean(satWarm, cx - rx * 0.65, cy - ry * 0.55, cx + rx * 0.65, cy + ry * 0.62);
    const coolCore = useCoolFallback
      ? boxMean(satCool, cx - rx * 0.65, cy - ry * 0.55, cx + rx * 0.65, cy + ry * 0.62)
      : 0;
    const skinScore = warmCore + coolCore * 0.8;
    if (skinScore < 0.08) return -1;

    // Central spine should sit on genuine foreground skin/face, NOT half room-wall background
    const centerSkin = boxMean(satWarm, cx - rx * 0.32, cy - ry * 0.35, cx + rx * 0.32, cy + ry * 0.45) +
      (useCoolFallback ? boxMean(satCool, cx - rx * 0.32, cy - ry * 0.35, cx + rx * 0.32, cy + ry * 0.45) * 0.8 : 0);
    const fgPurity = boxMean(satBgDist, cx - rx * 0.62, cy - ry * 0.5, cx + rx * 0.62, cy + ry * 0.55);
    if (fgPurity < 0.035 && skinScore < 0.25) return -1;

    // Eye-pair contrast: symmetric dark eyes in upper-middle band [cy - 0.26*ry .. cy + 0.16*ry]
    const leftEyeDark = boxMean(satDark, cx - rx * 0.62, cy - ry * 0.26, cx - rx * 0.10, cy + ry * 0.16);
    const rightEyeDark = boxMean(satDark, cx + rx * 0.10, cy - ry * 0.26, cx + rx * 0.62, cy + ry * 0.16);
    const leftEyeEdge = boxMean(satEdge, cx - rx * 0.65, cy - ry * 0.26, cx - rx * 0.08, cy + ry * 0.16);
    const rightEyeEdge = boxMean(satEdge, cx + rx * 0.08, cy - ry * 0.26, cx + rx * 0.65, cy + ry * 0.16);
    const eyePairDark = Math.sqrt(Math.max(0, leftEyeDark * rightEyeDark));
    const eyePairEdge = Math.sqrt(Math.max(0, leftEyeEdge * rightEyeEdge));

    // Cheek continuity & lower-face warmth (prevents forehead+bangs from scoring higher than actual eyes+cheeks!)
    const cheekWarm =
      boxMean(satWarm, cx - rx * 0.55, cy + ry * 0.08, cx + rx * 0.55, cy + ry * 0.68) +
      (useCoolFallback
        ? boxMean(satCool, cx - rx * 0.55, cy + ry * 0.08, cx + rx * 0.55, cy + ry * 0.68) * 0.75
        : 0);
    if (cheekWarm < 0.10) return -1;

    const cheekLuma = boxMean(satLuma, cx - rx * 0.50, cy + ry * 0.12, cx + rx * 0.50, cy + ry * 0.55);
    const eyeBandLuma = boxMean(satLuma, cx - rx * 0.60, cy - ry * 0.24, cx + rx * 0.60, cy + ry * 0.14);
    const browContrast = Math.max(0, cheekLuma - eyeBandLuma);

    // Outer face boundary transition: prevents tiny sub-windows inside a larger face from outscoring true face scale
    const outerLeftSkin =
      boxMean(satWarm, cx - rx * 1.28, cy - ry * 0.35, cx - rx * 0.85, cy + ry * 0.45) +
      (useCoolFallback ? boxMean(satCool, cx - rx * 1.28, cy - ry * 0.35, cx - rx * 0.85, cy + ry * 0.45) * 0.8 : 0);
    const outerRightSkin =
      boxMean(satWarm, cx + rx * 0.85, cy - ry * 0.35, cx + rx * 1.28, cy + ry * 0.45) +
      (useCoolFallback ? boxMean(satCool, cx + rx * 0.85, cy - ry * 0.35, cx + rx * 1.28, cy + ry * 0.45) * 0.8 : 0);
    const sideSkinDropoff = Math.max(0, skinScore - (outerLeftSkin + outerRightSkin) * 0.5);
    const scaleSupport = 1 + Math.min(0.15, (rx / minDim) * 0.42);

    // Hair cap above forehead
    const hairBandWarm = boxMean(satWarm, cx - rx * 0.72, cy - ry * 1.50, cx + rx * 0.72, cy - ry * 0.68);
    const hairBandEdge = boxMean(satEdge, cx - rx * 0.82, cy - ry * 1.50, cx + rx * 0.82, cy - ry * 0.62);
    const hairBandLuma = boxMean(satLuma, cx - rx * 0.72, cy - ry * 1.50, cx + rx * 0.72, cy - ry * 0.68);
    const hairTransition =
      Math.max(0, skinScore - hairBandWarm) * 0.5 +
      Math.abs(cheekLuma - hairBandLuma) * 0.45 +
      Math.min(0.2, hairBandEdge);

    // Reject shifting into wall/background on either side of face
    const leftBg = boxMean(satBgDist, cx - rx * 0.95, cy - ry * 0.5, cx - rx * 0.25, cy + ry * 0.5);
    const rightBg = boxMean(satBgDist, cx + rx * 0.25, cy - ry * 0.5, cx + rx * 0.95, cy + ry * 0.5);
    const sideBalance = Math.max(0.45, 1 - Math.abs(leftBg - rightBg) * 2.2);

    const leftLuma = boxMean(satLuma, cx - rx * 0.72, cy - ry * 0.5, cx, cy + ry * 0.55);
    const rightLuma = boxMean(satLuma, cx, cy - ry * 0.5, cx + rx * 0.72, cy + ry * 0.55);
    const meanSym = Math.max(0.25, 1 - Math.abs(leftLuma - rightLuma) * 2.2);
    const symmetry = usePixelSym ? computeMirrorSymmetry(cx, cy, rx, ry) : meanSym;

    const belowEdge = boxMean(satEdge, cx - rx * 0.9, cy + ry * 0.7, cx + rx * 0.9, cy + ry * 1.5);
    const interiorChroma = boxMean(satChroma, cx - rx * 0.6, cy - ry * 0.4, cx + rx * 0.6, cy + ry * 0.55);

    const xNorm = cx / gw;
    const yNorm = cy / gh;
    const centerPrior = 0.78 + 0.22 * Math.exp(-Math.pow((xNorm - 0.5) / 0.35, 2));
    const yPrior = rx >= minDim * 0.2
      ? 0.8 + 0.2 * Math.exp(-Math.pow((yNorm - 0.44) / 0.24, 2))
      : 0.74 + 0.26 * Math.exp(-Math.pow((yNorm - 0.23) / 0.16, 2));

    const featureScore =
      skinScore * 1.12 +
      centerSkin * 0.92 +
      cheekWarm * 1.28 +
      eyePairEdge * 2.2 +
      eyePairDark * 1.85 +
      browContrast * 1.15 +
      hairTransition * 0.7 +
      sideSkinDropoff * 0.75 +
      Math.min(0.25, fgPurity) * 1.15 +
      Math.min(0.18, belowEdge) * 0.5 -
      Math.max(0, interiorChroma - 0.45) * 0.85;

    return featureScore * symmetry * sideBalance * yPrior * centerPrior * scaleSupport;
  };

  for (const rx of candidateRadii) {
    const ry = Math.max(rx, Math.round(rx * 1.15));
    const minY = Math.max(2, Math.round(gh * 0.07));
    const maxY = rx >= minDim * 0.2 ? Math.round(gh * 0.72) : Math.round(gh * 0.54);

    for (let cy = minY; cy <= maxY; cy += stepGrid) {
      for (let cx = Math.max(2, Math.round(gw * 0.12)); cx <= Math.min(gw - 3, Math.round(gw * 0.88)); cx += stepGrid) {
        const s = scoreFaceCandidate(cx, cy, rx, ry, false);
        if (s > 0.4) {
          topPeaks.push({ score: s, cx, cy, rx, ry });
          if (topPeaks.length > 24) {
            topPeaks.sort((a, b) => b.score - a.score);
            topPeaks.length = 12;
          }
        }
      }
    }
  }

  let bestScore = -1;
  let bestCx = gw * 0.5;
  let bestCy = gh * 0.24;
  let bestRx = Math.max(4, Math.round(minDim * 0.085));
  let bestRy = Math.round(bestRx * 1.15);

  // Fine 1px re-scoring with true pixel-wise mirror symmetry around top coarse peaks
  topPeaks.sort((a, b) => b.score - a.score);
  const seedPeaks = topPeaks.slice(0, 6);
  for (const peak of seedPeaks) {
    const radX = Math.max(3, Math.round(peak.rx * 1.15));
    const radY = Math.max(3, Math.round(peak.ry * 0.85));
    for (let cy = Math.max(2, peak.cy - radY); cy <= Math.min(gh - 3, peak.cy + radY); cy++) {
      for (let cx = Math.max(2, peak.cx - radX); cx <= Math.min(gw - 3, peak.cx + radX); cx++) {
        const s = scoreFaceCandidate(cx, cy, peak.rx, peak.ry, true);
        if (s > bestScore) {
          bestScore = s;
          bestCx = cx;
          bestCy = cy;
          bestRx = peak.rx;
          bestRy = peak.ry;
        }
      }
    }
  }

  const hasReliableFace = bestScore > 0.85;
  if (!hasReliableFace) {
    let sigSum = 0;
    let sigX = 0;
    let sigY = 0;
    for (let y = Math.floor(gh * 0.08); y < Math.floor(gh * 0.48); y++) {
      for (let x = Math.floor(gw * 0.14); x < Math.floor(gw * 0.86); x++) {
        const w = edgeArr[y * gw + x] * 1.5 + chromaArr[y * gw + x] * 0.4;
        if (w > 0.16) {
          sigSum += w;
          sigX += x * w;
          sigY += y * w;
        }
      }
    }
    if (sigSum < 4) {
      const isStd = isStandardPortrait23(width, height);
      return {
        faceFocus: { ...DEFAULT_FACE_FOCUS },
        attireFocus: { ...DEFAULT_ATTIRE_FOCUS },
        confidence: isStd ? 'medium' : 'low',
        reason: 'Low facial contrast detected; verify Face & Attire framing manually.',
      };
    }
    bestCx = sigX / sigSum;
    bestCy = sigY / sigSum;
    bestRx = Math.max(4, Math.round(minDim * 0.09));
    bestRy = Math.round(bestRx * 1.15);
  }

  // Refine horizontal midline using face skin bounds, bilateral eye-mirror center, and clamped skull silhouette
  // so asymmetric hair curtains or bright sunlit curtains cannot drag Face X away from the nose bridge.
  const skinProbeX0 = Math.max(0, Math.floor(bestCx - bestRx * 1.85));
  const skinProbeX1 = Math.min(gw - 1, Math.ceil(bestCx + bestRx * 1.85));
  const refY0 = Math.max(0, Math.floor(bestCy - bestRy * 0.55));
  const refY1 = Math.min(gh - 1, Math.ceil(bestCy + bestRy * 0.65));

  let skinMidSum = 0;
  let skinMidWeight = 0;
  let skullMidSum = 0;
  let skullMidWeight = 0;
  const halfSkinSpans: number[] = [];

  for (let y = refY0; y <= refY1; y++) {
    const walkStart = Math.max(skinProbeX0, Math.min(skinProbeX1, Math.round(bestCx)));
    let headL = walkStart;
    let gapL = 0;
    for (let x = walkStart; x >= Math.max(0, Math.floor(bestCx - bestRx * 1.45)); x--) {
      const i = y * gw + x;
      const isHeadPx =
        bgDistArr[i] >= 0.065 ||
        warmSkinArr[i] >= 0.15 ||
        (useCoolFallback && coolSkinArr[i] >= 0.15);
      if (isHeadPx) {
        headL = x;
        gapL = 0;
      } else {
        gapL++;
        if (gapL >= 2) break;
      }
    }

    let headR = walkStart;
    let gapR = 0;
    for (let x = walkStart; x <= Math.min(gw - 1, Math.ceil(bestCx + bestRx * 1.45)); x++) {
      const i = y * gw + x;
      const isHeadPx =
        bgDistArr[i] >= 0.065 ||
        warmSkinArr[i] >= 0.15 ||
        (useCoolFallback && coolSkinArr[i] >= 0.15);
      if (isHeadPx) {
        headR = x;
        gapR = 0;
      } else {
        gapR++;
        if (gapR >= 2) break;
      }
    }

    let skinL = walkStart;
    let sGapL = 0;
    let foundSkinL = false;
    for (let x = walkStart; x >= skinProbeX0; x--) {
      const i = y * gw + x;
      const skin = warmSkinArr[i] + (useCoolFallback ? coolSkinArr[i] * 0.8 : 0);
      if (skin >= 0.13) {
        skinL = x;
        foundSkinL = true;
        sGapL = 0;
      } else {
        sGapL++;
        if (sGapL >= 2) break;
      }
    }

    let skinR = walkStart;
    let sGapR = 0;
    let foundSkinR = false;
    for (let x = walkStart; x <= skinProbeX1; x++) {
      const i = y * gw + x;
      const skin = warmSkinArr[i] + (useCoolFallback ? coolSkinArr[i] * 0.8 : 0);
      if (skin >= 0.13) {
        skinR = x;
        foundSkinR = true;
        sGapR = 0;
      } else {
        sGapR++;
        if (sGapR >= 2) break;
      }
    }

    if (foundSkinL && foundSkinR && skinR - skinL >= 3) {
      const span = (skinR - skinL) / 2;
      halfSkinSpans.push(span);
      const sMid = (skinL + skinR) / 2;
      skinMidSum += sMid * (span + 1);
      skinMidWeight += span + 1;
    }

    const spanW = headR - headL;
    if (spanW >= 3 && spanW <= bestRx * 3.1) {
      const headMid = (headL + headR) / 2;
      skullMidSum += headMid * spanW;
      skullMidWeight += spanW;
    }
  }

  // Bilateral mirror symmetry horizontal fine-tuning right across eye-cheek region
  let bestSymCx = bestCx;
  let bestSymVal = -1;
  const symShiftLim = Math.max(1, Math.round(bestRx * 0.45));
  for (let cxCand = Math.max(2, Math.round(bestCx) - symShiftLim); cxCand <= Math.min(gw - 3, Math.round(bestCx) + symShiftLim); cxCand++) {
    const sym = computeMirrorSymmetry(cxCand, bestCy, bestRx, bestRy);
    if (sym > bestSymVal) {
      bestSymVal = sym;
      bestSymCx = cxCand;
    }
  }

  const skinMidAvg = skinMidWeight > 0.5 ? skinMidSum / skinMidWeight : bestCx;
  const skullMidAvg = skullMidWeight > 0.5 ? skullMidSum / skullMidWeight : bestCx;
  const refinedCx =
    bestSymCx * 0.40 +
    skinMidAvg * 0.40 +
    skullMidAvg * 0.20;

  halfSkinSpans.sort((a, b) => a - b);
  const measuredSkinRx =
    halfSkinSpans.length >= 2
      ? halfSkinSpans[Math.floor(halfSkinSpans.length * 0.7)]
      : bestRx;
  const trueFaceRx = Math.max(bestRx * 0.9, Math.min(bestRx * 1.65, measuredSkinRx));
  const trueFaceRy = Math.max(bestRy, trueFaceRx * 1.15);

  // Locate true eye row (bilateral dark+edge eye peaks framed by face skin, rejecting solid hairline/bangs rows)
  const eyeSearchY0 = Math.max(1, Math.floor(bestCy - trueFaceRy * 0.55));
  const eyeSearchY1 = Math.min(gh - 2, Math.ceil(bestCy + trueFaceRy * 0.72));
  let bestEyeRow = Math.round(bestCy);
  let bestEyeRowScore = -1;
  const eyeRowScores = new Float32Array(gh);

  const lEyeX0 = Math.max(0, Math.floor(refinedCx - trueFaceRx * 0.68));
  const lEyeX1 = Math.max(lEyeX0, Math.floor(refinedCx - trueFaceRx * 0.12));
  const rEyeX0 = Math.min(gw - 1, Math.ceil(refinedCx + trueFaceRx * 0.12));
  const rEyeX1 = Math.min(gw - 1, Math.ceil(refinedCx + trueFaceRx * 0.68));
  const bridgeX0 = Math.max(0, Math.floor(refinedCx - trueFaceRx * 0.16));
  const bridgeX1 = Math.min(gw - 1, Math.ceil(refinedCx + trueFaceRx * 0.16));
  const faceScanX0 = Math.max(0, Math.floor(refinedCx - trueFaceRx * 1.05));
  const faceScanX1 = Math.min(gw - 1, Math.ceil(refinedCx + trueFaceRx * 1.05));

  let prevRowSkinFrac = 0;
  if (eyeSearchY0 > 0) {
    const py = eyeSearchY0 - 1;
    let pHits = 0;
    let pCnt = 0;
    for (let x = faceScanX0; x <= faceScanX1; x++) {
      const i = py * gw + x;
      const skin = warmSkinArr[i] + (useCoolFallback ? coolSkinArr[i] * 0.8 : 0);
      if (skin >= 0.14) pHits++;
      pCnt++;
    }
    prevRowSkinFrac = pHits / Math.max(1, pCnt);
  }

  for (let y = eyeSearchY0; y <= eyeSearchY1; y++) {
    let lSum = 0;
    let lDarkSum = 0;
    let lCurLumaSum = 0;
    let lAboveLumaSum = 0;
    let lBelowLumaSum = 0;
    let lCnt = 0;
    for (let x = lEyeX0; x <= lEyeX1; x++) {
      const i = y * gw + x;
      lSum += darkArr[i] * 0.85 + edgeArr[i] * 1.0;
      lDarkSum += darkArr[i];
      lCurLumaSum += lumaArr[i];
      if (y >= 1) lAboveLumaSum += lumaArr[(y - 1) * gw + x];
      if (y + 2 < gh) lBelowLumaSum += lumaArr[(y + 1) * gw + x] * 0.45 + lumaArr[(y + 2) * gw + x] * 0.55;
      else if (y + 1 < gh) lBelowLumaSum += lumaArr[(y + 1) * gw + x];
      lCnt++;
    }
    let rSum = 0;
    let rDarkSum = 0;
    let rCurLumaSum = 0;
    let rAboveLumaSum = 0;
    let rBelowLumaSum = 0;
    let rCnt = 0;
    for (let x = rEyeX0; x <= rEyeX1; x++) {
      const i = y * gw + x;
      rSum += darkArr[i] * 0.85 + edgeArr[i] * 1.0;
      rDarkSum += darkArr[i];
      rCurLumaSum += lumaArr[i];
      if (y >= 1) rAboveLumaSum += lumaArr[(y - 1) * gw + x];
      if (y + 2 < gh) rBelowLumaSum += lumaArr[(y + 1) * gw + x] * 0.45 + lumaArr[(y + 2) * gw + x] * 0.55;
      else if (y + 1 < gh) rBelowLumaSum += lumaArr[(y + 1) * gw + x];
      rCnt++;
    }
    let bSkinSum = 0;
    let bDarkSum = 0;
    let bCnt = 0;
    for (let x = bridgeX0; x <= bridgeX1; x++) {
      const i = y * gw + x;
      bSkinSum += warmSkinArr[i] + (useCoolFallback ? coolSkinArr[i] * 0.8 : 0);
      bDarkSum += darkArr[i];
      bCnt++;
    }
    let rowSkinHits = 0;
    let rowScanCnt = 0;
    for (let x = faceScanX0; x <= faceScanX1; x++) {
      const i = y * gw + x;
      const skin = warmSkinArr[i] + (useCoolFallback ? coolSkinArr[i] * 0.8 : 0);
      if (skin >= 0.14) rowSkinHits++;
      rowScanCnt++;
    }
    const rowSkinFrac = rowSkinHits / Math.max(1, rowScanCnt);
    if (rowSkinFrac < 0.18) {
      prevRowSkinFrac = rowSkinFrac;
      continue;
    }

    const belowY1 = Math.min(gh - 1, y + Math.max(2, Math.round(trueFaceRy * 0.55)));
    const cheekBelow =
      boxMean(satWarm, faceScanX0, y + 1, faceScanX1 + 1, belowY1 + 1) +
      (useCoolFallback ? boxMean(satCool, faceScanX0, y + 1, faceScanX1 + 1, belowY1 + 1) * 0.75 : 0);

    const lMean = lSum / Math.max(1, lCnt);
    const rMean = rSum / Math.max(1, rCnt);
    const lCurL = lCurLumaSum / Math.max(1, lCnt);
    const lAbL = y >= 1 ? lAboveLumaSum / Math.max(1, lCnt) : lCurL;
    const lBlL = y + 1 < gh ? lBelowLumaSum / Math.max(1, lCnt) : lCurL;
    const rCurL = rCurLumaSum / Math.max(1, rCnt);
    const rAbL = y >= 1 ? rAboveLumaSum / Math.max(1, rCnt) : rCurL;
    const rBlL = y + 1 < gh ? rBelowLumaSum / Math.max(1, rCnt) : rCurL;

    const valL = Math.max(0, Math.min(lAbL, lBlL) - lCurL);
    const valR = Math.max(0, Math.min(rAbL, rBlL) - rCurL);
    const eyeValley = Math.sqrt(valL * valR);
    const avgAbL = (lAbL + rAbL) * 0.5;
    const avgCurL = (lCurL + rCurL) * 0.5;
    const avgBlL = (lBlL + rBlL) * 0.5;
    const isHairlineStep =
      avgAbL < avgCurL - 0.045 &&
      avgCurL <= avgBlL + 0.015 &&
      (prevRowSkinFrac < 0.55 || y < bestCy - trueFaceRy * 0.15);
    const hairlinePenalty = isHairlineStep ? 0.25 : prevRowSkinFrac < 0.24 && y < bestCy - trueFaceRy * 0.22 ? 0.50 : 1.0;

    const eyeDarkMean = (lDarkSum / Math.max(1, lCnt) + rDarkSum / Math.max(1, rCnt)) * 0.5;
    const pairScore = Math.sqrt(Math.max(0, lMean * rMean)) + eyeValley * 1.15;
    const bridgeSkin = bSkinSum / Math.max(1, bCnt);
    const bridgeDark = bDarkSum / Math.max(1, bCnt);
    const bangsCurtainPenalty =
      Math.max(0.18, 1 - Math.max(0, bridgeDark - 0.14) * 1.8) *
      Math.max(0.22, 1 - Math.max(0, eyeDarkMean - 0.45) * 1.6);
    const centerEyePrior = 0.86 + 0.14 * Math.exp(-Math.pow((y - (bestCy + trueFaceRy * 0.10)) / Math.max(2, trueFaceRy * 0.62), 2));
    const rowScore =
      pairScore *
      hairlinePenalty *
      (1 + Math.min(1.1, eyeValley * 22)) *
      bangsCurtainPenalty *
      centerEyePrior *
      Math.max(0.30, 0.40 + rowSkinFrac * 0.85) *
      Math.max(0.25, 0.5 + bridgeSkin * 0.95 - bridgeDark * 0.45) *
      Math.max(0.25, 0.35 + cheekBelow * 1.15);

    eyeRowScores[y] = rowScore;
    if (rowScore > bestEyeRowScore) {
      bestEyeRowScore = rowScore;
      bestEyeRow = y;
    }
    prevRowSkinFrac = rowSkinFrac;
  }

  let eyeRowY = bestCy;
  if (bestEyeRowScore > 0.025) {
    let eySum = 0;
    let eyW = 0;
    for (let y = Math.max(eyeSearchY0, bestEyeRow - 1); y <= Math.min(eyeSearchY1, bestEyeRow + 1); y++) {
      const w = eyeRowScores[y];
      eySum += y * w;
      eyW += w;
    }
    eyeRowY = eyW > 0 ? eySum / eyW : bestEyeRow;
  }

  // Walk downward from eyeRowY to locate true chin (stopping at shirt collar or narrow neck transition!)
  const chinSearchMax = Math.min(gh - 2, Math.round(eyeRowY + trueFaceRy * 1.9));
  let cheekMaxSkinW = 0;
  let chinRow = Math.min(gh - 2, Math.round(eyeRowY + trueFaceRy * 1.0));
  let lowSkinStreak = 0;
  let neckNarrowStreak = 0;

  for (let y = Math.max(0, Math.round(eyeRowY)); y <= chinSearchMax; y++) {
    let rowSkinW = 0;
    for (let x = faceScanX0; x <= faceScanX1; x++) {
      const i = y * gw + x;
      const skin = warmSkinArr[i] + (useCoolFallback ? coolSkinArr[i] * 0.8 : 0);
      if (skin >= 0.14) rowSkinW++;
    }

    if (y <= eyeRowY + trueFaceRy * 0.72) {
      cheekMaxSkinW = Math.max(cheekMaxSkinW, rowSkinW);
    }

    if (y <= eyeRowY + trueFaceRy * 0.50) {
      chinRow = y;
      continue;
    }

    const minCheekThreshold = Math.max(2, cheekMaxSkinW * 0.25);
    if (rowSkinW < minCheekThreshold) {
      lowSkinStreak++;
      if (lowSkinStreak >= 2) break;
    } else {
      lowSkinStreak = 0;
      if (y >= eyeRowY + trueFaceRy * 0.94 && cheekMaxSkinW >= 4 && rowSkinW <= cheekMaxSkinW * 0.64) {
        break;
      }
      if (y >= eyeRowY + trueFaceRy * 0.82 && cheekMaxSkinW >= 4 && rowSkinW <= cheekMaxSkinW * 0.56) {
        neckNarrowStreak++;
        if (neckNarrowStreak >= 2) break;
      } else {
        neckNarrowStreak = 0;
      }
      chinRow = y;
    }
  }
  chinRow = Math.max(
    Math.round(eyeRowY + trueFaceRy * 0.65),
    Math.min(Math.round(eyeRowY + trueFaceRy * 1.45), chinRow)
  );

  // Walk upward from eyeRowY to detect forehead height (handles bangs-covered vs large exposed foreheads!)
  const foreheadScanX0 = Math.max(0, Math.floor(refinedCx - trueFaceRx * 0.58));
  const foreheadScanX1 = Math.min(gw - 1, Math.ceil(refinedCx + trueFaceRx * 0.58));
  const foreheadMinLimit = Math.max(0, Math.round(eyeRowY - trueFaceRy * 1.65));
  let foreheadTopRow = Math.max(0, Math.round(eyeRowY - 1));
  let noForeheadStreak = 0;
  for (let y = Math.max(0, Math.round(eyeRowY)); y >= foreheadMinLimit; y--) {
    let fSkin = 0;
    for (let x = foreheadScanX0; x <= foreheadScanX1; x++) {
      const i = y * gw + x;
      const skin = warmSkinArr[i] + (useCoolFallback ? coolSkinArr[i] * 0.8 : 0);
      if (skin >= 0.14) fSkin++;
    }
    const minNeeded = Math.max(2, Math.round((foreheadScanX1 - foreheadScanX0 + 1) * 0.18));
    if (fSkin >= minNeeded) {
      foreheadTopRow = y;
      noForeheadStreak = 0;
    } else {
      noForeheadStreak++;
      if (noForeheadStreak >= 2) break;
    }
  }

  // Reference top-edge background colors (left & right corners) so bright blonde hair against light walls still stands out
  let topBgLR = 0, topBgLG = 0, topBgLB = 0, topBgLC = 0;
  let topBgRR = 0, topBgRG = 0, topBgRB = 0, topBgRC = 0;
  const topCornerCols = Math.max(2, Math.floor(gw * 0.10));
  for (let y = 0; y <= Math.min(gh - 1, 2); y++) {
    for (let x = 0; x < topCornerCols; x++) {
      const li = y * gw + x;
      topBgLR += rArr[li]; topBgLG += gArr[li]; topBgLB += bArr[li]; topBgLC++;
      const ri = y * gw + (gw - 1 - x);
      topBgRR += rArr[ri]; topBgRG += gArr[ri]; topBgRB += bArr[ri]; topBgRC++;
    }
  }
  const topLBg = { r: topBgLR / Math.max(1, topBgLC), g: topBgLG / Math.max(1, topBgLC), b: topBgLB / Math.max(1, topBgLC) };
  const topRBg = { r: topBgRR / Math.max(1, topBgRC), g: topBgRG / Math.max(1, topBgRC), b: topBgRB / Math.max(1, topBgRC) };

  // Sample local flanking backdrop just outside head width on left & right so split-lit walls/bookcases are excluded
  let flankLR = 0, flankLG = 0, flankLB = 0, flankLC = 0;
  let flankRR = 0, flankRG = 0, flankRB = 0, flankRC = 0;
  const flankY0 = Math.max(0, Math.round(eyeRowY - trueFaceRy * 1.4));
  const flankY1 = Math.min(gh - 1, Math.round(chinRow));
  const flankLX0 = Math.max(0, Math.round(refinedCx - trueFaceRx * 2.8));
  const flankLX1 = Math.max(0, Math.round(refinedCx - trueFaceRx * 1.7));
  const flankRX0 = Math.min(gw - 1, Math.round(refinedCx + trueFaceRx * 1.7));
  const flankRX1 = Math.min(gw - 1, Math.round(refinedCx + trueFaceRx * 2.8));
  for (let y = flankY0; y <= flankY1; y++) {
    for (let x = flankLX0; x <= flankLX1; x++) {
      const i = y * gw + x;
      flankLR += rArr[i]; flankLG += gArr[i]; flankLB += bArr[i]; flankLC++;
    }
    for (let x = flankRX0; x <= flankRX1; x++) {
      const i = y * gw + x;
      flankRR += rArr[i]; flankRG += gArr[i]; flankRB += bArr[i]; flankRC++;
    }
  }
  const flankLBg = flankLC > 0 ? { r: flankLR / flankLC, g: flankLG / flankLC, b: flankLB / flankLC } : topLBg;
  const flankRBg = flankRC > 0 ? { r: flankRR / flankRC, g: flankRG / flankRC, b: flankRB / flankRC } : topRBg;

  // Sample crown hair color right above foreheadTopRow (falling back to darkest/strongest fg above eyes if bangs-free)
  let hairR = 0, hairG = 0, hairB = 0, hairC = 0;
  const hairSampleY0 = Math.max(0, foreheadTopRow - Math.max(2, Math.round(trueFaceRy * 0.45)));
  const hairSampleY1 = Math.max(0, foreheadTopRow);
  const hairSampleX0 = Math.max(0, Math.round(refinedCx - trueFaceRx * 0.65));
  const hairSampleX1 = Math.min(gw - 1, Math.round(refinedCx + trueFaceRx * 0.65));
  for (let y = hairSampleY0; y <= hairSampleY1; y++) {
    for (let x = hairSampleX0; x <= hairSampleX1; x++) {
      const i = y * gw + x;
      const isSkin = warmSkinArr[i] >= 0.16 || (useCoolFallback && coolSkinArr[i] >= 0.16);
      if (!isSkin) {
        hairR += rArr[i]; hairG += gArr[i]; hairB += bArr[i]; hairC++;
      }
    }
  }
  const hasHairSample = hairC >= 2;
  const hairRef = hasHairSample
    ? { r: hairR / hairC, g: hairG / hairC, b: hairB / hairC }
    : { r: 24, g: 24, b: 28 };

  // Walk upward from foreheadTopRow to detect full hair crown / spiky tips vs background ceiling
  let headTopRow = foreheadTopRow;
  const crownX0 = Math.max(0, Math.round(refinedCx - trueFaceRx * 1.08));
  const crownX1 = Math.min(gw - 1, Math.round(refinedCx + trueFaceRx * 1.08));
  const innerCrownX0 = Math.max(0, Math.round(refinedCx - trueFaceRx * 0.75));
  const innerCrownX1 = Math.min(gw - 1, Math.round(refinedCx + trueFaceRx * 0.75));
  const hairTopDiffMin = Math.min(
    (Math.abs(hairRef.r - topLBg.r) + Math.abs(hairRef.g - topLBg.g) + Math.abs(hairRef.b - topLBg.b)) / (255 * 3),
    (Math.abs(hairRef.r - topRBg.r) + Math.abs(hairRef.g - topRBg.g) + Math.abs(hairRef.b - topRBg.b)) / (255 * 3)
  );
  const crownMinLimit = Math.max(0, Math.round(foreheadTopRow - Math.max(trueFaceRy * 2.0, gh * 0.22)));
  let emptyCrownStreak = 0;
  for (let y = foreheadTopRow; y >= crownMinLimit; y--) {
    let crownFgHits = 0;
    for (let x = crownX0; x <= crownX1; x++) {
      const i = y * gw + x;
      const dTopL = (Math.abs(rArr[i] - topLBg.r) + Math.abs(gArr[i] - topLBg.g) + Math.abs(bArr[i] - topLBg.b)) / (255 * 3);
      const dTopR = (Math.abs(rArr[i] - topRBg.r) + Math.abs(gArr[i] - topRBg.g) + Math.abs(bArr[i] - topRBg.b)) / (255 * 3);
      const dFlankL = (Math.abs(rArr[i] - flankLBg.r) + Math.abs(gArr[i] - flankLBg.g) + Math.abs(bArr[i] - flankLBg.b)) / (255 * 3);
      const dFlankR = (Math.abs(rArr[i] - flankRBg.r) + Math.abs(gArr[i] - flankRBg.g) + Math.abs(bArr[i] - flankRBg.b)) / (255 * 3);
      const localBgDist = Math.min(bgDistArr[i], dTopL, dTopR, dFlankL, dFlankR);
      const hairDist = (Math.abs(rArr[i] - hairRef.r) + Math.abs(gArr[i] - hairRef.g) + Math.abs(bArr[i] - hairRef.b)) / (255 * 3);
      const inInnerCrown = x >= innerCrownX0 && x <= innerCrownX1;
      const matchesConnectedHair =
        hasHairSample && inInnerCrown && hairTopDiffMin >= 0.06 && hairDist <= 0.075;
      const matchesHair = hasHairSample
        ? matchesConnectedHair || (hairDist <= 0.13 && localBgDist >= 0.05)
        : false;
      if (matchesHair || (inInnerCrown && localBgDist >= 0.095)) {
        crownFgHits++;
      }
    }
    if (crownFgHits >= Math.max(2, Math.round((crownX1 - crownX0 + 1) * 0.14))) {
      headTopRow = y;
      emptyCrownStreak = 0;
    } else {
      emptyCrownStreak++;
      if (emptyCrownStreak >= 2) break;
    }
  }

  // Trace horizontal hair/head outer silhouette across [headTopRow .. chinRow] using hair-color & local-backdrop isolation
  let hairLeftCol = Math.max(0, Math.round(refinedCx - trueFaceRx));
  let hairRightCol = Math.min(gw - 1, Math.round(refinedCx + trueFaceRx));
  for (let y = headTopRow; y <= chinRow; y++) {
    const hairMaxProbeW =
      y <= eyeRowY
        ? Math.max(Math.round(trueFaceRx * 2.75), Math.round(gw * 0.20))
        : Math.round(trueFaceRx * 1.70);
    const startX = Math.max(0, Math.min(gw - 1, Math.round(refinedCx)));
    let rowL = startX;
    let gapL = 0;
    for (let x = startX; x >= Math.max(0, startX - hairMaxProbeW); x--) {
      const i = y * gw + x;
      const dFlankL = (Math.abs(rArr[i] - flankLBg.r) + Math.abs(gArr[i] - flankLBg.g) + Math.abs(bArr[i] - flankLBg.b)) / (255 * 3);
      const dFlankR = (Math.abs(rArr[i] - flankRBg.r) + Math.abs(gArr[i] - flankRBg.g) + Math.abs(bArr[i] - flankRBg.b)) / (255 * 3);
      const localBgDist = Math.min(bgDistArr[i], dFlankL, dFlankR);
      const hairDist = (Math.abs(rArr[i] - hairRef.r) + Math.abs(gArr[i] - hairRef.g) + Math.abs(bArr[i] - hairRef.b)) / (255 * 3);
      const isSkin = warmSkinArr[i] >= 0.16 || (useCoolFallback && coolSkinArr[i] >= 0.16);
      const isFgSkin = isSkin && (Math.abs(x - startX) <= trueFaceRx * 1.05 || localBgDist >= 0.045);
      const isHair = hasHairSample ? hairDist <= 0.14 && localBgDist >= 0.045 : darkArr[i] >= 0.45 && localBgDist >= 0.07;
      if (isFgSkin || isHair) {
        rowL = x;
        gapL = 0;
      } else {
        gapL++;
        if (gapL >= 2) break;
      }
    }
    let rowR = startX;
    let gapR = 0;
    for (let x = startX; x <= Math.min(gw - 1, startX + hairMaxProbeW); x++) {
      const i = y * gw + x;
      const dFlankL = (Math.abs(rArr[i] - flankLBg.r) + Math.abs(gArr[i] - flankLBg.g) + Math.abs(bArr[i] - flankLBg.b)) / (255 * 3);
      const dFlankR = (Math.abs(rArr[i] - flankRBg.r) + Math.abs(gArr[i] - flankRBg.g) + Math.abs(bArr[i] - flankRBg.b)) / (255 * 3);
      const localBgDist = Math.min(bgDistArr[i], dFlankL, dFlankR);
      const hairDist = (Math.abs(rArr[i] - hairRef.r) + Math.abs(gArr[i] - hairRef.g) + Math.abs(bArr[i] - hairRef.b)) / (255 * 3);
      const isSkin = warmSkinArr[i] >= 0.16 || (useCoolFallback && coolSkinArr[i] >= 0.16);
      const isFgSkin = isSkin && (Math.abs(x - startX) <= trueFaceRx * 1.05 || localBgDist >= 0.045);
      const isHair = hasHairSample ? hairDist <= 0.14 && localBgDist >= 0.045 : darkArr[i] >= 0.45 && localBgDist >= 0.07;
      if (isFgSkin || isHair) {
        rowR = x;
        gapR = 0;
      } else {
        gapR++;
        if (gapR >= 2) break;
      }
    }
    if (rowR - rowL >= 3 && rowL > 0 && rowR < gw - 1) {
      hairLeftCol = Math.min(hairLeftCol, rowL);
      hairRightCol = Math.max(hairRightCol, rowR);
    }
  }

  const eyePct = ((eyeRowY + 0.5) / gh) * 100;
  const foreheadTopPct = (foreheadTopRow / gh) * 100;
  const headTopPct = (headTopRow / gh) * 100;
  const chinPct = Math.min(86, ((chinRow + 0.7) / gh) * 100);
  const eyeToChinPct = Math.max(3.0, chinPct - eyePct);
  const faceHeightPct = Math.max(
    7,
    Math.min(62, chinPct - Math.min(foreheadTopPct, eyePct - eyeToChinPct * 0.55))
  );

  // Ideal vertical focus sits between the eyes, slightly higher (upper eye-bridge / glabella),
  // nudging softly upward only if an unusually tall forehead needs slightly more upper clearance.
  const glabellaOffsetPct = Math.max(0.8, Math.min(2.6, eyeToChinPct * 0.20));
  const foreheadRatio = (eyePct - foreheadTopPct) / eyeToChinPct;
  const extraForeheadBias = foreheadRatio > 0.95 ? Math.min(1.4, (foreheadRatio - 0.95) * 1.1) : 0;
  const idealFaceY = Math.min(72, Math.max(6, eyePct - glabellaOffsetPct - extraForeheadBias));
  let faceX = Math.min(90, Math.max(10, Math.round(((refinedCx + 0.5) / gw) * 1000) / 10));

  // Target fit box preserving full hair crown, forehead, eyes, cheeks, and chin
  const headTotalPct = Math.max(faceHeightPct * 1.45, chinPct - headTopPct);
  const fitTopPct = Math.max(0, headTopPct - Math.max(1.2, headTotalPct * 0.08));
  const fitBottomPct = Math.min(94, chinPct + Math.max(1.8, headTotalPct * 0.12));
  const faceWidthHalfPct = ((trueFaceRx * 1.15) / gw) * 100;
  const fitLeftPct = Math.max(0, Math.min((hairLeftCol / gw) * 100 - 1.2, faceX - faceWidthHalfPct));
  const fitRightPct = Math.min(100, Math.max(((hairRightCol + 1) / gw) * 100 + 1.2, faceX + faceWidthHalfPct));

  // Anatomical facial landmarks (% of height) anchored cleanly on eye/chin position for Attire exclusion
  const mouthY = Math.min(82, eyePct + eyeToChinPct * 0.62);
  const chinY = chinPct;

  // Calculate balanced Face zoom & auto-fit position so hair/forehead/chin never clip inside 3:4 portrait frame
  const imgAspect = width / height;
  const boxAspect = 3 / 4;
  const coverHeightScale = imgAspect <= boxAspect ? boxAspect / imgAspect : 1;
  const faceCoverWidthScale = imgAspect > boxAspect ? imgAspect / boxAspect : 1;

  const neededSpanH = Math.max(22, fitBottomPct - fitTopPct);
  const neededSpanW = Math.max(14, fitRightPct - fitLeftPct);
  const upNeed = Math.max(8, idealFaceY - fitTopPct);
  const downNeed = Math.max(8, fitBottomPct - idealFaceY);
  const balancedCenteredSpanH = Math.max(
    neededSpanH,
    Math.min(2 * upNeed, neededSpanH * 1.18),
    Math.min(2 * downNeed, neededSpanH * 1.18)
  );

  const zoomByH = 100 / (coverHeightScale * Math.max(24, balancedCenteredSpanH * 1.04));
  const zoomByW = 100 / (faceCoverWidthScale * neededSpanW);
  let faceZoom = Math.min(3.0, Math.max(1.2, Math.round(Math.min(zoomByH, zoomByW) * 20) / 20));
  let faceY = Math.round(idealFaceY * 10) / 10;

  // Iterative viewport self-check: prefer zooming out gently over dragging focus off the upper eye-bridge
  for (let pass = 0; pass < 5; pass++) {
    const vp = computeCenteredViewportRect({ x: faceX, y: faceY, zoom: faceZoom }, width, height, 3, 4);
    let adjusted = false;

    if (
      fitBottomPct - fitTopPct > vp.visibleHeightPct - 0.6 ||
      fitRightPct - fitLeftPct > vp.visibleWidthPct - 0.6
    ) {
      const zH = 100 / (coverHeightScale * Math.min(96, (fitBottomPct - fitTopPct) * 1.05));
      const zW = 100 / (faceCoverWidthScale * Math.min(96, (fitRightPct - fitLeftPct) * 1.04));
      const nextZ = Math.max(1.15, Math.min(faceZoom - 0.05, Math.floor(Math.min(zH, zW) * 20) / 20));
      if (nextZ < faceZoom) {
        faceZoom = nextZ;
        adjusted = true;
      }
    }

    const vp2 = computeCenteredViewportRect({ x: faceX, y: faceY, zoom: faceZoom }, width, height, 3, 4);
    const minCy = vp2.visibleHeightPct >= 100 ? 50 : vp2.visibleHeightPct / 2;
    const maxCy = vp2.visibleHeightPct >= 100 ? 50 : 100 - vp2.visibleHeightPct / 2;

    if (vp2.topPct > fitTopPct + 0.2) {
      const shiftUp = vp2.topPct - fitTopPct;
      if (shiftUp <= 1.8 && vp2.bottomPct - shiftUp >= fitBottomPct && faceY - shiftUp >= minCy) {
        faceY = Math.max(minCy, Math.round((faceY - shiftUp) * 10) / 10);
        adjusted = true;
      } else if (faceZoom > 1.15) {
        faceZoom = Math.max(1.15, Math.round((faceZoom - 0.1) * 20) / 20);
        adjusted = true;
      }
    } else if (vp2.bottomPct < fitBottomPct - 0.2) {
      const shiftDown = fitBottomPct - vp2.bottomPct;
      if (shiftDown <= 1.8 && vp2.topPct + shiftDown <= fitTopPct && faceY + shiftDown <= maxCy) {
        faceY = Math.min(maxCy, Math.round((faceY + shiftDown) * 10) / 10);
        adjusted = true;
      } else if (faceZoom > 1.15) {
        faceZoom = Math.max(1.15, Math.round((faceZoom - 0.1) * 20) / 20);
        adjusted = true;
      }
    }

    const minCx = vp2.visibleWidthPct >= 100 ? 50 : vp2.visibleWidthPct / 2;
    const maxCx = vp2.visibleWidthPct >= 100 ? 50 : 100 - vp2.visibleWidthPct / 2;
    const clampedX = Math.min(maxCx, Math.max(minCx, faceX));
    if (Math.abs(clampedX - faceX) > 0.1) {
      faceX = Math.round(clampedX * 10) / 10;
      adjusted = true;
    }

    const clampedY = Math.min(maxCy, Math.max(minCy, faceY));
    if (Math.abs(clampedY - faceY) > 0.1) {
      faceY = Math.round(clampedY * 10) / 10;
      adjusted = true;
    }

    if (!adjusted) break;
  }

  // Build per-column upper-room background reference (from above shoulders outside head silhouette)
  // so side bookshelves/curtains extending vertically behind outstretched fists are never misclassified as arms!
  const upperColActive = new Uint8Array(gw);
  const upperColR = new Float32Array(gw);
  const upperColG = new Float32Array(gw);
  const upperColB = new Float32Array(gw);
  const headClearHalfW = Math.max(bestRx * 1.9, gw * 0.14);
  const upperRoomEndY = Math.max(3, Math.min(Math.floor(gh * 0.26), Math.floor((chinY / 100) * gh) - 2));
  const upperRoomStartY = Math.max(1, Math.floor(gh * 0.03));

  for (let x = 0; x < gw; x++) {
    if (Math.abs(x - refinedCx) <= headClearHalfW) continue;
    let sr = 0, sg = 0, sb = 0, sc = 0;
    for (let y = upperRoomStartY; y < upperRoomEndY; y++) {
      const i = y * gw + x;
      sr += rArr[i]; sg += gArr[i]; sb += bArr[i]; sc++;
    }
    if (sc >= 2) {
      upperColActive[x] = 1;
      upperColR[x] = sr / sc;
      upperColG[x] = sg / sc;
      upperColB[x] = sb / sc;
    }
  }

  // Trace full body/outfit silhouette strictly below head using per-row + upper-column background subtraction
  const scanStartRow = Math.min(gh - 4, Math.max(1, Math.floor((chinY / 100) * gh)));
  const torsoSpineCol = Math.max(2, Math.min(gw - 3, Math.round(refinedCx)));

  let bodyMinCol = torsoSpineCol;
  let bodyMaxCol = torsoSpineCol;
  let bodyMaxRow = scanStartRow;
  let spineCol = torsoSpineCol;
  let silhouetteSamples = 0;
  let fgMassX = 0;
  let fgMassW = 0;

  for (let y = scanStartRow; y < gh; y++) {
    const rowScore = new Float32Array(gw);
    const isWallBackdropBand = y < gh * 0.86;
    const isLowerLegBand = y >= gh * 0.72;
    for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      let effectiveBgDist = bgDistArr[i];
      if (isWallBackdropBand && upperColActive[x]) {
        const dUpper =
          (Math.abs(rArr[i] - upperColR[x]) +
            Math.abs(gArr[i] - upperColG[x]) +
            Math.abs(bArr[i] - upperColB[x])) /
          (255 * 3);
        effectiveBgDist = Math.min(effectiveBgDist, dUpper);
      }
      const fgGate = Math.min(1, effectiveBgDist / 0.035);
      rowScore[x] =
        effectiveBgDist * 1.9 +
        (chromaArr[i] * 0.55 + warmSkinArr[i] * 0.45 + edgeArr[i] * 0.85) * fgGate;
    }

    const fgThreshold = 0.27;
    const maxGap = Math.max(1, Math.round(gw * 0.025));
    const walkMinX = isLowerLegBand ? Math.max(1, torsoSpineCol - Math.round(gw * 0.26)) : 1;
    const walkMaxX = isLowerLegBand ? Math.min(gw - 2, torsoSpineCol + Math.round(gw * 0.26)) : gw - 2;

    let rowLeft = spineCol;
    let gapL = 0;
    for (let x = Math.min(walkMaxX, spineCol); x >= walkMinX; x--) {
      if (rowScore[x] >= fgThreshold) {
        rowLeft = x;
        gapL = 0;
      } else {
        gapL++;
        if (gapL > maxGap) break;
      }
    }

    let rowRight = spineCol;
    let gapR = 0;
    for (let x = Math.max(walkMinX, spineCol); x <= walkMaxX; x++) {
      if (rowScore[x] >= fgThreshold) {
        rowRight = x;
        gapR = 0;
      } else {
        gapR++;
        if (gapR > maxGap) break;
      }
    }

    const legProbeHalf = Math.max(Math.round(bestRx * 2.2), Math.round(gw * 0.16));
    let legLeft = rowLeft;
    let legRight = rowRight;
    let rowFgHits = 0;
    for (
      let x = Math.max(walkMinX, spineCol - legProbeHalf);
      x <= Math.min(walkMaxX, spineCol + legProbeHalf);
      x++
    ) {
      if (rowScore[x] >= fgThreshold * 1.05) {
        legLeft = Math.min(legLeft, x);
        legRight = Math.max(legRight, x);
        rowFgHits++;
      }
    }

    if (rowFgHits >= 2 || rowRight - rowLeft >= 3) {
      const spanLeft = Math.min(rowLeft, legLeft);
      const spanRight = Math.max(rowRight, legRight);
      const clampedLeft = spanLeft <= 1 ? Math.max(1, spineCol - Math.round(gw * 0.36)) : spanLeft;
      const clampedRight =
        spanRight >= gw - 2 ? Math.min(gw - 2, spineCol + Math.round(gw * 0.36)) : spanRight;
      bodyMinCol = Math.min(bodyMinCol, clampedLeft);
      bodyMaxCol = Math.max(bodyMaxCol, clampedRight);
      bodyMaxRow = y;
      silhouetteSamples++;

      // Accumulate torso/garment center of mass using rowScore so upper-column backgrounds never bias horizontal center
      for (let x = clampedLeft; x <= clampedRight; x++) {
        const w = Math.max(0, rowScore[x] - 0.12);
        fgMassX += x * w;
        fgMassW += w;
      }

      spineCol = Math.round(spineCol * 0.72 + ((clampedLeft + clampedRight) / 2) * 0.28);
    }
  }

  // Fallback if sparse silhouette
  const bodyLeftPct = silhouetteSamples >= 3 ? (bodyMinCol / gw) * 100 : Math.max(12, faceX - 24);
  const bodyRightPct = silhouetteSamples >= 3 ? ((bodyMaxCol + 1) / gw) * 100 : Math.min(88, faceX + 24);
  const bodyBottomPct =
    silhouetteSamples >= 3 ? Math.min(99, ((bodyMaxRow + 1) / gh) * 100 + 1.5) : 96;

  // Balance outer arm-to-arm envelope with foreground garment centroid for dead-center body alignment
  const envelopeMidPct = (bodyLeftPct + bodyRightPct) / 2;
  const massCenterPct = fgMassW > 1 ? ((fgMassX / fgMassW + 0.5) / gw) * 100 : envelopeMidPct;
  const blendedBodyX = envelopeMidPct * 0.65 + massCenterPct * 0.35;
  const attireX = Math.min(
    86,
    Math.max(14, Math.round(blendedBodyX * 10) / 10)
  );

  // Exclude only the head! Start at chinY (never higher above mouthY!)
  const strictMinTopY = mouthY; // Hard upper boundary: may reach mouth if needed, NEVER above mouth
  const targetBodyTopY = Math.max(strictMinTopY, Math.min(bodyBottomPct - 18, chinY));
  const neededBodyH = Math.max(24, bodyBottomPct - targetBodyTopY);
  const neededBodyW = Math.max(28, (bodyRightPct - bodyLeftPct) * 1.12);

  // Minimum zoom needed so the crop below strictMinTopY fills 100% of card height without black void
  const availableHeightBelowMouth = Math.max(16, 100 - strictMinTopY);
  const minZoomNoVerticalVoid = 100 / (coverHeightScale * availableHeightBelowMouth);

  // Max zoom before cropping height (legs) or width (arms)
  const maxZoomByHeight = 100 / (coverHeightScale * neededBodyH);
  const coverWidthScale = imgAspect > boxAspect ? imgAspect / boxAspect : 1;
  const maxZoomByWidth = 100 / (coverWidthScale * neededBodyW);

  const preferredZoom = Math.min(maxZoomByHeight, maxZoomByWidth);
  const rawAttireZoom = Math.max(minZoomNoVerticalVoid, preferredZoom);
  const steppedAttireZoom =
    minZoomNoVerticalVoid >= preferredZoom
      ? Math.ceil(rawAttireZoom * 20) / 20
      : Math.round(rawAttireZoom * 20) / 20;
  const attireZoom = Math.min(3.2, Math.max(1.0, steppedAttireZoom));

  const visibleHAtZoom = 100 / (coverHeightScale * attireZoom);
  const visibleWAtZoom = 100 / (coverWidthScale * attireZoom);

  // Clamp X cleanly within image horizontal bounds so panning never introduces side voids
  const minCenterX = visibleWAtZoom <= 100 ? visibleWAtZoom / 2 : 50;
  const maxCenterX = visibleWAtZoom <= 100 ? 100 - visibleWAtZoom / 2 : 50;
  const clampedAttireX = Math.round(
    Math.min(maxCenterX, Math.max(minCenterX, attireX)) * 10
  ) / 10;

  // Compute attireY such that top edge stays >= strictMinTopY (mouthY) AND bottom edge stays <= 100% (no black void)
  let desiredTopY = targetBodyTopY;
  const targetBottom = Math.min(100, Math.max(bodyBottomPct, strictMinTopY + visibleHAtZoom));
  if (desiredTopY + visibleHAtZoom > 100) {
    desiredTopY = Math.max(strictMinTopY, 100 - visibleHAtZoom);
  } else if (desiredTopY + visibleHAtZoom < targetBottom) {
    desiredTopY = Math.max(strictMinTopY, targetBottom - visibleHAtZoom);
  }

  const minCenterY = strictMinTopY + visibleHAtZoom / 2;
  const maxCenterY = Math.max(minCenterY, 100 - visibleHAtZoom / 2);
  const attireY = Math.min(
    maxCenterY,
    Math.max(minCenterY, Math.round((desiredTopY + visibleHAtZoom / 2) * 10) / 10)
  );

  const faceFocus = clampFocalPoint({ x: faceX, y: faceY, zoom: faceZoom }, DEFAULT_FACE_FOCUS);
  const attireFocus = clampFocalPoint(
    { x: clampedAttireX, y: attireY, zoom: attireZoom },
    DEFAULT_ATTIRE_FOCUS
  );

  // Self-verify resulting viewports under true centered 3:4 crop math
  const faceViewport = computeCenteredViewportRect(faceFocus, width, height, 3, 4);
  const attireViewport = computeCenteredViewportRect(attireFocus, width, height, 3, 4);
  const faceInFrame =
    faceX >= faceViewport.leftPct + 4 &&
    faceX <= faceViewport.rightPct - 4 &&
    faceY >= faceViewport.topPct + 6 &&
    faceY <= faceViewport.bottomPct - 6;
  const headExcludedInAttire = attireViewport.topPct >= mouthY - 1.0;

  const passedCheck = hasReliableFace && faceInFrame && headExcludedInAttire;

  return {
    faceFocus,
    attireFocus,
    confidence: passedCheck ? 'high' : hasReliableFace ? 'medium' : 'low',
    reason: passedCheck
      ? 'Automatically centered Face on eyes/head and calibrated full-outfit Attire crop (arms & legs preserved, head excluded).'
      : 'Estimated Face & Attire regions; review framing in Adjust Focus if needed.',
  };
}

/**
 * Browser-side helper that loads an image URL into an offscreen canvas and runs detectFocusFromImageData.
 */
export async function autoDetectFocusForImageUrl(
  imageUrl: string
): Promise<AutoFocusDetectionResult> {
  if (!imageUrl || typeof document === 'undefined') {
    return {
      faceFocus: { ...DEFAULT_FACE_FOCUS },
      attireFocus: { ...DEFAULT_ATTIRE_FOCUS },
      confidence: 'low',
      reason: 'Preview unavailable in current environment.',
    };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const maxDim = 480;
        const w = img.naturalWidth || img.width || 160;
        const h = img.naturalHeight || img.height || 240;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const cw = Math.max(24, Math.round(w * scale));
        const ch = Math.max(24, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve({
            faceFocus: { ...DEFAULT_FACE_FOCUS },
            attireFocus: { ...DEFAULT_ATTIRE_FOCUS },
            confidence: 'low',
            reason: 'Canvas context unavailable.',
          });
          return;
        }
        ctx.drawImage(img, 0, 0, cw, ch);
        const imageData = ctx.getImageData(0, 0, cw, ch);
        resolve(detectFocusFromImageData(imageData.data, cw, ch));
      } catch {
        resolve({
          faceFocus: { ...DEFAULT_FACE_FOCUS },
          attireFocus: { ...DEFAULT_ATTIRE_FOCUS },
          confidence: 'low',
          reason: 'Unable to sample pixels cleanly for auto-detection.',
        });
      }
    };
    img.onerror = () => {
      resolve({
        faceFocus: { ...DEFAULT_FACE_FOCUS },
        attireFocus: { ...DEFAULT_ATTIRE_FOCUS },
        confidence: 'low',
        reason: 'Could not decode image for auto-detection.',
      });
    };
    img.src = imageUrl;
  });
}
