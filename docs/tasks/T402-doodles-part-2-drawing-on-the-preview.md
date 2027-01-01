# T402: Doodles, part 2: drawing on the preview

**Milestone:** M4 Doodles, stickers and carousels · **Size:** Large · **Branch:** `task/t402-doodles-part-2-drawing-on-the-pr`

**Needs first:** [T401](T401-doodles-part-1-data-and-drawing.md) Doodles, part 1: data and drawing, [T017](T017-make-the-editor-comfortable-on-a-phone.md) Make the editor comfortable on a phone

## Goal

Draw on the video with a finger, pen or mouse.

## What to do

- Drawing mode over the preview with brush, size, opacity, colour, eraser, undo, and Done. Use pen pressure when available, and ignore the palm while a pen is in use.
- Show each stroke immediately. One stroke is one undo step.

## Main files

`apps/desktop/src/ui/Viewport.tsx`, new `apps/desktop/src/ui/DoodlePanel.tsx`

## Done when

UI tests draw with mouse, touch and pen events.

## How the owner checks it

Circle something on a video with your finger.
