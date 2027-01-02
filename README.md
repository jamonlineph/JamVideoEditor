# JamCut Studio

> **Renamed from OpenEdits Studio.** Existing setups keep working: an `~/Movies/OpenEdits` or `~/Videos/OpenEdits` workspace is still used when there is no JamCut one, `OPENEDITS_*` environment variables are read as `JAMCUT_*`, the `openedits` and `openedits-web` commands still work, and the old token header and cookie are accepted. The Android app has a new package id (`app.jamcut.studio`), so it installs beside the old one; uninstall OpenEdits Studio after moving any exports you want to keep.

A local-first video editor with a built-in MCP server. Creators edit in the desktop UI, and AI agents inspect and edit the same live composition through MCP tools.

**Status: Phases 1–5.** The composition engine, persistence, a GPU compositor with frame capture, previews and export, audio analysis, word-ID transcript editing, on-device vision, a hands-free autopilot, an MCP server with 216 tools, and the Electron desktop app. Everything is covered by tests, including end-to-end tests that drive the real app window.

## Install the app

Installers are built by the **Build apps** GitHub Actions workflow on every push (download them from the run's *Artifacts*), and attached to a GitHub release when a `v*` tag is pushed. They bundle everything the editor needs, FFmpeg included: no Node.js or Homebrew required.

| Computer | File | How to install |
| --- | --- | --- |
| Mac with Apple Silicon (M1 and later) | `JamCut-Studio-<version>-mac-arm64.dmg` | Open the .dmg and drag **JamCut Studio** to Applications. |
| Mac with an Intel processor | `JamCut-Studio-<version>-mac-x64.dmg` | Same. |
| Chromebook or Linux PC (Intel/AMD) | `JamCut-Studio-<version>-linux-amd64.deb` (or `-x86_64.AppImage`) | See *Chromebook* below; on other Linux, `sudo apt install ./JamCut-Studio-…-amd64.deb`. |
| Googlebook, Android tablet or phone | `JamCut-Studio-<version>-android.apk` (one file for ARM and Intel/AMD) | Open the file and allow installing it. Everything runs inside the app: see *Googlebook and Android* below. |
| Chromebook or Linux on ARM | `JamCut-Studio-<version>-linux-arm64.deb` (or `-arm64.AppImage`) | Same. |
| Windows | `JamCut-Studio-<version>-win-x64.exe` | Run the installer. |

**First launch on a Mac.** The app is ad-hoc signed, not signed with an Apple Developer ID, so macOS asks before opening it the first time. Double-click it once, then go to **System Settings → Privacy & Security** and click **Open Anyway** (on older macOS, right-click the app and choose **Open**). To ship without this step, sign and notarize with a Developer ID: set `mac.identity` in `electron-builder.yml` and add the certificate to the workflow's secrets.

**Chromebook.** Turn on Linux (**Settings → About ChromeOS → Developers → Linux development environment**), download the `.deb` for your Chromebook's processor (most are Intel/AMD → `amd64`; ARM Chromebooks such as MediaTek models → `arm64`), then double-click it in the Files app and choose **Install**. JamCut Studio then appears in the launcher under *Linux apps*. Video preview and export run on the processor, so expect them to be slower than on a Mac.

**Googlebook and Android.** Install `JamCut-Studio-<version>-android.apk`: open the file on the Googlebook (or tablet, or phone) and allow installing apps from that source when asked. Then start **JamCut Studio** from the launcher. That is all: no Linux Terminal, no `.deb`, no account.

- The app contains the whole editor: the engine, FFmpeg and ffprobe, eSpeak NG for text to speech, and the same UI and compositor as the desktop app. Transcripts and captions run on the device with Whisper base, as do subject and speaker detection. One `.apk` covers 64-bit ARM (`arm64-v8a`) and Intel/AMD (`x86_64`) devices, Android 10 and later.
- **Projects:** JamCut Studio starts on Home. Search or filter your past projects, or choose **Resume editing**. Use **Home** in the editor to visit your projects without closing the current edit.
- **Importing:** **Import media** in the editor and **Start from files** on Home open Android's file picker. You can also share videos, music or pictures to JamCut Studio from Files, Photos or any other app (or use *Open with* for videos). Shared files land in the Home screen's **Inbox** and in the open project's media library.
- **Exports** are kept in the app's workspace; the export dialog's **Download** button copies a video to *Movies/JamCut Studio* (it then shows up in Photos and Files), audio to *Music* and pictures to *Pictures*.
- **Editing in a resized window:** use the tools row to open Media, Text, Captions and other libraries. Scroll the row horizontally in narrow windows. **Inspector** edits the selected clip. The library and inspector open over the preview in compact windows, leaving the timeline accessible. **Fit** shows the full cut in the timeline.
- **Playback quality:** **Preview → Quality → Auto** lowers preview resolution when playback falls behind. **Auto** shows the reduced resolution when it lowers quality. **Draft** starts low and **High** favors detail. **Try MediaCodec** is an experimental Android preview option for eligible H.264 and HEVC clips. The player falls back to software decoding when the hardware decoder cannot supply a frame.
- **Editing cache:** open **Proxies** in the preview controls or **Settings → Storage** to generate smaller proxies for supported SDR video such as H.264, HEVC and AV1. It shows the storage used by proxies, previews and thumbnails and lets you clear them. Exports use the original media.
- **Fast Export:** pick **Fast Export · 720p** or **Fast Export · 1080p** for an H.264 MP4 at 30 fps. Android tries an available hardware encoder after a runtime check and falls back to a faster software encoder. The regular export option uses the project's settings.
- **Export progress** stays in the editor header if you hide the dialog. Reopen **Export** to cancel an active render or download a finished video.
- **On a phone or an upright tablet** the preview is on top, the timeline under it, and a toolbar at the bottom that changes with what you select. Tap a clip to select it, drag its ends to trim, hold it to pick it up, hold and let go for its menu, and pinch to zoom the timeline. Drag the top of a panel to make it taller.
- **Share and receive:** a finished export has a **Share** button that opens Android's share sheet, and a video shared to JamCut from another app lands in the open project.
- **Voiceovers** use the device's microphone (the app asks the first time).
- **Exports keep going in the background**: while the editor is open the app shows a quiet notification, which keeps Android from pausing it.
- The models for transcripts, subject detection and speaker detection come with the app (about 150 MB), so they work without internet, also right after installing. Transcripts use whisper.cpp instead when it and its model are installed, which is faster and more accurate.
- Preview and export run on the device's processor and GPU. Long 4K exports take a while on a small device.

<details><summary>How the Android app works</summary>

The app is a thin Android shell (`apps/android`, five Java classes, no libraries) around the same engine the desktop apps run:

- `Engine.java` starts `node cli.mjs serve --web` with Node.js built for Android, and waits for its link. Android only lets apps run files installed from the APK's `lib/<abi>/` folder under `lib*.so` names, so every program and library ships as `lib_<name>.so`; at start-up the app recreates their real names as symlinks (`files/runtime/bin`, `files/runtime/lib`) and points `PATH` and `LD_LIBRARY_PATH` there. The engine's JavaScript and the UI are unpacked from the APK's assets when the app is installed or updated.
- `MainActivity.java` shows the editor's page in a WebView. A second WebView, behind it, runs the compositor page (`render-host.html`). The engine runs with `JAMCUT_RENDER_HOST=web`, so instead of starting a hidden Electron window it waits for that page to connect over `/web/render-host` and sends it the same render requests. Previews, frame captures and exports all go through it.
- `SplashScreen.java` is the start-up screen, with the engine's log and a restart button if it cannot start. `SharedFiles.java` copies files shared to the app into the workspace inbox, and saves exports to Movies, Music, Pictures or Downloads.
- `EngineService.java` is a foreground service that keeps the engine running while the window is in the background.

The native programs come from [Termux](https://termux.dev)'s package repository (`nodejs-lts`, `ffmpeg`, `espeak` and the libraries they need), which builds them for Android's own C library. `apps/android/fetch-runtime.mjs` downloads them and works out which libraries each program loads.

Build it yourself with the Android SDK (build-tools and an `android-34`+ platform; no Gradle):

```bash
ANDROID_HOME=/path/to/android-sdk npm run dist:android
```

The `.apk` lands in `release/dist`. Set `ANDROID_KEYSTORE`, `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_ALIAS` to sign with your own key, so new versions install over old ones (the CI workflow reads them from secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`). Without them each build has a throwaway key, and installing a newer build means uninstalling the old one first. `ANDROID_ABIS=arm64-v8a` builds a smaller APK for ARM only. CI installs every build on an Android emulator and edits, renders and exports a video with it (`apps/android/emulator-test.sh`).

</details>

**Connect an AI tool on Googlebook or Android.** Choose **MCP settings** in the Home or editor header, pick Claude Code, Codex, Cursor or Antigravity, and choose **Copy setup**. You do this once: the address (`http://127.0.0.1:19517/mcp`) and the private token stay the same when JamCut restarts. If another program has that port, the window says so and shows the address in use. **New token** locks out every tool you set up before. Keep JamCut open while an AI tool uses it; only programs on the same device can reach it. If the tool runs outside Android (a Linux environment or a computer), expand the ADB instructions in the same window and run that command first. If your device does not support forwarding, run the editor engine and the AI tool in the same Linux environment using the setup below. That engine uses its own workspace.

**Googlebook, the Linux way (optional).** The editor also runs in a Googlebook's Linux Terminal and opens in Chrome, if you prefer that:

1. Open the **Terminal** app (turn on the Linux Terminal in the Googlebook's settings first if you have not used it yet).
2. Find out which file you need: `dpkg --print-architecture` prints `amd64` or `arm64`. Download the matching `JamCut-Studio-<version>-linux-<amd64|arm64>.deb` and put it where the Terminal can see it.
3. Install it from the folder the file is in: `sudo apt update && sudo apt install ./JamCut-Studio-*.deb`
4. Start the editor: `jamcut-web`. It prints a link like `http://localhost:19517/?token=…`. Open that link in Chrome on the Googlebook. If the Googlebook asks whether to allow the port, allow it. For an icon in the launcher, choose **Cast, save and share → Install page as app** in Chrome's menu.

In Chrome, **Import** uploads files from the Googlebook into the editor's workspace (`~/Videos/JamCut/uploads` inside Linux), and a finished export has a **Download** button that saves it to the Googlebook's Downloads. Give the Terminal as much memory as you can in its settings. `JAMCUT_PORT=5000 jamcut-web` uses another port.

The same command works on any Linux machine without a desktop, for example a server reached with `ssh -L 19517:localhost:19517 …`.

**Build an installer yourself:** `npm run dist -- --mac --arm64` (on a Mac; the .dmg needs macOS), `npm run dist -- --linux --x64`, or `npm run dist -- --win --x64`. Output goes to `release/dist`. Run `node scripts/fetch-tools.mjs --platform <darwin|linux|win32> --arch <arm64|x64>` first to bundle FFmpeg; without it the app uses the FFmpeg on the computer's PATH.

## Quick start

```bash
npm install
node node_modules/electron/install.js   # only if the Electron binary did not download during install
node scripts/fetch-models.mjs # caption, cutout and speaker models (about 150 MB); installed apps include them
npm test                      # builds (including the Swift Vision helper), then runs all tests
node packages/mcp/dist/cli.js doctor
node packages/mcp/dist/cli.js mcp-config   # prints the `claude mcp add ...` line
npm run app                   # builds, then opens the desktop app
```

The app joins the engine already running for the workspace, or starts one. An agent connected over MCP edits the same project you see, and its edits show up live with a note saying who made them. If the engine ever stops, the window restarts it and reconnects on its own, with the project as it was.

### Windows and Linux

The editor runs on macOS, Windows and Linux. You need Node.js 22+ and FFmpeg on the `PATH` (Windows: `winget install Gyan.FFmpeg`; Ubuntu/Debian: `sudo apt install ffmpeg`). Run `node packages/mcp/dist/cli.js doctor` to see what is installed. Some features depend on optional software:

| Feature | macOS | Windows | Linux |
| --- | --- | --- | --- |
| Editing, effects, transitions, color, LUTs, text, audio, export | yes | yes | yes |
| Export encoders | VideoToolbox | libx264 / libx265 (software) | libx264 / libx265 (software) |
| Remove silences | yes | yes | yes (from the audio when there is no transcript) |
| Transcripts, captions, filler and retake removal, auto edit | whisper.cpp, else Whisper base (ONNX, included) | same | same |
| Speaker detection (who speaks when) | yes | yes | yes |
| Text to speech | system voices | Windows voices | eSpeak NG (`sudo apt install espeak-ng`) |
| Auto reframe, cutouts, tracking, subject effects | Apple Vision (macOS 14+; ONNX models on 12–13) | ONNX models (included) | ONNX models (included) |

The app greys out what this computer cannot do and says what to install. For transcripts, put `whisper-cli` from the [whisper.cpp releases](https://github.com/ggml-org/whisper.cpp/releases) on the `PATH` (or set `JAMCUT_WHISPER` to its path) and download `ggml-large-v3-turbo-q5_0.bin` to the path `doctor` prints. Without a GPU (virtual machines, remote desktops) the preview and exports render in software, which is slower but looks the same.

### Keep generated files out of iCloud

If `~/Documents` syncs to iCloud with "Optimize Mac Storage", macOS can evict files in `node_modules` and the build output. Code that reads an evicted file then waits for it to download, which looks like a hang. This checkout keeps generated folders in `*.nosync` directories, which iCloud skips, behind symlinks: `node_modules -> node_modules.nosync`, `packages/*/dist -> dist.nosync`, `apps/desktop/dist`, `packages/engine/bin`, `.test-media` and `.test-workspaces`. `npm ci` replaces the `node_modules` symlink with a real folder. After running it, move the folder back:

```bash
rm -rf node_modules.nosync && mv node_modules node_modules.nosync && ln -s node_modules.nosync node_modules
```

Connect Claude Code:

```bash
claude mcp add jamcut -- node "$PWD/packages/mcp/dist/cli.js" mcp   # run from the repo root
```

## CLI

| Command | What it does |
| --- | --- |
| `jamcut serve [--port N] [--web]` | Runs the engine. MCP over Streamable HTTP is at `/mcp`, live patches and UI calls go over the WebSocket at `/live`, and `/health` reports status. With `--web` it also serves the editor to a browser on the same machine and prints its link (this is what `jamcut-web` and the Android app run). With `JAMCUT_RENDER_HOST=web` the compositor is a page (`/render-host.html`) that connects to the engine, instead of a hidden Electron window it starts. |
| `jamcut mcp` | Starts a stdio MCP server. It joins a running engine if there is one; otherwise it hosts one, which other clients can join over HTTP. |
| `jamcut call <tool> '<json>'` | Calls a single tool and prints the JSON result. |
| `jamcut repl` | Interactive prompt; each line is `<tool> <json>`. |
| `jamcut tools [--json]` | Lists implemented and planned tools. |
| `jamcut doctor` | Checks ffmpeg, ffprobe, whisper.cpp and the Whisper model. |

`--workspace DIR` (or `$JAMCUT_WORKSPACE`) points the CLI at a different workspace. The default is `~/Movies/JamCut` on macOS and `~/Videos/JamCut` on Windows and Linux (an existing `~/Movies/JamCut` is kept).

## Conventions (enforced everywhere)

- **Time:**
  - Timeline positions and durations are float seconds.
  - Source timestamps are suffixed `*SourceSeconds`.
  - Keyframe times are `offsetSeconds` measured from the element start, so they move with the clip.
- **Canvas:**
  - Coordinates are normalized to 0..1, with the origin at the top left and +y pointing down.
  - An element's `(x, y)` is its **center**.
  - A media element's size is `baseline fit (cover|contain) × scale`, so changing the aspect ratio or resolution keeps relative placement.
- **Rotation:** degrees, clockwise.
- **Colors:** `#RRGGBB` or `#RRGGBBAA`.
- **Volume:** linear gain from 0 to 10, where 1 is 0 dB and 10 is +20 dB. `setSound` also accepts `volumeDb`.
- **Undo:** every mutating tool call is exactly one undo step. That includes `splitAt` with 1,000 timestamps. `saveRevision` and `revert` give numbered snapshots, and a revert can itself be undone.
- **Concurrency:** mutations accept `expectedVersion` and fail with `VERSION_CONFLICT` if it is stale. Each history entry records who made the edit: `ui`, `cli` or `mcp:<client>`.

## Architecture

```
packages/core     Pure TypeScript with no I/O:
                  - zod schema and migrations
                  - canvas math and timeline solver
                  - ops, keyframes and speed curves
                  - immer-patch history and the catalog
packages/engine   Node runtime:
                  - workspace and Library (Project.db)
                  - per-project SQLite (state, revisions, undo history)
                  - locks, ffprobe and the EngineHost
                  - audio mixdown and DSP, frame server and exporter, job manager
packages/renderer WebGL2 compositor: layers, masks, color pipeline, LUTs, effects,
                  blend modes, transitions, text and caption rasterizing
packages/render-host  Hidden Electron window that runs the compositor for the engine
packages/mcp      Tool registry (defineTool), MCP server, HTTP/WebSocket server,
                  stdio-to-engine proxy, CLI
```

### Rendering

- `evaluateScene` (core) turns the project at a time into an ordered list of layers. The same compositor will draw the desktop UI's preview, so previews, captures and exports match.
- The engine starts a hidden Electron window on first use and stops it after two idle minutes.
- FFmpeg decodes the original media and the frame reader uses presentation timestamps, including for variable-frame-rate clips. Tests cover source frame selection through speed changes, trims, reverse and transitions. Editing proxies preserve the source timing for preview.
- Exports read the composited pixels back and encode with FFmpeg's VideoToolbox H.264/HEVC encoders (or ProRes). Audio comes from the engine's own mixdown (per-clip time-stretch, volume, fades, voice enhance, ducking, limiter).
- Images for agents: `captureFrame`, `frameSheet`, `captureSourceFrames`, `view_media`, `previewVideoFrames` and `view_render` return MCP image content as well as file paths.
- Every effect and transition in the catalog is drawn. Subject effects need their subject mask, made by Apple Vision on macOS and by the included models elsewhere.
- Built-in camera LUTs are generated from each vendor's published log curve and gamut matrix, with a filmic highlight roll-off. They are a good starting point rather than the vendors' own technical LUTs: Apple Log 2 uses the Apple Log curve, D-Log M the D-Log curve, and Canon and DJI gamuts are approximated by Rec.2020. Custom `.cube` files work too.
- HDR (HLG/PQ) sources are tone-mapped to standard range. HDR export is not available yet.

### Audio analysis

`loudness` (FFmpeg EBU R128), `audioLevels`, `findPauses`, `quietPoint`, `audioOnsets` (with beat markers), `audioChords`, `audioSpectrum` (hum and whine detection) and `processAudio` (EQ, hum notch, denoise, speech-band voice isolation, LUFS normalization). Each tool can analyze an element (times in timeline seconds), a media file (source seconds) or the whole timeline mix.

### Timeline

- The **main track** is magnetic. It stays gapless while the magnet is on, so inserts, deletes, trims, speed changes and reorders ripple downstream.
- **Free tracks** are typed lanes: overlay, adjustment, shape, text, sticker, caption, music, sfx, voiceover and audio. When a new element would overlap one already on a lane, it moves to a new lane.
- **Ripple tiers:**
  - **Tier 1:** a free element is anchored to the main clip under its start and follows it.
  - Two switches on the timeline choose what follows: **Link clips** (pictures, text and sound effects) and **Link audio** (music and voice).
  - **Tier 2:** unanchored free elements downstream of a main-track edit shift by the same amount.

- **Groups:** grouped clips are selected, moved, copied and deleted together; a second click takes one of them.
- **Clip lock:** nothing can change a locked clip, and edits elsewhere do not move it.

### Persistence

Each project lives at `<workspace>/projects/<id>/project.db`. The document autosaves on every commit, and the undo/redo stacks are persisted too, so undo still works after a restart.

### Live sharing

- One engine owns the workspace and writes `.engine.json` with its port and bearer token (mode 0600).
- The port is 19517 (`httpPort` in `settings.json`), or a nearby free one when another program has it. The token is kept in `<workspace>/.web-token` (mode 0600) until **New token** replaces it, which ends every MCP session using the old one.
- `jamcut mcp` proxies to that engine, so every agent and the UI see one composition.
- The HTTP server binds to loopback only. It requires the token and rejects foreign Host and Origin headers. The one exception is `/live`, which also accepts `file://`, the origin of the desktop app's page; it still needs the token.

### Browser mode

`jamcut serve --web` serves the desktop app's UI as a web page from the engine, for machines where no window can be opened (a Googlebook's Linux Terminal, a headless server).

- The page is the same React UI, built a second time for browsers (`apps/desktop/dist/web`). What the Electron window did with Node is swapped at build time for small stand-ins in `apps/desktop/src/web`: ffmpeg processes for the live preview run beside the engine and stream their frames over a WebSocket (`/web/spawn`), file dialogs become uploads to `<workspace>/uploads`, local files are read through `/web/file` (with range requests), and "Show in file manager" becomes a download.
- The link carries a token that is kept in `<workspace>/.web-token`. Opening it once stores the token in an HttpOnly, SameSite cookie, so the installed web app keeps working across restarts. Requests must come from the page's own origin and name this machine's loopback as their host; the server still listens on loopback only.
- The engine's compositor window is never shown, so without a display server it runs with Chromium's headless platform.

## Desktop app (`apps/desktop`)

- **Process model.** The Electron main process starts or joins `jamcut serve` and opens one window. The window is a pure `/live` client: every button, slider and drag calls the same tool handlers agents use. The engine runs in its own process on the Node.js built into Electron and stores projects with Node's built-in SQLite (`node:sqlite`), so the app has no native modules and needs no separate Node install. In the packaged app the same binary also serves as the hidden compositor window (`--jamcut-render-host`).
- **Home.** A project grid with search, pinned and favorite filters, rename, delete, and a new project at any aspect. Also the inbox (one click makes a project), and autopilot jobs.
- **Settings.** One window, from Home or the editor: language and theme, connecting AI tools, keyboard shortcuts, storage, help, and the version and licences.
- **Choosing the part to import.** After picking files, each clip has a player and two handles. Only that part goes on the timeline; the file stays whole, so the clip can be made longer later. **Skip** adds whole clips.
- **Layouts and preview zoom.** Three layouts give the timeline, the library or the inspector the full height, and each remembers its sizes. Zoom the preview with Ctrl and the wheel, a pinch, or the buttons; move it with the Hand tool or two fingers; **Fit** resets it.
- **Guides and sizes.** Canvases include 5:4, and exports 2K (1440 on the short side). **Editor tools** has outlines for what the Reels interface covers and for the 3:4 profile crop; they are never exported. The Export window estimates the file size.
- **Editor.** Four panes:
  - **Media dock:** import, drag and drop, filters, and audio from `brand/music` and `brand/sfx`; text presets and caption styles; filters, effects, transitions, LUTs and stickers. Every filter, effect, transition, adjust preset and LUT tile shows a preview drawn by the real compositor on built-in sample pictures; hovering a tile animates it (effects sweep in, transitions play, LUTs slide a log/Rec.709 divider).
  - **Viewport:** the WebGL compositor, the same one export uses. It has on-canvas move, scale and rotate handles, which preview live and commit one undo step on release, plus a 10% grid and the transport.
  - **Inspector:** the 43 tool panels filtered to the selected clip, with sliders that commit on release, keyframe diamonds at the playhead, curves, HSL, wheels, effects, captions and text-to-speech. With nothing selected it shows canvas, ripple, brief and transcript actions.
  - **Text:** one panel for titles and captions, with Style, Animation, Effects and Voice tabs. Looks can be saved by name and used in every project. Text snaps to the middle of the picture while you drag it (hold Alt to move it freely).
  - **Timeline tools:** Select (A), Trim (T), Blade (B) and Hand (H). In Trim, dragging a cut moves it between two clips without changing the total length, and dragging inside a clip slips its footage; both show the frames at the edges. With a finger, hold a clip before slipping it.
  - **Several clips:** Ctrl+G groups them (on a phone: **Select more**, then **Group**). Six buttons align the selection to the edges or the middle of the picture, measured as drawn.
  - **Speed curve and smooth slow motion:** drag, add and remove the points of a speed ramp. **Smooth slow motion** makes the missing frames on the device, after showing how long it takes.
  - **Follow the beat:** effects that pulse can hit every beat or every second beat of the music.
  - **Titles and captions:** the **Style** inspector has previewed presets, a searchable font picker, and controls for spacing, wrapping, outline, shadow and background. 115 open-licence font families, with Greek, Cyrillic and Japanese, are included for offline editing and export. Caption styles can apply to the current selection or all captions.
  - **Timeline:** ruler and beat markers, transitions you drag longer or shorter, scrubbing, lock, mute and hide per track, move, reorder and trim with snapping, moves between the main track and overlays, waveforms, keyframes and transitions, and zoom with Ctrl or Cmd and the wheel.
- **Playback.** Video frames come from the compositor. The player uses short windows of the engine's audio mix, caches them by the audio inputs, and preloads the next window.
- **Recording and shortcuts.** A teleprompter, and a voiceover recorder with a dB meter and countdown. Agents can start and stop a take with `startVoiceoverRecording` and `stopVoiceoverRecording`. Any key can be changed in Settings, starting from one of five shortcut maps: Edits, CapCut, Premiere Pro, Final Cut Pro and DaVinci Resolve.
- **Languages.** The interface is in English and Spanish (Home → Settings → Language; *Same as the system* follows the computer's language). Strings are written in English and wrapped in `t()` (`apps/desktop/src/ui/i18n.ts`); each language is a catalog that maps the English text to its translation (`src/ui/locales/es.ts`), and anything missing shows in English. Project content, captions, transcripts, tool messages from the engine and toasts are not translated. `apps/desktop/test/i18n.test.ts` fails when a `t()` string has no Spanish entry, so a new label needs its translation. To add a language, add a catalog and an entry in `LANGUAGES`.
- **Tests.** `apps/desktop/test/ui.test.ts` launches the real app with a hidden window and an MCP agent on the same engine. It checks:
  - the home screen and creating a project
  - agent edits appearing live
  - pixels in the viewport
  - an inspector slider as a single undo step
  - a trim drag on the timeline
  - keyboard split and undo
  - an agent-triggered voiceover take
  
  In tests a generated tone stands in for the microphone, because macOS microphone permission can't be granted headlessly.

### Transcripts and word-ID editing (OpenCut-style)

- `transcribeClip` runs whisper.cpp locally (reusing the model in `~/Movies/OpenCut/models`), in parallel chunks split at quiet points for long media. Every word gets a stable `#id` that never changes or gets reused, so edits stay valid after other cuts.
- Word timing combines Whisper's DTW token alignment with the audio energy, so pauses are where the audio is actually silent.
- Without whisper.cpp (Android, or a computer where it is not installed) the same tool runs [Whisper](https://github.com/openai/whisper) base (MIT; quantized ONNX export from `onnx-community/whisper-base`) with onnxruntime's WebAssembly build: log-mel features in JavaScript, greedy decoding with Whisper's timestamp rules, 30 s at a time. Words share their segment's time in proportion to their length and are then aligned to the audio energy. It is smaller than large-v3-turbo, so it mishears more and drops some fillers; `JAMCUT_TRANSCRIBE_BACKEND=onnx` forces it where whisper.cpp is installed.
- `get_transcript` shows the words currently on the timeline with `[pause]` and `[cut]` markers and filler tags.
- `edit` applies `remove_silences`, `remove_fillers`, `remove_retakes`, `cut {from,to}`, `move_to_start`, `auto_zoom`, `captions`, `title` and `brief` as one undo step, saving a revision first. Cuts land inside pauses with padding; generated captions carry the word ids and re-sync after cuts.
- `diarizeSpeakers` works out who speaks when, on this computer: 1.5 s windows of speech are turned into voice fingerprints by the [WeSpeaker](https://github.com/wenet-e2e/wespeaker) CAM++ model (trained on VoxCeleb, CC BY 4.0; the ONNX export from [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx)), run with onnxruntime's WebAssembly build, and grouped by similarity. The model (29 MB) comes with the app and is checked against its SHA-256. Transcript words get a speaker, `get_transcript` shows `[Speaker 1]` lines, and generated captions break at speaker changes. `renameSpeaker` names them and `getSpeakers` lists their turns. Pass `numSpeakers` when you know the count: the automatic count can over-split a busy conversation. Overlapping speech goes to one speaker.
- `auto_edit` applies the first pass that STYLE.md describes and returns the rules that need judgment (hook, B-roll, music) as notes. `generateCaptions` captions from the transcript.

### Vision, speech and autopilot

- `detectShots` and `detectCuts` find hard cuts and dissolves frame-accurately (twin-comparison on tiny frame signatures) and group shots by camera angle.
- An Apple Vision helper (`packages/engine/native/vision.swift`, compiled by the build) runs on-device: `detectSubjects` (faces, people, salient regions), `autoReframe` (static or follow framing, or a stacked split screen when two speakers can't share a vertical frame), `trackObject`, `addStickerFromCutout`, and `applySubjectEffect` (background blur, subject glow, outline from per-frame masks).
- Off macOS, on macOS before 14 (or with `JAMCUT_VISION_BACKEND=onnx`) the same tools run on ONNX models through onnxruntime's WebAssembly build, which come with the app and are checked against their SHA-256: faces with [UltraFace](https://github.com/Linzaer/Ultra-Light-Fast-Generic-Face-Detector-1MB) RFB-320 (MIT), people with SSD MobileNet v1 from the ONNX model zoo (Apache 2.0; COCO person class), subject masks with [U²-Net](https://github.com/xuebinqin/U-2-Net) small (Apache 2.0, the rembg export) and person masks with [MODNet](https://github.com/ZHKKKe/MODNet) (Apache 2.0, the Xenova quantized export). Tracking follows the subject's patch frame to frame (normalized cross-correlation), so it keeps position but not size changes. Subject masks for effects are computed on keyframes (about 8 a second for subjects, 15 for people) and blended between, so very fast motion can trail slightly.
- `applyTextToSpeech` uses the system's voices (`ttsVoices`): macOS voices, Windows voices, or eSpeak NG on Linux.
- Autopilot: videos dropped in `<workspace>/auto-edit` become projects with the STYLE.md first pass and a final render in the outbox (`jamcut autopilot`, `jamcut serve --autopilot`, or once with `jamcut auto-edit FILE`). Each job runs in its own engine, so it never touches the project you have open. `list_autopilot_jobs` reports them.

## Catalog

All presets are original to JamCut; no assets are copied from other apps. `npm run gallery` draws every look on sheets in `release/gallery`; the tests compare each with its approved picture in `packages/renderer/test/approved`. The catalog includes:

- 68 text presets, many with their own animation, and 75 caption styles
- 57 text animations with adjustable length, including word-by-word ones that follow the voice when a caption is turned into a title
- 59 filters and 12 adjust presets
- 16 camera log → Rec.709 LUT entries, plus custom `.cube` files
- 92 effects (entrances, exits, camera moves, light, frames, collages, cutouts and more; some can follow the beat) and 58 transitions
- 20 vector stickers and 4 shapes
- 8 speed-ramp presets
- 43 inspector tool panels

## Roadmap

- **Phase 3: rendering and audio analysis.** Done (see above). Left for later: bundled camera LUTs generated from the vendors' log curves, and HDR tone mapping (both since added).
- **Phase 4: transcripts and AI.** Done (see above). Not done: speaker diarization, and a learned (rather than speech-band) voice isolation model.
- **Phase 5: Electron and React desktop UI.** Done (see above). Left for later: a crop handle on the canvas, release signing and a check of real microphone capture (the tests use a generated tone).
