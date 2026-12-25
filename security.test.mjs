import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const dir = mkdtempSync(join(tmpdir(), "moody-security-"));
process.env.MOODY_DATA = dir;
const D = await import("./db.mjs");
const { trusted } = await import("./review.mjs");
const { addItem } = await import("./mcp.mjs");
const { renderPrint } = await import("./print.mjs");
after(() => { D.db.close(); rmSync(dir, { force: true, recursive: true }); });

const req = (headers, method = "POST") => ({ method, headers });

test("Requests reach the app only under its own names, and only from its own page when a browser says where they came from", () => {
  for (const ok of [
    { host: "moody.localhost" },                                         // an agent or curl: no Origin
    { host: "127.0.0.1:5230" },                                          // the export's own thumbnail warm-up and headless Chrome
    { host: "moody.localhost", origin: "http://moody.localhost" },
    { host: "moody.nightbrew", origin: "http://moody.nightbrew" },
    { host: "moody.cdxker.com", origin: "https://moody.cdxker.com" },
    { host: "127.0.0.1:5231", origin: "http://127.0.0.1:5231" },          // the Vite dev server's proxy
  ]) assert.equal(trusted(req(ok)), true, JSON.stringify(ok));
  for (const bad of [
    { host: "moody.localhost", origin: "https://evil.example" },          // another site's page posting here
    { host: "moody.localhost", origin: "null" },                          // a sandboxed frame or file://
    { host: "127.0.0.1:5230", origin: "http://moody.localhost" },
    { host: "evil.example" },                                            // a DNS name rebound to 127.0.0.1
    { host: "moody.cdxker.com.evil.example", origin: "https://moody.cdxker.com.evil.example" },
    {},
  ]) assert.equal(trusted(req(bad)), false, JSON.stringify(bad));
});

test("add_item only files the kinds the library knows, and print pages escape what they show", () => {
  assert.throws(() => addItem({ body: "a poem", kind: "<b>x</b>" }), /kind must be/);
  const it = addItem({ body: "a poem", kind: "poem", title: "<b>t</b>", board: "Print escape" });
  D.db.prepare("UPDATE items SET kind = ? WHERE id = ?").run("<i>odd</i>", it.id); // an old row with a stray kind
  const html = renderPrint("Print escape");
  assert.ok(!html.includes("<i>odd</i>") && html.includes("&lt;i&gt;odd&lt;/i&gt;"));
  assert.ok(!html.includes("<b>t</b>"));
});
