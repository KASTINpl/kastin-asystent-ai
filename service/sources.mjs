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
export function sourceReader(catalog, origins = {}, get = publicGet) {
  const routes = new Map();
  for (const [id, origin] of Object.entries(origins)) {
    const url = new URL(origin);
    if (
      url.protocol !== "https:" ||
      url.origin !== origin ||
      !Object.hasOwn(catalog, id)
    )
      throw Error("Invalid source origin");
    for (const t of catalog[id].topics.filter((t) => !t.answer)) {
      const prev = routes.get(t.source);
      if (prev && prev.origin !== origin)
        throw Error("Conflicting public source origins");
      routes.set(t.source, {
        origin,
        fields: [...new Set([...(prev?.fields || []), ...t.fields])],
        recordsPath: t.recordsPath,
      });
    }
  }
  async function load(path) {
    const rule = routes.get(path);
    if (!rule) return JSON.parse(await readFile("dist" + path, "utf8"));
    const body = await get(new URL(path, rule.origin));
    const rows = rule.recordsPath ? body?.[rule.recordsPath] : body;
    const project = (r) =>
      Object.fromEntries(
        rule.fields.map((k) => {
          if (
            !r ||
            !Object.hasOwn(r, k) ||
            !["number", "boolean", "string"].includes(typeof r[k])
          )
            throw Error("Invalid record");
          return [k, typeof r[k] === "string" ? r[k].slice(0, 500) : r[k]];
        }),
      );
    if (rule.recordsPath === null) return project(rows);
    if (!Array.isArray(rows)) throw Error("Invalid record list");
    const result = rows.slice(0, 20).map(project);
    return rule.recordsPath ? { [rule.recordsPath]: result } : result;
  }
  return { routes, load };
}
