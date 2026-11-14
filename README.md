# Period Tracker

A period tracker for two people in one app — for example, you and your daughter.
Switch between two renameable profiles, log periods on a shared calendar, and
see predictions for the next period, fertile window and ovulation.

- Two profiles ("Me" and "Daughter" by default — rename them in the app)
- Shared calendar, colour-coded by profile
- Per-day log: flow, symptoms, mood, pain (0–10), medication, free-text notes
- Predictions and cycle patterns, calculated from logged cycles only
- Data stays on the device — no account, no ads, no sharing

Predictions are estimates only and are not medical advice. If you have
concerns about your cycle, talk to a clinician.

## Play Store

- App name: **Period Tracker**
- Package ID: `com.hkapps.android.periodtracker`
- Developer: HK apps
- Category: Health & Fitness, free, no ads
- Content rating: Everyone
- Privacy policy: https://skhahk.github.io/period-tracker-privacy-policy/

## Running it

This is the source as built in Muse (TypeScript space, React client + server
actions, Drizzle/SQLite). Install dependencies with Bun and run the typecheck
/ build scripts in `package.json`.

```
bun install
bun run typecheck
bun run build
```

## Store assets

- `assets/icon-512.png` — Play Store app icon (512 × 512)
- `assets/feature-graphic-1024x500.png` — Play Store feature graphic
- `screenshots/` — phone screenshots for the Play listing

## Screenshots

`screenshots/01-calendar.png` and `02-day-log.png` are preview mockups of the
calendar and day-log screens, made to match the app's design. Replace them
with real phone screenshots from the installed app before submitting the
Play listing.
