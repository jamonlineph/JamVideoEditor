# Improvement plan

Written 2 December 2026. A working plan for the next round of features, a crimson (#BC243C) look and a new product name.

## Progress (branch `claude/sleepy-bell-fragi8`)

| Item | Status |
|---|---|
| 0.1 Dependencies | Done: Electron 45.6.0, `@anthropic-ai/sdk` 1.16.0, immer, ws, vitest, fast-check, `@types/*` |
| 0.2 `npm audit` | Tracked below. Nothing new from the updates |
| 0.3 Name and theme | Done: **JamCut Studio**, crimson `#BC243C` |
| 1.1 Subtitles | Done: `exportSubtitles` / `importSubtitles`, Save .srt / .vtt in Export |
| 1.2 Copy and paste | Done: engine clipboard shared by the app and agents (not per window, so agents can paste what you copied) |
| 1.3 Shortcuts | Done: copy/cut/paste, select all, Q/W, J/K/L, M, and a `?` sheet in all five layouts |
| 1.4 Freeze frame | Done: Inspector button, `freezeFrame` tool (main-track clips) |
| 1.5 Export formats | Done: GIF, WebM, audio only (MP3/WAV), still PNG (schema v3) |
| 1.6 Markers and chapters | Done: ruler flags, chapters, Copy for YouTube (schema v2). Markers keep their time when clips move; they do not ripple yet |
| 2.1 Crimson theme | Done, with a contrast test. The optional "Classic" theme switch is not built |
| 2.2 Inspector tabs | Done |
| 2.3 Tool rail | Done on wide windows; compact and Android layouts are unchanged |
| 2.4 Home thumbnails | Done |
| 2.5 Polish | Done: playhead timecode label; Home sidebar shows recent exports and storage (Inbox count was already there) |
| R Rename | Done. Instead of moving the old workspace folder, the app keeps using `~/Movies/OpenEdits` (or `~/Videos/OpenEdits`) when it exists and no JamCut folder does. `OPENEDITS_*` env vars, the `openedits` CLI, the old token header and cookie still work |
| 3.1 Green screen | Done: `chroma_key` effect (key color, similarity, smoothness, spill) drawn in the WebGL compositor, with an eyedropper on the preview |
| 3.2 Crop handle | Done: "Crop on preview" or double-click the clip; edge and corner handles, aspect lock (free, original, 1:1, 9:16, 16:9), one undo step per drag. `setCrop` gained `keepInPlace` |
| 3.3 Aspect ratios and fps | Done: 4:3, 3:4, 21:9, 2:3; 23.976, 29.97 and 59.94 fps exported as exact fractions (`-r 30000/1001`), drop-frame timecode in the UI |
| 3.4 Stabilization | Done: vidstab two-pass, falling back to `deshake`; the stabilized copy is cached and used in place of the source. Stabilize panel with strength and progress; `stabilizeClip` tool |
| 3.5 Custom fonts | Done: fonts live in `<workspace>/brand/fonts` (the existing brand folder, not `<workspace>/fonts`). .ttf, .otf, .woff, .woff2; WOFF2 families come from the file name. Renders warn when a project uses a font this machine lacks |
| 3.6 Keyframed color and effects | Done: `grade.<key>` and `effect.<instanceId>.<intensity or param>` through the existing keyframe tools; ◆ on the Adjust and Effects sliders (now real buttons). Wheels, HSL and curves are not keyframeable yet |
| 3.7 Blur text | Done: Blur In and Blur Out draw a real blur |
| 4.1 HDR tone mapping | Done: HLG and PQ decoded at 16 bits and tone-mapped on the GPU (BT.2390 onto 203-nit white, BT.2020 to BT.709), peak from the file's metadata (1000 nits by default). Thumbnails use a 3D LUT of the same math |
| 4.2 Multicam | Done: angles synced by sound, one multicam clip with a shared audio track, cut at the playhead from the Inspector or keys 1–9. Tools `syncByAudio`, `createMulticam`, `switchAngle` |
| 4.3 Compound clips | Done: clips move into a nested sequence that renders into its own layer; the clip moves, trims, grades and takes effects like any other; compound clips can nest. Tools `createCompoundClip`, `breakApartCompoundClip`, `getCompoundClip`. Not yet: editing inside a compound clip in place (break it apart first), and exporting captions that sit inside one |
| 4.4 Speaker diarization | Done: CAM++ speaker embeddings (ONNX, 29 MB on first use) with clustering; words get a `speaker`, captions break on speaker changes, speakers can be named in Project settings. Tools `diarizeSpeakers`, `getSpeakers`, `renameSpeaker`. Automatic counting can over-split; giving the number of speakers fixes it |
| 4.5 Vision off macOS | Done: UltraFace, SSD MobileNet, U²-Net (small) and MODNet through onnxruntime-web (WASM), behind the same `vision/helper.ts` calls. Apple Vision is still used on macOS. Tracking follows position, not size; masks are keyframed (about 8–15 per second) and blended |
| 4.6 Transcripts on Android | Done differently from the plan: Whisper base as ONNX (78 MB on first use) running in the engine's WASM runtime, used wherever whisper.cpp is missing, so Android needs no native build. Less accurate than whisper.cpp. The emulator check transcribes a spoken sentence; it runs in CI, not here |
| 4.7 UI translations | Done: `t()` and a catalog per language (`apps/desktop/src/ui/i18n.ts`), English and Spanish, a Language setting on Home. A test fails when a label has no Spanish. Engine messages, toasts and tool descriptions stay English |
| 4.8 Split large files | Done: `Inspector.tsx` is now 126 lines plus `src/ui/inspector/` (11 files); `MainActivity.java` 389 lines plus `SplashScreen.java` and `SharedFiles.java` |

## Where things stand (when this plan was written)

- `npm run build` passes. Core and engine tests pass: 116 passed, 8 skipped. The skipped tests need whisper.cpp or macOS Apple Vision.
- No TODOs and no "planned" MCP tools are left in the code, so everything below is new work.
- The UI is driven by CSS variables in `apps/desktop/src/ui/styles.css`. About 35 colors are still hard-coded there and in a few other files (listed in Phase 2).

## Rules every task follows

These are the repository's own conventions:

1. **Core first, then the outside layers.** Each feature is a pure op in `packages/core`, then an MCP tool in `packages/mcp/src/tools`, then UI that calls the same tool. Agents and the UI must be able to do the same things.
2. **One user action is one undo step.** Every mutating tool goes through `mutate(...)`.
3. **Schema changes need a migration.** Bump `SCHEMA_VERSION` in `packages/core/src/schema.ts` and add a step in `packages/core/src/migrations.ts`.
4. **Same features everywhere.** Desktop, browser mode and Android get every feature, or the UI greys it out with a reason (as transcripts already do on Android).
5. **Tests ship with the feature.** Use core unit tests for ops, `packages/mcp/test/tools.test.ts` for tools, `packages/engine/test/render.test.ts` for anything drawn, and `apps/desktop/test/ui.test.ts` for UI flows.
6. **Keep the README accurate.** Update the tool count (158), the catalog counts and the feature table.

Effort sizes are rough: **S** is about 1 day, **M** is 2 to 5 days, **L** is 1 to 3 weeks or more.

---

## Phase 0: Housekeeping (week 1)

- [x] **0.1 Update dependencies (S).**
  - Update Electron 45.2.3 → 45.6.x (patch releases), `@anthropic-ai/sdk` 1.7 → 1.16, and the minor updates to `immer`, `ws`, `vitest` and `@types/*`.
  - Run the full suite in CI, including the Electron UI tests under `xvfb`.
- [x] **0.2 Track the `npm audit` warning (S).**
  - `cross-spawn` 7.0.6 is flagged as critical. It comes in through `@modelcontextprotocol/sdk` and `electron-builder`, and 7.0.6 is already the newest version.
  - The issue only affects starting Windows `.bat` files. Write this down and recheck at each dependency update.
  - Rechecked with the 0.1 updates: `npm audit` lists `cross-spawn` 7.0.6 (critical), `minimatch` 5–10 (moderate) and `tar` 7.5 (high). All three come through `electron-builder` 26.18.0 (already the newest) or `@modelcontextprotocol/sdk`, and run only at build or install time, not inside the app. `tar` 8.1 has the fix, but forcing a major version under `electron-builder` is riskier than waiting for its next release.
- [x] **0.3 Pick the name and the theme tokens before UI work starts.** The rename (Phase R) and the theme (Phase 2) touch the same files, so deciding first avoids doing them twice.

---

## Phase 1: Quick wins (weeks 1 to 3)

### 1.1 Export captions as SRT and VTT subtitle files (S)
- **Core:** add `captionsToSrt(project)` and `captionsToVtt(project)` in `packages/core/src/transcript/`. Caption elements already store words with `startOffsetSeconds` and `endOffsetSeconds` (`CaptionWordSchema`), so the timeline time is `element.start + offset`. Respect speed changes through `render/timeMap.ts`.
- **MCP:** add an `exportSubtitles { format: "srt" | "vtt", fileName? }` tool. It returns the path.
- **UI:** add a "Subtitles (.srt / .vtt)" option to the Export dialog. Also add an "Also save subtitles" checkbox next to `burnInCaptions`.
- **Optional:** add `importSubtitles` so SRT files become caption elements.
- **Tests:** check timing round trips across a split and a 2× speed clip, and test multi-line captions.

### 1.2 Copy and paste clips (S)
- **Core:** `pasteElements(ctx, snapshot, atTime)` reuses `duplicateElement` (`ops/arrange.ts:277`) and gives the pasted clips new ids. Pasting onto the main track ripples later clips when the magnet is on.
- **UI:** keep the clipboard in `uiStore` (per window). Use Ctrl/Cmd+C, X and V, and paste at the playhead. Cut is copy plus delete in one undo step.
- **MCP:** add `copyElements` and `pasteElements` tools so agents can do the same.
- **Tests:** paste onto the main track, onto an overlay lane and across projects. Check that pasted text, captions and keyframes keep their offsets.

### 1.3 More keyboard shortcuts (S)
- **`apps/desktop/src/ui/shortcuts.ts`:** add these `Action`s: `shuttleBack`/`shuttlePause`/`shuttleForward` (J/K/L, with 2× and 4× on repeated presses), `markIn`/`markOut` (I/O), `rippleDelete`, `trimStartToPlayhead`/`trimEndToPlayhead` (Q/W), `addMarker` (M), `copy`/`cut`/`paste`, `selectAll`, `nudgeLeft`/`nudgeRight` (one frame).
- Fill in all five maps (Edits, CapCut, Premiere, Final Cut, Resolve) using each app's real defaults.
- Add a "Keyboard shortcuts" sheet (press `?`) that lists the active map.
- **Tests:** extend `apps/desktop/test/shortcuts.test.ts` so no map binds the same key twice.

### 1.4 Freeze frame (S to M)
- **Core:** `freezeFrame(ctx, elementId, atTime, durationSeconds)` splits the clip at `atTime` and inserts a hold.
- Store the hold as a still image: grab the source frame with the existing `captureSourceFrames` path into the project's media, then add an image element. This keeps export simple and needs no new speed mode.
- **UI:** add a "Freeze frame" button in the inspector for video clips, defaulting to 2 seconds.
- **Tests:** check that the frozen pixels match the source frame at that time, including on reversed and sped-up clips.

### 1.5 More export formats (M)
- **Schema:** extend `ExportSettingsSchema` with `format: "video" | "gif" | "webm" | "audio" | "still"`. This is a migration: old projects get `"video"`.
- **Engine (`packages/engine/src/render/service.ts`):**
  - **GIF:** two FFmpeg passes, `palettegen` then `paletteuse`, with caps on fps and width (for example 15 fps and 720 px).
  - **WebM:** VP9 video with Opus audio.
  - **Audio only:** export the existing mixdown as MP3 or WAV, with no compositor pass.
  - **Still:** save the current frame as a PNG through `captureFrame`.
- **UI:** add a format picker in the Export dialog, and hide settings that don't apply to the chosen format.
- **Android:** check that Termux's FFmpeg has `libvpx` and `libmp3lame`. Otherwise grey those formats out.

### 1.6 Named markers and YouTube chapters (S to M)
- **Schema:** add `markers: { id, time, name, color, kind: "note" | "chapter" }[]`. Beat markers stay as they are. This needs a migration.
- **Core and MCP:** `addMarker`, `updateMarker`, `removeMarker` and `listMarkers`. Markers on the main track follow ripple edits, the same way beat markers do today.
- **Export:** add `exportChapters` to produce YouTube chapter text (`0:00 Intro`). The first chapter must start at 0:00 and each must be at least 10 seconds long, so warn if those rules are broken.
- **UI:** show markers as flags on the ruler, with a double-click to rename. M adds one (see 1.3).

---

## Phase 2: Crimson theme and UI improvements (weeks 3 to 4)

The current look and the proposed one were compared in real screenshots of the app; no code was changed for them.

### 2.1 Theme tokens and the crimson palette (S to M)

**Key rule:** #BC243C is a **fill** color. White text on it measures 6.08:1, which passes WCAG AA. On dark panels it is only 2.83:1, though, so text, outlines, the selected-clip border and the playhead use a lighter tint, **#FF7A8C** (6.89:1 on panels).

| Token | Now | Crimson |
|---|---|---|
| `--bg` / `--bg-2` | #151b20 / #10161a | #141215 / #0f0d10 |
| `--panel` … `--panel-4` | blue-grey | #1e1a1d, #262125, #2f282d, #3d343a |
| `--line` / `--line-2` | #2c3942 / #43535e | #302a2f / #4a4047 |
| `--text` / `--muted` / `--faint` | #edf3f5 / #a6b6be / #94a5ae | #f4eef0 / #b8acb1 / #a39699 |
| `--accent` (fills) | #a3e7d5 | **#bc243c** (hover #d02c47) |
| `--select`, `--accent-2` (text, outlines, playhead) | #a3e7d5 | **#ff7a8c** |
| Primary button text | #102723 | #ffffff |
| Danger and "offline" | #ff7189 (pink-red) | **#ff8a65 coral** |
| Pressed or "on" chip | #253e3e / #47716b | #3a1c24 / #7a2e3c |

- [x] Change "danger" from pink-red to coral, and keep destructive buttons outlined. If danger stayed pink-red, a delete button would look like a primary (crimson) button.
- [x] Move the remaining hard-coded colors into tokens:
  - In `styles.css`: `.titlebar`, `.home-content`, `.resume-project`, `.project-*` overlays, `.tool-rail .selected-tool`, `.stage`, `.transport .play`, `.panel-list button.on`, `.timeline .bar .on`, `.text-style-panel [aria-pressed]`, `.timeline`, `.track-head`, `.lane*`, `.mcp-symbol` and `.setup-error`.
  - The logo colors in `Home.tsx` (`Logo`).
- [x] Update the platform shells:
  - `apps/android/res/values/styles.xml`: the accent is `#ff4d6a`.
  - `apps/android/res/drawable/splash_background.xml`.
  - `apps/desktop/src/web/manifest.webmanifest` and `index.html` `theme-color`.
- [x] Redraw the app icons in crimson: `build/icon.png`, the Android `ic_launcher.png`, and the web `icon-192.png` and `icon-512.png`.
- [x] Add an automated contrast test that fails the build if any text/background token pair drops below 4.5:1.
- [ ] **Optional:** offer "Crimson" and "Classic (mint)" in Settings so existing users can switch back.

### 2.2 Group the Inspector into tabs (M)

When a clip is selected, the Inspector shows 13 pill buttons (Transform, Mask, Opacity, Blend, Split, Duplicate, Delete, Keyframes, Effects, Edit Text, Style, Animation, Text to Speech) before any controls.

- Group them into 4 or 5 tabs, for example **Edit · Style · Animate · Effects · Audio**, based on the clip type.
- Move the one-off actions (Split, Duplicate, Delete, and later Freeze frame) to a right-click menu on the clip and the timeline toolbar. They are actions, not panels.
- Changes go in `Inspector.tsx`, which at 918 lines should be split into one file per panel at the same time.

### 2.3 Left tool rail instead of a second header row (M)

- The editor currently has two header rows: the title bar plus the Import media · Media · Audio · Text … · Voiceover row, which together take about 100 px of height.
- Move the media types into a vertical icon rail on the left edge of the library panel. That gives the preview and timeline about 50 px more height.
- Keep the current horizontal row for narrow and compact windows, which the Android and Googlebook layout already handles.

### 2.4 Real thumbnails on Home (S)
- In testing, a project with three clips still showed the generic placeholder icon on its Home card (`thumbnailPath` was `null`).
- Generate a thumbnail from the first frame, or the frame at 10%, when a project closes and after it changes (debounced). Store it next to `project.db`.

### 2.5 Smaller polish (S each)
- Draw the playhead in the tint with a small timecode label at the top.
- Fill the empty Home sidebar with storage used, recent exports and the Inbox count.

---

## Phase 3: Bigger features (weeks 5 to 9)

### 3.1 Green screen (chroma key) (M)
- **Catalog (`packages/core/src/catalog/visual.ts`):** add a `chroma_key` effect with these settings: `keyColor` (default #00b140), `similarity`, `smoothness` and `spill` (reduces green spill on edges).
- **Renderer (`packages/renderer/src/shaders.ts`):** key in YCbCr distance, with alpha and spill suppression. It must run in the WebGL compositor, not FFmpeg, so the preview matches the export.
- **UI:** add an eyedropper on the preview to pick the key color.
- **Housekeeping:** update `RENDER_SUPPORT` in `core/src/render/support.ts`. The existing test that checks "every catalog effect is drawn" will enforce this.

### 3.2 Crop handle on the preview (M)
- `CropSchema` already exists on video and image elements. Only the on-screen handle is missing (a README roadmap item).
- **`Viewport.tsx`:** add a crop mode with edge and corner handles that preview live and commit one undo step on release, matching the move, scale and rotate handles. Also add an aspect lock (free, original, 1:1, 9:16, 16:9).

### 3.3 More aspect ratios and frame rates (M)
- **Aspect ratios:** add `4:3`, `21:9`, `2:3` and `3:4`.
- **Frame rates:** add 23.976, 29.97 and 59.94 fps, stored as exact fractions (`24000/1001`) so audio and video don't drift.
- **Timecode:** `formatTime` in `uiStore.ts` assumes a whole-number fps. Add drop-frame display for 29.97 and 59.94.
- **Migration:** old projects keep their values. Check the export command line passes `-r 30000/1001`.
- **Tests:** a 10-minute timeline at 29.97 fps must not drift in frame count or audio sync.

### 3.4 Video stabilization (M)
- **Engine:** run a two-pass `vidstabdetect` then `vidstabtransform` job (in `jobs.ts`). It writes a stabilized proxy, which the clip then uses (similar to how reverse clips work, `reverseStatus`).
- **Fallback:** the system FFmpeg here has vidstab. Still check the bundled builds (`ffmpeg-static` for desktop, Termux for Android), and fall back to the built-in `deshake` filter if vidstab is missing.
- **UI:** add a "Stabilize" toggle with a strength setting and a progress indicator.

### 3.5 Import your own fonts (M)
- This is listed under `RENDER_SUPPORT.notYet`.
- Copy `.ttf`, `.otf` or `.woff2` files into `<workspace>/fonts` and register them with `FontFace` in the preview, the render host and the browser build.
- Add them to the font picker in `TextStylePanel.tsx`.
- Export must embed or locate the same font files. Show a warning if a project uses a font that is missing on this machine.

### 3.6 Animate colour and effect settings over time (M to L)
- Extend `KEYFRAME_PROPERTIES` to support `grade.<key>` (exposure, contrast, saturation and so on) and `effect.<instanceId>.<param>`.
- In `evaluateScene`, interpolate the values per frame. Add keyframe diamonds to the color and effect sliders in the Inspector.

### 3.7 Real blur text animations (S to M)
- Text blur animations currently render as fades (`RENDER_SUPPORT.notYet`). Add a blur pass to the text layer in the compositor and remove the item from `notYet`.

---

## Phase R: Rename and rebrand (one pull request, alongside Phase 2)

What a rename touches: 473 occurrences of "OpenEdits" or "openedits" in 119 files, plus:

| Area | Now | Plan |
|---|---|---|
| Display name | "OpenEdits Studio" (`productName`, titles, README) | New name everywhere users see it |
| npm scope | `@openedits/*` | `@<newname>/*` (internal only, safe to change) |
| CLI | `openedits`, `openedits-web` | New command; keep `openedits` as an alias for one or two releases |
| Env vars | 23 `OPENEDITS_*` variables | Read `NEWNAME_*` first and fall back to `OPENEDITS_*` for one or two releases |
| Workspace folder | `~/Movies/OpenEdits` or `~/Videos/OpenEdits` | New folder; **move the old folder automatically on first launch** (projects live there) |
| Electron `appId` | `app.openedits.studio` | Change **before** release signing. On macOS, settings and permissions are tied to the appId |
| Android package | `app.openedits.studio` | Changing it makes Android treat the app as a **separate app**, and users must reinstall. Do it now, before wide release, or keep the old id |
| MCP server name | already `jamvideoeditor` | Rename to match the new name; document the change in `McpConnectionDialog` |

- [x] Do the rename **before** setting up release signing (Apple Developer ID, Android keystore; week 9 below), because both are tied to the app id.
- [ ] Check trademarks and app stores (Google Play, Microsoft Store, Mac App Store, domain, GitHub org) for the chosen name before committing.

---

## Phase 4: Large projects (next quarter and beyond)

| Item | Why | Approach | Size |
|---|---|---|---|
| HDR tone mapping (HLG/PQ) | HDR footage from iPhones and Android phones looks flat today (the engine already warns) | Tone-map in the compositor's color pipeline (BT.2390 / Hable), with proxies via `zscale` + `tonemap` | L |
| Speaker diarization | "Who said what" in transcripts and captions | A local speaker-embedding model with clustering, plus a `speaker` field on transcript words | L |
| Transcripts on Android | Captions are the most-used feature for short-form video | Bundle whisper.cpp for arm64/x86_64 with a small model (base or small, q5), downloaded on first use | L |
| Vision features off macOS | Auto reframe, tracking and cutouts only work with Apple Vision | Cross-platform ONNX models (face/person detection, segmentation) behind the same `vision/helper.ts` interface | L |
| Nested sequences (compound clips) | Group clips and reuse them as one clip | A new `sequence` element that points at a sub-timeline; extend `evaluateScene` to handle nesting | L |
| Multicam | Podcast and interview editing | Sync angles by audio waveform, plus an angle-switch track | L |
| UI translations (i18n) | Every UI label is hard-coded English | Pull strings into a message catalog. Start with English plus one more language | M–L |
| Split up large files | `Inspector.tsx` (918 lines), `MainActivity.java` (671) | Split while doing 2.2; split Android into WebView, file intents and notifications | M |

## Phase 5: Release (next, about 2 weeks)

Everything through Phase 4 is built, but nothing has shipped to users yet. This phase gets the apps into people's hands and keeps updates working.

| Item | Why | Approach | Size |
|---|---|---|---|
| 5.1 Green CI ✅ (branch) | Every build on `main` has failed since Nov 19, so the workflow produced no installers | Done on this branch (Dec 3): all five jobs pass. Fixes: libcurl and a CA bundle for Termux's runtime (Whisper now downloads on the Android emulator), HDR decoded as YCbCr for FFmpeg 8, ONNX word timing snapped to pauses, `tsc` on Windows, macOS 14 target for the Vision helper. Left: merge to `main` | S |
| 5.2 Android release key | The APK is signed with a throwaway key, so a later build will not install over it (Android refuses a different key) | Make one keystore and keep it safe (losing it means users must uninstall to update). Add `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` as repository secrets; the workflow already uses them | S |
| 5.3 Test on real devices | The emulator check covers one x86_64 image; phones and Chromebooks differ in memory, GPU and storage | A mid-range arm64 phone (4 GB RAM), a recent phone, and a Chromebook. Check: first start (unpacks the engine), import from the gallery, Share to JamCut, a 1080p export, captions (78 MB download), cutout (42 MB), and that a second build installs over the first | M |
| 5.4 Target Android 15 (API 35) | Google Play requires API 35 for new apps and updates; Android 15 draws apps edge to edge | Raise `--target-sdk-version` in `build.sh`, replace the status and navigation bar colors with window insets, retest 5.3 | S–M |
| 5.5 Smaller download | One APK with both processors is 166 MB | Build one APK per processor (about 95 MB each) for direct downloads, and an App Bundle (.aab) for Google Play, which delivers only what a device needs | M |
| 5.6 Desktop signing and updates | macOS asks users to approve an unsigned app; Windows SmartScreen warns; nothing updates itself | Apple Developer ID signing and notarization, a Windows code-signing certificate, and `electron-updater` against GitHub Releases | M |
| 5.7 First release | One place to download every platform | Tag `v0.1.0`; the workflow attaches the installers to a GitHub Release. Write short release notes and a privacy note (everything stays on the device; models download from Hugging Face on first use) | S |

## Phase 6: After the first release (pick by user feedback)

| Item | Why | Approach | Size |
|---|---|---|---|
| Edit inside compound clips | Today you break a compound clip apart to change what is in it | Open the nested sequence as its own timeline with a breadcrumb back | L |
| Captions inside compound clips | They are not in exported .srt/.vtt files yet | Flatten nested captions with the clip's time offset when exporting | S |
| More accurate transcripts on phones | The built-in Whisper base mishears more than whisper.cpp | Offer Whisper small (about 250 MB) as an optional download, or bundle whisper.cpp for arm64 | M |
| Tracking that follows size | Tracking keeps position only, so a subject walking toward the camera drifts out of the crop | Re-detect the subject every few frames and smooth the box size | M |
| Faster exports on Android | Long 4K exports run on the CPU | Use the device's hardware encoder (MediaCodec) for H.264/HEVC | L |
| Translate the rest | Engine messages, toasts and a few counts are still English | Pass message ids from the engine, add plural rules to `t()`; add a third language users ask for | M |

## Phase 7: Move to Rust, on every platform (starts alongside Phase 5, about 10–11 months)

The engine, compositor, media, AI and tool server move to Rust; the React screens stay and run in Tauri 2. This adds iOS and iPadOS, makes downloads much smaller, and removes Electron, Node.js and the Termux runtime. The full plan, with decisions, phases R0–R8, timeline and risks, is in [RUST-PLAN.md](RUST-PLAN.md).

---

## Suggested order

| Weeks | Work |
|---|---|
| 1 | Phase 0, pick the name, 1.1 subtitles, 1.2 copy and paste |
| 2 | 1.3 shortcuts, 1.4 freeze frame, 1.6 markers |
| 3 | 1.5 export formats, 2.1 crimson theme + Phase R rename (one PR) |
| 4 | 2.2 Inspector tabs, 2.3 tool rail, 2.4 thumbnails |
| 5–6 | 3.1 green screen, 3.2 crop handle |
| 7–8 | 3.3 aspect ratios and fps, 3.4 stabilization |
| 9 | 3.5 custom fonts, 3.7 blur text, release with signing |
| Later | 3.6 keyframes for colour and effects, then Phase 4 |

Each item becomes its own branch and pull request with tests, so each one can be reviewed and shipped separately.
