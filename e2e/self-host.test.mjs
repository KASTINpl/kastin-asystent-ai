import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { allProjects } from "../core/projects.mjs";
import { openStore } from "../backend/store.ts";
import { app } from "../backend/server.ts";

test("independent account sessions share, edit and revoke a website project", async (t) => {
  const store = openStore(":memory:"),
    base = await allProjects(),
    tokens = {};
  for (const id of ["alex", "tara", "ops"])
    tokens[id] = await store.addUser(id);
  await store.setAdmin("ops", true);
  const server = app({ store, base, model: null });
  await server.listen({ port: 0, host: "127.0.0.1" });
  t.after(async () => {
    await server.close();
    await store.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || undefined,
  });
  t.after(() => browser.close());
  const origin = "http://127.0.0.1:" + server.server.address().port;
  const login = async (id) => {
    const p = await browser.newPage();
    await p.goto(origin + "/manage.html");
    await p.getByLabel("Account access token").fill(tokens[id]);
    await p.getByRole("button", { name: "Open my projects" }).click();
    await p.getByText("Signed in as " + id, { exact: false }).waitFor();
    return p;
  };
  const a = await login("alex"),
    v = await login("tara"),
    admin = await login("ops");
  const tab = (p, name) => p.getByRole("button", { name, exact: true }).click();
  const selectProject = async (p, role) => {
    await p.getByLabel("Active project").selectOption("my-studio");
    await p.getByText("Current access: " + role, { exact: false }).waitFor();
  };
  for (const [id, source] of [
    ["my-studio", "studio"],
    ["my-shop", "workshop"],
  ]) {
    await tab(a, "Users and projects");
    await a.getByLabel("Project ID", { exact: true }).fill(id);
    await a.getByLabel("Project name").fill(id);
    await a.getByLabel("Approved source catalog").selectOption(source);
    await tab(a, "Create project");
    await a.getByText('data-site="' + id + '"', { exact: false }).waitFor();
  }
  await selectProject(a, "Owner");
  await tab(a, "Project access");
  const grant = async (role) => {
    await a.getByLabel("Account ID").fill("tara");
    await a.getByLabel("Access level").selectOption(role);
    await tab(a, "Save access");
    await a
      .getByText(
        "tara · " + (role === "viewer" ? "Read only" : "Read and write"),
        { exact: true },
      )
      .waitFor();
  };
  await grant("viewer");
  await tab(v, "Refresh access");
  await selectProject(v, "Read only");
  await tab(v, "Project settings");
  assert.equal(await v.getByLabel("Assistant name").count(), 0);
  assert.equal(await v.getByText("my-shop", { exact: false }).count(), 0);
  await grant("editor");
  await tab(v, "Refresh access");
  await selectProject(v, "Read and write");
  await v.getByLabel("Assistant name").fill("Clay tutor");
  await tab(v, "Apply project settings");
  await v.getByText("Project settings applied.").waitFor();
  await v
    .frameLocator("iframe")
    .getByText(/Clay tutor ·/)
    .waitFor();
  const widget = await browser.newPage();
  await widget.goto(origin + "/widget.html?site=my-studio");
  await widget.getByText(/Clay tutor ·/).waitFor();
  await widget.goto(origin + "/widget.html?site=my-shop");
  await widget.getByText(/Studio guide ·/).waitFor();
  await grant("viewer");
  await v.getByLabel("Assistant name").fill("Old form");
  await tab(v, "Apply project settings");
  await v.getByText("Your role does not allow this action").waitFor();
  await tab(a, "Remove tara");
  await a.getByText("Access removed for tara.").waitFor();
  await tab(v, "Refresh access");
  await v.getByText(/No accessible projects/).waitFor();
  await tab(admin, "Refresh access");
  await admin
    .getByRole("button", { name: "my-studio · my-studio · Administrator" })
    .waitFor();
  await admin
    .getByRole("button", { name: "my-shop · my-shop · Administrator" })
    .waitFor();
  await admin.getByText("Account directory", { exact: true }).click();
  await admin.getByText("alex · User · Projects owned: 2").waitFor();
  await tab(admin, "Sign out");
  await admin.getByLabel("Account access token").waitFor();
  assert.equal(await admin.getByText(/my-studio/).count(), 0);
});

test("retry uses current model consent and keeps a draft typed during a request", async (t) => {
  const store = openStore(":memory:"),
    base = await allProjects();
  let calls = 0;
  let release;
  const wait = new Promise((resolve) => {
    release = resolve;
  });
  const server = app({
    store,
    base,
    model: async () => {
      calls++;
      await wait;
      throw Error("Synthetic outage");
    },
  });
  await server.listen({ port: 0, host: "127.0.0.1" });
  t.after(async () => {
    release();
    await server.close();
    await store.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || undefined,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(
    "http://127.0.0.1:" +
      server.server.address().port +
      "/widget.html?site=studio",
  );
  const field = page.locator("#question"),
    consent = page.locator("#use-model");
  await consent.check();
  await page.setViewportSize({ width: 750, height: 98 });
  await page.waitForFunction(() => document.body.clientHeight === 98);
  const check = await consent.boundingBox();
  const options = await page.locator(".chat-options").boundingBox();
  assert.ok(options.y >= 0 && options.y + options.height <= 98);
  assert.ok(
    check.y >= options.y &&
      check.y + check.height <= options.y + options.height,
  );
  await field.fill("What services do you offer?");
  const request = page.waitForRequest("**/service/classify");
  await page.locator("#send").click();
  await request;
  await field.fill("A new draft");
  release();
  const retry = page.getByRole("button", { name: "Try again" });
  await retry.waitFor();
  assert.equal(await field.inputValue(), "A new draft");
  await consent.uncheck();
  await retry.click();
  await page.getByText(/Hand-building classes/).waitFor();
  assert.equal(calls, 1);
  assert.equal(await field.inputValue(), "A new draft");
  assert.equal(await page.locator(".visitor").count(), 1);
});
