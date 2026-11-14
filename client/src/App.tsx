import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { api, type ApiResponse } from "./api";

type State = ApiResponse<typeof api, "getState">;
type Profile = State["profiles"][number];
type DayLog = State["logs"][number];
type Flow = DayLog["flow"];

const FLOW_OPTIONS: { value: Flow; label: string }[] = [
  { value: "none", label: "None" },
  { value: "spotting", label: "Spotting" },
  { value: "light", label: "Light" },
  { value: "medium", label: "Medium" },
  { value: "heavy", label: "Heavy" },
];

const SYMPTOM_OPTIONS = [
  "Cramps",
  "Back pain",
  "Headache",
  "Bloating",
  "Breast tenderness",
  "Fatigue",
  "Acne",
  "Nausea",
  "Mood swings",
  "Trouble sleeping",
  "Cravings",
  "Spotting",
];

const MOOD_OPTIONS = [
  "Calm",
  "Happy",
  "Sensitive",
  "Irritable",
  "Anxious",
  "Low",
  "Energetic",
  "Tired",
];

/* ---------- date helpers (all local-time, YYYY-MM-DD keys) ---------- */

function toKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseKey(key: string): Date {
  const [y = 2000, m = 1, d = 1] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDays(key: string, n: number): string {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

function diffDays(fromKey: string, toKeyStr: string): number {
  const ms = parseKey(toKeyStr).getTime() - parseKey(fromKey).getTime();
  return Math.round(ms / 86400000);
}

function todayKey(): string {
  return toKey(new Date());
}

function prettyDate(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function monthTitle(year: number, month: number): string {
  return new Date(year, month, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

/* ---------- cycle math ---------- */

type CycleData = {
  periodStarts: string[];
  cycleLengths: number[];
  periodLengths: number[];
  avgCycle: number;
  avgPeriod: number;
  lastStart: string | null;
  predictedStarts: string[];
  predictedPeriodDays: Set<string>;
  fertileDays: Set<string>;
  ovulationDay: string | null;
  nextStart: string | null;
};

function isPeriodDay(log: DayLog): boolean {
  return (
    log.flow === "light" || log.flow === "medium" || log.flow === "heavy"
  );
}

function computeCycle(profile: Profile, logs: DayLog[]): CycleData {
  const periodDays = logs
    .filter(isPeriodDay)
    .map((l) => l.date)
    .sort();
  const daySet = new Set(periodDays);

  const periodStarts: string[] = [];
  for (const d of periodDays) {
    if (!daySet.has(addDays(d, -1))) periodStarts.push(d);
  }

  const cycleLengths: number[] = [];
  for (let i = 1; i < periodStarts.length; i++) {
    const prev = periodStarts[i - 1];
    const cur = periodStarts[i];
    if (prev && cur) {
      const len = diffDays(prev, cur);
      if (len >= 15 && len <= 60) cycleLengths.push(len);
    }
  }

  const periodLengths: number[] = [];
  for (const s of periodStarts) {
    let len = 0;
    let d = s;
    while (daySet.has(d)) {
      len += 1;
      d = addDays(d, 1);
    }
    if (len > 0) periodLengths.push(len);
  }

  const avg = (xs: number[], fallback: number) =>
    xs.length
      ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length)
      : fallback;
  const avgCycle = avg(cycleLengths, profile.typicalCycleLength);
  const avgPeriod = avg(periodLengths, profile.typicalPeriodLength);

  const lastStart = periodStarts[periodStarts.length - 1] ?? null;

  const predictedStarts: string[] = [];
  const predictedPeriodDays = new Set<string>();
  if (lastStart) {
    for (let k = 1; k <= 8; k++) {
      const start = addDays(lastStart, avgCycle * k);
      predictedStarts.push(start);
      for (let i = 0; i < avgPeriod; i++) {
        predictedPeriodDays.add(addDays(start, i));
      }
    }
  }

  const nextStart = predictedStarts[0] ?? null;
  const ovulationDay = nextStart ? addDays(nextStart, -14) : null;
  const fertileDays = new Set<string>();
  if (ovulationDay) {
    for (let i = -5; i <= 1; i++) fertileDays.add(addDays(ovulationDay, i));
  }

  return {
    periodStarts,
    cycleLengths,
    periodLengths,
    avgCycle,
    avgPeriod,
    lastStart,
    predictedStarts,
    predictedPeriodDays,
    fertileDays,
    ovulationDay,
    nextStart,
  };
}

/* ---------- profile colours ---------- */

function profileColors(color: string) {
  if (color === "teal") {
    return {
      main: "var(--teal)",
      soft: "var(--teal-soft)",
      label: "teal",
    };
  }
  return {
    main: "var(--accent)",
    soft: "var(--accent-soft)",
    label: "rose",
  };
}

/* ---------- small components ---------- */

function Chip({
  label,
  selected,
  onToggle,
}: {
  label: string;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className="rounded-full border px-3 py-1.5 text-sm"
      style={{
        borderColor: selected ? "var(--accent)" : "var(--border)",
        backgroundColor: selected ? "var(--accent-soft)" : "var(--surface)",
        color: selected ? "var(--accent)" : "var(--text)",
        fontWeight: selected ? 600 : 400,
      }}
    >
      {label}
    </button>
  );
}

/* ---------- day editor ---------- */

function DayEditor({
  profile,
  date,
  existing,
  onClose,
}: {
  profile: Profile;
  date: string;
  existing: DayLog | undefined;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [flow, setFlow] = useState<Flow>(existing?.flow ?? "none");
  const [symptoms, setSymptoms] = useState<string[]>(existing?.symptoms ?? []);
  const [mood, setMood] = useState<string>(existing?.mood ?? "");
  const [pain, setPain] = useState<number>(existing?.painLevel ?? 0);
  const [medication, setMedication] = useState<string>(
    existing?.medication ?? "",
  );
  const [note, setNote] = useState<string>(existing?.note ?? "");
  const colors = profileColors(profile.color);

  const save = useMutation({
    mutationFn: async () =>
      await api.saveDayLog({
        profileId: profile.id,
        date,
        flow,
        symptoms,
        mood,
        painLevel: pain,
        medication: medication.trim(),
        note: note.trim(),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["state"] });
      onClose();
    },
  });

  const remove = useMutation({
    mutationFn: async () =>
      await api.deleteDayLog({ profileId: profile.id, date }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["state"] });
      onClose();
    },
  });

  const toggleSymptom = (s: string) =>
    setSymptoms((prev) =>
      prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s],
    );

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={`Log for ${prettyDate(date)}`}
    >
      <button
        type="button"
        aria-label="Close editor"
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
      />
      <div
        className="relative mb-8 flex max-h-[calc(100dvh-5rem)] w-full max-w-lg flex-col rounded-3xl sm:mb-0 sm:max-h-[92dvh]"
        style={{ backgroundColor: "var(--surface)" }}
      >
        <div className="mb-1 flex shrink-0 items-start justify-between gap-3 px-5 pt-5">
          <div>
            <p
              className="text-xs font-semibold tracking-wide uppercase"
              style={{ color: colors.main }}
            >
              {profile.name}
            </p>
            <h2
              className="text-xl"
              style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
            >
              {prettyDate(date)}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-full border px-3 py-1 text-sm"
            style={{ borderColor: "var(--border)", color: "var(--dim)" }}
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
        <p className="mt-4 mb-2 text-sm font-semibold">Flow</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Flow">
          {FLOW_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              aria-pressed={flow === o.value}
              onClick={() => setFlow(o.value)}
              className="rounded-full border px-3 py-1.5 text-sm"
              style={{
                borderColor:
                  flow === o.value ? colors.main : "var(--border)",
                backgroundColor:
                  flow === o.value ? colors.soft : "var(--surface)",
                color: flow === o.value ? colors.main : "var(--text)",
                fontWeight: flow === o.value ? 600 : 400,
              }}
            >
              {o.label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs" style={{ color: "var(--dim)" }}>
          Light, medium or heavy marks a period day. Spotting is tracked
          separately and doesn't start a new cycle.
        </p>

        <p className="mt-5 mb-2 text-sm font-semibold">Symptoms</p>
        <div className="flex flex-wrap gap-2">
          {SYMPTOM_OPTIONS.map((s) => (
            <Chip
              key={s}
              label={s}
              selected={symptoms.includes(s)}
              onToggle={() => toggleSymptom(s)}
            />
          ))}
        </div>

        <p className="mt-5 mb-2 text-sm font-semibold">Mood</p>
        <div className="flex flex-wrap gap-2">
          {MOOD_OPTIONS.map((m) => (
            <Chip
              key={m}
              label={m}
              selected={mood === m}
              onToggle={() => setMood(mood === m ? "" : m)}
            />
          ))}
        </div>

        <div className="mt-5">
          <label htmlFor="pain-level" className="text-sm font-semibold">
            Pain level: {pain}/10
          </label>
          <input
            id="pain-level"
            type="range"
            min={0}
            max={10}
            step={1}
            value={pain}
            onChange={(e) => setPain(Number(e.target.value))}
            className="mt-2 w-full"
            style={{ accentColor: "var(--accent)" }}
          />
        </div>

        <div className="mt-5">
          <label htmlFor="medication" className="text-sm font-semibold">
            Medication taken
          </label>
          <input
            id="medication"
            type="text"
            value={medication}
            onChange={(e) => setMedication(e.target.value)}
            placeholder="e.g. ibuprofen, 1 tablet"
            className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
            style={{
              borderColor: "var(--border)",
              backgroundColor: "var(--surface)",
              color: "var(--text)",
            }}
          />
        </div>

        <div className="mt-5">
          <label htmlFor="day-note" className="text-sm font-semibold">
            Notes
          </label>
          <textarea
            id="day-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder="Anything worth remembering about today…"
            className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
            style={{
              borderColor: "var(--border)",
              backgroundColor: "var(--surface)",
              color: "var(--text)",
            }}
          />
        </div>

        </div>

        <div
          className="shrink-0 border-t px-5 pt-4"
          style={{
            borderColor: "var(--border)",
            // Keep the Save row clear of the phone's system navigation
            // (back / home buttons and gesture bar) without leaving a
            // large empty gap below it. Two modest layers, because this
            // webview reports safe-area-inset-bottom as 0 even though
            // the system bar overlays the page: the sheet itself is
            // lifted 2rem off the bottom of the screen (see the panel's
            // mb-* class), and this footer adds 16px more below the
            // buttons, plus the safe-area inset when one is reported.
            // Total clearance below the button: ~48px plus any inset.
            paddingBottom:
              "calc(1rem + env(safe-area-inset-bottom, 0px))",
          }}
        >
        {(save.isError || remove.isError) && (
          <p className="mb-3 text-sm" style={{ color: "var(--accent)" }}>
            That didn't save — check your connection and try again.
          </p>
        )}

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => save.mutate()}
            disabled={save.isPending}
            className="flex-1 rounded-full px-4 py-3.5 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: colors.main, minHeight: 48 }}
          >
            {save.isPending ? "Saving…" : "Save day"}
          </button>
          {existing && (
            <button
              type="button"
              onClick={() => remove.mutate()}
              disabled={remove.isPending}
              className="rounded-full border px-4 py-3.5 text-sm disabled:opacity-60"
              style={{
                borderColor: "var(--border)",
                color: "var(--dim)",
                minHeight: 48,
              }}
            >
              Clear entry
            </button>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- status / countdown card ---------- */

function StatusCard({
  profile,
  cycle,
  onLogToday,
}: {
  profile: Profile;
  cycle: CycleData;
  onLogToday: () => void;
}) {
  const colors = profileColors(profile.color);
  const today = todayKey();

  let headline: string;
  let bigNumber: string | null = null;
  let sub: string;
  let progress = 0;

  if (!cycle.lastStart) {
    headline = "No periods logged yet";
    sub = `Log the first day of a period and predictions will appear here, based on a typical ${profile.typicalCycleLength}-day cycle until your own pattern builds up.`;
  } else {
    const elapsed = diffDays(cycle.lastStart, today);
    progress = Math.min(1, Math.max(0, elapsed / cycle.avgCycle));

    if (cycle.nextStart) {
      const until = diffDays(today, cycle.nextStart);
      if (until > 1) {
        headline = "Next period in";
        bigNumber = String(until);
        sub = `Expected ${prettyDate(cycle.nextStart)} · cycle day ${elapsed + 1} of about ${cycle.avgCycle}`;
      } else if (until === 1) {
        headline = "Next period";
        bigNumber = "1";
        sub = `Expected tomorrow, ${prettyDate(cycle.nextStart)}`;
      } else if (until === 0) {
        headline = "Period expected";
        bigNumber = "Today";
        sub = "If it has started, tap below to log it.";
      } else {
        headline = "Period is";
        bigNumber = `${-until} ${-until === 1 ? "day" : "days"} late`;
        sub = `It was expected ${prettyDate(cycle.nextStart)}. Cycles vary — log it when it starts.`;
      }
    } else {
      headline = "Cycle in progress";
      sub = `Last period started ${prettyDate(cycle.lastStart)}.`;
    }
  }

  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  return (
    <section
      className="rounded-3xl border p-5"
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--border)",
      }}
      aria-label={`Cycle status for ${profile.name}`}
    >
      <div className="flex items-center gap-5">
        <div className="relative h-32 w-32 shrink-0">
          <svg viewBox="0 0 120 120" className="h-32 w-32 -rotate-90">
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="var(--border)"
              strokeWidth="9"
            />
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke={colors.main}
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - progress)}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center px-2 text-center">
            {bigNumber ? (
              <>
                <span
                  className="leading-none"
                  style={{
                    fontFamily: "Georgia, 'Times New Roman', serif",
                    fontSize: bigNumber.length > 3 ? 20 : 40,
                    color: colors.main,
                  }}
                >
                  {bigNumber}
                </span>
                <span className="mt-1 text-xs" style={{ color: "var(--dim)" }}>
                  {headline}
                </span>
              </>
            ) : (
              <span
                className="px-2 text-center text-sm leading-snug"
                style={{ color: colors.main }}
              >
                {headline}
              </span>
            )}
          </div>
        </div>
        <div className="min-w-0">
          <h2
            className="text-lg"
            style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
          >
            {profile.name}'s cycle
          </h2>
          <p className="mt-1 text-sm leading-relaxed" style={{ color: "var(--dim)" }}>
            {sub}
          </p>
          {cycle.lastStart && (
            <p className="mt-2 text-sm">
              Last period: {prettyDate(cycle.lastStart)}
              <br />
              Average cycle: {cycle.avgCycle} days · period:{" "}
              {cycle.avgPeriod} {cycle.avgPeriod === 1 ? "day" : "days"}
            </p>
          )}
          <button
            type="button"
            onClick={onLogToday}
            className="mt-3 rounded-full px-4 py-2 text-sm font-semibold text-white"
            style={{ backgroundColor: colors.main }}
          >
            Log today
          </button>
        </div>
      </div>
    </section>
  );
}

/* ---------- calendar ---------- */

function CalendarView({
  profile,
  allProfiles,
  logsByProfile,
  cycle,
  otherCycles,
  onSelectDay,
}: {
  profile: Profile;
  allProfiles: Profile[];
  logsByProfile: Map<number, Map<string, DayLog>>;
  cycle: CycleData;
  otherCycles: Map<number, CycleData>;
  onSelectDay: (date: string) => void;
}) {
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const today = todayKey();
  const colors = profileColors(profile.color);
  const myLogs = logsByProfile.get(profile.id) ?? new Map<string, DayLog>();
  const others = allProfiles.filter((p) => p.id !== profile.id);

  const firstOfMonth = new Date(viewYear, viewMonth, 1);
  const startOffset = firstOfMonth.getDay(); // Sunday-first
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells: (string | null)[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(toKey(new Date(viewYear, viewMonth, d)));
  }
  while (cells.length % 7 !== 0) cells.push(null);

  const moveMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const cellInfo = (key: string) => {
    const log = myLogs.get(key);
    const isLoggedPeriod = log ? isPeriodDay(log) : false;
    const isSpotting = log?.flow === "spotting";
    const isPredicted = !isLoggedPeriod && cycle.predictedPeriodDays.has(key);
    const isFertile = cycle.fertileDays.has(key) && !isLoggedPeriod;
    const isOvulation = cycle.ovulationDay === key;
    const hasNote = Boolean(
      log && (log.note || log.symptoms.length > 0 || log.mood || log.painLevel > 0 || log.medication),
    );
    const otherMarks = others.map((p) => {
      const otherLogs = logsByProfile.get(p.id);
      const otherLog = otherLogs?.get(key);
      const otherCycle = otherCycles.get(p.id);
      const period =
        (otherLog ? isPeriodDay(otherLog) : false) ||
        (otherCycle ? otherCycle.predictedPeriodDays.has(key) : false);
      return { profile: p, period };
    });
    return { log, isLoggedPeriod, isSpotting, isPredicted, isFertile, isOvulation, hasNote, otherMarks };
  };

  return (
    <section aria-label="Calendar">
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => moveMonth(-1)}
          className="rounded-full border px-4 py-2 text-sm"
          style={{ borderColor: "var(--border)" }}
        >
          ← Prev
        </button>
        <h2
          className="text-lg"
          style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
        >
          {monthTitle(viewYear, viewMonth)}
        </h2>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => moveMonth(1)}
          className="rounded-full border px-4 py-2 text-sm"
          style={{ borderColor: "var(--border)" }}
        >
          Next →
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs" aria-hidden="true">
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
          <div key={d} className="py-1 font-semibold" style={{ color: "var(--dim)" }}>
            {d}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {cells.map((key, i) => {
          if (!key) return <div key={`blank-${i}`} />;
          const info = cellInfo(key);
          const dayNum = parseKey(key).getDate();
          const isToday = key === today;
          let bg = "transparent";
          let fg: string = "var(--text)";
          let border = "transparent";
          if (info.isLoggedPeriod) {
            bg = colors.main;
            fg = "#ffffff";
          } else if (info.isPredicted) {
            bg = colors.soft;
            fg = colors.main;
            border = colors.main;
          } else if (info.isSpotting) {
            border = colors.main;
            fg = colors.main;
          } else if (info.isOvulation) {
            bg = "var(--sage)";
            fg = "#ffffff";
          } else if (info.isFertile) {
            bg = "color-mix(in srgb, var(--sage) 22%, transparent)";
          }
          return (
            <button
              key={key}
              type="button"
              aria-label={`${prettyDate(key)}${info.isLoggedPeriod ? ", period day" : ""}${info.isPredicted ? ", predicted period" : ""}${info.isOvulation ? ", predicted ovulation" : ""}`}
              onClick={() => onSelectDay(key)}
              className="relative flex aspect-square flex-col items-center justify-center rounded-xl text-sm"
              style={{
                backgroundColor: bg,
                color: fg,
                border: `1.5px ${info.isPredicted ? "dashed" : "solid"} ${border}`,
                outline: isToday ? "2px solid var(--text)" : undefined,
                outlineOffset: isToday ? 1 : undefined,
                fontWeight: isToday || info.isLoggedPeriod ? 700 : 400,
              }}
            >
              <span>{dayNum}</span>
              <span className="absolute bottom-1 flex items-center gap-0.5">
                {info.hasNote && (
                  <span
                    className="block h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: info.isLoggedPeriod ? "#fff" : "var(--dim)" }}
                  />
                )}
                {info.otherMarks.map(
                  (m) =>
                    m.period && (
                      <span
                        key={m.profile.id}
                        className="block h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: profileColors(m.profile.color).main }}
                      />
                    ),
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs" style={{ color: "var(--dim)" }}>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded" style={{ backgroundColor: colors.main }} />
          {profile.name} — period
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className="inline-block h-3 w-3 rounded border border-dashed"
            style={{ backgroundColor: colors.soft, borderColor: colors.main }}
          />
          Predicted period
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded" style={{ backgroundColor: "var(--sage)" }} />
          Fertile window / ovulation
        </span>
        {others.map((p) => (
          <span key={p.id} className="flex items-center gap-1.5">
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ backgroundColor: profileColors(p.color).main }}
            />
            {p.name} — dot marks her period days
          </span>
        ))}
        <span>Tap any day to log or edit it.</span>
      </div>
    </section>
  );
}

/* ---------- insights ---------- */

function InsightsView({
  profile,
  logs,
  cycle,
}: {
  profile: Profile;
  logs: DayLog[];
  cycle: CycleData;
}) {
  const colors = profileColors(profile.color);
  const symptomCounts = new Map<string, number>();
  for (const l of logs) {
    for (const s of l.symptoms) {
      symptomCounts.set(s, (symptomCounts.get(s) ?? 0) + 1);
    }
  }
  const topSymptoms = [...symptomCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const notedLogs = logs
    .filter((l) => l.note)
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 8);

  const cycleRows = cycle.periodStarts
    .map((start, i) => {
      const next = cycle.periodStarts[i + 1];
      return {
        start,
        periodLength: cycle.periodLengths[i] ?? null,
        cycleLength: next ? diffDays(start, next) : null,
      };
    })
    .slice()
    .reverse();

  const stat = (label: string, value: string) => (
    <div
      className="rounded-2xl border p-4"
      style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
    >
      <p className="text-xs" style={{ color: "var(--dim)" }}>
        {label}
      </p>
      <p
        className="mt-1 text-2xl"
        style={{ fontFamily: "Georgia, 'Times New Roman', serif", color: colors.main }}
      >
        {value}
      </p>
    </div>
  );

  return (
    <section aria-label={`History and patterns for ${profile.name}`}>
      <h2
        className="mb-3 text-lg"
        style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
      >
        {profile.name} — history &amp; patterns
      </h2>

      {cycle.periodStarts.length === 0 ? (
        <p className="text-sm leading-relaxed" style={{ color: "var(--dim)" }}>
          Nothing logged yet. Once you mark period days on the calendar,
          this page will show cycle history, averages, most common symptoms,
          and your notes.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            {stat("Average cycle", `${cycle.avgCycle} days`)}
            {stat(
              "Average period",
              `${cycle.avgPeriod} ${cycle.avgPeriod === 1 ? "day" : "days"}`,
            )}
            {stat("Periods recorded", String(cycle.periodStarts.length))}
            {stat("Days logged", String(logs.length))}
          </div>

          {topSymptoms.length > 0 && (
            <div
              className="mt-4 rounded-2xl border p-4"
              style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
            >
              <p className="text-sm font-semibold">Most logged symptoms</p>
              <ul className="mt-2 space-y-1 text-sm" style={{ color: "var(--dim)" }}>
                {topSymptoms.map(([s, n]) => (
                  <li key={s} className="flex justify-between">
                    <span>{s}</span>
                    <span>{n}×</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div
            className="mt-4 rounded-2xl border p-4"
            style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
          >
            <p className="text-sm font-semibold">Past cycles</p>
            <ul className="mt-2 divide-y" style={{ borderColor: "var(--border)" }}>
              {cycleRows.map((r) => (
                <li key={r.start} className="flex items-baseline justify-between py-2 text-sm">
                  <span>{prettyDate(r.start)}</span>
                  <span style={{ color: "var(--dim)" }}>
                    {r.periodLength ? `${r.periodLength}-day period` : ""}
                    {r.cycleLength ? ` · ${r.cycleLength}-day cycle` : " · most recent"}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {notedLogs.length > 0 && (
            <div
              className="mt-4 rounded-2xl border p-4"
              style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
            >
              <p className="text-sm font-semibold">Recent notes</p>
              <ul className="mt-2 space-y-3">
                {notedLogs.map((l) => (
                  <li key={l.id} className="text-sm">
                    <p className="font-medium">{prettyDate(l.date)}</p>
                    <p style={{ color: "var(--dim)" }}>{l.note}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/* ---------- profile settings ---------- */

function ProfileSettings({ profile }: { profile: Profile }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(profile.name);
  const [cycleLen, setCycleLen] = useState(String(profile.typicalCycleLength));
  const [periodLen, setPeriodLen] = useState(String(profile.typicalPeriodLength));
  const [saved, setSaved] = useState(false);
  const colors = profileColors(profile.color);

  const update = useMutation({
    mutationFn: async () =>
      await api.updateProfile({
        id: profile.id,
        name: name.trim() || profile.name,
        typicalCycleLength: Math.min(60, Math.max(15, Number(cycleLen) || 28)),
        typicalPeriodLength: Math.min(14, Math.max(1, Number(periodLen) || 5)),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["state"] });
      setSaved(true);
    },
  });

  const fieldStyle = {
    borderColor: "var(--border)",
    backgroundColor: "var(--surface)",
    color: "var(--text)",
  } as const;

  return (
    <div
      className="rounded-2xl border p-4"
      style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
    >
      <p className="flex items-center gap-2 text-sm font-semibold">
        <span
          className="inline-block h-3 w-3 rounded-full"
          style={{ backgroundColor: colors.main }}
        />
        Profile
      </p>
      <div className="mt-3 space-y-3">
        <div>
          <label htmlFor={`name-${profile.id}`} className="text-sm">
            Name
          </label>
          <input
            id={`name-${profile.id}`}
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setSaved(false);
            }}
            className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
            style={fieldStyle}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor={`cycle-${profile.id}`} className="text-sm">
              Usual cycle length (days)
            </label>
            <input
              id={`cycle-${profile.id}`}
              type="number"
              min={15}
              max={60}
              value={cycleLen}
              onChange={(e) => {
                setCycleLen(e.target.value);
                setSaved(false);
              }}
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              style={fieldStyle}
            />
          </div>
          <div>
            <label htmlFor={`period-${profile.id}`} className="text-sm">
              Usual period length (days)
            </label>
            <input
              id={`period-${profile.id}`}
              type="number"
              min={1}
              max={14}
              value={periodLen}
              onChange={(e) => {
                setPeriodLen(e.target.value);
                setSaved(false);
              }}
              className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
              style={fieldStyle}
            />
          </div>
        </div>
        <p className="text-xs" style={{ color: "var(--dim)" }}>
          These are only starting points for predictions — once a couple of
          cycles are logged, the averages from the actual logs take over.
        </p>
        <button
          type="button"
          onClick={() => update.mutate()}
          disabled={update.isPending || !name.trim()}
          className="rounded-full px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          style={{ backgroundColor: colors.main }}
        >
          {update.isPending ? "Saving…" : saved ? "Saved" : "Save profile"}
        </button>
        {update.isError && (
          <p className="text-sm" style={{ color: "var(--accent)" }}>
            That didn't save — please try again.
          </p>
        )}
      </div>
    </div>
  );
}

/* ---------- main app ---------- */

type Tab = "calendar" | "patterns" | "profiles";

export function App() {
  const state = useQuery({
    queryKey: ["state"],
    queryFn: () => api.getState({}),
  });
  const [selectedProfileId, setSelectedProfileId] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("calendar");
  const [editingDate, setEditingDate] = useState<string | null>(null);

  const profiles = state.data?.profiles ?? [];
  const allLogs = state.data?.logs ?? [];

  const selectedProfile =
    profiles.find((p) => p.id === selectedProfileId) ?? profiles[0];

  const logsByProfile = useMemo(() => {
    const map = new Map<number, Map<string, DayLog>>();
    for (const l of allLogs) {
      let inner = map.get(l.profileId);
      if (!inner) {
        inner = new Map<string, DayLog>();
        map.set(l.profileId, inner);
      }
      inner.set(l.date, l);
    }
    return map;
  }, [allLogs]);

  const cyclesByProfile = useMemo(() => {
    const map = new Map<number, CycleData>();
    for (const p of profiles) {
      map.set(
        p.id,
        computeCycle(
          p,
          allLogs.filter((l) => l.profileId === p.id),
        ),
      );
    }
    return map;
  }, [profiles, allLogs]);

  if (state.isPending) {
    return (
      <div className="min-h-screen" style={{ backgroundColor: "var(--bg)" }}>
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <main className="mx-auto max-w-2xl px-4 py-16 text-center">
          <p style={{ color: "var(--dim)" }}>Loading your tracker…</p>
        </main>
      </div>
    );
  }

  if (state.isError || !selectedProfile) {
    return (
      <div className="min-h-screen" style={{ backgroundColor: "var(--bg)" }}>
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <main className="mx-auto max-w-2xl px-4 py-16 text-center">
          <p className="text-lg" style={{ fontFamily: "Georgia, serif" }}>
            The tracker couldn't load
          </p>
          <p className="mt-2 text-sm" style={{ color: "var(--dim)" }}>
            Your saved data is still stored — this is usually a brief hiccup.
          </p>
          <button
            type="button"
            onClick={() => void state.refetch()}
            className="mt-4 rounded-full px-5 py-2.5 text-sm font-semibold text-white"
            style={{ backgroundColor: "var(--accent)" }}
          >
            Try again
          </button>
        </main>
      </div>
    );
  }

  const selectedCycle =
    cyclesByProfile.get(selectedProfile.id) ??
    computeCycle(selectedProfile, []);
  const selectedLogs = allLogs.filter((l) => l.profileId === selectedProfile.id);
  const editingLog = editingDate
    ? logsByProfile.get(selectedProfile.id)?.get(editingDate)
    : undefined;

  const navButton = (value: Tab, label: string) => (
    <button
      key={value}
      type="button"
      aria-pressed={tab === value}
      onClick={() => setTab(value)}
      className="flex-1 rounded-full px-3 py-2.5 text-sm"
      style={{
        backgroundColor: tab === value ? "var(--accent-soft)" : "transparent",
        color: tab === value ? "var(--accent)" : "var(--dim)",
        fontWeight: tab === value ? 700 : 400,
      }}
    >
      {label}
    </button>
  );

  return (
    <div className="min-h-screen" style={{ backgroundColor: "var(--bg)", color: "var(--text)" }}>
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto w-full max-w-2xl px-4 pt-4 pb-28">
        {/* Profile switcher */}
        <div
          className="mb-4 grid grid-cols-2 gap-2"
          role="group"
          aria-label="Choose whose tracker to view"
        >
          {profiles.map((p) => {
            const c = profileColors(p.color);
            const active = p.id === selectedProfile.id;
            const cyc = cyclesByProfile.get(p.id);
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedProfileId(p.id)}
                className="rounded-2xl border p-3 text-left"
                style={{
                  borderColor: active ? c.main : "var(--border)",
                  backgroundColor: active ? c.soft : "var(--surface)",
                  borderWidth: active ? 2 : 1,
                }}
              >
                <span className="flex items-center gap-2 font-semibold">
                  <span
                    className="inline-block h-3 w-3 rounded-full"
                    style={{ backgroundColor: c.main }}
                  />
                  {p.name}
                </span>
                <span className="mt-1 block text-xs" style={{ color: "var(--dim)" }}>
                  {cyc?.nextStart
                    ? `Next period ${prettyDate(cyc.nextStart)}`
                    : cyc?.lastStart
                      ? `Last period ${prettyDate(cyc.lastStart)}`
                      : "No periods logged yet"}
                </span>
              </button>
            );
          })}
        </div>

        {tab === "calendar" && (
          <div className="space-y-6">
            <StatusCard
              profile={selectedProfile}
              cycle={selectedCycle}
              onLogToday={() => setEditingDate(todayKey())}
            />
            <CalendarView
              profile={selectedProfile}
              allProfiles={profiles}
              logsByProfile={logsByProfile}
              cycle={selectedCycle}
              otherCycles={cyclesByProfile}
              onSelectDay={(d) => setEditingDate(d)}
            />
          </div>
        )}

        {tab === "patterns" && (
          <InsightsView
            profile={selectedProfile}
            logs={selectedLogs}
            cycle={selectedCycle}
          />
        )}

        {tab === "profiles" && (
          <section aria-label="Profiles and settings" className="space-y-4">
            <h2
              className="text-lg"
              style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
            >
              Profiles &amp; settings
            </h2>
            {profiles.map((p) => (
              <ProfileSettings key={p.id} profile={p} />
            ))}
            <p className="text-xs leading-relaxed" style={{ color: "var(--dim)" }}>
              Predictions are estimates based on the cycles logged here —
              useful for planning, not a medical guarantee. If either of you
              has very irregular cycles, severe pain, or bleeding that soaks
              through protection quickly, it's worth checking in with a
              doctor.
            </p>
          </section>
        )}
      </main>

      {/* Bottom navigation */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t pb-safe"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border)",
        }}
      >
        <div className="mx-auto flex max-w-2xl gap-1 px-3 py-2">
          {navButton("calendar", "Calendar")}
          {navButton("patterns", "History & patterns")}
          {navButton("profiles", "Profiles & settings")}
        </div>
      </nav>

      {editingDate && (
        <DayEditor
          key={`${selectedProfile.id}-${editingDate}`}
          profile={selectedProfile}
          date={editingDate}
          existing={editingLog}
          onClose={() => setEditingDate(null)}
        />
      )}
    </div>
  );
}
