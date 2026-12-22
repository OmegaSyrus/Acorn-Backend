// Local stdio only. Each process is approved for one child and one game.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { CONFIG } from "../../web/config.js";

const token = process.env.ACORN_GOAL_TOKEN;
if (!/^ag_[a-f0-9]{64}$/.test(token ?? "")) {
  console.error("Set ACORN_GOAL_TOKEN using the agent access approved in Acorn Grown-ups.");
  process.exit(1);
}
const api = new URL(process.env.ACORN_API ?? CONFIG.api);
if (api.protocol !== "https:" && !(api.protocol === "http:" && api.hostname === "127.0.0.1")) {
  throw new Error("Use an HTTPS Acorn API or a loopback test server.");
}
if (api.search || api.hash || api.username || api.password) throw new Error("Use a plain API base URL.");
const summary = z.object({
  product: z.string(), status: z.enum(["practice", "complete", "clear", "rest", "check"]),
  goal: z.string(), reason: z.string(), weekly: z.string(), last_save_sync: z.number().int().nullable(),
}).strict();

const server = new McpServer({ name: "acorn-grown-ups", version: "0.1.0" });
server.registerTool("get_learning_goal", {
  title: "Today's Acorn learning goal",
  description: "Read the approved player's suggested activity, reason, weekly aim and last save sync (Unix seconds). Respect rest or check guidance.",
  inputSchema: z.object({}).strict(),
  outputSchema: summary,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
}, async () => {
  try {
    const response = await fetch(api.href.replace(/\/$/, "") + "/agent/goal", {
      headers: { Authorization: "AcornGoal " + token }, signal: AbortSignal.timeout(15000), redirect: "error",
    });
    if (response.status === 401) {
      return { isError: true, content: [{ type: "text", text: "Access expired or was revoked. Check Acorn Grown-ups." }] };
    }
    if (!response.ok) throw new Error();
    const result = summary.parse(await response.json());
    return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
  } catch {
    return { isError: true, content: [{ type: "text", text: "The learning goal is unavailable. Check Acorn Grown-ups." }] };
  }
});
await server.connect(new StdioServerTransport());
