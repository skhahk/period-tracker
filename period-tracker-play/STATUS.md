# Period Tracker (Play) — status, 2026-12-16

Approved by Haritha 2026-12-16: "Yes, start the local-first rebuild for Play."
Nothing has been submitted to Play; no Play Console login was used.
Her personal copy (`~/workspace/ts-spaces/period-tracker/`) was not modified.

## Done

- Local-first rebuild in this folder: standalone static app in `www/`
  replicating the original — two renameable profiles starting as
  "Me" / "Daughter" (nothing pre-filled), calendar showing both
  profiles, day editor (flow, symptoms, mood, pain, medication,
  notes), next-period + fertile-window estimates using the original
  cycle math, history & patterns, cycle/period length settings,
  delete-all-data reset.
- Privacy promise kept in code: data only in on-device localStorage;
  grep-verified zero network-call APIs (`fetch`/XHR/WebSocket/beacon/
  `/api/`) in `www/`; only external link is the privacy policy
  (https://skhahk.github.io/period-tracker-privacy-policy/), linked in
  the footer and in Profiles & settings. "Estimates, not medical
  advice" disclaimer shown in-app.
- Capacitor wrap ready: `capacitor.config.json`
  (appId `com.hkapps.android.periodtracker`, appName "Period Tracker"),
  generated `android/` project, compile/target SDK **36**,
  versionCode 1 / versionName 1.0.
- Draft store listing in `store-listing.md` (no misleading health claims).
- Tests passed (see README): unit tests for defaults/persistence/cycle
  math/no-network; served locally (HTTP 200 for index/app.js/styles);
  simulated-browser run logged a period day, confirmed it persisted in
  localStorage, prediction appeared, profile rename worked.

## Not done — AAB not built in this VM

JDK 21, Android SDK 36 and Gradle 8.11.1 were downloaded into
`.toolchain/`, but Gradle's daemon dies on startup in this shared VM
("Could not receive a message from the daemon"; ~0.5 GB RAM free),
and Java tools cannot use this VM's authenticated proxy for
dependency downloads. No signing keystore was created.

## What remains

1. **Build the signed AAB** on a machine with Android Studio (or retry
   here with more memory): steps in README.md. Haritha must create and
   safeguard the upload keystore + passwords herself; they must never
   be committed to this folder.
2. **Listing assets:** 512×512 icon, 1024×500 feature graphic, ≥2
   phone screenshots; paste listing text; data-safety + health-apps
   declarations (already partly done in Play Console App content).
3. **Closed test:** upload AAB to closed testing, recruit 12+ testers
   (aim 14–15, real Android phones, Google accounts) opted in for 14
   continuous days, then apply for production access.
4. Optional decision for Haritha: app icon design, and whether the
   INTERNET permission Capacitor adds by default should be removed
   from the manifest before release (app itself makes no network
   calls; the permission only matters for opening the privacy-policy
   link). Recommend removing it and opening the policy in the browser.

- 2026-12-16: Haritha approved removing INTERNET permission; removed from AndroidManifest.xml. Privacy-policy link must open in external browser.
