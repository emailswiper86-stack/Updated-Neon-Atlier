export type AssetCategory =
  | 'Character Artwork'
  | 'Attire'
  | 'Full Preset'
  | 'Poses'
  | 'BPE'
  | 'BG + Lighting'
  | 'Quality';

export type MatchStatus = 'matched' | 'ambiguous' | 'unmatched';

export type ExperienceMode = 'studio' | 'browse' | 'mobile';

export type StudioRoute =
  | 'composer'
  | 'multi'
  | 'assets'
  | 'characters'
  | 'presets'
  | 'pinned'
  | 'favorites'
  | 'collections'
  | 'poses'
  | 'attires'
  | 'bpe'
  | 'backgrounds'
  | 'import'
  | 'settings';

export interface FourBlocks {
  quality: string;
  characterAttire: string;
  bpe: string;
  bgLighting: string;
}

export interface SourceMetadata {
  positivePrompt: string;
  negativePrompt: string;
  model: string;
  sampler: string;
  steps: string;
  cfg: string;
  seed: string;
  scheduler: string;
  rawPromptJson: string;
  rawWorkflowJson: string;
  extractionStatus: 'success' | 'partial' | 'none' | 'error';
  extractionNote: string;
}

export interface Franchise {
  id: string;
  name: string;
  kind: string;
  description: string;
  createdAt: string;
}

export interface Character {
  id: string;
  franchiseId: string;
  name: string;
  characterTags: string; // Strictly Character-only prompt tags; never permanently merged with separated Attire
  subtitle: string;
  description: string;
  accent: string;
  coverArtworkId: string | null;
  createdAt: string;
}

export interface Attire {
  id: string;
  characterId: string; // Attire ownership strictly belongs to one Character
  name: string;
  attireTags: string;
  isOriginal: boolean;
  sourceArtworkId: string | null;
  patternId: string | null;
  createdAt: string;
}

export interface FullPreset {
  id: string;
  title: string;
  groupKey: string; // Normalized base title for folder grouping (e.g., "standing" for "Standing 1", "standing 2")
  imageUrl: string;
  quality: string;
  bpe: string;
  bgLighting: string;
  level: number; // Configurable 1..20
  priorityRank: number; // Lower number = higher priority
  createdAt: string;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  franchiseId?: string | null;
  characterId?: string | null;
  presetGroupKey?: string | null;
  createdAt: string;
}

export interface FocalPoint {
  x: number; // Percentage 0..100
  y: number; // Percentage 0..100
  zoom?: number; // Crop framing zoom multiplier (1.0..3.5)
}

export interface ArtworkAsset {
  id: string;
  fileName: string;
  fileHash: string;
  mimeType: string;
  fileSize: number;
  width: number;
  height: number;
  imageUrl: string;
  blobKey: string | null;
  category: AssetCategory;
  folderId: string | null;
  franchiseId: string | null;
  characterId: string | null;
  attireId: string | null;
  matchedPresetId: string | null;
  matchStatus: MatchStatus;
  ambiguousPresetIds: string[];
  manualLevel: number | null;
  isLevelOverridden: boolean;
  sourceMetadata: SourceMetadata;
  fourBlocks: FourBlocks;
  tags: string[];
  faceFocus?: FocalPoint;
  attireFocus?: FocalPoint;
  faceFocusConfidence?: 'high' | 'medium' | 'low';
  createdAt: string;
  updatedAt: string;
}

export interface RecognitionPattern {
  id: string;
  name: string;
  normalizedTags: string[];
  examplePrompt: string;
  createdAt: string;
}

export interface Composition {
  id: string;
  title: string;
  characterId: string | null;
  attireId: string | null;
  originalAttireEnabled: boolean;
  characterWeighted?: boolean;
  characterWeight?: number;
  presetId: string | null;
  fourBlocks: FourBlocks;
  createdAt: string;
  updatedAt: string;
}

export interface UserCollection {
  id: string;
  name: string;
  artworkIds: string[];
  createdAt: string;
}

export interface GallerySlotConfig {
  mode: 'auto' | 'manual' | 'cleared';
  presetId: string | null;
  artworkId: string | null;
}

export interface AppPreferences {
  activeExperience: ExperienceMode;
  hiddenLevels: number[];
  showLevelBadges: boolean;
  presetPriorityEnabled: boolean;
  assetViewMode: 'grid' | 'list' | 'details';
  maxLevel: number;
  browseLevelPreset?: number | null;
  hideImagesActive?: boolean;
  hideImagesShortcut?: string;
  hideImagesButtonVisible?: boolean;
}

export interface ComposerDraft {
  characterId: string | null;
  attireId: string | null;
  originalAttireEnabled: boolean;
  characterWeighted?: boolean;
  characterWeight?: number;
  presetId: string | null;
  fourBlocks: FourBlocks;
  activeCompositionId: string | null;
  quickGenSourceArtworkId: string | null;
  quickGenNotice: string | null;
  dirty: boolean;
}

export interface QuickGenHandoff {
  artworkId: string;
  characterId: string | null;
  attireId: string | null;
  presetId: string | null;
  fourBlocks: FourBlocks;
  incompleteNotice: string | null;
}

export interface CanonicalLibraryState {
  franchises: Franchise[];
  characters: Character[];
  attires: Attire[];
  presets: FullPreset[];
  folders: Folder[];
  artworks: ArtworkAsset[];
  patterns: RecognitionPattern[];
  compositions: Composition[];
  favorites: string[];
  pinned: string[];
  collections: UserCollection[];
  arrangements: Record<string, GallerySlotConfig[]>; // Keyed by characterId, 5 slots each
  preferences: AppPreferences;
  composerDraft: ComposerDraft;
  lastModifiedAt?: string;
}

export interface LibraryBackupPayload {
  app: 'Neon Atelier PRO';
  kind: 'full-library-backup';
  version: 1;
  exportedAt: string;
  library: CanonicalLibraryState;
  embeddedBlobs?: Record<string, string>; // blobKey -> dataURL
}

export interface CompositionBackupPayload {
  app: 'Neon Atelier PRO';
  kind: 'multi-composer-backup';
  version: 1;
  exportedAt: string;
  compositions: Composition[];
}

export interface StandardAssetExportPayload {
  app: 'Neon Atelier PRO';
  kind: 'standard-asset-library';
  version: 1;
  exportedAt: string;
  assets: {
    franchises: Franchise[];
    characters: Character[];
    attires: Attire[];
    presets: FullPreset[];
    folders: Folder[];
    artworks: ArtworkAsset[];
    compositions: Composition[];
    favorites: string[];
    pinned: string[];
    collections: UserCollection[];
    arrangements: Record<string, GallerySlotConfig[]>;
  };
  embeddedBlobs?: Record<string, string>;
}

