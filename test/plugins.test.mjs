import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, cp, rm, writeFile, symlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { app, installation } from "../backend/server.ts";
import { loadPlugins } from "../backend/extensions.ts";
import { openStore } from "../backend/store.ts";
import { allProjects } from "../core/projects.mjs";

async function folder(t) {
  const root = await mkdtemp(join(tmpdir(), "kastin-plugin-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test("external plugin inherits authentication, revocation and model limits", async (t) => {
  const dir = await folder(t);
  const filename = join(dir, "entry.ts");
  await cp("examples/plugin.ts", filename);
  await cp("demo/projects", dir + "/projects", { recursive: true });
  await cp("demo/studio.html", dir + "/public/studio.html", {
    recursive: true,
  });
  const env = {
    KASTIN_CATALOG_DIR: dir,
    KASTIN_DB: join(dir, "settings.sqlite"),
    KASTIN_PLUGINS: JSON.stringify([filename]),
    KASTIN_PROVIDER: "plugin:opening-hours",
    KASTIN_DAILY_LIMIT: "1",
  };
  const store = openStore(env.KASTIN_DB);
  t.after(() => store.close());
  const alex = await store.addUser("alex"),
    sam = await store.addUser("sam");
  await store.create(
    "alex",
    { id: "pots", source: "studio", name: "Pots" },
    await allProjects(),
  );
  const server = await installation(env);
  t.after(() => server.close());
  const path = "/extensions/opening-hours/projects/pots";
  const get = (token) =>
    server.inject({ url: path, headers: { authorization: "Bearer " + token } });
  assert.equal((await get("bad")).statusCode, 401);
  assert.deepEqual((await get(alex)).json(), { id: "pots", access: "owner" });
  assert.equal((await get(sam)).statusCode, 404);
  await store.share("alex", "pots", "sam", "viewer");
  assert.deepEqual((await get(sam)).json(), { id: "pots", access: "viewer" });
  await store.share("alex", "pots", "sam", null);
  assert.equal((await get(sam)).statusCode, 404);
  const classify = () =>
    server.inject({
      method: "POST",
      url: "/service/classify",
      payload: { project: "pots", question: "Open today?" },
    });
  assert.deepEqual((await classify()).json(), { title: "Opening hours" });
  assert.equal((await classify()).statusCode, 429);
  assert.equal((await server.inject("/entry.ts")).statusCode, 404);
  assert.equal((await server.inject("/service/projects")).statusCode, 401);
  const spec = server.swagger();
  assert.ok(spec.paths["/service/projects"].post.responses[201]);
  assert.deepEqual(spec.paths["/service/projects"].get.security, [
    { account: [] },
  ]);
  assert.doesNotMatch(
    JSON.stringify(spec),
    /opening-hours|extensions|entry\.ts/,
  );
});

test("plugin loading is explicit, versioned and outside the public tree", async (t) => {
  const dir = await folder(t),
    file = join(dir, "extension.mjs");
  assert.deepEqual(await loadPlugins(), []);
  await assert.rejects(loadPlugins('["relative.mjs"]'));
  await symlink(resolve("examples/plugin.ts"), join(dir, "link.ts"));
  await assert.rejects(loadPlugins(JSON.stringify([join(dir, "link.ts")])));
  await writeFile(
    file,
    "export default {apiVersion:1,id:'check',async routes(){}}",
  );
  await assert.rejects(loadPlugins(JSON.stringify([file, file])));
  const bad = join(dir, "bad.mjs");
  await writeFile(
    bad,
    "export default {apiVersion:2,id:'check',async routes(){}}",
  );
  await assert.rejects(loadPlugins(JSON.stringify([bad])));
});

test("plugin failures are redacted and classifier output must match an approved topic", async (t) => {
  const store = openStore(":memory:"),
    base = await allProjects(),
    token = await store.addUser("alex");
  const server = app({
    store,
    base,
    model: async () => ({
      title: "synthetic hidden value",
      input: 0,
      output: 0,
    }),
    plugins: [
      {
        apiVersion: 1,
        id: "test",
        async routes(api) {
          api.get("/fail", async () => {
            throw Error("synthetic hidden value");
          });
        },
      },
    ],
  });
  t.after(async () => {
    await server.close();
    await store.close();
  });
  const failure = await server.inject({
    url: "/extensions/test/fail",
    headers: { authorization: "Bearer " + token },
  });
  assert.equal(failure.statusCode, 500);
  assert.doesNotMatch(failure.body, /synthetic hidden/);
  const result = await server.inject({
    method: "POST",
    url: "/service/classify",
    payload: { project: "studio", question: "Hours?" },
  });
  assert.equal(result.statusCode, 502);
  assert.doesNotMatch(result.body, /synthetic hidden/);
});

test("plugin classification is opt-in and schema validation rejects invalid JSON fields", async (t) => {
  const dir = await folder(t);
  const filename = join(dir, "entry.mjs");
  await writeFile(
    filename,
    'export default {apiVersion:1,id:"test",async classify(){throw Error("unexpected call")}}',
  );
  const store = openStore(":memory:");
  const server = app({
    store,
    base: await allProjects(),
    plugins: await loadPlugins(JSON.stringify([filename])),
  });
  t.after(async () => {
    await server.close();
    await store.close();
  });
  const token = await store.addUser("alex");
  const headers = { authorization: "Bearer " + token };
  const post = (payload) =>
    server.inject({
      method: "POST",
      url: "/service/projects",
      headers,
      payload,
    });
  const valid = { id: "pots", source: "studio", name: "Studio" };
  assert.equal((await post({ ...valid, apiKey: "fictional" })).statusCode, 400);
  assert.equal((await post({ ...valid, name: 42 })).statusCode, 400);
  assert.equal(
    (await post({ ...valid, name: "x".repeat(9000) })).statusCode,
    413,
  );
  assert.equal((await post(valid)).statusCode, 201);
  assert.equal((await post(valid)).statusCode, 409);
  assert.equal(
    (
      await server.inject({
        method: "POST",
        url: "/service/classify",
        payload: { project: "pots", question: "Open?" },
      })
    ).statusCode,
    503,
  );
  assert.equal((await server.inject("/runtime.json")).json().model, false);
});
