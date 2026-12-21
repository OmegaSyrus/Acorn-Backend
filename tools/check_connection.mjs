// Read-only checks using the same public configuration as the web app.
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
if (settings.external.google) {
  // Stop at the OAuth redirect. This check neither signs a user in nor emails them.
  const response = await fetch(CONFIG.supabaseUrl + "/auth/v1/authorize?provider=google", {
    redirect: "manual", signal: AbortSignal.timeout(15000),
  });
  assert([302, 303, 307].includes(response.status), "Google redirect unavailable");
  const target = new URL(response.headers.get("location"));
  assert.equal(target.hostname, "accounts.google.com");
  assert.equal(target.searchParams.get("redirect_uri"), CONFIG.supabaseUrl + "/auth/v1/callback");
  console.log("Google redirect and callback correct.");
}
if (!process.argv.includes("--auth-only")) {
  const health = await get(CONFIG.api + "/health");
  assert.equal(health.ok, true);
  assert.equal(health.api, "v1");
  const manifest = await get(CONFIG.api + "/games/" + CONFIG.game + "/manifests/latest");
  assert.equal(manifest.game, CONFIG.game);
  for (const key of ["daily_minutes", "bedtime"]) assert(manifest.settings.some((s) => s.key === key), "Missing " + key);
  const family = await fetch(CONFIG.api + "/family", { signal: AbortSignal.timeout(15000) });
  assert.equal(family.status, 401, "Family endpoint must require authentication");
  await family.body?.cancel();
  console.log(`API v1 healthy. Build ${manifest.code} has both controls. Anonymous family read denied.`);
}
