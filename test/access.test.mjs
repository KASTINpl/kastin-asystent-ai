import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "../backend/store.ts";
import { app } from "../backend/server.ts";
import { allProjects } from "../core/projects.mjs";
import { baseProfile } from "../core/profile.js";
test("multiple projects, private listings, access changes and administrator scope through HTTP", async (t) => {
  const store = openStore(":memory:"),
    base = await allProjects();
  const ids = ["alex", "sam", "tara", "ops"],
    tokens = {};
  for (const id of ids) tokens[id] = await store.addUser(id);
  await store.setAdmin("ops", true);
  const s = app({ store, base, model: null });
  await s.listen({ port: 0, host: "127.0.0.1" });
  t.after(async () => {
    await s.close();
    await store.close();
  });
  const api = (id, path, method = "GET", body) =>
    fetch("http://127.0.0.1:" + s.server.address().port + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + (tokens[id] || ""),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const projects = "/service/projects",
    studio = projects + "/pots",
    members = studio + "/members",
    sam = members + "/sam";
  const list = async (id) => (await api(id, projects)).json();
  for (const [who, id, source] of [
    ["alex", "pots", "studio"],
    ["alex", "repairs", "workshop"],
    ["sam", "plants", "garden"],
  ])
    assert.equal(
      (await api(who, projects, "POST", { id, name: id, source })).status,
      201,
    );
  assert.equal(
    (
      await api("alex", studio, "PUT", {
        tone: "Friendly",
        name: "Jo",
        body: "Private template {{answer}}",
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await api("alex", projects + "/repairs", "PUT", {
        tone: "Formal",
        name: "Kit",
      })
    ).status,
    200,
  );
  assert.deepEqual(
    (await list("alex")).projects.map((p) => [
      p.id,
      p.profile.name,
      p.profile.tone,
    ]),
    [
      ["pots", "Jo", "Friendly"],
      ["repairs", "Kit", "Formal"],
    ],
  );
  assert.deepEqual(
    (await list("sam")).projects.map((p) => p.id),
    ["plants"],
  );
  assert.equal((await list("ops")).projects.length, 3);
  assert.equal((await list("ops")).account.admin, true);
  const directory = await (await api("ops", "/service/accounts")).json();
  assert.deepEqual(
    directory.accounts.map((a) => a.id),
    ids.toSorted(),
  );
  assert.equal(directory.accounts[0].digest, undefined);
  assert.equal((await api("sam", "/service/accounts")).status, 403);
  assert.equal((await api("", members)).status, 401);
  assert.equal((await api("tara", members)).status, 404);
  assert.equal((await api("alex", sam, "PUT", { role: "viewer" })).status, 200);
  await store.reserve("2026-01-01", "pots", 10);
  await store.reserve("2026-01-01", "repairs", 10);
  assert.deepEqual(
    (await list("sam")).usage.map((r) => r.project),
    ["pots"],
  );
  assert.equal(
    (await api("sam", studio, "PUT", { tone: "Friendly" })).status,
    403,
  );
  assert.equal((await api("sam", members)).status, 403);
  assert.equal((await api("alex", sam, "PUT", { role: "admin" })).status, 400);
  assert.equal(
    (await api("alex", members + "/missing", "PUT", { role: "editor" })).status,
    400,
  );
  assert.equal(
    (await api("alex", members + "/alex", "PUT", { role: "editor" })).status,
    400,
  );
  assert.equal((await api("ops", sam, "PUT", { role: "editor" })).status, 200);
  assert.equal(
    (await api("sam", studio, "PUT", { name: "New guide" })).status,
    200,
  );
  assert.equal(
    (await api("sam", members + "/tara", "PUT", { role: "viewer" })).status,
    403,
  );
  assert.equal((await api("sam", sam, "DELETE")).status, 403);
  assert.equal(
    (await api("ops", studio, "PUT", { name: "Admin guide" })).status,
    200,
  );
  assert.equal((await api("alex", sam, "PUT", { role: "viewer" })).status, 200);
  assert.equal((await api("sam", studio, "PUT", {})).status, 403);
  assert.equal((await api("alex", sam, "DELETE")).status, 200);
  assert.equal((await api("sam", studio, "PUT", {})).status, 404);
  assert.deepEqual((await list("sam")).usage, []);
  assert.deepEqual(
    (await list("sam")).projects.map((p) => p.id),
    ["plants"],
  );
  assert.equal((await list("ops")).usage.length, 2);
  const publicData = await (await api("", "/service/widget/pots")).json();
  assert.equal(publicData.profile.name, "Admin guide");
  for (const k of ["owner", "access", "members", "subject", "body"])
    assert.ok(!(k in publicData) && !(k in publicData.profile));
  assert.equal(
    (await (await api("", "/projects.json")).json()).pots,
    undefined,
  );
  await store.setAdmin("ops", false);
  assert.equal((await list("ops")).projects.length, 0);
  assert.equal((await api("ops", studio, "PUT", {})).status, 404);
});
test("opening an existing owner database keeps settings and adds no implicit grants", async (t) => {
  const d = await mkdtemp(join(tmpdir(), "kastin-access-"));
  t.after(() => rm(d, { recursive: true, force: true }));
  const file = join(d, "settings.sqlite");
  const old = new DatabaseSync(file);
  old.exec(
    "CREATE TABLE users(id TEXT PRIMARY KEY,digest TEXT NOT NULL UNIQUE); CREATE TABLE projects(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), source TEXT NOT NULL,name TEXT NOT NULL,profile TEXT NOT NULL); INSERT INTO users VALUES('alex','old-hash');",
  );
  old
    .prepare("INSERT INTO projects VALUES(?,?,?,?,?)")
    .run(
      "pots",
      "alex",
      "studio",
      "Pots",
      JSON.stringify({ ...baseProfile(), name: "Original guide" }),
    );
  old.close();
  const db = openStore(file);
  await db.addUser("sam");
  assert.equal((await db.list("alex"))[0].profile.name, "Original guide");
  assert.deepEqual(await db.list("sam"), []);
  assert.equal(await db.admin("alex"), false);
  await db.share("alex", "pots", "sam", "viewer");
  await db.close();
  const again = openStore(file);
  try {
    assert.equal((await again.list("sam"))[0].access, "viewer");
  } finally {
    await again.close();
  }
});
