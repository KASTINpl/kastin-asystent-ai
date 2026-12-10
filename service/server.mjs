import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { homedir } from "node:os";
import { AccessError, openStore } from "./store.mjs";
import { sourceReader } from "./sources.mjs";
import { provider } from "./providers.mjs";
import { readJSON } from "./wire.mjs";
export const defaultDB = () =>
  process.env.KASTIN_DB ||
  resolve(homedir(), ".kastin-assistant", "settings.sqlite");
export function app({
  store,
  base,
  model,
  root = resolve("dist"),
  dailyLimit = 100,
  sources = sourceReader(base),
}) {
  let active = 0,
    minute = 0,
    requests = 0;
  return createServer(async (req, res) => {
    const send = (n, data) => {
      res.writeHead(n, {
        "content-type": "application/json",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify(data));
    };
    try {
      const url = new URL(req.url, "http://localhost"),
        p = url.pathname;
      res.setHeader("x-content-type-options", "nosniff");
      res.setHeader("referrer-policy", "no-referrer");
      if (req.method === "GET" && sources.routes.has(p))
        return send(200, await sources.load(p));
      if (req.method === "GET" && p === "/runtime.json")
        return send(200, { mode: "self-host", model: !!model });
      if (req.method === "GET" && p === "/projects.json")
        return send(200, base);
      const widget = /^\/service\/widget\/([a-z][a-z0-9-]{0,39})$/.exec(p);
      if (req.method === "GET" && widget) {
        const project = store.publicProject(base, widget[1]);
        return project
          ? send(200, project)
          : send(404, { error: "Project not found" });
      }
      if (req.method === "POST" && p === "/service/classify") {
        if (!model) return send(503, { error: "Model disabled" });
        const b = await readJSON(req),
          project = store.publicProject(base, b.project);
        if (
          Object.keys(b).some((k) => !["project", "question"].includes(k)) ||
          !project ||
          typeof b.question !== "string" ||
          !b.question.trim() ||
          b.question.length > 400
        )
          return send(400, { error: "Invalid question" });
        const now = Math.floor(Date.now() / 60000),
          day = new Date().toISOString().slice(0, 10);
        if (now !== minute) {
          minute = now;
          requests = 0;
        }
        if (
          active >= 2 ||
          requests >= 12 ||
          !store.reserve(day, b.project, dailyLimit)
        )
          return send(429, { error: "Installation limit reached" });
        active++;
        requests++;
        try {
          const result = await model(
            b.question,
            project.topics.map((t) => t.title),
          );
          store.tokens(day, b.project, result.input, result.output);
          return send(200, { title: result.title });
        } finally {
          active--;
        }
      }
      if (p.startsWith("/service/")) {
        const user = store.user(
          /^Bearer ([A-Za-z0-9_-]{43})$/.exec(
            req.headers.authorization || "",
          )?.[1],
        );
        if (!user) return send(401, { error: "Account token required" });
        if (req.method === "GET" && p === "/service/accounts")
          return send(200, { accounts: store.accounts(user) });
        if (req.method === "GET" && p === "/service/projects")
          return send(200, {
            account: { id: user, admin: store.admin(user) },
            projects: store.list(user),
            sources: Object.keys(base),
            usage: store.usage(user),
          });
        if (req.method === "POST" && p === "/service/projects") {
          store.create(user, await readJSON(req), base);
          return send(201, { created: true });
        }
        const team =
          /^\/service\/projects\/([a-z][a-z0-9-]{0,39})\/members(?:\/([a-z][a-z0-9-]{0,39}))?$/.exec(
            p,
          );
        if (team) {
          const [, id, target] = team;
          if (!target && req.method === "GET")
            return send(200, { members: store.members(user, id) });
          if (target && req.method === "PUT") {
            const body = await readJSON(req);
            if (
              Object.keys(body).length !== 1 ||
              !["viewer", "editor"].includes(body.role)
            )
              return send(400, { error: "Choose a sharing role" });
            store.share(user, id, target, body.role);
            return send(200, { saved: true });
          }
          if (target && req.method === "DELETE") {
            store.share(user, id, target, null);
            return send(200, { removed: true });
          }
        }
        if (
          req.method === "PUT" &&
          /^\/service\/projects\/[a-z][a-z0-9-]{0,39}$/.test(p)
        ) {
          store.save(user, p.split("/").pop(), await readJSON(req));
          return send(200, { saved: true });
        }
        return send(404, { error: "Unknown resource" });
      }
      if (req.method !== "GET")
        return send(405, { error: "Method not allowed" });
      const file = resolve(
        root,
        "." + (p === "/" ? "/index.html" : decodeURIComponent(p)),
      );
      if (!file.startsWith(root + sep))
        return send(404, { error: "Unknown file" });
      const data = await readFile(file);
      res.writeHead(200, {
        "content-type":
          {
            ".html": "text/html",
            ".css": "text/css",
            ".js": "text/javascript",
            ".mjs": "text/javascript",
            ".json": "application/json",
            ".png": "image/png",
          }[extname(file)] || "application/octet-stream",
        "Content-Security-Policy":
          "default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'",
      });
      res.end(data);
    } catch (error) {
      if (error instanceof AccessError)
        return send(error.status, { error: error.message });
      if (!res.headersSent)
        send(error.code === "ENOENT" ? 404 : 400, {
          error: "Request could not be completed",
        });
      else res.end();
    }
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  process.umask(0o077);
  const store = openStore(defaultDB()),
    base = JSON.parse(await readFile("dist/projects.json", "utf8")),
    model = provider();
  const limit = Number(process.env.KASTIN_DAILY_LIMIT || 100);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10000)
    throw Error("Invalid daily limit");
  app({
    store,
    base,
    model,
    dailyLimit: limit,
    sources: sourceReader(
      base,
      JSON.parse(process.env.KASTIN_SOURCE_ORIGINS || "{}"),
    ),
  }).listen(Number(process.env.PORT || 8080), "127.0.0.1");
}
