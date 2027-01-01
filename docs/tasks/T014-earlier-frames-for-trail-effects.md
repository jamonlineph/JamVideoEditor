# T014: Earlier frames for trail effects

**Milestone:** M0 Foundations · **Size:** Medium · **Branch:** `task/t014-earlier-frames-for-trail-effects`

**Needs first:** [T010](T010-effect-recipes-part-2-drawing-them.md) Effect recipes, part 2: drawing them

## Goal

Effects can use the clip's previous frames.

## Today

The renderer sees only the current frame.

## What to do

- Let an effect or transition ask for source frames at fixed time offsets, up to eight.
- Load them through the existing frame reader by timestamp, not from whatever was drawn last, so that jumping to a time gives the same picture as playing to it.
- Lower the count in preview when the device is slow, and always use the full count in export.

## Main files

`packages/core/src/render/scene.ts`, `packages/render-host/src/media.ts`, `apps/desktop/src/ui/preview.ts`, `packages/renderer/src/compositor.ts`

## Done when

A test shows the same pixels after a jump and after playback.

## How the owner checks it

Nothing visible changes yet.
