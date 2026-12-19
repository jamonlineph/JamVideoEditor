# Plan: move JamCut Studio to Rust, on every platform

**Goal:** one Rust engine that runs natively on Windows, macOS, Linux, Android, iOS/iPadOS and ChromeOS, with a browser edition last. Users keep their projects. AI agents keep the same tools.

**Status:** started Dec 8, 2026. R0.1 is done (the workspace in `crates/`, with CI on every platform; see [crates/README.md](../crates/README.md)). R0.2 is done (Dec 11): today's UI runs in the Tauri app on all five native platforms ([apps/tauri](../apps/tauri/README.md)). R0.3 is done (Dec 12): `wgpu` draws video under the webview on all five, so D3 is a go. R0.6 (parity recorder in `packages/engine/src/parity.ts` + `scripts/parity/record.mjs`) and R1.1 (initial v3 serde schema in `crates/jamcut-core/src/schema.rs` + `tests/parity_schema.rs`) started Dec 19. R0 runs **alongside** the v0.1.0 release (Phase 5 in [PLAN.md](PLAN.md)). One developer, with AI help. Decisions are listed at the end.

---

## In short

- **What moves to Rust:** the engine, the timeline model, the video compositor, media handling, the AI models and the tool server. This is everything under `packages/`, about 23,000 lines of TypeScript plus 5,700 lines of tests.
- **What stays:** the React screens (`apps/desktop/src/ui`, about 8,000 lines). They run inside **Tauri 2**, which replaces Electron and also builds for Android and iOS. A little Kotlin and Swift stays for things only the phone can do, such as receiving shared files and saving to Photos.
- **What goes away:** Electron (two copies today: the window and the hidden render host), the bundled Node.js, the Termux runtime on Android, and every `ffmpeg` or `espeak` subprocess.
- **What users get:** an iPhone and iPad app (new), much smaller downloads, faster start-up, less memory use and hardware video encoding on every platform. A browser edition comes at the end.
- **Time:** about **10–11 months** for one developer, including the browser edition and the overlap with Phase 5. These are estimates; the spikes in R0 will firm them up.
- **How it stays safe:** the current TypeScript app keeps shipping until the Rust engine matches it. A **parity harness** replays the same edits against both engines and compares the results, phase by phase.

---

## Platforms after the move

| Platform | Today | After | Package |
|---|---|---|---|
| Windows 10/11 x64 | Electron | Tauri (WebView2) | MSI and NSIS installer |
| Windows 11 ARM64 | Not built | **New** | MSI |
| macOS 12+ (Apple silicon and Intel) | Electron | Tauri (WKWebView), universal binary | DMG, signed and notarized |
| Linux x64 and ARM64 | Electron | Tauri (WebKitGTK) | AppImage, .deb, .rpm, Flatpak later |
| Android 10+ (arm64, x86_64) | Java shell + Node.js + Termux runtime, 166 MB | Tauri Android, Rust library per processor | APK per processor and AAB for Play |
| ChromeOS | The Android app | The Android app, or the Linux build | Same as above |
| iOS / iPadOS 16+ | Not possible (no Node.js or subprocesses allowed) | **New**: Tauri iOS | TestFlight, then App Store |
| Browser (Chrome, Edge, Safari) | `jamcut serve --web` needs a local engine | **New, optional (R8)**: runs fully in the browser (WebAssembly, WebGPU, WebCodecs) | A web page |

Size estimates (to confirm in R0): Android about **40–60 MB per processor**, compared with 166 MB today and about 95 MB after Phase 5.5. Desktop installers lose the bundled Chromium, which saves roughly 80–100 MB each. Measured in R0.2: the Tauri app with the whole UI, but no engine yet, is a **2.7 MB** Windows installer, a **3.1 MB** .deb and a **4.8 MB** macOS app (today's Windows installer is 165 MB). So the final sizes are mostly FFmpeg (measured in R0.4) and the AI models, which are downloaded on first use.

---

## Key decisions

Each decision has a recommendation and a fallback. R0 tests the risky ones before any large work starts.

| # | Decision | Recommendation | Why | Fallback |
|---|---|---|---|---|
| D1 | App shell and UI | **Tauri 2 + the existing React UI** | One shell for desktop, Android and iOS. Keeps 8,000 tested lines of UI and the i18n work. R0.2 runs today's UI in it unchanged | Where one system webview falls short (most likely WebKitGTK on Linux): Tauri 3, in alpha now, can bundle Chromium (CEF) instead. Dioxus (an all-Rust, React-like UI) later, if the webview ever limits us |
| D2 | Compositor (preview and export) | **Rust + `wgpu`**, shaders in WGSL | One renderer on Vulkan, Metal, DirectX 12, OpenGL ES and WebGPU. Preview and export stay the same code, as today | — |
| D3 | Where the preview is drawn ✅ go (R0.3) | **A native `wgpu` surface behind a transparent webview** on desktop and phones. The browser edition draws in the page | No copying of decoded frames into the webview. Also avoids WebKitGTK's weak WebGL and video support on Linux | The compositor compiled to WebAssembly, running in the webview with frames from the engine (what browser mode does today) |
| D4 | Video decode and encode | **FFmpeg linked as libraries** (`ffmpeg-next` or `rsmpeg`) with hardware acceleration: VideoToolbox, MediaCodec, NVENC/QSV/AMF and VAAPI | iOS forbids subprocesses. Hardware encoding makes exports fast on phones | — |
| D5 | Encoders and licence ✅ decided | **Hardware encoders everywhere**, one **LGPL** FFmpeg build (dynamic libraries; frameworks on iOS). Software fallback for machines without a hardware encoder: **OpenH264** (H.264, Cisco's binary downloaded on first use, like the AI models) and **SVT-AV1** (AV1, BSD licence). ProRes uses FFmpeg's own encoder | One build for every store and download; no GPL code; the device does the heavy work, so exports are fast and phones stay cool | — |
| D6 | AI models | **`ort`** (ONNX Runtime) with CoreML, NNAPI/XNNPACK and DirectML acceleration; the same model files as today | Same results as the current ONNX path, but native, so much faster than WebAssembly | whisper.cpp (`whisper-rs`) for transcripts on phones |
| D7 | Apple Vision | Called in-process through `objc2` framework bindings (or the existing Swift code built as a library) | iOS cannot run the current helper process | ONNX models (already used off macOS) |
| D8 | Claude features | **HTTPS calls to the Messages API** (`reqwest`), with JSON-schema structured output (`output_config.format`, schemas from `schemars`) | There is no official Anthropic Rust SDK. Re-check when R4 starts and switch if one exists | — |
| D9 | Tool server | **`rmcp`** (the Rust MCP SDK) with the **same tool names and schemas**, served over WebSocket, MCP over HTTP and Tauri IPC | Claude Desktop, Claude Code and other agents keep working unchanged | Plain JSON-RPC by hand (the protocol is small) |
| D10 | The timeline model in the UI | `jamcut-core` compiled to **WebAssembly**, with TypeScript types generated by `specta` or `ts-rs` | One source of truth: the UI and the engine cannot drift apart | Keep a small TypeScript copy of the about 45 functions and catalogs the UI imports |
| D11 | Text rendering | **`cosmic-text`** (shaping, fallback, emoji, right-to-left) + `tiny-skia`, with the fonts bundled | Canvas 2D in Chromium does not exist outside a browser | — |
| D12 | Voice-over (TTS) | Each platform's own voices behind one Rust trait: AVSpeechSynthesizer, Android TextToSpeech, Windows speech, speech-dispatcher or eSpeak NG on Linux | The same voices users have today, without subprocesses | Piper voices (ONNX), for identical output everywhere |
| D13 | Downloads and TLS | `reqwest` + `rustls` with bundled root certificates | Fixes the class of bug Android had this week (missing CA certificates) everywhere | — |

---

## New layout

```
crates/
  jamcut-core     timeline model, schema + migrations, ops, keyframes, speed, transcript ops,
                  catalogs, undo history, scene evaluation        (pure Rust; also builds to WebAssembly)
  jamcut-media    probe, decode, encode, mux, thumbnails, waveforms, proxies, HDR, audio mix,
                  DSP, sync, stabilization                         (FFmpeg libraries)
  jamcut-render   wgpu compositor, WGSL shaders, LUTs, text, transitions, effects, tone mapping
  jamcut-ml       Whisper, speaker diarization, faces, people, masks, tracking   (ort)
  jamcut-engine   workspace, project store (SQLite), jobs, library, inbox, fonts, model downloads,
                  autopilot, Claude client, TTS
  jamcut-tools    the tool definitions, MCP + WebSocket + Tauri IPC transports
  jamcut-cli      `jamcut serve`, `jamcut mcp` (for agents and headless use)
  jamcut-wasm     WebAssembly bindings for the UI and the browser edition
apps/
  ui/             the React screens (moved from apps/desktop/src/ui, transport swapped to Tauri IPC)
  tauri/          the one Tauri 2 app: desktop, Android, iOS, plus small Kotlin/Swift plugins
```

### From today's packages to the new crates

| Today (TypeScript) | Lines (src / tests) | Becomes | Main Rust libraries |
|---|---|---|---|
| `packages/core` | 7,900 / 1,900 | `jamcut-core` | `serde`, `schemars`, `json-patch` (undo, replacing immer patches) |
| `packages/engine` | 7,400 / 2,300 | `jamcut-media`, `jamcut-ml`, `jamcut-engine` | `ffmpeg-next`, `ort`, `rusqlite` (bundled), `reqwest`, `rustfft`, `tokio` |
| `packages/renderer` | 2,000 / — | `jamcut-render` | `wgpu`, `naga` (to translate the existing GLSL to WGSL), `cosmic-text`, `tiny-skia` |
| `packages/render-host` | 750 / 140 | Deleted: `jamcut-render` exports headless directly | — |
| `packages/mcp` | 5,100 / 1,300 | `jamcut-tools`, `jamcut-cli` | `rmcp`, `axum`, `tokio-tungstenite` |
| `apps/desktop` (Electron main) | small | `apps/tauri` | `tauri` 2 and its plugins (dialog, fs, updater, deep-link, share) |
| `apps/desktop/src/ui` | 8,000 / 900 | `apps/ui` (stays React) | — |
| `apps/android` (Java) | 1,250 | Tauri Android + a small Kotlin plugin (Share to, Save to Movies) | — |
| Swift Vision helper | small | `objc2` bindings inside `jamcut-ml` | `objc2-vision` |

---

## Rules during the move

1. **The TypeScript app keeps shipping** until a platform passes parity. Fixes go into TypeScript as needed; from R1 on, new features are built in Rust only.
2. **Projects open both ways.** Both engines read and write the same project JSON and schema version until the switch-over. No user project may break.
3. **Same tools, same names, same schemas.** Agents and the UI must not notice the swap.
4. **Parity before features.** A phase is done when its recorded sessions match and every platform builds in CI.
5. **Every platform in CI from day one:** Windows, macOS, Linux, the Android emulator and the iOS simulator.

### The parity harness (built in R0)

- **Record:** a recorder in today's engine saves every tool call made during the current integration tests and UI tests, with its arguments, its result and the project after it.
- **Replay:** the Rust engine replays each recording. Project JSON must match exactly, ignoring ids and timestamps. Rendered frames must match within a colour tolerance (ΔE ≤ 2, the same idea as today's HDR test). Transcripts must match word for word on the test clips.
- **Golden frames:** one frame per effect, transition, text preset, LUT and blend mode, rendered by today's compositor. They become the reference images for R3.

---

## Phases

Sizes follow [PLAN.md](PLAN.md): **S** is about a day, **M** 2–5 days, **L** 1–3 weeks or more. Week counts assume one full-time developer.

### R0: Groundwork and spikes (3 weeks)

| Item | Approach | Size |
|---|---|---|
| R0.1 Cargo workspace and CI ✅ | Done Dec 8: the eight crates; `jamcut-core` starts with the units port (frame rates, timecode, frame snapping, gain), checked against values recorded from TypeScript (`scripts/parity/`). `.github/workflows/rust.yml` runs formatting, Clippy, `cargo deny` and the parity check, then the tests on Linux, Windows and macOS (x64 and ARM64), in WebAssembly, on an Android 10 emulator and in the iPhone simulator; all 10 jobs pass | M |
| R0.2 Spike: Tauri shell ✅ | Done Dec 11: `apps/tauri` bundles today's UI unchanged and talks to today's engine over HTTP and WebSocket (`jamcut serve --web --allow-origin`). `.github/workflows/tauri.yml` builds it on Linux, Windows and macOS (release builds and installers), on an Android 14 emulator and in the iPhone simulator. The smoke test passes on all five: connect, Home, a tool call, a synchronous request, Tauri IPC, the editor with its WebGL preview, the bundled fonts. Findings below | M |
| R0.3 Spike: native preview surface (D3) ✅ | Done Dec 12: `jamcut-render` draws a 1080p YUV 4:2:0 test video with `wgpu`, and `apps/tauri` puts it under a transparent webview on Windows, macOS, Linux, Android and iOS. CI checks a screenshot on all five. **D3 is a go.** Findings below | L |
| R0.4 Spike: FFmpeg libraries (D4, D5) | The LGPL build for every target; hardware decode into a GPU texture; hardware H.264 and HEVC encode; the OpenH264 and SVT-AV1 fallback. Measure size per platform | L |
| R0.5 Spike: `ort` on phones (D6) | Whisper base on Android and iOS; compare speed and output with today's WebAssembly path | M |
| R0.6 Parity recorder | Add the recorder to today's engine and save the recordings and golden frames | M |

**What R0.2 found** (Tauri 2.13; the webviews CI had in December 2026):

| | Linux | Windows | macOS | Android 14 | iOS 18.7 |
|---|---|---|---|---|---|
| Webview | WebKitGTK 2.52 | WebView2 158 | WKWebView | Android System WebView 113 | WKWebView |
| Page origin | `tauri://localhost` | `http://tauri.localhost` | `tauri://localhost` | `http://tauri.localhost` | `tauri://localhost` |
| WebGL 2, WebCodecs, OffscreenCanvas, AudioWorklet | yes | yes | yes | yes | yes |
| WebGPU exposed (`navigator.gpu`) | no | yes | yes | yes | yes |
| WebGPU adapter in CI¹ | no | no | no | no | no |
| `getUserMedia` (microphone) | yes | yes | yes | yes | **no** |
| SharedArrayBuffer | no | no | no | no | no |

¹ CI runners are virtual machines without a usable GPU, so no webview gets an adapter there. Whether WebGPU works in the webviews is checked on real devices (R7.2). The plan relies on it only for the browser edition (R8): the app draws with native `wgpu` (D2, D3).

- **The UI needed no changes.** Everything that knows where the engine is now sits in one file (`apps/desktop/src/web/engine.ts`), which is where Tauri IPC goes in R6.4. The engine allows a bundled page's origin only when told (`--allow-origin`), and such a page must send the token; the browser cookie never counts for it.
- **WebKitGTK is better than feared.** WebGL 2 and WebCodecs work on Linux, and the current preview draws there. It has no WebGPU, so D3's native `wgpu` surface (R0.3) still matters most on Linux. If a system webview falls short, Tauri 3 (in alpha) can bundle Chromium (D1).
- **iPhone needs work for the microphone.** WKWebView offers `getUserMedia` only to a secure page in an app that declares microphone use, and the app's page is neither yet. R6.3 either fixes both or records voice-overs through a small Swift plugin (AVAudioRecorder). The page also stops short of the status bar and home indicator (white bars), so the phone layout needs safe-area insets.
- **No SharedArrayBuffer anywhere,** because the page is not cross-origin isolated. That matters only for threads in WebAssembly (the D3 fallback and R8). The app can send the COOP and COEP headers from its own protocol when that is needed.
- **Licences:** Tauri's tree has five MPL-2.0 crates. Four run only at build time; `option-ext` ships in the app. They are allowed by name in `deny.toml`; no GPL or LGPL crates.
- **Builds:** a release build with its installer takes 2–5 minutes per desktop platform in CI, before any caching; the Android debug APK takes 3 minutes and the iOS simulator app 6, both without signing. Debug builds for phones are large (123 MB APK, 82 MB app) because of debug symbols; release sizes come in R6.
- **The Android and Xcode projects are generated in CI** (`tauri android init`, `tauri ios init`) and committed once the app has Kotlin or Swift code of its own (R6.2, R6.3).

**What R0.3 found** (`wgpu` 31; the same CI machines as R0.2; numbers from three CI runs on Dec 12 and 13):

| | Windows | macOS | Linux | Android 14 | iOS 18.7 |
|---|---|---|---|---|---|
| How the video gets under the page | A DirectComposition visual below WebView2 | A `CAMetalLayer` view below the `WKWebView` | Drawn off screen, read back, and painted by GTK under WebKitGTK | A `SurfaceView` below the WebView | A `CAMetalLayer` view below the `WKWebView` |
| GPU in CI | WARP (DirectX 12, software) | Apple's paravirtual GPU (Metal) | llvmpipe (OpenGL, software) | SwiftShader (OpenGL ES, software) | The simulator's GPU (Metal) |
| Frames per second in CI¹ | 2.2–2.5 | 31–55 | 60 | 6.5–7.2 | 90 |
| Where a frame's time goes¹ | 410–460 ms waiting for the next image; drawing 0.4 ms | drawing 0.6–0.7 ms; the rest is the virtual machine's display (up to 24 ms waiting for the next image) | drawing and reading back 2.4–4.5 ms; uploading 0.5–1 ms | uploading 20–30 ms, drawing 20–26 ms, presenting 74–81 ms | uploading 1 ms, drawing 1.8 ms, presenting 0.5 ms, at 1320×2868 |
| Glue in `apps/tauri/src-tauri/src/preview/` | 68 lines | 137 lines (shared with iOS) | 94 lines | 132 lines | (shared with macOS) |

¹ Software GPUs in virtual machines: these numbers show where time goes, not how fast a device will be. Real hardware is measured in R3.5 and R7.2.

- **D3 is a go.** On all five, the video shows through the transparent page, lines up with the page's stage, and the page's opaque panels, half-transparent caption band, selection box and menu draw over it. The page only keeps its stage transparent and sends the stage's rectangle over IPC when it moves. The WebAssembly fallback is not needed.
- **Windows:** the video is a DirectComposition visual on the window, below WebView2's child window. A plain swapchain on the window also works (`WGPU_DX12_PRESENTATION_SYSTEM=Hwnd`; CI runs both), but only with `WS_CLIPCHILDREN` turned off, or the webview's area is cut out of the video. Both run at 2.4 fps on WARP, with almost all the time spent waiting for the next swapchain image: that is the virtual machine's presentation, not the drawing.
- **macOS: a private key.** Turning off `WKWebView`'s background uses `drawsBackground`, which is private API (wry uses the same key for transparent windows). That is fine for downloads but may be rejected by the Mac App Store. R6.1 looks for a public way or keeps the Mac build out of that store. On macOS 26 the page runs under the title bar, and WebKit insets it by the safe area, so the stage is placed from `safeAreaInsets`; on iOS it comes from `adjustedContentInset`. The preview has to follow those insets when they change (full screen, rotation, the keyboard). On iOS the screen's scale comes from the trait collection: WKWebView's own `contentScaleFactor` stays 1 because it draws nothing itself, which first made the video 3× too big on a 3× iPhone.
- **Linux needs a copy.** X11 cannot blend a child window under WebKitGTK, so the frame is drawn off screen, read back and painted by GTK in a `GtkOverlay`: 3–4.5 ms per frame on llvmpipe at the CI window's size. That is cheaper on a real GPU but still a copy. Under Wayland a subsurface could avoid it; R3.1 tries that.
- **Android:** a `SurfaceView` below the WebView. The product needs the `SurfaceHolder` callbacks, because the surface goes away when the app is in the background or rotates. The emulator's Vulkan (SwiftShader behind gfxstream) crashed the whole emulator, so CI uses OpenGL ES (`--backend gl`). Phones use Vulkan, which R7.2 checks on real devices.
- **Two `wgpu` 31 bugs are worked around** (no upstream fix yet; recheck on each upgrade). The iOS simulator aborts on a probe `wgpu` runs when it opens a Metal device (indirect command buffers), so simulator builds make Metal answer "none" (`crates/jamcut-render/src/simulator.rs`); devices are not affected. The Android emulator's OpenGL ES cannot draw into BGRA textures, so off-screen targets are RGBA and BGRA output is swapped in the shader.
- **Tests:** `crates/jamcut-render/tests/gpu.rs` draws the test video off screen and checks its pixels on every CI platform, the Android emulator and the iPhone simulator included; CI fails it rather than skipping it when there is no GPU. `.github/workflows/tauri.yml` takes a screenshot on all five and checks that the video reaches the stage's edges and no further, that the opaque box covers it, and that the band is blended over it.
- **Not tried yet:** HDR surfaces (needed to preview HDR in R3.2), several windows, and a real GPU. None of these changes D3.

**Exit:** every spike works or has a chosen fallback. The estimates for R1–R8 are revised.

### R1: Timeline model, `jamcut-core` (5 weeks)

| Item | Approach | Size |
|---|---|---|
| R1.1 Schema and migrations | Serde types matching `schema.ts`, the same `SCHEMA_VERSION`, all migration steps, JSON Schema generated for tools | L |
| R1.2 Ops | All 18 op modules (edit, arrange, audio, color, compound, multicam, reframe, stabilize, text, transitions, …) | L |
| R1.3 Time and keyframes | Keyframes and easing, speed ramps, time maps, units, timecode | M |
| R1.4 Transcript ops | Words, sentences, retake detection, filler removal, cleanup | M |
| R1.5 Undo history | One user action is one undo step; JSON-patch diffs in place of immer patches | M |
| R1.6 Scene and audio plan | `scene.ts`, `audioPlan.ts`, `timeMap.ts`, `luts.ts`: what the compositor and mixer consume | M |
| R1.7 Catalogs | Effects, filters, transitions, fonts, presets, stickers as data files shared by Rust and the UI | S |
| R1.8 WebAssembly for the UI (D10) | `jamcut-wasm` exposes what the UI imports; generated TypeScript types; the UI stops importing `@jamcut/core` | M |

**Exit:** the ported core tests pass, and project JSON matches for every recording.

### R2: Media and audio, `jamcut-media` (6 weeks; can run beside R3)

| Item | Approach | Size |
|---|---|---|
| R2.1 Probe and import | Streams, rotation, colour tags, HDR detection, variable frame rate | M |
| R2.2 Decode | Hardware decode to GPU textures; CPU fallback; frame cache; editing proxies | L |
| R2.3 Encode and mux | Hardware H.264 and HEVC (VideoToolbox, MediaCodec, Media Foundation, NVENC, QSV, AMF, VAAPI); OpenH264 and SVT-AV1 fallback (D5); ProRes; MP4/MOV/WebM; all current export formats. A quality preset per encoder so "High" means about the same everywhere | L |
| R2.7 Encoder check | At start-up, try each hardware encoder once and remember what works; the export dialog shows only what this device can do, and says when it is using the slower fallback | M |
| R2.4 Thumbnails and waveforms | Including HDR stills (fixes the FFmpeg-version colour problem for good) | M |
| R2.5 Audio | Mixing, loudness, DSP, fbank, audio sync between angles | L |
| R2.6 Stabilization | FFmpeg's vid.stab filter through the library API, or a Rust port of the motion step | M |

**Exit:** probe, thumbnail and audio recordings match; import works on all platforms.

### R3: Compositor, `jamcut-render` (7 weeks; can run beside R2)

| Item | Approach | Size |
|---|---|---|
| R3.1 `wgpu` base | Device setup per platform, headless export, and the live preview surface: R0.3's glue made ready for the product. That means following resizes and safe-area changes, the Android surface coming and going, several windows, and a Wayland subsurface on Linux instead of the copy | L |
| R3.2 Shaders | The 7 shader programs translated with `naga`, then hand-checked: blend, color, chroma key, blur, LUT, transitions, HDR tone mapping | L |
| R3.3 Text | `cosmic-text` layout and rasterization for titles, captions, animations, imported fonts | L |
| R3.4 Golden-frame tests | Every catalog item compared with the R0 golden frames (ΔE ≤ 2) | M |
| R3.5 Speed | Export at least as fast as today on each platform; preview at 60 fps on 1080p proxies | M |

**Exit:** all golden frames match, and the export benchmark is equal or better.

### R4: Engine services and AI, `jamcut-ml` and `jamcut-engine` (6 weeks)

| Item | Approach | Size |
|---|---|---|
| R4.1 Workspace and storage | Workspace, project store, library, inbox, lock, SQLite through `rusqlite` | M |
| R4.2 Jobs | Background jobs with progress and cancel, on `tokio` | M |
| R4.3 Model downloads | `reqwest` + `rustls`, resume, checksums, the same model sources | S |
| R4.4 Transcripts | Whisper through `ort`, word timing snapped to pauses, caption styling | L |
| R4.5 Speakers | Diarization (fbank, embeddings, clustering) | M |
| R4.6 Vision | Faces, people, masks, tracking, shot detection; Apple Vision through `objc2` on macOS and iOS | L |
| R4.7 Claude features | Messages API client (D8), injectable for tests as today; autopilot | M |
| R4.8 Voice-over | Platform voices (D12) | M |

**Exit:** the transcript, vision, AI and render recordings match.

### R5: Tool server, `jamcut-tools` and `jamcut-cli` (3 weeks)

| Item | Approach | Size |
|---|---|---|
| R5.1 Tools | Every current tool with the same name, schema, errors and undo behaviour | L |
| R5.2 Transports | MCP over HTTP (agents), WebSocket (browser mode), Tauri IPC (the app); token auth as today | M |
| R5.3 CLI | `jamcut serve`, `jamcut serve --web`, `jamcut mcp` | S |

**Exit:** the whole parity harness passes, and Claude Desktop and Claude Code work against the Rust engine unchanged.

### R6: Apps on every platform (5 weeks)

| Item | Approach | Size |
|---|---|---|
| R6.1 Desktop | The Tauri app on Windows, macOS and Linux; the Rust engine in-process; installers; signing; the Tauri updater. The Mac App Store or not, given the private `drawsBackground` key the preview uses (R0.3) | L |
| R6.2 Android | Tauri Android; a Kotlin plugin for Share to JamCut, Open with, and Save to Movies/Music/Pictures (ports `SharedFiles.java`); the splash and error screen; APK per processor + AAB | L |
| R6.3 iOS and iPadOS (new) | Import from Photos and Files; save to Photos; voice-over recording (the webview's microphone access, or a Swift plugin; R0.2); safe-area insets in the phone layout; long exports that survive the app going to the background; TestFlight (needs the Apple Developer account from Phase 5.6). App Store or not is decided here, at the latest; the build stays App Store-ready either way | L |
| R6.4 UI transport | Tauri IPC instead of a localhost port (none is open on phones). R0.2 put everything that knows where the engine is in one file, `apps/desktop/src/web/engine.ts`: `/live` becomes an IPC channel; files and media come from a custom `jamcut://` protocol with range requests, which also serves the few synchronous file reads (`fs.ts`), because IPC is asynchronous only; the `ffmpeg` stand-in goes away with the native preview (R3) | M |
| R6.5 Remove the old stack | Electron, render host, Node.js runtime, Termux packages, `fetch-runtime.mjs`, `stage-app.mjs` | S |

**Exit:** every platform's installer builds in CI and passes a smoke test: import, edit, captions, export.

### R7: Switch-over (3 weeks)

| Item | Approach | Size |
|---|---|---|
| R7.1 Beta | GitHub pre-release, Play internal testing, TestFlight. The TypeScript app stays available | M |
| R7.2 Real devices | The Phase 5.3 device list plus an iPhone, an iPad, a Windows ARM laptop and a Linux ARM board | M |
| R7.3 Release | `v1.0.0` on the Rust engine; remove the TypeScript engine packages; update the README and PLAN | S |

### R8: Browser edition (optional, 4–6 weeks)

| Item | Approach | Size |
|---|---|---|
| R8.1 WebAssembly engine | `jamcut-core`, `jamcut-render` (WebGPU, falling back to WebGL2) and the tools, running in a web worker | L |
| R8.2 Media in the browser | WebCodecs for decode and encode, a Rust MP4 muxer, OPFS for project storage | L |
| R8.3 AI in the browser | ONNX Runtime Web with the same models | M |

**Limits:** browser support for WebGPU and WebCodecs varies (best in Chrome and Edge, then Safari, then Firefox). Large files depend on the browser's storage quota.

---

## Timeline

Started alongside Phase 5, with one developer:

| Months | Work |
|---|---|
| 1 | Phase 5 release (weeks 1–2) ‖ R0 spikes |
| 2 | R0 finishes, R1 timeline model |
| 3 | R1 timeline model, start R2 |
| 4 | R2 media |
| 5 | R2 media, start R3 |
| 6 | R3 compositor |
| 7 | R3 compositor, R4 engine and AI |
| 8 | R4 engine and AI, R5 tools |
| 9 | R6 apps |
| 10 | R7 switch-over, `v1.0.0` |
| 11 | R8 browser edition |

While Phase 5 is running, R0 work stays in `crates/` and never touches the app being released.

Phase 6 features in [PLAN.md](PLAN.md) wait until R5, then are built in Rust. Anything urgent before then is done in TypeScript and recorded for the parity harness.

---

## Risks

| Risk | Effect | What we do |
|---|---|---|
| A native preview surface behind the webview is hard on some platform (mostly Android and iOS) | Preview is slow or looks wrong | R0.3 showed it working on all five (Dec 12). Still open: speed on real GPUs (R3.5, R7.2), the Android surface lifecycle (R3.1), and macOS's private key (R6.1). The fallback stays: the WebAssembly compositor in the webview, fed from proxies |
| Text looks slightly different from Chromium's canvas | Titles shift by a pixel or wrap differently | Golden-frame tests in R3.4 and bundled fonts, so layout is the same on every platform |
| FFmpeg licensing on the App Store | Rejection, or licence breach | D5: one LGPL build, dynamic libraries, no GPL encoders; `cargo deny` and a check of FFmpeg's `--enable-gpl` flag in CI |
| A machine has no working hardware encoder (some Linux PCs, virtual machines, old drivers) | Exports fail or are slow | R2.7 detects it; OpenH264 or SVT-AV1 takes over, more slowly. CI runners have no GPU, so CI tests the fallback path |
| Hardware encoders differ in quality | The same setting looks different on two devices | R2.3 quality presets tuned per encoder and checked by measuring quality (VMAF) on the test clips |
| Working alone, alongside a release | Phase 5 slips, or R0 stalls | Phase 5 comes first each week; R0 spikes are small and can pause without harm |
| iOS stops background work | Long exports fail when the app is switched away | Background processing tasks, a progress notification, resume from the last finished segment |
| ONNX Runtime binary size on phones | Download larger than planned | Minimal ORT builds with only the operators our models use, and ORT-format models |
| `rmcp` or Tauri mobile still maturing | Missing features or bugs | Pin versions, keep thin wrappers, fall back to JSON-RPC by hand or a small platform plugin |
| The system webviews differ (WebKitGTK, WKWebView, WebView2, Android WebView) | A screen works on one platform and not another | The R0.2 smoke test runs the UI on all five in CI and records each webview's features; it runs weekly, so a webview update shows up without a commit |
| A dependency changes under us (a yanked crate, a new advisory) | CI fails with no change of ours | Both Rust workflows also run weekly; `cargo deny` names the crate (serde 1.0.229 was yanked during R0.2) |
| The rewrite stalls halfway | Two engines to maintain | Strict phase exits; the TypeScript app ships the whole time; no new features in TypeScript after R1 |
| Rust skills for upkeep | Harder for others to maintain | Plain, documented crates; the parity harness and tests stay as the safety net |

---

## Decisions (Dec 3, 2026)

| Question | Answer |
|---|---|
| Start | **Alongside Phase 5.** R0 starts now; the release comes first each week |
| Browser edition | **Yes**, as R8 |
| iOS App Store | **Not decided.** Every iOS build stays App Store-ready (LGPL, no subprocesses, sandboxed files). Decide by R6.3 |
| People | **One developer** (the project owner), with AI help |
| Encoders | **Hardware encoders everywhere**, LGPL FFmpeg, OpenH264 and SVT-AV1 as the software fallback (D5) |

Needed from the owner along the way: the Apple Developer account (also needed for Phase 5.6), an iPhone or iPad for R6.3, and the test devices in R7.2.
