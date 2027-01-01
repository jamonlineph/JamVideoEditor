# JamCut Studio → Instagram Edits parity plan (builds on `7123c76`)

Baseline: `main` @ `7123c76` (PR #13 "polish icons / QoL"): Phases 1–5 and the old `docs/PLAN.md` are done. That includes compound clips you can edit in place, color wheels, a VU meter, snapshots, touch gestures and 190 MCP tools.

This plan follows the repo's own rules from `docs/PLAN.md`:
- **core op → MCP tool → UI**: agents and the UI can do the same things.
- **One user action = one undo step.**
- **Schema bump plus migration** for every model change. The schema is at v3 now.
- **Same features on desktop, web and Android**, or the control is greyed out with a reason.
- **Tests ship with each feature.**
- **README counts stay accurate.**

Sizes: **S** ≈ 1 day · **M** 2–5 days · **L** 1–3 weeks.

> [!IMPORTANT]
> **Decisions (confirmed by the owner):**
> 1. **Edits names are shown on screen** (`HEAVY METAL`, `Oslo`, `Hot take`, ...). The names are used as display names and stay searchable. The visuals, fonts and shader code are original to JamCut. No Meta assets are copied, so the README wording changes from "all presets are original" to "all presets are original artwork; names follow Instagram Edits for familiarity".
> 2. **No cloud AI.** Everything runs on the device. AI-style editing goes through the app's existing MCP server, so agents drive the same tools as the UI. No Gemini, Claude or other cloud features are added in this plan.
> 3. **No Instagram publishing or insights.**
> 4. The `KING` film-promo preset is excluded (licensed content).
> 5. Start order: Phase 6 (groundwork), then Phase 7 (text, captions, fonts).

---

## 1. Gap matrix (today vs. the spec)

| Area | JamCut today (`7123c76`) | Edits spec | Gap |
|---|---|---|---|
| Text presets | 34 (basic/label/title/neon/fun…) | 34 in Bold/Clean/Playful/Mood/Seasonal | **Re-theme + add ~20**; needs gradient fill, multi-stroke, texture, and a glow inside the text |
| Caption styles | 39, modes `line/word/karaoke/box/pop/typewriter` | 39 in Word Highlight/Pop/Clean/Soft/Typewriter | **New modes**: `highlighter`, `hardCut`, `fadeIn`, `verticalFade`, `ghosted`, `softLines`; lines per page; position presets |
| Text animations | 22 (in/out/loop) | 77 (In/Emphasis/Word-by-word/Out) | **+55**, plus a new `wordByWord` slot and emphasis in addition to loop |
| Fonts | 4 bundled + 16 system + custom import | 404+ | **On-demand Google Fonts (OFL) pack**; Japanese/Greek coverage |
| Filters | 24 + intensity | 77 incl. Natural/Warm/Cool/Film/Vivid/B&W/city looks | **+53** (grade offsets plus grain/vignette/split-tone) |
| Adjust | Sliders, wheels, HSL, curves, 12 presets, keyframed grade sliders | Same + saved presets, On/Off compare, Apply All, Auto | **Saved user presets, A/B compare, Apply All**, keyframe wheels/HSL/curves |
| LUTs | 16 log LUTs + custom `.cube` | 16 + custom | ✅ parity. Add a LUT library with delete |
| Video effects | 25 | 148 (zoom/camera/entrance/exit/light/frame/collage/texture) | **+~120**, **beat sync**, Saved/Recents, Apply All |
| Subject effects | 3 (outline, glow, bg blur) | 13 | **+10** (inner glow, rays, sparkles, scribble, pulse, shake, float, clone slide, color echo, negative flash, amplify) |
| Transitions | 18 | 51 | **+33**, Apply All, drag duration handles |
| Stickers / GIFs | 20 vector + 4 shapes + cutout stickers | 1,600 + GIFs | **Open sticker packs** (OpenMoji/Twemoji/Lucide) + **GIPHY/Tenor with an API key** |
| Doodles | — | 24 brushes, motion, wiggle, loop | **New `drawing` element** |
| Masks | none/rect/ellipse/line/shutter + feather/invert | + more shapes | Heart, star, rounded rect, **text mask**, freehand path |
| Retouch | — | Auto/Custom skin smoothing | **Face-masked bilateral smoothing** |
| Audio | volume 0–10×, fades, voice enhance, denoise, ducking, extract, beats, limiter, VU | + voice effects, master volume, auto adjust | **Voice/audio effects (15+)**, master volume slider, "Auto adjust audio" (LUFS across clips) |
| TTS | System voices / eSpeak | + Megaphone/Whisper/Vampire/Radio styles | **TTS voice styles = voice plus an FX chain** |
| SFX library | `brand/sfx` folder | 200+ categorized | **Bundled CC0 SFX pack** with categories, bookmark, recents |
| Captions AI | Whisper, word IDs, diarization, fillers, silences | + bilingual, profanity censor, dictionary/rules | **Censor (+ beep), dictionary, bilingual (optional AI)** |
| Camera | Teleprompter + voiceover recorder | Camera with res/fps/HDR, countdown, limit, live green screen, filters | **New camera capture** |
| Pre-production | Brief, STYLE.md | Ideas, Storyboards, Templates, Kits | **Notes, Storyboards, Templates, Brand Kits** |
| Carousel | — | Multi-slide photo/video editor | **New project kind** |
| Projects | Search, pin, favorite, rename, duplicate, sort (updated/name), snapshots | + folders, versions, multi-select, sort by size/duration, view toggle | **Folders, versions (branches), bulk ops, more sorts** |
| Timeline | Magnetic main, lanes, track lock/mute/hide, snapping, markers, compound, multicam | + clip lock, group ⌘G, roll, blade/hand cursors, loop, link toggles, safe zones | **Clip lock, groups, roll tool, cursor modes, loop, link toggles, safe-zone overlays** |
| Speed | 8 ramp presets + custom curve, reverse | + smooth slow-mo | **Optical-flow slow motion** |
| Aspect | 9:16 16:9 1:1 4:5 4:3 3:4 21:9 2:3 | + 5:4 | **Add 5:4** |
| Export | 720p/1080p/4K, fractional fps, GIF/WebM/audio/still, quality | + 2K, HDR (Dolby Vision/HLG), estimated size | **2K, HDR export, size estimate** |
| Shortcuts | 5 preset maps + `?` sheet | + custom rebinding | **Per-action rebinding, import/export** |
| Publishing | — | Direct to IG Reels/Stories/FB | Out of scope (owner decision) |
| Automation | MCP with 190 tools on loopback | 31 home + 280 editor tools | Every new feature adds tools. Target **≥ 300** |

---

## 2. Phases

### Phase 6: Harden `7123c76` and lay groundwork (S–M, week 1)
- [ ] **6.1 CI green from clean.** `npm ci && npm test`, including the Electron UI tests under xvfb. Fix anything the big PR #13 changed in `Timeline.tsx` (+422 lines), `Editor.tsx` and `styles.css` that lacks test coverage. Add UI tests for snapshots, touch gestures, batch controls and the VU meter.
- [ ] **6.2 Catalog v2 structure** (`packages/core/src/catalog/types.ts`):
  - Add `group`, `aliases[]`, `tags[]`, `beatSyncable`, `since` and `premiumFeatureFlags` to `CatalogItem`.
  - Split `visual.ts` into `catalog/filters.ts`, `effects.ts`, `transitions.ts`, `stickers.ts` and `subject.ts`. This keeps the files reviewable once they grow 5×.
- [ ] **6.3 Library UX primitives** shared by every dock tab:
  - Search by name and alias.
  - Saved (bookmark) and Recents, stored in `settings.json`.
  - A None tile, hover preview (already there) and **Apply to all** clips.
  - Applying with nothing selected **creates an adjustment layer**.
  - Tools: `bookmarkCatalogItem`, `listRecents`, `applyToAll`.
- [ ] **6.4 Shader effect framework.** A parameterized effect template in `packages/renderer/src/shaders.ts` with shared helpers: time envelope (entrance/exit/loop), noise, a blur pyramid and a displacement map. About 120 new effects then cost roughly 20–60 lines each. Add a **render-golden test harness** that renders each catalog item to a PNG strip and checks it is non-trivial. This extends the existing "every catalog effect is drawn" test.

### Phase 7: Text, captions and fonts (L, weeks 2–4)
- [ ] **7.1 Text renderer upgrades** (`renderer/raster.ts`, `TextStyleSchema`, migration v4):
  - Gradient and texture fills.
  - Up to 3 stacked strokes.
  - Inner glow and outer glow.
  - Drop shadow plus a long shadow.
  - A per-word color/scale override, needed for `Emphasize`.
  - Curved baseline (optional).
- [ ] **7.2 Text presets re-theme.** Keep the existing 34 as "Classic" and add **34 Edits-equivalent presets** in Bold/Clean/Playful/Mood/Seasonal, each with a matching default animation. Examples: "Super serious" becomes a heavy condensed black-stroke title with a Stamp-in; "Screen flicker" becomes a mono title with a Flicker loop and scanlines.
- [ ] **7.3 Caption engine modes.**
  - New modes: `highlighter` (marker sweep), `hardCut`, `fadeIn`, `verticalFade`, `ghosted` (dim upcoming words), `softLines`.
  - Controls for **lines per page**, a word-highlight toggle and position presets (top / middle / bottom / custom with safe-zone snap).
  - Rebuild the 39 styles into the **Word Highlight / Pop / Clean / Soft / Typewriter** groups, with variants 2/3/V1…
- [ ] **7.4 Text animations 22 → 77.** Add the `wordByWord` slot and rename `loop` to **Emphasis** in the UI.
  - **In:** Pop, Scale In, Stamp, Zoom Bounce, Bounce In, Reveal, Landing, Snap, Jump Up, plus ~10 more.
  - **Emphasis:** Loud, Emphasize, Twitchy, Hover, Seesaw, Wave, Glitchy, plus more.
  - **Word by word:** Karaoke, Word Highlight, Highlight Box, Step by Step, Speedy, Headline.
  - **Out:** Bounce Out, Flicker Out, Slide Away, Vanish, Fall Apart, Wave Out, Shrink, plus more.
  - Per-character/word layout comes from the caption rasterizer. Add a timing slider for each slot.
- [ ] **7.5 Saved text styles.** Bookmark a style, then list and apply it (`saveTextStyle`, `listSavedTextStyles`). These feed Brand Kits (10.3).
- [ ] **7.6 Fonts pack.**
  - A curated manifest of ~400 **Google Fonts (OFL/Apache)**, downloaded on demand into `<workspace>/fonts-cache`. SHA-256 is checked, just like the models.
  - Include Noto Sans JP/Greek/… for multilingual scripts.
  - Font picker categories and preview. A render warns and falls back when a font is not downloaded.
  - Android fetches the fonts the same way.
- [ ] **7.7 Caption extras (all local).**
  - **Profanity censor:** mask to `f***`, with an optional auto-placed Beep SFX.
  - **Personal dictionary and replace rules**, applied after transcription and stored per workspace.
  - **Bilingual captions:** a second caption line from a translation the user or an MCP agent supplies (`setCaptionTranslation`). Whisper's built-in translate-to-English runs offline.
  - **Language picker and auto-detect.**
  - **Bulk transcript find/replace.**
- [ ] **7.8 Text-to-speech styles.** Megaphone, Whisper, Vampire, Radio, Robot, Announcer… = system voice + a preset FX chain from 9.1.

### Phase 8: Visuals (effects, transitions, filters, color) (L, weeks 4–8)
- [ ] **8.1 Filters 24 → 77.** Natural (Simple, Subtle, Light, Fresh, Crisp, Simple warm/cool), Warm (Toasty, Latte, Honey, Butter, Amber, Summer, Sunset, Vintage warm), Cool (Frosty, Indigo, Denim, Blue hour, Boost/Fade cool), Film (Cinematic, Vintage, Disposable, Antique, Grainy, Wash, Fade), Vivid (Boost, Vibrant, Lively, Hyper, Euphoria), B&W (Graphite, Greyscale, Classic, Ink, Tokyo) and the three city looks (aliases). Filters may now carry **split-tone, grain and vignette** along with grade offsets. Default intensity is **50%**.
- [ ] **8.2 Adjust panel completion.**
  - Style controls (Sharpening, Noise Reduction, Fade, Vignette, Grain) as first-class sliders.
  - **Save/reuse user presets**, an **On/Off compare** (hold to compare) and **Apply All**.
  - Keyframes for wheels, HSL and curves, finishing the 3.6 gap.
- [ ] **8.3 Video effects 25 → ~150**, built on the Phase 6.4 framework and grouped as:
  - **Punch-in/Zoom:** Zoom, Push, Pulse, Super, Bounce, Cinema.
  - **Camera:** Handheld, Handheld zoom, Shake, Pan, Drift up/down.
  - **Entrance/Exit:** Blur, Glitch, Spin, Soft mask, Pixel, Particles, Fade, Bounce, Shutter, B&W fade.
  - **Light:** Flash, Flash pulse, Exposure pulse, Light pulse, Flare, Light ray, Sparkle, Bling.
  - **Frame:** White, Blur, Tall, Short, Film matte, Mirror frames.
  - **Collage:** Grid collage/zoom/expand, Stack, Stack collapse, Popups, Clones.
  - **Texture:** Film grain, Film, Low res, Washed out.
  - **Other:** Tunnel vision, Color pulse, Bounce, Fisheye, Blackout, Flicker, Pixelation, Strobe.
  - The remaining ~90 are original effects to fill the categories.
  - Entrance/exit effects get **auto-placement** at the clip head/tail with a duration handle.
- [ ] **8.4 Beat-synced effects.** Set `beatSync: off | less | more` on beat-syncable effects. Pulse envelopes lock to the project's beat markers (`audioOnsets` exists) and are evaluated in `evaluateScene`. This works on any music track. Unlike Edits, it is not limited to licensed music.
- [ ] **8.5 Transitions 18 → 51.**
  - **Zoom:** Zoom out, Zoom bounce, In and out, Zoom shake, Zoom ripple.
  - **Slide & Pan:** Slide bounce, Quick pan, Pan L/R/U/D.
  - **Flash:** Exposure, Flare, Light wipe, Blink, Flicker.
  - **Wipe & Shape:** Wipe U/D/R, Circle in/out, Oval in/out, Clock wipe, Reveal.
  - **Stylized:** Cube, Swirl, Checkerboard, Slideshow, Pixel, Datamosh (approximated by motion-vector smear), Morph, Ripple, Rotate warp, Scanner H/V, Pan around, H/V stretch.
  - Add **drag-duration handles** on the timeline, **Apply All**, and **Auto transitions**: a heuristic that picks a transition per cut from shot type, motion and beat proximity.
- [ ] **8.6 Subject (cutout) effects 3 → 13.** Inner Glow, Light Rays, Sparkles, Scribble, Pulse, Shake, Float, Clone Slide, Color Echo (needs a mask-history buffer), Negative Flash, Amplify. They reuse the keyframed masks that already exist.
- [ ] **8.7 Masks.** Add heart, star, rounded-rect, **text mask** and **freehand bezier path**. All keyframable.
- [ ] **8.8 Retouch.** Auto/Custom skin smoothing: a bilateral/guided filter limited to a face and skin mask (UltraFace / Apple Vision), with a strength slider.
- [ ] **8.9 Smooth slow motion.** An optical-flow frame interpolation job (FFmpeg `minterpolate mi_mode=mci`) cached like stabilization. Used when speed < 1 and "Smooth" is on.

### Phase 9: Audio (M–L, weeks 8–9)
- [ ] **9.1 Voice and audio effects (15+)**, grouped as All / Music / Voice / Singing. Echo, Reverb (room/hall), Lo-Fi, Telephone, Radio, Megaphone, Demon, Alien, Helium, Robot, Chipmunk, Deep, Whisper, Underwater, Vinyl, 8-bit, Auto-tune-lite (pitch snap). Built in `engine/audio/dsp.ts` (rubberband-style pitch via FFmpeg `rubberband`/`asetrate`+`atempo`, `aecho`, band-pass, bitcrush) and previewed through `previewAudio`. Tool: `setAudioEffect`.
- [ ] **9.2 Master bus.** A master volume slider in the top bar next to the VU meter, plus a **0 dB limiter toggle** (the limiter already exists in the mixdown).
- [ ] **9.3 Auto adjust audio.** LUFS-match all dialogue clips and lower music under them. This builds on `loudness` and `processAudio`.
- [ ] **9.4 SFX library.** Bundle a ~200-sound **CC0 pack** (Freesound CC0 / Sonniss GDC) downloaded on demand. Categories: Pop, Whoosh, Ding, Impact, Riser, Comic, Beep, Cinematic, ASMR. Includes waveform preview, duration, search, bookmark and recents. Music stays user/brand-folder only (see §4).
- [ ] **9.5 Beat markers UX.** Add marker at the playhead, reset beats, and **link visual clips & SFX** toggles.

### Phase 10: Creation tools (doodles, stickers, carousel, camera, pre-production) (L, weeks 9–13)
- [ ] **10.1 Doodles.** New element `drawing` (schema v5) with strokes: points, brush id, size, opacity, color, **motion speed**, **wiggle** (per-frame noise boil) and **loop** (draw-on/erase). Includes **24 original brushes** (pen, marker, highlighter, neon, chalk, spray, dotted, dashed, arrow, calligraphy, crayon, glitter…). Drawn on canvas with a pointer or stylus (touch support landed in 7123c76). Rendered in the compositor. Tools: `addDrawing`, `addStroke`, `setDrawingStyle`.
- [ ] **10.2 Stickers and GIFs.**
  - Bundle **OpenMoji (CC BY-SA)** and **Lucide (ISC)** packs, roughly 1,600+ searchable items, with license attribution in About.
  - Optional **GIPHY / Tenor** search with the user's API key. Animated GIF/WebP decode via FFmpeg into an image-sequence element.
  - On-canvas **alignment guides** for every element.
- [ ] **10.3 Brand Kits.** Extend the existing `brand/` folder into named kits: colors, saved text styles, caption styles, fonts, music and SFX. Switch kits per project and import/export as `.jamkit` (zip).
- [ ] **10.4 Templates.**
  - "Save as template" turns media slots into replaceable placeholders with **clip locking**, keeping timing, beats, effects and text.
  - "Use template" fills slots from the media picker, **Replace keeps duration**.
  - Tools: `saveTemplate`, `listTemplates`, `applyTemplate`.
- [ ] **10.5 Storyboards and Ideas.**
  - A per-project storyboard of slots: script, teleprompter cue, notes, and **multiple takes per slot**. Recording a take links it to its slot, and "Assemble" builds the timeline.
  - An **Ideas** notes board on Home with sticky notes, saved links and saved audio.
- [ ] **10.6 In-app camera** (desktop via `getUserMedia`, Android WebView with camera permission):
  - Resolution and fps pickers, countdown timer and duration limit.
  - The **teleprompter overlay** (exists) and live **filters** (compositor on the camera texture).
  - **Live green screen:** MODNet in WASM/WebGPU at low resolution, or the chroma key.
  - Recorded clips go straight to the media panel or a storyboard slot.
- [ ] **10.7 Carousel editor.** A new project kind `carousel`: N slides (max 20) at 4:5/1:1/9:16. Each slide is a mini canvas reusing text, stickers, cutouts and filters. Includes **frame templates** (paper, polaroid, CD case, film strip, all original) and exports an image set (PNG/JPEG zip) or per-slide MP4 for video slides.
- [ ] **10.8 Photo to motion (`Animate`).** Local Ken Burns and parallax using the subject mask for depth layering. No generative video.

### Phase 11: Timeline, workspace and projects (M–L, weeks 13–15)
- [ ] **11.1 Clip operations.**
  - **Clip lock** (per element, not only per track).
  - **Group / ungroup** (⌘G): move, trim and delete as a unit.
  - **Roll edit** tool.
  - **Ripple trim** exists as Q/W.
  - **Replace keeps duration.**
- [ ] **11.2 Cursor modes.** Select `A`, Trim/Slip/Roll `T`, Blade `B`, Hand `H`. Add **Loop playback** ⌘L, with the loop range from in/out marks.
- [ ] **11.3 Link toggles.** Link visual clips & SFX, and link audio clips, in the timeline toolbar.
- [ ] **11.4 Safe zone guides.** Overlays for the Reels UI (caption/buttons area), TikTok, Shorts and a 3:4 grid, toggled in the viewport. Captions can snap to them.
- [ ] **11.5 Preview.**
  - Zoom and pan.
  - **Pop-out preview window** for a second monitor (Electron `BrowserWindow`; new tab in web mode).
  - Fullscreen.
- [ ] **11.6 Layout switcher.** Timeline / Libraries / Attributes focus layouts, and a **Search tools** command palette (⌘K) that runs any tool by name.
- [ ] **11.7 Projects screen.**
  - **Folders**.
  - **Versions**: branch a project into an alternate edit, built on revisions/snapshots.
  - **Multi-select** with bulk delete/duplicate/move.
  - Sort by modified, favorites, name, **duration, size**.
  - **View toggle** between square and 9:16 cards.
  - An "Example project" on first run.
- [ ] **11.8 Trim before import.** A range picker in the media panel preview. The clip is added with only that range.
- [ ] **11.9 Aspect 5:4** and the "more ratios" list (schema migration).
- [ ] **11.10 Custom keyboard shortcuts.** Rebind any action, detect conflicts, reset to one of the 5 preset maps, and import/export JSON.

### Phase 12: Export (S-M, weeks 15-16)
- [ ] **12.1 Export settings.**
  - Add **2K** resolution, 24/30/60 fps quick picks and an **estimated file size**.
  - **HDR export**: HEVC Main10 with HLG or PQ metadata (the pipeline already decodes HDR at 16 bits). Dolby Vision is excluded (proprietary).
- [ ] **12.2 Export presets** for Reels, Stories, Shorts and TikTok (size, fps, bitrate, safe-zone check). Files are saved locally. No upload.

### Phase 13: MCP and automation parity (runs alongside every phase)
- [ ] Every item above ships its tool(s). Target: **≥ 300 tools**, with Home tools and Editor tools listed as groups in `jamcut tools`.
- [ ] Add `listCatalog` filtering by group, alias and beat-syncable.
- [ ] MCP stays the one automation path: there is no cloud AI and no publish tool.
- [ ] Update README counts, the feature table and `docs/PLAN.md` progress table.

---

## 3. Schema migrations (planned order)

| Version | Adds |
|---|---|
| v4 | TextStyle fills/strokes/glows; caption modes, `linesPerPage`, position; text anim `wordByWord` slot; effect `beatSync`; aspect `5:4`; export `2K`, HDR |
| v5 | `drawing` element; element `locked`, `groupId`; audio `effects[]`; mask shapes/path; retouch; smooth slow-mo flag |
| v6 | Project `kind: "video" \| "carousel"` + slides; storyboard slots/takes; template placeholders |

Each migration gets a fixture test that round-trips older `project.db` files.

---

## 4. Not feasible, or deliberately handled differently

| Edits feature | Why | What JamCut does instead |
|---|---|---|
| Instagram licensed music library, Copyright Check, Audio page links, Interactive Reel/account links | Only Meta's own apps can use them | User/brand music folder; CC0 SFX pack |
| Muse Video 2 / Image 2, AI Restyle, Edits Assistant, Effect Builder | Cloud generative AI or Meta-only platforms | Not included. MCP agents cover AI-assisted editing; local Ken Burns / reframe / cutouts |
| Direct Instagram publishing, Insights, Popular Topics | Excluded by owner | Export files locally |
| Dolby Vision export | Proprietary licensing | HLG / PQ HDR10 |
| Cloud sync of saved styles | Excluded by you (cloud storage) | `.jamkit` export/import |
| `KING` promo preset, exact Meta preset art | Licensed / copyrighted | Original look-alikes |

---

## 5. Suggested order and delivery

| Weeks | Work | PRs |
|---|---|---|
| 1 | Phase 6 (CI, catalog v2, library UX, shader framework) | 3 |
| 2–4 | Phase 7 text, captions, fonts, TTS styles | 5 |
| 4–8 | Phase 8 filters, adjust, effects, beat sync, transitions, subject, masks, retouch, slow-mo | 7 |
| 8–9 | Phase 9 audio FX, master bus, SFX | 3 |
| 9–13 | Phase 10 doodles, stickers, kits, templates, storyboards, camera, carousel | 7 |
| 13–15 | Phase 11 timeline/workspace/projects | 5 |
| 15–16 | Phase 12 export | 2 |

Each item becomes its own branch and PR, with tests, against `main`, in the same style as PR #13.

---

## 6. Status

Nothing implemented yet. Next: Phase 6, then Phase 7 (text, captions, fonts). Progress will be tracked in a table here, like `docs/PLAN.md`.
