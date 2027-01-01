# T015: One library panel for every kind of look

**Milestone:** M0 Foundations · **Size:** Medium · **Branch:** `task/t015-one-library-panel-for-every-kind`

**Needs first:** [T007](T007-restructure-the-catalog-for-groups-search-words-and-hundreds.md) Restructure the catalog for groups, search words and hundreds of items

## Goal

Filters, effects, transitions, text and sounds share the same browsing tools.

## Today

`apps/desktop/src/ui/Dock.tsx` has previews and some search, but no Saved, Recents or Apply All.

## What to do

- Build one shared panel: groups, search, Saved, Recents, None, live preview, and Apply All as one undo step.
- Store saved and recent items in the workspace settings, so agents can read them too.
- With no clip selected, applying a filter or effect adds an adjustment layer at the playhead and applies it there.
- Draw only the tiles on screen; the catalogs will reach about 150 items.
- Layout must work at 412 px and 1280 px wide.

## Main files

`apps/desktop/src/ui/Dock.tsx`, `apps/desktop/src/ui/PreviewTile.tsx`, `apps/desktop/src/ui/thumbs.ts`, `packages/engine/src/workspace.ts`, `packages/mcp/src/tools/discovery.ts`

## Done when

UI tests cover save, recents, Apply All and the automatic adjustment layer. Scrolling 150 tiles stays smooth on the emulator.

## How the owner checks it

Save a filter, restart the app, and find it under Saved.
