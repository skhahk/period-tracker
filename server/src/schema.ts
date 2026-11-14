import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const profiles = sqliteTable("profiles", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  color: text("color").notNull().default("rose"),
  typicalCycleLength: integer("typical_cycle_length").notNull().default(28),
  typicalPeriodLength: integer("typical_period_length").notNull().default(5),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const dayLogs = sqliteTable("day_logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  profileId: integer("profile_id")
    .notNull()
    .references(() => profiles.id),
  date: text("date").notNull(), // YYYY-MM-DD
  flow: text("flow", {
    enum: ["none", "spotting", "light", "medium", "heavy"],
  })
    .notNull()
    .default("none"),
  symptoms: text("symptoms").notNull().default("[]"), // JSON array of strings
  mood: text("mood").notNull().default(""),
  painLevel: integer("pain_level").notNull().default(0), // 0-10
  medication: text("medication").notNull().default(""),
  note: text("note").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
