# T202: Roll and slip trims

**Milestone:** M2 Editing and projects · **Size:** Small · **Branch:** `task/t202-roll-and-slip-trims`

**Needs first:** [T201](T201-select-trim-blade-and-hand-modes.md) Select, Trim, Blade and Hand modes

## Goal

Move a cut between two clips without changing the total length, and slip a clip's contents in Trim mode.

## What to do

- Add a `rollEdit` op and tool, limited by available footage and speed changes.
- In Trim mode, dragging a cut rolls it and dragging a clip body slips it. Show the two frames at the cut while dragging.
- Check Q and W with the magnet on and off.

## Main files

`packages/core/src/ops/edit.ts`, `packages/mcp/src/tools/timeline.ts`, `apps/desktop/src/ui/Timeline.tsx`

## Done when

Unit tests cover speed changes, reversed clips and clips with no spare footage.

## How the owner checks it

Press T and drag the cut between two clips.
