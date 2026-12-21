// Read-only checks using the same public configuration as the web app.
// The optional demo is useful only between the two setup migrations.
import { CONFIG } from "../web/config.js";
import assert from "node:assert/strict";

const headers = { apikey: CONFIG.supabaseKey };
assert.equal(CONFIG.api, CONFIG.supabaseUrl + "/functions/v1/api/v1");
assert.match(CONFIG.supabaseKey, /^sb_publishable_/);

async function get(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
  assert.equal(response.ok, true, `${new URL(url).pathname} returned HTTP ${response.status}`);
  return await response.json();
}

const settings = await get(CONFIG.supabaseUrl + "/auth/v1/settings", { headers });
assert.equal(settings.external.email, true);
console.log("Email enabled. Google " + (settings.external.google ? "enabled." : "pending."));
if (process.argv.includes("--demo")) {
  const rows = await get(CONFIG.supabaseUrl + "/rest/v1/todos?select=title&id=eq.1", { headers });
  assert.deepEqual(rows, [{ title: "Acorn Arithmetic connected" }]);
  console.log(rows[0].title);
}
if (!process.argv.includes("--auth-only")) {
  const health = await get(CONFIG.api + "/health");
  assert.equal(health.ok, true);
  assert.equal(health.api, "v1");
  console.log("Acorn API v1 healthy.");
}
