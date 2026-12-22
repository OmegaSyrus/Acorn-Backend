// Drive the real stdio connectors with a single local credential.
import process from "node:process";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

export async function withAgent(api, name, token, work) {
  if (!/^http:\/\/127\.0\.0\.1:\d+\/v1$/.test(api)) throw Error("Test agents require a loopback API");
  const env = { ACORN_API: api, [name === "creator" ? "ACORN_ART_TOKEN" : "ACORN_GOAL_TOKEN"]: token };
  const file = name === "creator" ? "./creator.js" : "./server.js";
  const client = new Client({ name: "parent-battery", version: "1" });
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [fileURLToPath(new URL(file, import.meta.url))], env,
    }));
    return await work((name, args = {}) => client.callTool({ name, arguments: args }));
  } finally {
    await client.close();
  }
}
