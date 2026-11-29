import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { citationQuads } from "./archive-evidence.mjs";

const workdir = fileURLToPath(new URL(".", import.meta.url));
const example = JSON.parse(await readFile(new URL("example.json", import.meta.url), "utf8"));

test("preserves an exact citation and rejects an unrelated source or impossible capture date", () => {
  const quads = citationQuads(example);
  assert.equal(quads.length, 6);
  assert.deepEqual(citationQuads(example), quads);
  assert.throws(() => citationQuads({ ...example, source_url: "https://example.org" }), /same source/);
  assert.throws(() => citationQuads({
    ...example,
    capture_url: example.capture_url.replace("20251201", "20250230"),
  }), /valid UTC/);
});

test("MCP can look up a citation written to a local DKG node", {
  skip: !process.env.DKG_AUTH_TOKEN && "Set DKG_AUTH_TOKEN to enable the local integration test",
}, async () => {
  const output = execFileSync(process.execPath, ["archive-evidence.mjs", "write-local", "example.json"], {
    cwd: workdir,
    encoding: "utf8",
  });
  const { assertion } = JSON.parse(output);
  const client = new Client({ name: "archive-lookup-test", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["mcp-server.mjs"],
    cwd: workdir,
    env: {
      DKG_API_URL: process.env.DKG_API_URL || "http://127.0.0.1:9200",
      DKG_AUTH_TOKEN: process.env.DKG_AUTH_TOKEN,
    },
  });
  await client.connect(transport);
  try {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name), ["lookup_archive_citation"]);
    assert.equal(tools[0].annotations.readOnlyHint, true);
    const found = await client.callTool({ name: "lookup_archive_citation", arguments: { assertion } });
    assert.ok(!found.isError, JSON.stringify(found));
    assert.equal(JSON.parse(found.content[0].text).quads.length, 6);
    const missing = await client.callTool({
      name: "lookup_archive_citation",
      arguments: { assertion: "citation-" + "0".repeat(64) },
    });
    assert.equal(missing.isError, true);
  } finally {
    await client.close();
  }
});
