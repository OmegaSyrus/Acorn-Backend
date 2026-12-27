import { assert, assertEquals } from "jsr:@std/assert@1";
import { pairedDevice, parentWithFamily, sample, world } from "./helpers.ts";
import { artError } from "../../supabase/functions/_shared/art.js";

const owner = "00000000-0000-4000-8000-00000000000a";
const other = "00000000-0000-4000-8000-00000000000b";
const tablet = "d_0000000000000001";
const second = "d_0000000000000002";
const profile = "p_04a2c9e1f3b7";
const pack = JSON.parse(Deno.readTextFileSync(new URL("../../tools/agent/example.json", import.meta.url)));

Deno.test("content v2 accepts independent name and sound changes and rejects unsafe or unbounded content", () => {
  const enemy = { kind: "enemy", target: "blorp" };
  const clip = btoa("ab".repeat(800));
  const check = (fields: Record<string, unknown>) => artError({ ...pack, v: 2, sprites: [{ ...enemy, ...fields }] });
  assertEquals(check({ display_name: "Étoile" }), null);
  assertEquals(check({ sounds: { appear: clip } }), null);
  assertEquals(check({ display_name: "Jade", sounds: { attack: clip, hit: clip, defeat: clip } }), null);
  assert(artError({ ...pack, sprites: [{ ...pack.sprites[0], display_name: "Jade" }] }));
  for (const fields of [{}, { display_name: "" }, { display_name: "<a>" }, { display_name: "Hello\u202e" },
    { display_name: "X".repeat(25) }, { display_name: "Ok", rows: ["1"] }, { ...pack.sprites[1], display_name: "Jade" },
    { sounds: {} }, { sounds: { hit: [1] } }, { sounds: { voice: clip } }, { sounds: { hit: "https://example.invalid" } },
    { sounds: { hit: "x".repeat(2135) + "!" } }, { sounds: { hit: btoa("x".repeat(1601)) } },
    { sounds: { hit: btoa("x".repeat(1598)) } }, { sounds: { hit: btoa("x".repeat(64002)) } }]) {
    assert(check(fields));
  }
  const full = btoa("ab".repeat(32000));
  const sounds = { appear: full, hit: full, attack: full, defeat: full };
  assertEquals(check({ sounds }), null);
  assert(artError({ ...pack, v: 2, sprites: [{ ...enemy, sounds }, { ...enemy, target: "craggy", sounds: { hit: clip } }] }));
});

Deno.test("content v3 lets an enemy bring its own shot and impact frames", () => {
  const enemy = { kind: "enemy", target: "surtling" };
  const square = (n: number, fill = "1") => Array.from({ length: n }, (_, y) => (y === n >> 1 ? fill.repeat(n) : "0".repeat(n)));
  const impact = [square(32), square(32), square(32, "2")];
  const effect = { palette: ["#ff8031", "#ffe066"], shot: [square(16)], impact };
  const check = (fields: Record<string, unknown>, v = 3) => artError({ ...pack, v, sprites: [{ ...enemy, ...fields }] });
  assertEquals(check({ effect }), null);
  assertEquals(check({ effect: { palette: effect.palette, impact } }), null);
  assertEquals(check({ display_name: "Ember", effect: { palette: effect.palette, shot: [square(8)] } }), null);
  assert(check({ effect }, 2));
  assert(artError({ ...pack, v: 3, sprites: [{ kind: "weapon", target: "sword", effect }] }));
  for (const bad of [{}, { palette: effect.palette }, { palette: [], impact }, { palette: effect.palette, impact: [square(32)] },
    { palette: effect.palette, impact: Array(9).fill(square(16)) }, { palette: effect.palette, impact: [square(32), square(16)] },
    { palette: effect.palette, impact: [square(66), square(66)] }, { palette: effect.palette, shot: [square(40)] },
    { palette: effect.palette, impact: [square(16, "0"), square(16, "0")] }, { palette: effect.palette, impact: [square(16, "3"), square(16)] },
    { palette: effect.palette, impact, sparks: impact }, { palette: effect.palette, impact: [square(16, "A"), square(16)] }]) {
    assert(check({ effect: bad }), JSON.stringify(bad).slice(0, 80));
  }
});

Deno.test("owner review is required, installations are isolated, restoring originals clears proposals", async () => {
  const w = await world();
  try {
    const parent = await parentWithFamily(w, owner);
    const outsider = await parentWithFamily(w, other);
    const dev = await pairedDevice(w, parent, tablet);
    const spare = await pairedDevice(w, parent, second);
    const link = (child: string | null) => ({ profiles: [{ profile, child, nickname: "Oak" }] });
    const created = await w.call("PUT", "/devices/" + tablet + "/profiles", { auth: dev, body: link("new") });
    const child = created.body.created[0].child;
    await w.call("PUT", "/devices/" + second + "/profiles", { auth: spare, body: link(child) });
    const base = "/children/" + child + "/games/acorn-math";
    const review = base + "/devices/" + tablet + "/art-pack";
    const manage = (body: unknown, auth = parent) => w.call("POST", review, { auth, body });
    const state = async () => (await w.call("GET", review, { auth: parent })).body;
    const read = (auth = dev) => w.call("GET", base + "/art-pack", { auth });
    const invite = { action: "invite", approve: true };
    const key = async () => {
      const res = await manage(invite);
      assertEquals(res.status, 200, JSON.stringify(res.body));
      return "AcornArt " + res.body.token;
    };
    const submit = (auth: string, body = pack) => w.call("POST", "/agent/art-pack", { auth, body });
    assertEquals((await manage(invite, outsider)).status, 404);
    assertEquals((await manage(invite, dev)).status, 401);
    assertEquals((await manage({ action: "invite" })).status, 400);
    const goal = "AcornGoal " + (await w.call("POST", base + "/agent-access", { auth: parent, body: { approve: true } })).body.token;
    assertEquals((await submit(goal)).status, 401);
    assertEquals((await read(goal)).status, 401);
    const token = await key();
    assertEquals((await manage(invite)).status, 409);
    assertEquals((await w.call("GET", "/agent/goal", { auth: token })).status, 401);
    assertEquals((await w.call("GET", review, { auth: token })).status, 401);
    assertEquals((await w.call("GET", base + "/snapshots", { auth: token })).status, 401);
    assert(!JSON.stringify(await state()).includes(token.slice(9)));
    const sprite = pack.sprites[0];
    for (const bad of [{ ...pack, script: "x" }, { ...pack, dev: second }, { ...pack, game: "other" },
      { ...pack, sprites: [sprite, sprite] }, { ...pack, sprites: [{ ...sprite, target: "../path" }] },
      { ...pack, sprites: [{ ...sprite, rows: Array(8).fill("f".repeat(8)) }] },
      { ...pack, sprites: [{ ...sprite, palette: ["https://example.invalid"] }] }]) {
      assertEquals((await submit(token, bad)).status, 400);
    }
    const submissions = await Promise.all([submit(token), submit(token)]);
    assertEquals(submissions.map(r => r.status).sort(), [201, 401]);
    assertEquals((await read()).body, { active: null });
    const pending = (await state()).pending;
    assertEquals(pending.pack, pack);
    const exported = (await w.call("GET", "/family/export", { auth: parent })).body;
    assertEquals(exported.art_packs, [{ child, game: "acorn-math", dev: tablet, active: null, pending }]);
    assert(!JSON.stringify(exported).includes("token_hash"));
    const approve = { action: "approve", id: pending.id, approve: true };
    assertEquals((await manage({ ...approve, approve: false })).status, 400);
    assertEquals((await manage({ ...approve, id: "stale" })).status, 409);
    assertEquals((await manage(approve, token)).status, 401);
    assertEquals((await manage(approve)).status, 200);
    assertEquals((await read()).body, { active: pending });
    assertEquals((await read(spare)).body, { active: null });
    assertEquals((await manage(approve)).status, 409);
    const replacement = await key();
    await submit(replacement);
    assertEquals((await read()).body.active.id, pending.id);
    await manage({ action: "cancel" });
    assertEquals((await state()).pending, null);
    assertEquals((await read()).body.active.id, pending.id);
    await manage({ action: "restore", id: pending.id });
    assertEquals((await read()).body, { active: null });
    const contentKey = await key();
    const enemy = { kind: "enemy", target: "blorp", display_name: "Pip" };
    const content = { ...pack, v: 2, sprites: [{ ...enemy, sounds: { attack: btoa("ab".repeat(32000)) } }] };
    assertEquals((await submit(contentKey, { ...content, sprites: [{ ...enemy, sounds: { hit: "bad" } }] })).status, 400);
    assertEquals((await submit(contentKey, content)).status, 201);
    const next = { ...approve, id: (await state()).pending.id };
    assertEquals((await manage(next)).status, 400); // Old UI cannot review sounds.
    assertEquals((await read()).body.active, null);
    assertEquals((await manage({ ...next, reviewed_content: true })).status, 200);
    assertEquals((await read()).body.active.pack, content);
    assertEquals((await read(spare)).body.active, null);
    await manage({ action: "restore", id: next.id });
    assertEquals((await read()).body.active, null);
    const revoked = await key();
    await manage({ action: "cancel" });
    assertEquals((await submit(revoked)).status, 401);
    const expired = await key();
    w.clock.ms += 86400_000;
    assertEquals((await submit(expired)).status, 401);
    const unlinked = await key();
    for (const id of [null, child]) {
      await w.call("PUT", "/devices/" + tablet + "/profiles", { auth: dev, body: link(id) });
      assertEquals((await submit(unlinked)).status, 401);
    }
    await submit(await key());
    await manage({ ...approve, id: (await state()).pending.id });
    assert((await read()).body.active);
    await w.deps.sql`update adults set role='caregiver' where user_id=${owner}`;
    assertEquals((await manage(invite)).status, 403);
    assertEquals((await read()).body.active, null);
    assertEquals((await w.call("PATCH", "/family/me", { auth: parent, body: { tz: "UTC" } })).status, 403);
  } finally {
    await w.close();
  }
});

Deno.test("same-name children, new installation restore, cross-game denial and transfer to a second family", async () => {
  const w = await world();
  try {
    const parent = await parentWithFamily(w, owner);
    const stranger = await parentWithFamily(w, other);
    const dev = await pairedDevice(w, parent, tablet);
    const create = async () => (await w.call("POST", "/family/children", { auth: parent, body: { nickname: "Oak" } })).body.child;
    const child = await create(), sibling = await create();
    const link = { profiles: [{ profile, child, nickname: "Oak" }] };
    await w.call("PUT", "/devices/" + tablet + "/profiles", { auth: dev, body: link });
    const base = "/children/" + child + "/games/acorn-math";
    const snap = { ...sample("snapshot.json"), dev: tablet, child };
    assertEquals((await w.call("PUT", base + "/snapshots/" + tablet, { auth: dev, body: snap })).status, 200);
    const spare = await pairedDevice(w, parent, second);
    const restore = (auth: string, id = child) => w.call("GET", base.replace(child, id) + "/snapshots", { auth });
    assertEquals((await restore(spare)).status, 403);
    await w.call("PUT", "/devices/" + second + "/profiles", { auth: spare, body: link });
    assertEquals((await restore(spare, sibling)).status, 403);
    assertEquals((await restore(spare)).body.snapshots, [snap]);
    const phonics = "d_0000000000000003";
    const different = await pairedDevice(w, parent, phonics, "acorn-phonics");
    await w.call("PUT", "/devices/" + phonics + "/profiles", { auth: different, body: link });
    for (const path of ["/settings", "/snapshots", "/art-pack"]) {
      assertEquals((await w.call("GET", base + path, { auth: different })).status, 403);
    }
    const line = { ...sample("event-answer.v2.json"), dev: tablet, seq: 1, profile, t: w.clock.ms / 1000 };
    const upload = (game: string) => w.call("PUT", "/events/acorn-math/" + tablet + "/1-1", {
      auth: dev, raw: new TextEncoder().encode(JSON.stringify({ ...line, game })),
    });
    assertEquals((await upload("acorn-phonics")).status, 400);
    assertEquals((await upload("acorn-math")).status, 201);
    await w.call("DELETE", "/devices/" + tablet, { auth: parent });
    assertEquals((await restore(dev)).status, 410);
    const transfer = await pairedDevice(w, stranger, tablet);
    assertEquals((await w.call("GET", "/devices/" + tablet + "/profiles", { auth: transfer })).body.profiles, []);
    assertEquals((await restore(transfer)).status, 404);
    assertEquals((await restore(dev)).status, 401);
    await w.call("DELETE", "/family", { auth: stranger });
    assertEquals((await restore(spare)).body.snapshots, [snap]);
    assertEquals((await w.call("GET", base + "/records", { auth: parent })).body.lines, [line]);
  } finally {
    await w.close();
  }
});
