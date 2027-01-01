# T005: Make changes to several clips one undo step

**Milestone:** M0 Foundations · **Size:** Small · **Branch:** `task/t005-make-changes-to-several-clips-on`

**Needs first:** [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests

## Goal

One slider move on ten selected clips undoes with one press.

## Today

`apps/desktop/src/ui/inspector/MultiPanel.tsx` calls a tool once per clip, so each clip is its own undo step.

## What to do

- Let `setOpacity` and `setSound` accept `elementIds` as well as `elementId`, applied in one `mutate(...)`.
- Use that in `MultiPanel.tsx`, and check its other buttons for the same problem.

## Main files

`packages/mcp/src/tools/transform.ts`, `packages/mcp/src/tools/audio.ts`, `apps/desktop/src/ui/inspector/MultiPanel.tsx`

## Done when

A test changes three clips, undoes once, and all three are restored.

## How the owner checks it

Select three clips, change opacity, press undo once.
