import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { and, asc, eq } from "drizzle-orm";
import * as schema from "./schema";

const profileSchema = z.object({
  id: z.number(),
  name: z.string(),
  color: z.string(),
  typicalCycleLength: z.number(),
  typicalPeriodLength: z.number(),
});

const dayLogSchema = z.object({
  id: z.number(),
  profileId: z.number(),
  date: z.string(),
  flow: z.enum(["none", "spotting", "light", "medium", "heavy"]),
  symptoms: z.array(z.string()),
  mood: z.string(),
  painLevel: z.number(),
  medication: z.string(),
  note: z.string(),
});

const stateResponse = z.object({
  profiles: z.array(profileSchema),
  logs: z.array(dayLogSchema),
});

type StateResponse = z.infer<typeof stateResponse>;

function parseSymptoms(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((s): s is string => typeof s === "string");
    }
  } catch {
    // fall through to empty
  }
  return [];
}

export const Actions = {
  getState: defineAction({
    description:
      "Returns all profiles and all logged period days for the tracker.",
    request: z.object({}),
    response: stateResponse,
    async handler(ctx): Promise<StateResponse> {
      const db = ctx.db<typeof schema>();
      let profileRows = await db
        .select()
        .from(schema.profiles)
        .orderBy(asc(schema.profiles.sortOrder), asc(schema.profiles.id));

      if (profileRows.length === 0) {
        // First run: create two renameable profiles — the user
        // and their daughter. No cycle history is seeded; logs start empty.
        await db.insert(schema.profiles).values([
          { name: "Me", color: "rose", sortOrder: 0 },
          { name: "Daughter", color: "teal", sortOrder: 1 },
        ]);
        profileRows = await db
          .select()
          .from(schema.profiles)
          .orderBy(asc(schema.profiles.sortOrder), asc(schema.profiles.id));
      }

      const logRows = await db
        .select()
        .from(schema.dayLogs)
        .orderBy(asc(schema.dayLogs.date));

      return {
        profiles: profileRows.map((p) => ({
          id: p.id,
          name: p.name,
          color: p.color,
          typicalCycleLength: p.typicalCycleLength,
          typicalPeriodLength: p.typicalPeriodLength,
        })),
        logs: logRows.map((l) => ({
          id: l.id,
          profileId: l.profileId,
          date: l.date,
          flow: l.flow,
          symptoms: parseSymptoms(l.symptoms),
          mood: l.mood,
          painLevel: l.painLevel,
          medication: l.medication,
          note: l.note,
        })),
      };
    },
  }),

  saveDayLog: defineAction({
    description:
      "Saves (creates or updates) the log entry for one profile on one date.",
    request: z.object({
      profileId: z.number().int().positive(),
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
      flow: z.enum(["none", "spotting", "light", "medium", "heavy"]),
      symptoms: z.array(z.string().max(60)).max(30),
      mood: z.string().max(40),
      painLevel: z.number().int().min(0).max(10),
      medication: z.string().max(200),
      note: z.string().max(2000),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select({ id: schema.dayLogs.id })
        .from(schema.dayLogs)
        .where(
          and(
            eq(schema.dayLogs.profileId, args.profileId),
            eq(schema.dayLogs.date, args.date),
          ),
        )
        .limit(1);
      const values = {
        profileId: args.profileId,
        date: args.date,
        flow: args.flow,
        symptoms: JSON.stringify(args.symptoms),
        mood: args.mood,
        painLevel: args.painLevel,
        medication: args.medication,
        note: args.note,
      };
      const first = existing[0];
      if (first) {
        await db
          .update(schema.dayLogs)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(schema.dayLogs.id, first.id));
      } else {
        await db.insert(schema.dayLogs).values(values);
      }
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  deleteDayLog: defineAction({
    description: "Deletes the log entry for one profile on one date.",
    request: z.object({
      profileId: z.number().int().positive(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.dayLogs)
        .where(
          and(
            eq(schema.dayLogs.profileId, args.profileId),
            eq(schema.dayLogs.date, args.date),
          ),
        );
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),

  updateProfile: defineAction({
    description:
      "Renames a profile and updates its typical cycle and period lengths.",
    request: z.object({
      id: z.number().int().positive(),
      name: z.string().min(1).max(60),
      typicalCycleLength: z.number().int().min(15).max(60),
      typicalPeriodLength: z.number().int().min(1).max(14),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.profiles)
        .set({
          name: args.name.trim(),
          typicalCycleLength: args.typicalCycleLength,
          typicalPeriodLength: args.typicalPeriodLength,
        })
        .where(eq(schema.profiles.id, args.id));
      ctx.invalidateQueries();
      return { ok: true as const };
    },
  }),
} satisfies ActionsModule;
