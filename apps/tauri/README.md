# JamCut Studio in Tauri 2 (spike R0.2)

The Tauri app that replaces Electron and the Java Android app (D1 in [docs/RUST-PLAN.md](../../docs/RUST-PLAN.md)).
For now it is a shell: the window shows today's React UI, bundled in the app, and the UI talks to
today's TypeScript engine on loopback over HTTP and WebSocket, the way browser mode does. Later
phases link the Rust engine into this app and swap that connection for Tauri IPC.

```
web/index.html, web/boot.js   the shell's page: finds the engine, loads its settings, then the UI
stage.mjs                     copies the browser build (apps/desktop/dist/web) and web/ into dist/
src-tauri/                    the Rust app (its own Cargo workspace for now)
smoke.mjs, ci/                the smoke test (.github/workflows/tauri.yml)
```

## Run it on a desktop

Build today's engine and UI at the repository root, then start the engine with this app's origins allowed:

```bash
npm run build
```

```bash
npm run jamcut -- serve --web --allow-origin tauri://localhost,http://tauri.localhost
```

It prints a link ending in `?token=…`. Then, in another terminal:

```bash
cd apps/tauri && npm ci && node stage.mjs
```

```bash
JAMCUT_ENGINE_URL=http://127.0.0.1:4417 JAMCUT_ENGINE_TOKEN=<the token from the link> cargo run --manifest-path src-tauri/Cargo.toml
```

## Smoke test

`node apps/tauri/smoke.mjs -- apps/tauri/src-tauri/target/debug/jamcut-studio` starts an engine for
a fresh workspace, starts the app with `JAMCUT_SMOKE=1`, and waits for the page to report that it
connected, showed Home, called a tool, made a synchronous request, reached the shell over IPC,
opened the editor and loaded the bundled fonts. The report also lists the webview's features
(WebGL 2, WebCodecs, WebGPU and others). On Linux, run it under `xvfb-run -a`.

Phones get no environment at run time, so their builds are staged with the engine's address:
`JAMCUT_ENGINE_URL=http://127.0.0.1:47615 JAMCUT_ENGINE_TOKEN=<hex> JAMCUT_SMOKE=1 node stage.mjs`.
The Android emulator reaches the engine through `adb reverse`; the iPhone simulator shares the
Mac's loopback. See `ci/`.

## What the engine allows

`--allow-origin` lists the origins of shells that bundle the page (Tauri serves it from
`tauri://localhost` on macOS, iOS and Linux, and from `http://tauri.localhost` on Windows and
Android). Those origins get CORS headers, and they must send the token: the browser sign-in cookie
never counts for them.
