# T304: Retouch

**Milestone:** M3 Colour, sound and captions · **Size:** Large · **Branch:** `task/t304-retouch`

**Needs first:** [T303](T303-more-mask-shapes.md) More mask shapes

## Goal

Natural skin smoothing with Auto and Custom strength.

## What to do

- Smooth with an edge-preserving filter, limited to skin tones inside the face or person area from the existing on-device models.
- Keep eyes, lips, hair and skin texture. It must work equally well on all skin tones.
- Never change face shape.

## Main files

`packages/renderer/src/shaders.ts`, `packages/engine/src/vision/service.ts`, `packages/mcp/src/tools/vision.ts`

## Done when

Tests show background detail unchanged, and similar smoothing on light and dark samples.

## How the owner checks it

Try 30% and 100% on a talking clip.
