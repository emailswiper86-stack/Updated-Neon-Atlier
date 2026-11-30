export const MIN_LIGHTBOX_SCALE = 1;
export const MAX_LIGHTBOX_SCALE = 8;

export interface LightboxSize {
  width: number;
  height: number;
}

export interface LightboxPoint {
  x: number;
  y: number;
}

export function clampLightboxScale(scale: number): number {
  if (!Number.isFinite(scale)) return MIN_LIGHTBOX_SCALE;
  return Math.min(MAX_LIGHTBOX_SCALE, Math.max(MIN_LIGHTBOX_SCALE, Math.round(scale * 100) / 100));
}

/**
 * Computes the base (1x) rendered dimensions of an image inside the stage under contain fit.
 */
export function computeFitImageSize(
  naturalSize: LightboxSize,
  stageSize: LightboxSize
): LightboxSize {
  const natW = naturalSize.width > 0 ? naturalSize.width : stageSize.width;
  const natH = naturalSize.height > 0 ? naturalSize.height : stageSize.height;
  if (stageSize.width <= 0 || stageSize.height <= 0 || natW <= 0 || natH <= 0) {
    return { width: 0, height: 0 };
  }
  const fitRatio = Math.min(stageSize.width / natW, stageSize.height / natH);
  return {
    width: natW * fitRatio,
    height: natH * fitRatio,
  };
}

/**
 * Returns max allowed pan offsets (x, y) from center so image edges cannot be dragged
 * inside the viewport margins into empty background space.
 */
export function computeMaxLightboxPan(
  scale: number,
  fitSize: LightboxSize,
  stageSize: LightboxSize
): LightboxPoint {
  const safeScale = clampLightboxScale(scale);
  if (safeScale <= MIN_LIGHTBOX_SCALE + 0.001) {
    return { x: 0, y: 0 };
  }
  const scaledW = fitSize.width * safeScale;
  const scaledH = fitSize.height * safeScale;
  return {
    x: Math.max(0, (scaledW - stageSize.width) / 2),
    y: Math.max(0, (scaledH - stageSize.height) / 2),
  };
}

/**
 * Panning is allowed ONLY when zoomed in beyond 1x AND the zoomed image overflows
 * the viewport stage along at least one axis.
 */
export function isLightboxPannable(
  scale: number,
  fitSize: LightboxSize,
  stageSize: LightboxSize
): boolean {
  const maxPan = computeMaxLightboxPan(scale, fitSize, stageSize);
  return maxPan.x > 0.5 || maxPan.y > 0.5;
}

export function clampLightboxPan(
  pan: LightboxPoint,
  scale: number,
  fitSize: LightboxSize,
  stageSize: LightboxSize
): LightboxPoint {
  const safeScale = clampLightboxScale(scale);
  if (safeScale <= MIN_LIGHTBOX_SCALE + 0.001) {
    return { x: 0, y: 0 };
  }
  const maxPan = computeMaxLightboxPan(safeScale, fitSize, stageSize);
  const clampedX = Math.min(maxPan.x, Math.max(-maxPan.x, Number.isFinite(pan.x) ? pan.x : 0));
  const clampedY = Math.min(maxPan.y, Math.max(-maxPan.y, Number.isFinite(pan.y) ? pan.y : 0));
  return {
    x: Math.round(clampedX * 100) / 100,
    y: Math.round(clampedY * 100) / 100,
  };
}

/**
 * Computes next scale & clamped pan during a two-finger pinch gesture around the stage center.
 */
export function computePinchGesture(input: {
  startScale: number;
  startPan: LightboxPoint;
  startDistance: number;
  currentDistance: number;
  startMidpoint: LightboxPoint;
  currentMidpoint: LightboxPoint;
  stageCenter: LightboxPoint;
  fitSize: LightboxSize;
  stageSize: LightboxSize;
}): { scale: number; pan: LightboxPoint } {
  const safeStartDist = Math.max(1, input.startDistance);
  const nextScale = clampLightboxScale(
    input.startScale * (Math.max(1, input.currentDistance) / safeStartDist)
  );
  if (nextScale <= MIN_LIGHTBOX_SCALE + 0.001) {
    return { scale: MIN_LIGHTBOX_SCALE, pan: { x: 0, y: 0 } };
  }

  const ratio = nextScale / Math.max(MIN_LIGHTBOX_SCALE, input.startScale);
  const focalOffsetX = input.startMidpoint.x - input.stageCenter.x;
  const focalOffsetY = input.startMidpoint.y - input.stageCenter.y;
  const moveX = input.currentMidpoint.x - input.startMidpoint.x;
  const moveY = input.currentMidpoint.y - input.startMidpoint.y;

  const rawPanX =
    input.startPan.x * ratio + (1 - ratio) * focalOffsetX + moveX;
  const rawPanY =
    input.startPan.y * ratio + (1 - ratio) * focalOffsetY + moveY;

  return {
    scale: nextScale,
    pan: clampLightboxPan({ x: rawPanX, y: rawPanY }, nextScale, input.fitSize, input.stageSize),
  };
}
