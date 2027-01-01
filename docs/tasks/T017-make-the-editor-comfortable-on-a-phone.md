# T017: Make the editor comfortable on a phone

**Milestone:** M0 Foundations · **Size:** Large · **Branch:** `task/t017-make-the-editor-comfortable-on-a`

**Needs first:** [T015](T015-one-library-panel-for-every-kind-of-look.md) One library panel for every kind of look

## Goal

Every feature is reachable by thumb on a phone, without hurting the Googlebook layout.

## Today

Below 1000 px wide, panels open over the preview (`compactEditor` in `Editor.tsx`).

## What to do

- On phones: preview on top, timeline in the middle, and a bottom toolbar that changes with the selected clip. Panels rise from the bottom and can be dragged taller.
- Touch targets of at least 44 px. Pinch to zoom the timeline, long-press to move a clip, large trim handles.
- On a Googlebook: keep mouse, keyboard, hover and free window resizing.
- Add UI tests at 412×915, 800×1280 and 1280×800.

## Main files

`apps/desktop/src/ui/Editor.tsx`, `apps/desktop/src/ui/Timeline.tsx`, `apps/desktop/src/ui/Inspector.tsx`, `apps/desktop/src/ui/styles.css`

## Done when

Import, trim, split, add text, add a filter and export all work by touch at 412 px.

## How the owner checks it

Make a short video on your phone using one hand.
