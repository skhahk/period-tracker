"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const app = require("../www/app.js");

// 1. Generic defaults, nothing pre-filled
let state = app.defaultState();
assert.deepStrictEqual(state.profiles.map(p => p.name), ["Me", "Daughter"]);
assert.strictEqual(state.logs.length, 0);

// 2. Log a period, persist to (mock) localStorage, reload
const store = new Map();
const storage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v) };
const me = state.profiles[0];
for (let i = 0; i < 5; i++)
  app.upsertLog(state, { profileId: me.id, date: app.addDays("2026-11-01", i), flow: "medium", symptoms: ["Cramps"], mood: "", painLevel: 3, medication: "", note: i === 0 ? "first day" : "" });
for (let i = 0; i < 4; i++)
  app.upsertLog(state, { profileId: me.id, date: app.addDays("2026-11-29", i), flow: "light", symptoms: [], mood: "Calm", painLevel: 0, medication: "", note: "" });
app.saveState(storage, state);
const reloaded = app.loadState(storage);
assert.strictEqual(reloaded.logs.length, 9, "logs persist in local storage");

// 3. Cycle math: 28-day cycle, next start 2026-12-27, fertile window present
const cycle = app.computeCycle(me, reloaded.logs.filter(l => l.profileId === me.id));
assert.deepStrictEqual(cycle.periodStarts, ["2026-11-01", "2026-11-29"]);
assert.strictEqual(cycle.avgCycle, 28);
assert.strictEqual(cycle.nextStart, "2026-12-27");
assert.strictEqual(cycle.ovulationDay, "2026-12-13");
assert.ok(cycle.fertileDays.has("2026-12-13") && cycle.predictedPeriodDays.has("2026-12-27"));

// 4. Spotting does not start a cycle; delete works
app.upsertLog(reloaded, { profileId: me.id, date: "2026-12-10", flow: "spotting", symptoms: [], mood: "", painLevel: 0, medication: "", note: "" });
assert.strictEqual(app.computeCycle(me, reloaded.logs).periodStarts.length, 2);
app.deleteLog(reloaded, me.id, "2026-12-10");
assert.strictEqual(reloaded.logs.length, 9);

// 5. No network calls anywhere in the web layer
for (const f of ["www/app.js", "www/index.html", "www/styles.css"]) {
  const src = fs.readFileSync(path.join(__dirname, "..", f), "utf8");
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|\/api\//.test(src), f + " must not make network calls");
  assert.ok(!/Haritha/.test(src), f + " must not contain personal names");
}
// Only external URL allowed: the privacy-policy link the user taps
const html = fs.readFileSync(path.join(__dirname, "..", "www/index.html"), "utf8");
assert.ok(html.includes("https://skhahk.github.io/period-tracker-privacy-policy/"));

console.log("ALL TESTS PASSED: defaults generic, 9 logs persisted+reloaded, avgCycle=28, next=2026-12-27, ovulation est=2026-12-13, spotting/delete ok, zero network-call APIs in www/");
