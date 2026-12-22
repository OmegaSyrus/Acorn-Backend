import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { fixtureSheet, generateSheet, request, toPack } from "./generation.js";

const example = JSON.parse(readFileSync(new URL("../../tools/agent/example.json", import.meta.url)));
const bytes = fixtureSheet(example);

test("one image request, fixed synthetic prompt and no credential in the payload", async () => {
  let calls = 0;
  const image = await generateSheet("test-only", (url, init) => {
    calls++;
    assert.equal(url, "https://api.openai.com/v1/images/generations");
    assert.equal(init.redirect, "error");
    assert.equal(init.headers.authorization, "Bearer test-only");
    assert.equal(JSON.parse(init.body).n, 1);
    assert.equal(JSON.parse(init.body).quality, "low");
    assert.equal(JSON.parse(init.body).background, "transparent");
    assert.deepEqual(JSON.parse(init.body), request);
    assert(!init.body.includes("test-only"));
    return Response.json({ data: [{ b64_json: bytes.toString("base64") }] });
  });
  assert.equal(calls, 1);
  const pack = toPack(image);
  assert.deepEqual(pack.sprites.map(s => s.target), ["blorp", "craggy", "sword", "fox"]);
  assert(pack.sprites[0].palette.includes("#e76b8a"));
  assert(pack.sprites[2].palette.includes("#81ccbe"));
  assert(pack.sprites[3].palette.includes("#ee884c"));
  assert.equal(pack.sprites[3].rows[0], "0".repeat(64));
});

test("missing credentials, failed requests and bad payloads never retried or replaced with examples", async () => {
  let calls = 0;
  const fail = () => { calls++; return new Response("secret", { status: 429 }); };
  await assert.rejects(generateSheet("", fail), /Missing/);
  assert.equal(calls, 0);
  await assert.rejects(generateSheet("test", fail), /HTTP 429/);
  assert.equal(calls, 1);
  await assert.rejects(generateSheet("test", () => Response.json({ data: [] })), /single/);
  await assert.rejects(generateSheet("test", () => Response.json({ data: [{}, {}] })), /single/);
  assert.throws(() => toPack(Buffer.alloc(12)), /1024/);
  const blank = new PNG({ width: 1024, height: 1024 });
  blank.data.fill(0);
  assert.throws(() => toPack(PNG.sync.write(blank)), /Empty/);
  blank.data.fill(255);
  assert.throws(() => toPack(PNG.sync.write(blank)), /opaque/);
});

test("high-colour sprites fit the palette, and art crossing quadrant boundaries fails", () => {
  const sheet = PNG.sync.read(bytes);
  for (let i = 0; i < sheet.data.length; i += 4) sheet.data[i] = Math.floor(i / 32) % 256;
  assert.equal(toPack(PNG.sync.write(sheet)).sprites[0].palette.length, 15);
  for (let y = 64; y < 96; y++) sheet.data.fill(255, y * 4096, y * 4096 + 64);
  assert.throws(() => toPack(PNG.sync.write(sheet)), /boundary/);
});
