# Archive citation evidence for DKG Working Memory

## Problem and workflow

A research agent can save a page URL and a claim without retaining which archived revision it used. A reader who returns later may see a changed page and be unable to retrace the citation. This integration lets an agent keep the exact capture with the note that cites it and retrieve both during a later review.

An archive tool or a researcher supplies the original URL, exact Wayback replay URL, and a short note. The CLI checks that the replay URL embeds the same source and a valid UTC capture time, writes a private DKG Working Memory assertion, and returns its ID. A stdio MCP client uses that ID to retrieve the record while revising a wiki article or checking a research note. The record explicitly marks quotation verification as pending.

## DKG v10 interfaces

The integration uses one Context Graph and one named Working Memory assertion per citation. Identical input produces the same ID. RDF predicates preserve the source URL, archive link, time, note, and status alongside the record type. The CLI calls the public HTTP API to create the Context Graph and Knowledge Asset, write the assertion, and read its quads back. The MCP tool only reads quads by assertion ID.

The DKG URL is restricted to an HTTP listener on `127.0.0.1`. The process receives the local node token through its environment and does not include it in package output. The integration makes no request to the source or capture URL. Archive and source URLs are stored as data in the node, so researchers should supply URLs appropriate for their private research workspace.

## Promotion path

A reviewer can retrieve the capture, check that the cited words and intended scope match, and record their evidence separately. A later integration could use the resulting evidence and the project's Curator approval to SHARE it with collaborators. Any eventual PUBLISH operation and downstream context oracle would reference the approved Knowledge Asset and its UAL, preserving the original URL and capture timestamp. This version exposes neither operation.

## Evidence and remaining submission work

The test suite exercises capture validation and runs a real MCP client against DKG 10.1.3. It retrieves all six expected facts and distinguishes a missing record from success. After restarting the test node, an existing citation remained unavailable until we wrote it again. A registry submission still needs an installable registry package, a public demo, and a named maintainer's six-month support commitment.
