# NEON ATELIER PRO — COMPLETE PRODUCT BLUEPRINT & DEVELOPMENT CONTINUITY MAP

**Status of this document:** Product definition and continuity guide for a brand-new Neon Atelier PRO build.  
**Assumption for the receiving chat:** No functional PRO application has been created yet. The approved HTML designs exist and are visual references only. No code, database, engines, integrations, or working functionality should be presumed to exist.  
**This is not a batch plan, package list, implementation guide, or code document.** It explains the intended product, every discussed feature, relationships, rules, interactions, inspiration, and safeguards so a future development chat has the complete product map.

---

## 0. THE RECEIVING CHAT MUST UNDERSTAND THIS FIRST

The task is to create **Neon Atelier PRO from the beginning**. Do not treat a prior prototype, reported test count, ZIP, or claim of completion as a functional foundation. The only confirmed starting point for this handoff is the approved design HTML and the written source material supplied for the product. Inspect the design HTML and source documents before implementation, but do not mistake demonstration data, mock interactions, or preview controls for a real implementation.

The objective is not to recreate a previous broken app, migrate its corrupted database, or preserve its broken UI. The objective is to create the intended application correctly, with the visual designs serving as design references and the written specifications and Bug Report supplying functional requirements.

The entire application is in scope here, including:

- **Desktop Studio — Foundry**
- **Desktop Browse — Velvet**
- **Mobile Gallery — Velvet**
- The shared asset library, data relationships, import, recognition, prompt system, organization, levels, search, personal library, viewer, arrangements, backup and recovery
- The shared functional behavior that allows all three experiences to access the same underlying records

Do not omit Browse/Velvet or Mobile Gallery merely because earlier development conversations temporarily narrowed scope to Studio. This document explicitly restores them to the overall PRO product map.

The product is a **local-first prompt and image asset manager for ComfyUI workflows**, not an image-generation engine. It organizes image files and their embedded prompt information, allows reusable prompt components to be managed and assembled, and makes the organized library accessible through three distinct experiences. ComfyUI remains the generation environment. PRO is not intended to replace ComfyUI or invent its own image-generation system.

### Product priorities

1. **Correctness and data integrity before convenience.**
2. **The original image and original prompt are never sacrificed to organization.**
3. **Character identity and Attire remain distinct.**
4. **All prompt editing and organization respects the universal four-block structure.**
5. **The three experiences use the same library, but their interfaces and purpose differ.**
6. **A visible control must perform its real named function.** No fake controls or placeholder counts.
7. **Keep the application practical and focused.** Do not invent unnecessary systems, gamification, or complexity.
8. **Test complete workflows and data after saving and reopening.** Passing isolated unit tests or a button click is not proof that a feature works.

---

# 1. PRODUCT CONCEPT, INSPIRATION AND IDENTITY

Neon Atelier PRO combines the practical organization of a visual asset manager with the focused prompt-building tools of a creative studio and the enjoyment of an immersive artwork gallery.

The product has three experiences, each with its own identity:

### 1.1 Foundry — Desktop Studio

Foundry is the workbench. It is the practical, structured, tool-focused experience for importing, organizing, reviewing, editing, selecting and assembling assets and prompts. The inspiration is a professional creative workstation: compact controls, a clear hierarchy, a visual library, useful metadata, an Inspector, and fast repeatable actions. It should not feel like an enterprise administration panel, social network, generic dashboard, or overwhelming textbook interface.

Visual direction: dark graphite/charcoal base; steel-grey secondary text; restrained oxide-orange accents; warm champagne details where appropriate; compact controls; strong visual hierarchy; clearly separated workspace and library areas; purposeful card and image presentation. The approved Studio HTML is the visual reference for Foundry.

### 1.2 Velvet — Desktop Browse

Velvet is the immersive browsing and curation experience. Its purpose is to let the user explore worlds, characters and artwork, appreciate images, create character showcases, find artwork, favorite it, save it into collections, and open an immersive viewer. Velvet should feel distinctly more artwork-oriented, expressive and immersive than Foundry. It is not merely Foundry with a different colour palette or a stripped-down Asset Manager.

The approved Desktop Browse HTML is the visual reference for Velvet. Its sidebar, discovery hierarchy, artwork-first gallery, Character showcase and viewer should define its visual and interaction identity.

### 1.3 Velvet — Mobile Gallery

Mobile Gallery is the phone-first companion for artwork discovery. It is **not a compressed desktop sidebar**, not a mobile Studio and not an attempt to expose every desktop tool on a phone. It is a dedicated touch-first gallery experience for the shared library. Its navigation, grid, filter drawer, viewer, swipe controls, safe areas and bottom navigation must be designed around a mobile viewport.

The approved Mobile Gallery HTML is the visual reference for this experience.

### 1.4 Shared application, distinct experiences

Foundry, Desktop Velvet and Mobile Velvet are different views of the same canonical data. They must not maintain separate duplicate asset libraries. Favoriting an image in one experience must be reflected in the other supported experiences. Organization changes must be reflected everywhere. A Character's artwork and relationships must remain the same regardless of which experience displays it.

---

# 2. THE SHARED LIBRARY: THE APPLICATION'S FOUNDATION

The shared library is the foundation of PRO. The application must treat records and relationships as canonical rather than relying on folder names, file names or display labels as identities.

## 2.1 Canonical hierarchy

The central Character artwork hierarchy is:

**Franchise / World → Character → Character Artwork**

- A **Franchise/World** represents a series, universe, anime, cartoon, game, or other source world.
- A **Character** belongs to a Franchise.
- A Character has identifying Character-only prompt data, Artwork, and associated Attire records.
- **Character Artwork** belongs to its Character and Franchise.
- A Character can have multiple separate Attire records.
- An Attire is not a Character and must never create a duplicate Character.
- Full Presets are independent records and must not be stored as Character or Attire records.
- Poses, Attires, BPE, BG + Lighting, Characters, Full Presets and other category destinations are views of canonical assets. A category view must not create a second copy of the same asset merely because it appears in another category.

## 2.2 Relationships and identity

Relationships use stable identities. Renaming a Franchise or Character must not break Artwork, Attire, Full Preset matches, Favorites, Collections, Gallery arrangements or other references. Moving an Artwork file must not detach it from the Character that owns it. Folder names and titles are presentation/grouping values, not the sole relationship mechanism.

## 2.3 Main record concepts

The product conceptually manages:

- **Franchise/World:** name, type/kind, optional descriptive information, Characters and related records.
- **Character:** Franchise association, display name, Character-only prompt tags/text, identification information, Artwork, Attire and relevant relationships.
- **Artwork/Asset:** original file, filename, dimensions, category, source prompt, original ComfyUI metadata, extracted/organized prompt representation, Character/Franchise relationships where applicable, Full Preset/BPE match where applicable, Level and relevant metadata.
- **Attire:** Character association, name, Attire-only tags, source/reference Artwork, Original designation if applicable and recognition provenance. Multiple Attires may belong to one Character.
- **Full Preset:** title, image/preview, Quality, BPE and BG + Lighting prompt blocks, Level, matching information and relevant metadata. It has no Character + Attire block.
- **Composition:** independent prompt blocks, Character/Attire/Full Preset selections, name, save state and other composition-specific data.
- **Recognition Pattern:** saved ordered matching information and inclusive Attire boundaries used to recognize meaningful prompt tag sequences.
- **Personal library data:** Pinned items, Favorites, Collections, user preferences and other personal organization state.
- **Gallery Arrangement:** Character-scoped settings for five showcase image slots.

## 2.4 Source data versus organized working data

The source image, original embedded metadata and original extracted prompt are preserved as source data. Parsing, normalization, recognition, classification, editing, sorting and organization create or update separate working representations. The source prompt is not rewritten to make the organization work. The original image/file remains available.

---

# 3. THE UNIVERSAL FOUR-BLOCK PROMPT SYSTEM

The four-block prompt structure is the universal rule across PRO. It applies to import, classification, organization, saved assets, Asset Editor, Composer and Multi-Composer.

The exact order is:

1. **QUALITY**
2. **CHARACTER + ATTIRE**
3. **BODY + POSE + EXPRESSION (BPE)**
4. **BACKGROUND + LIGHTING**

When combined, the blocks are joined in this order with the agreed `BREAK` separator between non-empty blocks. The order of tags within the original source and within their resulting block should be preserved as appropriate; BPE tag order may vary as specified. No process should silently rewrite or normalize the user's actual prompt content.

## 3.1 Block roles

- **Quality:** quality/style prompt tags. Normally supplied by a Full Preset, but editable.
- **Character + Attire:** Character identity and selected clothing/outfit. Character and Attire are separate internally but displayed together in one Composer block.
- **BPE:** Body, Pose and Expression tags. This is one block, not three universal blocks.
- **BG + Lighting:** background and lighting tags. This is one block, not two universal blocks.

## 3.2 Block isolation rules

- Selecting a Character changes only the Character portion of Character + Attire.
- Selecting an Attire changes only the Attire portion of Character + Attire.
- Selecting a Full Preset changes Quality, BPE and BG + Lighting only.
- Applying a Full Preset must never overwrite Character + Attire.
- Character selection must never overwrite Quality, BPE or BG + Lighting.
- Editing one block must not silently alter another.
- Character and Attire remain separately identifiable internally even though they share a visible prompt block.
- Source prompt remains separately preserved.

## 3.3 Four-block editor

Whenever an already-saved asset is opened for prompt editing, the user must see the prompt as **four separate editable blocks** in the exact order above, rather than one Positive Prompt field. This applies to imported and saved assets. The user must be able to review, correct and save each block independently. The original source prompt must remain available. Editing must not damage source data or unrelated blocks.

## 3.4 Combined prompt

The application may display a derived combined prompt for copying and use. The combined string is derived from the current block data; it is not the source record. Copying the combined prompt must preserve the block order and separators and must not mutate the composition.

---

# 4. IMPORT, PNG METADATA, CLASSIFICATION AND RECOVERY

Import is a central product function. It is not just a file chooser, metadata viewer or extraction-only tool.

## 4.1 Import sources and interaction

The Import/Export area supports individual image import and multi-image import. Drag-and-drop and bulk drag-and-drop are expected, along with file selection, multi-select and the ability to add more files to the current import session. When more than one image is imported, the interface should naturally become a batch review/organization experience rather than forcing a separate tab or restarting the process.

The user should be able to import one or many images, review proposed classification and prompt organization, correct it, and save. Classification should be simple and human-readable. The user should not need to write special syntax or understand recognition internals.

## 4.2 ComfyUI metadata extraction

For supported images, especially PNG, inspect and extract the embedded ComfyUI metadata that is present, including:

- Prompt/workflow information when present.
- Positive prompt.
- Negative prompt.
- Generation settings and parameters when available.
- Other supported metadata fields.

The extractor must not invent information that is absent. The original embedded metadata and source file must be preserved. Extraction alone is insufficient: the extracted prompt must be organized into the four-block working representation when possible and attached to the appropriate asset record so it can be used in Composer and Asset Manager.

A missing, incomplete, malformed or unsupported metadata result must be clearly reported. Manual prompt entry/correction must remain possible. One image's failure must not halt a batch.

## 4.3 Per-image processing and batch integrity

Each imported image is processed independently:

- Retain each image's original prompt and extracted metadata.
- Never combine prompts from different images.
- Never let one extraction/classification failure cancel the entire batch.
- Show per-image success/failure and explain why a failure occurred when possible.
- Keep failed images available for retry or manual metadata entry.
- Allow proposed Franchise, Character, Attire and category assignments to be reviewed before save.
- Existing Character, Attire and Full Preset records must not be silently overwritten.
- Bulk actions affect only selected images.
- A common classification can be applied to several images, with individual overrides.
- The user should not have to repeat identical actions unnecessarily.
- The review/confirmation step should be recoverable without reimporting the source files.

## 4.4 Classification simplicity and confidence

The import/classification system should communicate confidence clearly:

- **Recognized:** a reliable existing rule/pattern match exists.
- **Suggested:** a plausible result exists but should be confirmed.
- **Unknown:** no reliable result is available.

Do not silently guess where meaningful ambiguity exists. Ask for manual selection or confirmation. Classification categories include, as appropriate to the canonical model:

- Character / Character Artwork
- Attire
- Full Preset
- BPE
- Poses
- BG + Lighting
- Quality
- Other supported categories

The user should be able to correct individual classifications without restarting the import.

## 4.5 Automatic organization

After the classification is confirmed, the asset should be organized into the appropriate existing or newly created structure. For Character Artwork, use Franchise → Character → Artwork. Attire is associated with the proper Character. Full Presets use their independent organization. The application should automatically create missing Franchise/Character structure as appropriate, avoid unnecessary duplicates, and not leave valid imports inside empty or unorganized folders because classification or folder creation failed.

## 4.6 Duplicate handling

Duplicate handling must be explicit. If an image is imported again, the app may detect a duplicate using reliable file identity/hash or other approved criteria and offer clear choices (for example, skip, retain separately, or update permitted metadata). It must never silently overwrite an image, its original prompt or another asset record. Titles alone are not sufficient to identify records.

## 4.7 Recovery

Failed import, organization or save operations must not destroy user work. Keep failed items available, preserve entered corrections and provide retry/manual resolution. The application must not require the user to start over or re-import a whole batch simply because one item failed.

---

# 5. CHARACTER IDENTIFICATION, NAMING AND FRANCHISE ORGANIZATION

Character identification is based on the relevant Character prompt tags and Franchise/world information. For example, a tag expression containing `videl (dragon ball)` should identify the Character as Videl and Franchise as Dragon Ball.

The parser must also recognize weighted/wrapped forms such as:

`(videl (dragon ball):1.4)`

Weights, wrappers and punctuation must not create incorrect Character names, duplicate Characters or split Franchise folders. A separate comparison/parsing representation may be used to identify names, but original tags and prompts remain unchanged where preservation is required.

When Character Artwork is confirmed:

- Derive/propose Character name from the Character tag.
- Derive/propose Franchise from series/world information.
- Save the asset under the proper Franchise → Character relationship.
- Add artwork to an existing Character when it matches reliably.
- Avoid duplicate Characters caused by harmless wrappers, weight formatting or capitalization differences.
- If identification is ambiguous, request review instead of silently guessing.

## 5.1 Character category naming

When an image is classified as Character Artwork, the title should be based on the Character's name and Franchise/world, according to the naming convention represented in the Bug Report, for example `Videl (Dragon Ball)` or an equivalent display title. The record is organized under the Franchise folder and Character folder. The prompt and source metadata are preserved.

## 5.2 Franchise folder integrity

Franchise folders must not be empty shells caused by failed organization. A new Character and its artwork should be placed under the appropriate existing or new Franchise. Variations in weighted tag syntax must not create multiple Franchise or Character folders for the same entity.

---

# 6. ATTIRE RECOGNITION AND ATTIRE OWNERSHIP — CRITICAL

Attire Recognition is a complete organization and classification system, not simply a prompt-tag selection widget. Its purpose is to separate clothing from Character identity so a Character can have many outfits without becoming many Characters.

**This is distinct from Composer Attire selection.** Recognition separates and saves the clothing data during organization. Composer selection later uses already-organized Attire records to insert clothing into a prompt.

## 6.1 Manual inclusive boundaries

The user sees the Character + Attire prompt as individual selectable tags in their original order. They select:

- **Start:** first tag belonging to the Attire.
- **End:** last tag belonging to the Attire.

Start and End are inclusive. Everything between them inclusive belongs to Attire. Everything outside the selected range belongs to Character. The interface highlights the range and shows a preview before saving.

Example:

Original prompt: `1girl, bulma, dragon ball, blue hair, green eyes, blue jacket, white shirt, black shorts, brown boots, standing, smiling, looking at viewer`

Character portion: `1girl, bulma, dragon ball, blue hair, green eyes, standing, smiling, looking at viewer`

Attire portion: `blue jacket, white shirt, black shorts, brown boots`

The original order is preserved within each separated section. Boundary selection must be validated; an invalid or ambiguous selection must not be silently saved.

## 6.2 Saving an Attire

After the user confirms the split:

- Character metadata becomes Character-only, excluding the separated Attire tags.
- Attire tags are saved separately as an Attire record.
- The Attire is associated with the correct owning Character.
- Original image, prompt and metadata remain unchanged.
- The Attire has a name supplied or confirmed by the user.
- Saving another Attire creates another Attire record for the same Character, not a new Character.
- Attire can be reused on other Artwork belonging to that Character.
- Recognition provenance can be retained.

## 6.3 Multiple Attires per Character

One Character can have multiple independent Attires, for example Original Outfit, Casual Outfit, Battle Outfit. These remain separate records linked to the same Character. Saving a new Attire must not overwrite another Attire or create a duplicate Character. Attire data is separate from the Character identity data.

## 6.4 Original Attire designation

The user may designate an Attire as **ORIGINAL** when it represents that Character's original design. Show this designation visibly, using the agreed green `ORIGINAL` label. Do not infer Original status merely because an Attire pattern was recognized. Pattern recognition and ownership are separate concepts.

## 6.5 Learned recognition patterns

When the user teaches and saves an inclusive Start/End pattern, the application should reuse it for future imports with the same meaningful ordered tag sequence. Recognition is intended to work across Characters where the meaningful Attire sequence matches. Reusing a pattern does not transfer the original Attire asset or its ownership; it creates/recognizes the appropriate Attire association for the newly imported Character.

## 6.6 Recognition matching tolerance

Recognition may tolerate harmless formatting differences such as extra spaces, missing spaces, duplicate commas and comma-spacing differences. Meaningful tag differences and tag order remain significant. The matcher must not ignore meaningful tags, reorder tags, merge unrelated patterns or rewrite original source prompts. Recognition uses its own normalized comparison representation; that representation is temporary/comparison data and does not replace the original.

If no reliable match exists, request manual boundary selection. If multiple possible matches exist, request confirmation. Never silently apply an uncertain classification. Recognition patterns must persist after restarting the app. New conflicting examples should not silently overwrite existing patterns. Learning is deliberate and reviewable.

## 6.7 Recognition pattern and Attire ownership separation

A shared recognition pattern is knowledge about tag structure. It is not a shared Attire asset and does not imply that all Characters own the same clothing record. Preserve:

- Original source Character.
- Character-specific Attire associations.
- Reusable recognition knowledge.
- Original source prompt.
- Original Attire designation where applicable.

Do not transfer Attire ownership because another Character's tags match a learned pattern.

---

# 7. FULL PRESETS, MATCHING AND LEVELS

## 7.1 Full Preset definition

A Full Preset is a reusable prompt preset with exactly three source blocks:

1. Quality
2. BPE
3. BG + Lighting

It has no Character + Attire block. Applying a Full Preset replaces/fills these three controlled blocks only. It must not overwrite Character + Attire. A Full Preset may have a title, image/preview, Level, matching metadata and its own organization.

## 7.2 Full Preset naming and folders

Full Preset title should come from the preset image's name/title or the title supplied for the preset—not from the Character name or Franchise name. Presets with equivalent base titles should group into the same logical folder/group. Examples include `standing`, `Standing 1`, `standing 2`, etc. Capitalization and harmless format variants should not create unrelated groups. Individual presets remain separate records; grouping must not overwrite variants.

## 7.3 Importing Full Presets

During import/classification of a Full Preset, the user must be able to assign a Level to the Full Preset. The Level belongs to the Full Preset record, rather than requiring a separate Level assignment for every matching Character image.

The Full Preset is then used to match Character Artwork's BPE. When a reliable match is found, the matched Full Preset and its Level are reflected on the corresponding Artwork/Character. The user can also assign Levels manually.

## 7.4 BPE matching

Full Preset matching is based on BPE content, not Character identity, Franchise identity or preset title. It is intended to identify which Full Preset corresponds to a Character's Artwork based on the exact BPE match rules defined for the system. Matching must not infer from names.

A successful match:

- Identifies the matching Full Preset.
- Shows that match in relevant library/Inspector/category views.
- Applies the matched Full Preset's assigned Level to the corresponding Artwork/Character.
- Enables the Poses category and matching-related workflows.

No arbitrary Level should be assigned when no reliable match exists. Ambiguous matches require review. Changing a Full Preset's Level updates the matching results consistently. A Full Preset's Level is the source for matching Artwork Level unless manually overridden under the specified rules. Exact detailed behavior where multiple matches exist is not fully defined in source materials and should be presented as an unresolved product decision rather than silently invented.

## 7.5 Levels

Levels are used to identify/sort and selectively hide Artwork. They are not a safety/content filter. The user needs:

- Level assignment to Full Presets.
- Automatic Level propagation through valid BPE matching.
- Manual Level assignment where appropriate.
- Visibility control for specific Levels (not merely a single global on/off toggle).
- Sorting by Level so lower Levels appear first (Level 1, then Level 2, etc.) when that sort is chosen.
- A separate Level Visibility preference/control; visibility and sorting are not the same operation.
- Level badges that can be shown/hidden independently of the filtering behavior.

The source design example includes a count such as `08 / 20`, but the written source does not establish a fixed Level maximum. Do not hardcode a 20-Level limit without confirmation.

---

# 8. ASSET MANAGER — THE CENTRAL STUDIO LIBRARY

Asset Manager is a visual file-management workspace. It should be a functional, reliable asset browser with a hierarchy, visual cards, useful controls, categories and an Inspector. It is not a flat collection of unrelated cards and not a merely decorative UI.

## 8.1 Main interface

Expected major elements:

- Breadcrumb/path showing current location.
- Search across file names and relevant metadata.
- Toolbar actions: Import, New Folder, Export, Rename, Move, Delete, Undo, and contextual More.
- Grid, List and Details view modes.
- Category filter.
- Sort selector.
- Level Visibility controls.
- Preset Priority control where applicable.
- Actual result counts.
- Asset cards/rows/table.
- Right-side Inspector for the selected asset.
- Selection and bulk-selection behavior for supported actions.

## 8.2 Grid, List and Details

- **Grid:** image-focused visual thumbnail cards.
- **List:** compact rows for scanning names and metadata.
- **Details:** table-like presentation of relevant record data.

Changing view mode changes only presentation. It must not change asset identity, relationships or source data, and it should preserve selection where practical.

## 8.3 Folder system

Support real folders, parent folders, subfolders and nested folders. New Folder must create an actual persistent folder record. Folder operations must work:

- Create.
- Rename.
- Move.
- Delete with safe confirmation.
- A–Z sorting where appropriate.
- Actual folder and asset counts.

The hierarchy should reflect the canonical relationships: Franchise → Character → Artwork. Attires stay linked to Character. Full Presets use their independent organization. Automatically create missing folder structure when needed. Folder operations preserve canonical IDs and relationships.

Moving/renaming a Franchise must preserve its Characters. Moving/renaming a Character must preserve Artwork, Attires and relevant Full Preset matching. Moving Artwork must not detach it from the owning Character. Deleting a folder must not silently delete its contents or linked data. Destructive operations must explain their impact and require confirmation. Undo should restore supported operations without damaging unrelated records.

## 8.4 Asset cards and category-specific framing

The card image dimensions must be intentional and respected. The user specified mostly portrait images around 1024 × 1536, but other sizes must be supported. Images must not be distorted. Do not apply one shallow fixed crop to all categories.

Category-specific framing:

- **Characters:** prioritize and fully show the face/portrait. The face must not be arbitrarily cut off. Character cards may use face-focused presentation rather than requiring the full image's original dimensions.
- **Attires:** focus on the clothing/middle portion so the outfit is the subject. The face need not dominate.
- **BPE/Pose:** show the body/full-body pose so the pose can be understood.
- **Full Presets:** show the complete image, not a crop that hides its composition.
- **Inspector and full-image view:** preserve the complete image proportion, with no distortion.

The specified width/height of card image frames must actually apply. Images must be framed intelligently while preserving appropriate aspect ratios. Non-standard source dimensions are accepted; the app must not reject them.

## 8.5 Inspector

Selecting an asset updates the Inspector. It displays:

- Contained image preview.
- Filename/title.
- File type and file size.
- Image dimensions/resolution.
- Category.
- Character and Franchise when relevant.
- Full Preset association/match when relevant.
- Level.
- Tags/metadata.
- Original prompt/source metadata.
- Open Asset action.
- Edit Metadata action.

The preview must stay within its own preview area and not bleed into the details section. It must preserve proportions. Edit Metadata edits metadata fields, not original source prompts. Open Asset must expose the four-block editor for the saved prompt representation so the user can edit Quality, Character + Attire, BPE and BG + Lighting independently. The original prompt remains available unchanged.

## 8.6 Toolbar actions

- **Import:** opens the import/classification workflow described above.
- **New Folder:** creates a real folder in the current location.
- **Export:** exports the chosen scope/selected assets or library backup according to the defined export action.
- **Rename:** validates names and conflicts, preserving record identity.
- **Move:** moves selected assets/folders while preserving relationships and IDs.
- **Delete:** explains impact and protects linked source data; requires confirmation.
- **Undo:** reverses supported recent actions.
- **More:** contextual actions. Do not invent unspecified destructive actions.

Bulk selection and supported bulk operations must affect only the selected records. The final behavior of unspecified More-menu actions and some export-scope decisions must remain an open product question until explicitly resolved.

## 8.7 Counts

All counts throughout the application must be real counts of stored records and actual relationships. Placeholder numbers, hardcoded counts, stale counts or counts based only on visible UI samples are not acceptable. Count semantics should be consistent and clarified when counting artwork versus Characters versus Attires versus Full Presets.

---

# 9. STUDIO CATEGORIES AND DESTINATIONS

These destinations provide alternate views over the canonical asset records. They must not duplicate assets.

## 9.1 Characters

Characters stores Character identity and Franchise relationships and links to Artwork and Attires. Opening a Character should expose its record, Character-only tags and relevant associated Artwork/Attires. Character identity data must not permanently contain clothing tags that were separated as Attire.

## 9.2 Attires

Attires are separate reusable outfit records linked to their owning Character. They are searchable/selectable in Composer within the Character context. The Original designation is displayed where applicable. Attire category cards use clothing-focused image framing.

## 9.3 Poses

Poses is intended to surface pose-oriented BPE/pose information across Characters and Franchises, not only within one Franchise. Its matching relationship relies on the Full Preset/BPE system. The category must use the canonical matched records and must not create duplicate assets.

## 9.4 BPE

BPE means Body + Pose + Expression. It is a single combined prompt/category block. The user explicitly does not want Body, Pose and Expression separated into three universal blocks. This category/view may be used to find or manage BPE prompt assets and matching information.

## 9.5 BG + Lighting

Background and Lighting are combined into one category and one prompt block. Do not split them into separate universal prompt blocks. This category/view uses the canonical BG + Lighting assets or records.

## 9.6 Full Presets

Full Presets are independent assets with Quality, BPE and BG + Lighting. They may be matched by BPE to Character Artwork, carry Levels and appear in Full Preset folders/groupings. They do not contain Character + Attire.

## 9.7 Pinned

Pinned is a distinct quick-access view of user-pinned assets. Pinning does not change the asset category or ownership and must not duplicate or move the source asset. Pin/unpin must work and persist.

## 9.8 Favorites

Favorites is a distinct saved view of assets the user favorited. Favorite state uses stable asset IDs, persists and synchronizes wherever Favorites are supported. Favoriting must not duplicate or move assets. Unfavoriting removes the item from the view but does not delete the source asset.

## 9.9 Collections

Collections are user-created named groups of Artwork/assets. They are distinct from Favorites and Pinned. A collection has a name, membership and count. The approved source depicts New Collection, Open, Rename, Delete and adding Favorites.

Minimum intended behavior:

- Create named Collection.
- Open Collection and view members.
- Rename.
- Delete Collection without deleting member assets.
- Add Favorites to Collection without duplicate membership.
- Add/remove members as supported by the design/approved behavior.
- Persistent membership keyed by stable asset IDs.
- Clear empty state.
- Counts based on real membership.

The original source documents do not fully define advanced collection ordering, tags, rarity or achievement systems; do not invent gamification or complex collection features without explicit instruction.

---

# 10. COMPOSER — SINGLE PROMPT WORKSPACE

Composer is the main prompt-building workspace in Foundry. It assembles and edits one prompt composition using the four-block structure, source selectors, editable blocks and copy/save controls.

## 10.1 Character selection

The Character search/selection field should display matching saved Character cards while typing. It is not merely global search. Suggestions show an image and Character name, with additional metadata when space permits.

- Typing Character name/tag surfaces matching Character cards immediately.
- Selecting a Character inserts only its Character-only tags into the Character portion of Character + Attire.
- The selected Character and Franchise context should be visible.
- Selecting a Character must not overwrite Quality, BPE or BG + Lighting.
- Changing Character clears an incompatible selected Attire.
- Selecting Character must not duplicate Character tags or automatically add clothing unless Original Attire mode is enabled.
- Search suggestions update as query changes and support keyboard selection where practical.
- The user should not need to leave Composer for Asset Manager to select a Character.

## 10.2 Attire selection

Attire search should be scoped to the selected Character and display matching Attire cards (image and name). Selecting an Attire inserts/replaces only the Attire portion of Character + Attire.

- Changing Attire replaces the previous Attire rather than appending it.
- Changing Attire does not erase or replace Character identity.
- Attire from another Character must not be inserted accidentally.
- Character selection and Attire selection are separate internal values.
- The combined visible block contains Character tags plus selected Attire tags.
- No duplicate Attire tags or accumulated clothing prompt should occur when switching.

## 10.3 Original Attire toggle

Provide a toggle that enables faster use of the Character's Original Attire:

- **Enabled:** selecting a Character inserts Character-only tags plus the Character's Original Attire.
- **Disabled:** selecting a Character inserts Character-only tags; Attire may be selected separately.
- The Original Attire remains separate internally.
- Selecting another Attire replaces the current Attire portion.
- The toggle must not permanently merge Original Attire tags into Character identity metadata.

## 10.4 Full Preset selection

Full Preset search surfaces cards with image and name. Selecting a Full Preset fills/replaces Quality, BPE and BG + Lighting only. It must never overwrite Character + Attire. The selected Full Preset association should be visible and retained as composition metadata.

## 10.5 Automatic card suggestions while typing

Search/card suggestion behavior is used in multiple places throughout PRO. Each location should have its own context-appropriate presentation:

- Composer Character field: image and Character name.
- Composer Attire field: image and Attire name, scoped to selected Character.
- Composer Full Preset field: image and Full Preset name.
- Multi-Composer Character and Full Preset fields: independent suggestions and designated block behavior.
- Global/library search: larger cards may show more metadata.
- Browse Character selector: Character image and identifying information.

Cards must be displayed wherever card selection is required. Layout may be compact in tight fields, but card image must not be omitted.

## 10.6 Editable blocks and controls

Composer contains four separate editable textareas in exact canonical order. It also provides:

- Live combined prompt preview.
- Copy individual block controls where available.
- Copy combined prompt.
- Save Draft.
- Save/Update Composition.
- Reset Draft with appropriate confirmation if it clears user work.
- Clear Character/Attire independently from Full Preset sources.
- Visible save status (saved, local draft, unsaved or error as appropriate).
- Preservation of entered text after save failure.

Manual editing remains possible. Selecting sources should populate designated parts, but editing must not unexpectedly erase another block. Applying another Full Preset intentionally replaces its three controlled blocks; any warning/reversibility policy for overwriting manual edits is an unresolved behavior to confirm rather than assume.

---

# 11. MULTI-COMPOSER — INDEPENDENT PROMPT COMPOSITIONS

Multi-Composer manages multiple independent prompt compositions. It is not a list of Full Presets and not just a second Composer.

## 11.1 Creation model

The intended model is card selection through independent search fields:

1. Search/select a Full Preset card. It fills Quality, BPE and BG + Lighting.
2. Search/select a Character card. It fills only the Character portion of Character + Attire.
3. Select an Attire separately where needed, with the same Original Attire toggle behavior as normal Composer.
4. Add/save the resulting Composition.
5. Select other Character or Full Preset combinations to create further independent compositions.

The user can create:

- One Character with several Full Presets (e.g., Videl Standing, Videl Sitting).
- One Full Preset with several Characters (e.g., Videl Standing, Goku Standing).

## 11.2 Composition naming

When both are present, composition title convention is **Character name + Full Preset name**, e.g., Videl Standing or Videl Sitting. The name should reflect selected source records and can be adjusted if the approved behavior permits.

## 11.3 Independence and persistence

Each composition has its own:

- Four prompt blocks.
- Character/Attire selection.
- Full Preset association.
- Title.
- Save state.
- Relevant composition metadata.

Switching, editing, saving, copying or deleting one composition must not modify another. New Composition must not reset existing compositions. Switching must restore the selected composition's content.

## 11.4 Cards and actions

Composition cards should provide enough information to identify the composition and its source selections/content. The approved preview/source includes actions such as:

- Edit.
- Copy Prompt.
- Delete.
- New Composition.
- Save Current Composition.
- Export Backup.
- Restore Backup.

## 11.5 Duplicate detection

Deduplication for the complete Character + Attire block uses **exact string equality**, not recognition normalization. Differences in case, punctuation, spacing, spelling, tag order or meaningful text are not silently merged. A duplicate may be flagged or handled by an explicitly approved policy, but never silently merged. Do not reuse the tolerant Attire-recognition matcher for Multi-Composer duplicate detection.

## 11.6 Composition backups

Multi-Composer backup and restore are composition-specific. They are distinct from application-wide library backup. Restore must validate data and clearly communicate its effect rather than silently overwrite existing compositions.

---

# 12. SEARCH ACROSS THE APPLICATION

Search is contextual, not one identical dropdown copied everywhere. It should use the relevant canonical records and show cards/images where saved assets are being selected.

Search contexts include:

- **Asset Manager/global library:** names, filenames and relevant metadata; larger cards may include image, title and details.
- **Composer Character:** compact Character card/image/name.
- **Composer Attire:** Attire card/image/name, scoped to Character.
- **Composer Full Preset:** Full Preset card/image/name.
- **Multi-Composer Character and Full Preset:** separate search fields, card results and designated block filling.
- **Desktop Velvet:** artwork title, Character name, Franchise name and preset metadata; respects current route scope.
- **Character selector in Velvet:** search Character name and Franchise.
- **Mobile Gallery:** search/filter behavior within the intended screen/route.

Search results must perform the action appropriate to their field. Selecting a result must not overwrite unrelated prompt blocks or change an unrelated asset relationship. Search must update as the user types and show accurate counts. A Character gallery search must not leak Artwork from another Character when route scope is Character-specific.

---

# 13. DESKTOP BROWSE — VELVET

Desktop Velvet is a dedicated artwork discovery and curation experience. It is built on the shared library but has a distinct interface from Foundry. The approved Desktop Browse HTML is its visual reference.

## 13.1 Navigation and destinations

The Browse sidebar/header provides:

- Browse/Studio mode switching.
- Explore destinations: Artwork, Worlds and Characters.
- Saved destinations: Favorites and Collections.
- Contextual breadcrumbs/back navigation in Franchise and Character views.

Navigation must preserve parent context. If a selected Character no longer exists, return to an appropriate parent. Empty directories should show clear empty states, not broken/blank pages.

### Artwork

Root Artwork view shows artwork across the library. Artwork cards use original proportions and metadata. Search and filters apply to the current route/scope.

### Worlds

Worlds is the Franchise directory. Each Franchise card communicates Franchise name, kind/category and Character count. Selecting a Franchise opens its Character directory. Breadcrumb/back returns to Worlds.

### Characters

Characters shows Characters across Franchises, with Franchise context. Selecting a Character opens that Character's gallery or selection context as defined by the page.

### Favorites

Shows all favorited Artwork, with persistent stable ID-based membership.

### Collections

Shows user-created collections and their member Artwork. Collection names/counts and membership persist.

## 13.2 Franchise exploration

Worlds → Franchise cards → Franchise Character directory → Character gallery. The directory and breadcrumbs identify the current Franchise. Back returns to the parent directory. Character galleries show only the selected Character's Artwork.

## 13.3 Character showcase

The featured Character showcase includes:

- Character name.
- Franchise name.
- Character subtitle/description where provided.
- Main Artwork.
- Four side Artwork thumbnails/slots.
- Number of filled slots/current Artwork index where the design indicates.
- Character selector.
- Recently admired/recent Artwork gallery where represented by the approved design.

**Select Character** opens a searchable card-based selector. Search matches Character name and Franchise. Selecting a Character updates the showcase, side rail and gallery scope. Selecting the already-current Character may simply close the selector. Each Character's showcase arrangement is independently keyed by Character ID; changing Character does not transfer one Character's manual arrangement to another.

## 13.4 Character Artwork gallery and cards

Root Artwork shows Artwork across the library. Character gallery shows only Artwork belonging to the selected Character.

Artwork card information/actions include:

- Artwork image, with original aspect ratio.
- Artwork title.
- Character and Franchise metadata.
- Full Preset/category metadata where relevant.
- Quick Gen action.
- Favorite action.
- Level badge, when visible.

Clicking the card itself opens the immersive viewer, except when an action button was clicked. Keyboard Enter/Space should open a focusable card. Card action controls must not trigger the card's viewer unintentionally.

## 13.5 Desktop search

Search filters artwork using a combined searchable representation of:

- Artwork title.
- Character name.
- Franchise name.
- Preset name.

Search is case-insensitive and updates the visible gallery and count. Empty query restores the current route's full results. Search respects current route scope: a Character gallery must not show another Character's Artwork. Search query behavior across navigation is a design-state question, but current session context should not be lost unnecessarily.

## 13.6 Category filters

The approved Browse controls include:

- All.
- Character.
- Poses.
- Portraits.

The prototype category interpretation includes Standing, Sitting and Fighting as Poses, and Portrait/Close-up as Portraits. Category filters update active state, result count and empty state. Category is separate from Level Visibility and Preset Priority. The meaning of Character category depends on current featured Character/route scope as defined by the design.

## 13.7 Level Visibility in Browse

This control toggles display of Level badges. It does not remove/filter Artwork. It reads actual Level metadata; missing Level metadata must not fabricate a badge. Preference may persist. This is distinct from Foundry's controls for hiding specific Level content, which are part of the Level system's broader organization requirements.

## 13.8 Preset Priority in Browse

Preset Priority changes gallery ordering based on configured Full Preset priority/rank. It is not a category filter and does not alter Artwork metadata. When enabled, order by rank with stable secondary ordering. When disabled, restore normal order. Unranked items should be placed after ranked items while retaining stable ordering. The complete priority editor/rank configuration is not fully specified by Browse design and must not be invented.

## 13.9 Favorites in Desktop Velvet

The Heart toggles favorite state immediately. Favorite state is keyed by stable Artwork ID, persists, and synchronizes with supported Studio/Mobile views. Removing a Favorite removes it from Favorites view but does not delete the asset. If an Artwork is deleted, safely remove/orphan the reference without attaching it to another record. Empty Favorites provides a useful state explaining how to add items.

## 13.10 Collections in Desktop Velvet

Collections are named groups of Artwork. Each Collection displays name, count and member grid. The approved Browse preview includes an Add favorites action to add the current Favorites set to a Collection, avoiding duplicate IDs. The broader source also describes create/open/rename/delete.

Minimum behaviors:

- Create with non-empty name.
- Open.
- Rename.
- Delete collection (not its assets).
- Add Favorites without duplicate membership.
- Persist stable IDs and member order where supported.
- Show empty state.
- Counts are real.

The full behavior for arbitrary per-card membership, ordering and advanced collection features is not fully settled in the approved HTML. Do not add rarity/achievement/gamification systems without permission.

## 13.11 Gallery Arrangement — five Character showcase slots

Gallery Arrangement is a core Desktop Velvet feature, configuring five slots for the selected Character:

1. Main image.
2. Side image 1.
3. Side image 2.
4. Side image 3.
5. Side image 4.

Each slot has:

- Current selection and mode indicator (Auto Match, Manual Override or Cleared).
- Full Preset selector.
- Auto Match action.
- Choose Image action.
- Clear.
- Reset to Auto.

### Full Preset selector

Select the Full Preset used for that slot's matching. It is slot-specific.

### Auto Match

Resolve the slot to Artwork belonging to the current Character whose Full Preset matches the selected slot preset. Matching must be honest. If no exact match exists, the recommended safe behavior is a clearly empty/unmatched slot rather than silently displaying unrelated Artwork. The source prototype's fallback behavior is an unresolved ambiguity.

### Choose Image

Open a Character-scoped picker that only shows Artwork belonging to the current Character. Selecting an image sets Manual Override. For Main image, it updates the showcase hero.

### Clear

Marks the slot Cleared and removes it from showcase/side rail. Clearing Main shows a Main empty state.

### Reset to Auto

Clears that slot's manual/cleared override and restores automatic matching.

### Reset All to Auto

Clears all overrides for the current Character and restores all five automatic slot behaviors.

### Promote side thumbnail

Clicking a side thumbnail makes it the Main image, creating a manual Main slot selection.

Arrangement data is persistent per Character and user. It must not modify source Artwork, prompts, true Character associations or Full Preset definitions.

## 13.12 Immersive Artwork viewer

Opening Artwork displays a modal/full viewer:

- Large contained image (`contain`, not crop).
- Artwork title.
- Character and Franchise.
- Full Preset and Level metadata where available.
- Previous/Next controls.
- Favorite.
- Close.

Previous/Next navigate within the viewer's intended Character Artwork set and wrap at ends. The viewer locks background scrolling, restores previous scroll position on close, returns focus to the invoking control and traps keyboard focus while open. Escape closes. Backdrop click closes; clicking inside does not. Missing images show an unavailable placeholder with metadata and controls still usable. Image proportions are preserved.

## 13.13 Quick Gen

Quick Gen is a Browse-to-Studio handoff/queue concept, **not image generation**. The design preview's Queued label is not a real integration. Its intended function is to hand selected Artwork and correct Character context to Composer.

Expected conceptual handoff:

- Capture selected Artwork ID and Character ID.
- Resolve available source prompt/Character + Attire data.
- Open Composer or create a composition seeded with the supported data.
- Do not infer Full Preset without a valid explicit association.
- Do not overwrite existing compositions without explicit user choice.
- If data is incomplete, show a clear incomplete-source notice and retain the Artwork reference.

Exact behavior (open Composer immediately, create new composition or queue first) remains an unresolved decision and must be confirmed. The Quick Gen control must not be represented as working if it is only a preview queue.

## 13.14 Browse interactions inventory

- Browse/Studio switch.
- Explore/Saved navigation.
- Artwork/Worlds/Characters subnav.
- Breadcrumb/back controls.
- Franchise cards.
- Character cards and Character selector cards.
- Search.
- Category filters.
- Level Visibility badge toggle.
- Preset Priority ordering toggle.
- Artwork cards.
- Quick Gen handoff.
- Favorite/Heart.
- Favorites destination.
- Collections destination.
- Gallery Arrangement opener.
- Per-slot Full Preset selector.
- Auto Match.
- Character-scoped Choose Image.
- Clear.
- Reset to Auto.
- Reset All to Auto.
- Showcase Main image viewer opening.
- Side thumbnail promotion.
- Viewer Previous/Next/Favorite/Close/backdrop/Escape.
- Character selector modal close/backdrop and focus restoration.
- Arrangement panel close/backdrop and nested picker close.
- Image picker cancel/close without changing slot.

---

# 14. MOBILE GALLERY — VELVET

Mobile Gallery is a dedicated mobile-first Velvet experience connected to the same canonical library, not a separate database and not Mobile Studio.

## 14.1 Design and navigation

The approved mobile design includes:

- Sticky header.
- Screen-based navigation.
- Compact bottom navigation.
- Discover/home screen.
- Worlds/Franchise discovery.
- Favorites destination.
- Character directory.
- Character Artwork gallery.
- Filter drawer.
- Full-screen Artwork viewer.

The mobile design uses bottom navigation and touch-first interactions. The Worlds button in the supplied preview may route to the same home/discovery screen; whether it should open a dedicated Worlds directory is an unresolved design question. Do not invent the route behavior without checking the approved HTML and confirming any conflict.

## 14.2 Mobile discovery hierarchy

The intended hierarchy remains Franchise → Character → Artwork. The user should be able to discover Franchises, open Characters, then browse that Character's Artwork. Back/navigation context should remain predictable.

## 14.3 Mobile layout

- Two-column phone grid.
- Three-column grid on wider mobile/tablet-like widths where shown in approved design.
- Responsive layout without horizontal overflow.
- Sticky header and compact bottom navigation.
- Bottom nav remains reachable and must not cover content.
- Safe areas are respected.
- Landscape orientation is supported.
- Images load efficiently and preserve their proportions.
- Lazy loading where appropriate.
- Empty states are meaningful.

## 14.4 Search and filter drawer

Mobile supports Artwork search and a bottom filter drawer. Filters include category and Level visibility and Preset Priority where represented. The drawer should open/close through its control, close button and scrim. Reset and Apply controls are included in the preview. The source recommends staged filter application until Apply/Show Artwork, but exact filter staging is an unresolved product behavior if not clearly represented in the approved HTML.

Search scope (whole library versus current Character) is unresolved in the source specification. The current context should be respected until confirmed.

## 14.5 Mobile Favorites

Heart actions are touch-friendly and update shared persistent Favorite IDs. Mobile Favorites should show the same Favorites data as Desktop Velvet/Studio where Favorites are exposed. Heart action on a card should not accidentally open the viewer.

## 14.6 Full-screen mobile viewer

Mobile viewer includes:

- Full-screen image display.
- Previous/Next.
- Favorite action.
- Close.
- Swipe navigation.
- Landscape handling.
- Safe-area support.
- Missing image state.

Swipe navigates only when the gesture is predominantly horizontal. Viewer should respect safe areas, preserve image proportion, restore context on close and not trigger unintended actions. Previous/Next scope (all Favorites versus current Character Artwork set) is not fully settled and should be confirmed if not explicit in approved HTML.

## 14.7 Mobile performance and accessibility

- Lazy-load image thumbnails.
- Avoid loading every full-resolution image into memory at once.
- Keep grid scrolling smooth.
- Provide focus/keyboard behavior where relevant to accessibility.
- Respect reduced-motion preference.
- Prevent horizontal overflow.
- Keep bottom navigation and controls accessible.
- Do not let the viewer, filter drawer or navigation obscure critical content.

---

# 15. SETTINGS, LOCAL-FIRST STORAGE, EXPORT AND RESTORE

Neon Atelier is intended to be local-first. The approved Settings reference describes local database information, schema/record counts and controls for backup and preferences. Do not claim cloud sync or hosted services unless explicitly implemented and requested.

## 15.1 Persistence

Persist the shared canonical records and their relationships, including:

- Franchises.
- Characters.
- Artwork and original files/references.
- Original prompt and embedded metadata.
- Organized four-block prompt data.
- Attires and ownership associations.
- Recognition patterns.
- Full Presets and Levels.
- Matching relationships.
- Folders and organization.
- Compositions and composition backup state.
- Pinned.
- Favorites.
- Collections.
- Gallery Arrangements.
- Settings and preferences.

Saved records must survive closing and reopening. A failure must not silently discard user edits. The design reference names an IndexedDB foundation and a database name such as `NeonAtelierDB`, but the exact storage implementation is not a product feature in itself and should be chosen by the developer while meeting local-first persistence.

## 15.2 Settings

The approved Settings reference shows at least:

- Local storage/database information.
- Schema or data information where represented.
- Character and Artwork counts.
- Export Library Backup.
- Import/Restore Library Backup.
- Clear Preferences.

Do not reduce Settings to a single arbitrary setting. The final settings list should reflect the approved design and necessary user preferences, but not invent unnecessary options.

## 15.3 Library backup

Export a library backup containing the appropriate library data and relationships. Restore must validate the backup format and explain what will be replaced, merged or restored before acting. Never silently overwrite or merge data in a way that destroys source records. Restore failure must preserve current library and keep the backup available for retry.

## 15.4 Composition backup

Multi-Composer has composition-specific Export Backup and Restore Backup. These are distinct from application-wide library backup. Validate data and explain impact before restoring.

## 15.5 Clear Preferences

Clearing preferences must not silently delete the asset library. Separate preference reset from library deletion. Confirm destructive actions and clearly explain their effect.

---

# 16. GLOBAL DATA SAFETY AND ORGANIZATION INVARIANTS

These rules apply to the entire application:

1. Original source image bytes/file remain preserved.
2. Original source prompt and original ComfyUI metadata remain preserved.
3. Parsing, recognition, classification, normalization and editing never rewrite the original source prompt.
4. Four-block prompt data is a separate working representation.
5. Full Preset application never overwrites Character + Attire.
6. Character selection never overwrites Quality, BPE or BG + Lighting.
7. Attire selection modifies only Attire portion.
8. Changing Attire never changes Character identity or Franchise.
9. Attire recognition patterns do not transfer Attire ownership.
10. One Composition never mutates another.
11. Category views reference canonical assets; they do not duplicate records.
12. Folder moves/renames preserve IDs and relationships.
13. Gallery Arrangement never changes true Artwork ownership.
14. Removing Favorite, Pin or Collection membership never deletes the source asset.
15. Destructive actions explain consequences and require confirmation.
16. Missing/ambiguous matching never receives fabricated classification, preset match or Level.
17. Counts are based on actual stored records.
18. Import must not silently overwrite existing records.
19. Failed import/save/organization must remain recoverable.
20. The same canonical records are available across Desktop Foundry, Desktop Velvet and Mobile Velvet.
21. Duplicate handling is explicit, never silent.
22. Exact-string composition deduplication and tolerant recognition matching are separate systems.
23. Changing a Character does not leave incompatible Attire selected.
24. Character and Attire remain separate internally despite the combined visible prompt block.
25. Level visibility, Level sorting, category filtering and preset priority are separate concerns.

---

# 17. VISUAL AND INTERACTION QUALITY EXPECTATIONS

## 17.1 Foundry

- Dark graphite/charcoal visual identity.
- Muted steel text.
- Restrained orange/champagne accents.
- Practical compact controls.
- Clear hierarchy and breadcrumb path.
- Visual cards, not text-only asset selection.
- A contained Inspector preview.
- Four-block prompt editing.
- Functional button states and clear feedback.

## 17.2 Velvet desktop

- Artwork-first, immersive discovery.
- Distinct from Foundry in layout and purpose, not merely colors.
- Character showcase and side artwork.
- Responsive artwork cards and galleries.
- Clear viewer and curation controls.

## 17.3 Mobile Velvet

- Touch-first navigation.
- Dedicated mobile grid, bottom nav, filter drawer and viewer.
- Safe areas and responsive layout.
- Efficient image loading.

## 17.4 All experiences

- Useful empty states.
- Accurate counts.
- Errors explain what happened and how to recover.
- Image proportions are respected.
- Card framing is category-specific.
- Search cards show images where asset selection is involved.
- Controls are not decorative placeholders.
- Focus, keyboard and accessibility behaviors are considered.
- Persistence feedback is visible where necessary.

---

# 18. WHAT THE BUG REPORT SPECIFICALLY WARNED ABOUT

The Studio Bug Report is a required source, not an optional list of suggestions. It specifically called out:

- The local host/startup experience and use of the expected local address/host setup rather than an unprofessional or unexpected address arrangement.
- ComfyUI metadata extraction failure or extraction-only behavior: settings, prompt, positive and negative information must be extracted where present and then organized into the four-block working structure.
- Missing Attire boundary selection during organization.
- Bulk import, drag-and-drop, bulk drag-and-drop and multi-select. Import should adapt into batch mode when multiple files are added, not require a separate tab.
- Universal four-block prompt organization.
- Character naming from Character + Franchise tag syntax, including weighted forms.
- Full Preset naming based on preset/image title, independent from Character and Franchise.
- Full Preset folder grouping across capitalization and title variations.
- Wrong stored image counts and placeholder counting throughout the app.
- Full Preset Level assignment during import and BPE-based Level propagation to Character Artwork.
- Parent folder/subfolder workflow broken or incomplete; folder operations must work.
- Inspector preview resolution/framing errors and image bleeding into details section.
- Level visibility for specific Levels and sorting lower Levels first.
- Rename and Move actions broken.
- Folder buttons appearing to work without creating actual folders.
- Grid/card image framing: Character face fully visible, Attire clothing/middle, BPE/body, Full Preset full image. Most images are portrait but other sizes must be supported.
- Inspector Edit Metadata broken.
- More option's four-block prompt editor not opening/working.
- Composer buttons and prompt retrieval from library/import broken.
- Auto-select card suggestions while typing in Character/Attire/Full Preset fields.
- Character selection must add Character-only prompt data, not clothing; Attire selection is separate and replaceable. Original Attire toggle for quick composition.
- Multi-Composer must be independent compositions using separate Character and Full Preset searches/card selection, with title convention Character + Preset.
- Pinned, Favorites and Collections were missing/incomplete.
- Poses category depends on Full Preset/BPE matching and Level assignment.
- Search card suggestions must show images in every context, with a compact custom layout in constrained areas.
- Settings was incomplete.
- Counts throughout the app were placeholders rather than real counts.

The expanded Bug Report adds mandatory data integrity and acceptance requirements for Attire recognition, Character/Attire independence, import isolation, universal four-block integrity, independent Multi-Composer state, relationship preservation, exact BPE matching/Level assignment, saving/editing/recovery and full end-to-end testing. These are covered in the detailed sections above and are not to be dropped during implementation.

---

# 19. OPEN OR UNDER-SPECIFIED BEHAVIORS — DO NOT SILENTLY INVENT

The sources clearly establish the product map, but not every fine-grained behavior. The receiving developer should inspect the approved HTML and preserve what it clearly shows. Where the sources do not settle a behavior, mark it as a decision to confirm rather than silently inventing a complex system.

Open/under-specified items include:

- Exact Quick Gen action: immediate Composer handoff, queue or create-new composition; exact fields to seed.
- Gallery Arrangement no-match behavior (recommended empty state with explicit no-match message rather than unrelated fallback).
- Whether gallery slot arrangements are per user and per Character (recommended).
- Full Collections behavior beyond the shown actions, including arbitrary membership editing/order.
- Asset Manager export scope when no selection exists.
- Exact More-menu contents.
- Delete/recycle-bin policy and impact on dependent records.
- Full Preset Priority configuration/rank editor and scope.
- Fixed maximum Level count and exact Level naming UI.
- Exact multi-match behavior for BPE → Full Preset.
- Saved recognition pattern edit/disable/delete UI beyond explicit save/reuse.
- Recognition case-sensitivity, repeated tag occurrence and ambiguity policy details.
- Pattern scope (global, Franchise or Character-specific) beyond the cross-Character reuse requirement.
- Exact learning policy beyond deliberate Save Pattern behavior.
- Legacy single Positive Prompt migration/splitting behavior.
- Whether Attire records are reusable global records with Character links or strictly Character-specific (the source establishes recognition knowledge can be shared but ownership remains Character-specific; do not confuse the two).
- Composer warning policy when a new Full Preset replaces manually edited blocks.
- Multi-Composer duplicate behavior beyond exact-string equality; flag/confirm rather than silently merge.
- Composition lifecycle details: maximum, autosave, rename and delete specifics where not explicit.
- Mobile Worlds button routing.
- Mobile search scope.
- Mobile filter staging until Apply versus immediate updates.
- Mobile Favorites viewer Previous/Next scope.
- Some route-level behavior for Personal destinations, categories and Settings beyond the approved design.
- Production implementation choices for local storage, file-serving and application startup.

Do not turn these unanswered items into sprawling features. Prefer simple, consistent behavior and seek approval for consequential ambiguity.

---

# 20. ACCEPTANCE — WHAT “WORKING” MEANS

A feature is not complete because its screen exists, its button responds, or an automated test reports success. It must complete the real workflow and preserve data.

## 20.1 Import

- Import one image and a multi-image batch.
- Drag/drop works.
- Metadata extraction succeeds where metadata is present.
- Missing metadata is handled honestly.
- Each image retains its own source and prompt.
- Classification is proposed/reviewed.
- Bulk common classification and individual overrides work.
- Organization is persistent and correct.
- Failures are recoverable.
- Duplicates do not silently overwrite.

## 20.2 Attire Recognition

- Select Start/End.
- See inclusive split preview.
- Confirm separation.
- Character-only tags saved separately from Attire.
- Attire associated with correct Character.
- Original source prompt unchanged.
- Pattern saved and reused.
- Formatting differences tolerated within rules.
- Meaningful tag/order differences do not silently match.
- Ambiguous matches require review.
- Recognition survives restart.
- Attire remains independently selectable in Composer.

## 20.3 Asset Manager

- Folder creation/rename/move/delete operations work and persist.
- Relationships survive operations.
- Grid/List/Details work.
- Category, sorting, Level Visibility and Preset Priority are distinct.
- Counts are real.
- Inspector displays contained image and correct metadata.
- Editing metadata works.
- Open Asset exposes four-block editor.
- Bulk operations affect only selected records.
- Undo/recovery work for supported operations.

## 20.4 Full Presets and Levels

- Full Preset import/classification works.
- Full Preset name and grouping rules work.
- Level assignment during import is available.
- BPE matching works according to exact approved rules.
- Match identifies Full Preset and propagates Level.
- Manual Level assignment works.
- Changing preset Level updates matches.
- Specific Levels can be hidden.
- Level sort places lower levels first.
- No arbitrary Level on missing/ambiguous match.

## 20.5 Composer

- Character cards appear while typing.
- Attire cards appear while typing and are scoped.
- Full Preset cards appear while typing.
- Images appear on suggestions.
- Character selection changes Character-only prompt data.
- Attire selection changes Attire only and replaces prior Attire.
- Original Attire toggle works.
- Full Preset selection updates only Quality/BPE/BG+Lighting.
- Four blocks are independently editable.
- Combined prompt is correct.
- Copy operations are correct.
- Save and reopen preserve data.
- Failed saves preserve work.

## 20.6 Multi-Composer

- Independent Character and Full Preset card selection.
- Original Attire toggle behavior matches Composer.
- New compositions can be added.
- Naming follows Character + Full Preset.
- Multiple combinations can be stored.
- Switching restores each composition.
- Editing one does not affect another.
- Exact-string duplicate handling is not confused with recognition normalization.
- Copy/delete/edit and backup/restore work as approved.

## 20.7 Desktop Velvet

- Browse/Studio switch changes experience correctly.
- Worlds → Franchise → Character hierarchy works.
- Artwork route and Character route scopes work.
- Search/filter counts are accurate.
- Favorites persist and synchronize.
- Collections persist and do not duplicate membership.
- Five gallery slots work per Character.
- Auto Match is truthful.
- Manual selection is Character-scoped.
- Clear/Reset/Reset All work.
- Viewer works and preserves aspect ratio/focus/scroll.
- Quick Gen handoff does not overwrite work and carries the correct context.

## 20.8 Mobile Gallery

- Mobile layout works at intended widths, portrait and landscape.
- Bottom nav is reachable.
- No horizontal overflow.
- Franchise/Character/Artwork hierarchy works.
- Search and filters work.
- Level badge visibility is correct.
- Filter drawer opens/closes and Apply/Reset work as specified.
- Cards and images load efficiently and preserve proportions.
- Favorite action does not accidentally open viewer.
- Viewer previous/next/close/swipe/favorite work.
- Swipe is horizontal-intent-aware.
- Safe areas and reduced motion are respected.
- Favorites synchronize with desktop.

## 20.9 Data integrity and visual verification

- Original source prompts remain unchanged.
- Original files remain preserved.
- Relationships are correct.
- No accidental duplicates.
- No orphaned records after operations.
- Counts match actual records.
- Persistence survives restart.
- Backup and restore validate and recover safely.
- Real browser testing and visual comparison are completed; automated tests alone are not presented as proof.

---

# 21. SOURCE MATERIALS THIS MAP IS BASED ON

The future developer should inspect these materials directly before implementation. This document consolidates their requirements but does not replace the original sources or visual designs.

1. **Approved Studio/Foundry HTML design** — visual and screen reference for the Studio experience.
2. **Approved Desktop Browse/Velvet HTML design** — visual and screen reference for desktop discovery and curation.
3. **Approved Mobile Gallery/Velvet HTML design** — visual and screen reference for mobile artwork discovery.
4. **NEON-ATELIER-FUNCTIONAL-SPECIFICATION** — detailed behavior for Browse, Studio, Mobile Gallery, hierarchy, categories, Composer, Multi-Composer, gallery arrangement, viewer, favorites, collections, persistence, testing and unresolved questions.
5. **Bugs.docx — Studio Workspace Bug Report** — particularly important. It contains concrete missing/broken behavior and the expanded additional requirements. Do not skim or omit its details.
6. **Additional Details document** — simple classification, batch import, confidence handling, deliberately saved cross-Character recognition, ownership separation, data integrity and additional acceptance tests.
7. **Approved screenshots** — Asset Manager, Inspector, Composer, Multi-Composer, Attire Recognition, Import/Export, Characters, Full Presets, Poses, Favorites, Collections and Settings.

## Priority rule

The latest direct user instruction takes precedence over an older prototype, previous narrowed scope or earlier draft. This handoff expressly includes all three experiences: Foundry, Desktop Velvet and Mobile Gallery Velvet. Where the source materials disagree or do not define a behavior, preserve original data and avoid silent assumptions; identify the ambiguity and ask for approval when it materially affects the product.

---

# 22. FINAL HANDOFF INSTRUCTION

Treat this document as the product map. The application has not been built yet. The approved HTML designs are the design references, not the working application. Read the full Bug Report, Functional Specification and Additional Details before implementation; inspect all three approved HTML designs and screenshots. Build the complete application with a shared canonical library and real working behavior.

Do not omit features because they are inconvenient, because they appear in a different experience, or because a prior development conversation temporarily narrowed the scope. Do not invent new complexity. Do not claim a feature works without verifying its complete workflow, persistence, relationship integrity and visual behavior.

**The goal is one coherent, reliable Neon Atelier PRO—not a collection of disconnected screens or buttons.**
