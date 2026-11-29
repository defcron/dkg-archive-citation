import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const contextGraphId = "archive-citation-evidence";
const ns = "https://schema.org/";

function publicUrl(value) {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.hash) {
    throw new Error("Use an HTTP or HTTPS URL without credentials or a fragment.");
  }
  return url;
}

export function citationQuads(record) {
  const source = publicUrl(record.source_url);
  const replay = publicUrl(record.capture_url);
  const match = replay.pathname.match(/^\/web\/(\d{14})(?:id_)?\/(https?:\/\/.*)$/);
  if (replay.origin !== "https://web.archive.org" || !match ||
      publicUrl(match[2] + replay.search).href !== source.href) {
    throw new Error("The exact Wayback capture must point to the same source URL.");
  }

  const [, timestamp] = match;
  const parts = timestamp.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/);
  const [, year, month, day, hour, minute, second] = parts;
  const date = `${year}-${month}-${day}T${hour}:${minute}:${second}Z`;
  const instant = new Date(date);
  if (!Number.isFinite(instant.getTime()) || instant.toISOString() !== date.replace("Z", ".000Z")) {
    throw new Error("The capture timestamp is not a valid UTC instant.");
  }
  if (typeof record.note !== "string" || !record.note.trim() || record.note.length > 500) {
    throw new Error("Provide a citation note of 1–500 characters.");
  }

  const id = createHash("sha256")
    .update(JSON.stringify([source.href, replay.href, record.note]))
    .digest("hex");
  const subject = `urn:archive-citation:sha256:${id}`;
  return [
    ["http://www.w3.org/1999/02/22-rdf-syntax-ns#type", `${ns}CreativeWork`],
    [`${ns}isBasedOn`, source.href],
    [`${ns}archivedAt`, replay.href],
    [`${ns}temporalCoverage`, JSON.stringify(date)],
    [`${ns}description`, JSON.stringify(record.note)],
    [`${ns}creativeWorkStatus`, JSON.stringify("Capture reference supplied; quote not verified")],
  ].map(([predicate, object]) => ({ subject, predicate, object }));
}

async function request(method, route, body, canExist = false) {
  const endpoint = new URL(process.env.DKG_API_URL || "http://127.0.0.1:9200");
  if (endpoint.protocol !== "http:" || endpoint.hostname !== "127.0.0.1" ||
      endpoint.username || endpoint.password || endpoint.pathname !== "/" ||
      endpoint.search || endpoint.hash) {
    throw new Error("This prototype requires a local DKG HTTP API at 127.0.0.1.");
  }
  const token = process.env.DKG_AUTH_TOKEN?.trim();
  if (!token) throw new Error("Set DKG_AUTH_TOKEN for your local node.");

  const response = await fetch(new URL(route, endpoint), {
    method,
    redirect: "error",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    if (canExist && (response.status === 409 ||
        (response.status === 400 && /already exists/i.test(await response.text())))) {
      return response;
    }
    throw new Error(`${method} ${route} returned HTTP ${response.status}.`);
  }
  return response;
}

export async function readCitation(assertion) {
  if (typeof assertion !== "string" || !/^citation-[a-f0-9]{64}$/.test(assertion)) {
    throw new Error("Use an assertion identifier returned by write-local.");
  }
  const response = await request("GET",
    `/api/knowledge-assets/${assertion}/wm/quads?contextGraphId=${contextGraphId}`);
  const result = await response.json();
  const quads = Array.isArray(result) ? result : (result.quads ?? result.triples ?? []);
  const subject = `urn:archive-citation:sha256:${assertion.slice("citation-".length)}`;
  const citation = quads.filter((quad) => quad.subject === subject);
  if (citation.length === 0) throw new Error("Citation record not found in Working Memory.");
  return { contextGraphId, assertion, subject, quads: citation };
}

async function submit(quads) {
  const assertion = `citation-${quads[0].subject.split(":").at(-1)}`;
  const assetPath = `/api/knowledge-assets/${assertion}`;
  await request("POST", "/api/context-graph/create",
    { id: contextGraphId, name: "Archive Citation Evidence" }, true);
  await request("POST", "/api/knowledge-assets", { contextGraphId, name: assertion }, true);
  await request("POST", `${assetPath}/wm/write`, { contextGraphId, quads });
  const { quads: returnedQuads } = await readCitation(assertion);
  const matches = quads.every((expected) => returnedQuads.some((actual) =>
    actual.subject === expected.subject && actual.predicate === expected.predicate &&
    actual.object === expected.object
  ));
  if (!matches) throw new Error("DKG did not return all expected citation values.");
  return { contextGraphId, assertion, subject: quads[0].subject, roundTripFacts: quads.length };
}

async function main() {
  const [, , command, file] = process.argv;
  if (!["preview", "write-local"].includes(command) || !file) {
    throw new Error("Usage: node archive-evidence.mjs <preview|write-local> <citation.json>");
  }
  const quads = citationQuads(JSON.parse(await readFile(file, "utf8")));
  const result = command === "write-local" ? await submit(quads) : quads;
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
