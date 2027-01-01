# T303: More mask shapes

**Milestone:** M3 Colour, sound and captions · **Size:** Medium · **Branch:** `task/t303-more-mask-shapes`

**Needs first:** [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests

## Goal

Heart, star, rounded and hand-drawn masks.

## Today

Rectangle, ellipse, line and shutter, all with keyframes.

## What to do

- Draw shapes with distance functions, so feathering stays even. Hand-drawn masks store points and close smoothly.
- Add handles on the preview for position, size, rotation and feather.

## Main files

`packages/core/src/schema.ts`, `packages/renderer/src/shaders.ts`, `packages/mcp/src/tools/transform.ts`, `apps/desktop/src/ui/Viewport.tsx`

## Done when

Every shape has a picture test with feather and invert.

## Saved projects

This may change the saved project format. Follow "Changing the project format" in `AGENTS.md`. Only one task labelled `schema` may be in progress at a time.

## How the owner checks it

Put a heart mask on a clip and animate its size.
