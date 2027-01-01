# T408: Carousels, part 1: slides and export

**Milestone:** M4 Doodles, stickers and carousels · **Size:** Large · **Branch:** `task/t408-carousels-part-1-slides-and-expo`

**Needs first:** [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests

## Goal

A project made of up to 20 slides that exports as numbered pictures and videos.

## What to do

- Add a carousel project type. Each slide is a sequence with its own layers, built on the existing `sequences`. All slides share one aspect ratio.
- A picture or sticker can run across neighbouring slides and line up exactly at the edge.
- Export still slides as PNG or JPEG, and moving slides as MP4, named 01, 02, 03, in one folder.
- Add tools to create, reorder, duplicate and delete slides.

## Main files

`packages/core/src/schema.ts`, `packages/core/src/timeline/sequences.ts`, `packages/engine/src/render/service.ts`, new `packages/mcp/src/tools/carousel.ts`

## Done when

A test exports three slides and checks that a picture crossing two slides joins with no gap.

## Saved projects

This may change the saved project format. Follow "Changing the project format" in `AGENTS.md`. Only one task labelled `schema` may be in progress at a time.

## How the owner checks it

Nothing in the interface yet.
