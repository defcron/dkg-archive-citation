#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readCitation } from "./archive-evidence.mjs";

const server = new McpServer({ name: "dkg-archive-citation", version: "0.1.0" });
server.registerTool("lookup_archive_citation", {
  description: "Read a previously recorded archive citation from local DKG Working Memory by assertion ID.",
  inputSchema: {
    assertion: z.string().regex(/^citation-[a-f0-9]{64}$/)
      .describe("The assertion ID printed by archive-evidence.mjs write-local."),
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}, async ({ assertion }) => {
  try {
    const citation = await readCitation(assertion);
    return { content: [{ type: "text", text: JSON.stringify(citation, null, 2) }] };
  } catch (error) {
    return { isError: true, content: [{ type: "text", text: error.message }] };
  }
});

await server.connect(new StdioServerTransport());
