# T503: Camera, part 3: teleprompter

**Milestone:** M5 Camera · **Size:** Medium · **Branch:** `task/t503-camera-part-3-teleprompter`

**Needs first:** [T501](T501-camera-part-1-record-video.md) Camera, part 1: record video

## Goal

Read your script while looking at the lens.

## Today

The editor has a teleprompter with text, size and speed.

## What to do

- Show the same script over the camera near the lens, with size, speed, width, background and mirror options. Start with recording; tap to pause.
- Never record it in the video. Support a Bluetooth keyboard or remote for play and pause.

## Main files

`apps/android/src/app/jamcut/studio/CameraActivity.java`, `packages/mcp/src/tools/text.ts`

## Done when

The recorded video has no text in it, and changes to the script are kept.

## How the owner checks it

Film one minute with a script.
