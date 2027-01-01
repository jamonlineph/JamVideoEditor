# T302: Before/after, saved looks and Apply All for colour

**Milestone:** M3 Colour, sound and captions · **Size:** Medium · **Branch:** `task/t302-before-after-saved-looks-and-app`

**Needs first:** [T015](T015-one-library-panel-for-every-kind-of-look.md) One library panel for every kind of look

## Goal

Compare, save and reuse a grade.

## Today

Reset exists. Sharpen, noise reduction, vignette and grain are separate effects.

## What to do

- Add a compare button that shows the ungraded clip while held, without an undo step.
- Save the grade as a named look with a thumbnail. Apply it to one or all clips as one undo step.
- Show Sharpen, Noise reduction, Vignette and Grain in the Adjust panel, controlling the same effects.

## Main files

`apps/desktop/src/ui/inspector/ColorPanels.tsx`, `packages/mcp/src/tools/color.ts`, `packages/engine/src/workspace.ts`

## Done when

Tests cover saving, applying to all, undo, and that compare changes nothing.

## How the owner checks it

Save a look and apply it to every clip.
