import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { renderCues } from "./sounds.js";

test("stdio discovery, approved read, no argument overrides, no raw data or token leaks", async () => {
  const token = "ag_" + "a".repeat(64);
  const goal = { product: "Acorn Math: Arithmetic", status: "rest", goal: "Pause.", reason: "Bedtime.", weekly: "Practise.", last_save_sync: null };
  let status = 200, body = goal;
  const requests = [];
  const http = createServer((req, res) => {
    requests.push([req.method, req.url, req.headers.authorization]);
    res.writeHead(status);
    res.end(JSON.stringify(body));
  }).listen(0, "127.0.0.1");
  await once(http, "listening");
  const client = new Client({ name: "test", version: "1" });
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [fileURLToPath(new URL("./server.js", import.meta.url))],
      env: { ACORN_GOAL_TOKEN: token, ACORN_API: "http://127.0.0.1:" + http.address().port + "/v1" },
    }));
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(t => t.name), ["get_learning_goal"]);
    assert.equal(tools[0].annotations.readOnlyHint, true);
    const read = (args = {}) => client.callTool({ name: "get_learning_goal", arguments: args });
    assert.deepEqual((await read()).structuredContent, goal);
    assert.equal((await read({ child: "different" })).isError, true);
    assert.deepEqual(requests, [["GET", "/v1/agent/goal", "AcornGoal " + token]]);
    body = { ...goal, nickname: "private" };
    assert.equal((await read()).isError, true);
    status = 401;
    body = { detail: token };
    const denied = await read();
    assert.equal(denied.isError, true);
    assert(!JSON.stringify(denied).includes(token));
  } finally {
    await client.close();
    http.close();
  }
});

test("creator can submit art for review without selecting a destination or approving", async () => {
  const token = "art_" + "c".repeat(64);
  const pack = JSON.parse(readFileSync(new URL("./example.json", import.meta.url)));
  const requests = [];
  const http = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    requests.push([req.method, req.url, req.headers.authorization, JSON.parse(body)]);
    res.writeHead(requests.length === 1 ? 201 : 401);
    res.end(JSON.stringify({ submitted: true, private: token }));
  }).listen(0, "127.0.0.1");
  await once(http, "listening");
  const client = new Client({ name: "test", version: "1" });
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [fileURLToPath(new URL("./creator.js", import.meta.url))],
      env: { ACORN_ART_TOKEN: token, ACORN_API: "http://127.0.0.1:" + http.address().port + "/v1" },
    }));
    assert.deepEqual((await client.listTools()).tools.map(t => t.name), ["list_art_slots", "submit_art_pack"]);
    const slots = await client.callTool({ name: "list_art_slots", arguments: {} });
    assert(JSON.parse(slots.content[0].text).enemy.includes("blorp"));
    const submit = args => client.callTool({ name: "submit_art_pack", arguments: args });
    assert((await submit({ ...pack, dev: "override" })).isError);
    assert((await submit({ ...pack, sprites: [{ ...pack.sprites[0], target: "unknown" }] })).isError);
    const content = JSON.parse(readFileSync(new URL("./enemy.example.json", import.meta.url)));
    const enemy = content.sprites[0];
    const cue = hit => submit({ ...content, sprites: [{ ...enemy, sounds: { hit } }] });
    assert((await cue([{ hz: 400, ms: 1600 }, { hz: 200, ms: 1200 }])).isError);
    assert((await cue([{ hz: 9000, ms: 50 }])).isError);
    assert((await cue("https://example.invalid")).isError);
    assert((await submit({ ...content, sprites: [{ ...enemy, display_name: "<img>" }] })).isError);
    const effect = JSON.parse(readFileSync(new URL("./effect.example.json", import.meta.url)));
    assert((await submit({ ...effect, v: 2 })).isError);
    const big = { ...effect.sprites[0], effect: { ...effect.sprites[0].effect, shot: [Array(40).fill("1".repeat(40))] } };
    assert((await submit({ ...effect, sprites: [big] })).isError);
    assert(JSON.parse(slots.content[0].text).enemies_that_throw.includes("surtling"));
    const result = await submit(pack);
    assert(!result.isError);
    assert(!JSON.stringify(result).includes(token));
    assert.deepEqual(requests, [["POST", "/v1/agent/art-pack", "AcornArt " + token, pack]]);
    assert((await submit(content)).isError); // Mock invitation already used.
    assert.deepEqual(requests[1][3], renderCues(content));
    assert((await submit(effect)).isError); // Valid, but the invitation is used.
    assert.deepEqual(requests[2][3], effect);
    assert((await submit(pack)).isError);
  } finally {
    await client.close();
    http.close();
  }
});
