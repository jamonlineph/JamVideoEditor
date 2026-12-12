# The Rust engine

JamCut Studio is moving from TypeScript to Rust, so it can run natively on Windows, macOS, Linux, Android, iOS and in the browser. The plan, decisions and phases are in [docs/RUST-PLAN.md](../docs/RUST-PLAN.md). Until the Rust engine matches the TypeScript one, the app still ships from `packages/` and `apps/`.

## Crates

| Crate | Holds | Ported from | Phase |
|---|---|---|---|
| `jamcut-core` | Timeline model: schema, edits, keyframes, speed, transcripts, undo, scene evaluation | `packages/core` | R1 (units done) |
| `jamcut-media` | Import, hardware decode and encode, thumbnails, waveforms, proxies, HDR, audio | `packages/engine/src/media`, `audio` | R2 |
| `jamcut-render` | `wgpu` compositor for preview and export | `packages/renderer`, `packages/render-host` | R3 (R0.3: device, YUV video layer, readback) |
| `jamcut-ml` | Whisper, speakers, faces, people, masks, tracking (ONNX Runtime, Apple Vision) | `packages/engine/src/transcript`, `vision` | R4 |
| `jamcut-engine` | Workspace, project store, jobs, library, downloads, Claude features, voice-over | `packages/engine/src` | R4 |
| `jamcut-tools` | The tools the editor and AI agents call (MCP, WebSocket, Tauri IPC) | `packages/mcp` | R5 |
| `jamcut-cli` | The `jamcut` command | `packages/mcp/src/cli.ts` | R5 |
| `jamcut-wasm` | WebAssembly bindings for the editor screens and the browser edition | — | R1.8, R8 |

Dependencies only point down the table's layers: `core` ← `media`, `render`, `ml` ← `engine` ← `tools` ← `cli`; `wasm` uses `core`.

The Tauri app is in [apps/tauri](../apps/tauri/README.md). It is its own Cargo workspace for now (the crates here build for WebAssembly and run their tests on phones without a webview), with its own CI (`.github/workflows/tauri.yml`).

`jamcut-render`'s GPU tests (`crates/jamcut-render/tests/gpu.rs`) draw on whatever adapter the machine has and read the pixels back: WARP on Windows runners, Metal's paravirtual device on macOS, llvmpipe on Linux, the emulator's OpenGL ES on Android, the simulator's Metal on iOS. Without an adapter they skip, except in CI, which builds them with `JAMCUT_REQUIRE_GPU=1` so that a lost adapter fails the job (on Linux the job installs Mesa for llvmpipe). They skip, and say so, where there is no adapter. `WGPU_BACKEND=gl` (or `vulkan`, `dx12`, `metal`) tries another backend without a rebuild.

## Everyday commands

The Rust version is pinned in `rust-toolchain.toml`; `rustup` installs it the first time you run `cargo` here.

```bash
cargo test --workspace
```

```bash
cargo clippy --workspace --all-targets -- -D warnings
```

```bash
cargo fmt --all
```

```bash
cargo run -p jamcut-cli -- timecode 600 29.97
```

## Parity with the TypeScript code

Every ported module must give the same results as the TypeScript one. `scripts/parity/` records what the TypeScript code returns for a grid of inputs into `crates/*/tests/fixtures/`, and the `parity_*` tests check the Rust code against those recordings on every platform. After changing `packages/core/src/units.ts`, record it again:

```bash
node --experimental-strip-types scripts/parity/units.mjs
```

CI fails if a recording is out of date.

## Other platforms

CI (`.github/workflows/rust.yml`) runs the tests on all of these. To run them yourself:

**WebAssembly** (tests run in Node's WASI):

```bash
rustup target add wasm32-wasip1 wasm32-unknown-unknown
```

```bash
CARGO_TARGET_WASM32_WASIP1_RUNNER="node --no-warnings $PWD/scripts/rust/wasi-runner.mjs" cargo test --workspace --exclude jamcut-wasm --target wasm32-wasip1
```

```bash
cargo build -p jamcut-wasm --target wasm32-unknown-unknown --release
```

**Android** (needs the Android NDK and a device or emulator connected through `adb`; the runner copies each test to it):

```bash
rustup target add aarch64-linux-android x86_64-linux-android
```

```bash
eval "$(scripts/rust/android-env.sh | sed 's/^/export /')"
```

```bash
cargo test --workspace --exclude jamcut-wasm --target x86_64-linux-android
```

Use `aarch64-linux-android` for a phone.

**iOS** (on a Mac with Xcode; tests run in the iPhone simulator):

```bash
rustup target add aarch64-apple-ios aarch64-apple-ios-sim
```

```bash
eval "export $(scripts/rust/ios-sim-boot.sh)"
```

```bash
CARGO_TARGET_AARCH64_APPLE_IOS_SIM_RUNNER="$PWD/scripts/rust/ios-sim-runner.sh" cargo test --workspace --exclude jamcut-wasm --target aarch64-apple-ios-sim
```

`jamcut-wasm` is left out on phones and in WASI because it only builds a browser library.

## Rules

- **Licences:** `cargo deny check` allows only permissive licences (`deny.toml`). No GPL, AGPL or LGPL crates; FFmpeg is linked dynamically and checked on its own.
- **Unsafe code** is denied across the workspace. A crate that wraps a C or Apple API (FFmpeg, ONNX Runtime, Apple Vision) opts in with `#![allow(unsafe_code)]` and keeps the unsafe parts small.
- **Rounding:** use `units::js_round` wherever the TypeScript code uses `Math.round`, so both engines land on the same frame.
- **Raise the Rust version on purpose:** change `rust-toolchain.toml` and `rust-version` in `Cargo.toml` together, in their own commit.
