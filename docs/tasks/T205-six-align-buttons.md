# T205: Six align buttons

**Milestone:** M2 Editing and projects · **Size:** Small · **Branch:** `task/t205-six-align-buttons`

**Needs first:** [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests

## Goal

Align a clip to the left, centre, right, top, middle or bottom of the frame.

## What to do

- Add an `alignElements` tool that uses each item's real size after rotation and crop. With several selected, it is one undo step.
- Add the buttons to the Transform panel.

## Main files

`packages/core/src/ops/visual.ts`, `packages/mcp/src/tools/transform.ts`, `apps/desktop/src/ui/inspector/PanelBody.tsx`

## Done when

Tests cover a rotated sticker, a cropped clip and a text block.

## How the owner checks it

Select a sticker and press each button.
