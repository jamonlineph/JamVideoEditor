# T406: Your own stickers and alignment guides

**Milestone:** M4 Doodles, stickers and carousels · **Size:** Small · **Branch:** `task/t406-your-own-stickers-and-alignment`

**Needs first:** [T404](T404-basic-sticker-set.md) Basic sticker set

## Goal

Save a cutout as a sticker and reuse it in any project.

## Today

`addStickerFromCutout` makes one for the current project only.

## What to do

- Add a My stickers group stored in the workspace, with rename and delete.
- Show guides at the centre, the edges and other items while dragging, and snap to them.

## Main files

`packages/mcp/src/tools/vision.ts`, `packages/engine/src/workspace.ts`, `apps/desktop/src/ui/Viewport.tsx`

## Done when

A saved sticker works in a second project, even after the first is deleted.

## How the owner checks it

Cut out a person, save it, and use it elsewhere.
