# T206: Draw your own speed ramp

**Milestone:** M2 Editing and projects · **Size:** Medium · **Branch:** `task/t206-draw-your-own-speed-ramp`

**Needs first:** [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests

## Goal

Drag points on a curve to change speed over a clip.

## Today

8 presets in the UI. The `setSpeedCurve` tool already accepts custom points.

## What to do

- Add a curve editor: drag, add and remove points, Reset, and the resulting length. The playhead shows on the curve.
- Use a logarithmic speed axis from 0.1× to 10×. A whole drag is one undo step.

## Main files

`apps/desktop/src/ui/inspector/PanelBody.tsx`, new `apps/desktop/src/ui/inspector/SpeedCurve.tsx`

## Done when

A UI test drags a point and checks the saved curve.

## How the owner checks it

Pick Hero, drag its slow point lower, and play.
