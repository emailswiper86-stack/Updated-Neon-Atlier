import React, { useEffect, useRef, useState } from 'react';
import { AssetCategory, FocalPoint } from '../../types';
import {
  clampFocalPoint,
  clampFramingZoom,
  DEFAULT_ATTIRE_FOCUS,
  DEFAULT_FACE_FOCUS,
  FramingDimensions,
  FramingMode,
  isStandardPortrait23,
  MAX_FRAMING_ZOOM,
  MIN_FRAMING_ZOOM,
  resolveFramingClass,
  resolveFramingMode,
  resolveFramingStyle,
} from '../../utils/framing';

export type { FramingMode };
export {
  clampFocalPoint,
  clampFramingZoom,
  DEFAULT_ATTIRE_FOCUS,
  DEFAULT_FACE_FOCUS,
  isStandardPortrait23,
  MAX_FRAMING_ZOOM,
  MIN_FRAMING_ZOOM,
  resolveFramingClass,
  resolveFramingMode,
  resolveFramingStyle,
};

interface AssetImageProps {
  src: string;
  alt: string;
  category?: AssetCategory | string;
  framing?: FramingMode;
  faceFocus?: FocalPoint | null;
  attireFocus?: FocalPoint | null;
  className?: string;
  loading?: 'eager' | 'lazy';
}

export function AssetImage({
  src,
  alt,
  category,
  framing = 'auto',
  faceFocus,
  attireFocus,
  className = '',
  loading = 'lazy',
}: AssetImageProps) {
  const [failed, setFailed] = useState(false);
  const [imgSize, setImgSize] = useState<FramingDimensions | null>(null);
  const [boxSize, setBoxSize] = useState<FramingDimensions | null>(null);
  const wrapRef = useRef<HTMLSpanElement>(null);

  const resolvedMode = resolveFramingMode(category, framing);
  const isCenteredCrop =
    resolvedMode === 'character' ||
    resolvedMode === 'character-card' ||
    resolvedMode === 'attire';

  useEffect(() => {
    setFailed(false);
    setImgSize(null);
  }, [src]);

  useEffect(() => {
    if (!isCenteredCrop) return;
    const el = wrapRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setBoxSize({ w: rect.width, h: rect.height });
      }
    };
    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(measure);
      obs.observe(el);
      return () => obs.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [isCenteredCrop, src]);

  if (!src || failed) {
    return (
      <div
        className={`flex h-full w-full flex-col items-center justify-center bg-[#171c1e] p-3 text-center ${className}`}
      >
        <span className="text-xl text-[#929b9f]">✧</span>
        <span className="mt-1 line-clamp-2 text-[10px] text-[#929b9f]">{alt || 'Unavailable'}</span>
      </div>
    );
  }

  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      setImgSize({ w: img.naturalWidth, h: img.naturalHeight });
    }
  };

  if (isCenteredCrop) {
    return (
      <span
        ref={wrapRef}
        className={`relative block h-full w-full overflow-hidden ${className}`}
      >
        <img
          src={src}
          alt={alt}
          loading={loading}
          draggable={false}
          referrerPolicy="no-referrer"
          onLoad={handleLoad}
          onError={() => setFailed(true)}
          style={resolveFramingStyle(
            category,
            framing,
            faceFocus,
            attireFocus,
            imgSize,
            boxSize
          )}
          className={resolveFramingClass(category, framing)}
        />
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onLoad={handleLoad}
      onError={() => setFailed(true)}
      style={resolveFramingStyle(category, framing, faceFocus, attireFocus, imgSize, boxSize)}
      className={`${resolveFramingClass(category, framing)} ${className}`}
    />
  );
}
