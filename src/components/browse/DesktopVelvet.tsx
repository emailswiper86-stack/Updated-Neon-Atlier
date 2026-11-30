import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  Heart,
  Maximize2,
  Pause,
  Play,
  Shuffle,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ArtworkAsset } from '../../types';
import { useAtelierStore } from '../../store/useAtelierStore';
import { sortArtworksByPresetPriority } from '../../utils/framing';
import { AssetImage } from '../shared/AssetImage';
import { ConfirmModal } from '../shared/ConfirmModal';
import { FullscreenLightbox } from '../shared/FullscreenLightbox';

function CharacterMonogramPortrait({
  name,
  subtitle,
  compact = false,
}: {
  name: string;
  subtitle?: string;
  compact?: boolean;
}) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || '✦';
  return (
    <div className="flex h-full w-full flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_28%,#4c263a_0%,#1c1118_78%)] p-4 text-center">
      <div
        className={`flex items-center justify-center rounded-full border border-[#d58b9c]/45 bg-[#2a1824] font-serif-display text-[#f4e9e7] shadow-inner ${
          compact ? 'h-12 w-12 text-lg' : 'h-20 w-20 text-3xl'
        }`}
      >
        {initials}
      </div>
      <div className="mt-3 font-serif-display text-base font-medium text-[#f4e9e7]">{name}</div>
      {subtitle && (
        <div className="mt-0.5 line-clamp-1 font-mono-tabular text-[9px] uppercase tracking-[0.14em] text-[#c4adb7]">
          {subtitle}
        </div>
      )}
    </div>
  );
}

type BrowseRoute = 'explore' | 'saved';
type ExploreSubView = 'artwork' | 'worlds' | 'characters';
type BrowseLevel = 'root' | 'franchise' | 'character';
type SavedTab = 'favorites' | 'collections';
type CategoryFilter = 'all' | 'character' | 'poses' | 'portraits';

export function DesktopVelvet() {
  const {
    state,
    setExperience,
    getFranchise,
    getCharacter,
    getPreset,
    getArtworkLevel,
    isLevelVisible,
    getCharacterCoverUrl,
    getCharacterCoverAsset,
    resolveShowcaseSlots,
    toggleFavorite,
    createCollection,
    renameCollection,
    deleteCollection,
    addFavoritesToCollection,
    toggleArtworkInCollection,
    updateArrangementSlot,
    promoteArtworkToShowcaseMain,
    resetArrangementAllAuto,
    applyBrowseLevelPreset,
    triggerQuickGen,
    updatePreferences,
  } = useAtelierStore();

  const [route, setRoute] = useState<BrowseRoute>('explore');
  const [exploreView, setExploreView] = useState<ExploreSubView>('artwork');
  const [browseLevel, setBrowseLevel] = useState<BrowseLevel>('root');
  const [selectedFranchiseId, setSelectedFranchiseId] = useState<string | null>(null);
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(null);
  const [featuredCharId, setFeaturedCharId] = useState<string>(
    state.characters[0]?.id || ''
  );
  const [savedTab, setSavedTab] = useState<SavedTab>('favorites');

  // Gallery Discovery State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');

  // Modals & Drawers
  const [charSelectorOpen, setCharSelectorOpen] = useState(false);
  const [charSelectorQuery, setCharSelectorQuery] = useState('');
  const [arrangementOpen, setArrangementOpen] = useState(false);
  const [choosingSlotIdx, setChoosingSlotIdx] = useState<number | null>(null);
  const [viewerState, setViewerState] = useState<{
    items: ArtworkAsset[];
    index: number;
  } | null>(null);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [galleryModeActive, setGalleryModeActive] = useState(false);
  const viewerReturnRef = useRef<HTMLElement | null>(null);
  const viewerCloseBtnRef = useRef<HTMLButtonElement>(null);

  // Collection Modals
  const [newColOpen, setNewColOpen] = useState(false);
  const [renameCol, setRenameCol] = useState<{ id: string; name: string } | null>(null);
  const [deleteColId, setDeleteColId] = useState<string | null>(null);

  // Ensure featured character stays valid if characters change
  const activeFeaturedChar = useMemo(
    () =>
      state.characters.find((c) => c.id === featuredCharId) || state.characters[0] || null,
    [featuredCharId, state.characters]
  );

  const selectRandomCharacter = () => {
    if (state.characters.length === 0) return;
    if (state.characters.length === 1) {
      setFeaturedCharId(state.characters[0].id);
      return;
    }
    const candidates = state.characters.filter((c) => c.id !== activeFeaturedChar?.id);
    const pick = candidates[Math.floor(Math.random() * candidates.length)] || state.characters[0];
    setFeaturedCharId(pick.id);
    if (browseLevel === 'character') {
      setSelectedCharacterId(pick.id);
      setSelectedFranchiseId(pick.franchiseId);
    }
  };

  useEffect(() => {
    if (
      !galleryModeActive ||
      state.characters.length <= 1 ||
      viewerState ||
      arrangementOpen ||
      charSelectorOpen ||
      fullscreenOpen
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setFeaturedCharId((prevId) => {
        const idx = state.characters.findIndex((c) => c.id === prevId);
        const nextIdx = idx >= 0 ? (idx + 1) % state.characters.length : 0;
        const nextChar = state.characters[nextIdx];
        if (nextChar && browseLevel === 'character') {
          setSelectedCharacterId(nextChar.id);
          setSelectedFranchiseId(nextChar.franchiseId);
        }
        return nextChar?.id || prevId;
      });
    }, 4500);
    return () => window.clearInterval(timer);
  }, [
    arrangementOpen,
    browseLevel,
    charSelectorOpen,
    fullscreenOpen,
    galleryModeActive,
    state.characters,
    viewerState,
  ]);

  // Resolve 5 showcase slots for featured character
  const showcaseSlots = useMemo(
    () => (activeFeaturedChar ? resolveShowcaseSlots(activeFeaturedChar.id) : []),
    [activeFeaturedChar, resolveShowcaseSlots]
  );

  const mainSlot = showcaseSlots[0] || null;
  const sideSlots = showcaseSlots.slice(1, 5);

  // Canonical gallery items respecting route scope, category, search, and Preset Priority
  const galleryArtworks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const charScopeId =
      route === 'explore' && browseLevel === 'character' ? selectedCharacterId : null;

    const list = state.artworks.filter((art) => {
      if (art.category === 'Full Preset') return false;
      if (charScopeId && art.characterId !== charScopeId) return false;
      if (!isLevelVisible(getArtworkLevel(art))) return false;

      const ch = getCharacter(art.characterId);
      const fran = getFranchise(art.franchiseId);
      const pr = getPreset(art.matchedPresetId);
      const presetTitle = pr?.title || '';

      if (q) {
        const searchable = `${art.fileName} ${ch?.name || ''} ${fran?.name || ''} ${presetTitle}`.toLowerCase();
        if (!searchable.includes(q)) return false;
      }

      if (categoryFilter === 'character') {
        const targetCharId = charScopeId || activeFeaturedChar?.id;
        if (targetCharId && art.characterId !== targetCharId) return false;
      } else if (categoryFilter === 'poses') {
        if (!['Standing', 'Standing 1', 'Sitting', 'Fighting'].includes(presetTitle) && art.category !== 'Poses') {
          return false;
        }
      } else if (categoryFilter === 'portraits') {
        if (!['Portrait', 'Close-up'].includes(presetTitle)) return false;
      }

      return true;
    });

    return sortArtworksByPresetPriority(
      list,
      state.presets,
      state.preferences.presetPriorityEnabled
    );
  }, [
    activeFeaturedChar?.id,
    browseLevel,
    categoryFilter,
    getArtworkLevel,
    getCharacter,
    getFranchise,
    getPreset,
    isLevelVisible,
    route,
    searchQuery,
    selectedCharacterId,
    state.artworks,
    state.presets,
    state.preferences.presetPriorityEnabled,
  ]);

  // Search Suggestion Dropdown across Characters, Worlds, and Artwork
  const searchSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{
      id: string;
      label: string;
      sub: string;
      imageUrl: string;
      run: () => void;
    }> = [];

    for (const ch of state.characters) {
      const fran = getFranchise(ch.franchiseId);
      if (`${ch.name} ${fran?.name || ''}`.toLowerCase().includes(q)) {
        results.push({
          id: `ch-${ch.id}`,
          label: ch.name,
          sub: `${fran?.name || ''} · Character`,
          imageUrl: getCharacterCoverUrl(ch.id),
          run: () => openCharacterGallery(ch.id),
        });
      }
    }

    for (const f of state.franchises) {
      if (f.name.toLowerCase().includes(q)) {
        const firstCh = state.characters.find((c) => c.franchiseId === f.id);
        results.push({
          id: `fr-${f.id}`,
          label: f.name,
          sub: `World · ${state.characters.filter((c) => c.franchiseId === f.id).length} characters`,
          imageUrl: firstCh ? getCharacterCoverUrl(firstCh.id) : '',
          run: () => openFranchiseDirectory(f.id),
        });
      }
    }

    for (const art of state.artworks) {
      if (art.category === 'Full Preset') continue;
      const ch = getCharacter(art.characterId);
      const fran = getFranchise(art.franchiseId);
      const pr = getPreset(art.matchedPresetId);
      if (`${art.fileName} ${ch?.name || ''} ${fran?.name || ''} ${pr?.title || ''}`.toLowerCase().includes(q)) {
        results.push({
          id: `art-${art.id}`,
          label: art.fileName,
          sub: `${ch?.name || 'Artwork'} · ${fran?.name || ''}`,
          imageUrl: art.imageUrl,
          run: () => openViewer([art], 0),
        });
      }
    }

    return results.slice(0, 8);
  }, [
    getCharacter,
    getCharacterCoverUrl,
    getFranchise,
    getPreset,
    searchQuery,
    state.artworks,
    state.characters,
    state.franchises,
  ]);

  const openArtworkRoot = () => {
    setRoute('explore');
    setExploreView('artwork');
    setBrowseLevel('root');
    setSelectedFranchiseId(null);
    setSelectedCharacterId(null);
    setCategoryFilter('all');
  };

  const openWorldsRoot = () => {
    setRoute('explore');
    setExploreView('worlds');
    setBrowseLevel('root');
    setSelectedFranchiseId(null);
    setSelectedCharacterId(null);
  };

  const openCharactersRoot = () => {
    setRoute('explore');
    setExploreView('characters');
    setBrowseLevel('root');
    setSelectedFranchiseId(null);
    setSelectedCharacterId(null);
  };

  const openFranchiseDirectory = (franchiseId: string) => {
    setRoute('explore');
    setExploreView('worlds');
    setBrowseLevel('franchise');
    setSelectedFranchiseId(franchiseId);
    setSelectedCharacterId(null);
  };

  const openCharacterGallery = (characterId: string) => {
    const ch = getCharacter(characterId);
    if (!ch) {
      openArtworkRoot();
      return;
    }
    setRoute('explore');
    setBrowseLevel('character');
    setSelectedCharacterId(characterId);
    setSelectedFranchiseId(ch.franchiseId);
    setCategoryFilter('character');
  };

  const handleBack = () => {
    if (browseLevel === 'character') {
      if (exploreView === 'characters') {
        openCharactersRoot();
        return;
      }
      if (exploreView === 'worlds' && selectedFranchiseId) {
        openFranchiseDirectory(selectedFranchiseId);
        return;
      }
      openArtworkRoot();
      return;
    }
    if (browseLevel === 'franchise') {
      openWorldsRoot();
      return;
    }
    openArtworkRoot();
  };

  // Viewer lifecycle with scroll lock & focus restoration
  const openViewer = (items: ArtworkAsset[], index: number) => {
    if (!items.length) return;
    viewerReturnRef.current = document.activeElement as HTMLElement | null;
    setViewerState({ items, index: Math.max(0, Math.min(index, items.length - 1)) });
  };

  const closeViewer = () => {
    setViewerState(null);
    window.setTimeout(() => viewerReturnRef.current?.focus(), 20);
  };

  useEffect(() => {
    if (!viewerState) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => viewerCloseBtnRef.current?.focus(), 30);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeViewer();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setViewerState((v) =>
          v ? { ...v, index: (v.index - 1 + v.items.length) % v.items.length } : null
        );
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setViewerState((v) =>
          v ? { ...v, index: (v.index + 1) % v.items.length } : null
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [viewerState !== null]);

  const currentViewerArt = viewerState ? viewerState.items[viewerState.index] : null;
  const currentScopeChar = selectedCharacterId ? getCharacter(selectedCharacterId) : null;
  const currentScopeFran = selectedFranchiseId ? getFranchise(selectedFranchiseId) : null;

  const breadcrumbText = useMemo(() => {
    if (route === 'saved') return 'VELVET / SAVED';
    if (browseLevel === 'character' && currentScopeChar) {
      return `VELVET / ${getFranchise(currentScopeChar.franchiseId)?.name.toUpperCase() || 'WORLD'} / ${currentScopeChar.name.toUpperCase()}`;
    }
    if (browseLevel === 'franchise' && currentScopeFran) {
      return `VELVET / WORLDS / ${currentScopeFran.name.toUpperCase()}`;
    }
    return `VELVET / EXPLORE / ${exploreView.toUpperCase()}`;
  }, [browseLevel, currentScopeChar, currentScopeFran, exploreView, getFranchise, route]);

  const favoriteArtworks = useMemo(
    () =>
      state.favorites
        .map((id) => state.artworks.find((a) => a.id === id))
        .filter((a): a is ArtworkAsset => Boolean(a)),
    [state.artworks, state.favorites]
  );

  return (
    <div
      data-na-theme="velvet"
      className="na-ui min-h-screen bg-[radial-gradient(ellipse_at_78%_0%,#482435_0%,transparent_36%),#171116] text-[#f4ece8] lg:grid lg:grid-cols-[224px_1fr]"
    >
      {/* Sticky Velvet Sidebar */}
      <aside className="flex flex-col border-b border-[#49303d] bg-[#1b1218] p-5 lg:sticky lg:top-0 lg:h-screen lg:border-b-0 lg:border-r">
        <div className="flex items-center gap-3 pb-7">
          <span className="na-brand-mark" aria-hidden="true" />
          <div>
            <div className="text-xs font-bold tracking-[0.15em]">
              NEON ATELIER <span className="text-[#d47791]">PRO</span>
            </div>
            <div className="mt-0.5 font-mono-tabular text-[9px] tracking-[0.18em] text-[#c4adb7]">
              VELVET · BROWSE
            </div>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="mb-7 grid grid-cols-3 gap-1 rounded-xl border border-[#49303d] bg-[#2a1a24] p-1">
          <button
            type="button"
            onClick={() => setExperience('browse')}
            className="rounded-lg bg-[#754052] py-2 text-xs font-medium text-white"
          >
            Browse
          </button>
          <button
            type="button"
            onClick={() => setExperience('studio')}
            className="rounded-lg py-2 text-xs text-[#b69da7] hover:text-white"
          >
            Studio
          </button>
          <button
            type="button"
            onClick={() => setExperience('mobile')}
            title="Switch to Mobile Velvet Gallery"
            className="inline-flex items-center justify-center rounded-lg py-2 text-xs text-[#b69da7] hover:text-white"
          >
            <Smartphone className="h-3.5 w-3.5" />
          </button>
        </div>

        <nav className="space-y-1">
          <div className="px-2 pb-1 font-mono-tabular text-[10px] tracking-[0.16em] text-[#9b7e8b]">
            BROWSE
          </div>
          <button
            type="button"
            onClick={openArtworkRoot}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
              route === 'explore'
                ? 'border border-[#684051] bg-[#392330] text-[#ffe8e7]'
                : 'text-[#c7b1ba] hover:bg-[#2a1b25]'
            }`}
          >
            <span className="text-[#d58b9c]">✧</span>
            Explore
          </button>

          <div className="px-2 pb-1 pt-5 font-mono-tabular text-[10px] tracking-[0.16em] text-[#9b7e8b]">
            YOUR SPACE
          </div>
          <button
            type="button"
            onClick={() => setRoute('saved')}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
              route === 'saved'
                ? 'border border-[#684051] bg-[#392330] text-[#ffe8e7]'
                : 'text-[#c7b1ba] hover:bg-[#2a1b25]'
            }`}
          >
            <span className="text-[#d58b9c]">♡</span>
            <span className="flex-1">Saved</span>
            <span className="font-mono-tabular text-[10px] text-[#e6c9a0]">
              {state.favorites.length}
            </span>
          </button>
        </nav>

        <div className="mt-auto hidden pt-6 font-mono-tabular text-[10px] leading-relaxed text-[#8f7580] lg:block">
          VELVET EXPERIENCE
          <br />
          ARTWORK FIRST · ALWAYS
        </div>
      </aside>

      {/* Main Column */}
      <main className="min-w-0">
        {/* Top Bar */}
        <header className="flex h-[74px] items-center justify-between gap-4 border-b border-[#392631] px-6 lg:px-10">
          <div className="truncate font-mono-tabular text-[10px] tracking-[0.14em] text-[#e6c9a0]">
            {breadcrumbText}
          </div>

          <div className="relative w-full max-w-xs">
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchFocused(true);
              }}
              placeholder="Search artwork, characters, worlds…"
              className="w-full rounded-full border border-[#49303d] bg-[#21151d] px-4 py-2 text-xs text-white outline-none focus:border-[#d58b9c]"
            />
            {searchFocused && searchSuggestions.length > 0 && (
              <div className="absolute right-0 top-full z-30 mt-2 w-80 max-w-[90vw] overflow-hidden rounded-xl border border-[#795062] bg-[#21151d] shadow-2xl">
                {searchSuggestions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setSearchFocused(false);
                      s.run();
                    }}
                    className="flex w-full items-center gap-3 border-b border-[#49303d] px-3.5 py-2.5 text-left last:border-b-0 hover:bg-[#392330]"
                  >
                    <div className="h-10 w-8 shrink-0 overflow-hidden rounded bg-[#160e13]">
                      <AssetImage src={s.imageUrl} alt={s.label} framing="contain" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-[#f4e9e7]">{s.label}</div>
                      <div className="truncate text-[10px] text-[#b69da7]">{s.sub}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </header>

        <div className="mx-auto max-w-[1440px] px-6 py-8 pb-20 lg:px-10">
          {route === 'saved' ? (
            /* SAVED VIEW (FAVORITES & COLLECTIONS) */
            <section>
              <div className="font-mono-tabular text-[10px] tracking-[0.2em] text-[#e6c9a0]">
                YOUR PERSONAL SPACE
              </div>
              <h1 className="font-serif-display mt-2 text-4xl font-medium lg:text-5xl">
                Your <em className="italic text-[#d58b9c]">saved</em> world.
              </h1>
              <p className="mt-2 text-sm text-[#b69da7]">
                Keep favorite artwork close and gather it into curated collections.
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-[#49303d] pb-4">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSavedTab('favorites')}
                    className={`rounded-full border px-4 py-2 text-xs ${
                      savedTab === 'favorites'
                        ? 'border-[#b36c82] bg-[#71394f] text-white'
                        : 'border-[#503644] bg-[#241720] text-[#c7adb7]'
                    }`}
                  >
                    ♡ Favorites ({favoriteArtworks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSavedTab('collections')}
                    className={`rounded-full border px-4 py-2 text-xs ${
                      savedTab === 'collections'
                        ? 'border-[#b36c82] bg-[#71394f] text-white'
                        : 'border-[#503644] bg-[#241720] text-[#c7adb7]'
                    }`}
                  >
                    ▤ Collections ({state.collections.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setNewColOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#795062] bg-[#392330] px-3.5 py-2 text-xs text-[#f5e8e8] hover:bg-[#4b2b3b]"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  New collection
                </button>
              </div>

              {savedTab === 'favorites' ? (
                favoriteArtworks.length === 0 ? (
                  <div className="mt-8 rounded-xl border border-dashed border-[#684353] p-12 text-center text-sm text-[#b69da7]">
                    <p className="font-serif-display text-2xl text-[#f4e9e7]">No favorites yet.</p>
                    <p className="mt-2">Tap the ♡ on any artwork in Explore or Studio to keep it here.</p>
                  </div>
                ) : (
                  <div className="mt-6 grid grid-cols-2 gap-5 lg:grid-cols-3">
                    {favoriteArtworks.map((art, idx) => {
                      const ch = getCharacter(art.characterId);
                      const fran = getFranchise(art.franchiseId);
                      return (
                        <article
                          key={art.id}
                          onClick={() => openViewer(favoriteArtworks, idx)}
                          className="group cursor-pointer"
                        >
                          <div className="relative h-64 overflow-hidden rounded-xl border border-[#684353] bg-[#170e14]">
                            <AssetImage src={art.imageUrl} alt={art.fileName} framing="contain" />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavorite(art.id);
                              }}
                              className="absolute right-3 top-3 rounded-full border border-white/30 bg-[#20131d]/85 px-2.5 py-1 text-sm text-[#d58b9c]"
                            >
                              ♥
                            </button>
                          </div>
                          <div className="mt-2.5 px-1">
                            <div className="truncate font-semibold text-[#f4e9e7]">{art.fileName}</div>
                            <div className="mt-0.5 text-xs text-[#b69da7]">
                              {ch?.name || 'Artwork'} · {fran?.name || art.category}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )
              ) : state.collections.length === 0 ? (
                <div className="mt-8 rounded-xl border border-dashed border-[#684353] p-12 text-center text-sm text-[#b69da7]">
                  <p className="font-serif-display text-2xl text-[#f4e9e7]">No collections yet.</p>
                  <p className="mt-2">Create a collection to organize your favorite works.</p>
                </div>
              ) : (
                <div className="mt-6 space-y-8">
                  {state.collections.map((col) => {
                    const members = col.artworkIds
                      .map((id) => state.artworks.find((a) => a.id === id))
                      .filter((a): a is ArtworkAsset => Boolean(a));
                    return (
                      <section
                        key={col.id}
                        className="rounded-xl border border-[#49303d] bg-[#21151d]/70 p-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h3 className="font-serif-display text-2xl text-[#f4e9e7]">
                              {col.name}
                            </h3>
                            <div className="mt-0.5 text-xs text-[#b69da7]">
                              {members.length} artwork(s)
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => addFavoritesToCollection(col.id)}
                              className="rounded-lg border border-[#795062] bg-[#392330] px-3 py-1.5 text-xs text-[#f5e8e8] hover:bg-[#4b2b3b]"
                            >
                              + Add favorites
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenameCol({ id: col.id, name: col.name })}
                              className="rounded-lg border border-[#62404e] px-3 py-1.5 text-xs text-[#d9bdc7]"
                            >
                              Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteColId(col.id)}
                              className="rounded-lg border border-[#62404e] p-1.5 text-[#b69da7] hover:text-red-300"
                              title="Delete collection"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {members.length === 0 ? (
                          <div className="mt-4 rounded-lg border border-dashed border-[#684353] p-6 text-center text-xs text-[#b69da7]">
                            This collection is empty. Tap "+ Add favorites" to add your saved works.
                          </div>
                        ) : (
                          <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
                            {members.map((art, idx) => (
                              <article
                                key={art.id}
                                onClick={() => openViewer(members, idx)}
                                className="cursor-pointer"
                              >
                                <div className="relative h-52 overflow-hidden rounded-lg border border-[#684353] bg-[#170e14]">
                                  <AssetImage src={art.imageUrl} alt={art.fileName} framing="contain" />
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleArtworkInCollection(col.id, art.id);
                                    }}
                                    className="absolute right-2 top-2 rounded bg-[#160e13]/85 px-2 py-0.5 text-[10px] text-[#e6c9a0] hover:bg-red-900"
                                  >
                                    Remove
                                  </button>
                                </div>
                                <div className="mt-1.5 truncate text-xs font-medium">
                                  {art.fileName}
                                </div>
                              </article>
                            ))}
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>
              )}
            </section>
          ) : (
            /* EXPLORE VIEW */
            <>
              <div className="font-mono-tabular text-[10px] tracking-[0.2em] text-[#e6c9a0]">
                A CURATED WINDOW INTO YOUR CREATIVE WORLD
              </div>
              <h1 className="font-serif-display text-balance mt-3 text-4xl font-medium leading-[1.06] lg:text-6xl">
                Where imagination
                <br />
                becomes <em className="italic text-[#d58b9c]">art.</em>
              </h1>
              <p className="mt-3 text-sm text-[#b69da7]">
                Explore the worlds, characters and moments you've brought to life.
              </p>

              {/* Explore Sub-Navigation */}
              <div className="mt-6 flex flex-wrap gap-2 border-b border-[#49303d] pb-4">
                {(
                  [
                    ['artwork', '✧ Artwork'],
                    ['worlds', '◈ Worlds'],
                    ['characters', '♙ Characters'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      if (key === 'artwork') openArtworkRoot();
                      else if (key === 'worlds') openWorldsRoot();
                      else openCharactersRoot();
                    }}
                    className={`rounded-full border px-4 py-2 text-xs transition-colors ${
                      exploreView === key
                        ? 'border-[#b36c82] bg-[#71394f] text-white'
                        : 'border-[#503644] bg-[#241720] text-[#c7adb7] hover:border-[#795062]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Back Context Row for Franchise / Character Scope */}
              {browseLevel !== 'root' && (
                <div className="mt-4 flex items-center justify-between font-mono-tabular text-[10px] tracking-[0.1em] text-[#b69da7]">
                  <span>{breadcrumbText}</span>
                  <button
                    type="button"
                    onClick={handleBack}
                    className="text-[#e6c9a0] hover:underline"
                  >
                    ← Back
                  </button>
                </div>
              )}

              {/* DIRECTORY VIEWS: WORLDS ROOT / FRANCHISE CHARACTERS / ALL CHARACTERS */}
              {(exploreView === 'worlds' && browseLevel !== 'character') ||
              (exploreView === 'characters' && browseLevel === 'root') ? (
                <section className="mt-6">
                  <div className="mb-4 flex items-end justify-between">
                    <div>
                      <h2 className="font-serif-display text-3xl font-medium">
                        {browseLevel === 'franchise' && currentScopeFran
                          ? currentScopeFran.name
                          : exploreView === 'worlds'
                          ? 'Worlds'
                          : 'Characters'}
                      </h2>
                      <p className="mt-1 text-xs text-[#b69da7]">
                        {browseLevel === 'franchise' && currentScopeFran
                          ? currentScopeFran.description
                          : exploreView === 'worlds'
                          ? 'Choose a universe to meet its characters and explore their artwork.'
                          : 'Browse every character across all worlds.'}
                      </p>
                    </div>
                  </div>

                  {exploreView === 'worlds' && browseLevel === 'root' ? (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {state.franchises.map((f) => {
                        const chars = state.characters.filter((c) => c.franchiseId === f.id);
                        const coverChar = chars.find((c) => Boolean(getCharacterCoverUrl(c.id))) || chars[0];
                        const previewUrl = coverChar ? getCharacterCoverUrl(coverChar.id) : '';
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => openFranchiseDirectory(f.id)}
                            className="overflow-hidden rounded-xl border border-[#4b3340] bg-[#261923] text-left transition-transform hover:-translate-y-1 hover:border-[#c27d91]"
                          >
                            <div className="aspect-[3/4] bg-[#170e14]">
                              {previewUrl ? (
                                <AssetImage
                                  src={previewUrl}
                                  alt={f.name}
                                  framing="character-card"
                                  faceFocus={coverChar ? getCharacterCoverAsset(coverChar.id)?.faceFocus : undefined}
                                />
                              ) : (
                                <CharacterMonogramPortrait name={f.name} subtitle={f.kind} />
                              )}
                            </div>
                            <div className="p-4">
                              <div className="font-serif-display text-xl">{f.name}</div>
                              <div className="mt-1 text-xs text-[#b69da7]">
                                {f.kind} · {chars.length} character(s)
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                      {(browseLevel === 'franchise' && selectedFranchiseId
                        ? state.characters.filter((c) => c.franchiseId === selectedFranchiseId)
                        : state.characters
                      ).map((c) => {
                        const fran = getFranchise(c.franchiseId);
                        const count = state.artworks.filter((a) => a.characterId === c.id).length;
                        const coverUrl = getCharacterCoverUrl(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => openCharacterGallery(c.id)}
                            className="overflow-hidden rounded-xl border border-[#4b3340] bg-[#261923] text-left transition-transform hover:-translate-y-1 hover:border-[#c27d91]"
                          >
                            <div className="aspect-[3/4] bg-[#170e14]">
                              {coverUrl ? (
                                <AssetImage
                                  src={coverUrl}
                                  alt={c.name}
                                  framing="character-card"
                                  faceFocus={getCharacterCoverAsset(c.id)?.faceFocus}
                                />
                              ) : (
                                <CharacterMonogramPortrait name={c.name} subtitle={fran?.name} />
                              )}
                            </div>
                            <div className="p-3.5">
                              <div className="font-serif-display text-lg">{c.name}</div>
                              <div className="mt-1 text-[11px] text-[#b69da7]">
                                {fran?.name} · {count} artwork(s)
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              ) : (
                <>
                  {/* FEATURED CHARACTER SHOWCASE (on root Artwork view) */}
                  {browseLevel === 'root' && activeFeaturedChar && (
                    <section className="my-8">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono-tabular text-[10px] tracking-[0.2em] text-[#e6c9a0]">
                          THE CHARACTER EDITION · 01
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#62404e] bg-[#21151d] px-2.5 py-1 text-xs text-[#d9bdc7]">
                            <span className="font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-[#e6c9a0]">
                              Level
                            </span>
                            <select
                              aria-label="Browse level preset"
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
                              className="na-select bg-transparent text-xs text-[#f4e9e7] outline-none"
                            >
                              <option value="">All Levels</option>
                              {Array.from({ length: 20 }, (_, i) => i + 1).map((lvl) => (
                                <option key={lvl} value={String(lvl)}>
                                  Level {String(lvl).padStart(2, '0')}
                                </option>
                              ))}
                            </select>
                          </label>
                          <button
                            type="button"
                            onClick={selectRandomCharacter}
                            disabled={state.characters.length <= 1}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#62404e] px-3 py-1.5 text-xs text-[#d9bdc7] hover:bg-[#2a1b25] disabled:opacity-40"
                          >
                            <Shuffle className="h-3.5 w-3.5 text-[#e6c9a0]" />
                            Random Character
                          </button>
                          <button
                            type="button"
                            onClick={() => setGalleryModeActive((prev) => !prev)}
                            disabled={state.characters.length <= 1}
                            aria-pressed={galleryModeActive}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors disabled:opacity-40 ${
                              galleryModeActive
                                ? 'border-[#d58b9c] bg-[#74384e] text-white'
                                : 'border-[#62404e] text-[#d9bdc7] hover:bg-[#2a1b25]'
                            }`}
                          >
                            {galleryModeActive ? (
                              <Pause className="h-3.5 w-3.5" />
                            ) : (
                              <Play className="h-3.5 w-3.5 text-[#e6c9a0]" />
                            )}
                            {galleryModeActive ? 'Gallery Mode: On' : 'Gallery Mode'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setArrangementOpen(true)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#62404e] px-3 py-1.5 text-xs text-[#d9bdc7] hover:bg-[#2a1b25]"
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            Gallery arrangement
                          </button>
                        </div>
                      </div>

                      <div
                        key={activeFeaturedChar.id}
                        className="na-character-swap grid grid-cols-1 overflow-hidden rounded-[20px] border border-[#694253] bg-[linear-gradient(115deg,#21121b_0%,#2d1925_52%,#24151f_100%)] lg:min-h-[500px] lg:grid-cols-[1.05fr_0.95fr]"
                      >
                        {/* Left Copy */}
                        <div className="flex flex-col justify-center p-7 lg:p-12">
                          <div className="font-mono-tabular text-[10px] tracking-[0.2em] text-[#e6c9a0]">
                            FEATURED CHARACTER ·{' '}
                            {getFranchise(activeFeaturedChar.franchiseId)?.name.toUpperCase()}
                          </div>
                          <h2 className="font-serif-display mt-3 text-4xl font-medium tracking-tight lg:text-6xl">
                            {activeFeaturedChar.name}
                          </h2>
                          <div className="mt-2 font-mono-tabular text-[11px] uppercase tracking-[0.13em] text-[#d6aebb]">
                            {activeFeaturedChar.subtitle}
                          </div>
                          <p className="mt-5 max-w-sm text-xs leading-relaxed text-[#c9b1bb]">
                            {activeFeaturedChar.description}
                          </p>
                          <div className="mt-6 flex flex-wrap gap-2.5">
                            <button
                              type="button"
                              disabled={!mainSlot?.artwork}
                              onClick={() => {
                                if (!mainSlot?.artwork) return;
                                const charWorks = sortArtworksByPresetPriority(
                                  state.artworks.filter(
                                    (a) =>
                                      a.characterId === activeFeaturedChar.id &&
                                      a.category !== 'Full Preset' &&
                                      isLevelVisible(getArtworkLevel(a))
                                  ),
                                  state.presets,
                                  state.preferences.presetPriorityEnabled
                                );
                                const idx = charWorks.findIndex(
                                  (a) => a.id === mainSlot.artwork!.id
                                );
                                openViewer(
                                  charWorks.length ? charWorks : [mainSlot.artwork],
                                  Math.max(0, idx)
                                );
                              }}
                              className="rounded-lg border border-[#c27d91] bg-[#a85e75] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#b86f85] disabled:opacity-40"
                            >
                              View artwork ↗
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCharSelectorQuery('');
                                setCharSelectorOpen(true);
                              }}
                              className="rounded-lg border border-[#795062] bg-[#392330] px-4 py-2.5 text-xs text-[#f5e8e8] hover:bg-[#4b2b3b]"
                            >
                              ⇄ Change character
                            </button>
                          </div>
                          <div className="mt-8 font-mono-tabular text-[9px] tracking-[0.12em] text-[#987d89]">
                            CURATED CHARACTER GALLERY ·{' '}
                            {String(showcaseSlots.filter((s) => s.artwork !== null).length).padStart(
                              2,
                              '0'
                            )}{' '}
                            POSITIONS FILLED
                          </div>
                        </div>

                        {/* Right Showcase Stage + 4 Side Thumbnails */}
                        <div className="relative flex items-center justify-center gap-3 p-6">
                          {mainSlot?.artwork ? (
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() => {
                                const charWorks = sortArtworksByPresetPriority(
                                  state.artworks.filter(
                                    (a) =>
                                      a.characterId === activeFeaturedChar.id &&
                                      a.category !== 'Full Preset' &&
                                      isLevelVisible(getArtworkLevel(a))
                                  ),
                                  state.presets,
                                  state.preferences.presetPriorityEnabled
                                );
                                const idx = charWorks.findIndex(
                                  (a) => a.id === mainSlot.artwork!.id
                                );
                                openViewer(
                                  charWorks.length ? charWorks : [mainSlot.artwork!],
                                  Math.max(0, idx)
                                );
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  const charWorks = sortArtworksByPresetPriority(
                                    state.artworks.filter(
                                      (a) =>
                                        a.characterId === activeFeaturedChar.id &&
                                        a.category !== 'Full Preset' &&
                                        isLevelVisible(getArtworkLevel(a))
                                    ),
                                    state.presets,
                                    state.preferences.presetPriorityEnabled
                                  );
                                  const idx = charWorks.findIndex(
                                    (a) => a.id === mainSlot.artwork!.id
                                  );
                                  openViewer(
                                    charWorks.length ? charWorks : [mainSlot.artwork!],
                                    Math.max(0, idx)
                                  );
                                }
                              }}
                              className="relative h-[420px] w-full max-w-[380px] cursor-zoom-in overflow-hidden rounded-2xl border border-[#eac4c0]/25 bg-[#170e14] shadow-2xl"
                            >
                              <AssetImage
                                src={mainSlot.artwork.imageUrl}
                                alt={mainSlot.artwork.fileName}
                                framing="contain"
                              />
                              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-[#170c17]/90 via-[#170c17]/40 to-transparent p-4 font-mono-tabular text-[10px] tracking-[0.12em] text-white">
                                <span>{mainSlot.artwork.fileName.toUpperCase()}</span>
                                <span className="text-[#f2d8d4]/80">
                                  {mainSlot.preset?.title.toUpperCase() || ''}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <div className="flex h-[420px] w-full max-w-[380px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#694253] bg-[#1a1119] p-6 text-center">
                              <span className="text-2xl text-[#d58b9c]">✧</span>
                              <p className="mt-2 text-xs text-[#c9aeb9]">
                                {mainSlot?.noMatchNotice ||
                                  'No artwork selected for the main showcase slot.'}
                              </p>
                              <button
                                type="button"
                                onClick={() => setArrangementOpen(true)}
                                className="mt-3 rounded-lg border border-[#795062] bg-[#392330] px-3 py-1.5 text-[11px] text-[#f5e8e8]"
                              >
                                Configure Showcase
                              </button>
                            </div>
                          )}

                          {/* 4 Side Thumbnails */}
                          <div className="flex flex-col gap-2.5">
                            {sideSlots.map((slot) =>
                              slot.artwork ? (
                                <button
                                  key={slot.slotIndex}
                                  type="button"
                                  onClick={() =>
                                    promoteArtworkToShowcaseMain(
                                      activeFeaturedChar.id,
                                      slot.artwork!.id
                                    )
                                  }
                                  title={`Make ${slot.artwork.fileName} the main image`}
                                  className="group relative h-20 w-16 overflow-hidden rounded-lg border border-[#d9b2bd]/40 bg-[#170e14] transition-transform hover:-translate-x-1 hover:border-[#e6c9a0]"
                                >
                                  <AssetImage
                                    src={slot.artwork.imageUrl}
                                    alt={slot.artwork.fileName}
                                    framing="contain"
                                  />
                                  {slot.preset?.title && (
                                    <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-[#170c17]/85 px-1 py-0.5 text-center font-mono-tabular text-[8px] text-[#f2d8d4]">
                                      {slot.preset.title}
                                    </span>
                                  )}
                                </button>
                              ) : (
                                <button
                                  key={slot.slotIndex}
                                  type="button"
                                  onClick={() => setArrangementOpen(true)}
                                  title={slot.noMatchNotice || 'Configure slot'}
                                  className="flex h-20 w-16 flex-col items-center justify-center rounded-lg border border-dashed border-[#5c3c4b] bg-[#1a1119]/75 px-1 text-center text-[8px] leading-tight text-[#b69da7] hover:border-[#d58b9c] hover:text-white"
                                >
                                  <span className="line-clamp-2">
                                    {slot.preset?.title || '—'}
                                  </span>
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      </div>
                    </section>
                  )}

                  {/* WORLDS STRIP (on root Artwork view) */}
                  {browseLevel === 'root' && (
                    <section className="my-10">
                      <div className="mb-4 flex items-end justify-between">
                        <div>
                          <h3 className="font-serif-display text-2xl font-medium">
                            Worlds to wander
                          </h3>
                          <p className="mt-0.5 text-xs text-[#b69da7]">
                            Step into a universe and explore its character galleries
                          </p>
                        </div>
                        <span className="font-mono-tabular text-[10px] tracking-[0.2em] text-[#e6c9a0]">
                          02 — WORLDS
                        </span>
                      </div>
                      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                        {state.franchises.map((f) => {
                          const count = state.characters.filter(
                            (c) => c.franchiseId === f.id
                          ).length;
                          return (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => openFranchiseDirectory(f.id)}
                              className="relative flex h-28 flex-col justify-end rounded-xl border border-[#49303d] bg-[linear-gradient(120deg,#3b202f,#241722)] p-4 text-left transition-transform hover:-translate-y-1 hover:border-[#b8758b]"
                            >
                              <span className="absolute right-4 top-3.5 font-mono-tabular text-sm text-[#e6c9a0]">
                                ↗
                              </span>
                              <b className="font-serif-display text-xl font-medium">{f.name}</b>
                              <small className="mt-0.5 text-xs text-[#b69da7]">
                                {f.kind} · Explore character galleries
                              </small>
                              <span className="mt-2 font-mono-tabular text-[9px] tracking-[0.12em] text-[#e3b9c5]">
                                {String(count).padStart(2, '0')} CHARACTERS
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* ARTWORK GALLERY STREAM */}
                  <section className="mt-8">
                    <div className="mb-4 flex items-end justify-between">
                      <div>
                        <h3 className="font-serif-display text-2xl font-medium">
                          {browseLevel === 'character' && currentScopeChar
                            ? `${currentScopeChar.name} — Artwork`
                            : 'Recently admired'}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#b69da7]">
                          {browseLevel === 'character'
                            ? 'Every artwork saved under this character.'
                            : 'A visual stream from your shared creative library'}
                        </p>
                      </div>
                      <span className="font-mono-tabular text-[10px] tracking-[0.2em] text-[#e6c9a0]">
                        {galleryArtworks.length} WORKS
                      </span>
                    </div>

                    {/* Discovery Filter Chips */}
                    <div className="mb-5 flex flex-wrap gap-2">
                      {(
                        [
                          ['all', 'All artwork'],
                          ['character', 'This character'],
                          ['poses', 'Poses'],
                          ['portraits', 'Portraits'],
                        ] as const
                      ).map(([cat, label]) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCategoryFilter(cat)}
                          className={`rounded-full border px-3.5 py-1.5 text-[11px] transition-colors ${
                            categoryFilter === cat
                              ? 'border-[#b36c82] bg-[#71394f] text-white'
                              : 'border-[#503644] bg-[#241720] text-[#c7adb7]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}

                      <button
                        type="button"
                        aria-pressed={state.preferences.showLevelBadges}
                        onClick={() =>
                          updatePreferences({
                            showLevelBadges: !state.preferences.showLevelBadges,
                          })
                        }
                        className={`rounded-full border px-3.5 py-1.5 text-[11px] transition-colors ${
                          state.preferences.showLevelBadges
                            ? 'border-[#b36c82] bg-[#71394f] text-white'
                            : 'border-[#503644] bg-[#241720] text-[#c7adb7]'
                        }`}
                      >
                        Level visibility: {state.preferences.showLevelBadges ? 'On' : 'Off'}
                      </button>

                      <button
                        type="button"
                        aria-pressed={state.preferences.presetPriorityEnabled}
                        onClick={() =>
                          updatePreferences({
                            presetPriorityEnabled: !state.preferences.presetPriorityEnabled,
                          })
                        }
                        className={`rounded-full border px-3.5 py-1.5 text-[11px] transition-colors ${
                          state.preferences.presetPriorityEnabled
                            ? 'border-[#b36c82] bg-[#71394f] text-white'
                            : 'border-[#503644] bg-[#241720] text-[#c7adb7]'
                        }`}
                      >
                        Preset priority: {state.preferences.presetPriorityEnabled ? 'On' : 'Off'}
                      </button>
                    </div>

                    {galleryArtworks.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#684353] p-12 text-center text-sm text-[#b69da7]">
                        No artwork matches these discovery filters. Try another search or reset the
                        category.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-5 lg:grid-cols-3">
                        {galleryArtworks.map((art, idx) => {
                          const ch = getCharacter(art.characterId);
                          const fran = getFranchise(art.franchiseId);
                          const pr = getPreset(art.matchedPresetId);
                          const lvl = getArtworkLevel(art);
                          const isFav = state.favorites.includes(art.id);

                          return (
                            <article
                              key={art.id}
                              tabIndex={0}
                              onClick={() => openViewer(galleryArtworks, idx)}
                              onKeyDown={(e) => {
                                if (
                                  (e.key === 'Enter' || e.key === ' ') &&
                                  e.target === e.currentTarget
                                ) {
                                  e.preventDefault();
                                  openViewer(galleryArtworks, idx);
                                }
                              }}
                              className="group cursor-pointer outline-none"
                            >
                              <div className="relative h-64 overflow-hidden rounded-xl border border-[#684353] bg-[#170e14] transition-transform group-hover:-translate-y-1 group-hover:border-[#d18a9e]">
                                <AssetImage
                                  src={art.imageUrl}
                                  alt={`${ch?.name || 'Artwork'} — ${art.fileName}`}
                                  framing="contain"
                                />
                                <span className="absolute left-3 top-3 rounded bg-[#170e14]/75 px-2 py-0.5 font-mono-tabular text-[10px] text-white/90">
                                  {String(idx + 1).padStart(2, '0')}
                                </span>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    triggerQuickGen(art.id);
                                  }}
                                  className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full border border-white/40 bg-[#20131d]/85 px-3 py-1.5 text-[11px] text-white opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
                                >
                                  <Sparkles className="h-3 w-3 text-[#e6c9a0]" />
                                  Quick Gen
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleFavorite(art.id);
                                  }}
                                  aria-label={`Favorite ${art.fileName}`}
                                  className={`absolute right-3 top-3 rounded-full border border-white/40 bg-[#20131d]/85 px-2.5 py-1 text-sm transition-opacity ${
                                    isFav
                                      ? 'text-[#d58b9c] opacity-100'
                                      : 'text-white opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'
                                  }`}
                                >
                                  {isFav ? '♥' : '♡'}
                                </button>

                                {state.preferences.showLevelBadges && lvl !== null && (
                                  <span className="absolute bottom-3 right-3 rounded border border-[#e6c9a0]/40 bg-[#170e14]/85 px-2 py-0.5 font-mono-tabular text-[9px] tracking-[0.1em] text-[#f0d8b8]">
                                    LVL {String(lvl).padStart(2, '0')}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center justify-between gap-2 px-1 pt-2.5">
                                <div className="min-w-0">
                                  <div className="truncate font-semibold text-[#f4e9e7]">
                                    {art.fileName}
                                  </div>
                                  <div className="mt-0.5 truncate text-xs text-[#b69da7]">
                                    {ch?.name || art.category}
                                    {fran ? ` · ${fran.name}` : ''}
                                    {pr ? ` · ${pr.title}` : ''}
                                  </div>
                                </div>
                                <span className="text-[#b69da7]">↗</span>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </>
              )}
            </>
          )}
        </div>
      </main>

      {/* CHARACTER SELECTOR MODAL */}
      {charSelectorOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCharSelectorOpen(false);
          }}
        >
          <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#795062] bg-[linear-gradient(145deg,#281923,#1c1219)] shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#49303d] px-6 py-5">
              <div>
                <div className="font-mono-tabular text-[10px] tracking-[0.2em] text-[#e6c9a0]">
                  THE CHARACTER DIRECTORY
                </div>
                <h2 className="font-serif-display mt-1 text-3xl font-medium">
                  Choose your next muse.
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCharSelectorOpen(false)}
                className="grid h-9 w-9 place-items-center rounded-full border border-[#62404e] bg-[#2a1a24] text-lg text-[#e9d6dc]"
              >
                ×
              </button>
            </div>
            <div className="px-6 py-4">
              <input
                type="search"
                autoFocus
                value={charSelectorQuery}
                onChange={(e) => setCharSelectorQuery(e.target.value)}
                placeholder="Search characters or worlds…"
                className="w-full rounded-lg border border-[#553746] bg-[#170f15] px-4 py-2.5 text-sm text-white outline-none focus:border-[#d58b9c]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3.5 overflow-y-auto px-6 pb-6 sm:grid-cols-3">
              {state.characters
                .filter((c) => {
                  const fran = getFranchise(c.franchiseId)?.name || '';
                  return (
                    !charSelectorQuery.trim() ||
                    `${c.name} ${fran}`.toLowerCase().includes(charSelectorQuery.toLowerCase())
                  );
                })
                .map((c) => {
                  const fran = getFranchise(c.franchiseId);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setFeaturedCharId(c.id);
                        setCharSelectorOpen(false);
                      }}
                      className={`overflow-hidden rounded-xl border text-left transition-transform hover:-translate-y-1 ${
                        c.id === activeFeaturedChar?.id
                          ? 'border-[#d8a3ad] bg-[#301e29]'
                          : 'border-[#4b3340] bg-[#261923] hover:border-[#c27d91]'
                      }`}
                    >
                      <div className="aspect-[3/4] bg-[#170e14]">
                        {getCharacterCoverUrl(c.id) ? (
                          <AssetImage
                            src={getCharacterCoverUrl(c.id)}
                            alt={c.name}
                            framing="character-card"
                            faceFocus={getCharacterCoverAsset(c.id)?.faceFocus}
                          />
                        ) : (
                          <CharacterMonogramPortrait name={c.name} subtitle={fran?.name} />
                        )}
                      </div>
                      <div className="p-3">
                        <div className="font-serif-display text-lg">{c.name}</div>
                        <div className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#b99eaa]">
                          {fran?.name}
                        </div>
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* 5-SLOT GALLERY ARRANGEMENT SLIDE-OVER PANEL */}
      {arrangementOpen && activeFeaturedChar && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setArrangementOpen(false);
          }}
        >
          <aside className="h-full w-full max-w-md overflow-y-auto border-l border-[#795062] bg-[#21151d] p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-mono-tabular text-[10px] tracking-[0.2em] text-[#e6c9a0]">
                  PERSONAL CURATION
                </div>
                <h2 className="font-serif-display mt-1 text-2xl">Gallery arrangement</h2>
                <div className="text-xs text-[#b69da7]">
                  {activeFeaturedChar.name} ·{' '}
                  {getFranchise(activeFeaturedChar.franchiseId)?.name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setArrangementOpen(false)}
                className="grid h-9 w-9 place-items-center rounded-full border border-[#62404e] bg-[#2a1a24] text-lg text-[#e9d6dc]"
              >
                ×
              </button>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[#b69da7]">
              Each slot matches its assigned Full Preset automatically or uses any artwork belonging
              to {activeFeaturedChar.name}. Empty slots stay honestly empty if no match exists.
            </p>

            <div className="mt-4 rounded-xl border border-[#49303d] bg-[#281a24] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-[#f4e9e7]">Level Preset Sync</div>
                  <div className="mt-0.5 text-[10px] text-[#ad929e]">
                    Automatically matches all slots to presets at the selected level and saves your choice.
                  </div>
                </div>
                <select
                  aria-label="Configure Gallery Level Preset"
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
                  className="na-select rounded border border-[#674453] bg-[#1a1118] px-2.5 py-1.5 text-[11px] text-[#ead9df]"
                >
                  <option value="">All Levels</option>
                  {Array.from({ length: 20 }, (_, i) => i + 1).map((lvl) => (
                    <option key={lvl} value={String(lvl)}>
                      Level {String(lvl).padStart(2, '0')}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {showcaseSlots.map((slot) => {
                const label = slot.slotIndex === 0 ? 'Main image' : `Side image ${slot.slotIndex}`;
                return (
                  <div
                    key={slot.slotIndex}
                    className="rounded-xl border border-[#49303d] bg-[#281a24] p-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <b className="text-xs">{label}</b>
                      <span className="font-mono-tabular text-[9px] tracking-[0.14em] text-[#e6c9a0]">
                        {slot.config.mode === 'auto'
                          ? 'AUTO MATCH'
                          : slot.config.mode === 'manual'
                          ? 'MANUAL OVERRIDE'
                          : 'CLEARED'}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-[#ad929e]">
                      {slot.artwork ? slot.artwork.fileName : slot.noMatchNotice}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[#ad929e]">
                      <span>Full Preset</span>
                      <select
                        value={slot.config.presetId || ''}
                        onChange={(e) =>
                          updateArrangementSlot(activeFeaturedChar.id, slot.slotIndex, {
                            presetId: e.target.value || null,
                            mode: 'auto',
                            artworkId: null,
                          })
                        }
                        className="na-select rounded border border-[#674453] bg-[#1a1118] px-2.5 py-1 text-[11px] text-[#ead9df]"
                      >
                        <option value="">None</option>
                        {state.presets.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          updateArrangementSlot(activeFeaturedChar.id, slot.slotIndex, {
                            mode: 'auto',
                            artworkId: null,
                          })
                        }
                        className={`rounded border px-2 py-1 text-[10px] ${
                          slot.config.mode === 'auto'
                            ? 'border-[#d08ba0] bg-[#9b536c] text-white'
                            : 'border-[#674453] bg-[#35222e] text-[#e6d3d9]'
                        }`}
                      >
                        Auto Match
                      </button>
                      <button
                        type="button"
                        onClick={() => setChoosingSlotIdx(slot.slotIndex)}
                        className="rounded border border-[#674453] bg-[#35222e] px-2 py-1 text-[10px] text-[#e6d3d9]"
                      >
                        Choose Image
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateArrangementSlot(activeFeaturedChar.id, slot.slotIndex, {
                            mode: 'cleared',
                            artworkId: null,
                          })
                        }
                        className="rounded border border-[#674453] bg-[#35222e] px-2 py-1 text-[10px] text-[#e6d3d9]"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateArrangementSlot(activeFeaturedChar.id, slot.slotIndex, {
                            mode: 'auto',
                            artworkId: null,
                          })
                        }
                        className="rounded border border-[#674453] bg-[#35222e] px-2 py-1 text-[10px] text-[#e6d3d9]"
                      >
                        Reset to Auto
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => resetArrangementAllAuto(activeFeaturedChar.id)}
              className="mt-4 w-full rounded-lg border border-[#c27d91] bg-[#a85e75] py-2.5 text-xs font-medium text-white hover:bg-[#b86f85]"
            >
              ↺ Reset all to automatic
            </button>
          </aside>
        </div>
      )}

      {/* CHARACTER-SCOPED IMAGE PICKER FOR ARRANGEMENT SLOT */}
      {choosingSlotIdx !== null && activeFeaturedChar && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setChoosingSlotIdx(null);
          }}
        >
          <div className="max-h-[86vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#795062] bg-[linear-gradient(145deg,#281923,#1c1219)] p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <div className="font-mono-tabular text-[10px] tracking-[0.2em] text-[#e6c9a0]">
                  MANUAL GALLERY OVERRIDE
                </div>
                <h3 className="font-serif-display mt-1 text-2xl">
                  Choose {choosingSlotIdx === 0 ? 'main image' : `side image ${choosingSlotIdx}`}
                </h3>
                <p className="mt-0.5 text-xs text-[#b69da7]">
                  Scoped strictly to {activeFeaturedChar.name}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChoosingSlotIdx(null)}
                className="grid h-9 w-9 place-items-center rounded-full border border-[#62404e] bg-[#2a1a24] text-lg text-[#e9d6dc]"
              >
                ×
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {state.artworks
                .filter((a) => a.characterId === activeFeaturedChar.id)
                .map((art) => (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => {
                      updateArrangementSlot(activeFeaturedChar.id, choosingSlotIdx, {
                        mode: 'manual',
                        artworkId: art.id,
                      });
                      setChoosingSlotIdx(null);
                    }}
                    className="overflow-hidden rounded-xl border border-[#4b3340] bg-[#261923] text-left hover:border-[#d58b9c]"
                  >
                    <div className="h-40 bg-[#170e14]">
                      <AssetImage src={art.imageUrl} alt={art.fileName} framing="contain" />
                    </div>
                    <div className="p-2.5 text-xs font-medium text-[#f4e9e7]">
                      {art.fileName}
                    </div>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* IMMERSIVE ARTWORK VIEWER */}
      {viewerState && currentViewerArt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#080509]/95 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeViewer();
          }}
        >
          <div className="grid max-h-[90vh] w-full max-w-5xl grid-cols-1 overflow-hidden rounded-2xl border border-[#795062] bg-[#21151d] lg:grid-cols-[1.5fr_0.85fr]">
            <div className="relative flex h-[50vh] items-center justify-center bg-[#130b11] p-4 lg:h-[78vh]">
              <AssetImage
                src={currentViewerArt.imageUrl}
                alt={currentViewerArt.fileName}
                framing="contain"
              />
              {viewerState.items.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous artwork"
                    onClick={() =>
                      setViewerState((v) =>
                        v
                          ? { ...v, index: (v.index - 1 + v.items.length) % v.items.length }
                          : null
                      )
                    }
                    className="absolute left-3 top-1/2 grid h-12 w-10 -translate-y-1/2 place-items-center rounded-xl border border-white/30 bg-[#1b101b]/80 text-white hover:border-[#e6c9a0]"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next artwork"
                    onClick={() =>
                      setViewerState((v) =>
                        v ? { ...v, index: (v.index + 1) % v.items.length } : null
                      )
                    }
                    className="absolute right-3 top-1/2 grid h-12 w-10 -translate-y-1/2 place-items-center rounded-xl border border-white/30 bg-[#1b101b]/80 text-white hover:border-[#e6c9a0]"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>

            <div className="flex flex-col overflow-y-auto p-6">
              <div className="flex items-start justify-between">
                <span className="font-mono-tabular text-[10px] tracking-[0.2em] text-[#e6c9a0]">
                  IMMERSIVE ARTWORK VIEWER
                </span>
                <button
                  ref={viewerCloseBtnRef}
                  type="button"
                  aria-label="Close artwork viewer"
                  onClick={closeViewer}
                  className="grid h-8 w-8 place-items-center rounded-full border border-[#62404e] text-lg text-white hover:bg-[#392330]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <h2 className="font-serif-display mt-3 text-3xl font-medium">
                {currentViewerArt.fileName}
              </h2>

              <div className="mt-4 space-y-2 font-mono-tabular text-[11px] text-[#b69da7]">
                <div>
                  CHARACTER:{' '}
                  <span className="text-[#f4e9e7]">
                    {getCharacter(currentViewerArt.characterId)?.name || '—'}
                  </span>
                </div>
                <div>
                  WORLD:{' '}
                  <span className="text-[#f4e9e7]">
                    {getFranchise(currentViewerArt.franchiseId)?.name || '—'}
                  </span>
                </div>
                <div>
                  FULL PRESET:{' '}
                  <span className="text-[#e6c9a0]">
                    {getPreset(currentViewerArt.matchedPresetId)?.title || 'Unmatched'}
                  </span>
                </div>
                <div>
                  LEVEL:{' '}
                  <span className="text-[#f4e9e7]">
                    {getArtworkLevel(currentViewerArt) !== null
                      ? String(getArtworkLevel(currentViewerArt)).padStart(2, '0')
                      : '—'}
                  </span>
                </div>
                <div>
                  INDEX:{' '}
                  <span>
                    {String(viewerState.index + 1).padStart(2, '0')} OF{' '}
                    {String(viewerState.items.length).padStart(2, '0')}
                  </span>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    closeViewer();
                    triggerQuickGen(currentViewerArt.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#c27d91] bg-[#a85e75] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#b86f85]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Quick Gen
                </button>
                <button
                  type="button"
                  onClick={() => toggleFavorite(currentViewerArt.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#795062] bg-[#392330] px-4 py-2.5 text-xs text-[#f5e8e8] hover:bg-[#4b2b3b]"
                >
                  <Heart
                    className={`h-3.5 w-3.5 ${
                      state.favorites.includes(currentViewerArt.id)
                        ? 'fill-current text-[#d58b9c]'
                        : ''
                    }`}
                  />
                  {state.favorites.includes(currentViewerArt.id) ? 'Favorited' : 'Favorite'}
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreenOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#795062] bg-[#281923] px-4 py-2.5 text-xs text-[#f5e8e8] hover:border-[#e6c9a0]"
                >
                  <Maximize2 className="h-3.5 w-3.5 text-[#e6c9a0]" />
                  Full Screen
                </button>
              </div>
            </div>
          </div>
        </div>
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

      {/* Collection Modals */}
      <ConfirmModal
        open={newColOpen}
        theme="velvet"
        title="New Collection"
        description="Name your curated artwork collection."
        confirmLabel="Create Collection"
        inputLabel="Collection Name"
        inputPlaceholder="e.g. Velvet Portraits"
        onConfirm={(name) => {
          setNewColOpen(false);
          if (name) {
            createCollection(name);
            setRoute('saved');
            setSavedTab('collections');
          }
        }}
        onCancel={() => setNewColOpen(false)}
      />

      <ConfirmModal
        open={Boolean(renameCol)}
        theme="velvet"
        title="Rename Collection"
        description="Update the display name of this collection."
        confirmLabel="Save Name"
        inputLabel="Collection Name"
        inputDefaultValue={renameCol?.name || ''}
        onConfirm={(name) => {
          if (renameCol && name) renameCollection(renameCol.id, name);
          setRenameCol(null);
        }}
        onCancel={() => setRenameCol(null)}
      />

      <ConfirmModal
        open={Boolean(deleteColId)}
        theme="velvet"
        title="Delete Collection?"
        description="This deletes only the collection grouping. Your artwork assets remain safe in the shared library."
        confirmLabel="Delete Collection"
        danger
        onConfirm={() => {
          if (deleteColId) deleteCollection(deleteColId);
          setDeleteColId(null);
        }}
        onCancel={() => setDeleteColId(null)}
      />
    </div>
  );
}
