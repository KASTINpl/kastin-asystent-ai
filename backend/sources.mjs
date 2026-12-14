import { publicRoutes, selectRecords } from "../core/sources.mjs";
import { allProjects } from "../core/projects.mjs";
import { resolve, isAbsolute } from "node:path";
import https from "node:https";
import { lookup } from "node:dns";
import { isIP } from "node:net";
import { readFile } from "node:fs/promises";
import { isPrivateAddress } from "./addresses.ts";
export function publicIP(s) {
  return (
    isIP(s) !== 0 && !isPrivateAddress(s) && (isIP(s) === 4 || /^[23]/i.test(s))
  );
}
export function publicGet(url) {
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443")
  )
    throw Error("Expected public HTTPS");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !publicIP(host)) throw Error("Address not public");
  return new Promise((ok, fail) => {
    const req = https.get(
      url,
      {
        agent: false,
        signal: AbortSignal.timeout(6000),
        headers: { accept: "application/json", "accept-encoding": "identity" },
        lookup: (host, opts, cb) => {
          lookup(host, { all: true, verbatim: true }, (err, list) => {
            if (err || !list.length || list.some((v) => !publicIP(v.address)))
              return cb(Error("Address not public"));
            if (opts.all) cb(null, list);
            else cb(null, list[0].address, list[0].family);
          });
        },
      },
      (r) => {
        if (r.statusCode !== 200) {
          r.destroy();
          return fail(Error("Expected a JSON response"));
        }
        let size = 0;
        const chunks = [];
        r.on("error", fail);
        r.on("data", (b) => {
          size += b.length;
          if (size > 262144) r.destroy(Error("Response too large"));
          else chunks.push(b);
        });
        r.on("end", () => {
          try {
            ok(JSON.parse(Buffer.concat(chunks).toString()));
          } catch {
            fail(Error("Invalid JSON"));
          }
        });
      },
    );
    req.on("error", fail);
  });
}
export function sourceReader(
  catalog,
  origins = {},
  get = publicGet,
  root = "build/self-host",
) {
  const routes = publicRoutes(catalog, origins);
  async function load(path) {
    const rule = routes.get(path);
    if (!rule) throw Error("Unknown source");
    const body = rule.origin
      ? await get(new URL(path, rule.origin))
      : JSON.parse(await readFile(root + path, "utf8"));
    return selectRecords(rule, body);
  }
  return { routes, load };
}

export async function installationSources(env = process.env) {
  const dir = env.KASTIN_CATALOG_DIR;
  if (dir && !isAbsolute(dir)) throw Error("Use an absolute catalog directory");
  const root = dir ? resolve(dir, "public") : "build/self-host";
  const base = dir
    ? await allProjects(resolve(dir, "projects"), root)
    : JSON.parse(await readFile(root + "/projects.json", "utf8"));
  if (!Object.keys(base).length) throw Error("Empty public catalog");
  const pages = new Map();
  if (dir) {
    for (const project of Object.values(base)) {
      for (const t of project.topics.filter((t) => t.answer)) {
        const [page, anchor] = t.source.split("#");
        if (
          [
            "/widget.html",
            "/manage.html",
            "/panel.html",
            "/index.html",
          ].includes(page)
        )
          throw Error("Section conflicts with an application page");
        const sections = pages.get(page) || new Map();
        sections.set(anchor, t.answer);
        pages.set(page, sections);
      }
    }
  }
  const sources = sourceReader(
    base,
    JSON.parse(env.KASTIN_SOURCE_ORIGINS || "{}"),
    publicGet,
    root,
  );
  return { base, sources, pages, custom: !!dir };
}
