# T212: Change any keyboard shortcut

**Milestone:** M2 Editing and projects · **Size:** Medium · **Branch:** `task/t212-change-any-keyboard-shortcut`

**Needs first:** [T201](T201-select-trim-blade-and-hand-modes.md) Select, Trim, Blade and Hand modes

## Goal

Set your own keys, starting from any of the five layouts.

## What to do

- Store changes as differences from a layout, in workspace settings.
- Click an action and press a key. Warn about conflicts and keys the system reserves. Reset one or all.

## Main files

`apps/desktop/src/ui/shortcuts.ts`, `apps/desktop/src/ui/ShortcutsDialog.tsx`, `packages/engine/src/workspace.ts`

## Done when

Tests cover conflicts, reset, and keeping the change after a restart.

## How the owner checks it

Change Split to another key, restart, and use it.
