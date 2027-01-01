# T016: Connect the editor to Android features

**Milestone:** M0 Foundations · **Size:** Medium · **Branch:** `task/t016-connect-the-editor-to-android-fe`

**Needs first:** [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests

## Goal

The editor can use the phone's voices, camera and sharing.

## Today

The page runs in a WebView and talks to the engine over loopback. There is no direct link to the Java side.

## What to do

- Add a small, typed bridge with requests, results, progress and cancel, using message IDs. Offer it only to the editor's own page and never to other origins.
- Let engine tools reach it through the existing UI command path that voiceover recording uses.
- Report available features, so desktop builds hide what they lack.
- First uses: share a file with Android's share sheet, and open a file received from another app.

## Main files

`apps/android/src/app/jamcut/studio/MainActivity.java`, new `NativeBridge.java`, `apps/desktop/src/web/electron.ts`, `apps/desktop/src/ui/live.ts`

## Done when

The emulator test sends a request and gets an answer. A page from another origin cannot.

## How the owner checks it

Export a video and use Share to send it to another app.
