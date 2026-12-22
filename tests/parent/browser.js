import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import process from "node:process";
import { chromium } from "playwright-core";
import { withAgent } from "../../tools/agent/test-client.js";
import { checkArt } from "./art-flow.js";

const [base, owner, seconds, mode, file] = process.argv.slice(2);
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
const api = base + "/v1";
const paidKey = mode === "--paid-generation" ? process.env.OPENAI_API_KEY : undefined;
delete process.env.OPENAI_API_KEY;
if (mode === "--paid-generation" && (!paidKey || process.env.CI)) throw Error("Paid run requires a local key outside CI");
const replay = mode === "--sheet" ? file : undefined;
const sample = name => JSON.parse(readFileSync("contract/samples/" + name + ".json"));
const now = Number(seconds);
const user = "parent@example.invalid";
const main = "d_0000000000000001", spare = "d_0000000000000002", other = "d_0000000000000003";
const profile = "p_04a2c9e1f3b7";
const math = "acorn-math";
const title = "Acorn Math: Arithmetic";
mkdirSync("tests/parent/results", { recursive: true });
const results = mkdtempSync("tests/parent/results/run-");
console.log("Browser evidence • " + results);

async function call(method, path, token, body, status = 200) {
  const response = await fetch(api + path, {
    method, redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { ...(token ? { authorization: token } : {}), "content-type": "application/json" },
    body: body && JSON.stringify(body),
  });
  assert.equal(response.status, status, method + " " + path.split("?")[0] + " returned " + response.status);
  return await response.json();
}
const start = (dev, game) => call("POST", "/devices/pair/start", null, { game, dev, app: "test", code: 96 }, 201);
const poll = id => call("GET", "/devices/pair/poll?pair_id=" + id);
const link = (dev, token, profiles) => call("PUT", "/devices/" + dev + "/profiles", token, { profiles });
const pathFor = (child, game = math) => "/children/" + child + "/games/" + game;
const readArt = (child, token) => async () => (await call("GET", pathFor(child) + "/art-pack", token)).active;
async function upload(dev, game, token, seq, line) {
  const data = { ...line, game, dev, profile, seq, t: now - 60 + seq };
  await call("PUT", "/events/" + game + "/" + dev + "/" + seq + "-" + seq, token, data, 201);
}

const browser = await chromium.launch({ headless: true, args: ["--mute-audio"] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: "UTC" });
page.setDefaultTimeout(20000);
const errors = [];
page.on("pageerror", err => errors.push(err.stack?.split("\n").slice(0, 3).join("\n") ?? err.name));
await page.addInitScript(value => { if (globalThis === globalThis.top) globalThis.testOwner = value; }, owner);
await page.route("**/*", route => {
  const url = new URL(route.request().url());
  const path = url.pathname;
  if (url.origin === "https://cdn.jsdelivr.net" && path.startsWith("/npm/@supabase/supabase-js@")) {
    return route.fulfill({ path: "tests/parent/auth.fixture.js" });
  }
  if (url.origin === base) {
    if (path === "/web/config.js") return route.fulfill({ contentType: "text/javascript", body:
      "export const CONFIG = " + JSON.stringify({ api, supabaseUrl: base, consentVersion: "2026-11-v1", game: math }) });
    if (path === "/auth/v1/settings") return route.fulfill({ json: { external: { google: true } } });
    if (path.startsWith("/v1/")) return route.continue();
    if (path.startsWith("/web/") || path === "/contract/skills.json") {
      return route.fulfill({ path: "." + (path === "/web/" ? "/web/index.html" : path) });
    }
  }
  errors.push("Blocked request outside the test app");
  return route.abort();
});
const el = selector => page.locator(selector);
const click = selector => el(selector).click();
const wait = selector => el(selector).first().waitFor();
const family = () => call("GET", "/family", "Bearer parent:" + owner);
const account = () => click('summary:text("Account and data")');
const fit = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Horizontal overflow");
const nav = view => click("[data-view=" + view + "]");
const dialog = answer => page.once("dialog", d => d.accept(answer));
async function pair(dev, game, name, request) {
  if (!request) {
    request = await start(dev, game);
    await click("#pairing summary");
    await el("#code").fill(request.code);
  }
  await el("#devname").fill(name);
  await click("#pair button");
  await wait('[data-dev="' + dev + '"]');
  const paired = await poll(request.pair_id);
  assert.equal(paired.state, "approved");
  return "Device " + paired.device_token;
}

async function exercise() {
  const qr = await start(main, math);
  await page.goto(qr.qr_url);
  await wait("#pendingPair");
  assert((await el("#pendingPair").innerText()).includes(qr.code));
  await fit();
  await el("#email").fill(user);
  await click("#emailForm button");
  await el("#otp").fill("100000");
  await click("#codeForm button[type=submit]");
  await wait("#authError");
  await click("#changeEmail");
  await click("#emailForm button");
  assert.equal(await el("#otp").inputValue(), "");
  await el("#otp").fill("123456");
  await click("#codeForm button[type=submit]");
  await wait("#agree");
  assert(await el("#make").isDisabled());
  await el("#agree").check();
  await click("#make");
  await wait("#pair");
  assert.equal(await el("#code").inputValue(), qr.code);
  await account();
  await click("#linkGoogle");
  await page.waitForFunction(() => globalThis.linked);
  const original = (await family()).family;
  await click("#signout");
  await click("#google");
  await wait("#pair");
  assert.equal((await family()).family, original);
  assert.equal(await el("#code").inputValue(), qr.code);
  await account();
  await wait("#identities:text('Google sign-in connected')");
  console.log("Auth fixture • QR continuity, OTP error, consent, Google link and re-entry passed");

  for (const [i, picture] of ["fox", "bunny"].entries()) {
    if (i) await click("summary:text('Add a child')");
    await el("#nick").fill("Oak");
    await click('#addChild label:has(input[value="' + picture + '"])');
    await click("#addChild button");
    await wait("[data-child]:nth-child(" + (i + 1) + ")");
  }
  const device = await pair(main, math, "Table", qr);
  const parent = await family();
  const child = parent.children.find(c => c.picture === "fox").child;
  const sibling = parent.children.find(c => c.picture === "bunny").child;
  const selected = '[data-child="' + child + '"]';
  const second = '[data-child="' + sibling + '"]';
  const tablet = '[data-dev="' + main + '"]';
  assert((await el(selected).innerText()).includes(child.slice(-6)));
  assert((await el(second).innerText()).includes(sibling.slice(-6)));
  await click(selected + " [data-act=edit]");
  await el(selected + " input[name=year]").fill("2019");
  await click(selected + " button:text('Save')");
  await wait(selected + ":has-text('born 2019')");
  dialog("Kitchen");
  await click(tablet + " [data-act=rename]");
  await wait(tablet + ":has-text('Kitchen')");
  await click(second + " [data-act=controls]");
  await wait("#ctl:has-text('Link a player')");
  await click("#back");
  await link(main, device, [{ profile, child }, { profile: "p_000000000002", child: sibling }]);
  const backup = await pair(spare, math, "Den");
  const phonics = await pair(other, "acorn-phonics", "Library");
  await link(other, phonics, [{ profile, child }]);
  const path = pathFor(child);
  const snap = { ...sample("snapshot"), dev: main, child, profile, saved_at: now };
  snap.save.difficulty = 1;
  snap.save.marks = {};
  await call("PUT", path + "/snapshots/" + main, device, snap);
  await call("GET", path + "/snapshots", backup, null, 403);
  await link(spare, backup, [{ profile, child }]);
  assert.deepEqual((await call("GET", path + "/snapshots", backup)).snapshots, [snap]);
  await call("GET", pathFor(sibling) + "/snapshots", backup, null, 403);
  await call("GET", path + "/snapshots", phonics, null, 403);
  await upload(main, math, device, 1, { ...sample("event-answer.v2"), right: false, pick: 4 });
  await upload(other, "acorn-phonics", phonics, 1, { ...sample("event-answer.v2"), q: "Find the letter P" });
  await click("#reloadFamily");
  await wait(selected + ":has-text('acorn-phonics')");
  await fit();
  console.log("Family • same-name children, edits, 3 pairings, profile mapping and scoped save restore passed");

  await click(selected + " [data-act=goals]");
  await wait(".goal-text");
  const card = el("#goals .card").filter({ hasText: title });
  assert.equal(await el(".goal-text").count(), 2);
  assert((await card.innerText()).includes("Lava Caves"));
  await card.locator("summary").click();
  const issue = card.locator("[data-action]");
  assert(await issue.isDisabled());
  await card.locator("input[type=checkbox]").check();
  await issue.click();
  const goalKey = await card.locator("input[type=password]").inputValue();
  await withAgent(api, "goal", goalKey, async callGoal => {
    const read = () => callGoal("get_learning_goal");
    const result = (await read()).structuredContent;
    assert.equal(result.product, title);
    assert.equal(result.goal, await card.locator("h3").innerText());
    assert.equal(result.status, "clear");
    assert(!JSON.stringify(result).includes("Oak"));
    await upload(main, math, device, 2, { ...sample("event-run.v2"), event: "level_cleared" });
    assert.equal((await read()).structuredContent.status, "complete");
    await issue.click();
    await card.getByText("Sharing stopped.").waitFor();
    assert((await read()).isError);
  });
  await click("[data-refresh]");
  await wait(".goal-text:has-text('goal is complete')");
  await fit();
  await nav("records");
  await wait("#rec .game");
  const report = el("#rec .game").filter({ hasText: title });
  assert.equal(await el("#rec .game").count(), 2);
  assert(!(await report.innerText()).includes("Find the letter P"));
  await click("[data-days='7']");
  await wait("#rec .game");
  await upload(main, math, device, 3, { ...sample("event-answer.v2"), q: "4 + 1 = ?" });
  await page.evaluate(id => globalThis.notifyUpload({ new: { family_id: id } }), original);
  await report.getByText("4 + 1 = ?").first().waitFor();
  await fit();
  await nav("print");
  await wait("#sheet .game");
  assert.equal(await el("#sheet .game").count(), 2);
  assert(!await page.evaluate(() => !!globalThis.notifyUpload));
  const date = day => new Date((now + day * 86400) * 1000).toISOString().slice(0, 10);
  await el("#pf").fill(date(0));
  await el("#pt").fill(date(-1));
  await click("#range button:not(#doprint)");
  await wait("#sheet .err:text('end date must be on or after')");
  await el("#pt").fill(date(0));
  await click("#range button:not(#doprint)");
  await wait("#sheet .game");
  assert.equal(await el("#sheet .game").count(), 2);
  await page.setViewportSize({ width: 1280, height: 900 });
  await fit();
  await page.evaluate(() => { globalThis.print = () => { globalThis.printRequested = true; }; });
  await click("#doprint");
  assert(await page.evaluate(() => globalThis.printRequested));
  assert((await page.pdf()).length > 1000);
  await click("#back");
  await click("#wkpv");
  await page.frameLocator("#wkout iframe").getByText(title, { exact: false }).first().waitFor();
  await click("#wktest");
  await wait("#wkout:has-text('Sent to')");
  const change = page.waitForResponse(r => r.url() === api + "/family/me" && r.request().method() === "PATCH");
  await el("#wk").uncheck();
  assert.equal((await change).status(), 200);
  console.log("Practice • Today, live MCP progress, revoke, live reports, print and in-memory weekly email passed");

  await page.setViewportSize({ width: 390, height: 844 });
  await click(selected + " [data-act=controls]");
  await wait(".art-panel");
  assert.equal(await el(".art-panel").count(), 2);
  const controls = '[data-game="acorn-math"]';
  await el("#set_acorn-math_daily_minutes").fill("25");
  await el("#set_acorn-math_bedtime").fill("19:30");
  await click(controls + " form button");
  await wait("[data-saved]:text('Saved')");
  const settings = (await call("GET", path + "/settings", backup)).fields;
  assert.equal(settings.daily_minutes.value, 25);
  assert.equal(settings.bedtime.value, "19:30");
  assert.deepEqual((await call("GET", pathFor(child, "acorn-phonics") + "/settings", phonics)).fields, {});
  assert.deepEqual(errors, []);
  await checkArt({
    page, api, device: readArt(child, device), sibling: readArt(sibling, device), spare: readArt(child, backup),
    results, paidKey, replay, connection: { api, child, profile, dev: main, token: device.slice("Device ".length) },
  });
  await fit();
  const persisted = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, location.href]));
  assert(!/(ag_|art_)[0-9a-f]{64}/.test(persisted), "Agent key persisted");
  await click("#back");
  await account();
  const saving = page.waitForEvent("download");
  await click("#export");
  const exported = JSON.parse(readFileSync(await (await saving).path()));
  assert.equal(exported.family, original);
  assert.equal(exported.children.length, 2);
  assert.equal(exported.snapshots.length, 1);
  assert.deepEqual(exported.art_packs, []);
  assert(!JSON.stringify(exported).includes(goalKey));
  dialog();
  await click(tablet + " [data-act=remove]");
  await el(tablet).waitFor({ state: "detached" });
  await call("GET", path + "/art-pack", device, null, 410);
  await click(second + " [data-act=edit]");
  dialog();
  await click(second + " [data-delete]");
  await el(second).waitFor({ state: "detached" });
  await account();
  dialog("DELETE");
  await click("#wipe");
  await wait("#make");
  await click("#signout");
  await wait("#welcome-title");
  assert.deepEqual(errors, []);
  console.log("Controls, export, unpair, child and family deletion, sign-out and responsive layout passed");
}

try {
  await exercise();
} finally {
  await browser.close();
}
