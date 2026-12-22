// Local integration runner. Only the explicitly selected generation phase
// can access the image credential. The browser always gets a fictional family.
import { world } from "./api/helpers.ts";
import { handle } from "../supabase/functions/_shared/api.ts";

const paid = Deno.args.length === 1 && Deno.args[0] === "--paid-generation";
const replay = Deno.args.length === 2 && Deno.args[0] === "--sheet";
if (Deno.args.length && !paid && !replay) throw Error("Use deno task parent, parent --sheet FILE, or parent:paid");
if (paid && Deno.env.get("CI")) throw Error("Paid generation is disabled in CI.");
const key = paid ? Deno.env.get("OPENAI_API_KEY")?.trim() : undefined;
Deno.env.delete("OPENAI_API_KEY");
if (paid && !key) throw Error("Paid run requires OPENAI_API_KEY. No generation was requested.");
const db = new URL(Deno.env.get("TEST_DATABASE_URL") ?? "postgresql://postgres@127.0.0.1:54329");
if (!["postgres:", "postgresql:"].includes(db.protocol) || !["127.0.0.1", "localhost", "[::1]"].includes(db.hostname) ||
    db.search || db.hash || db.pathname || db.href.includes("\\")) {
  throw Error("TEST_DATABASE_URL must be a loopback PostgreSQL server URL with no database, query or fragment.");
}

async function run(command: string, args: string[], env = {}) {
  const status = await new Deno.Command(command, { args, env, stdout: "inherit", stderr: "inherit" }).spawn().status;
  if (!status.success) throw Error("Parent battery failed at " + args.slice(0, 2).join(" "));
}

console.log("Acorn Grown-ups • local parent battery");
console.log(paid ? "Paid extra selected: at most one image request after the free checks." :
  replay ? "Replaying a saved sheet, no generation." : "Paid generation disabled.");
await run(Deno.execPath(), ["task", "check"]);
await run(Deno.execPath(), ["task", "test"]);
await run("node", ["--test", "tools/agent/server.test.js", "tests/parent/generation.test.js"]);

const w = await world();
try {
  const sql = await w.deps.sql.reserve();
  try {
    // Keep the psql test's transaction on one connection, omit its display commands.
    const rls = await Deno.readTextFile("tests/sql/rls_test.sql");
    await sql.unsafe(rls.split(/\r?\n/).filter(line => !line.startsWith("\\")).join("\n"));
    console.log("SQL family and private table policies passed");
  } finally {
    sql.release();
  }
  const owner = crypto.randomUUID();
  await w.deps.sql`insert into auth.users (id, email) values (${owner}, 'parent@example.invalid')`;
  // Fixed local midday keeps all the fixture timestamps in one family day.
  const now = new Date();
  now.setUTCHours(12, 0, 0, 0);
  w.clock.ms = now.getTime();
  const sent: string[] = [];
  w.deps.mail = (m) => {
    sent.push(m.to);
    return Promise.resolve();
  };
  const server = Deno.serve({ hostname: "127.0.0.1", port: 0, onListen() {} }, req => handle(req, w.deps));
  try {
    const base = "http://127.0.0.1:" + server.addr.port;
    w.deps.pairUrlBase = base + "/web/#pair";
    await run("node", ["tests/parent/browser.js", base, owner, String(now.getTime() / 1000), ...Deno.args],
      key ? { OPENAI_API_KEY: key } : {});
    if (sent.length !== 1 || sent[0] !== "parent@example.invalid") throw Error("Unexpected test mailbox contents");
    const [left] = await w.deps.sql`select (select count(*) from families) + (select count(*) from acorn_private.art_packs)
      + (select count(*) from acorn_private.goal_access) as remaining`;
    if (Number(left.remaining) !== 0 || w.deps.blobs.files.size) throw Error("Family or storage data survived deletion");
    console.log("Mailbox and deletion checks passed");
  } finally {
    await server.shutdown();
  }
} finally {
  await w.close();
}
console.log("Parent battery passed • " + (paid ? "live image generation" : replay ? "saved image" : "free fixture"));
