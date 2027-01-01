# T312: Natural voices for text to speech

**Milestone:** M3 Colour, sound and captions · **Size:** Medium · **Branch:** `task/t312-natural-voices-for-text-to-speec`

**Needs first:** [T016](T016-connect-the-editor-to-android-features.md) Connect the editor to Android features, [T306](T306-voice-effects.md) Voice effects

## Goal

Better voices on Android, plus styled ones.

## Today

Android uses eSpeak, which sounds robotic.

## What to do

- Use Android's own `TextToSpeech` through the bridge (T016), writing to a file. List only voices installed for offline use; eSpeak remains as the fallback.
- Add Megaphone, Whisper, Vampire and Radio as a voice combined with a voice effect from T306.
- Keep the text linked to its sound, and offer to refresh it when the text changes.

## Main files

`packages/engine/src/tts.ts`, `apps/android/src/app/jamcut/studio/`, `packages/mcp/src/tools/vision.ts`

## Done when

The emulator creates speech with an Android voice, or falls back cleanly when there is none.

## How the owner checks it

Turn a title into speech in airplane mode.
