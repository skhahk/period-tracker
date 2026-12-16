# Period Tracker — Google Play (local-first) build

Standalone rebuild of Haritha's period tracker for Google Play.
The personal/server-backed copy in `~/workspace/ts-spaces/period-tracker/`
is untouched; this folder is the public version.

- App name: **Period Tracker** · Package: `com.hkapps.android.periodtracker`
  · Developer: HK apps · Free · Health & Fitness
- Profiles start generic and renameable: **Me** and **Daughter**.
  No names or dates are pre-filled.
- **Local-first:** all data is stored only on the phone
  (`localStorage` in the WebView). No account, no server, no ads,
  no analytics. The web layer (`www/`) contains no network-call code at
  all — the only external link is the privacy policy the user taps:
  https://skhahk.github.io/period-tracker-privacy-policy/
- Predictions are estimates, not medical advice; that disclaimer is
  shown in the app (footer + Profiles & settings).

## Layout

- `www/` — the whole app: `index.html`, `styles.css`, `app.js`
  (calendar, day editor with flow/symptoms/mood/pain/medication/notes,
  cycle predictions + fertile-window estimate, history & patterns,
  profile rename/settings, delete-all-data).
- `capacitor.config.json` — Capacitor wrap config (appId/appName above).
- `android/` — generated Capacitor Android project, target/compile
  SDK set to **36** in `android/variables.gradle`, versionCode 1,
  versionName 1.0.
- `test/run-tests.js` — `npm test`: defaults, persistence, cycle math,
  no-network grep.
- `store-listing.md` — draft Play listing text.
- `STATUS.md` — what is done / what remains.
- `.toolchain/` — JDK 21, Android SDK 36, Gradle 8.11.1 downloaded
  2026-12-16 for build attempts in this VM (large; safe to delete and
  re-download, or replace with Android Studio's toolchain).

## Run the web app (for checking)

```bash
npm test
npm run serve        # http://localhost:8765/
```

## Build a signed AAB for Play

Prerequisites on the build machine: JDK 21, Android SDK platform 36 +
build-tools 36, Node 20+. Easiest is Android Studio, which bundles
all of these.

```bash
npm install
npx cap sync android
```

Then create the **upload keystore once** (Haritha must safeguard this
file and its passwords — losing it means going through Play's key
reset process; never commit it or store passwords in this repo):

```bash
keytool -genkeypair -v -keystore upload-keystore.jks -alias upload \
  -keyalg RSA -keysize 2048 -validity 10000
```

Configure signing in `android/app/build.gradle` reading passwords from
environment variables or `~/.gradle/gradle.properties` (outside the
repo), then:

```bash
cd android
./gradlew bundleRelease
# output: android/app/build/outputs/bundle/release/app-release.aab
```

Upload that `.aab` in Play Console to the **closed testing** track
first (12 testers opted in for 14 continuous days are required before
production access for this personal developer account), complete the
store listing from `store-listing.md`, then apply for production.

### Build status in this VM (2026-12-16)

No AAB was built here. JDK/Android SDK/Gradle were installed into
`.toolchain/`, but Gradle's daemon dies on startup in this shared VM
("Could not receive a message from the daemon", ~0.5 GB RAM available),
and Java tools cannot use this VM's authenticated egress proxy to
fetch dependencies. Build on a normal machine / Android Studio, or
retry here when more memory is available — the project itself is
ready to build.
