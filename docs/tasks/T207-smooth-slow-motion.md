# T207: Smooth slow motion

**Milestone:** M2 Editing and projects · **Size:** Medium · **Branch:** `task/t207-smooth-slow-motion`

**Needs first:** [T206](T206-draw-your-own-speed-ramp.md) Draw your own speed ramp

## Goal

Slow clips play smoothly instead of repeating frames.

## What to do

- Create in-between frames with FFmpeg's `minterpolate` for the part of the source that is used. Store the result like a stabilized copy (`packages/engine/src/media/stabilize.ts`).
- Run as a background job with progress and cancel. The clip plays normally until it is ready.
- Limit output to 1080p on phones, and show an estimate of the time and space needed.

## Main files

`packages/engine/src/media/`, `packages/mcp/src/tools/transform.ts`, `apps/desktop/src/ui/inspector/PanelBody.tsx`

## Done when

A test clip of a moving square has no repeated frames at 0.25×.

## How the owner checks it

Slow a clip to 0.25×, turn on Smooth, and compare.
