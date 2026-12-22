import { assert, assertEquals } from "jsr:@std/assert@1";
import { dailyGoal } from "../../supabase/functions/_shared/goals.ts";
import { sample } from "./helpers.ts";

Deno.test("goals respect the family day, limits, stale sync, weekly and daily completion", () => {
  const now = Date.UTC(2026, 11, 17, 2, 30) / 1000;
  const base = {
    now, game: "acorn-math", tz: "America/Toronto", manifest: sample("manifest.json"),
    synced: now, snapshot: { saved_at: now, save: { difficulty: 1, marks: {} } },
    fields: {}, lines: [], truncated: false,
  };
  assert(dailyGoal(base).goal.includes("Lava Caves"));
  assertEquals(dailyGoal({ ...base, snapshot: null, synced: null }).status, "practice");
  assertEquals(dailyGoal({ ...base, synced: now - 3 * 86400 }).status, "practice");
  assertEquals(dailyGoal({ ...base, snapshot: { ...base.snapshot, saved_at: now - 4 * 86400 } }).status, "practice");
  assertEquals(dailyGoal({ ...base, tz: null }).status, "check");
  assertEquals(dailyGoal({ ...base, fields: { bedtime: { value: "21:00" } } }).status, "rest");
  const fields = { daily_minutes: { value: 1 } };
  assertEquals(dailyGoal({ ...base, fields }).status, "practice");
  const lines = [0, 1, 2].map(d => ({ kind: "answer", t: now - d * 86400, skill: "user supplied text", right: false }));
  const rest = dailyGoal({ ...base, fields, lines });
  assertEquals(rest.status, "rest");
  assert(rest.weekly.startsWith("Three practice days completed"));
  assert(dailyGoal({ ...base, snapshot: null, lines: lines.slice(0, 1) }).goal.includes("2 warm-up"));
  const locked = { ...base.snapshot, save: { difficulty: 2, marks: { lava_caves: [1] } } };
  assertEquals(dailyGoal({ ...base, snapshot: locked }).status, "practice");
  const selected = { ...locked, save: { ...locked.save, grown_up_level: 2 } };
  assert(dailyGoal({ ...base, snapshot: selected }).goal.includes("Otherwise practise in Lava Caves at Level 1"));
  assert(!JSON.stringify(dailyGoal({ ...base, lines })).includes("user supplied"));
  assertEquals(dailyGoal({ ...base, lines: [{ kind: "event", event: "level_cleared", t: now - 10800 }] }).status, "complete");
  assertEquals(dailyGoal({ ...base, game: "acorn-phonics" }).status, "practice");
});
