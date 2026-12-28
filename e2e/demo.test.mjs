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
      ".png": "image/png",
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
    await frame
      .getByRole("button", { name: "What time can I drop by?" })
      .waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    const requests = [];
    page.on("request", (req) => requests.push(req.url()));
    await frame
      .getByRole("button", { name: "What time can I drop by?" })
      .click();
    await frame.getByText("Wednesday to Sunday, 10:00 to 18:00.").waitFor();
    const source = frame.getByRole("link", { name: /Source/ });
    assert.equal(await source.getAttribute("href"), "/api/studio.json");
    await frame.getByLabel("Ask a question").fill("Do you offer parking?");
    await frame.getByLabel("Ask a question").press("Enter");
    await frame.getByText(/This demo only answers/).waitFor();
    await frame
      .getByRole("button", { name: "How much is a wheel lesson?" })
      .click();
    await frame
      .getByRole("log")
      .getByText("How much is a wheel lesson?")
      .waitFor();
    await frame.getByText(/Wheel basics · Saturday 10:00/).waitFor();
    await frame.getByLabel("Ask a question").fill("Can I get my money back?");
    await frame.getByLabel("Ask a question").press("Enter");
    await frame.getByText(/48 hours/).waitFor();
    assert.deepEqual(requests, []);
    assert.deepEqual(await page.context().storageState(), {
      cookies: [],
      origins: [],
    });
    await page.reload();
    await frame
      .getByRole("button", { name: "What time can I drop by?" })
      .waitFor();
    assert.equal(await frame.getByText("Do you offer parking?").count(), 0);
  } finally {
    await page.close();
  }
});

test("each demo accepts only its listed questions, by click or keyboard", async () => {
  const page = await browser.newPage();
  try {
    for (const [site, count] of [
      ["studio", 5],
      ["garden", 3],
      ["workshop", 3],
    ]) {
      await page.goto(base + "/widget.html?site=" + site);
      const choices = page
        .getByRole("group", { name: "Available demo questions" })
        .getByRole("button");
      await choices.first().waitFor();
      assert.equal(await choices.count(), count);
      const input = page.getByLabel("Ask a question");
      const reply = page.getByRole("log").locator(".reply").last();
      for (const button of await choices.all()) {
        const question = await button.innerText();
        await button.click();
        await reply.getByRole("link").waitFor();
        const expected = await reply.textContent();
        await input.fill(" " + question.toLowerCase() + " ");
        await input.press("Enter");
        assert.equal(await reply.textContent(), expected);
      }
      for (const unknown of [
        "Do you offer parking?",
        "Is there parking?",
        "hours",
        "What is the price and can I cancel?",
        site === "studio" ? "Can you fix my bike?" : "Can I get my money back?",
      ]) {
        await input.fill(unknown);
        await input.press("Enter");
        assert.match(
          await reply.textContent(),
          /This demo only answers the questions listed below/,
        );
        assert.equal(await reply.getByRole("link").count(), 0);
      }
    }
  } finally {
    await page.close();
  }
});

test("the mobile preview shows the full class list and its source", async () => {
  const page = await browser.newPage();
  try {
    for (const [width, height] of [
      [320, 568],
      [320, 844],
      [390, 844],
      [768, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto(base);
      const frame = page.frameLocator("#preview");
      await frame
        .getByRole("button", { name: "How much is a wheel lesson?" })
        .click();
      const reply = frame.getByText(/Wheel basics · Saturday/);
      await reply.getByRole("link", { name: /Source/ }).waitFor();
      assert.ok(
        await reply.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const log = el.closest('[role="log"]').getBoundingClientRect();
          return box.top >= log.top && box.bottom <= log.bottom;
        }),
        `Clipped reply at ${width} × ${height}`,
      );
    }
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
    await page.getByRole("button", { name: "Conversations" }).click();
    const booking = page.getByRole("button", { name: "Saturday booking" });
    await booking.click();
    assert.equal(await booking.getAttribute("aria-pressed"), "true");
    await page.getByRole("button", { name: /Pottery workshops/ }).click();
    assert.equal(await booking.getAttribute("aria-pressed"), "false");
    await page.getByText("Which classes do you offer?").waitFor();
    await page.getByRole("button", { name: "Leave demo" }).click();
    assert.ok(await page.getByLabel("Password").isVisible());
  } finally {
    await page.close();
  }
});

test("the script embed opens studio data and closes with Escape", async () => {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  try {
    await page.goto(base + "/studio.html");
    await page.getByRole("button", { name: "Open chat" }).click();
    const frame = page.frameLocator("dialog iframe");
    await frame
      .getByRole("button", { name: "What services do you offer?" })
      .click();
    await frame.getByText(/Hand-building classes/).waitFor();
    assert.ok(
      await frame
        .getByLabel("Ask a question")
        .evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
    );
    await page.getByRole("button", { name: "Close chat" }).focus();
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("dialog").isVisible(), false);
  } finally {
    await page.close();
  }
});

test("studio gives prices and policy sources and keeps a marked screenshot local", async () => {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await p.goto(base + "/widget.html?site=studio");
    await p
      .getByRole("button", { name: "How much is a wheel lesson?" })
      .click();
    await p.getByText(/Wheel basics · Saturday 10:00 · EUR 45/).waitFor();
    await p.getByRole("button", { name: "Can I get my money back?" }).click();
    assert.equal(
      await p
        .getByRole("link", { name: /#cancellations/ })
        .getAttribute("href"),
      "/studio.html#cancellations",
    );
    await p.getByRole("button", { name: "Screenshot or drawing" }).click();
    await p.getByRole("button", { name: "Sample screenshot" }).click();
    await p.waitForFunction(
      () => document.querySelector("#paper").width !== 640,
    );
    const requests = [];
    p.on("request", (r) => requests.push(r.url()));
    await p.getByRole("button", { name: "Mark centre" }).click();
    await p.getByRole("button", { name: "Attach locally" }).click();
    await p
      .getByRole("img", { name: "Locally annotated screenshot or drawing" })
      .waitFor();
    assert.deepEqual(requests, []);
    await p.reload();
    assert.equal(await p.locator(".msg canvas").count(), 0);
  } finally {
    await p.close();
  }
});
test("operator explores costs, cases, isolated project settings and public reads", async () => {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await p.goto(base + "/panel.html");
    await p.getByLabel("Login", { exact: true }).fill("demo");
    await p.getByLabel("Password").fill("demo");
    await p.getByRole("button", { name: "Enter demo panel" }).click();
    await p.getByRole("heading", { name: "Cost dashboard" }).waitFor();
    await p.getByRole("button", { name: "Cases", exact: true }).click();
    await p.getByLabel("Case status").selectOption("Resolved");
    await p
      .getByRole("button", { name: "Project settings", exact: true })
      .click();
    await p.getByLabel("Assistant name").fill("Mira");
    await p.getByLabel("Reply style").selectOption("Friendly");
    await p.getByRole("button", { name: "Generate avatar" }).click();
    await p.getByRole("button", { name: "Generate reply style" }).click();
    await p.getByRole("button", { name: "Apply project settings" }).click();
    await p
      .frameLocator("iframe")
      .getByText(/Mira · Friendly/)
      .waitFor();
    await p
      .frameLocator("iframe")
      .getByText(/This demo has no AI/)
      .waitFor();
    await p.getByLabel("Active project").selectOption("garden");
    assert.equal(
      await p.getByLabel("Assistant name").inputValue(),
      "Studio guide",
    );
    await p.getByLabel("Active project").selectOption("studio");
    assert.equal(await p.getByLabel("Assistant name").inputValue(), "Mira");
    await p
      .getByRole("button", { name: "Public sources", exact: true })
      .click();
    await p.getByRole("button", { name: "Read Saturday classes" }).click();
    await p.getByText(/Wheel basics · Saturday/).waitFor();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  } finally {
    await p.close();
  }
});

test("the capture control stops its synthetic video track before attaching", async () => {
  const page = await browser.newPage();
  try {
    await page.addInitScript(() => {
      Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", {
        value: async () => {
          const c = document.createElement("canvas");
          c.width = 320;
          c.height = 180;
          const cx = c.getContext("2d");
          cx.fillRect(0, 0, 320, 180);
          const stream = c.captureStream(10);
          window.captureTrack = stream.getVideoTracks()[0];
          setTimeout(() => cx.fillRect(10, 10, 5, 5), 20);
          return stream;
        },
      });
    });
    await page.goto(base + "/widget.html?site=studio");
    await page.getByRole("button", { name: "Screenshot or drawing" }).click();
    await page.getByRole("button", { name: "Capture screen" }).click();
    await page.waitForFunction(
      () =>
        window.captureTrack?.readyState === "ended" &&
        document.querySelector("#paper").width === 320,
    );
    await page.getByRole("button", { name: "Attach locally" }).click();
    await page
      .getByRole("img", { name: "Locally annotated screenshot or drawing" })
      .waitFor();
  } finally {
    await page.close();
  }
});
test("owner grants, downgrades and revokes a demo collaborator", async () => {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await p.goto(base + "/panel.html");
    await p.getByLabel("Login", { exact: true }).fill("demo");
    await p.getByLabel("Password").fill("demo");
    await p.getByRole("button", { name: "Enter demo panel" }).click();
    const actor = p.getByLabel("Demo account"),
      tab = (name) => p.getByRole("button", { name, exact: true });
    await actor.selectOption("alex");
    await tab("Project access").click();
    await p.getByLabel("Account ID").fill("tara");
    await p.getByLabel("Access level").selectOption("editor");
    await tab("Save access").click();
    await p.getByText("tara · Read and write", { exact: true }).waitFor();
    await actor.selectOption("tara");
    await tab("Project settings").click();
    await p.getByLabel("Assistant name").fill("Clay tutor");
    await tab("Apply project settings").click();
    await p.getByText("Project settings applied.").waitFor();
    assert.equal(await tab("Project access").count(), 0);
    await actor.selectOption("admin");
    await tab("Project access").click();
    await tab("Change tara").click();
    await p.getByLabel("Access level").selectOption("viewer");
    await tab("Save access").click();
    await p.getByText("tara · Read only", { exact: true }).waitFor();
    await actor.selectOption("tara");
    await p.getByRole("heading", { name: "Clay tutor" }).waitFor();
    assert.equal(await tab("Apply project settings").count(), 0);
    await actor.selectOption("alex");
    await tab("Project access").click();
    await tab("Remove tara").click();
    await p.getByText("Access removed for tara.").waitFor();
    await actor.selectOption("tara");
    await p.getByText(/No accessible projects/).waitFor();
    assert.equal(await p.locator("#project option").count(), 0);
    await p.getByLabel("New project name").fill("Tara studio");
    await tab("Create demo project").click();
    await p.getByLabel("Assistant name").waitFor();
  } finally {
    await p.close();
  }
});

async function viewport(page, height, top = 0) {
  await page.evaluate(
    ({ height, top }) => {
      Object.defineProperties(visualViewport, {
        height: { value: height, configurable: true },
        offsetTop: { value: top, configurable: true },
      });
      visualViewport.dispatchEvent(new Event("resize"));
      visualViewport.dispatchEvent(new Event("scroll"));
    },
    { height, top },
  );
}
async function painted(locator) {
  await locator.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}
test("a second question stays above the keyboard in both orientations", async () => {
  for (const [width, height, space, top] of [
    [320, 568, 240, 60],
    [390, 844, 340, 0],
    [750, 390, 98, 170],
    [834, 1078, 720, 0],
    [1210, 702, 274, 40],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: true,
    });
    try {
      await page.goto(base + "/studio.html");
      await page.getByRole("button", { name: "Open chat" }).tap();
      const frame = page.frameLocator("dialog iframe");
      const field = frame.locator("#question"),
        send = frame.locator("#send");
      await frame
        .getByRole("button", { name: "Can I get my money back?" })
        .tap();
      await frame.getByText(/48 hours/).waitFor();
      await field.fill("What time can I drop by?");
      await viewport(page, space, top);
      await painted(field);
      for (const control of [field, send, frame.locator("#thread")]) {
        const b = await control.boundingBox();
        assert.ok(
          b.height >= 40 &&
            b.y >= top &&
            b.y + b.height <= top + space + 1 &&
            b.x >= 0 &&
            b.x + b.width <= width,
          JSON.stringify({ width, b }),
        );
      }
      await send.tap();
      await frame.getByText(/Wednesday to Sunday/).waitFor();
      await viewport(page, height);
      await painted(field);
      assert.equal(await field.inputValue(), "");
      assert.ok(
        await frame
          .locator("#thread")
          .evaluate((t) => t.scrollHeight - t.scrollTop - t.clientHeight <= 2),
      );
    } finally {
      await page.close();
    }
  }
});

test("expanding and restoring preserves both the last reply and earlier reading position", async () => {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  try {
    await page.goto(base + "/studio.html");
    await page.getByRole("button", { name: "Open chat" }).click();
    const frame = page.frameLocator("dialog iframe");
    const log = frame.getByRole("log");
    const mode = async (name) => {
      await page.getByRole("button", { name }).click();
      await painted(log);
    };
    const ask = () =>
      frame.getByRole("button", { name: "Can I get my money back?" }).click();
    const remaining = () =>
      log.evaluate((t) => t.scrollHeight - t.scrollTop - t.clientHeight);
    await ask();
    await ask();
    await painted(log);
    assert.ok(await log.evaluate((t) => t.scrollTop > 0));
    await mode("Full screen");
    assert.ok(await log.evaluate((t) => t.scrollHeight === t.clientHeight));
    await mode("Restore chat");
    assert.ok((await remaining()) <= 2);
    await log.evaluate((t) => {
      t.scrollTop = 39;
    });
    await painted(log);
    await mode("Full screen");
    await mode("Restore chat");
    assert.ok(Math.abs((await log.evaluate((t) => t.scrollTop)) - 39) <= 1);
    for (let i = 0; i < 8; i++) await ask();
    await mode("Full screen");
    await log.evaluate((t) => {
      t.scrollTop = t.children[5].offsetTop + 5;
    });
    await painted(log);
    await mode("Restore chat");
    assert.ok(
      await log.evaluate(
        (t) => Math.abs(t.children[5].offsetTop - t.scrollTop) < 12,
      ),
    );
    await frame.locator("#question").fill("A newer draft");
    await page.getByRole("button", { name: "Close chat" }).click();
    await page.getByRole("button", { name: "Open chat" }).click();
    await painted(log);
    assert.equal(
      await frame.locator("#question").inputValue(),
      "A newer draft",
    );
    assert.ok(
      await log.evaluate(
        (t) => Math.abs(t.children[5].offsetTop - t.scrollTop) < 12,
      ),
    );
  } finally {
    await page.close();
  }
});

test("a failed demo load and source request can be retried without a duplicate or lost draft", async () => {
  const page = await browser.newPage();
  try {
    await page.route("**/projects.json", (route) => route.abort(), {
      times: 1,
    });
    await page.route("**/api/studio.json", (route) => route.abort(), {
      times: 2,
    });
    await page.goto(base + "/widget.html?site=studio");
    const field = page.locator("#question"),
      retry = page.getByRole("button", { name: "Try again" });
    const question = "What time can I drop by?";
    await field.fill(question);
    await retry.click();
    await page.getByRole("button", { name: question }).waitFor();
    assert.equal(await field.inputValue(), question);
    await field.press("Enter");
    await retry.waitFor();
    assert.equal(await field.inputValue(), question);
    await field.fill("Keep this draft");
    await retry.click();
    await page.getByText(/Wednesday to Sunday/).waitFor();
    assert.equal(await page.locator(".visitor").count(), 1);
    assert.equal(await field.inputValue(), "Keep this draft");
    assert.deepEqual(await page.context().storageState(), {
      cookies: [],
      origins: [],
    });
  } finally {
    await page.close();
  }
});

test("a reply taller than the conversation starts at its first line", async () => {
  const page = await browser.newPage({ viewport: { width: 560, height: 98 } });
  try {
    await page.goto(base + "/widget.html?site=studio");
    await page
      .getByRole("button", { name: "Can I get my money back?" })
      .click();
    const reply = page.getByText(/48 hours/);
    await painted(reply);
    assert.ok(
      await reply.evaluate((node) => {
        const t = node.parentElement;
        return (
          node.offsetHeight > t.clientHeight &&
          Math.abs(node.offsetTop - t.scrollTop) <= 1
        );
      }),
    );
  } finally {
    await page.close();
  }
});
