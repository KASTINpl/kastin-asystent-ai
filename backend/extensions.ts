import { realpath } from "node:fs/promises";
import { isAbsolute, sep } from "node:path";
import { pathToFileURL } from "node:url";
import type {
  FastifyInstance,
  FastifyPluginAsync,
  FastifyRequest,
} from "fastify";
import type { Store } from "./types.ts";
import { AccessError } from "./store.ts";

export type Classifier = (
  question: string,
  titles: string[],
) => Promise<{ title: string | null; input: number; output: number }>;

export interface PluginContext {
  account(request: FastifyRequest): string;
  project(
    request: FastifyRequest,
    id: string,
  ): Promise<{
    id: string;
    name: string;
    access: "admin" | "owner" | "editor" | "viewer";
  }>;
}

export interface EnginePlugin {
  apiVersion: 1;
  id: string;
  routes?: FastifyPluginAsync<PluginContext>;
  classify?: Classifier;
}

export async function loadPlugins(config = "[]"): Promise<EnginePlugin[]> {
  const paths: unknown = JSON.parse(config);
  if (!Array.isArray(paths)) throw Error("Expected an array of plugin paths");
  const root = await realpath(process.cwd());
  const plugins: EnginePlugin[] = [];
  for (const file of paths) {
    if (typeof file !== "string" || !isAbsolute(file))
      throw Error("Use absolute plugin paths");
    const path = await realpath(file);
    if (path.startsWith(root + sep) || !/\.(mjs|ts)$/.test(path))
      throw Error("Plugins must be external modules");
    plugins.push((await import(pathToFileURL(path).href)).default);
  }
  validatePlugins(plugins);
  return plugins;
}

export function validatePlugins(plugins: EnginePlugin[]) {
  const ids = new Set<string>();
  for (const plugin of plugins) {
    if (
      plugin?.apiVersion !== 1 ||
      typeof plugin.id !== "string" ||
      !/^[a-z][a-z0-9-]{0,39}$/.test(plugin.id) ||
      ids.has(plugin.id) ||
      (!plugin.routes && !plugin.classify) ||
      (plugin.routes !== undefined && typeof plugin.routes !== "function") ||
      (plugin.classify !== undefined && typeof plugin.classify !== "function")
    )
      throw Error("Invalid or duplicate plugin");
    ids.add(plugin.id);
  }
}

export function protect(scope: FastifyInstance, store: Store): PluginContext {
  const accounts = new WeakMap<FastifyRequest, string>();
  scope.addHook("onRequest", async (request) => {
    const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(
      request.headers.authorization || "",
    )?.[1];
    const user = token && (await store.user(token));
    if (!user) throw new AccessError(401, "Account token required");
    accounts.set(request, user);
  });
  const account = (request: FastifyRequest) => {
    const actor = accounts.get(request);
    if (!actor) throw new AccessError(401, "Account token required");
    return actor;
  };
  return {
    account,
    project: (request, id) => store.projectAccess(account(request), id),
  };
}
