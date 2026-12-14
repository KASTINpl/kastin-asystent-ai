import { test } from "node:test";
import assert from "node:assert/strict";
import { installation } from "../backend/server.ts";
import { installationStore } from "../backend/store.ts";

test("Fastify and CLI share PostgreSQL and enforce grants", async (t) => {
  assert.equal(
    process.env.KASTIN_TEST_POSTGRES,
    "1",
    "Use a disposable test database",
  );
  const env = {
    DATABASE_URL: process.env.DATABASE_URL,
    DATABASE_TLS: process.env.DATABASE_TLS,
    KASTIN_DATABASE: "postgres",
  };
  const app = await installation(env);
  t.after(() => app.close());
  const store = await installationStore(env);
  t.after(() => store.close());
  const origin = await app.listen({ host: "127.0.0.1", port: 0 });
  const api = (path, token, method = "GET", body) =>
    fetch(origin + path, {
      method,
      redirect: "manual",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + (token || ""),
      },
      body: body && JSON.stringify(body),
    });
  const owner = await store.addUser("alex"),
    member = await store.addUser("sam");
  const projects = "/service/projects",
    id = projects + "/pots",
    grant = id + "/members/sam";
  for (const path of [
    "/admin",
    "/admin/init",
    "/upload",
    "/panel.html",
    "/.env",
    "/api/users",
  ])
    assert.equal((await api(path)).status, 404, path);
  assert.equal((await api(projects)).status, 401);
  assert.equal(
    (
      await api(projects, owner, "POST", {
        id: "pots",
        name: "Pots",
        source: "studio",
      })
    ).status,
    201,
  );
  assert.equal(
    (await api(grant, owner, "PUT", { role: "editor" })).status,
    200,
  );
  assert.equal(
    (await api(id, member, "PUT", { name: "Guide", body: "Hidden {{answer}}" }))
      .status,
    200,
  );
  assert.equal((await api(id + "/members", member)).status, 403);
  const widget = await (await api("/service/widget/pots")).json();
  assert.equal(widget.profile.name, "Guide");
  assert.ok(!JSON.stringify(widget).includes("Hidden"));
  const calls = await Promise.all(
    Array.from({ length: 8 }, () => store.reserve("2026-01-01", "pots", 2)),
  );
  assert.equal(calls.filter(Boolean).length, 2);
  await store.tokens("2026-01-01", "pots", 4, 1);
  assert.equal((await (await api(projects, member)).json()).usage[0].input, 4);
  assert.equal((await api(grant, owner, "DELETE")).status, 200);
  assert.equal((await api(id, member, "PUT", {})).status, 404);
  await store.setAdmin("sam", true);
  assert.equal(
    (await (await api("/service/accounts", member)).json()).accounts.length,
    2,
  );
  assert.equal(await store.claim("synthetic"), true);
  assert.equal(await store.claim("synthetic"), false);
  await store.delivered("synthetic");
  assert.equal(await store.receipt("synthetic"), "sent");
});
