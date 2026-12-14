import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  mkdtemp,
  mkdir,
  cp,
  symlink,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { app } from "../backend/server.ts";
import { openStore } from "../backend/store.ts";
import { installationSources } from "../backend/sources.mjs";
import { allProjects } from "../core/projects.mjs";

async function directory(t) {
  const dir = await mkdtemp(join(tmpdir(), "kastin-public-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test("external catalogs publish selected fields and marked paragraphs only", async (t) => {
  const dir = await directory(t);
  await cp("demo/projects", dir + "/projects", { recursive: true });
  await mkdir(dir + "/public/api", { recursive: true });
  await writeFile(
    dir + "/public/api/studio.json",
    JSON.stringify({
      hours: "10:00",
      services: "Pottery",
      location: "Demo Town",
      extra: "Synthetic hidden value",
    }),
  );
  await writeFile(
    dir + "/public/studio.html",
    '<section id="cancellations" data-public-answer><p>&lt;test&gt;<i hidden>Synthetic hidden value</i></p></section><p>Synthetic hidden value</p>',
  );
  const config = await installationSources({ KASTIN_CATALOG_DIR: dir });
  const store = openStore(":memory:");
  const server = app({ ...config, store, model: null });
  await server.listen({ port: 0, host: "127.0.0.1" });
  t.after(async () => {
    await server.close();
    await store.close();
  });
  const get = (path) =>
    fetch("http://127.0.0.1:" + server.server.address().port + path);
  const fields = await (await get("/api/studio.json")).json();
  assert.deepEqual(fields, {
    hours: "10:00",
    services: "Pottery",
    location: "Demo Town",
  });
  assert.doesNotMatch(
    await (await get("/projects.json")).text(),
    /Synthetic hidden value/,
  );
  const page = await (await get("/studio.html")).text();
  assert.match(page, /&lt;test&gt;/);
  assert.doesNotMatch(page, /Synthetic hidden value|<test>/);
  for (const path of [
    "/.env",
    "/api/other.json",
    "/projects/studio.json",
    "/panel.html",
    "/backend/store.ts",
  ])
    assert.equal((await get(path)).status, 404);
  await assert.rejects(config.sources.load("/other"));
});

test("static output excludes server adapters, unlisted files and extra source fields", async (t) => {
  const dir = await directory(t);
  for (const name of [
    "core",
    "dashboard",
    "web-chat",
    "demo",
    "scripts",
    "package.json",
  ])
    await cp(name, join(dir, name), { recursive: true });
  await symlink(process.cwd() + "/node_modules", dir + "/node_modules", "dir");
  await writeFile(dir + "/demo/private.txt", "Synthetic hidden value");
  await writeFile(dir + "/demo/api/extra.json", "{}");
  const file = dir + "/demo/api/studio.json";
  const record = JSON.parse(await readFile(file));
  await writeFile(
    file,
    JSON.stringify({ ...record, internalNote: "Synthetic hidden value" }),
  );
  await promisify(execFile)(process.execPath, ["scripts/build-site.mjs"], {
    cwd: dir,
  });
  const files = await readdir(dir + "/dist", { recursive: true });
  for (const file of [
    "private.txt",
    "api/extra.json",
    "manage.html",
    "server.ts",
  ])
    assert.ok(!files.includes(file));
  for (const name of [
    "api/studio.json",
    "workspace.js",
    "chat-adapter.js",
    "widget.js",
    "panel.js",
  ])
    assert.doesNotMatch(
      await readFile(dir + "/dist/" + name, "utf8"),
      /Synthetic hidden value|\/service\/|Authorization:/,
    );
  assert.ok(!(await readdir(dir + "/build/self-host")).includes("panel.html"));
  assert.match(
    await readFile(dir + "/build/self-host/chat-adapter.js", "utf8"),
    /\/service\/classify/,
  );
});

test("SQLite handles concurrent usage reservations and mail claims", async (t) => {
  const store = openStore(":memory:");
  t.after(() => store.close());
  const base = await allProjects();
  await store.addUser("alex");
  await store.create(
    "alex",
    { id: "one", name: "One", source: "studio" },
    base,
  );
  const calls = await Promise.all(
    Array.from({ length: 10 }, () => store.reserve("2026-01-01", "one", 2)),
  );
  assert.equal(calls.filter(Boolean).length, 2);
  assert.deepEqual(
    await Promise.all([store.claim("test"), store.claim("test")]),
    [true, false],
  );
  assert.equal(await store.receipt("test"), "pending");
});
