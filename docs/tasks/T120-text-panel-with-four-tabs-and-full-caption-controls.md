# T120: Text panel with four tabs and full caption controls

**Milestone:** M1 Creative library · **Size:** Medium · **Branch:** `task/t120-text-panel-with-four-tabs-and-fu`

**Needs first:** [T013](T013-richer-text-styles.md) Richer text styles, [T111](T111-text-animations-emphasis-and-word-by-word-groups.md) Text animations: Emphasis and Word by Word groups

## Goal

Style, Animation, Effects and Text to speech in one panel, for titles and captions.

## Today

`TextStylePanel.tsx` and `inspector/TextPanels.tsx` cover part of this.

## What to do

- Style tab: font, size, colour with swatches, alignment, capitalization, line height, letter spacing. Animation tab: in, emphasis, word by word, out, with a length slider.
- Caption controls: size, letter spacing, lines per page, words per line, highlight on or off, position.
- Save a style and reuse it, in a Saved list available to agents too.
- Show centre guides and snap while dragging text on the preview.

## Main files

`apps/desktop/src/ui/TextStylePanel.tsx`, `apps/desktop/src/ui/inspector/TextPanels.tsx`, `apps/desktop/src/ui/Viewport.tsx`, `packages/mcp/src/tools/text.ts`

## Done when

UI tests change each control and check the preview.

## How the owner checks it

Style a title, save the style, and apply it to another title.
