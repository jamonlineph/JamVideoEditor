# T502: Camera, part 2: controls

**Milestone:** M5 Camera · **Size:** Medium · **Branch:** `task/t502-camera-part-2-controls`

**Needs first:** [T501](T501-camera-part-1-record-video.md) Camera, part 1: record video

## Goal

Timer, countdown, clip limit, speed, flash, grid and music while filming.

## What to do

- Countdown of 3, 5 or 10 seconds, and automatic stop at a chosen length.
- Speeds 0.5×, 1×, 2× and 3×, stored as clip speed so they can be changed later.
- Play a project's music while filming, and place the clip at the matching time. Suggest headphones, because the microphone hears the speaker.
- Tap to focus, pinch to zoom, and lock exposure.

## Main files

`apps/android/src/app/jamcut/studio/CameraActivity.java`

## Done when

A clip filmed to music lines up within one frame on the emulator.

## How the owner checks it

Film yourself to a song at 0.5×.
