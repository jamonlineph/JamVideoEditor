# T209: 5:4, 2K and safe zones

**Milestone:** M2 Editing and projects · **Size:** Small · **Branch:** `task/t209-5-4-2k-and-safe-zones`

**Needs first:** [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests

## Goal

The missing canvas size, resolution and guides.

## What to do

- Add 5:4 and 2K (1440 on the short side) to the canvas and to exports, with a migration if one is needed.
- Add two guides: the area covered by the Reels interface, and the 3:4 profile crop. Draw original outlines, not Instagram's graphics. Guides never appear in exports.
- Show an estimated file size in the Export window, from bitrate and length.

## Main files

`packages/core/src/canvas.ts`, `packages/core/src/schema.ts`, `packages/engine/src/render/service.ts`, `apps/desktop/src/ui/Viewport.tsx`, `apps/desktop/src/ui/Editor.tsx`

## Done when

A 2K export has the right size. The estimate is within 30% of real exports in tests.

## Saved projects

This may change the saved project format. Follow "Changing the project format" in `AGENTS.md`. Only one task labelled `schema` may be in progress at a time.

## How the owner checks it

Turn on the Reels guide and export at 2K.
