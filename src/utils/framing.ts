import type { CSSProperties } from 'react';
import { ArtworkAsset, FocalPoint, FullPreset, GallerySlotConfig } from '../types';

export type FramingMode =
  | 'auto'
  | 'character'
  | 'character-card'
  | 'attire'
  | 'pose'
  | 'full'
  | 'contain';

// Calibrated defaults so center dot aligns on eye/face core or full torso/outfit below head.
export const DEFAULT_FACE_FOCUS: FocalPoint = { x: 50, y: 24, zoom: 2.25 };
export const DEFAULT_ATTIRE_FOCUS: FocalPoint = { x: 50, y: 60, zoom: 1.35 };
export const MIN_FRAMING_ZOOM = 1;
export const MAX_FRAMING_ZOOM = 3.5;

export interface FramingDimensions {
  w: number;
  h: number;
}

export function clampFramingZoom(zoom: number | undefined, fallback: number): number {
  const value = typeof zoom === 'number' && Number.isFinite(zoom) ? zoom : fallback;
  return Math.min(MAX_FRAMING_ZOOM, Math.max(MIN_FRAMING_ZOOM, Math.round(value * 100) / 100));
}

export function isStandardPortrait23(width?: number, height?: number): boolean {
  if (!width || !height || width <= 0 || height <= 0) return false;
  if (height <= width) return false;
  const ratio = width / height;
  return Math.abs(ratio - 2 / 3) <= 0.08;
}

export function clampFocalPoint(
  pt?: FocalPoint | null,
  fallback: FocalPoint = DEFAULT_FACE_FOCUS
): FocalPoint {
  if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
    return {
      x: fallback.x,
      y: fallback.y,
      ...(typeof fallback.zoom === 'number' ? { zoom: fallback.zoom } : {}),
    };
  }
  const hasZoom = typeof pt.zoom === 'number' && Number.isFinite(pt.zoom);
  return {
    x: Math.min(100, Math.max(0, Math.round(pt.x * 10) / 10)),
    y: Math.min(100, Math.max(0, Math.round(pt.y * 10) / 10)),
    ...(hasZoom
      ? { zoom: clampFramingZoom(pt.zoom, fallback.zoom ?? 2.25) }
      : typeof fallback.zoom === 'number'
      ? { zoom: fallback.zoom }
      : {}),
  };
}

export function resolveFramingMode(
  category?: string,
  framing: FramingMode = 'auto'
): Exclude<FramingMode, 'auto'> {
  if (framing !== 'auto') return framing;
  if (category === 'Character Artwork' || category === 'Character') return 'character';
  if (category === 'Attire') return 'attire';
  if (category === 'Poses' || category === 'BPE') return 'pose';
  return 'contain';
}

export function resolveFramingClass(category?: string, framing: FramingMode = 'auto'): string {
  const mode = resolveFramingMode(category, framing);
  switch (mode) {
    case 'character':
    case 'character-card':
    case 'attire':
      return 'block select-none';
    case 'pose':
    case 'full':
    case 'contain':
    default:
      return 'w-full h-full object-contain';
  }
}

/**
 * Computes exact image-percentage bounds visible inside a container when the focal point
 * (pt.x%, pt.y%) is anchored 1:1 to the container's geometric center (50%, 50%).
 */
export function computeCenteredViewportRect(
  pt: FocalPoint,
  imageW: number,
  imageH: number,
  boxW: number,
  boxH: number
): {
  leftPct: number;
  rightPct: number;
  topPct: number;
  bottomPct: number;
  visibleWidthPct: number;
  visibleHeightPct: number;
} {
  const safeImgW = Math.max(1, imageW);
  const safeImgH = Math.max(1, imageH);
  const safeBoxW = Math.max(1, boxW);
  const safeBoxH = Math.max(1, boxH);
  const scale = clampFramingZoom(pt.zoom, 1);

  const coverScale = Math.max(safeBoxW / safeImgW, safeBoxH / safeImgH);
  const dispW = safeImgW * coverScale * scale;
  const dispH = safeImgH * coverScale * scale;

  const visibleWidthPct = (safeBoxW / dispW) * 100;
  const visibleHeightPct = (safeBoxH / dispH) * 100;

  return {
    leftPct: pt.x - visibleWidthPct / 2,
    rightPct: pt.x + visibleWidthPct / 2,
    topPct: pt.y - visibleHeightPct / 2,
    bottomPct: pt.y + visibleHeightPct / 2,
    visibleWidthPct,
    visibleHeightPct,
  };
}

/**
 * Computes portrait card framing for Browse Character Selection cards from the saved
 * high-zoom faceFocus without altering Import / FocalPointPickerModal calibration.
 * Scales zoom down to balanced card framing (1.28x..1.52x), preserves upper headroom for
 * hair/forehead, and clamps anchor inside cover bounds so zero edge gaps appear.
 */
export function resolveCharacterCardFocus(
  rawPt?: FocalPoint | null,
  imageSize?: FramingDimensions | null,
  boxSize?: FramingDimensions | null
): FocalPoint {
  const clamped = clampFocalPoint(rawPt, DEFAULT_FACE_FOCUS);
  const rawZoom = clampFramingZoom(clamped.zoom, DEFAULT_FACE_FOCUS.zoom ?? 2.25);

  const cardZoom = Math.min(
    1.52,
    Math.max(1.26, Math.round((1.22 + (rawZoom - 1) * 0.11) * 100) / 100)
  );

  const imgW = imageSize && imageSize.w > 0 ? imageSize.w : 1024;
  const imgH = imageSize && imageSize.h > 0 ? imageSize.h : 1536;
  const boxW = boxSize && boxSize.w > 0 ? boxSize.w : 300;
  const boxH = boxSize && boxSize.h > 0 ? boxSize.h : 400;

  const rect = computeCenteredViewportRect(
    { x: clamped.x, y: clamped.y, zoom: cardZoom },
    imgW,
    imgH,
    boxW,
    boxH
  );

  const halfW = rect.visibleWidthPct / 2;
  const halfH = rect.visibleHeightPct / 2;

  // Shift focal center slightly down below the eyes so full head/hair fits inside the card upper half
  const desiredY = clamped.y + rect.visibleHeightPct * 0.09;
  const minX = Math.min(50, halfW);
  const maxX = Math.max(50, 100 - halfW);
  const minY = Math.min(50, halfH);
  const maxY = Math.max(50, 100 - halfH);

  return {
    x: Math.round(Math.min(maxX, Math.max(minX, clamped.x)) * 10) / 10,
    y: Math.round(Math.min(maxY, Math.max(minY, desiredY)) * 10) / 10,
    zoom: cardZoom,
  };
}

export function resolveFramingStyle(
  category?: string,
  framing: FramingMode = 'auto',
  faceFocus?: FocalPoint | null,
  attireFocus?: FocalPoint | null,
  imageSize?: FramingDimensions | null,
  boxSize?: FramingDimensions | null
): CSSProperties | undefined {
  const mode = resolveFramingMode(category, framing);

  if (mode === 'character' || mode === 'character-card' || mode === 'attire') {
    const fallback = mode === 'attire' ? DEFAULT_ATTIRE_FOCUS : DEFAULT_FACE_FOCUS;
    const rawPt = mode === 'attire' ? attireFocus : faceFocus;
    const pt =
      mode === 'character-card'
        ? resolveCharacterCardFocus(rawPt, imageSize, boxSize)
        : clampFocalPoint(rawPt, fallback);
    const scale = clampFramingZoom(pt.zoom, fallback.zoom ?? 1.85);

    const imgAspect =
      imageSize && imageSize.w > 0 && imageSize.h > 0 ? imageSize.w / imageSize.h : 2 / 3;
    const boxAspect =
      boxSize && boxSize.w > 0 && boxSize.h > 0 ? boxSize.w / boxSize.h : 3 / 4;
    const isWiderThanBox = imgAspect > boxAspect + 0.001;

    // Anchors image pixel (pt.x%, pt.y%) strictly to container center (50%, 50%)
    // so main-viewer markers match side center-dot previews 1:1 across any zoom & ratio.
    return {
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: isWiderThanBox ? 'auto' : `${scale * 100}%`,
      height: isWiderThanBox ? `${scale * 100}%` : 'auto',
      maxWidth: 'none',
      maxHeight: 'none',
      transform: `translate(-${pt.x}%, -${pt.y}%)`,
    };
  }

  return undefined;
}

/**
 * Selects up to 5 Full Presets matching a chosen Level (ordered by priorityRank),
 * returning ready-to-save GallerySlotConfig entries for Browse Showcase.
 */
export function buildLevelPresetSlotConfigs(
  presets: FullPreset[],
  targetLevel: number | null
): GallerySlotConfig[] {
  const sortedAll = [...presets].sort((a, b) => a.priorityRank - b.priorityRank);
  if (targetLevel === null) {
    return [0, 1, 2, 3, 4].map((idx) => ({
      mode: 'auto',
      presetId: sortedAll[idx]?.id || null,
      artworkId: null,
    }));
  }

  const exactLevel = sortedAll.filter((p) => p.level === targetLevel);
  const nearLevel = sortedAll
    .filter((p) => p.level !== targetLevel)
    .sort((a, b) => {
      const distA = Math.abs(a.level - targetLevel);
      const distB = Math.abs(b.level - targetLevel);
      if (distA !== distB) return distA - distB;
      return a.priorityRank - b.priorityRank;
    });

  // Prioritize exact-level presets across slots, filling remaining slots cleanly if fewer than 5 presets share that level
  const ordered = exactLevel.length >= 5 ? exactLevel : [...exactLevel, ...nearLevel];
  return [0, 1, 2, 3, 4].map((idx) => ({
    mode: 'auto',
    presetId: ordered[idx]?.id || null,
    artworkId: null,
  }));
}

/**
 * Sorts artworks according to Full Preset `priorityRank` when `presetPriorityEnabled` is true.
 * Strictly independent from level visibility (`showLevelBadges` / `hiddenLevels`).
 */
export function sortArtworksByPresetPriority(
  artworks: ArtworkAsset[],
  presets: FullPreset[],
  presetPriorityEnabled: boolean
): ArtworkAsset[] {
  if (!presetPriorityEnabled) {
    return [...artworks];
  }
  const rankMap = new Map<string, number>();
  for (const p of presets) {
    rankMap.set(p.id, p.priorityRank);
  }
  return [...artworks].sort((a, b) => {
    const rankA = a.matchedPresetId ? rankMap.get(a.matchedPresetId) ?? 9999 : 9999;
    const rankB = b.matchedPresetId ? rankMap.get(b.matchedPresetId) ?? 9999 : 9999;
    if (rankA !== rankB) return rankA - rankB;
    return a.fileName.localeCompare(b.fileName);
  });
}

