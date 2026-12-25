# Development

[Polska wersja](pl/development.md)

You need Node.js 26. The Android app also needs the Android SDK and JDK 21, and the full stack needs Docker.

| Command | What it does |
|---|---|
| `npm run dev` | the game alone at http://localhost:5173, also reachable from other devices on your network |
| `npm test` | all tests: simulation, competitions, career, translations, server, accounts, clubs, service worker |
| `npm run typecheck` | checks the types of the game, server, tests and scripts |
| `npm run build` | builds the game into `dist/` |
| `DEV_LOGIN=1 scripts/start-server.sh` | the API on port 8787 without Docker, with sign-in by name |
| `docker compose up --build` | website, game and API at http://localhost:8080 |

The web image copies the `apk/` directory, so create it (`mkdir -p apk`) or build the Android app before you build the image.

## Translations

The source language of the texts in the code is Polish. `src/lang.ts` holds the other six languages, and `test/i18n.test.ts` fails when a text lacks a translation.

## Android app

```sh
ANDROID_HOME=~/Android/Sdk npm run apk   # writes apk/kickabout.apk
```

The app's ID is `com.kickabout.game`. The older `pl.kopanka.game` is a separate app and has to be uninstalled by hand.

Set these variables when you build the app for your own server:

| Variable | Example |
|---|---|
| `VITE_SERVER` | `wss://kickabout.example.com/ws` |
| `VITE_SITE` | `https://kickabout.example.com/` |
| `VITE_API` | `https://api.example.com`, only for an API on its own subdomain |

### Signing

Release builds are signed with `android/release.jks`. Its password is in `android/keystore.properties`. Neither file is in git. Back up the key: Android refuses an update signed with a different one.

Without the key the build falls back to a debug APK.

## Tests on emulators

Both scripts drive two Android emulators with the debug APK installed.

`scripts/e2e-human.ts` plays a whole session through the interface: options, editors, a friendly, a league, an online room, a quick match and highlights. `PHASES` selects what to run: `basic` is the game, `club` is the online club and needs codes from the website (`CODE_A`, `CODE_B`).

```sh
PHASES=basic SERVER=10.0.2.2:8787 node scripts/e2e-human.ts
```

`scripts/e2e-android.ts` plays several online matches and checks that both devices stay identical.

## Versions and releases

The version comes from `package.json` and follows semantic versioning. The Android app, the Helm chart, the API and the game menu all take it from there. Android's `versionCode` is major × 10000 + minor × 100 + patch.

```sh
npm version minor        # or patch / major: updates package.json and Chart.yaml, commits and tags
git push --follow-tags
```

The website's download button points to the latest GitHub release, so a release reaches new Android players as soon as it is published. When a release changes `SIM_VERSION`, deploy the server right after it. Apps and servers with different versions of the simulation cannot play together.

## CI

`.github/workflows/release.yml` runs on every pull request, on pushes to `main` and on version tags:

| Trigger | Result |
|---|---|
| pull request | type check, tests, a start test of the API image, APK build |
| push to `main` | the same, plus images tagged with the version and `latest` (amd64 and arm64) |
| tag `v1.2.3` | images `1.2.3`, `1.2` and `1`, and a GitHub release with `kickabout.apk` |

A tag has to match the version in `package.json`. Raise the version before you push to `main`, or the images of the current version are overwritten.

Repository settings:

| Name | Kind | Meaning |
|---|---|---|
| `PUBLIC_URL` | variable | server the app connects to |
| `ANDROID_KEYSTORE_BASE64` | secret | output of `base64 -w0 android/release.jks` |
| `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | secrets | values from `android/keystore.properties` |

Without the signing secrets the build fails, except for pull requests, which get a debug APK.

The APKs of releases up to 2.5.2 were signed with temporary keys. Players have to uninstall them once before they can install a newer version, which deletes the games saved on the device. The online club stays on the server.
