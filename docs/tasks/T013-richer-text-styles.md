# T013: Richer text styles

**Milestone:** M0 Foundations · **Size:** Large · **Branch:** `task/t013-richer-text-styles`

**Needs first:** [T012](T012-text-that-animates-by-letter-word-or-line.md) Text that animates by letter, word or line

## Goal

Text can have gradients, several shadows, textures and raised edges.

## Today

`TextStyleSchema` has one colour, one outline and one shadow.

## What to do

- Add optional gradient fill (with angle), up to three extra shadows or glows, a second outline, a procedural texture (grain, fuzzy, drip, metal, scan lines), and letter tilt and offset.
- Add a migration. Every new field is optional.
- Support all of it in `setTextStyle` and for captions.

## Main files

`packages/core/src/schema.ts`, `packages/renderer/src/raster.ts`, `packages/mcp/src/tools/text.ts`, `apps/desktop/src/ui/TextStylePanel.tsx`

## Done when

Each option has a picture test. Text stays sharp at 4K.

## Saved projects

This may change the saved project format. Follow "Changing the project format" in `AGENTS.md`. Only one task labelled `schema` may be in progress at a time.

## How the owner checks it

Give a title a gradient and two glows in the Style panel.
