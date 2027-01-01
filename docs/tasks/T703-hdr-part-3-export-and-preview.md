# T703: HDR, part 3: export and preview

**Milestone:** M7 HDR and final check · **Size:** Medium · **Branch:** `task/t703-hdr-part-3-export-and-preview`

**Needs first:** [T702](T702-hdr-part-2-looks-that-behave-in-hdr.md) HDR, part 2: looks that behave in HDR

## Goal

Export HDR video that phones and Instagram recognise.

## What to do

- 10-bit HEVC with HLG and BT.2020 tags. Use the phone's hardware encoder when it is available, otherwise software.
- Show HDR in the preview if the WebView supports it. If not, show a tone-mapped picture with a note.
- Offer HDR only for HEVC. Dolby Vision is not planned; it needs Apple devices.

## Main files

`packages/engine/src/render/service.ts`, `packages/render-host/src/page.ts`, `apps/desktop/src/ui/Editor.tsx`

## Done when

`ffprobe` shows `arib-std-b67`, `bt2020` and a 10-bit format, and the brightness of a test pattern is correct.

## How the owner checks it

Export an HDR clip, and compare it with the original in your phone's gallery.
