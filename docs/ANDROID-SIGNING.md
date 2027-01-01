# Keep your projects when you update the Android app

Android only installs a new version over an old one if both are signed with the same key. Until you add a permanent key, every build from GitHub gets a different one. You then have to uninstall the old app first, **which deletes its projects**.

You do this once. It takes a computer with Java (any recent version).

## 1. Make the key

```bash
keytool -genkeypair -v -keystore jamcut.keystore -alias jamcut -keyalg RSA -keysize 4096 -validity 10000
```

It asks for a password and your name. Choose a strong password. You can leave the name questions empty, and anyone with the app can read what you enter.

**Back up the file `jamcut.keystore` and its password** somewhere private, such as a password manager. If either is lost, updates stop installing over the old app.

## 2. Turn the key into text

On a Mac:

```bash
base64 -i jamcut.keystore -o jamcut.txt
```

On Linux:

```bash
base64 -w0 jamcut.keystore > jamcut.txt
```

In Windows PowerShell:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\jamcut.keystore")) | Set-Content jamcut.txt
```

## 3. Add three secrets on GitHub

Open [Settings → Secrets and variables → Actions](https://github.com/jamonlineph/JamVideoEditor/settings/secrets/actions) and choose **New repository secret** three times:

| Name | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Everything in `jamcut.txt` |
| `ANDROID_KEYSTORE_PASSWORD` | The password you chose |
| `ANDROID_KEY_ALIAS` | `jamcut` |

Then delete `jamcut.txt`.

> **Keep the key private.** This repository is public. Never commit the key or its password, and never paste them into an issue or an AI chat.

## 4. Check it

1. Run **Build apps** again: Actions → Build apps → Run workflow.
2. The run's page shows **Android signing: Permanent key**. A warning about a throwaway key means a secret is missing.
3. Export anything you want to keep from the app on your phone, then uninstall it. This is the last time you need to.
4. Install the new build and make a small project.
5. Install the next build over it. The project must still be there.

## Good to know

- Pull requests from forks never receive the key, so those builds use a throwaway one.
- Builds of the same version (`version` in `package.json`) install over each other in any order, so you can go back to an earlier test build. Android refuses to go back to a lower version.
