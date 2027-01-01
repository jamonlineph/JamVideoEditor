# T010: Effect recipes, part 2: drawing them

**Milestone:** M0 Foundations · **Size:** Medium · **Branch:** `task/t010-effect-recipes-part-2-drawing-th`

**Needs first:** [T009](T009-effect-recipes-part-1-timing-in-the-core.md) Effect recipes, part 1: timing in the core

## Goal

The renderer draws any recipe with a small set of reusable passes.

## Today

`packages/renderer/src/compositor.ts` has a hand-written mapping per effect in `effectPass`.

## What to do

- Run a recipe's passes in order, reusing pooled targets. Skip passes with no visible effect.
- Add shared passes: transform with edge handling (repeat, mirror, transparent), mask reveal, tiling, overlay blend, radial rays and procedural particles.
- Rebuild `zoom_pulse`, `shake` and `flash` as recipes. Their pictures must match the approved ones from T008.
- Make effects work on adjustment layers and compound clips too.

## Main files

`packages/renderer/src/compositor.ts`, `packages/renderer/src/shaders.ts`, `packages/core/src/render/support.ts`

## Done when

The three rebuilt effects match their approved pictures, and preview and export agree.

## How the owner checks it

Camera Shake, Zoom Pulse and Flash look the same as before.
