# T211: Preview on a second screen

**Milestone:** M2 Editing and projects · **Size:** Medium · **Branch:** `task/t211-preview-on-a-second-screen`

**Needs first:** [T016](T016-connect-the-editor-to-android-features.md) Connect the editor to Android features, [T210](T210-layouts-and-preview-zoom.md) Layouts and preview zoom

## Goal

Show the preview full-size on a monitor connected to a Googlebook.

## What to do

- On Android, use a `Presentation` on the second display, showing a page with only the preview that follows the main window's playhead.
- If there is no second screen, offer a full-screen preview.

## Main files

`apps/android/src/app/jamcut/studio/`, `apps/desktop/src/ui/Viewport.tsx`

## Done when

Play, pause and scrubbing stay in step within two frames. Unplugging the screen is safe.

## Optional

This can be skipped or moved to the end without blocking the other milestones.

## How the owner checks it

Connect a monitor and press the pop-out button.
