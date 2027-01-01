# T210: Layouts and preview zoom

**Milestone:** M2 Editing and projects · **Size:** Medium · **Branch:** `task/t210-layouts-and-preview-zoom`

**Needs first:** [T017](T017-make-the-editor-comfortable-on-a-phone.md) Make the editor comfortable on a phone

## Goal

Switch the workspace between Timeline, Libraries and Attributes layouts, and zoom into the picture.

## Today

Panels can be resized and hidden.

## What to do

- Add the three layouts and remember the last one and its sizes.
- Zoom the preview with Ctrl and the wheel, pinch, or buttons; pan with the Hand mode; double-tap Fit to reset. Handles must stay accurate when zoomed.

## Main files

`apps/desktop/src/ui/Editor.tsx`, `apps/desktop/src/ui/Viewport.tsx`

## Done when

UI tests cover each layout, and dragging a clip at 300% zoom.

## How the owner checks it

Switch layouts on the Googlebook and zoom into the preview.
