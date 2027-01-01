# T305: Whole-track sound tools and master volume

**Milestone:** M3 Colour, sound and captions · **Size:** Medium · **Branch:** `task/t305-whole-track-sound-tools-and-mast`

**Needs first:** [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests

## Goal

Fix all the sound in one place.

## Today

Voice enhance and loudness work per clip. The mix has a fixed soft limiter and a level meter.

## What to do

- Apply voice enhance and noise reduction to a whole track. Add `autoAdjustAudio`, which balances all voices, sets music below them, and is one undo step.
- Add a master volume slider and a limiter switch (0 dB) to the project, in both preview and export.
- Add "Reset beats", and show the script box while recording a voiceover.

## Main files

`packages/engine/src/audio/mix.ts`, `packages/mcp/src/tools/audio.ts`, `packages/core/src/schema.ts`, `apps/desktop/src/ui/Viewport.tsx`

## Done when

With the limiter on, no exported sample goes above full scale.

## Saved projects

This may change the saved project format. Follow "Changing the project format" in `AGENTS.md`. Only one task labelled `schema` may be in progress at a time.

## How the owner checks it

Press Auto adjust on a project with voice and loud music.
