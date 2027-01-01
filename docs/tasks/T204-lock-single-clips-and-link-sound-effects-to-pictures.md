# T204: Lock single clips and link sound effects to pictures

**Milestone:** M2 Editing and projects · **Size:** Medium · **Branch:** `task/t204-lock-single-clips-and-link-sound`

**Needs first:** [T203](T203-group-clips.md) Group clips

## Goal

Protect a finished clip, and keep sound effects with the picture they belong to.

## Today

Whole tracks can be locked. Free clips can follow the main clip they start on.

## What to do

- Add a lock flag per clip. Locked clips cannot be changed by the UI or by tools; the error says how to unlock.
- Add two timeline switches: "Link visual clips and SFX" and "Link audio clips", built on the existing ripple anchors.

## Main files

`packages/core/src/schema.ts`, `packages/core/src/timeline/finalize.ts`, `packages/core/src/ops/`, `apps/desktop/src/ui/Timeline.tsx`

## Done when

Tests show a locked clip survives ripple edits, and linked sounds move with their clip.

## Saved projects

This may change the saved project format. Follow "Changing the project format" in `AGENTS.md`. Only one task labelled `schema` may be in progress at a time.

## How the owner checks it

Lock a clip and try to trim it.
