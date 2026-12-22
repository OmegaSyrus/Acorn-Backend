import { SKILL_LABELS } from "./contract.ts";
import { safeTz, sessions } from "./report.ts";

type Row = Record<string, any>;
const DAY = 86400;

// Game-specific rules live here. Do not infer a curriculum from a title or
// pass through profile names, free text, questions or answers to an agent.
const mathWorlds = [
  ["lava_caves", "Lava Caves"], ["crystal_mines", "Crystal Mines"], ["bog", "The Bog"],
  ["mushroom_forest", "Mushroom Forest"], ["space", "Space"],
];

export function gameTitle(game: string, title?: string) {
  return game === "acorn-math" ? "Acorn Math: Arithmetic" : title || game;
}

function nextMathWorld(save: Row, levels: Row[]) {
  const n = save.difficulty;
  if (!Number.isInteger(n) || n < 1 || n > 6 || !save.marks) return null;
  const done = (world: string, level: number) => {
    const entry = levels.find((x) => x.world === world && x.num === level);
    const ids = save.marks[world];
    return entry && Array.isArray(ids) && ids.includes(entry.id);
  };
  // Mirror AreaFlow.level_open, using only the most recent saved tablet.
  const selected = Number.isInteger(save.grown_up_level) && save.grown_up_level >= n && save.grown_up_level <= 6;
  if (n > 1 && !selected && mathWorlds.filter(([w]) => done(w, n - 1)).length < 2) return null;
  for (const [world, label] of mathWorlds) {
    if (!levels.some((x) => x.world === world && x.num === n)) return null;
    if (!done(world, n)) return label + " at Level " + n;
  }
  return null;
}

export function dailyGoal(input: {
  game: string; now: number; tz: string | null; snapshot: Row | null; synced: number | null;
  fields: Row; lines: Row[]; manifest: Row | null; truncated: boolean;
}) {
  const { now, game, fields, snapshot, synced, manifest } = input;
  const timeZone = safeTz(input.tz);
  const local = new Intl.DateTimeFormat("sv-SE", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const stamp = local.format(now * 1000);
  const today = stamp.slice(0, 10);
  const clock = stamp.slice(-5);
  const date = new Date(today + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  const monday = date.toISOString().slice(0, 10);
  const lines = input.lines.filter((l) => Number.isInteger(l.t) && l.t >= now - 7 * DAY && l.t <= now);
  const days = new Set<string>();
  const todayLines = lines.filter((l) => {
    const day = local.format(l.t * 1000).slice(0, 10);
    if (l.kind === "answer" && day >= monday) days.add(day);
    return day === today;
  });
  const weekly = days.size >= 3 ? "Three practice days completed this week." : days.size + " of 3 practice days completed this week.";
  const make = (status: string, goal: string, reason: string) => ({
    product: gameTitle(game, manifest?.title), status, goal, reason, weekly, last_save_sync: synced,
  });
  if (!input.tz || timeZone !== input.tz) {
    return make("check", "Check the family time zone before playing.", "Today's play window is unknown.");
  }
  if (todayLines.some((l) => l.kind === "event" && l.event === "level_cleared")) {
    return make("complete", "Today's goal is complete.", "A level was cleared today.");
  }
  const bed = fields.bedtime?.value;
  const cap = fields.daily_minutes?.value ?? 0;
  const minutes = sessions(todayLines).reduce((n, session) => n + session.minutes, 0);
  if (bed && (bed >= "05:00" ? clock >= bed || clock < "05:00" : clock >= bed && clock < "05:00")) {
    return make("rest", "Leave practice for the next play window.", "It is bedtime in the family time zone.");
  }
  if (cap > 0 && (minutes >= cap || input.truncated)) {
    return make("rest", "Check the tablet before any more play.", "Today's play allowance may be used up.");
  }
  const saved = snapshot?.saved_at;
  const fresh = synced != null && synced <= now && synced >= now - 2 * DAY &&
    Number.isInteger(saved) && saved <= now && saved >= now - 2 * DAY;
  const next = fresh && game === "acorn-math" && snapshot?.save && !cap && !input.truncated &&
    !lines.some((l) => l.event === "level_cleared" && l.t > saved)
    ? nextMathWorld(snapshot.save, manifest?.levels ?? []) : null;
  const misses = new Map<string, number>();
  for (const l of lines) {
    if (game === "acorn-math" && l.kind === "answer" && l.right === false && typeof l.skill === "string" && Object.hasOwn(SKILL_LABELS, l.skill)) {
      misses.set(l.skill, (misses.get(l.skill) ?? 0) + 1);
    }
  }
  const focus = [...misses].sort((a, b) => b[1] - a[1])[0]?.[0];
  const why = focus ? "Recent mistakes suggest a review of this skill — " + SKILL_LABELS[focus] + "." : "";
  // Save progression is not evidence of a Play purchase. Only the game
  // can confirm the availability of anything beyond the free first level.
  if (next) {
    const free = next === "Lava Caves at Level 1";
    const goal = free ? "Aim to clear " + next + "." :
      "If the game offers " + next + ", aim to clear it. Otherwise practise in Lava Caves at Level 1.";
    return make("clear", goal, why || "This is the first unfinished world on the last saved level.");
  }
  const remaining = 3 - todayLines.filter((l) => l.kind === "answer").length;
  if (remaining <= 0) {
    return make("complete", "Today's warm-up is complete.", "Three or more answers were recorded today.");
  }
  return make("practice", "Try " + remaining + " warm-up " + (remaining === 1 ? "question" : "questions") + " if the tablet allows play.",
    !fresh ? "There is no recent saved game to confirm the next activity." :
    cap ? "The tablet tracks the exact time remaining." : why || "The next unlocked activity is uncertain.");
}
