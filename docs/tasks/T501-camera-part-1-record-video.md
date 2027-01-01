# T501: Camera, part 1: record video

**Milestone:** M5 Camera · **Size:** Large · **Branch:** `task/t501-camera-part-1-record-video`

**Needs first:** [T016](T016-connect-the-editor-to-android-features.md) Connect the editor to Android features

## Goal

Record inside JamCut and find the clip on the timeline.

## Today

The app has no camera permission.

## What to do

- Build a full-screen Android activity with the Camera2 API. The app has no Gradle and no libraries, so CameraX is not available.
- Offer only what the device supports: 720p, 1080p, 1440p, 4K; frame rate; front and back; HEVC or H.264; 10 minutes per clip.
- Ask for the camera only when it is opened. Save straight into the workspace. Handle low storage, calls, rotation and the app going to the background, and keep what was recorded.
- After recording, review takes and choose which to add.

## Main files

new `apps/android/src/app/jamcut/studio/CameraActivity.java`, `apps/android/AndroidManifest.xml`

## Done when

The emulator's virtual camera records a clip that imports with picture and sound in sync.

## How the owner checks it

Record 30 seconds at 4K on your phone and clap to check the sync.
