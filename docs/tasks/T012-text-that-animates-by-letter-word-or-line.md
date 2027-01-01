# T012: Text that animates by letter, word or line

**Milestone:** M0 Foundations · **Size:** Large · **Branch:** `task/t012-text-that-animates-by-letter-wor`

**Needs first:** [T009](T009-effect-recipes-part-1-timing-in-the-core.md) Effect recipes, part 1: timing in the core

## Goal

Letters and words can move separately and smoothly on a phone.

## Today

`evaluateTextAnimation` in `packages/core/src/render/scene.ts` moves the whole block. `packages/renderer/src/raster.ts` redraws the text whenever it changes.

## What to do

- Draw the text once, then cut it into letter, word or line pieces with known positions, and draw those as separate quads on the GPU.
- Add a text animation recipe: unit, stagger, order (forward, backward, centre, random with a fixed seed) and envelopes.
- Keep emoji, accents, joined scripts such as Arabic, and ligatures whole. Use `Intl.Segmenter`, and fall back to words for joined scripts.
- Keep the existing 22 animations looking the same. Apply the same system to captions.

## Main files

`packages/core/src/render/scene.ts`, `packages/renderer/src/raster.ts`, `packages/renderer/src/compositor.ts`

## Done when

A 60-letter title animating by letter stays within the frame budget, and existing animations match their approved pictures.

## How the owner checks it

Existing text animations look the same as before.
