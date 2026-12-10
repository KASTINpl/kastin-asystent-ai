import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

let browser;
let server;
let base = process.env.DEMO_URL;
before(async () => {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || undefined,
  });
  if (base) return;
  const root = path.resolve("dist");
  server = createServer(async (req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    const file = path.resolve(
      root,
      "." + (pathname === "/" ? "/index.html" : pathname),
    );
    const mime = {
      ".html": "text/html",
      ".js": "text/javascript",
      ".mjs": "text/javascript",
      ".css": "text/css",
      ".json": "application/json",
    };
    if (!file.startsWith(root + path.sep)) return res.writeHead(404).end();
    try {
      const body = await readFile(file);
      res
        .writeHead(200, {
          "Content-Type":
            mime[path.extname(file)] || "application/octet-stream",
        })
        .end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + server.address().port;
});
after(async () => {
  await browser?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
});

test("questions stay in the widget and reload clears the conversation", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.goto(base);
    const frame = page.frameLocator("#preview");
    await frame.getByRole("button", { name: "Opening hours" }).waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    const requests = [];
    page.on("request", (req) => requests.push(req.url()));
    await frame.getByRole("button", { name: "Opening hours" }).click();
    await frame.getByText("Tuesday to Saturday, 09:00 to 17:00.").waitFor();
    const source = frame.getByRole("link", { name: /Source/ });
    assert.equal(await source.getAttribute("href"), "/api/workshop.json");
    await frame
      .getByLabel("Ask a question")
      .fill("Unique synthetic unknown topic");
    await frame.getByLabel("Ask a question").press("Enter");
    await frame.getByText(/Please choose one/).waitFor();
    assert.deepEqual(requests, []);
    assert.deepEqual(await page.context().storageState(), {
      cookies: [],
      origins: [],
    });
    await page.reload();
    await frame.getByRole("button", { name: "Opening hours" }).waitFor();
    assert.equal(
      await frame.getByText("Unique synthetic unknown topic").count(),
      0,
    );
  } finally {
    await page.close();
  }
});

test("public demo login, example threads and sign-out", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(base + "/panel.html");
    await page.getByLabel("Login", { exact: true }).fill("visitor");
    await page.getByLabel("Password").fill("demo");
    await page.getByRole("button", { name: "Enter demo panel" }).click();
    await page
      .getByRole("alert")
      .getByText("Use demo for both fields.")
      .waitFor();
    await page.getByLabel("Login", { exact: true }).fill("demo");
    await page.getByLabel("Password").fill("demo");
    await page.getByRole("button", { name: "Enter demo panel" }).click();
    await page.getByRole("button", { name: /Pottery workshops/ }).click();
    await page.getByText("Which classes do you offer?").waitFor();
    await page.getByRole("button", { name: "Leave demo" }).click();
    assert.ok(await page.getByLabel("Password").isVisible());
  } finally {
    await page.close();
  }
});

test("the script embed opens studio data and closes with Escape", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(base + "/studio.html");
    await page.getByRole("button", { name: "Open chat" }).click();
    const frame = page.frameLocator("dialog iframe");
    await frame.getByRole("button", { name: "Services" }).click();
    await frame.getByText(/Hand-building classes/).waitFor();
    await page.getByRole("button", { name: "Close chat" }).focus();
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("dialog").isVisible(), false);
  } finally {
    await page.close();
  }
});
