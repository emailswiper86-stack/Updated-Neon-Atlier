/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { AtelierProvider, useAtelierStore } from './store/useAtelierStore';
import { FoundryStudio } from './components/studio/FoundryStudio';
import { DesktopVelvet } from './components/browse/DesktopVelvet';
import { MobileVelvet } from './components/browse/MobileVelvet';

function AtelierShell() {
  const { state, isLoading, toastMessage } = useAtelierStore();
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [manualDesktopOverride, setManualDesktopOverride] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobileViewport(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const activeExperience = state.preferences.activeExperience;
  const prevExperienceRef = useRef(activeExperience);

  useEffect(() => {
    const prev = prevExperienceRef.current;
    prevExperienceRef.current = activeExperience;
    if (activeExperience === 'mobile' || activeExperience === 'studio') {
      setManualDesktopOverride(false);
    } else if (prev === 'mobile' && activeExperience === 'browse') {
      setManualDesktopOverride(true);
    }
  }, [activeExperience]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#17191b] text-[#e7e9e8]">
        <div className="text-center">
          <div className="mx-auto mb-3 h-7 w-7 animate-spin rounded-full border-2 border-[#d47745] border-t-transparent" />
          <div className="font-mono-tabular text-xs tracking-widest text-[#929b9f]">
            LOADING NEON ATELIER PRO…
          </div>
        </div>
      </div>
    );
  }

  const showMobile =
    activeExperience === 'mobile' ||
    (activeExperience === 'browse' && isMobileViewport && !manualDesktopOverride);

  return (
    <>
      {activeExperience === 'studio' ? (
        <FoundryStudio />
      ) : showMobile ? (
        <MobileVelvet />
      ) : (
        <DesktopVelvet />
      )}

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none fixed left-1/2 z-[120] -translate-x-1/2 whitespace-nowrap rounded-full border px-4 py-2 text-xs font-medium shadow-2xl transition-all ${
            activeExperience === 'studio'
              ? 'bottom-5 border-[#3a4145] bg-[#202527] text-[#e7e9e8]'
              : showMobile
              ? 'bottom-[calc(84px+env(safe-area-inset-bottom))] border-[#795062] bg-[#392330] text-[#f5e8e8]'
              : 'bottom-6 border-[#795062] bg-[#392330] text-[#f5e8e8]'
          }`}
        >
          {toastMessage}
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <AtelierProvider>
      <AtelierShell />
    </AtelierProvider>
  );
}
