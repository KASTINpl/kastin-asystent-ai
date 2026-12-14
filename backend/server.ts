import Fastify from "fastify";
import swagger from "@fastify/swagger";
import { readFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { pathToFileURL } from "node:url";
import { AccessError, installationStore } from "./store.ts";
import { sourceReader, installationSources } from "./sources.mjs";
import { provider } from "./providers.mjs";
import { loadPlugins, protect, validatePlugins } from "./extensions.ts";
import { registerApi } from "./api.ts";
import type { Options } from "./types.ts";
import manifest from "../package.json" with { type: "json" };

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".png": "image/png",
};

export function app(options: Options) {
  const {
    store,
    base,
    model,
    root = resolve("build/self-host"),
    pages = new Map<string, Map<string, string>>(),
    sources = sourceReader(base),
    custom = false,
    plugins = [],
  } = options;
  validatePlugins(plugins);
  const server = Fastify({
    bodyLimit: 8192,
    logger: false,
    exposeHeadRoutes: false,
    ajv: {
      customOptions: {
        removeAdditional: false,
        coerceTypes: false,
        useDefaults: false,
      },
    },
  });
  server.addHook("onRequest", async (request, reply) => {
    reply.headers({
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "cache-control": "no-store",
    });
    // Older dashboard clients set a JSON header on empty DELETE requests.
    if (
      request.method === "DELETE" &&
      !request.headers["transfer-encoding"] &&
      !Number(request.headers["content-length"])
    )
      delete request.headers["content-type"];
  });
  server.setErrorHandler(
    (error: Error & { statusCode?: number }, _request, reply) => {
      if (error instanceof AccessError)
        return reply.code(error.status).send({ error: error.message });
      const code = error.statusCode;
      if (code && [400, 413, 415].includes(code))
        return reply.code(code).send({ error: "Invalid request" });
      return reply.code(500).send({ error: "Request could not be completed" });
    },
  );
  server.setNotFoundHandler((_request, reply) =>
    reply.code(404).send({ error: "Unknown resource" }),
  );

  server.register(swagger, {
    openapi: {
      info: { title: "Kastin API", version: manifest.version },
      components: {
        securitySchemes: { account: { type: "http", scheme: "bearer" } },
      },
    },
  });
  server.register(async (api) => {
    api.get("/health", async () => ({ ok: true }));
    api.get("/runtime.json", async () => ({
      mode: "self-host",
      model: !!model,
    }));
    api.get("/projects.json", async () => base);
    registerApi(api, options);
  });
  for (const plugin of plugins) {
    const routes = plugin.routes;
    if (!routes) continue;
    server.register(
      async (scope) => {
        const context = protect(scope, store);
        scope.addHook("onRoute", (route) => {
          route.schema = { ...route.schema, hide: true };
        });
        await routes(scope, context);
      },
      { prefix: "/extensions/" + plugin.id },
    );
  }

  server.get("/*", { schema: { hide: true } }, async (request, reply) => {
    const path = request.url.split("?")[0];
    if (sources.routes.has(path)) return sources.load(path);
    const sections = pages.get(path);
    if (sections) {
      const html = [...sections]
        .map(
          ([anchor, text]) =>
            `<p id="${anchor}">${text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</p>`,
        )
        .join("");
      return reply
        .type(types[".html"])
        .header(
          "content-security-policy",
          "default-src 'none'; frame-ancestors 'none'",
        )
        .send("<!doctype html><title>Public source</title>" + html);
    }
    if (
      (custom && path === "/studio.html") ||
      !/^\/(?:[a-z-]+\.(?:js|html|png|css))?$/.test(path)
    )
      return reply.callNotFound();
    const file = resolve(root, "." + (path === "/" ? "/manage.html" : path));
    const data = await readFile(file).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (!data) return reply.callNotFound();
    const framing = path === "/widget.html" ? "" : "; frame-ancestors 'self'";
    return reply
      .type(types[extname(file)])
      .header(
        "content-security-policy",
        "default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'" +
          framing,
      )
      .send(data);
  });
  return server;
}

export async function installation(env = process.env) {
  const catalog = await installationSources(env);
  const plugins = await loadPlugins(env.KASTIN_PLUGINS);
  const mode = env.KASTIN_PROVIDER || "offline";
  const model = mode.startsWith("plugin:")
    ? plugins.find((p) => "plugin:" + p.id === mode)?.classify
    : provider(env);
  if (mode !== "offline" && !model)
    throw Error("Missing installation provider");
  const dailyLimit = Number(env.KASTIN_DAILY_LIMIT || 100);
  if (!Number.isSafeInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > 10000)
    throw Error("Invalid daily limit");
  const store = await installationStore(env);
  try {
    const server = app({ store, ...catalog, model, dailyLimit, plugins });
    server.addHook("onClose", async () => store.close());
    await server.ready();
    return server;
  } catch (error) {
    await store.close();
    throw error;
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  process.umask(0o077);
  try {
    const server = await installation();
    await server.listen({
      host: process.env.HOST || "127.0.0.1",
      port: Number(process.env.PORT || 8080),
    });
    for (const signal of ["SIGINT", "SIGTERM"])
      process.once(signal, () => void server.close());
  } catch {
    console.error(
      "Startup failed. Check the build, database, provider, plugin configuration and port.",
    );
    process.exit(1);
  }
}
