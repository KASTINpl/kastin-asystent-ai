import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readSpecText, parseSpec } from "../core/openapi.ts";
import { replySubject, buildReferences } from "../core/thread.ts";

const spec = readSpecText(
  readFileSync(new URL("../examples/workshop.json", import.meta.url), "utf8"),
);

test("catalog lists operations and response fields from a local schema", () => {
  const { endpoints } = parseSpec(spec);
  assert.deepEqual(
    endpoints.map((op) => op.key),
    ["GET /opening-hours", "POST /appointments"],
  );
  assert.deepEqual(endpoints[0].fields, ["opens", "closes"]);
});

test("replies keep one thread marker", () => {
  assert.equal(
    replySubject("Re: Opening hours [K7M2QX]", "K7M2QX"),
    "Re: Opening hours [K7M2QX]",
  );
});

test("a long reference chain keeps its root and latest parent", () => {
  const ids = Array.from({ length: 25 }, (_, i) => "<" + i + "@example.test>");
  const refs = buildReferences(ids, "<parent@example.test>");
  assert.equal(refs.length, 20);
  assert.equal(refs[0], ids[0]);
  assert.equal(refs.at(-1), "<parent@example.test>");
});

test("the read-only catalog drops writes and preserves the public fields", async () => {
  const { pickPublicFields } = await import("../core/public-fields.mjs");
  const catalog = parseSpec(spec, true);
  assert.deepEqual(
    catalog.endpoints.map((op) => op.key),
    ["GET /opening-hours"],
  );
  const record = { opens: "09:00", closes: "17:00", fixtureId: "demo" };
  assert.deepEqual(
    pickPublicFields(catalog, "GET /opening-hours", ["opens"], record),
    { opens: "09:00" },
  );
  assert.throws(() =>
    pickPublicFields(catalog, "GET /opening-hours", ["fixtureId"], record),
  );
  assert.throws(() =>
    pickPublicFields(catalog, "POST /appointments", [], record),
  );
  assert.throws(() =>
    pickPublicFields(catalog, "GET /opening-hours", ["opens"], { opens: {} }),
  );
});
