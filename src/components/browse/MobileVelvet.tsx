import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Compass,
  Heart,
  Layers,
  Maximize2,
  Monitor,
  Pause,
  Play,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { ArtworkAsset } from '../../types';
import { useAtelierStore } from '../../store/useAtelierStore';
import { sortArtworksByPresetPriority } from '../../utils/framing';
import { AssetImage } from '../shared/AssetImage';
import { FullscreenLightbox } from '../shared/FullscreenLightbox';

function MobileCharacterMonogram({
  name,
  subtitle,
  compact = false,
}: {
  name: string;
  subtitle?: string;
  compact?: boolean;
}) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || '✦';
  if (compact) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_50%_30%,#562c42,#1c1118)] font-serif-display text-[11px] font-semibold text-[#f4e9e7]">
        {initials}
      </div>
    );
  }
  return (
    <div className="flex h-full w-full flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_28%,#4c263a_0%,#1c1118_78%)] p-3 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#d58b9c]/45 bg-[#2a1824] font-serif-display text-xl text-[#f4e9e7]">
        {initials}
      </div>
      <div className="mt-2 font-serif-display text-sm font-medium text-[#f4e9e7]">{name}</div>
      {subtitle && (
        <div className="mt-0.5 line-clamp-1 font-mono-tabular text-[8px] uppercase tracking-[0.12em] text-[#c4adb7]">
          {subtitle}
        </div>
      )}
    </div>
  );
}

type MobileScreen = 'discover' | 'worlds' | 'franchise' | 'character' | 'favorites';

interface MobileFilterState {
  category: 'All' | 'Poses' | 'Portraits';
  level: 'All' | 'Show' | 'Hide';
  priority: 'All' | 'Portrait' | 'Action';
}

const DEFAULT_FILTERS: MobileFilterState = {
  category: 'All',
  level: 'All',
  priority: 'All',
};

export function MobileVelvet() {
  const {
    state,
    setExperience,
    getFranchise,
    getCharacter,
    getPreset,
    getArtworkLevel,
    getCharacterCoverUrl,
    getCharacterCoverAsset,
    isLevelVisible,
    toggleFavorite,
    applyBrowseLevelPreset,
    triggerQuickGen,
    updatePreferences,
    showToast,
  } = useAtelierStore();

  const [screen, setScreen] = useState<MobileScreen>('discover');
  const [selectedFranchiseId, setSelectedFranchiseId] = useState<string>(
    state.franchises[0]?.id || ''
  );
  const [selectedCharacterId, setSelectedCharacterId] = useState<string>(
    state.characters[0]?.id || ''
  );

  // Search states
  const [characterSearch, setCharacterSearch] = useState('');
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');
  const characterSearchRef = useRef<HTMLInputElement>(null);

  // Staged Filter Drawer State (Confirmed Decision 4)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [appliedFilters, setAppliedFilters] = useState<MobileFilterState>(DEFAULT_FILTERS);
  const [stagedFilters, setStagedFilters] = useState<MobileFilterState>(DEFAULT_FILTERS);

  // Full-Screen Touch Swipe Viewer + Lightbox
  const [viewerState, setViewerState] = useState<{
    items: ArtworkAsset[];
    index: number;
  } | null>(null);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [galleryModeActive, setGalleryModeActive] = useState(false);
  const touchOriginRef = useRef<{ x: number; y: number } | null>(null);

  const activeFranchise = useMemo(
    () =>
      state.franchises.find((f) => f.id === selectedFranchiseId) ||
      state.franchises[0] ||
      null,
    [selectedFranchiseId, state.franchises]
  );

  const activeCharacter = useMemo(
    () =>
      state.characters.find((c) => c.id === selectedCharacterId) ||
      state.characters[0] ||
      null,
    [selectedCharacterId, state.characters]
  );

  const selectRandomCharacter = () => {
    if (state.characters.length === 0) return;
    if (state.characters.length === 1) {
      setSelectedCharacterId(state.characters[0].id);
      return;
    }
    const candidates = state.characters.filter((c) => c.id !== activeCharacter?.id);
    const pick = candidates[Math.floor(Math.random() * candidates.length)] || state.characters[0];
    setSelectedCharacterId(pick.id);
    setSelectedFranchiseId(pick.franchiseId);
  };

  useEffect(() => {
    if (
      !galleryModeActive ||
      state.characters.length <= 1 ||
      viewerState ||
      drawerOpen ||
      globalSearchOpen ||
      fullscreenOpen
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setSelectedCharacterId((prevId) => {
        const idx = state.characters.findIndex((c) => c.id === prevId);
        const nextIdx = idx >= 0 ? (idx + 1) % state.characters.length : 0;
        const nextChar = state.characters[nextIdx];
        if (nextChar) setSelectedFranchiseId(nextChar.franchiseId);
        return nextChar?.id || prevId;
      });
    }, 4500);
    return () => window.clearInterval(timer);
  }, [
    drawerOpen,
    fullscreenOpen,
    galleryModeActive,
    globalSearchOpen,
    state.characters,
    viewerState,
  ]);

  const featuredShowcaseArtwork = useMemo(() => {
    const firstArt =
      state.artworks.find((a) => a.category !== 'Full Preset' && a.imageUrl) || null;
    return firstArt;
  }, [state.artworks]);

  const franchiseCharacters = useMemo(() => {
    if (!activeFranchise) return [];
    return state.characters.filter((c) => c.franchiseId === activeFranchise.id);
  }, [activeFranchise, state.characters]);

  // Character Gallery filtered & priority-sorted artworks
  const characterGalleryArtworks = useMemo(() => {
    if (!activeCharacter) return [];
    const q = characterSearch.trim().toLowerCase();

    const list = state.artworks.filter((art) => {
      if (art.category === 'Full Preset') return false;
      if (art.characterId !== activeCharacter.id) return false;

      const preset = getPreset(art.matchedPresetId);
      const presetTitle = preset?.title || '';
      const level = getArtworkLevel(art);

      if (!isLevelVisible(level)) {
        return false;
      }

      if (appliedFilters.category === 'Poses') {
        const isPose =
          art.category === 'Poses' ||
          ['Standing', 'Standing 1', 'Standing 2', 'Sitting', 'Fighting'].includes(presetTitle);
        if (!isPose) return false;
      } else if (appliedFilters.category === 'Portraits') {
        const isPortrait = ['Portrait', 'Close-up'].includes(presetTitle);
        if (!isPortrait) return false;
      }

      if (q) {
        const searchable = `${art.fileName} ${presetTitle} ${art.tags.join(' ')}`.toLowerCase();
        if (!searchable.includes(q)) return false;
      }

      return true;
    });

    if (appliedFilters.priority === 'Portrait') {
      list.sort((a, b) => {
        const prA = getPreset(a.matchedPresetId);
        const prB = getPreset(b.matchedPresetId);
        const pA = prA?.title || '';
        const pB = prB?.title || '';
        const isPortA = ['Portrait', 'Close-up'].includes(pA) ? 1 : 0;
        const isPortB = ['Portrait', 'Close-up'].includes(pB) ? 1 : 0;
        if (isPortB !== isPortA) return isPortB - isPortA;
        if (state.preferences.presetPriorityEnabled) {
          const rA = prA?.priorityRank ?? 9999;
          const rB = prB?.priorityRank ?? 9999;
          if (rA !== rB) return rA - rB;
        }
        return a.fileName.localeCompare(b.fileName);
      });
      return list;
    }

    if (appliedFilters.priority === 'Action') {
      list.sort((a, b) => {
        const prA = getPreset(a.matchedPresetId);
        const prB = getPreset(b.matchedPresetId);
        const pA = prA?.title || '';
        const pB = prB?.title || '';
        const isActA = pA === 'Fighting' ? 2 : ['Standing', 'Standing 1'].includes(pA) ? 1 : 0;
        const isActB = pB === 'Fighting' ? 2 : ['Standing', 'Standing 1'].includes(pB) ? 1 : 0;
        if (isActB !== isActA) return isActB - isActA;
        if (state.preferences.presetPriorityEnabled) {
          const rA = prA?.priorityRank ?? 9999;
          const rB = prB?.priorityRank ?? 9999;
          if (rA !== rB) return rA - rB;
        }
        return a.fileName.localeCompare(b.fileName);
      });
      return list;
    }

    return sortArtworksByPresetPriority(
      list,
      state.presets,
      state.preferences.presetPriorityEnabled
    );
  }, [
    activeCharacter,
    appliedFilters,
    characterSearch,
    getArtworkLevel,
    getPreset,
    isLevelVisible,
    state.artworks,
    state.presets,
    state.preferences.presetPriorityEnabled,
  ]);

  const favoriteArtworks = useMemo(
    () => state.artworks.filter((a) => state.favorites.includes(a.id)),
    [state.artworks, state.favorites]
  );

  // Global search results across Worlds, Characters, and Artworks
  const globalSearchResults = useMemo(() => {
    const q = globalSearchQuery.trim().toLowerCase();
    if (!q) return { franchises: [], characters: [], artworks: [] };

    return {
      franchises: state.franchises.filter((f) =>
        `${f.name} ${f.kind}`.toLowerCase().includes(q)
      ),
      characters: state.characters.filter((c) => {
        const fran = getFranchise(c.franchiseId);
        return `${c.name} ${fran?.name || ''}`.toLowerCase().includes(q);
      }),
      artworks: state.artworks
        .filter((a) => {
          if (a.category === 'Full Preset') return false;
          const ch = getCharacter(a.characterId);
          const pr = getPreset(a.matchedPresetId);
          return `${a.fileName} ${ch?.name || ''} ${pr?.title || ''}`.toLowerCase().includes(q);
        })
        .slice(0, 12),
    };
  }, [getCharacter, getFranchise, getPreset, globalSearchQuery, state.artworks, state.characters, state.franchises]);

  const activeFilterChips = useMemo(() => {
    const chips: string[] = [];
    if (appliedFilters.category !== 'All') chips.push(appliedFilters.category);
    if (appliedFilters.level !== 'All') chips.push(`Levels ${appliedFilters.level.toLowerCase()}`);
    if (appliedFilters.priority !== 'All') chips.push(`${appliedFilters.priority} priority`);
    return chips;
  }, [appliedFilters]);

  // Body scroll lock & keyboard listeners for Viewer + Drawer
  useEffect(() => {
    if (!viewerState && !drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (viewerState) setViewerState(null);
        else if (drawerOpen) setDrawerOpen(false);
      } else if (viewerState && viewerState.items.length > 1) {
        if (e.key === 'ArrowRight') {
          setViewerState((prev) =>
            prev ? { ...prev, index: (prev.index + 1) % prev.items.length } : null
          );
        } else if (e.key === 'ArrowLeft') {
          setViewerState((prev) =>
            prev
              ? { ...prev, index: (prev.index - 1 + prev.items.length) % prev.items.length }
              : null
          );
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [drawerOpen, viewerState]);

  const openFranchise = (franchiseId: string) => {
    setSelectedFranchiseId(franchiseId);
    setScreen('franchise');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openCharacter = (characterId: string) => {
    const ch = getCharacter(characterId);
    if (ch) setSelectedFranchiseId(ch.franchiseId);
    setSelectedCharacterId(characterId);
    setCharacterSearch('');
    setScreen('character');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openFilterDrawer = () => {
    setStagedFilters(appliedFilters);
    setDrawerOpen(true);
  };

  const applyFilterDrawer = () => {
    setAppliedFilters(stagedFilters);
    setDrawerOpen(false);
    showToast('Gallery filters applied');
  };

  const resetStagedFilters = () => {
    setStagedFilters(DEFAULT_FILTERS);
  };

  const handleHeaderSearchClick = () => {
    if (screen === 'character') {
      setGlobalSearchOpen(false);
      characterSearchRef.current?.focus();
      characterSearchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setGlobalSearchOpen((prev) => !prev);
  };

  const headerContextLabel =
    screen === 'discover'
      ? 'DISCOVER'
      : screen === 'worlds'
      ? 'WORLDS'
      : screen === 'franchise'
      ? 'WORLD'
      : screen === 'character'
      ? 'GALLERY'
      : 'SAVED';

  const currentViewerArt = viewerState ? viewerState.items[viewerState.index] || null : null;

  const shouldShowLevelBadge =
    appliedFilters.level === 'Show' ||
    (appliedFilters.level === 'All' && state.preferences.showLevelBadges);

  const renderArtworkCard = (art: ArtworkAsset, index: number, list: ArtworkAsset[]) => {
    const ch = getCharacter(art.characterId);
    const pr = getPreset(art.matchedPresetId);
    const isFav = state.favorites.includes(art.id);
    const level = getArtworkLevel(art);

    return (
      <div
        key={art.id}
        role="button"
        tabIndex={0}
        onClick={() => setViewerState({ items: list, index })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setViewerState({ items: list, index });
          }
        }}
        className="group min-w-0 cursor-pointer text-left focus:outline-none"
      >
        <div className="relative h-[clamp(180px,54vw,300px)] overflow-hidden rounded-xl border border-[#684353] bg-[#170e14]">
          <AssetImage
            src={art.imageUrl}
            alt={`${ch?.name || 'Artwork'} — ${art.fileName}`}
            framing="contain"
            loading={index < 4 ? 'eager' : 'lazy'}
            className="h-full w-full transition-transform duration-300 group-hover:scale-[1.02]"
          />
          <span className="font-mono-tabular absolute left-2 top-2 rounded bg-[#170e14]/80 px-1.5 py-0.5 text-[9px] text-white backdrop-blur-sm">
            {String(index + 1).padStart(2, '0')}
          </span>
          {shouldShowLevelBadge && level !== null && (
            <span className="font-mono-tabular absolute right-2 top-2 rounded border border-[#e6c9a0]/35 bg-[#170e14]/85 px-1.5 py-0.5 text-[9px] text-[#e6c9a0]">
              LVL {String(level).padStart(2, '0')}
            </span>
          )}
        </div>
        <div className="flex items-start justify-between gap-2 px-0.5 py-2">
          <div className="min-w-0">
            <div className="truncate text-xs font-medium text-[#f4e9e7]">{art.fileName}</div>
            <div className="mt-0.5 truncate text-[10px] text-[#b69da7]">
              {pr?.title || art.category} · {ch?.name || 'Unassigned'}
            </div>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleFavorite(art.id);
            }}
            aria-label={isFav ? 'Remove from favorites' : 'Save to favorites'}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${
              isFav
                ? 'border-[#d58b9c] bg-[#8d4962] text-white'
                : 'border-[#765064] bg-[#281923] text-[#f3d9df]'
            }`}
          >
            <Heart className={`h-4 w-4 ${isFav ? 'fill-current' : ''}`} />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      data-na-theme="velvet"
      className="na-ui min-h-screen bg-[#171116] text-[#f4ece8]"
      style={{
        backgroundImage:
          'radial-gradient(ellipse at 80% -10%, rgba(72, 36, 53, 0.72) 0%, transparent 38%)',
        paddingBottom: 'calc(78px + env(safe-area-inset-bottom))',
      }}
    >
      {/* Sticky Velvet Mobile Header */}
      <header className="sticky top-0 z-20 flex h-16 items-center gap-2.5 border-b border-[#49303d] bg-[#1b1218]/92 px-4 backdrop-blur-md">
        <button
          type="button"
          onClick={() => setScreen('discover')}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          aria-label="Go to Discover home"
        >
          <span className="na-brand-mark" aria-hidden="true" />
        </button>
        <div className="min-w-0">
          <div className="truncate text-[11px] font-bold tracking-[0.15em]">
            NEON ATELIER <span className="text-[#d47791]">PRO</span>
          </div>
          <div className="font-mono-tabular mt-0.5 truncate text-[9px] tracking-[0.16em] text-[#c4adb7]">
            VELVET GALLERY
          </div>
        </div>

        <span className="font-mono-tabular ml-auto hidden text-[9px] tracking-[0.12em] text-[#b99eaa] xs:inline sm:inline">
          {headerContextLabel}
        </span>

        {/* Switch back to Desktop Browse or Foundry Studio */}
        <div className="ml-auto flex items-center gap-1.5 sm:ml-2">
          <button
            type="button"
            onClick={() => setExperience('browse')}
            title="Switch to Desktop Velvet Browse"
            className="flex h-10 items-center gap-1 rounded-full border border-[#49303d] bg-[#281923] px-2.5 text-[10px] text-[#e6c9a0] transition-colors hover:border-[#d58b9c]"
          >
            <Monitor className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Desktop</span>
          </button>
          <button
            type="button"
            onClick={() => setExperience('studio')}
            title="Switch to Foundry Studio"
            className="flex h-10 items-center gap-1 rounded-full border border-[#49303d] bg-[#281923] px-2.5 text-[10px] text-[#f4e9e7] transition-colors hover:border-[#d58b9c]"
          >
            <Wrench className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Studio</span>
          </button>
          <button
            type="button"
            onClick={handleHeaderSearchClick}
            aria-label="Search artwork"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#49303d] bg-[#281923] text-[#e6c9a0]"
          >
            <Search className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Global Quick Search Panel */}
      {globalSearchOpen && screen !== 'character' && (
        <div className="sticky top-16 z-10 border-b border-[#49303d] bg-[#1f131b]/98 px-4 py-3 backdrop-blur-md">
          <div className="mx-auto max-w-[850px]">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#b69da7]" />
                <input
                  type="search"
                  autoFocus
                  value={globalSearchQuery}
                  onChange={(e) => setGlobalSearchQuery(e.target.value)}
                  placeholder="Search worlds, characters, or artwork…"
                  className="w-full rounded-full border border-[#604050] bg-[#160e13] py-2.5 pl-10 pr-4 text-xs text-white placeholder-[#937985] focus:border-[#e6c9a0] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setGlobalSearchOpen(false);
                  setGlobalSearchQuery('');
                }}
                aria-label="Close global search"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#604050] bg-[#281923] text-[#f4e9e7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {globalSearchQuery.trim() && (
              <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                {globalSearchResults.franchises.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setGlobalSearchOpen(false);
                      openFranchise(f.id);
                    }}
                    className="flex w-full items-center justify-between rounded-xl border border-[#49303d] bg-[#261923] px-3 py-2.5 text-left"
                  >
                    <div>
                      <div className="text-xs font-medium text-[#f4e9e7]">{f.name}</div>
                      <div className="font-mono-tabular text-[9px] text-[#e6c9a0]">WORLD</div>
                    </div>
                    <span className="text-xs text-[#b69da7]">↗</span>
                  </button>
                ))}
                {globalSearchResults.characters.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setGlobalSearchOpen(false);
                      openCharacter(c.id);
                    }}
                    className="flex w-full items-center gap-3 rounded-xl border border-[#49303d] bg-[#261923] px-3 py-2 text-left"
                  >
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[#160e13]">
                      {getCharacterCoverUrl(c.id) ? (
                        <AssetImage
                          src={getCharacterCoverUrl(c.id)}
                          alt={c.name}
                          framing="character-card"
                          faceFocus={getCharacterCoverAsset(c.id)?.faceFocus}
                          className="h-full w-full"
                        />
                      ) : (
                        <MobileCharacterMonogram name={c.name} compact />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-[#f4e9e7]">{c.name}</div>
                      <div className="font-mono-tabular text-[9px] text-[#b69da7]">
                        {getFranchise(c.franchiseId)?.name || 'Character'}
                      </div>
                    </div>
                  </button>
                ))}
                {globalSearchResults.artworks.map((art, i, arr) => (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => {
                      setGlobalSearchOpen(false);
                      setViewerState({ items: arr, index: i });
                    }}
                    className="flex w-full items-center gap-3 rounded-xl border border-[#49303d] bg-[#261923] px-3 py-2 text-left"
                  >
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[#160e13]">
                      <AssetImage
                        src={art.imageUrl}
                        alt={art.fileName}
                        framing="contain"
                        className="h-full w-full"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-[#f4e9e7]">
                        {art.fileName}
                      </div>
                      <div className="font-mono-tabular text-[9px] text-[#b69da7]">
                        {getCharacter(art.characterId)?.name || 'Artwork'} ·{' '}
                        {getPreset(art.matchedPresetId)?.title || art.category}
                      </div>
                    </div>
                  </button>
                ))}
                {!globalSearchResults.franchises.length &&
                  !globalSearchResults.characters.length &&
                  !globalSearchResults.artworks.length && (
                    <div className="rounded-xl border border-dashed border-[#49303d] px-3 py-4 text-center text-xs text-[#b69da7]">
                      No matching worlds, characters, or artwork.
                    </div>
                  )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main className="mx-auto max-w-[850px] px-4 pb-8">
        {/* SCREEN 1: DISCOVER */}
        {screen === 'discover' && (
          <section className="animate-[fadeIn_0.25s_ease]">
            <div className="pb-5 pt-7">
              <div className="font-mono-tabular text-[9px] uppercase tracking-[0.2em] text-[#e6c9a0]">
                THE ART OF DISCOVERY
              </div>
              <h1 className="font-serif-display text-balance mb-2.5 mt-2.5 text-[clamp(34px,9vw,52px)] font-medium leading-[1.04] tracking-[-0.025em]">
                Where imagination
                <br />
                becomes <em className="text-[#d58b9c]">art.</em>
              </h1>
              <p className="mb-6 text-xs leading-relaxed text-[#b69da7]">
                A curated world of character artwork. Follow each universe into the galleries
                within.
              </p>

              {/* Featured World Hero Card */}
              <button
                type="button"
                onClick={() => {
                  if (activeFranchise) openFranchise(activeFranchise.id);
                  else setScreen('worlds');
                }}
                className="relative flex h-[230px] w-full items-end overflow-hidden rounded-2xl border border-[#694253] p-5 text-left sm:h-[270px]"
                style={{
                  background: 'linear-gradient(135deg, #311a28, #81465c 55%, #d28b98)',
                }}
              >
                {featuredShowcaseArtwork?.imageUrl && (
                  <img
                    src={featuredShowcaseArtwork.imageUrl}
                    alt=""
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35 mix-blend-luminosity"
                  />
                )}
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'radial-gradient(ellipse at 72% 28%, rgba(240,201,189,0.42), transparent 38%), linear-gradient(90deg, rgba(22,14,19,0.72), transparent)',
                  }}
                />
                <div className="relative z-10">
                  <div className="font-mono-tabular text-[9px] tracking-[0.16em] text-[#f0d6d8]">
                    FEATURED WORLD · NEON ATELIER
                  </div>
                  <strong className="font-serif-display mt-1 block text-3xl font-medium text-white">
                    Worlds to wander.
                  </strong>
                </div>
              </button>
            </div>

            {/* Explore the Library: Franchises */}
            <div className="mb-3.5 mt-6 flex items-end justify-between gap-2">
              <div>
                <div className="font-mono-tabular text-[9px] uppercase tracking-[0.2em] text-[#e6c9a0]">
                  EXPLORE THE LIBRARY
                </div>
                <h2 className="font-serif-display mt-1 text-[26px] font-medium">
                  Choose a universe
                </h2>
              </div>
              <small className="font-mono-tabular text-[9px] tracking-[0.1em] text-[#b69da7]">
                {String(state.franchises.length).padStart(2, '0')} WORLDS
              </small>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {state.franchises.map((f) => {
                const chars = state.characters.filter((c) => c.franchiseId === f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => openFranchise(f.id)}
                    className="relative min-h-[112px] w-full overflow-hidden rounded-xl border border-[#684353] p-4 text-left transition-transform active:scale-[0.99]"
                    style={{
                      background: 'linear-gradient(110deg, #392231, #21151d 72%)',
                    }}
                  >
                    <span className="font-mono-tabular absolute right-4 top-4 text-base text-[#e6c9a0]">
                      ↗
                    </span>
                    <b className="font-serif-display block pr-6 text-2xl font-medium text-[#f4e9e7]">
                      {f.name}
                    </b>
                    <small className="mt-1.5 block text-xs leading-relaxed text-[#c4a7b3]">
                      {f.kind} · {f.description}
                    </small>
                    <span className="font-mono-tabular mt-3 block text-[9px] tracking-[0.13em] text-[#e6c9a0]">
                      {String(chars.length).padStart(2, '0')} CHARACTERS
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Spotlight Character + Quick Controls */}
            {activeCharacter && (
              <div
                key={activeCharacter.id}
                className="na-character-swap mt-6 overflow-hidden rounded-2xl border border-[#684353] bg-[linear-gradient(125deg,#2a1824,#1a1017)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                  <span className="font-mono-tabular text-[9px] uppercase tracking-[0.18em] text-[#e6c9a0]">
                    CHARACTER SPOTLIGHT
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label="Mobile level preset"
                      value={
                        state.preferences.browseLevelPreset !== null &&
                        state.preferences.browseLevelPreset !== undefined
                          ? String(state.preferences.browseLevelPreset)
                          : ''
                      }
                      onChange={(e) => {
                        const val = e.target.value ? Number(e.target.value) : null;
                        applyBrowseLevelPreset(val);
                      }}
                      className="na-select min-h-[36px] rounded-full border border-[#62404e] bg-[#21151d] px-2.5 text-[11px] text-[#f4e9e7]"
                    >
                      <option value="">All Levels</option>
                      {Array.from({ length: 20 }, (_, i) => i + 1).map((lvl) => (
                        <option key={lvl} value={String(lvl)}>
                          Lvl {String(lvl).padStart(2, '0')}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={selectRandomCharacter}
                      disabled={state.characters.length <= 1}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[#62404e] bg-[#281923] px-3 text-[11px] text-[#f4e9e7] disabled:opacity-40"
                    >
                      <Shuffle className="h-3 w-3 text-[#e6c9a0]" />
                      Random
                    </button>
                    <button
                      type="button"
                      onClick={() => setGalleryModeActive((p) => !p)}
                      disabled={state.characters.length <= 1}
                      aria-pressed={galleryModeActive}
                      className={`inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 text-[11px] ${
                        galleryModeActive
                          ? 'border-[#d58b9c] bg-[#74384e] text-white'
                          : 'border-[#62404e] bg-[#281923] text-[#f4e9e7]'
                      }`}
                    >
                      {galleryModeActive ? (
                        <Pause className="h-3 w-3" />
                      ) : (
                        <Play className="h-3 w-3 text-[#e6c9a0]" />
                      )}
                      {galleryModeActive ? 'Gallery On' : 'Gallery'}
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openCharacter(activeCharacter.id)}
                  className="grid w-full grid-cols-[88px_1fr] items-center gap-3.5 text-left"
                >
                  <div className="aspect-[3/4] w-[88px] overflow-hidden rounded-xl bg-[#281923]">
                    {getCharacterCoverUrl(activeCharacter.id) ? (
                      <AssetImage
                        src={getCharacterCoverUrl(activeCharacter.id)}
                        alt={activeCharacter.name}
                        framing="character-card"
                        faceFocus={getCharacterCoverAsset(activeCharacter.id)?.faceFocus}
                        className="h-full w-full"
                      />
                    ) : (
                      <MobileCharacterMonogram name={activeCharacter.name} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-mono-tabular text-[9px] uppercase tracking-[0.14em] text-[#e6c9a0]">
                      {getFranchise(activeCharacter.franchiseId)?.name || ''}
                    </div>
                    <div className="font-serif-display truncate text-2xl font-medium text-[#f4e9e7]">
                      {activeCharacter.name}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-[#c3aab4]">
                      {activeCharacter.description || activeCharacter.subtitle}
                    </p>
                  </div>
                </button>
              </div>
            )}

            {/* Character Strip */}
            <div className="mb-3.5 mt-7 flex items-end justify-between gap-2">
              <div>
                <div className="font-mono-tabular text-[9px] uppercase tracking-[0.2em] text-[#e6c9a0]">
                  FEATURED ROSTER
                </div>
                <h2 className="font-serif-display mt-1 text-[26px] font-medium">
                  Characters
                </h2>
              </div>
              <small className="font-mono-tabular text-[9px] tracking-[0.1em] text-[#b69da7]">
                {String(state.characters.length).padStart(2, '0')} STUDIES
              </small>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {state.characters.map((ch) => {
                const coverUrl = getCharacterCoverUrl(ch.id);
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => openCharacter(ch.id)}
                    className="min-w-0 overflow-hidden rounded-xl border border-[#543847] bg-[#261923] text-left transition-transform active:scale-[0.98]"
                  >
                    <div className="aspect-[3/4] w-full bg-[#281923]">
                      {coverUrl ? (
                        <AssetImage
                          src={coverUrl}
                          alt={`${ch.name} portrait`}
                          framing="character-card"
                          faceFocus={getCharacterCoverAsset(ch.id)?.faceFocus}
                          className="h-full w-full"
                        />
                      ) : (
                        <MobileCharacterMonogram
                          name={ch.name}
                          subtitle={getFranchise(ch.franchiseId)?.name}
                        />
                      )}
                    </div>
                    <div className="p-3">
                      <b className="font-serif-display block truncate text-lg font-medium text-[#f4e9e7]">
                        {ch.name}
                      </b>
                      <small className="mt-1 block truncate text-[10px] text-[#b69da7]">
                        {getFranchise(ch.franchiseId)?.name || ''} · {ch.subtitle}
                      </small>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* SCREEN 2: DEDICATED WORLDS DIRECTORY (Confirmed Decision 4) */}
        {screen === 'worlds' && (
          <section className="animate-[fadeIn_0.25s_ease]">
            <div className="pb-4 pt-7">
              <div className="font-mono-tabular text-[9px] uppercase tracking-[0.2em] text-[#e6c9a0]">
                THE WORLDS DIRECTORY
              </div>
              <h1 className="font-serif-display text-balance mb-2.5 mt-2.5 text-[clamp(34px,9vw,48px)] font-medium leading-[1.04]">
                Every <em className="text-[#d58b9c]">universe</em> within.
              </h1>
              <p className="mb-5 text-xs leading-relaxed text-[#b69da7]">
                Select any franchise world to inspect its characters, poses, and saved galleries.
              </p>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              {state.franchises.map((f) => {
                const chars = state.characters.filter((c) => c.franchiseId === f.id);
                const artCount = state.artworks.filter(
                  (a) => a.franchiseId === f.id && a.category !== 'Full Preset'
                ).length;

                return (
                  <div
                    key={f.id}
                    className="overflow-hidden rounded-2xl border border-[#684353] bg-[#21151d]"
                  >
                    <button
                      type="button"
                      onClick={() => openFranchise(f.id)}
                      className="relative block w-full p-5 text-left"
                      style={{
                        background: 'linear-gradient(120deg, #392231, #21151d 80%)',
                      }}
                    >
                      <span className="font-mono-tabular absolute right-4 top-4 text-base text-[#e6c9a0]">
                        ↗
                      </span>
                      <div className="font-mono-tabular text-[9px] tracking-[0.16em] text-[#e6c9a0]">
                        {f.kind.toUpperCase()}
                      </div>
                      <h2 className="font-serif-display mt-1 text-2xl font-medium text-[#f4e9e7]">
                        {f.name}
                      </h2>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#c4a7b3]">
                        {f.description}
                      </p>
                      <div className="font-mono-tabular mt-3 flex items-center gap-3 text-[10px] text-[#e6c9a0]">
                        <span>{String(chars.length).padStart(2, '0')} CHARACTERS</span>
                        <span className="text-[#684353]">•</span>
                        <span>{String(artCount).padStart(2, '0')} ARTWORKS</span>
                      </div>
                    </button>

                    {chars.length > 0 && (
                      <div className="flex flex-wrap gap-2 border-t border-[#49303d] px-4 py-3">
                        {chars.map((ch) => {
                          const coverUrl = getCharacterCoverUrl(ch.id);
                          return (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => openCharacter(ch.id)}
                              className="flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border border-[#543847] bg-[#2a1b25] py-1 pl-1.5 pr-3 text-left transition-colors hover:border-[#d58b9c]"
                            >
                              <div className="h-7 w-7 overflow-hidden rounded-full bg-[#160e13]">
                                {coverUrl ? (
                                  <AssetImage
                                    src={coverUrl}
                                    alt={ch.name}
                                    framing="character-card"
                                    faceFocus={getCharacterCoverAsset(ch.id)?.faceFocus}
                                    className="h-full w-full"
                                  />
                                ) : (
                                  <MobileCharacterMonogram name={ch.name} compact />
                                )}
                              </div>
                              <span className="text-xs text-[#f4e9e7]">{ch.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* SCREEN 3: FRANCHISE -> CHARACTER INDEX */}
        {screen === 'franchise' && activeFranchise && (
          <section className="animate-[fadeIn_0.25s_ease]">
            <div className="font-mono-tabular my-4 flex flex-wrap items-center gap-2 text-[9px] tracking-[0.1em] text-[#b69da7]">
              <button
                type="button"
                onClick={() => setScreen('worlds')}
                className="flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#62404e] bg-[#2a1a24] px-3.5 text-[11px] text-[#e9d6dc]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                All worlds
              </button>
              <span>{activeFranchise.kind.toUpperCase()} / FRANCHISE</span>
            </div>

            <div className="font-mono-tabular text-[9px] uppercase tracking-[0.2em] text-[#e6c9a0]">
              A WORLD WITHIN
            </div>
            <h1 className="font-serif-display mb-2 mt-2 text-[clamp(32px,8vw,46px)] font-medium leading-[1.06]">
              {activeFranchise.name}
            </h1>
            <p className="mb-5 text-xs leading-relaxed text-[#b69da7]">
              {activeFranchise.description}
            </p>

            <div className="mb-3.5 mt-6 flex items-end justify-between gap-2">
              <div>
                <div className="font-mono-tabular text-[9px] uppercase tracking-[0.2em] text-[#e6c9a0]">
                  CHARACTER INDEX
                </div>
                <h2 className="font-serif-display mt-1 text-[26px] font-medium">
                  Meet the characters
                </h2>
              </div>
              <small className="font-mono-tabular text-[9px] tracking-[0.1em] text-[#b69da7]">
                {String(franchiseCharacters.length).padStart(2, '0')} CHARACTERS
              </small>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {franchiseCharacters.map((ch) => {
                const coverUrl = getCharacterCoverUrl(ch.id);
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => openCharacter(ch.id)}
                    className="min-w-0 overflow-hidden rounded-xl border border-[#543847] bg-[#261923] text-left transition-transform active:scale-[0.98]"
                  >
                    <div className="aspect-[3/4] w-full bg-[#281923]">
                      {coverUrl ? (
                        <AssetImage
                          src={coverUrl}
                          alt={`${ch.name} artwork`}
                          framing="character-card"
                          faceFocus={getCharacterCoverAsset(ch.id)?.faceFocus}
                          className="h-full w-full"
                        />
                      ) : (
                        <MobileCharacterMonogram
                          name={ch.name}
                          subtitle={activeFranchise.name}
                        />
                      )}
                    </div>
                    <div className="p-3">
                      <b className="font-serif-display block truncate text-lg font-medium text-[#f4e9e7]">
                        {ch.name}
                      </b>
                      <small className="mt-1 block truncate text-[10px] text-[#b69da7]">
                        {ch.subtitle}
                      </small>
                    </div>
                  </button>
                );
              })}
              {franchiseCharacters.length === 0 && (
                <div className="col-span-full rounded-xl border border-dashed border-[#684353] px-4 py-9 text-center text-xs text-[#b69da7]">
                  No characters have been assigned to this world yet.
                </div>
              )}
            </div>
          </section>
        )}

        {/* SCREEN 4: CHARACTER GALLERY */}
        {screen === 'character' && activeCharacter && (
          <section className="animate-[fadeIn_0.25s_ease]">
            <div className="font-mono-tabular my-4 flex flex-wrap items-center gap-2 text-[9px] tracking-[0.1em] text-[#b69da7]">
              <button
                type="button"
                onClick={() => setScreen('franchise')}
                className="flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#62404e] bg-[#2a1a24] px-3.5 text-[11px] text-[#e9d6dc]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Characters
              </button>
              <span>
                {(getFranchise(activeCharacter.franchiseId)?.name || 'LIBRARY').toUpperCase()} /
                CHARACTER
              </span>
            </div>

            {/* Character Hero */}
            <div
              key={activeCharacter.id}
              className="na-character-swap my-3.5 rounded-2xl border border-[#624052] p-4"
              style={{
                background: 'linear-gradient(120deg, #392231, #21151d)',
              }}
            >
              <div className="grid grid-cols-[104px_1fr] items-center gap-4">
                <div className="h-[130px] w-[104px] overflow-hidden rounded-lg bg-[#321e2a]">
                  {getCharacterCoverUrl(activeCharacter.id) ? (
                    <AssetImage
                      src={getCharacterCoverUrl(activeCharacter.id)}
                      alt={activeCharacter.name}
                      framing="character-card"
                      faceFocus={getCharacterCoverAsset(activeCharacter.id)?.faceFocus}
                      className="h-full w-full"
                    />
                  ) : (
                    <MobileCharacterMonogram name={activeCharacter.name} />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-mono-tabular text-[9px] uppercase tracking-[0.2em] text-[#e6c9a0]">
                    {getFranchise(activeCharacter.franchiseId)?.name || ''}
                  </div>
                  <h1 className="font-serif-display my-1 text-[28px] font-medium leading-tight text-[#f4e9e7]">
                    {activeCharacter.name}
                  </h1>
                  <p className="text-[11px] leading-relaxed text-[#c3aab4]">
                    {activeCharacter.description || activeCharacter.subtitle}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#49303d] pt-3">
                <select
                  aria-label="Mobile character level preset"
                  value={
                    state.preferences.browseLevelPreset !== null &&
                    state.preferences.browseLevelPreset !== undefined
                      ? String(state.preferences.browseLevelPreset)
                      : ''
                  }
                  onChange={(e) => {
                    const val = e.target.value ? Number(e.target.value) : null;
                    applyBrowseLevelPreset(val);
                  }}
                  className="na-select min-h-[36px] rounded-full border border-[#62404e] bg-[#21151d] px-2.5 text-[11px] text-[#f4e9e7]"
                >
                  <option value="">All Levels</option>
                  {Array.from({ length: 20 }, (_, i) => i + 1).map((lvl) => (
                    <option key={lvl} value={String(lvl)}>
                      Lvl {String(lvl).padStart(2, '0')}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={selectRandomCharacter}
                  disabled={state.characters.length <= 1}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[#62404e] bg-[#281923] px-3 text-[11px] text-[#f4e9e7] disabled:opacity-40"
                >
                  <Shuffle className="h-3 w-3 text-[#e6c9a0]" />
                  Random
                </button>
                <button
                  type="button"
                  onClick={() => setGalleryModeActive((p) => !p)}
                  disabled={state.characters.length <= 1}
                  aria-pressed={galleryModeActive}
                  className={`inline-flex min-h-[36px] items-center gap-1 rounded-full border px-3 text-[11px] ${
                    galleryModeActive
                      ? 'border-[#d58b9c] bg-[#74384e] text-white'
                      : 'border-[#62404e] bg-[#281923] text-[#f4e9e7]'
                  }`}
                >
                  {galleryModeActive ? (
                    <Pause className="h-3 w-3" />
                  ) : (
                    <Play className="h-3 w-3 text-[#e6c9a0]" />
                  )}
                  {galleryModeActive ? 'Gallery On' : 'Gallery Mode'}
                </button>
              </div>
            </div>

            <div className="mb-3 mt-5 flex items-end justify-between gap-2">
              <div>
                <div className="font-mono-tabular text-[9px] uppercase tracking-[0.2em] text-[#e6c9a0]">
                  CHARACTER GALLERY
                </div>
                <h2 className="font-serif-display mt-0.5 text-[26px] font-medium">Artwork</h2>
              </div>
              <small className="font-mono-tabular text-[9px] tracking-[0.1em] text-[#b69da7]">
                {String(characterGalleryArtworks.length).padStart(2, '0')} WORKS
              </small>
            </div>

            {/* Gallery Search + Filter Drawer Trigger */}
            <div className="my-3.5 grid grid-cols-[1fr_auto] gap-2.5">
              <input
                ref={characterSearchRef}
                type="search"
                value={characterSearch}
                onChange={(e) => setCharacterSearch(e.target.value)}
                placeholder="Search this character's artwork…"
                autoComplete="off"
                className="min-w-0 w-full rounded-full border border-[#604050] bg-[#21151d] px-4 py-3 text-xs text-white placeholder-[#937985] focus:border-[#e6c9a0] focus:outline-none"
              />
              <button
                type="button"
                onClick={openFilterDrawer}
                className="flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-full border border-[#795062] bg-[#392330] px-4 text-xs text-[#f5e8e8]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#e6c9a0]" />
                <span>Filters</span>
                {activeFilterChips.length > 0 && (
                  <span className="font-mono-tabular text-[10px] text-[#e6c9a0]">
                    · {activeFilterChips.length}
                  </span>
                )}
              </button>
            </div>

            {/* Active Applied Filter Summary */}
            {activeFilterChips.length > 0 && (
              <div className="mb-3.5 flex flex-wrap items-center gap-1.5">
                {activeFilterChips.map((label) => (
                  <span
                    key={label}
                    className="font-mono-tabular rounded-full border border-[#b36c82] bg-[#71394f] px-2.5 py-1 text-[9px] text-white"
                  >
                    {label}
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => setAppliedFilters(DEFAULT_FILTERS)}
                  className="font-mono-tabular px-2 py-1 text-[9px] text-[#e6c9a0] underline"
                >
                  Reset
                </button>
              </div>
            )}

            {/* Artwork Grid */}
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-3.5 sm:grid-cols-3 sm:gap-5">
              {characterGalleryArtworks.map((art, i) =>
                renderArtworkCard(art, i, characterGalleryArtworks)
              )}
              {characterGalleryArtworks.length === 0 && (
                <div className="col-span-full rounded-xl border border-dashed border-[#684353] px-4 py-9 text-center text-xs leading-relaxed text-[#b69da7]">
                  No artwork matches this search or filter combination.
                  <br />
                  Try another term or reset your filters.
                </div>
              )}
            </div>
          </section>
        )}

        {/* SCREEN 5: FAVORITES */}
        {screen === 'favorites' && (
          <section className="animate-[fadeIn_0.25s_ease]">
            <div className="pb-2 pt-7">
              <div className="font-mono-tabular text-[9px] uppercase tracking-[0.2em] text-[#e6c9a0]">
                YOUR PERSONAL EDIT
              </div>
              <h1 className="font-serif-display text-balance mb-2.5 mt-2.5 text-[clamp(34px,9vw,48px)] font-medium leading-[1.04]">
                Your saved <em className="text-[#d58b9c]">world.</em>
              </h1>
              <p className="mb-4 text-xs leading-relaxed text-[#b69da7]">
                Artwork you have kept close, synchronized across Velvet Browse and Foundry Studio.
              </p>
            </div>

            <div className="mb-4 flex items-end justify-between gap-2">
              <h2 className="font-serif-display text-[26px] font-medium">Favorites</h2>
              <small className="font-mono-tabular text-[9px] tracking-[0.1em] text-[#b69da7]">
                {String(favoriteArtworks.length).padStart(2, '0')} SAVED
              </small>
            </div>

            <div className="grid grid-cols-2 gap-x-2.5 gap-y-3.5 sm:grid-cols-3 sm:gap-5">
              {favoriteArtworks.map((art, i) => renderArtworkCard(art, i, favoriteArtworks))}
              {favoriteArtworks.length === 0 && (
                <div className="col-span-full rounded-xl border border-dashed border-[#684353] px-4 py-9 text-center text-xs leading-relaxed text-[#b69da7]">
                  Your favorites will appear here.
                  <br />
                  Tap the heart on any artwork to save it.
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Bottom 3-Tab Sticky Navigation (Discover / Favorites / Worlds) */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-3 border-t border-[#49303d] bg-[#190f15]/95 backdrop-blur-lg md:left-1/2 md:w-[min(520px,100%)] md:-translate-x-1/2 md:rounded-t-2xl md:border md:border-b-0"
        style={{
          minHeight: 'calc(68px + env(safe-area-inset-bottom))',
          paddingBottom: 'calc(8px + env(safe-area-inset-bottom))',
          paddingTop: '6px',
        }}
      >
        <button
          type="button"
          onClick={() => {
            setScreen('discover');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-1 text-[9px] tracking-[0.06em] ${
            screen === 'discover' ? 'text-[#e6c9a0]' : 'text-[#a98d99]'
          }`}
        >
          <Compass className="h-[18px] w-[18px]" />
          <span>DISCOVER</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setScreen('favorites');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-1 text-[9px] tracking-[0.06em] ${
            screen === 'favorites' ? 'text-[#e6c9a0]' : 'text-[#a98d99]'
          }`}
        >
          <Heart
            className={`h-[18px] w-[18px] ${screen === 'favorites' ? 'fill-current' : ''}`}
          />
          <span>FAVORITES</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setScreen('worlds');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-1 text-[9px] tracking-[0.06em] ${
            screen === 'worlds' || screen === 'franchise' || screen === 'character'
              ? 'text-[#e6c9a0]'
              : 'text-[#a98d99]'
          }`}
        >
          <Layers className="h-[18px] w-[18px]" />
          <span>WORLDS</span>
        </button>
      </nav>

      {/* Filter Drawer Scrim */}
      <div
        onClick={() => setDrawerOpen(false)}
        className={`fixed inset-0 z-40 bg-[#080509]/75 transition-opacity duration-250 ${
          drawerOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      {/* Staged Bottom Filter Drawer */}
      <section
        aria-label="Gallery filters"
        aria-hidden={!drawerOpen}
        className={`fixed bottom-0 left-0 right-0 z-50 max-h-[min(82dvh,720px)] overflow-y-auto overscroll-contain rounded-t-2xl border border-[#795062] px-5 pt-3 transition-transform duration-300 ${
          drawerOpen ? 'translate-y-0' : 'translate-y-[105%]'
        }`}
        style={{
          background: 'linear-gradient(160deg, #2a1b25, #1b1118)',
          paddingBottom: 'calc(22px + env(safe-area-inset-bottom))',
        }}
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-[#80566a]" />
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="font-mono-tabular text-[9px] uppercase tracking-[0.2em] text-[#e6c9a0]">
              REFINE THE GALLERY
            </div>
            <h2 className="font-serif-display text-2xl font-medium">Filters</h2>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close filters"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[#765064] bg-[#2a1a24] text-lg text-[#f2e1e6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-t border-[#49303d] py-3.5">
          <div className="font-mono-tabular mb-2.5 text-[9px] tracking-[0.15em] text-[#e6c9a0]">
            CATEGORY
          </div>
          <div className="flex flex-wrap gap-2">
            {(['All', 'Poses', 'Portraits'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setStagedFilters((prev) => ({ ...prev, category: cat }))}
                className={`min-h-[40px] rounded-full border px-3.5 text-xs ${
                  stagedFilters.category === cat
                    ? 'border-[#d58b9c] bg-[#74384e] text-white'
                    : 'border-[#604050] bg-[#21151d] text-[#d8c2cb]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-[#49303d] py-3.5">
          <div className="font-mono-tabular mb-2.5 text-[9px] tracking-[0.15em] text-[#e6c9a0]">
            LEVEL VISIBILITY
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'All', label: 'All levels' },
                { id: 'Show', label: 'Show levels' },
                { id: 'Hide', label: 'Hide levels' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStagedFilters((prev) => ({ ...prev, level: opt.id }))}
                className={`min-h-[40px] rounded-full border px-3.5 text-xs ${
                  stagedFilters.level === opt.id
                    ? 'border-[#d58b9c] bg-[#74384e] text-white'
                    : 'border-[#604050] bg-[#21151d] text-[#d8c2cb]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-[#49303d] py-3.5">
          <div className="font-mono-tabular mb-2.5 text-[9px] tracking-[0.15em] text-[#e6c9a0]">
            PRESET PRIORITY
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'All', label: 'All presets' },
                { id: 'Portrait', label: 'Portrait first' },
                { id: 'Action', label: 'Action first' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStagedFilters((prev) => ({ ...prev, priority: opt.id }))}
                className={`min-h-[40px] rounded-full border px-3.5 text-xs ${
                  stagedFilters.priority === opt.id
                    ? 'border-[#d58b9c] bg-[#74384e] text-white'
                    : 'border-[#604050] bg-[#21151d] text-[#d8c2cb]'
                }`}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={state.preferences.presetPriorityEnabled}
              onClick={() =>
                updatePreferences({
                  presetPriorityEnabled: !state.preferences.presetPriorityEnabled,
                })
              }
              className={`min-h-[40px] rounded-full border px-3.5 text-xs ${
                state.preferences.presetPriorityEnabled
                  ? 'border-[#e6c9a0]/70 bg-[#52303e] text-[#f4e9e7]'
                  : 'border-[#604050] bg-[#21151d] text-[#d8c2cb]'
              }`}
            >
              Rank priority: {state.preferences.presetPriorityEnabled ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        <div className="mt-4 flex gap-2.5">
          <button
            type="button"
            onClick={resetStagedFilters}
            className="min-h-[44px] flex-1 rounded-xl border border-[#795062] bg-[#392330] text-xs font-medium text-[#f5e8e8]"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={applyFilterDrawer}
            className="min-h-[44px] flex-1 rounded-xl border border-[#c27d91] bg-[#a85e75] text-xs font-medium text-white"
          >
            Show artwork
          </button>
        </div>
      </section>

      {/* Full-Screen Touch Swipe Viewer */}
      {viewerState && currentViewerArt && (
        <section
          role="dialog"
          aria-modal="true"
          aria-label="Artwork viewer"
          className="fixed inset-0 z-50 grid grid-rows-[auto_minmax(0,1fr)_auto] bg-[#080509]/96 px-3"
          style={{
            paddingTop: 'calc(10px + env(safe-area-inset-top))',
            paddingBottom: 'calc(12px + env(safe-area-inset-bottom))',
            touchAction: 'pan-y',
          }}
        >
          {/* Top Viewer Bar */}
          <div className="flex items-center justify-between gap-3 px-1 pb-3 pt-1">
            <small className="font-mono-tabular text-[10px] tracking-[0.12em] text-[#c4a7b3]">
              {String(viewerState.index + 1).padStart(2, '0')} /{' '}
              {String(viewerState.items.length).padStart(2, '0')}
            </small>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFullscreenOpen(true)}
                aria-label="Full screen"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-[#765064] bg-[#281923] text-[#e6c9a0]"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewerState(null)}
                aria-label="Close viewer"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-[#765064] bg-[#281923] text-xl text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Touch-Swipe Stage */}
          <div
            className="relative grid min-h-0 place-items-center overflow-hidden"
            onTouchStart={(e) => {
              const t = e.changedTouches[0];
              touchOriginRef.current = { x: t.clientX, y: t.clientY };
            }}
            onTouchEnd={(e) => {
              if (!touchOriginRef.current || viewerState.items.length <= 1) return;
              const t = e.changedTouches[0];
              const dx = t.clientX - touchOriginRef.current.x;
              const dy = t.clientY - touchOriginRef.current.y;
              touchOriginRef.current = null;
              if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.25) {
                const delta = dx < 0 ? 1 : -1;
                setViewerState((prev) =>
                  prev
                    ? {
                        ...prev,
                        index: (prev.index + delta + prev.items.length) % prev.items.length,
                      }
                    : null
                );
              }
            }}
          >
            <img
              src={currentViewerArt.imageUrl}
              alt={`${getCharacter(currentViewerArt.characterId)?.name || ''} — ${
                currentViewerArt.fileName
              }`}
              draggable={false}
              className="h-full w-full select-none object-contain"
            />
            {viewerState.items.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setViewerState((prev) =>
                      prev
                        ? {
                            ...prev,
                            index:
                              (prev.index - 1 + prev.items.length) % prev.items.length,
                          }
                        : null
                    )
                  }
                  aria-label="Previous artwork"
                  className="absolute left-1 top-1/2 flex h-12 w-10 -translate-y-1/2 items-center justify-center rounded-xl border border-[#f3dfe0]/35 bg-[#1b101b]/75 text-2xl text-white"
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setViewerState((prev) =>
                      prev
                        ? { ...prev, index: (prev.index + 1) % prev.items.length }
                        : null
                    )
                  }
                  aria-label="Next artwork"
                  className="absolute right-1 top-1/2 flex h-12 w-10 -translate-y-1/2 items-center justify-center rounded-xl border border-[#f3dfe0]/35 bg-[#1b101b]/75 text-2xl text-white"
                >
                  ›
                </button>
              </>
            )}
          </div>

          {/* Bottom Viewer Meta & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-1 pb-1 pt-3">
            <div className="min-w-0 flex-1">
              <b className="font-serif-display block truncate text-xl font-medium text-[#f4e9e7]">
                {currentViewerArt.fileName}
              </b>
              <small className="font-mono-tabular mt-1 block truncate text-[10px] text-[#b69da7]">
                {getCharacter(currentViewerArt.characterId)?.name || 'Unassigned'} ·{' '}
                {getFranchise(currentViewerArt.franchiseId)?.name || 'Library'} ·{' '}
                {getPreset(currentViewerArt.matchedPresetId)?.title ||
                  currentViewerArt.category}
              </small>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const artId = currentViewerArt.id;
                  setViewerState(null);
                  triggerQuickGen(artId);
                }}
                className="flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#d58b9c]/50 bg-[#74384e] px-3.5 text-xs font-medium text-white"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#e6c9a0]" />
                Quick Gen
              </button>
              <button
                type="button"
                onClick={() => toggleFavorite(currentViewerArt.id)}
                className={`flex min-h-[44px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium ${
                  state.favorites.includes(currentViewerArt.id)
                    ? 'border-[#d58b9c] bg-[#8d4962] text-white'
                    : 'border-[#795062] bg-[#392330] text-white'
                }`}
              >
                <Heart
                  className={`h-3.5 w-3.5 ${
                    state.favorites.includes(currentViewerArt.id) ? 'fill-current' : ''
                  }`}
                />
                {state.favorites.includes(currentViewerArt.id) ? 'Saved' : 'Save'}
              </button>
            </div>
          </div>
        </section>
      )}

      <FullscreenLightbox
        open={fullscreenOpen && Boolean(viewerState && currentViewerArt)}
        items={
          viewerState
            ? viewerState.items.map((art) => ({
                id: art.id,
                imageUrl: art.imageUrl,
                title: art.fileName,
                subtitle: `${getCharacter(art.characterId)?.name || art.category} · ${
                  getPreset(art.matchedPresetId)?.title || art.category
                }`,
              }))
            : []
        }
        initialIndex={viewerState?.index || 0}
        onClose={() => setFullscreenOpen(false)}
      />
    </div>
  );
}
