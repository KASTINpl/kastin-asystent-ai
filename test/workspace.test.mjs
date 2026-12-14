import { test } from "node:test";
import assert from "node:assert/strict";
import { allProjects, compileProject } from "../core/projects.mjs";
import { formatAnswer, pickTopic } from "../core/answers.js";
import { profile, baseProfile } from "../core/profile.js";
import { openStore } from "../backend/store.ts";
import { app } from "../backend/server.ts";
import { provider } from "../backend/providers.mjs";
import { makeReply } from "../backend/mail.mjs";
import { publicIP, publicGet, sourceReader } from "../backend/sources.mjs";
const base = await allProjects(),
  studio = base.studio;
test("three independent catalogs include a list and a verified public page section", async () => {
  assert.equal(Object.keys(base).length, 3);
  assert.equal(base.garden.name, "Fern Room");
  const t = pickTopic(studio, "What is the price on Saturday?");
  assert.match(
    formatAnswer(t, [
      { class: "Wheel", time: "10", price: "45", internalNote: "hidden" },
    ]),
    /^Wheel · 10 · 45\.$/,
  );
  assert.match(formatAnswer(t, []), /no matching/);
  assert.throws(() => formatAnswer(t, [{}]));
  const section = pickTopic(studio, "Can I cancel?");
  assert.match(section.answer, /48 hours/);
  assert.equal(section.source, "/studio.html#cancellations");
  await assert.rejects(
    compileProject({
      id: "bad",
      name: "Bad",
      spec: "studio.openapi.json",
      topics: [{ title: "Bad", terms: ["x"], section: "/studio.html#missing" }],
    }),
  );
});
test("remote reads use approved paths, scalar fields and public addresses", async () => {
  for (const a of [
    "127.0.0.1",
    "169.254.169.254",
    "::1",
    "fc00::1",
    "::ffff:7f00:1",
  ])
    assert.equal(publicIP(a), false);
  assert.throws(() => publicGet(new URL("http://example.org")));
  assert.throws(() => publicGet(new URL("https://127.0.0.1")));
  const r = sourceReader(
    base,
    { studio: "https://studio.example.org" },
    async (url) => {
      assert.equal(url.pathname, "/api/saturday.json");
      return [{ class: "A", time: "B", price: "C", internalNote: "hidden" }];
    },
  );
  assert.deepEqual(await r.load("/api/saturday.json"), [
    { class: "A", time: "B", price: "C" },
  ]);
});
test("owners can create and edit their projects and cannot set provider credentials", async (t) => {
  const s = openStore(":memory:"),
    a = await s.addUser("alex"),
    b = await s.addUser("sam"),
    sv = app({
      store: s,
      base,
      model: async () => ({ title: "Services", input: 10, output: 2 }),
      dailyLimit: 1,
    });
  await sv.listen({ port: 0, host: "127.0.0.1" });
  t.after(async () => {
    await sv.close();
    await s.close();
  });
  const api = async (path, key, method = "GET", body) =>
    fetch("http://127.0.0.1:" + sv.server.address().port + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + key,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  assert.equal((await api("/service/projects", "bad")).status, 401);
  assert.equal(
    (
      await api("/service/projects", a, "POST", {
        id: "my-studio",
        name: "My studio",
        source: "studio",
      })
    ).status,
    201,
  );
  assert.deepEqual(
    (await (await api("/service/projects", b)).json()).projects,
    [],
  );
  assert.equal(
    (await api("/service/projects/my-studio", b, "PUT", { tone: "Formal" }))
      .status,
    404,
  );
  assert.equal(
    (
      await api("/service/projects/my-studio", a, "PUT", {
        apiKey: "fictional",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await api("/service/projects/my-studio", a, "PUT", {
        tone: "Formal",
        subject: "Project {{topic}}",
      })
    ).status,
    200,
  );
  const c = await (await api("/projects.json", "")).json();
  assert.equal(c["my-studio"], undefined);
  const widget = await (await api("/service/widget/my-studio", "")).json();
  assert.equal(widget.profile.tone, "Formal");
  assert.equal(widget.profile.subject, undefined);
  const payload = { project: "my-studio", question: "Synthetic question" };
  assert.equal(
    (await api("/service/classify", "", "POST", payload)).status,
    200,
  );
  assert.equal(
    (await api("/service/classify", "", "POST", payload)).status,
    429,
  );
  assert.equal(
    (await (await api("/service/projects", a)).json()).usage[0].input,
    10,
  );
});
test("installation provider receives no files, tools, project key or transcript", async () => {
  let body;
  const fn = provider(
    {
      KASTIN_PROVIDER: "openai",
      OPENAI_API_KEY: "fictional",
      KASTIN_MODEL: "test",
    },
    async (url, init) => {
      body = JSON.parse(init.body);
      return Response.json({
        output: [{ content: [{ type: "output_text", text: "0" }] }],
        usage: { input_tokens: 6, output_tokens: 1 },
      });
    },
  );
  assert.deepEqual(await fn("Example?", ["Price"]), {
    title: "Price",
    input: 6,
    output: 1,
  });
  assert.equal(body.store, false);
  assert.equal(body.tools, undefined);
  assert.equal(body.input, "Example?");
  assert.equal(provider({}), null);
  assert.throws(() => provider({ KASTIN_PROVIDER: "openai" }));
});
test("mail replies use the project template and skip automated or unapproved mail", async () => {
  const text =
    "From: visitor@example.org\r\nTo: bot@example.org\r\nMessage-ID: <sample@example.org>\r\nSubject: Saturday classes\r\n\r\nWhat is the price?";
  const config = {
    bot: "bot@example.org",
    allow: ["visitor@example.org"],
    profile: profile({ ...baseProfile(), body: "Studio reply: {{answer}}" }),
    project: studio,
    load: async () => [{ class: "Wheel", time: "10", price: "45" }],
  };
  const r = await makeReply(Buffer.from(text), config);
  assert.match(r.text, /Studio reply: Wheel/);
  assert.equal(r.inReplyTo, "<sample@example.org>");
  assert.equal(r.to, "visitor@example.org");
  assert.equal(
    await makeReply(Buffer.from(text), { ...config, allow: [] }),
    null,
  );
  assert.equal(
    await makeReply(
      Buffer.from("Auto-Submitted: auto-replied\r\n" + text),
      config,
    ),
    null,
  );
  assert.throws(() => profile({ subject: "One\nTwo" }));
});

test("classification requires a question only and rejects attachments before model use", async (t) => {
  const store = openStore(":memory:");
  let calls = 0;
  const server = app({
    store,
    base,
    model: async () => {
      calls++;
      return { title: null, input: 1, output: 1 };
    },
  });
  await server.listen({ port: 0, host: "127.0.0.1" });
  t.after(async () => {
    await server.close();
    await store.close();
  });
  const classify = (body) =>
    fetch(
      "http://127.0.0.1:" + server.server.address().port + "/service/classify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
  const question = { project: "studio", question: "Hours?" };
  for (const invalid of [
    { ...question, image: "synthetic" },
    { ...question, question: " " },
    { ...question, question: "a".repeat(401) },
  ])
    assert.equal((await classify(invalid)).status, 400);
  assert.equal(calls, 0);
  assert.equal((await classify(question)).status, 200);
  assert.equal(calls, 1);
});
