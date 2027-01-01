# T002: Sign Android builds with one permanent key

**Milestone:** M0 Foundations · **Size:** Small · **Branch:** `task/t002-sign-android-builds-with-one-per`

**Needs first:** Nothing. This can start now.

## Goal

New builds install over old ones without deleting your projects.

## Today

Without a key, every CI build is signed differently, so installing a new one means uninstalling first, which deletes the app's projects. The workflow already reads `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD` and `ANDROID_KEY_ALIAS`.

## What to do

- Follow the guide in `docs/ANDROID-SIGNING.md`.
- **Owner:** create a key with `keytool -genkeypair -v -keystore jamcut.keystore -alias jamcut -keyalg RSA -keysize 4096 -validity 10000`. Keep the file and password somewhere safe; if they are lost, updates stop installing.
- **Owner:** add the three values under Settings → Secrets and variables → Actions. This repository is public: never commit the key or paste it into an issue or an AI chat.
- **AI:** add a CI step that prints whether the build used the permanent key, and a short guide in `docs/ANDROID-SIGNING.md`.
- `versionCode` follows the version in `package.json`. Leave it the same between test builds: Android accepts an equal number, and raising it every time would stop you from going back to an earlier test build.

## Main files

`.github/workflows/build-apps.yml`, `apps/android/build.sh`, `docs/ANDROID-SIGNING.md`

## Done when

Two builds in a row install over each other and a project survives.

## How the owner checks it

Install build 1, make a project, install build 2 over it. The project must still be there.
