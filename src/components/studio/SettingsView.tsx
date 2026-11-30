import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Download,
  Eye,
  EyeOff,
  Flame,
  Keyboard,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { DB_SCHEMA_VERSION, getStorageEstimateInfo } from '../../db/indexedDb';
import { useAtelierStore } from '../../store/useAtelierStore';
import { ClassifiedJsonImport, classifyJsonImportPayload } from '../../utils/backupImport';
import { formatKeyboardShortcut } from '../../utils/hideImagesShortcut';
import { ConfirmModal } from '../shared/ConfirmModal';

export function SettingsView() {
  const {
    state,
    exportFullLibraryBackup,
    importFullLibraryBackup,
    importStandardAssetLibrary,
    importCompositionsBackup,
    clearPreferencesOnly,
    updatePreferences,
    deleteRecognitionPattern,
    nukeAssetLibrary,
    resetEntireApplication,
    showToast,
  } = useAtelierStore();

  const [storageInfo, setStorageInfo] = useState({
    usageBytes: 0,
    quotaBytes: 0,
    dbName: 'NeonAtelierDB',
  });
  const [pendingJsonImport, setPendingJsonImport] = useState<ClassifiedJsonImport | null>(null);
  const [confirmClearPrefs, setConfirmClearPrefs] = useState(false);
  const [deletePatternId, setDeletePatternId] = useState<string | null>(null);
  const [nukeStepOneOpen, setNukeStepOneOpen] = useState(false);
  const [nukeStepTwoOpen, setNukeStepTwoOpen] = useState(false);
  const [factoryResetOpen, setFactoryResetOpen] = useState(false);
  const [recordingShortcut, setRecordingShortcut] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const hideImagesActive = Boolean(state.preferences.hideImagesActive);
  const hideImagesButtonVisible = state.preferences.hideImagesButtonVisible !== false;
  const hideImagesShortcut = state.preferences.hideImagesShortcut ?? 'Ctrl+Shift+H';

  useEffect(() => {
    getStorageEstimateInfo().then(setStorageInfo).catch(() => {});
  }, [state.artworks.length, state.franchises.length]);

  const handleSelectBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onerror = () => {
      showToast('Failed to read the selected JSON file.');
    };
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        const classified = classifyJsonImportPayload(parsed);
        setPendingJsonImport(classified);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Invalid JSON backup file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="mx-auto max-w-[1100px] px-5 py-6 pb-16">
      <div className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#e58a42]">
        TOOLS / SETTINGS & LOCAL DATABASE
      </div>
      <h1 className="mt-1 text-2xl font-semibold text-[#edf0ee]">Settings & Storage</h1>
      <p className="mt-1 text-xs text-[#a2adad]">
        Local-first persistence powered by IndexedDB ({storageInfo.dbName}). No cloud sync or
        external server storage is active.
      </p>

      {/* Live Canonical Library Counts */}
      <div className="na-surface mt-5 p-5">
        <div className="flex items-center gap-2 font-mono-tabular text-[11px] uppercase tracking-wider text-[#d5b89a]">
          <Database className="h-4 w-4 text-[#e58a42]" />
          CANONICAL DATABASE METRICS ({storageInfo.dbName})
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Franchises / Worlds', state.franchises.length],
            ['Characters', state.characters.length],
            ['Artwork & Assets', state.artworks.length],
            ['Attire Records', state.attires.length],
            ['Full Presets', state.presets.length],
            ['Folders', state.folders.length],
            ['Saved Compositions', state.compositions.length],
            ['Favorites / Collections', `${state.favorites.length} / ${state.collections.length}`],
          ].map(([label, val]) => (
            <div
              key={String(label)}
              className="rounded-lg border border-[#3a4145] bg-[#171a1c] p-3"
            >
              <div className="text-[11px] text-[#a2adad]">{label}</div>
              <div className="mt-1 font-mono-tabular text-lg font-semibold text-[#edf0ee]">
                {val}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#3a4145] pt-3 font-mono-tabular text-[11px] text-[#a2adad]">
          <span>
            Estimated browser storage used:{' '}
            {storageInfo.usageBytes > 0
              ? `${(storageInfo.usageBytes / (1024 * 1024)).toFixed(2)} MB`
              : 'Local IndexedDB active'}
          </span>
          <span>Schema Version: {DB_SCHEMA_VERSION} · Canonical Relationships Active</span>
        </div>
      </div>

      {/* Display Preferences */}
      <div className="na-surface mt-4 p-5">
        <h2 className="text-sm font-semibold text-[#edf0ee]">Display & Level Preferences</h2>
        <div className="mt-3 space-y-2.5 text-xs text-[#edf0ee]">
          <label className="flex cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              checked={state.preferences.showLevelBadges}
              onChange={(e) => updatePreferences({ showLevelBadges: e.target.checked })}
              className="accent-[#e58a42]"
            />
            Show Level badges on Artwork cards (1–20)
          </label>
          <label className="flex cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              checked={state.preferences.presetPriorityEnabled}
              onChange={(e) => updatePreferences({ presetPriorityEnabled: e.target.checked })}
              className="accent-[#e58a42]"
            />
            Enable Full Preset Priority ordering by default
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#3a4145] pt-3.5">
          <div>
            <button
              type="button"
              onClick={() => setConfirmClearPrefs(true)}
              className="na-button na-button--quiet"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear UI Preferences Only
            </button>
            <p className="mt-1.5 text-[11px] text-[#879092]">
              Resets display toggles, level visibility, and view modes. Preserves your entire asset
              library and learned recognition patterns.
            </p>
          </div>
          <a
            href="/favicon.ico"
            download="neon-atelier-pro.ico"
            className="na-button inline-flex items-center gap-1.5 no-underline"
          >
            <Download className="h-3.5 w-3.5 text-[#e58a42]" />
            Download App Icon (.ico)
          </a>
        </div>
      </div>

      {/* Studio Global Hide Images Mode */}
      <div className="na-surface mt-4 p-5" data-testid="hide-images-settings-panel">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 font-mono-tabular text-[11px] uppercase tracking-wider text-[#d5b89a]">
              {hideImagesActive ? (
                <EyeOff className="h-4 w-4 text-[#e58a42]" />
              ) : (
                <Eye className="h-4 w-4 text-[#e58a42]" />
              )}
              STUDIO GLOBAL HIDE IMAGES MODE
            </div>
            <p className="mt-1 text-xs text-[#a2adad]">
              Visually hide and restore all image cards across every Studio tab without deleting,
              filtering, or changing any folders or stored assets.
            </p>
          </div>
          <button
            type="button"
            onClick={() => updatePreferences({ hideImagesActive: !hideImagesActive })}
            className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium transition-colors ${
              hideImagesActive
                ? 'border-[#e58a42] bg-[#553522] text-[#f7d5bd]'
                : 'border-[#485055] bg-[#2a3033] text-[#d8ddde] hover:border-[#e58a42]'
            }`}
          >
            {hideImagesActive ? (
              <>
                <Eye className="h-3.5 w-3.5" />
                Images Hidden (Click to Show)
              </>
            ) : (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                Images Visible (Click to Hide)
              </>
            )}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[#3a4145] pt-4 md:grid-cols-2">
          <div>
            <label
              htmlFor="hide-images-shortcut-input"
              className="flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-wider text-[#d9c09a]"
            >
              <Keyboard className="h-3.5 w-3.5 text-[#e58a42]" />
              KEYBOARD SHORTCUT (SINGLE KEY OR COMBINATION)
            </label>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input
                id="hide-images-shortcut-input"
                data-testid="hide-images-shortcut-input"
                data-shortcut-recorder="true"
                type="text"
                readOnly
                value={
                  recordingShortcut
                    ? 'Press any key or combo…'
                    : hideImagesShortcut || 'Unassigned'
                }
                onFocus={() => setRecordingShortcut(true)}
                onBlur={() => setRecordingShortcut(false)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setRecordingShortcut(false);
                    e.currentTarget.blur();
                    return;
                  }
                  if (e.key === 'Tab') return;
                  e.preventDefault();
                  e.stopPropagation();
                  const formatted = formatKeyboardShortcut(e.nativeEvent);
                  if (formatted) {
                    updatePreferences({ hideImagesShortcut: formatted });
                    setRecordingShortcut(false);
                    e.currentTarget.blur();
                    showToast(`Hide Images shortcut set to ${formatted}`);
                  }
                }}
                aria-label="Hide Images keyboard shortcut"
                className={`w-56 cursor-pointer rounded border px-3 py-1.5 font-mono-tabular text-xs outline-none ${
                  recordingShortcut
                    ? 'border-[#e58a42] bg-[#302720] text-[#f7d5bd]'
                    : 'border-[#41494d] bg-[#171a1c] text-[#edf0ee] focus:border-[#e58a42]'
                }`}
              />
              <button
                type="button"
                onClick={() => updatePreferences({ hideImagesShortcut: '' })}
                className="rounded border border-[#485055] bg-[#2a3033] px-2.5 py-1.5 text-[11px] text-[#d8ddde] hover:text-white"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => {
                  updatePreferences({ hideImagesShortcut: 'Ctrl+Shift+H' });
                  showToast('Reset Hide Images shortcut to Ctrl+Shift+H');
                }}
                className="rounded border border-[#485055] bg-transparent px-2.5 py-1.5 text-[11px] text-[#a2adad] hover:text-white"
              >
                Reset Default
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-[#879092]">
              Click the box and press a key (e.g. F9, H) or combo (e.g. Ctrl+Shift+H). Ignored while
              typing in search bars, text fields, or prompt editors.
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-lg border border-[#3a4145] bg-[#171a1c] p-3.5">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#edf0ee]">
              <input
                data-testid="hide-images-button-toggle"
                type="checkbox"
                checked={hideImagesButtonVisible}
                onChange={(e) =>
                  updatePreferences({ hideImagesButtonVisible: e.target.checked })
                }
                className="mt-0.5 accent-[#e58a42]"
              />
              <span>
                <span className="font-medium">Show on-screen Hide Images button near search bar</span>
                <span className="mt-1 block text-[11px] text-[#879092]">
                  When disabled, the topbar button is removed cleanly from Studio while your keyboard
                  shortcut stays active across every tab.
                </span>
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* Learned Attire Recognition Knowledge (explicitly separated from standard asset Import/Export) */}
      <div className="na-surface mt-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 font-mono-tabular text-[11px] uppercase tracking-wider text-[#d5b89a]">
              <Sparkles className="h-4 w-4 text-[#e58a42]" />
              ATTIRE RECOGNITION KNOWLEDGE ({state.patterns.length})
            </div>
            <p className="mt-1 text-xs text-[#a2adad]">
              Persistent tag-sequence knowledge used during import to separate clothing from
              Character identity. Recognition patterns are excluded from standard asset
              Import/Export and are preserved during Nuke Mode.
            </p>
          </div>
        </div>

        {state.patterns.length === 0 ? (
          <div className="mt-3 rounded-lg border border-dashed border-[#3a4145] bg-[#171a1c] p-4 text-xs text-[#879092]">
            No learned Attire recognition patterns saved yet. You can teach patterns when
            separating Attire tags during image import.
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
            {state.patterns.map((p) => (
              <div
                key={p.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-[#3a4145] bg-[#171a1c] p-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#edf0ee]">{p.name}</div>
                  <div className="mt-1 break-words font-mono-tabular text-[10px] text-[#a2adad]">
                    {p.normalizedTags.join(', ')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDeletePatternId(p.id)}
                  title="Delete recognition pattern"
                  className="text-[#879092] hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Disaster Recovery Backup & Restore */}
      <div className="na-surface mt-4 p-5">
        <h2 className="text-sm font-semibold text-[#edf0ee]">Full Disaster Backup & Recovery</h2>
        <p className="mt-1 text-xs text-[#a2adad]">
          Full snapshot backup for system migration or recovery (includes embedded imported images,
          Attire ownership, folders, compositions, Velvet arrangements, and learned recognition
          knowledge). For ordinary asset transfers without learned patterns, use Import / Export.
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={exportFullLibraryBackup}
            className="na-button na-button--primary"
          >
            <Download className="h-3.5 w-3.5" />
            Export Full Backup
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="na-button"
          >
            <Upload className="h-3.5 w-3.5" />
            Restore Full Backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json,text/json"
            hidden
            onChange={handleSelectBackupFile}
          />
        </div>
      </div>

      {/* Nuke Mode & Factory Reset — Clearly Separated Destructive Zone */}
      <div className="mt-4 rounded-xl border border-red-500/40 bg-[#22191c] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-red-400" />
            <h2 className="text-sm font-semibold text-[#edf0ee]">
              Nuke Mode — Clear Asset Library
            </h2>
          </div>
          <span className="na-chip na-chip--danger">DESTRUCTIVE · 2-STEP CONFIRMATION</span>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[#d4b8be]">
          Activating <strong>Nuke Mode</strong> permanently deletes all stored artwork, image blobs,
          characters, franchises, attires, full presets, folders, compositions, collections,
          favorites, and showcase arrangements so you can discard placeholder data or start a
          clean library from scratch.
        </p>

        <div className="mt-3 grid grid-cols-1 gap-2.5 rounded-lg border border-red-500/25 bg-[#171114] p-3 text-[11px] sm:grid-cols-2">
          <div>
            <div className="font-mono-tabular text-[10px] font-semibold uppercase tracking-wider text-red-300">
              PERMANENTLY REMOVED BY NUKE MODE
            </div>
            <ul className="mt-1 space-y-0.5 text-[#c9b4b8]">
              <li>• All Artwork &amp; embedded image blobs</li>
              <li>• All Characters, Franchises, Attires &amp; Full Presets</li>
              <li>• All Folders, Compositions, Collections &amp; Favorites</li>
            </ul>
          </div>
          <div>
            <div className="font-mono-tabular text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
              PRESERVED BY NUKE MODE
            </div>
            <ul className="mt-1 space-y-0.5 text-[#b9c6c4]">
              <li>• Core Neon Atelier PRO functionality &amp; routes</li>
              <li>• UI Preferences &amp; display settings</li>
              <li>• Learned Attire Recognition patterns ({state.patterns.length})</li>
            </ul>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-red-500/20 pt-4">
          <button
            type="button"
            onClick={() => setNukeStepOneOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-red-500/70 bg-red-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-600"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Enter Nuke Mode…
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-[#a2adad]">
              Need to reset preferences &amp; patterns back to factory starter data instead?
            </span>
            <button
              type="button"
              onClick={() => setFactoryResetOpen(true)}
              className="rounded-lg border border-[#4d565b] bg-[#22282b] px-3 py-1.5 text-[11px] text-[#d8ddde] hover:border-red-400/60 hover:text-red-200"
            >
              Reset Entire Application…
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation Modals */}
      <ConfirmModal
        open={Boolean(pendingJsonImport)}
        title={pendingJsonImport?.label || 'Restore Library Backup?'}
        description={
          pendingJsonImport?.description ||
          'Restoring a validated backup replaces your current canonical library state with the backup snapshot.'
        }
        confirmLabel={
          pendingJsonImport?.format === 'multi-composer-backup'
            ? 'Merge Compositions'
            : pendingJsonImport?.format === 'standard-asset-library'
            ? 'Import Assets'
            : 'Restore Library'
        }
        danger={pendingJsonImport?.format !== 'multi-composer-backup'}
        onConfirm={async () => {
          const item = pendingJsonImport;
          setPendingJsonImport(null);
          if (!item) return;
          try {
            if (item.format === 'full-library-backup' || item.format === 'raw-canonical-library') {
              await importFullLibraryBackup(item.payload);
            } else if (item.format === 'standard-asset-library') {
              await importStandardAssetLibrary(item.payload);
            } else if (item.format === 'multi-composer-backup') {
              importCompositionsBackup(item.compositions, 'merge');
            }
          } catch (err) {
            showToast(
              err instanceof Error ? err.message : 'JSON import failed; current library preserved.'
            );
          }
        }}
        onCancel={() => setPendingJsonImport(null)}
      />

      <ConfirmModal
        open={confirmClearPrefs}
        title="Clear UI Preferences Only?"
        description="This resets Level Visibility, badge toggles, Preset Priority, and Asset Manager view mode to defaults. Your Asset Library and Learned Attire Recognition patterns remain untouched."
        confirmLabel="Clear Preferences"
        onConfirm={() => {
          setConfirmClearPrefs(false);
          clearPreferencesOnly();
        }}
        onCancel={() => setConfirmClearPrefs(false)}
      />

      <ConfirmModal
        open={Boolean(deletePatternId)}
        title="Delete Learned Recognition Pattern?"
        description="This removes only the saved matching pattern from recognition knowledge. Already-imported Characters and Attires remain untouched."
        confirmLabel="Delete Pattern"
        danger
        onConfirm={() => {
          if (deletePatternId) deleteRecognitionPattern(deletePatternId);
          setDeletePatternId(null);
        }}
        onCancel={() => setDeletePatternId(null)}
      />

      {/* Nuke Mode Step 1 */}
      <ConfirmModal
        open={nukeStepOneOpen}
        title="Activate Nuke Mode?"
        description={`This will permanently remove all ${state.artworks.length} artwork(s), ${state.characters.length} character(s), ${state.attires.length} attire(s), ${state.presets.length} preset(s), folders, compositions, and collections. UI preferences and ${state.patterns.length} learned recognition pattern(s) will be kept.`}
        confirmLabel="Continue to Final Confirmation"
        danger
        onConfirm={() => {
          setNukeStepOneOpen(false);
          setNukeStepTwoOpen(true);
        }}
        onCancel={() => setNukeStepOneOpen(false)}
      />

      {/* Nuke Mode Step 2 (Typed NUKE Confirmation) */}
      <ConfirmModal
        open={nukeStepTwoOpen}
        title="Confirm Nuke Mode — Clear Asset Library"
        description="This destructive action cannot be undone unless you exported a backup. Type NUKE below to permanently clear the asset library."
        confirmLabel="Permanently Nuke Asset Library"
        danger
        inputLabel="Type NUKE to confirm"
        inputPlaceholder="NUKE"
        requiredConfirmText="NUKE"
        onConfirm={async () => {
          setNukeStepTwoOpen(false);
          try {
            await nukeAssetLibrary();
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Failed to clear asset library.');
          }
        }}
        onCancel={() => setNukeStepTwoOpen(false)}
      />

      {/* Factory Reset (Clearly Distinct from Nuke Mode) */}
      <ConfirmModal
        open={factoryResetOpen}
        title="Reset Entire Application?"
        description="Unlike Nuke Mode (which leaves a blank library and preserves preferences + learned patterns), Reset Entire Application wipes everything including preferences and learned recognition patterns and restores the starter sample library. Type RESET to confirm."
        confirmLabel="Reset Entire Application"
        danger
        inputLabel="Type RESET to confirm"
        inputPlaceholder="RESET"
        requiredConfirmText="RESET"
        onConfirm={async () => {
          setFactoryResetOpen(false);
          try {
            await resetEntireApplication();
          } catch (err) {
            showToast(
              err instanceof Error ? err.message : 'Failed to reset application to initial state.'
            );
          }
        }}
        onCancel={() => setFactoryResetOpen(false)}
      />
    </div>
  );
}
