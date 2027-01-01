# T401: Doodles, part 1: data and drawing

**Milestone:** M4 Doodles, stickers and carousels · **Size:** Large · **Branch:** `task/t401-doodles-part-1-data-and-drawing`

**Needs first:** [T010](T010-effect-recipes-part-2-drawing-them.md) Effect recipes, part 2: drawing them

## Goal

Hand-drawn strokes are a clip type that renders sharply at any size.

## Today

No drawing tool exists.

## What to do

- Add a `doodle` element with strokes: points with time and pressure, brush, colour, size and opacity. Simplify points, so projects stay small.
- Support Motion with speed (the strokes draw themselves), Wiggle (redraws 8 times a second with a fixed seed) and Loop (draw, hold, erase, repeat).
- Put doodles in every list that names element types: tracks, tools, copy and paste, compound clips.
- Add `addDoodle` and `updateDoodle` tools that accept points, so agents can draw arrows and circles.

## Main files

`packages/core/src/schema.ts`, `packages/core/src/render/scene.ts`, `packages/renderer/src/raster.ts`, `packages/mcp/src/tools/timeline.ts`

## Done when

Picture tests cover each motion. A 2,000-point doodle stays within the frame budget.

## Saved projects

This may change the saved project format. Follow "Changing the project format" in `AGENTS.md`. Only one task labelled `schema` may be in progress at a time.

## How the owner checks it

Nothing in the interface yet.
