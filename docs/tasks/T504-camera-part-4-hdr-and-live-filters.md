# T504: Camera, part 4: HDR and live filters

**Milestone:** M5 Camera · **Size:** Medium · **Branch:** `task/t504-camera-part-4-hdr-and-live-filte`

**Needs first:** [T502](T502-camera-part-2-controls.md) Camera, part 2: controls, [T106](T106-filters-film-vivid-black-white-and-classic-groups.md) Filters: Film, Vivid, Black & White and Classic groups

## Goal

Film in HDR where supported, and preview with a filter.

## What to do

- Record 10-bit HLG on devices that support it. The existing HDR handling takes over on import.
- Show the chosen filter on the preview as a 3D LUT made from the same filter data. Record the clean picture and apply the filter to the clip, so it can be changed.

## Main files

`apps/android/src/app/jamcut/studio/`, `packages/core/src/render/luts.ts`

## Done when

The live picture is close to the editor's picture for five filters.

## How the owner checks it

Film with a filter, then remove it in the editor.
