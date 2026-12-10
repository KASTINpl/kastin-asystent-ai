import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { allProjects } from "../src/projects.mjs";
import { openStore } from "../service/store.mjs";
import { app } from "../service/server.mjs";

test("independent account sessions share, edit and revoke a website project", async (t) => {
  const store = openStore(":memory:"),
    base = await allProjects(),
    tokens = {};
  for (const id of ["alex", "tara", "ops"]) tokens[id] = store.addUser(id);
  store.setAdmin("ops", true);
  const server = app({ store, base, model: null });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise((ok) => server.close(ok));
    store.db.close();
  });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || undefined,
  });
  t.after(() => browser.close());
  const origin = "http://127.0.0.1:" + server.address().port;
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
  const click = (p, name) =>
    p.getByRole("button", { name, exact: true }).click();
  for (const [id, source] of [
    ["my-studio", "studio"],
    ["my-shop", "workshop"],
  ]) {
    await a.getByLabel("Project ID", { exact: true }).fill(id);
    await a.getByLabel("Project name").fill(id);
    await a.getByLabel("Approved source catalog").selectOption(source);
    await click(a, "Create project");
    await a.getByText(id + " · " + id + " · Owner", { exact: true }).waitFor();
  }
  await a.getByText("my-studio · my-studio · Owner").click();
  await a.getByText("Manage project access", { exact: true }).last().click();
  const grant = async (role) => {
    const form = a.locator("details[open] details[open]");
    await form.getByLabel("Account ID").fill("tara");
    await form.getByLabel("Access level").selectOption(role);
    await form.getByRole("button", { name: "Save access" }).click();
    await form
      .getByText(
        "tara · " + (role === "viewer" ? "Read only" : "Read and write"),
        { exact: true },
      )
      .waitFor();
  };
  await grant("viewer");
  await click(v, "Refresh access");
  await v.getByText("my-studio · my-studio · Read only").click();
  assert.equal(await v.getByLabel("Assistant name").count(), 0);
  assert.equal(await v.getByText("my-shop", { exact: false }).count(), 0);
  await grant("editor");
  await click(v, "Refresh access");
  await v.getByText("my-studio · my-studio · Read and write").click();
  await v.getByLabel("Assistant name").fill("Clay tutor");
  await click(v, "Apply project settings");
  await v.getByText("Project settings applied.").waitFor();
  const widget = await browser.newPage();
  await widget.goto(origin + "/widget.html?site=my-studio");
  await widget.getByText(/Clay tutor ·/).waitFor();
  await widget.goto(origin + "/widget.html?site=my-shop");
  await widget.getByText(/Studio guide ·/).waitFor();
  await grant("viewer");
  await v.getByLabel("Assistant name").fill("Old form");
  await click(v, "Apply project settings");
  await v.getByText("Your role does not allow this action").waitFor();
  await click(a, "Remove tara");
  await a.getByText("Access removed for tara.").waitFor();
  await click(v, "Refresh access");
  await v.getByText(/No projects yet/).waitFor();
  await click(admin, "Refresh access");
  await admin.getByText("my-studio · my-studio · Administrator").waitFor();
  await admin.getByText("my-shop · my-shop · Administrator").waitFor();
  await admin.getByText("Account directory", { exact: true }).click();
  await admin.getByText("alex · User · Projects owned: 2").waitFor();
});
