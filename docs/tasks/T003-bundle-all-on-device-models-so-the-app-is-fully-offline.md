# T003: Bundle all on-device models so the app is fully offline

**Milestone:** M0 Foundations · **Size:** Medium · **Branch:** `task/t003-bundle-all-on-device-models-so-t`

**Needs first:** [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests

## Goal

Captions, cutout and speaker detection work on a device that has never been online.

## Today

Models download on first use (`packages/engine/src/models.ts`): about 78 MB for Whisper, 42 MB for vision and 29 MB for speakers.

## What to do

- Add a build script that fetches every entry in `MODELS`, checks its SHA-256, and stages it for the APK. Cache the files in CI.
- On Android, make the files available through `JAMCUT_MODEL_DIR` (already supported). Avoid unpacking them again when an update did not change them.
- Bundle the same files in the desktop builds, through the same script. Then remove run-time downloading. If a model is missing, say which file and where to put it.
- Add every model's licence to `docs/ASSETS.md` and to an About screen or file in the app.
- Extend the emulator check to run with networking off: `adb shell svc wifi disable` and `adb shell svc data disable`.

## Main files

`packages/engine/src/models.ts`, `apps/android/stage-app.mjs`, `apps/android/build.sh`, `apps/android/src/app/jamcut/studio/Engine.java`, `apps/android/emulator-test.sh`

## Done when

The emulator transcribes a sentence and cuts out a person with networking off. The APK grows by about 150 MB and no more.

## How the owner checks it

Turn on airplane mode on a fresh install and generate captions.
