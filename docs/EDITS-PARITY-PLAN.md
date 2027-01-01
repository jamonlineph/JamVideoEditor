# Plan: match Edits feature for feature

Written 1 January 2027. This follows [PLAN.md](PLAN.md), whose phases are finished. It covers every feature in the Edits list. The named styles, effects, transitions and filters are itemised in [EDITS-PARITY-CATALOG.md](EDITS-PARITY-CATALOG.md).

## Summary

- **The editor itself is in good shape.** The timeline, colour tools, LUTs, captions, cutout, audio tools, export and agent control already exist, and JamCut does several things Edits does not: multicam, compound clips, green screen, stabilization, Windows and Linux.
- **The largest gap is the creative library.** Of 277 named items, 33 exist, 33 are close and 211 are new.
- **The second gap is what surrounds the editor:** camera, templates, doodles, carousels, ideas and storyboards, publishing and analytics. None of these exist yet.
- **The largest single project is an iPhone and iPad app.** The current engine cannot run there as it is.
- **Six things cannot be copied exactly,** because only Instagram's own app can do them or they belong to someone else. Each has a closest alternative below.

### Status of everything else in the list

| Area | Already there | Main gaps | Phase |
|---|---|---|---|
| Timeline and editing | Most | Tool modes, roll, ripple tools, custom speed curves, clip lock, smooth slow motion | 2 |
| Workspace and projects | Half | Pop-out preview, layout switcher, custom shortcuts, project folders, versions | 2 |
| Colour, masks, retouch | Most | Real auto grade, before/after, saved looks, retouch, more masks | 3 |
| Audio | Most | Voice effects, sound library, master volume, whole-track cleanup | 3 |
| Captions and speech | Most | Bilingual captions, censoring, dictionary, natural voices | 3 |
| Doodles, stickers, carousels | Almost none | Nearly everything | 4 |
| Camera | None | Everything | 5 |
| Templates, kits, planning | Teleprompter only | Everything else | 6 |
| Publishing and insights | None | Everything | 7 |
| Generative AI | None | Everything | 8 |
| HDR and 2K export | HDR input, SDR output | 2K, 10-bit output, Dolby Vision | 2 and 9 |
| iPhone and iPad | None | Whole app | 10 |
| Agent automation (MCP) | 196 tools | Fixed port, per-client setup, tools for new features | Every phase |

## Decisions needed from you

Work on phases 0 to 4 can start without any of these.

| # | Decision | Recommendation | Needed before |
|---|---|---|---|
| 1 | Do you want an iPhone/iPad app? It needs a Mac with Xcode, a paid Apple Developer account and test devices. | Yes, but last, once the features have settled | Phase 10 |
| 2 | Will you create a Meta developer app and connect a professional Instagram account? | Yes, and start early: Meta's review is outside our control | Phase 7 |
| 3 | Who pays for AI video? Meta's price is reported as $0.08 per second of video, so a 10-second clip is about $0.80. | Each user enters their own API key | Phase 8 |
| 4 | Which GIF source? Tenor's API has closed. GIPHY's production key is paid, with the price on request. | Ship our own animated stickers first, add GIPHY if the price works | Phase 4 |
| 5 | Should styles sync between devices through a cloud account, or directly? | Directly over the local network or as a file, which keeps JamCut local-first with no server cost | Phase 6 |

## What cannot be copied exactly

| Edits feature | Why | What JamCut does instead |
|---|---|---|
| Clickable links to Reels, accounts and audio pages | I found no public API for this; the list itself says they work only when posted from Edits | Tag accounts when publishing; put links in the caption text |
| Instagram's full music library inside the editor | Licensed to Meta. The public Audio API covers a smaller, separately licensed catalog | Search that catalog and attach a track when publishing, plus bundled royalty-free music |
| Your saved Reels, saved audio, and Popular Topics | No public API found | Save links and audio yourself; trend research through Instagram's search APIs where allowed |
| Publishing AR effects (Effect Builder) | No public way to publish Instagram effects found | Prompt-based builder that makes effects for your own videos, shareable as a file |
| The KING preset | Promotes a specific film | Our own "Movie Poster" preset |
| Named licensed fonts, such as Filipe | Belong to their designers | Openly licensed fonts of the same character |

Two items on the list are better news than expected. Instagram has an official **copyright check** for uploaded, unpublished videos, and an official **Audio API** for attaching licensed music to Reels.

**On names and artwork.** JamCut will use the same plain names ("Blur in", "Word Highlight Box") so people find what they know. The looks are recreated from descriptions, never extracted from the Edits app. This keeps the repository's existing rule that no assets are copied from other apps. A trademark check on the more distinctive preset names belongs before a store release.

---

## How the work is organised

The rules in PLAN.md still apply: core op, then MCP tool, then UI; one action is one undo step; schema changes need a migration; tests ship with the feature. Three are added:

1. **Saved projects never change appearance.** Existing catalog ids keep their look. A different look gets a new id.
2. **Every catalog item has a picture test.** Each is rendered at set times and compared with an approved image.
3. **Slow devices matter.** Each effect has a frame-time budget, measured on Android and in software rendering.

Sizes: **S** is one small pull request, **M** is one to three, **L** is four or more.

```
Phase 0  Foundations ──┬── Phase 1  Creative library
                       ├── Phase 2  Editing and workspace ──┬── Phase 5  Camera
                       ├── Phase 3  Colour, audio, speech   └── Phase 6  Templates and planning
                       ├── Phase 4  Doodles, stickers, carousels
                       └── Phase 9  HDR export
Phase 7 Publishing and Phase 8 AI wait for decisions 2 and 3
Phase 10 iPhone and iPad comes after phases 1 to 6
```

---

## Phase 0: Foundations

Without this, 211 new looks would mean 211 pieces of hand-written shader code.

| # | Work | Size |
|---|---|---|
| F0 | **Clean baseline.** One test fails on `main` today: "covers every registered tool" (six tools have no test: `duplicateProject`, `removeMedia`, `purgeUnusedMedia`, `relinkMedia`, `renameElement`, `editCompoundClip`). Add them. Fix outdated README lines (tool count, HDR, panel count). Make multi-clip changes in `MultiPanel.tsx` one undo step; today they make one per clip. | S |
| F1 | **Catalog v2.** Add group, tags, search aliases, platform limits and status to `CatalogItem`. Split `catalog/visual.ts` into one file per catalog. | S |
| F2 | **Effect recipes.** An effect becomes data: a list of passes plus envelopes that change scale, position, rotation, opacity, blur or any parameter over time. Envelopes run at the clip start, at the clip end, across it, in a loop, or on beats. The renderer must receive clip-local time; it only gets timeline time today. Work is in `core/render/scene.ts` and `renderer/compositor.ts`. | L |
| F3 | **Transition parameters.** Direction, angle, easing, softness and bounce, so one wipe shader serves every wipe. Add perspective drawing for Cube. | M |
| F4 | **Text engine v2.** Draw the text once, then move letters, words or lines as separate pieces on the GPU. Add gradient fills, several shadows, textures and bevels. Today only the whole block can move. | L |
| F5 | **Frame history pass.** Keeps recent frames for Datamosh and Color Echo. Must give the same result when scrubbing as when exporting. | M |
| F6 | **Shared library panel.** Search, Saved, Recents, None, live preview and Apply All, used by every catalog. When no clip is selected, applying creates an adjustment layer. | M |
| F7 | **Picture tests and frame-time budget** for every catalog item, in CI. | M |

**Schema v4:** effect timing and beat sync, transition parameters, text style v2. Old projects open unchanged.

**Done when:** one item of each kind is rebuilt on the new system and matches its old picture.

---

## Phase 1: Creative library

The full item list is in the [catalog checklist](EDITS-PARITY-CATALOG.md).

| # | Work | Target | Size |
|---|---|---|---|
| 1.1 | Transitions, with a draggable duration handle on the timeline | 51 | M |
| 1.2 | Filters, on both the picture and adjustment layers | 80 | M |
| 1.3 | Caption styles, adding hard-cut, fade, marker and ghost modes | 39 | M |
| 1.4 | Text animations, each with a timing slider | 77 | L |
| 1.5 | Text presets | 35 | M |
| 1.6 | Video effects: first motion, entrance and exit; then light and texture; then frames and collage | 148 | L |
| 1.7 | Beat-synced effects: Less, More or Off, driven by the beat markers we already detect | All eligible | M |
| 1.8 | Cutout effects | 13 | M |
| 1.9 | Fonts | 604 | M |

**Unnamed items.** Edits has 170 more looks whose names are not published (87 effects, 41 text animations, 39 filters, 2 transitions, 1 text preset). Existing JamCut looks count towards these, and originals fill the rest. Named items ship first. Originals have to earn their place, so this number is a ceiling and not a quota.

**Fonts.** Use families under open licences that allow bundling, chosen to cover Classic, Modern, Typewriter, handwriting, display and seasonal styles, plus Japanese, Greek and other scripts. Ship about 40 in the app and download the rest on first use, because 600 fonts would make the installers far too big. Custom font import already works on all platforms; Edits has it only on the Mac. License files ship with the fonts.

**Text panel:** four tabs (Style, Animation, Effects, Text to speech), colour swatches, all capitalization options, centre snap guides, and bookmarked styles.

**Caption controls:** font size, letter spacing, lines per page, word-highlight on/off and position, all in one panel.

---

## Phase 2: Editing, workspace and projects

### Timeline and clips

| Feature | Today | Work | Size |
|---|---|---|---|
| Multi-track, waveforms, hide, mute, lock track, split, trim, reorder, replace, duplicate, undo, markers, freeze frame, crop, mirror, reverse, keyframes | Have | None | – |
| Select, Trim, Blade and Hand modes (A, T, B, H) | Missing | Cursor modes in `Timeline.tsx` | M |
| Roll trim | Missing | New `rollEdit` op and tool | S |
| Slip | Alt-drag only | Also in Trim mode | S |
| Q / W ripple trim | Have | Check against Edits with the magnet off | S |
| Group clips (⌘G) | Compound clips only | Light grouping that selects and moves together | M |
| Lock a single clip | Tracks only | Lock flag per clip | S |
| Link visual clips and sound effects; link audio clips | Partial (ripple anchors) | Two timeline toggles | M |
| Six align buttons | Missing | `alignElements` tool and buttons | S |
| Speed ramps | 8 presets; agents can set custom points | Draggable curve editor with Reset | M |
| Smooth slow motion | Missing | Generate in-between frames with FFmpeg, cached like stabilized copies | M |
| Play from start (Return), loop (⌘L) | Loop button only | Add shortcuts | S |
| Trim before import | Missing | In and out points in the import window | M |
| Aspect ratios | 8, without 5:4 | Add 5:4 | S |
| 2K resolution | Missing | Add 2K to canvas and export | S |
| Safe zones | Plain grid | Reels interface overlay and 3:4 profile crop | S |

### Workspace

| Feature | Today | Work | Size |
|---|---|---|---|
| Resizable and hideable panels, media search, filter, sort, folders, drag and drop | Have | None | – |
| Layout switcher | Show/hide only | Saved layouts for Timeline, Libraries and Attributes | M |
| Preview zoom and pan | Missing | Zoom control, Ctrl/⌘ with scroll | S |
| Pop-out preview for a second monitor | Missing | Second window on desktop; a browser window in web mode | M |
| Custom shortcuts | 5 fixed layouts | Key editor with conflict warnings, starting from any layout | M |
| Settings sidebar | Split across Home and dialogs | One window: Account, General, Automation, Shortcuts, Help, About | M |

The default shortcuts change to match Edits: ⌘B to split, ⌘G to group, ⌘L to loop, ⌘E to export.

### Projects

| Feature | Today | Work | Size |
|---|---|---|---|
| Search, pin, favourites, rename, duplicate, multi-select | Have | None | – |
| Sort | Date, name | Add favourites, duration and size | S |
| Square or 9:16 thumbnails | Missing | View toggle | S |
| Project folders | Missing | Folder column in `library.ts` | M |
| Project versions | Snapshots only | Named versions you can open and edit side by side | M |
| Example project | Missing | Small original project on first launch | S |

### Export

| Feature | Today | Work | Size |
|---|---|---|---|
| 720p, 1080p, 4K; 24, 30, 60 fps; no watermark; quality levels | Have | None | – |
| Estimated file size | Missing | Calculate from bitrate and length | S |

---

## Phase 3: Colour, audio and speech

### Colour, masks and retouch

| Feature | Today | Work | Size |
|---|---|---|---|
| All basic sliders, temperature, tint, HSL, wheels, curves, 16 log LUTs, `.cube` import, blend modes, opacity keyframes | Have | None | – |
| Auto colour | A fixed preset | Analyse the frame: exposure, white balance, contrast | M |
| Sharpen, noise reduction, vignette, grain | Separate effects | Also show in the Adjust panel | S |
| On/Off compare, Apply All, Reset | Reset only | Add both | S |
| Saved looks | Missing | Save a grade as a preset | S |
| Masks | 5 types with keyframes | Add heart, star, rounded and freehand shapes | M |
| Retouch | Missing | Skin smoothing limited to skin tones inside the face or person mask; Auto and Custom with strength | L |

### Audio

| Feature | Today | Work | Size |
|---|---|---|---|
| Mute, volume (up to 1000%; Edits stops at 150%), fades, voice enhance, ducking, extract, waveforms, beat markers, cut silences, microphone choice, countdown | Have | None | – |
| Reset beats | Missing | Button and tool | S |
| Auto adjust audio | Loudness per clip | Balance all clips in one step | M |
| Enhance a whole track | Per clip | Track-level control | S |
| Master volume and limiter switch | Fixed limiter at −0.5 dB, level meter | Top-bar slider, 0 dB limiter option | S |
| Voice effects | Missing | 15 or more: Echo, Lo-Fi, Demon, Alien, Helium, plus radio, megaphone, robot, cave and others; grouped as Music, Voice, Singing | M |
| Sound effects | Your own folder only | 200 or more, with waveform, length, search, saved and recents | L |
| Royalty-free music | Your own folder only | Starter library with moods and search | M |
| Script box while recording voiceover | Teleprompter overlay | Show it in the recorder | S |

The sound library covers every documented entry: Pop, Pop (cartoon), Lip pop (sharp), Whoosh (airy), Ding (bubbly), Arrow impact, Riser (braam), Boing, Beep (machine), Beep and Double beep. It also covers the bass drops, booms, fireworks, punchline, slide whistle, ASMR and summer themes. Sounds are generated by our own code or come from public-domain (CC0) sources, with the source of each one recorded.

### Captions and speech

| Feature | Today | Work | Size |
|---|---|---|---|
| Automatic captions, language detection, transcript editing | Have | Confirm editing stays smooth while it runs | S |
| Choose which tracks are captioned | Partial | Track picker | S |
| Bilingual captions, 15 languages | Missing | Second caption line; translation on the device, with Claude as an option | L |
| Profanity censoring | Missing | Word list per language, hide text and optionally beep | S |
| Personal dictionary and rules | Missing | Names and replacements applied to every transcript | S |
| Natural text-to-speech | System voices | On-device neural voices, downloaded on first use | M |
| Megaphone, Whisper, Vampire and Radio voices | Missing | A voice combined with a voice effect | S |

---

## Phase 4: Doodles, stickers and carousels

| # | Feature | Approach | Size |
|---|---|---|---|
| 4.1 | **Doodles** | New `doodle` clip type that stores strokes as points, so they stay sharp at 4K. 24 original brushes, size, opacity, colour, eraser. Motion with speed, Wiggle and Loop. Pen pressure where supported | L |
| 4.2 | **Stickers** | Grow from 20 to 1,600 or more, from openly licensed sets plus originals, downloaded in packs. Search and alignment guides. Animated stickers | L |
| 4.3 | **GIFs** | Animated GIF and WebP as clips; online search depends on decision 4 | M |
| 4.4 | **Your own cutout stickers** | Cutouts exist; save them to a library for reuse | S |
| 4.5 | **Solids, gradients and patterns** | Edits has no generators tab; a cheap way to go further | S |
| 4.6 | **Carousel editor** | New project type with up to 20 slides, each with its own layers. Collage layouts, paper and CD-case frames, and pictures that run across two slides. Exports images and videos together | L |

**Schema v5:** doodle clips and carousel projects.

---

## Phase 5: Camera (Android first)

| # | Feature | Approach | Size |
|---|---|---|---|
| 5.1 | Recording | Native Android camera screen: HD, 2K and 4K, frame rate, SDR or HDR, 10 minutes per clip, multiple takes. Written in Java, because a web page cannot control 4K or HDR recording reliably | L |
| 5.2 | Teleprompter | The existing script scrolling above the preview, near the lens | M |
| 5.3 | Timer, countdown, clip limit, speed, flash, music playback while filming | Camera screen controls | M |
| 5.4 | Live filters | The same looks as the editor | M |
| 5.5 | Live green screen and live retouch | Person mask on each frame. Lower resolution on slower phones | L |
| 5.6 | Webcam recording on computers | Simple version with teleprompter; Edits does not have this | S |

What a phone can record depends on its hardware, so the app only offers what it finds.

**Phone layout.** Edits is designed for touch. This phase also reviews the editor on a phone-sized screen: larger targets, bottom toolbars, and pinch to zoom.

---

## Phase 6: Templates, kits and planning

| # | Feature | Approach | Size |
|---|---|---|---|
| 6.1 | **Templates** | Save a project as a template with replaceable slots, locked clips and beat timing. Fill it by choosing clips. Ships with about 20 originals. "Copy a Reel's timing" works from a video file you provide | L |
| 6.2 | **Kits** | Colours, text styles, caption styles, fonts and audio in one bundle. Extends the existing brand folder | M |
| 6.3 | **Style sync** | Saved styles and kits move between devices; depends on decision 5 | M |
| 6.4 | **Ideas** | Notes, saved links, saved audio, and 10 suggestions a week | M |
| 6.5 | **Storyboards** | Slots with script, notes and several takes, connected to the teleprompter and camera; sends the result to the timeline | L |
| 6.6 | **Assistant** | Chat that suggests ideas and can edit using the existing tools. Needs a Claude key. Uses your Instagram numbers after Phase 7 | M |
| 6.7 | **Auto transitions** | Choose transitions from the shot changes, motion and beats we already detect | M |
| 6.8 | **Effect builder** | Describe an effect or give a reference photo; Claude writes an effect recipe (F2) you can preview, adjust and share | M |

---

## Phase 7: Publishing and insights

Depends on decision 2.

| # | Feature | Approach | Size |
|---|---|---|---|
| 7.1 | Connect Instagram and Facebook | Official sign-in, with tokens in the system's secure storage. Public release may need a small server, because Meta's app secret cannot ship inside the app | M |
| 7.2 | Publish Reels | Caption, cover, tags, location, and Trial Reels | M |
| 7.3 | Publish carousels, Stories and Facebook Reels | Meta's documentation is inconsistent about Stories, so test that first | M |
| 7.4 | Licensed music on Reels | Instagram's Audio API: search and attach when publishing | M |
| 7.5 | Copyright check | Instagram's check on the uploaded, unpublished video | S |
| 7.6 | Post drafts | Kept in JamCut; I found no API for Instagram's own drafts | S |
| 7.7 | Insights | Views, retention, likes, shares, comments; compare two Reels; audience; PDF report | L |
| 7.8 | Inspiration feed | Only what Instagram's search APIs allow. Otherwise links you save | M |

**Publishing always asks you first.** An agent can prepare a post, but a person confirms it in the app. Edits gives agents no publishing tools either.

**Start with your own account.** Meta generally lets a developer app be used with its owner's accounts before review. Confirm that first, then apply for review for everyone else.

---

## Phase 8: Generative AI

Depends on decision 3. Nothing is sent anywhere until the user adds a key and sees the estimated cost.

| # | Feature | Approach | Size |
|---|---|---|---|
| 8.1 | Provider layer | One interface for generating images and video. Meta's Muse Video 2 and Muse Image 2 first, with room for others. Progress, cost estimate and cancel | M |
| 8.2 | Generate and extend clips | 4 to 30 seconds, six aspect ratios, reference images, synced audio | M |
| 8.3 | Animate a photo | Photo to video | S |
| 8.4 | Restyle | Remove people, Dolly out, Multi-angle, Drone zoom out, and 20 or more styles as saved prompts | M |
| 8.5 | Notes pinned to a frame | "Swap steam for confetti" at a chosen moment | M |
| 8.6 | Local option for Remove people | Fill from neighbouring frames when the camera is still | M |

Generated clips are marked as AI-made in the project and in the exported file's metadata.

---

## Phase 9: HDR export

Today HDR footage is converted to standard range, and the renderer works in 8 bits. HDR export changes the core of the rendering system, so it stands alone.

| # | Work | Size |
|---|---|---|
| 9.1 | 16-bit rendering, used when the project is HDR so that SDR stays fast | L |
| 9.2 | Effects, filters, LUTs and text that behave correctly in HDR | L |
| 9.3 | HDR export (HLG, 10-bit HEVC) on every platform | M |
| 9.4 | Dolby Vision on Apple computers, using Apple's own encoder through the existing Swift helper | M |
| 9.5 | HDR preview where the screen supports it | M |

Dolby Vision on Windows, Linux and Android is not planned: those exports are HLG, which still plays as HDR.

---

## Phase 10: iPhone and iPad

**The obstacle.** JamCut's engine runs on Node.js and starts separate programs such as FFmpeg. iOS does not let an app start other programs. About 20 source files depend on this.

| # | Work | Size |
|---|---|---|
| 10.1 | **Trial build first.** Open a project, play it and export 10 seconds on a real iPhone. This decides the approach and the oldest iOS version we can support. Edits supports 16.3; the web video tools we would rely on are complete only from iOS 26, so older versions need more native code | M |
| 10.2 | **Media layer.** Put all FFmpeg use behind one interface, with a second version on Apple's media frameworks. Useful on the Mac too | L |
| 10.3 | **App shell.** The existing interface and renderer, with a Swift layer for files, Photos, sharing and storage | L |
| 10.4 | **Apple features.** Camera (Phase 5), subject detection (the existing Swift helper is a starting point), Apple Pencil, larger iPad layout | L |
| 10.5 | **App Store release.** Signing, TestFlight, privacy details, review | M |

If you want iPhone sooner, do 10.1 straight after Phase 0. It is small and removes the biggest unknown.

---

## Agent automation (every phase)

| Feature | Edits | JamCut today | Work |
|---|---|---|---|
| Tools | 31 home + 280 editor | 196 | Every new feature adds its tools. Group them as Home and Editor. We match what agents can do, not the number |
| Address | Fixed: `127.0.0.1:19501/mcp` | Random port | Fixed default port, different from Edits so both can run |
| Setup | Claude Code, Codex, Cursor, ChatGPT, Muse | One general page | Ready-made instructions per client |
| Limits | Same computer, token required, no publishing | Same | Keep |

Edits leaves licensed music out of exports started by agents. JamCut will do the same with any track attached through Instagram.

---

## Recommended order

| Release | Contents | What you can say after it |
|---|---|---|
| **A** | Phase 0, transitions, filters, caption styles | "Looks like Edits" |
| **B** | Rest of Phase 1, timeline tools and shortcuts from Phase 2 | "Edits like Edits" |
| **C** | Rest of Phase 2, Phase 3 | The desktop editor matches, apart from HDR, publishing and AI |
| **D** | Phases 4 and 5 | The Android app matches for shooting and decorating |
| **E** | Phases 6 and 7 | Plan, edit, publish, measure |
| **F** | Phases 8 and 9 | AI video and HDR |
| **G** | Phase 10 | iPhone and iPad |

Start the Meta developer app during release B so that review does not hold up release E.

## Risks

| Risk | Response |
|---|---|
| Too many looks, uneven quality | Named items first; picture tests; drop weak originals |
| Slow playback on Android | Frame-time budget in CI; lower-quality preview versions |
| Installers get too large | Fonts, stickers, sounds and models download when first used |
| Meta changes its API or declines review | Publishing is separate from the editor; export and share always work |
| Flashing effects can trigger seizures | Warning on Strobe, Flicker and Flash, with a limit on flash rate |
| Recreated looks are too close to Edits | Work only from descriptions; check distinctive names before store release |

## What this plan is based on

- **The code:** read on 1 January 2027. Core, engine and MCP tests: 226 passed, 14 skipped, 1 failed (see F0). The desktop interface tests were not run.
- **The Edits feature list:** taken as given. I did not compare it with the app itself.
- **Outside services:** checked by web search, not on the official pages, which this environment could not open. Check them again before starting phases 7, 8 and 10.

| Topic | Source |
|---|---|
| Publishing fields, Trial Reels | [Instagram media reference](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media), [content publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing) |
| Copyright check | [Copyright detection](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/copyright-detection) |
| Licensed music | [Instagram Audio API](https://developers.facebook.com/documentation/instagram-platform/content-publishing/audio-api) |
| Facebook Reels | [Reels publishing API](https://developers.facebook.com/documentation/video-api/guides/reels-publishing.md) |
| Muse pricing | [Meta Model API pricing](https://dev.meta.ai/docs/pricing-rate-limits) |
| Tenor closing, GIPHY fees | [9to5Google](https://9to5google.com/2026/06/30/google-tenor-api-gif-updates/), [GIPHY support](https://support.giphy.com/hc/en-us/articles/10389869671322-Is-there-a-fee-for-using-GIPHY-s-API) |
| iOS limits | [Apple developer forum](https://developer.apple.com/forums/thread/706855), [WebCodecs support](https://caniuse.com/webcodecs) |
| Dolby Vision | [Apple: HDR video metadata](https://developer.apple.com/documentation/technotes/tn3145-hdr-video-metadata) |
