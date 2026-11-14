DROP TABLE IF EXISTS entries;
--> statement-breakpoint
CREATE TABLE profiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT 'rose',
  typical_cycle_length INTEGER NOT NULL DEFAULT 28,
  typical_period_length INTEGER NOT NULL DEFAULT 5,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE day_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  profile_id INTEGER NOT NULL REFERENCES profiles(id),
  date TEXT NOT NULL,
  flow TEXT NOT NULL DEFAULT 'none',
  symptoms TEXT NOT NULL DEFAULT '[]',
  mood TEXT NOT NULL DEFAULT '',
  pain_level INTEGER NOT NULL DEFAULT 0,
  medication TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX day_logs_profile_date ON day_logs (profile_id, date);
