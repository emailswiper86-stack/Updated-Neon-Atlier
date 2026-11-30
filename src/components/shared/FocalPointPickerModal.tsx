import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  RotateCcw,
  Shirt,
  Sparkles,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { FocalPoint } from '../../types';
import { autoDetectFocusForImageUrl } from '../../utils/autoFocus';
import {
  AssetImage,
  clampFocalPoint,
  clampFramingZoom,
  DEFAULT_ATTIRE_FOCUS,
  DEFAULT_FACE_FOCUS,
  isStandardPortrait23,
  MAX_FRAMING_ZOOM,
  MIN_FRAMING_ZOOM,
} from './AssetImage';

interface FocalPointPickerModalProps {
  open: boolean;
  imageUrl: string;
  title: string;
  width?: number;
  height?: number;
  initialMode?: 'face' | 'attire';
  initialFaceFocus?: FocalPoint | null;
  initialAttireFocus?: FocalPoint | null;
  faceConfidence?: 'high' | 'medium' | 'low';
  onSave: (result: { faceFocus: FocalPoint; attireFocus: FocalPoint }) => void;
  onClose: () => void;
}

const FACE_PRESETS: Array<{ label: string; point: { x: number; y: number } }> = [
  { label: 'Upper Portrait (Default)', point: { x: 50, y: 20 } },
  { label: 'High Headroom', point: { x: 50, y: 12 } },
  { label: 'Center Portrait', point: { x: 50, y: 34 } },
  { label: 'Left Third', point: { x: 32, y: 22 } },
  { label: 'Right Third', point: { x: 68, y: 22 } },
];

const ATTIRE_PRESETS: Array<{ label: string; point: { x: number; y: number } }> = [
  { label: 'Mid Torso (Default)', point: { x: 50, y: 60 } },
  { label: 'Upper Outfit', point: { x: 50, y: 44 } },
  { label: 'Lower Outfit', point: { x: 50, y: 74 } },
  { label: 'Left Subject Outfit', point: { x: 32, y: 58 } },
  { label: 'Right Subject Outfit', point: { x: 68, y: 58 } },
];

const CANVAS_ZOOM_STEPS = [1, 1.5, 2, 3, 4];

export function FocalPointPickerModal({
  open,
  imageUrl,
  title,
  width = 0,
  height = 0,
  initialMode = 'face',
  initialFaceFocus,
  initialAttireFocus,
  faceConfidence,
  onSave,
  onClose,
}: FocalPointPickerModalProps) {
  const [activeTarget, setActiveTarget] = useState<'face' | 'attire'>(initialMode);
  const [faceFocus, setFaceFocus] = useState<FocalPoint>(() =>
    clampFocalPoint(initialFaceFocus, DEFAULT_FACE_FOCUS)
  );
  const [attireFocus, setAttireFocus] = useState<FocalPoint>(() =>
    clampFocalPoint(initialAttireFocus, DEFAULT_ATTIRE_FOCUS)
  );
  const [canvasZoom, setCanvasZoom] = useState<number>(1);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(() =>
    width > 0 && height > 0 ? { w: width, h: height } : null
  );
  const [viewportBox, setViewportBox] = useState<{ w: number; h: number }>({ w: 460, h: 400 });
  const [dragging, setDragging] = useState(false);
  const [autoDetecting, setAutoDetecting] = useState(false);
  const [detectedConf, setDetectedConf] = useState<'high' | 'medium' | 'low' | undefined>(
    faceConfidence
  );

  const viewportRef = useRef<HTMLDivElement>(null);
  const imageWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setActiveTarget(initialMode);
    setFaceFocus(clampFocalPoint(initialFaceFocus, DEFAULT_FACE_FOCUS));
    setAttireFocus(clampFocalPoint(initialAttireFocus, DEFAULT_ATTIRE_FOCUS));
    setCanvasZoom(1);
    setDetectedConf(faceConfidence);
    setNaturalSize(width > 0 && height > 0 ? { w: width, h: height } : null);
  }, [open, initialMode, initialFaceFocus, initialAttireFocus, faceConfidence, width, height]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const el = viewportRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportBox({ w: rect.width, h: rect.height });
      }
    };
    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(updateSize);
      obs.observe(el);
      return () => obs.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [open]);

  const canvasZoomRef = useRef(canvasZoom);
  canvasZoomRef.current = canvasZoom;

  useEffect(() => {
    const vp = viewportRef.current;
    if (!open || !vp) return;
    const onWheel = (e: WheelEvent) => {
      const z = canvasZoomRef.current;
      if (e.ctrlKey || e.metaKey || z === 1) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.5 : -0.5;
        setCanvasZoom(Math.min(4, Math.max(1, Math.round((z + delta) * 100) / 100)));
      }
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, [open]);

  if (!open) return null;

  const standardPortrait = isStandardPortrait23(width, height);

  const applyPointerPosition = (clientX: number, clientY: number) => {
    const el = imageWrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.min(100, Math.max(0, Math.round(((clientX - rect.left) / rect.width) * 1000) / 10));
    const y = Math.min(100, Math.max(0, Math.round(((clientY - rect.top) / rect.height) * 1000) / 10));
    if (activeTarget === 'face') {
      setFaceFocus((prev) => ({ ...prev, x, y }));
    } else {
      setAttireFocus((prev) => ({ ...prev, x, y }));
    }
  };

  const adjustCanvasZoom = (nextZoom: number) => {
    const clamped = Math.min(4, Math.max(1, Math.round(nextZoom * 100) / 100));
    setCanvasZoom(clamped);
  };

  const defaultCropZoom =
    activeTarget === 'face' ? DEFAULT_FACE_FOCUS.zoom ?? 2.25 : DEFAULT_ATTIRE_FOCUS.zoom ?? 1.35;
  const activePoint = activeTarget === 'face' ? faceFocus : attireFocus;
  const activeCropZoom = clampFramingZoom(activePoint.zoom, defaultCropZoom);

  const setActiveCropZoom = (nextZoom: number) => {
    const clamped = clampFramingZoom(nextZoom, defaultCropZoom);
    if (activeTarget === 'face') {
      setFaceFocus((prev) => ({ ...prev, zoom: clamped }));
    } else {
      setAttireFocus((prev) => ({ ...prev, zoom: clamped }));
    }
  };

  // Compute fitted pixel dimensions when natural dimensions are known so zoomed viewpanning & marker placement stay 1:1
  let wrapStyle: React.CSSProperties | undefined;
  if (naturalSize && naturalSize.w > 0 && naturalSize.h > 0) {
    const availW = Math.max(180, viewportBox.w - 16);
    const availH = Math.max(180, viewportBox.h - 16);
    const baseScale = Math.min(availW / naturalSize.w, availH / naturalSize.h);
    const zoomedW = Math.round(naturalSize.w * baseScale * canvasZoom);
    const zoomedH = Math.round(naturalSize.h * baseScale * canvasZoom);
    wrapStyle = { width: `${zoomedW}px`, height: `${zoomedH}px` };
  }

  const handleAutoDetect = async () => {
    if (!imageUrl || autoDetecting) return;
    setAutoDetecting(true);
    try {
      const detected = await autoDetectFocusForImageUrl(imageUrl);
      setFaceFocus(detected.faceFocus);
      setAttireFocus(detected.attireFocus);
      setDetectedConf(detected.confidence);
    } finally {
      setAutoDetecting(false);
    }
  };

  const needsManualFaceAlert =
    detectedConf === 'low' || (!standardPortrait && detectedConf === undefined && !initialFaceFocus);

  const presets = activeTarget === 'face' ? FACE_PRESETS : ATTIRE_PRESETS;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Adjust Face and Attire Framing"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#3a4145] bg-[#202527] text-[#edf0ee] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#3a4145] px-5 py-4">
          <div className="min-w-0">
            <div className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-[#e58a42]">
              FRAMING CALIBRATION · {width > 0 && height > 0 ? `${width} × ${height}` : 'CUSTOM IMAGE'}
            </div>
            <h3 className="mt-1 truncate text-base font-semibold text-[#edf0ee]">
              Set Face &amp; Attire Focus — {title}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={autoDetecting || !imageUrl}
              onClick={handleAutoDetect}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#c56d40] bg-[#302720] px-2.5 py-1.5 text-[11px] font-medium text-[#f7d5bd] hover:bg-[#553522] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#e58a42]" />
              {autoDetecting ? 'Detecting…' : 'Auto-Detect Face & Attire'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close focal point picker"
              className="rounded-md border border-[#485055] bg-[#2a3033] p-1.5 text-[#a2adad] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Confidence-gated prompt or manual alignment tip */}
        <div className="border-b border-[#343b3f] bg-[#171a1c] px-5 py-2.5">
          {needsManualFaceAlert ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#e58a42]" />
              <span>
                <strong>Where is the face?</strong> Automatic detection could not confidently lock
                the face on{' '}
                <span className="font-mono-tabular">
                  {width > 0 && height > 0 ? `${width}×${height}` : 'this image'}
                </span>
                . Click or drag directly onto the face and clothing center using the crosshair lines.
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-[#a2adad]">
              <Crosshair className="h-4 w-4 shrink-0 text-[#e58a42]" />
              <span>
                Align the center dot &amp; guide lines on the Face and Attire previews, or click Auto-Detect to recalibrate framing automatically.
              </span>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 lg:grid-cols-[1.15fr_0.85fr]">
          {/* Interactive Full-Image Click & Zoom Canvas */}
          <div className="flex flex-col rounded-lg border border-[#3a4145] bg-[#141719] p-4">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-[#3a4145] bg-[#202527] p-1">
                <button
                  type="button"
                  onClick={() => setActiveTarget('face')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    activeTarget === 'face'
                      ? 'bg-[#a95630] text-white'
                      : 'text-[#a2adad] hover:text-white'
                  }`}
                >
                  <User className="h-3.5 w-3.5" />
                  Where is the Face?
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTarget('attire')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    activeTarget === 'attire'
                      ? 'bg-[#a95630] text-white'
                      : 'text-[#a2adad] hover:text-white'
                  }`}
                >
                  <Shirt className="h-3.5 w-3.5" />
                  Where is the Attire?
                </button>
              </div>
              <span className="font-mono-tabular text-[10px] text-[#d5b89a]">
                {activeTarget === 'face' ? 'FACE' : 'ATTIRE'}: {activePoint.x}% · {activePoint.y}%
              </span>
            </div>

            {/* Canvas Inspection Zoom Toolbar */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#343b3f] bg-[#1b2022] px-2.5 py-1.5">
              <div className="flex items-center gap-1.5">
                <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#929b9f]">
                  INSPECT ZOOM
                </span>
                <button
                  type="button"
                  onClick={() => adjustCanvasZoom(canvasZoom - 0.5)}
                  disabled={canvasZoom <= 1}
                  aria-label="Zoom out canvas"
                  className="rounded border border-[#485055] bg-[#242a2d] p-1 text-[#d8ddde] hover:border-[#e58a42] disabled:opacity-40"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="min-w-[42px] text-center font-mono-tabular text-[11px] font-semibold text-[#e58a42]">
                  {canvasZoom.toFixed(1).replace(/\.0$/, '')}×
                </span>
                <button
                  type="button"
                  onClick={() => adjustCanvasZoom(canvasZoom + 0.5)}
                  disabled={canvasZoom >= 4}
                  aria-label="Zoom in canvas"
                  className="rounded border border-[#485055] bg-[#242a2d] p-1 text-[#d8ddde] hover:border-[#e58a42] disabled:opacity-40"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {CANVAS_ZOOM_STEPS.map((step) => (
                  <button
                    key={step}
                    type="button"
                    onClick={() => adjustCanvasZoom(step)}
                    className={`rounded border px-2 py-0.5 font-mono-tabular text-[10px] transition-colors ${
                      Math.abs(canvasZoom - step) < 0.05
                        ? 'border-[#e58a42] bg-[#553522] text-[#f7d5bd]'
                        : 'border-[#3b4448] bg-[#141719] text-[#a2adad] hover:text-white'
                    }`}
                  >
                    {step}×
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Canvas Viewport */}
            <div
              ref={viewportRef}
              className="flex h-[48vh] max-h-[440px] w-full items-start justify-start overflow-auto rounded border border-[#2d3438] bg-[#0f1113] p-2"
            >
              <div className="m-auto flex items-center justify-center">
                <div
                  ref={imageWrapRef}
                  style={wrapStyle}
                  onPointerDown={(e) => {
                    setDragging(true);
                    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                    applyPointerPosition(e.clientX, e.clientY);
                  }}
                  onPointerMove={(e) => {
                    if (dragging) applyPointerPosition(e.clientX, e.clientY);
                  }}
                  onPointerUp={() => setDragging(false)}
                  onPointerCancel={() => setDragging(false)}
                  className="relative inline-block cursor-crosshair select-none overflow-hidden rounded border border-[#485055] bg-[#0f1113]"
                >
                  <img
                    src={imageUrl}
                    alt={title}
                    draggable={false}
                    onLoad={(e) => {
                      const img = e.currentTarget;
                      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                        setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
                      }
                    }}
                    className={
                      wrapStyle
                        ? 'block h-full w-full object-contain'
                        : 'block max-h-[44vh] max-w-full object-contain'
                    }
                  />

                  {/* Active Crosshair Guide Lines across interactive image */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 h-px opacity-50"
                    style={{
                      top: `${activePoint.y}%`,
                      backgroundColor: activeTarget === 'face' ? '#e58a42' : '#d47791',
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 w-px opacity-50"
                    style={{
                      left: `${activePoint.x}%`,
                      backgroundColor: activeTarget === 'face' ? '#e58a42' : '#d47791',
                    }}
                  />

                  {/* Face Marker */}
                  <div
                    style={{ left: `${faceFocus.x}%`, top: `${faceFocus.y}%` }}
                    className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 transition-transform ${
                      activeTarget === 'face' ? 'scale-110' : 'opacity-80'
                    }`}
                  >
                    <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#e58a42] bg-[#e58a42]/25 shadow-lg">
                      <div className="h-2 w-2 rounded-full bg-[#e58a42]" />
                    </div>
                    <span className="mt-0.5 block whitespace-nowrap rounded bg-[#141719]/90 px-1.5 py-0.5 text-center font-mono-tabular text-[9px] font-semibold text-[#e58a42]">
                      FACE
                    </span>
                  </div>

                  {/* Attire Marker */}
                  <div
                    style={{ left: `${attireFocus.x}%`, top: `${attireFocus.y}%` }}
                    className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 transition-transform ${
                      activeTarget === 'attire' ? 'scale-110' : 'opacity-80'
                    }`}
                  >
                    <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#d47791] bg-[#d47791]/25 shadow-lg">
                      <div className="h-2 w-2 rounded-full bg-[#d47791]" />
                    </div>
                    <span className="mt-0.5 block whitespace-nowrap rounded bg-[#141719]/90 px-1.5 py-0.5 text-center font-mono-tabular text-[9px] font-semibold text-[#d47791]">
                      ATTIRE
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Controls & Live Crop Previews */}
          <div className="flex flex-col justify-between gap-4">
            <div className="space-y-4">
              {/* Live Side-by-Side Framing Previews with Center Point & Crosshair Guide Lines */}
              <div>
                <div className="mb-2 font-mono-tabular text-[10px] uppercase tracking-wider text-[#d5b89a]">
                  LIVE PORTRAIT CROP PREVIEWS (CENTER GUIDE)
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div
                    onClick={() => setActiveTarget('face')}
                    className={`cursor-pointer rounded-lg border p-2 transition-colors ${
                      activeTarget === 'face'
                        ? 'border-[#e58a42] bg-[#2a241f]'
                        : 'border-[#3a4145] bg-[#171a1c]'
                    }`}
                  >
                    <div className="relative aspect-[3/4] w-full overflow-hidden rounded bg-[#111315]">
                      <AssetImage
                        src={imageUrl}
                        alt="Character face framing preview"
                        framing="character"
                        faceFocus={faceFocus}
                      />
                      {/* Center Crosshair Lines & Center Dot Overlay */}
                      <div
                        data-testid="face-preview-crosshair"
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                      >
                        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[#e58a42]/65" />
                        <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-[#e58a42]/65" />
                        <div className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#141719] bg-[#e58a42] shadow" />
                      </div>
                    </div>
                    <div className="mt-1.5 space-y-0.5 font-mono-tabular text-[10px]">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-medium text-[#edf0ee]">Face</span>
                        <span className="text-[#e58a42]">
                          {clampFramingZoom(faceFocus.zoom, DEFAULT_FACE_FOCUS.zoom ?? 2.25).toFixed(2)}×
                        </span>
                      </div>
                      <div className="text-[9px] text-[#a2adad]">
                        {faceFocus.x}%, {faceFocus.y}%
                      </div>
                    </div>
                  </div>

                  <div
                    onClick={() => setActiveTarget('attire')}
                    className={`cursor-pointer rounded-lg border p-2 transition-colors ${
                      activeTarget === 'attire'
                        ? 'border-[#d47791] bg-[#291f25]'
                        : 'border-[#3a4145] bg-[#171a1c]'
                    }`}
                  >
                    <div className="relative aspect-[3/4] w-full overflow-hidden rounded bg-[#111315]">
                      <AssetImage
                        src={imageUrl}
                        alt="Attire clothing framing preview"
                        framing="attire"
                        attireFocus={attireFocus}
                      />
                      {/* Center Crosshair Lines & Center Dot Overlay */}
                      <div
                        data-testid="attire-preview-crosshair"
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                      >
                        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[#d47791]/65" />
                        <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-[#d47791]/65" />
                        <div className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#141719] bg-[#d47791] shadow" />
                      </div>
                    </div>
                    <div className="mt-1.5 space-y-0.5 font-mono-tabular text-[10px]">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-medium text-[#edf0ee]">Clothes / Attire</span>
                        <span className="text-[#d47791]">
                          {clampFramingZoom(attireFocus.zoom, DEFAULT_ATTIRE_FOCUS.zoom ?? 1.35).toFixed(2)}×
                        </span>
                      </div>
                      <div className="text-[9px] text-[#a2adad]">
                        {attireFocus.x}%, {attireFocus.y}%
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Saved Composition Framing Zoom Control */}
              <div className="rounded-lg border border-[#3a4145] bg-[#171a1c] p-3">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="framing-crop-zoom-slider"
                    className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#d5b89a]"
                  >
                    CROP FRAMING ZOOM ({activeTarget === 'face' ? 'FACE' : 'ATTIRE'})
                  </label>
                  <span className="font-mono-tabular text-xs font-semibold text-[#e58a42]">
                    {activeCropZoom.toFixed(2)}×
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveCropZoom(activeCropZoom - 0.15)}
                    disabled={activeCropZoom <= MIN_FRAMING_ZOOM}
                    aria-label="Decrease crop framing zoom"
                    className="rounded border border-[#485055] bg-[#242a2d] px-2 py-1 text-xs text-[#edf0ee] hover:border-[#e58a42] disabled:opacity-40"
                  >
                    -
                  </button>
                  <input
                    id="framing-crop-zoom-slider"
                    type="range"
                    min={MIN_FRAMING_ZOOM}
                    max={MAX_FRAMING_ZOOM}
                    step={0.05}
                    value={activeCropZoom}
                    onChange={(e) => setActiveCropZoom(Number(e.target.value))}
                    className="w-full accent-[#e58a42]"
                  />
                  <button
                    type="button"
                    onClick={() => setActiveCropZoom(activeCropZoom + 0.15)}
                    disabled={activeCropZoom >= MAX_FRAMING_ZOOM}
                    aria-label="Increase crop framing zoom"
                    className="rounded border border-[#485055] bg-[#242a2d] px-2 py-1 text-xs text-[#edf0ee] hover:border-[#e58a42] disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#879092]">
                  <span>1.00× Full Card</span>
                  <span>Default ({defaultCropZoom.toFixed(2)}×)</span>
                  <span>3.50× Close Crop</span>
                </div>
              </div>

              {/* Quick Position Presets */}
              <div>
                <div className="mb-2 font-mono-tabular text-[10px] uppercase tracking-wider text-[#d5b89a]">
                  QUICK POSITION PRESETS ({activeTarget === 'face' ? 'FACE' : 'ATTIRE'})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {presets.map((preset) => {
                    const isActive =
                      Math.abs(activePoint.x - preset.point.x) < 1 &&
                      Math.abs(activePoint.y - preset.point.y) < 1;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          activeTarget === 'face'
                            ? setFaceFocus((prev) => ({
                                ...preset.point,
                                zoom: clampFramingZoom(prev.zoom, DEFAULT_FACE_FOCUS.zoom ?? 2.25),
                              }))
                            : setAttireFocus((prev) => ({
                                ...preset.point,
                                zoom: clampFramingZoom(prev.zoom, DEFAULT_ATTIRE_FOCUS.zoom ?? 1.35),
                              }))
                        }
                        className={`rounded border px-2.5 py-1.5 text-[11px] transition-colors ${
                          isActive
                            ? 'border-[#e58a42] bg-[#553522] text-[#f7d5bd]'
                            : 'border-[#485055] bg-[#171a1c] text-[#a2adad] hover:border-[#6f7b81] hover:text-white'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#3a4145] pt-4">
              <button
                type="button"
                onClick={() => {
                  setFaceFocus(DEFAULT_FACE_FOCUS);
                  setAttireFocus(DEFAULT_ATTIRE_FOCUS);
                  setCanvasZoom(1);
                }}
                className="inline-flex items-center gap-1.5 rounded border border-[#485055] bg-[#2a3033] px-3 py-1.5 text-xs text-[#edf0ee] hover:border-[#e58a42]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset 1024×1536 Defaults
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded border border-[#485055] bg-transparent px-4 py-1.5 text-xs text-[#a2adad] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => onSave({ faceFocus, attireFocus })}
                  className="rounded border border-[#e58a42] bg-[#a95630] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#e58a42] hover:text-[#141214]"
                >
                  Save Focus
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
