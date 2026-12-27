// Separate stdio process and credential. Only submit a proposal for review.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { CONFIG } from "../../web/config.js";
import { artError, effectParts, slots, soundEvents } from "../../supabase/functions/_shared/art.js";
import { renderCues } from "./sounds.js";

const token = process.env.ACORN_ART_TOKEN;
if (!/^art_[a-f0-9]{64}$/.test(token ?? "")) throw new Error("Set the one-use ACORN_ART_TOKEN from Grown-ups.");
const api = new URL(process.env.ACORN_API ?? CONFIG.api);
if (!(api.protocol === "https:" || (api.protocol === "http:" && api.hostname === "127.0.0.1")) ||
    api.username || api.password || api.search || api.hash) throw new Error("Use a trusted HTTPS API or loopback test server.");

const server = new McpServer({ name: "acorn-art-creator", version: "0.2.0" });
const reply = (text, isError = false) => ({ content: [{ type: "text", text }], isError });
server.registerTool("list_art_slots", {
  description: "List the Acorn Math: Arithmetic content slots and enemy sound events for a private proposal.",
  inputSchema: z.object({}).strict(),
  annotations: { readOnlyHint: true, openWorldHint: false },
}, () => reply(JSON.stringify({ ...slots, enemy_content: { v: 3, display_name: true, sounds: soundEvents, effect: effectParts },
  enemies_that_throw: throwers })));

// Only these enemies throw their attack, so only they show a "shot".
const throwers = ["surtling", "craggy", "svartalf", "gem_dwarf", "wispling", "nixie", "pixie", "boggart", "star_squirrel",
  "moon_hobgoblin"];
const frame = z.array(z.string().regex(/^[0-9a-f]{8,64}$/)).min(8).max(64)
  .describe("One square frame. 0 transparent, 1 through f index the effect palette.");

const cue = z.union([
  z.string().min(2136).max(85336).describe("Base64 raw mono PCM16LE at 16000 Hz, 50 to 2000 ms. No WAV header."),
  z.array(z.object({ hz: z.int().min(60).max(2000), ms: z.int().min(50).max(2000) }).strict())
    .min(1).max(16).describe("Or compose a sound locally with a short sequence of tones, at most 2000 ms total."),
]).optional();

server.registerTool("submit_art_pack", {
  description: "Submit one private content pack for parent review. In v2 enemies can change image, display_name or sounds independently; v3 adds an enemy's own attack effect. Other slots require an image. No scripts, stats, personal data or URLs.",
  inputSchema: z.object({
    v: z.union([z.literal(1), z.literal(2), z.literal(3)]), game: z.literal("acorn-math"), name: z.string().min(1).max(40),
    sprites: z.array(z.object({
      kind: z.enum(["enemy", "character", "weapon"]), target: z.string().max(32).describe("Existing ID from list_art_slots"),
      display_name: z.string().min(1).max(48).optional().describe("Enemy only, 1 to 24 characters. Keep target unchanged."),
      sounds: z.object({ appear: cue, attack: cue, hit: cue, defeat: cue }).strict().optional()
        .describe("Enemy only, up to 8 seconds across the pack. Missing events keep their original sound."),
      effect: z.object({
        palette: z.array(z.string().regex(/^#[0-9A-Fa-f]{6}$/)).min(1).max(15),
        shot: z.array(frame).min(1).max(4).optional()
          .describe("1 to 4 frames, 8 to 32 pixels, drawn facing right. Only enemies_that_throw use it."),
        impact: z.array(frame).min(2).max(8).optional()
          .describe("2 to 8 frames, 16 to 64 pixels, played at 12 fps where the attack lands, ending small or empty."),
      }).strict().optional().describe("Enemy only, v3. The attack's own art; the game keeps the original for a part left out."),
      palette: z.array(z.string().regex(/^#[0-9A-Fa-f]{6}$/)).min(1).max(15).optional(),
      rows: z.array(z.string().regex(/^[0-9a-f]{8,64}$/)).min(8).max(64)
        .optional().describe("Square pixel grid. 0 transparent, 1 through f index palette from the first colour."),
    }).strict()).min(1).max(8),
  }).strict(),
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
}, async input => {
  let pack;
  try { pack = renderCues(input); } catch { return reply("Each tone sequence must last at most 2000 ms.", true); }
  const error = artError(pack);
  if (error) return reply(error, true);
  try {
    const r = await fetch(api.href.replace(/\/$/, "") + "/agent/art-pack", {
      method: "POST", headers: { authorization: "AcornArt " + token, "content-type": "application/json" },
      body: JSON.stringify(pack), signal: AbortSignal.timeout(15000), redirect: "error",
    });
    if (r.status === 201 && (await r.json()).submitted === true) return reply("Submitted for review in Acorn Grown-ups. Awaiting parent approval.");
    if (r.status === 401) return reply("The invitation was used, cancelled or expired.", true);
  } catch { /* Never echo the request, credential or server body. */ }
  return reply("Could not confirm submission. Check Acorn Grown-ups.", true);
});
await server.connect(new StdioServerTransport());
