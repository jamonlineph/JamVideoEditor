# T104: Change a transition's length by dragging it

**Milestone:** M1 Creative library · **Size:** Small · **Branch:** `task/t104-change-a-transition-s-length-by`

**Needs first:** [T011](T011-transitions-with-settings.md) Transitions with settings

## Goal

Drag either end of a transition on the timeline to change its length, and apply it to every cut.

## Today

Length is changed in the Inspector.

## What to do

- Add handles in `Timeline.tsx`, limited by the footage available on both sides. The drag is one undo step.
- Add "Apply to all cuts" as one undo step.

## Main files

`apps/desktop/src/ui/Timeline.tsx`, `packages/core/src/ops/transitions.ts`

## Done when

A UI test drags a handle and undoes it once.

## How the owner checks it

Drag the edge of a transition with a finger and with a mouse.
