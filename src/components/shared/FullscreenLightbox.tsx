import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  clampLightboxPan,
  clampLightboxScale,
  computeFitImageSize,
  computePinchGesture,
  isLightboxPannable,
  LightboxPoint,
  LightboxSize,
  MAX_LIGHTBOX_SCALE,
  MIN_LIGHTBOX_SCALE,
} from '../../utils/lightboxMath';

export interface LightboxItem {
  id?: string;
  imageUrl: string;
  title: string;
  subtitle?: string;
}

interface FullscreenLightboxProps {
  open: boolean;
  items: LightboxItem[];
  initialIndex?: number;
  onClose: () => void;
}

const LIGHTBOX_ZOOM_PRESETS = [1, 1.5, 2, 3, 4];

export function FullscreenLightbox({
  open,
  items,
  initialIndex = 0,
  onClose,
}: FullscreenLightboxProps) {
  const [index, setIndex] = useState(initialIndex);
  const [scale, setScale] = useState(MIN_LIGHTBOX_SCALE);
  const [pan, setPan] = useState<LightboxPoint>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [stageSize, setStageSize] = useState<LightboxSize>({ width: 0, height: 0 });
  const [naturalSize, setNaturalSize] = useState<LightboxSize>({ width: 0, height: 0 });

  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const activePointersRef = useRef<Map<number, LightboxPoint>>(new Map());
  const dragOriginRef = useRef<{
    pointerX: number;
    pointerY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const pinchOriginRef = useRef<{
    startScale: number;
    startPan: LightboxPoint;
    startDistance: number;
    startMidpoint: LightboxPoint;
  } | null>(null);

  const fitSize = useMemo(
    () => computeFitImageSize(naturalSize, stageSize),
    [naturalSize, stageSize]
  );

  const pannable = useMemo(
    () => isLightboxPannable(scale, fitSize, stageSize),
    [scale, fitSize, stageSize]
  );

  const fitSizeRef = useRef(fitSize);
  fitSizeRef.current = fitSize;
  const stageSizeRef = useRef(stageSize);
  stageSizeRef.current = stageSize;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const panRef = useRef(pan);
  panRef.current = pan;

  const applyScaleAndClampPan = useCallback(
    (nextScaleRaw: number, nextPanRaw?: LightboxPoint) => {
      const nextScale = clampLightboxScale(nextScaleRaw);
      const targetPan = nextPanRaw ?? panRef.current;
      const clampedPan = clampLightboxPan(
        targetPan,
        nextScale,
        fitSizeRef.current,
        stageSizeRef.current
      );
      setScale(nextScale);
      setPan(clampedPan);
    },
    []
  );

  const resetView = useCallback(() => {
    setScale(MIN_LIGHTBOX_SCALE);
    setPan({ x: 0, y: 0 });
    setIsDragging(false);
    activePointersRef.current.clear();
    dragOriginRef.current = null;
    pinchOriginRef.current = null;
  }, []);

  useEffect(() => {
    if (!open) return;
    setIndex(Math.max(0, Math.min(initialIndex, Math.max(0, items.length - 1))));
    resetView();
  }, [open, initialIndex, items.length, resetView]);

  // Keep stage dimensions up to date and re-clamp pan whenever stage/image sizes change
  useEffect(() => {
    if (!open) return;
    const stage = stageRef.current;
    if (!stage) return;

    const measure = () => {
      const rect = stage.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nextStage = { width: rect.width, height: rect.height };
        stageSizeRef.current = nextStage;
        setStageSize(nextStage);
        setPan((prev) =>
          clampLightboxPan(
            prev,
            scaleRef.current,
            computeFitImageSize(naturalSize, nextStage),
            nextStage
          )
        );
      }
    };
    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(measure);
      obs.observe(stage);
      return () => obs.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open, naturalSize]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
        onClose();
      } else if (e.key === 'ArrowRight' && items.length > 1) {
        e.preventDefault();
        resetView();
        setIndex((i) => (i + 1) % items.length);
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        e.preventDefault();
        resetView();
        setIndex((i) => (i - 1 + items.length) % items.length);
      } else if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        applyScaleAndClampPan(scaleRef.current * 1.2);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        applyScaleAndClampPan(scaleRef.current / 1.2);
      } else if (e.key === '0' || e.key === 'r' || e.key === 'R') {
        resetView();
      }
    };

    const onFullscreenChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [open, items.length, onClose, resetView, applyScaleAndClampPan]);

  // Cursor-anchored continuous zoom via non-passive listener with strict edge clamping
  useEffect(() => {
    const stage = stageRef.current;
    if (!open || !stage) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const currentScale = scaleRef.current;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const nextScale = clampLightboxScale(currentScale * factor);
      if (nextScale === currentScale) return;

      const rect = stage.getBoundingClientRect();
      const offsetX = e.clientX - (rect.left + rect.width / 2);
      const offsetY = e.clientY - (rect.top + rect.height / 2);
      const ratio = nextScale / currentScale;
      const desiredPan = {
        x: offsetX - (offsetX - panRef.current.x) * ratio,
        y: offsetY - (offsetY - panRef.current.y) * ratio,
      };
      applyScaleAndClampPan(nextScale, desiredPan);
    };

    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [open, applyScaleAndClampPan]);

  if (!open || !items.length) return null;

  const activeItem = items[index] || items[0];

  const toggleNativeFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const getPinchMetrics = (p1: LightboxPoint, p2: LightboxPoint) => {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    return {
      distance: Math.hypot(dx, dy),
      midpoint: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 },
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      // Begin two-finger pinch-to-zoom
      const pts = Array.from(activePointersRef.current.values());
      const metrics = getPinchMetrics(pts[0], pts[1]);
      pinchOriginRef.current = {
        startScale: scaleRef.current,
        startPan: { ...panRef.current },
        startDistance: Math.max(1, metrics.distance),
        startMidpoint: metrics.midpoint,
      };
      dragOriginRef.current = null;
      setIsDragging(false);
      e.currentTarget.setPointerCapture?.(e.pointerId);
      return;
    }

    if (activePointersRef.current.size === 1) {
      if (!isLightboxPannable(scaleRef.current, fitSizeRef.current, stageSizeRef.current)) {
        dragOriginRef.current = null;
        setIsDragging(false);
        return;
      }
      setIsDragging(true);
      dragOriginRef.current = {
        pointerX: e.clientX,
        pointerY: e.clientY,
        startPanX: panRef.current.x,
        startPanY: panRef.current.y,
      };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2 && pinchOriginRef.current && stageRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const metrics = getPinchMetrics(pts[0], pts[1]);
      const rect = stageRef.current.getBoundingClientRect();
      const stageCenter = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      };
      const result = computePinchGesture({
        startScale: pinchOriginRef.current.startScale,
        startPan: pinchOriginRef.current.startPan,
        startDistance: pinchOriginRef.current.startDistance,
        currentDistance: metrics.distance,
        startMidpoint: pinchOriginRef.current.startMidpoint,
        currentMidpoint: metrics.midpoint,
        stageCenter,
        fitSize: fitSizeRef.current,
        stageSize: stageSizeRef.current,
      });
      setScale(result.scale);
      setPan(result.pan);
      return;
    }

    if (
      activePointersRef.current.size === 1 &&
      dragOriginRef.current &&
      isLightboxPannable(scaleRef.current, fitSizeRef.current, stageSizeRef.current)
    ) {
      const dx = e.clientX - dragOriginRef.current.pointerX;
      const dy = e.clientY - dragOriginRef.current.pointerY;
      const clamped = clampLightboxPan(
        {
          x: dragOriginRef.current.startPanX + dx,
          y: dragOriginRef.current.startPanY + dy,
        },
        scaleRef.current,
        fitSizeRef.current,
        stageSizeRef.current
      );
      setPan(clamped);
    }
  };

  const handleStagePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchOriginRef.current = null;
    }
    if (activePointersRef.current.size === 1) {
      const [remainingPt] = Array.from(activePointersRef.current.values());
      if (isLightboxPannable(scaleRef.current, fitSizeRef.current, stageSizeRef.current)) {
        dragOriginRef.current = {
          pointerX: remainingPt.x,
          pointerY: remainingPt.y,
          startPanX: panRef.current.x,
          startPanY: panRef.current.y,
        };
        setIsDragging(true);
        return;
      }
    }
    setIsDragging(false);
    dragOriginRef.current = null;
  };

  const isDefaultView = Math.abs(scale - MIN_LIGHTBOX_SCALE) < 0.01 && Math.abs(pan.x) < 1 && Math.abs(pan.y) < 1;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Fullscreen view: ${activeItem.title}`}
      className="fixed inset-0 z-[80] flex flex-col bg-[#070608]/98 text-[#edf0ee]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0d0c0f]/95 px-4 py-2.5 backdrop-blur-md">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-white">{activeItem.title}</div>
          {activeItem.subtitle && (
            <div className="truncate font-mono-tabular text-[11px] text-[#a8b0b3]">
              {activeItem.subtitle}
            </div>
          )}
        </div>

        {/* Independent Zoom & Movement Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          {items.length > 1 && (
            <span className="font-mono-tabular text-xs text-[#d9c09a]">
              {String(index + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}
            </span>
          )}

          <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1">
            <button
              type="button"
              onClick={() => applyScaleAndClampPan(scale / 1.2)}
              disabled={scale <= MIN_LIGHTBOX_SCALE}
              aria-label="Zoom out"
              className="rounded-full p-1 text-white hover:bg-white/15 disabled:opacity-35"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <input
              type="range"
              aria-label="Continuous zoom"
              min={MIN_LIGHTBOX_SCALE}
              max={MAX_LIGHTBOX_SCALE}
              step={0.05}
              value={scale}
              onChange={(e) => applyScaleAndClampPan(Number(e.target.value))}
              className="hidden w-24 accent-[#e58a42] sm:block"
            />
            <span
              data-testid="lightbox-zoom-value"
              className="min-w-[46px] text-center font-mono-tabular text-xs font-medium text-[#e58a42]"
            >
              {scale.toFixed(2).replace(/\.00$/, '')}×
            </span>
            <button
              type="button"
              onClick={() => applyScaleAndClampPan(scale * 1.2)}
              disabled={scale >= MAX_LIGHTBOX_SCALE}
              aria-label="Zoom in"
              className="rounded-full p-1 text-white hover:bg-white/15 disabled:opacity-35"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="hidden items-center gap-1 md:flex">
            {LIGHTBOX_ZOOM_PRESETS.map((preset) => {
              const label = preset === 1 ? 'Fit' : `${preset}×`;
              const active =
                preset === 1 ? isDefaultView : Math.abs(scale - preset) < 0.04;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyScaleAndClampPan(preset, preset === 1 ? { x: 0, y: 0 } : undefined)}
                  className={`rounded-full border px-2.5 py-1 font-mono-tabular text-[11px] transition-colors ${
                    active
                      ? 'border-[#e58a42] bg-[#553522] text-[#f7d5bd]'
                      : 'border-white/15 bg-white/5 text-[#d8ddde] hover:bg-white/15'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={resetView}
            disabled={isDefaultView}
            title="Reset zoom and position (0 / R)"
            className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-xs text-white hover:bg-white/20 disabled:opacity-35"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset View
          </button>

          <button
            type="button"
            onClick={toggleNativeFullscreen}
            aria-label={isNativeFullscreen ? 'Exit browser fullscreen' : 'Enter browser fullscreen'}
            className="hidden items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs text-white hover:bg-white/20 sm:inline-flex"
          >
            {isNativeFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
            {isNativeFullscreen ? 'Windowed' : 'Fullscreen'}
          </button>

          <button
            type="button"
            onClick={() => {
              if (document.fullscreenElement) {
                document.exitFullscreen?.().catch(() => {});
              }
              onClose();
            }}
            aria-label="Close fullscreen viewer"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Interactive Bounded-Pan, Pinch-to-Zoom & Continuous-Zoom Stage */}
      <div
        ref={stageRef}
        data-testid="lightbox-stage"
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerEnd}
        onPointerCancel={handleStagePointerEnd}
        className="relative flex flex-1 touch-none items-center justify-center overflow-hidden p-3 select-none"
        onClick={(e) => {
          if (e.target === e.currentTarget && !isDragging && !pannable) onClose();
        }}
      >
        {activeItem.imageUrl ? (
          <img
            data-testid="lightbox-image"
            src={activeItem.imageUrl}
            alt={activeItem.title}
            draggable={false}
            onLoad={(e) => {
              const img = e.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
              }
            }}
            className={`max-h-full max-w-full select-none object-contain shadow-2xl ${
              pannable ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'
            }`}
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
              transformOrigin: 'center center',
            }}
          />
        ) : (
          <div className="text-sm text-[#929b9f]">No image available for fullscreen preview.</div>
        )}

        {/* Hint pill bottom-center */}
        <div className="pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-white/15 bg-black/70 px-3 py-1 font-mono-tabular text-[10px] text-[#c7cdd0] backdrop-blur-sm">
          {pannable
            ? `Scroll / pinch (${MIN_LIGHTBOX_SCALE}×–${MAX_LIGHTBOX_SCALE}×) · Drag to pan · Pos (${Math.round(pan.x)}, ${Math.round(pan.y)})`
            : `Scroll / pinch to zoom (${MIN_LIGHTBOX_SCALE}×–${MAX_LIGHTBOX_SCALE}×) · Zoom in above 1× to pan`}
        </div>

        {items.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous image"
              onClick={(e) => {
                e.stopPropagation();
                resetView();
                setIndex((i) => (i - 1 + items.length) % items.length);
              }}
              className="fixed left-4 top-1/2 z-10 flex h-12 w-10 -translate-y-1/2 items-center justify-center rounded-xl border border-white/25 bg-black/65 text-white backdrop-blur-sm hover:bg-black/85"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="Next image"
              onClick={(e) => {
                e.stopPropagation();
                resetView();
                setIndex((i) => (i + 1) % items.length);
              }}
              className="fixed right-4 top-1/2 z-10 flex h-12 w-10 -translate-y-1/2 items-center justify-center rounded-xl border border-white/25 bg-black/65 text-white backdrop-blur-sm hover:bg-black/85"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
