# T301: Real automatic colour

**Milestone:** M3 Colour, sound and captions · **Size:** Medium · **Branch:** `task/t301-real-automatic-colour`

**Needs first:** [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests

## Goal

Auto looks at the clip and corrects it.

## Today

The "Auto" preset applies the same fixed values to everything.

## What to do

- Sample frames across the clip. Work out exposure, contrast, white balance and saturation, with limits so that sunsets and night scenes stay as they are.
- Write normal slider values, so the user can adjust them. Add an `autoColor` tool that also takes several clips.

## Main files

new `packages/engine/src/media/autoColor.ts`, `packages/mcp/src/tools/color.ts`, `apps/desktop/src/ui/inspector/ColorPanels.tsx`

## Done when

Dark, blue-tinted and well-exposed samples end up in the expected ranges. The good one barely changes.

## How the owner checks it

Press Auto on a dark clip and on a good one.
