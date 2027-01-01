# T203: Group clips

**Milestone:** M2 Editing and projects · **Size:** Medium · **Branch:** `task/t203-group-clips`

**Needs first:** [T201](T201-select-trim-blade-and-hand-modes.md) Select, Trim, Blade and Hand modes

## Goal

Ctrl+G makes clips select, move and delete together.

## Today

Compound clips exist, but they turn clips into one.

## What to do

- Add an optional `groupId` to timed elements, with a migration. Add `groupClips` and `ungroupClips`.
- Selecting one selects the group; a modifier or second tap selects one. Copy, paste and duplicate make a new group. Splitting keeps both halves in it.

## Main files

`packages/core/src/schema.ts`, `packages/core/src/ops/arrange.ts`, `packages/core/src/ops/clipboard.ts`, `packages/mcp/src/tools/timeline.ts`, `apps/desktop/src/ui/Timeline.tsx`

## Done when

Tests cover move, delete, copy and split on a group.

## Saved projects

This may change the saved project format. Follow "Changing the project format" in `AGENTS.md`. Only one task labelled `schema` may be in progress at a time.

## How the owner checks it

Group a title with a sticker and drag them together.
