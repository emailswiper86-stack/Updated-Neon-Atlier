import React, { useEffect, useMemo, useState } from 'react';
import {
  Asterisk,
  ChevronDown,
  Database,
  Eye,
  EyeOff,
  Heart,
  Layers,
  LayoutGrid,
  Menu,
  Pin,
  Settings,
  Smartphone,
  Sparkles,
  Upload,
  User,
  X,
} from 'lucide-react';
import { StudioRoute } from '../../types';
import { useAtelierStore } from '../../store/useAtelierStore';
import { isEditableKeyboardTarget, matchesKeyboardShortcut } from '../../utils/hideImagesShortcut';
import { AssetImage } from '../shared/AssetImage';
import { AssetManagerView } from './AssetManagerView';
import { CategoryViews } from './CategoryViews';
import { ComposerView } from './ComposerView';
import { ImportView } from './ImportView';
import { MultiComposerView } from './MultiComposerView';
import { SettingsView } from './SettingsView';

const ROUTE_TITLES: Record<StudioRoute, string> = {
  composer: 'Composer',
  multi: 'Multi-Composer',
  assets: 'Asset Manager',
  characters: 'Characters',
  presets: 'Full Presets',
  pinned: 'Pinned',
  favorites: 'Favorites',
  collections: 'Collections',
  poses: 'Poses',
  attires: 'Attires',
  bpe: 'Body + Pose + Expression',
  backgrounds: 'BG + Lighting',
  import: 'Import / Export',
  settings: 'Settings',
};

export function FoundryStudio() {
  const {
    state,
    studioRoute,
    setStudioRoute,
    setExperience,
    getCharacter,
    getFranchise,
    selectComposerCharacter,
    selectComposerPreset,
    updatePreferences,
  } = useAtelierStore();

  const [globalSearch, setGlobalSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const hideImagesActive = Boolean(state.preferences.hideImagesActive);
  const hideImagesButtonVisible = state.preferences.hideImagesButtonVisible !== false;
  const hideImagesShortcut = state.preferences.hideImagesShortcut ?? 'Ctrl+Shift+H';

  useEffect(() => {
    if (!hideImagesShortcut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (isEditableKeyboardTarget(e.target)) return;
      if (!matchesKeyboardShortcut(e, hideImagesShortcut)) return;
      e.preventDefault();
      updatePreferences({ hideImagesActive: !state.preferences.hideImagesActive });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hideImagesShortcut, state.preferences.hideImagesActive, updatePreferences]);

  const posesCount = useMemo(
    () =>
      state.artworks.filter(
        (a) => a.category === 'Poses' || (a.matchedPresetId !== null && a.fourBlocks.bpe.trim())
      ).length,
    [state.artworks]
  );

  // Global search card suggestions showing thumbnails + metadata
  const globalCardResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{
      id: string;
      title: string;
      subtitle: string;
      imageUrl: string;
      framing: 'character' | 'contain';
      faceFocus?: { x: number; y: number };
      onClick: () => void;
    }> = [];

    for (const ch of state.characters) {
      const fran = getFranchise(ch.franchiseId)?.name || '';
      if (`${ch.name} ${fran}`.toLowerCase().includes(q)) {
        const covArt =
          state.artworks.find((a) => a.id === ch.coverArtworkId) ||
          state.artworks.find((a) => a.characterId === ch.id) ||
          null;
        results.push({
          id: ch.id,
          title: ch.name,
          subtitle: `${fran} · Character`,
          imageUrl: covArt?.imageUrl || '',
          framing: 'character',
          faceFocus: covArt?.faceFocus,
          onClick: () => {
            selectComposerCharacter(ch.id);
            setStudioRoute('composer');
          },
        });
      }
    }

    for (const pr of state.presets) {
      if (`${pr.title} ${pr.bpe}`.toLowerCase().includes(q)) {
        results.push({
          id: pr.id,
          title: pr.title,
          subtitle: `Full Preset · LVL ${pr.level}`,
          imageUrl: pr.imageUrl,
          framing: 'contain',
          onClick: () => {
            selectComposerPreset(pr.id);
            setStudioRoute('composer');
          },
        });
      }
    }

    for (const art of state.artworks) {
      const ch = getCharacter(art.characterId)?.name || '';
      if (`${art.fileName} ${ch} ${art.category}`.toLowerCase().includes(q)) {
        results.push({
          id: art.id,
          title: art.fileName,
          subtitle: `${art.category}${ch ? ` · ${ch}` : ''}`,
          imageUrl: art.imageUrl,
          framing: 'contain',
          onClick: () => setStudioRoute('assets'),
        });
      }
    }

    return results.slice(0, 8);
  }, [
    getCharacter,
    getFranchise,
    globalSearch,
    selectComposerCharacter,
    selectComposerPreset,
    setStudioRoute,
    state.artworks,
    state.characters,
    state.presets,
  ]);

  const navGroups: Array<{
    label: string;
    items: Array<{ route: StudioRoute; label: string; count?: number | string; icon: React.ReactNode }>;
  }> = [
    {
      label: 'WORKSPACE',
      items: [
        { route: 'composer', label: 'Composer', icon: <Asterisk className="h-3.5 w-3.5" /> },
        {
          route: 'multi',
          label: 'Multi-Composer',
          count: state.compositions.length,
          icon: <Layers className="h-3.5 w-3.5" />,
        },
      ],
    },
    {
      label: 'LIBRARY',
      items: [
        {
          route: 'assets',
          label: 'Asset Manager',
          count: state.artworks.length,
          icon: <LayoutGrid className="h-3.5 w-3.5" />,
        },
        {
          route: 'characters',
          label: 'Characters',
          count: state.characters.length,
          icon: <User className="h-3.5 w-3.5" />,
        },
        {
          route: 'presets',
          label: 'Full Presets',
          count: state.presets.length,
          icon: <Sparkles className="h-3.5 w-3.5" />,
        },
      ],
    },
    {
      label: 'PERSONAL',
      items: [
        {
          route: 'pinned',
          label: 'Pinned',
          count: state.pinned.length,
          icon: <Pin className="h-3.5 w-3.5" />,
        },
        {
          route: 'favorites',
          label: 'Favorites',
          count: state.favorites.length,
          icon: <Heart className="h-3.5 w-3.5" />,
        },
      ],
    },
    {
      label: 'ASSET CATEGORIES',
      items: [
        { route: 'poses', label: 'Poses', count: posesCount, icon: <Sparkles className="h-3.5 w-3.5" /> },
        {
          route: 'attires',
          label: 'Attires',
          count: state.attires.length,
          icon: <Layers className="h-3.5 w-3.5" />,
        },
        { route: 'bpe', label: 'BPE', icon: <Database className="h-3.5 w-3.5" /> },
        { route: 'backgrounds', label: 'BG + Lighting', icon: <Sparkles className="h-3.5 w-3.5" /> },
      ],
    },
    {
      label: 'TOOLS',
      items: [
        { route: 'import', label: 'Import / Export', icon: <Upload className="h-3.5 w-3.5" /> },
        { route: 'settings', label: 'Settings', icon: <Settings className="h-3.5 w-3.5" /> },
      ],
    },
  ];

  const SidebarInner = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2.5 px-2 pb-5">
        <span className="na-brand-mark" aria-hidden="true" />
        <div>
          <div className="text-xs font-bold tracking-[0.12em] text-[#edf0ee]">
            NEON ATELIER <span className="text-[#e58a42]">PRO</span>
          </div>
          <div className="font-mono-tabular text-[9px] text-[#a2adad]">FOUNDRY / STUDIO</div>
        </div>
      </div>

      {/* Browse / Studio / Mobile Mode Switch */}
      <div className="mb-4 grid grid-cols-3 gap-1 rounded-lg border border-[#3a4145] bg-[#141719] p-1">
        <button
          type="button"
          onClick={() => setExperience('browse')}
          className="rounded px-2 py-1.5 text-[11px] text-[#929b9f] hover:text-white"
        >
          Browse
        </button>
        <button
          type="button"
          onClick={() => setExperience('studio')}
          className="rounded bg-[#553522] px-2 py-1.5 text-[11px] font-medium text-[#f7d5bd]"
        >
          Studio
        </button>
        <button
          type="button"
          onClick={() => setExperience('mobile')}
          title="Open Mobile Velvet Gallery"
          className="inline-flex items-center justify-center gap-1 rounded px-2 py-1.5 text-[11px] text-[#929b9f] hover:text-white"
        >
          <Smartphone className="h-3 w-3" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto pr-1">
        {navGroups.map((group) => (
          <div key={group.label}>
            <div className="px-2 pb-1.5 font-mono-tabular text-[9px] tracking-[0.16em] text-[#818b90]">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active = studioRoute === item.route;
                return (
                  <button
                    key={item.route}
                    type="button"
                    onClick={() => {
                      setStudioRoute(item.route);
                      setMobileNavOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-left text-xs transition-colors ${
                      active
                        ? 'bg-[#34302c] font-medium text-[#f1d3bf] ring-1 ring-inset ring-[#d47745]/50'
                        : 'text-[#b7c0c2] hover:bg-[#2a3033]'
                    }`}
                  >
                    <span className={active ? 'text-[#d47745]' : 'text-[#818b90]'}>{item.icon}</span>
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.count !== undefined && (
                      <span className="font-mono-tabular text-[10px] text-[#818b90]">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 border-t border-[#3a4145] pt-3 font-mono-tabular text-[9px] text-[#818b90]">
        FOUNDRY WORKSPACE · LOCAL
      </div>
    </div>
  );

  return (
    <div
      data-na-theme="foundry"
      className="na-ui min-h-screen bg-[#171a1c] text-[#edf0ee] lg:grid lg:grid-cols-[240px_minmax(0,1fr)]"
    >
      {/* Desktop Sidebar */}
      <aside className="hidden border-r border-[#3a4145] bg-[#1b1e20] p-4 lg:sticky lg:top-0 lg:block lg:h-screen">
        <SidebarInner />
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileNavOpen(false);
          }}
        >
          <aside className="h-full w-64 border-r border-[#3a4145] bg-[#1b1e20] p-4">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="rounded border border-[#485055] p-1 text-[#d8ddde]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <SidebarInner />
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-[#3a4145] bg-[#1b1e20] px-4 lg:px-5">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open Studio menu"
            className="rounded border border-[#485055] bg-[#2a3033] p-1.5 text-[#d8ddde] lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>

          <span className="font-mono-tabular text-[10px] tracking-[0.13em] text-[#d47745]">
            FOUNDRY
          </span>
          <span className="hidden truncate text-xs text-[#aab2b5] sm:inline">
            / {['composer', 'multi'].includes(studioRoute) ? 'Workspace' : 'Library'} /{' '}
            <strong className="font-semibold text-[#e7e9e8]">{ROUTE_TITLES[studioRoute]}</strong>
          </span>

          {/* Global Search with Card Suggestions */}
          <div className="relative ml-auto w-full max-w-xs">
            <input
              type="search"
              value={globalSearch}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => {
                setGlobalSearch(e.target.value);
                setSearchFocused(true);
              }}
              placeholder="Search files, characters, presets…"
              className="w-full rounded border border-[#41494d] bg-[#111416] px-3 py-1.5 text-xs text-white outline-none focus:border-[#d47745]"
            />
            {searchFocused && globalCardResults.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-80 overflow-y-auto rounded-md border border-[#485055] bg-[#1b1e20] shadow-2xl">
                {globalCardResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setSearchFocused(false);
                      res.onClick();
                    }}
                    className="flex w-full items-center gap-2.5 border-b border-[#2b3135] px-3 py-2 text-left hover:bg-[#2a3033]"
                  >
                    {!hideImagesActive && (
                      <div className="h-9 w-8 shrink-0 overflow-hidden rounded bg-[#141719]">
                        <AssetImage
                          src={res.imageUrl}
                          alt={res.title}
                          framing={res.framing}
                          faceFocus={res.faceFocus}
                        />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-[#e7e9e8]">{res.title}</div>
                      <div className="truncate font-mono-tabular text-[10px] text-[#929b9f]">
                        {res.subtitle}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {hideImagesButtonVisible && (
            <button
              type="button"
              data-testid="studio-hide-images-btn"
              aria-pressed={hideImagesActive}
              onClick={() => updatePreferences({ hideImagesActive: !hideImagesActive })}
              title={
                hideImagesShortcut
                  ? `${hideImagesActive ? 'Show' : 'Hide'} all Studio images (${hideImagesShortcut})`
                  : `${hideImagesActive ? 'Show' : 'Hide'} all Studio images`
              }
              className={`inline-flex shrink-0 items-center gap-1.5 rounded border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                hideImagesActive
                  ? 'border-[#e58a42] bg-[#553522] text-[#f7d5bd]'
                  : 'border-[#485055] bg-[#2a3033] text-[#d8ddde] hover:border-[#e58a42] hover:text-white'
              }`}
            >
              {hideImagesActive ? (
                <>
                  <Eye className="h-3.5 w-3.5 text-[#e58a42]" />
                  <span>Show Images</span>
                </>
              ) : (
                <>
                  <EyeOff className="h-3.5 w-3.5 text-[#e58a42]" />
                  <span>Hide Images</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setExperience('browse')}
            className="hidden shrink-0 items-center gap-1 rounded border border-[#485055] bg-[#2a3033] px-2.5 py-1.5 text-[11px] text-[#d9c09a] hover:bg-[#343b3f] sm:inline-flex"
          >
            Velvet Browse
            <ChevronDown className="h-3 w-3 -rotate-90" />
          </button>
        </header>

        {/* Active Studio Route Content */}
        <main className="min-w-0 flex-1">
          {studioRoute === 'composer' && <ComposerView />}
          {studioRoute === 'multi' && <MultiComposerView />}
          {studioRoute === 'assets' && <AssetManagerView globalSearch={globalSearch} />}
          {studioRoute === 'import' && <ImportView />}
          {studioRoute === 'settings' && <SettingsView />}
          {(studioRoute === 'characters' ||
            studioRoute === 'presets' ||
            studioRoute === 'pinned' ||
            studioRoute === 'favorites' ||
            studioRoute === 'collections' ||
            studioRoute === 'poses' ||
            studioRoute === 'attires' ||
            studioRoute === 'bpe' ||
            studioRoute === 'backgrounds') && (
            <CategoryViews route={studioRoute} globalSearch={globalSearch} />
          )}
        </main>
      </div>
    </div>
  );
}
