# Task list

Written for any AI tool or person. Progress is tracked in [GitHub issues](https://github.com/jamonlineph/JamVideoEditor/issues), not in these files. Work in this order unless the "Needs" column allows otherwise.

## M0 Foundations

A green build, a fully offline app, and the systems that make new looks quick to add.

| Task | Size | Needs |
|---|---|---|
| [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests | S | – |
| [T002](T002-sign-android-builds-with-one-permanent-key.md) Sign Android builds with one permanent key | S | – |
| [T003](T003-bundle-all-on-device-models-so-the-app-is-fully-offline.md) Bundle all on-device models so the app is fully offline | M | T001 |
| [T004](T004-remove-the-built-in-claude-api-calls.md) Remove the built-in Claude API calls | S | T001 |
| [T005](T005-make-changes-to-several-clips-one-undo-step.md) Make changes to several clips one undo step | S | T001 |
| [T006](T006-give-the-mcp-server-a-fixed-address-and-simple-setup.md) Give the MCP server a fixed address and simple setup | S | T001 |
| [T007](T007-restructure-the-catalog-for-groups-search-words-and-hundreds.md) Restructure the catalog for groups, search words and hundreds of items | S | T001 |
| [T008](T008-picture-tests-and-a-gallery-you-can-look-at.md) Picture tests and a gallery you can look at | M | T007 |
| [T009](T009-effect-recipes-part-1-timing-in-the-core.md) Effect recipes, part 1: timing in the core | M | T007, T008 |
| [T010](T010-effect-recipes-part-2-drawing-them.md) Effect recipes, part 2: drawing them | M | T009 |
| [T011](T011-transitions-with-settings.md) Transitions with settings | M | T009 |
| [T012](T012-text-that-animates-by-letter-word-or-line.md) Text that animates by letter, word or line | L | T009 |
| [T013](T013-richer-text-styles.md) Richer text styles | L | T012 |
| [T014](T014-earlier-frames-for-trail-effects.md) Earlier frames for trail effects | M | T010 |
| [T015](T015-one-library-panel-for-every-kind-of-look.md) One library panel for every kind of look | M | T007 |
| [T016](T016-connect-the-editor-to-android-features.md) Connect the editor to Android features | M | T001 |
| [T017](T017-make-the-editor-comfortable-on-a-phone.md) Make the editor comfortable on a phone | L | T015 |

## M1 Creative library

Transitions, filters, captions, text, effects and fonts.

| Task | Size | Needs |
|---|---|---|
| [T101](T101-transitions-zoom-and-slide-pan-groups.md) Transitions: Zoom and Slide & Pan groups | M | T011, T015 |
| [T102](T102-transitions-flash-soft-and-wipe-shape-groups.md) Transitions: Flash, Soft and Wipe & Shape groups | M | T011, T015 |
| [T103](T103-transitions-trend-stylized-group.md) Transitions: Trend / Stylized group | L | T011, T014 |
| [T104](T104-change-a-transition-s-length-by-dragging-it.md) Change a transition's length by dragging it | S | T011 |
| [T105](T105-filters-natural-warm-and-cool-groups.md) Filters: Natural, Warm and Cool groups | M | T008, T015 |
| [T106](T106-filters-film-vivid-black-white-and-classic-groups.md) Filters: Film, Vivid, Black & White and Classic groups | M | T105 |
| [T107](T107-bundle-about-100-open-fonts.md) Bundle about 100 open fonts | M | T007 |
| [T108](T108-caption-styles-word-highlight-and-pop-groups.md) Caption styles: Word Highlight and Pop groups | M | T012, T013 |
| [T109](T109-caption-styles-clean-soft-and-typewriter-groups.md) Caption styles: Clean, Soft and Typewriter groups | M | T108 |
| [T110](T110-text-animations-in-and-out-groups.md) Text animations: In and Out groups | M | T012 |
| [T111](T111-text-animations-emphasis-and-word-by-word-groups.md) Text animations: Emphasis and Word by Word groups | M | T110 |
| [T112](T112-text-presets-bold-clean-and-playful-groups.md) Text presets: Bold, Clean and Playful groups | M | T013, T107 |
| [T113](T113-text-presets-mood-seasonal-and-movie-poster.md) Text presets: Mood, Seasonal and Movie Poster | M | T112, T111 |
| [T114](T114-video-effects-punch-in-zoom-and-camera-feel-groups.md) Video effects: Punch-in / Zoom and Camera Feel groups | M | T010, T015 |
| [T115](T115-video-effects-entrance-and-exit-groups.md) Video effects: Entrance and Exit groups | M | T114 |
| [T116](T116-video-effects-light-texture-and-other-groups.md) Video effects: Light, Texture and Other groups | L | T114 |
| [T117](T117-video-effects-frame-collage-and-tunnel-groups.md) Video effects: Frame, Collage and Tunnel groups | M | T114 |
| [T118](T118-effects-that-follow-the-beat.md) Effects that follow the beat | M | T115, T116 |
| [T119](T119-cutout-effects.md) Cutout effects | L | T010, T014 |
| [T120](T120-text-panel-with-four-tabs-and-full-caption-controls.md) Text panel with four tabs and full caption controls | M | T013, T111 |
| [T121](T121-more-originals-filters-transitions-and-text-animations.md) More originals: filters, transitions and text animations *(optional)* | L | T106, T103, T111, T113 |
| [T122](T122-more-originals-video-effects.md) More originals: video effects *(optional)* | L | T116, T117, T118 |

## M2 Editing and projects

Timeline tools, workspace, shortcuts and project management.

| Task | Size | Needs |
|---|---|---|
| [T201](T201-select-trim-blade-and-hand-modes.md) Select, Trim, Blade and Hand modes | M | T001 |
| [T202](T202-roll-and-slip-trims.md) Roll and slip trims | S | T201 |
| [T203](T203-group-clips.md) Group clips | M | T201 |
| [T204](T204-lock-single-clips-and-link-sound-effects-to-pictures.md) Lock single clips and link sound effects to pictures | M | T203 |
| [T205](T205-six-align-buttons.md) Six align buttons | S | T001 |
| [T206](T206-draw-your-own-speed-ramp.md) Draw your own speed ramp | M | T001 |
| [T207](T207-smooth-slow-motion.md) Smooth slow motion | M | T206 |
| [T208](T208-trim-before-import.md) Trim before import | M | T017 |
| [T209](T209-5-4-2k-and-safe-zones.md) 5:4, 2K and safe zones | S | T001 |
| [T210](T210-layouts-and-preview-zoom.md) Layouts and preview zoom | M | T017 |
| [T211](T211-preview-on-a-second-screen.md) Preview on a second screen *(optional)* | M | T016, T210 |
| [T212](T212-change-any-keyboard-shortcut.md) Change any keyboard shortcut | M | T201 |
| [T213](T213-one-settings-window.md) One settings window | M | T006, T212 |
| [T214](T214-project-folders-sorting-and-thumbnail-shape.md) Project folders, sorting and thumbnail shape | M | T001 |
| [T215](T215-project-versions.md) Project versions | M | T214 |
| [T216](T216-example-project.md) Example project | S | T113, T214 |

## M3 Colour, sound and captions

Automatic colour, masks, retouch, sound library, voices and caption tools.

| Task | Size | Needs |
|---|---|---|
| [T301](T301-real-automatic-colour.md) Real automatic colour | M | T001 |
| [T302](T302-before-after-saved-looks-and-apply-all-for-colour.md) Before/after, saved looks and Apply All for colour | M | T015 |
| [T303](T303-more-mask-shapes.md) More mask shapes | M | T001 |
| [T304](T304-retouch.md) Retouch | L | T303 |
| [T305](T305-whole-track-sound-tools-and-master-volume.md) Whole-track sound tools and master volume | M | T001 |
| [T306](T306-voice-effects.md) Voice effects | M | T305 |
| [T307](T307-sound-effects-library-generator-and-first-60.md) Sound effects library: generator and first 60 | L | T015 |
| [T308](T308-sound-effects-library-grow-to-200.md) Sound effects library: grow to 200 *(optional)* | M | T307 |
| [T309](T309-starter-music.md) Starter music | M | T307 |
| [T310](T310-caption-tools-tracks-censoring-and-dictionary.md) Caption tools: tracks, censoring and dictionary | M | T109 |
| [T311](T311-captions-in-two-languages.md) Captions in two languages | M | T310 |
| [T312](T312-natural-voices-for-text-to-speech.md) Natural voices for text to speech | M | T016, T306 |

## M4 Doodles, stickers and carousels

Drawing, original stickers and multi-slide posts.

| Task | Size | Needs |
|---|---|---|
| [T401](T401-doodles-part-1-data-and-drawing.md) Doodles, part 1: data and drawing | L | T010 |
| [T402](T402-doodles-part-2-drawing-on-the-preview.md) Doodles, part 2: drawing on the preview | L | T401, T017 |
| [T403](T403-24-brushes.md) 24 brushes | M | T401 |
| [T404](T404-basic-sticker-set.md) Basic sticker set | M | T015 |
| [T405](T405-animated-stickers-and-your-own-gifs.md) Animated stickers and your own GIFs | M | T404 |
| [T406](T406-your-own-stickers-and-alignment-guides.md) Your own stickers and alignment guides | S | T404 |
| [T407](T407-solids-gradients-and-patterns.md) Solids, gradients and patterns | S | T015 |
| [T408](T408-carousels-part-1-slides-and-export.md) Carousels, part 1: slides and export | L | T001 |
| [T409](T409-carousels-part-2-editor-layouts-and-frames.md) Carousels, part 2: editor, layouts and frames | L | T408, T404, T017 |

## M5 Camera

Filming inside the Android app.

| Task | Size | Needs |
|---|---|---|
| [T501](T501-camera-part-1-record-video.md) Camera, part 1: record video | L | T016 |
| [T502](T502-camera-part-2-controls.md) Camera, part 2: controls | M | T501 |
| [T503](T503-camera-part-3-teleprompter.md) Camera, part 3: teleprompter | M | T501 |
| [T504](T504-camera-part-4-hdr-and-live-filters.md) Camera, part 4: HDR and live filters | M | T502, T106 |
| [T505](T505-camera-part-5-live-green-screen-and-retouch.md) Camera, part 5: live green screen and retouch | L | T504, T304 |

## M6 Templates and planning

Templates, brand kits, ideas, storyboards and agent-made effects.

| Task | Size | Needs |
|---|---|---|
| [T601](T601-templates-part-1-save-and-fill.md) Templates, part 1: save and fill | L | T203 |
| [T602](T602-templates-part-2-gallery-and-20-originals.md) Templates, part 2: gallery and 20 originals | L | T601, T309, T113, T017 |
| [T603](T603-kits-and-moving-styles-between-devices-by-file.md) Kits, and moving styles between devices by file | M | T120, T302 |
| [T604](T604-ideas-board.md) Ideas board | M | T214 |
| [T605](T605-storyboards.md) Storyboards | L | T503, T604 |
| [T606](T606-automatic-transitions.md) Automatic transitions | M | T101, T102 |
| [T607](T607-let-your-ai-build-effects-through-mcp.md) Let your AI build effects through MCP | M | T010, T015 |

## M7 HDR and final check

HDR export, and a last comparison with the Edits list.

| Task | Size | Needs |
|---|---|---|
| [T701](T701-hdr-part-1-16-bit-rendering.md) HDR, part 1: 16-bit rendering | L | T010, T013 |
| [T702](T702-hdr-part-2-looks-that-behave-in-hdr.md) HDR, part 2: looks that behave in HDR | L | T701 |
| [T703](T703-hdr-part-3-export-and-preview.md) HDR, part 3: export and preview | M | T702 |
| [T704](T704-final-check-against-the-edits-list.md) Final check against the Edits list | M | T122, T216, T312, T409, T505, T607 |
