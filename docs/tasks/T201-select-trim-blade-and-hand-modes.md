# T201: Select, Trim, Blade and Hand modes

**Milestone:** M2 Editing and projects · **Size:** Medium · **Branch:** `task/t201-select-trim-blade-and-hand-modes`

**Needs first:** [T001](T001-make-ci-green-add-the-six-missing-tool-tests.md) Make CI green: add the six missing tool tests

## Goal

Switch cursor mode with A, T, B and H, or with buttons.

## Today

The timeline has one mode. Slipping uses Alt-drag.

## What to do

- Add the modes and toolbar buttons. Blade cuts where you tap; Hand scrolls; Trim changes edges without moving the clip.
- Add the actions to all five shortcut layouts in `shortcuts.ts`, without duplicate keys.
- In the Edits layout also set: Ctrl+B split, Ctrl+G group, Ctrl+L loop, Ctrl+E export, Enter play from start.

## Main files

`apps/desktop/src/ui/Timeline.tsx`, `apps/desktop/src/ui/shortcuts.ts`, `apps/desktop/src/ui/uiStore.ts`

## Done when

UI tests cover each mode with mouse and touch. The shortcut test still passes.

## How the owner checks it

Press B and tap a clip in two places.
