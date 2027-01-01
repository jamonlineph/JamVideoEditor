# T405: Animated stickers and your own GIFs

**Milestone:** M4 Doodles, stickers and carousels · **Size:** Medium · **Branch:** `task/t405-animated-stickers-and-your-own-g`

**Needs first:** [T404](T404-basic-sticker-set.md) Basic sticker set

## Goal

About 30 original animated stickers, and GIF or animated WebP files you import.

## Today

GIFs can be exported. Check how an imported GIF behaves now.

## What to do

- Animate original stickers with the recipe envelopes from T009.
- Import GIF and animated WebP as looping clips with correct timing and transparency.
- There is no online GIF search, by decision.

## Main files

`packages/core/src/catalog/`, `packages/engine/src/media/probe.ts`, `packages/render-host/src/media.ts`

## Done when

A transparent GIF with uneven frame times plays correctly in preview and export.

## How the owner checks it

Import a GIF from your phone and export it.
