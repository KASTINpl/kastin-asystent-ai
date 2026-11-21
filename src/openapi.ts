// Schemat OpenAPI (3.x, czesciowo Swagger 2.0) -> zwiezly katalog operacji dla modelu i dla kodu.
// Tylko lokalne $ref: zdalne oznaczalyby pobieranie dowolnych adresow z cudzego pliku.
import { parse as parseYaml } from "yaml";

export const METHODS = ["get", "post", "put", "patch", "delete"] as const;
export type Method = (typeof METHODS)[number];

export type ParamType = "string" | "number" | "integer" | "boolean" | "array" | "object";

export type ParamDef = {
  name: string;
  in: "path" | "query" | "body";
  type: ParamType;
  required: boolean;
  description?: string;
  enum?: string[];
};

export type Endpoint = {
  key: string;
  method: Method;
  path: string;
  operationId?: string;
  summary?: string;
  params: ParamDef[];
  // Pola rekordu z odpowiedzi, zagniezdzone jako "kategoria.nazwa".
  fields: string[];
  // Gdzie w odpowiedzi lezy lista: "" = sama odpowiedz jest lista, null = jeden obiekt.
  recordsPath: string | null;
};

export type Catalog = {
  title?: string;
  version?: string;
  servers: string[];
  readOnly?: true;
  endpoints: Endpoint[];
};

export const MAX_SPEC_BYTES = 1024 * 1024;
const MAX_ENDPOINTS = 150;
const MAX_FIELDS = 60;
const MAX_DEPTH = 12;
const LIST_KEYS = ["data", "items", "results", "records", "rows", "content", "list"];

export class SpecError extends Error {}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, max = 300) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;

export function readSpecText(text: string): Json {
  if (Buffer.byteLength(text) > MAX_SPEC_BYTES) throw new SpecError("Schemat ma ponad 1 MB.");
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    try {
      // Limit aliasow chroni przed "billion laughs" w YAML.
      doc = parseYaml(text, { maxAliasCount: 50 });
    } catch {
      throw new SpecError("To nie jest poprawny JSON ani YAML.");
    }
  }
  if (!isObj(doc) || (!str(doc.openapi) && !str(doc.swagger)))
    throw new SpecError("Brakuje pola openapi albo swagger. To nie wygląda na schemat OpenAPI.");
  if (!isObj(doc.paths) || Object.keys(doc.paths).length === 0)
    throw new SpecError("Schemat nie ma żadnych ścieżek (paths).");
  return doc;
}

function resolver(doc: Json) {
  return function resolve(node: unknown, depth = 0): unknown {
    if (depth > MAX_DEPTH) return {};
    if (isObj(node) && typeof node.$ref === "string") {
      if (!node.$ref.startsWith("#/")) return {};
      let target: unknown = doc;
      for (const raw of node.$ref.slice(2).split("/")) {
        const key = raw.replaceAll("~1", "/").replaceAll("~0", "~");
        target = isObj(target) ? target[key] : undefined;
      }
      return resolve(target, depth + 1);
    }
    return node;
  };
}

function typeOf(schema: unknown): ParamType {
  const t = isObj(schema) ? schema.type : undefined;
  const one = Array.isArray(t) ? t.find((x) => x !== "null") : t;
  if (one === "number" || one === "integer" || one === "boolean" || one === "array") return one;
  if (one === "object" || (isObj(schema) && isObj(schema.properties))) return "object";
  return "string";
}

function enumOf(schema: unknown) {
  if (!isObj(schema) || !Array.isArray(schema.enum)) return undefined;
  const values = schema.enum.filter((v) => typeof v === "string").slice(0, 30) as string[];
  return values.length ? values : undefined;
}

export function parseSpec(doc: Json, readOnly = false): Catalog {
  const resolve = resolver(doc);
  const info = isObj(doc.info) ? doc.info : {};

  const servers: string[] = [];
  if (Array.isArray(doc.servers))
    for (const s of doc.servers) if (isObj(s) && str(s.url, 500)) servers.push(str(s.url, 500)!);
  if (str(doc.host)) {
    const scheme = Array.isArray(doc.schemes) && doc.schemes.includes("https") ? "https" : "http";
    servers.push(`${scheme}://${str(doc.host)}${str(doc.basePath) ?? ""}`);
  }

  // Schemat obiektu -> pola (sciezki z kropka), najwyzej dwa poziomy.
  const fieldsOf = (schema: unknown, prefix = "", depth = 0): string[] => {
    const s = resolve(schema);
    if (!isObj(s)) return [];
    const merged = Array.isArray(s.allOf) ? s.allOf.flatMap((x) => fieldsOf(x, prefix, depth)) : [];
    if (!isObj(s.properties)) return merged;
    const out = [...merged];
    for (const [name, prop] of Object.entries(s.properties)) {
      const p = resolve(prop);
      const path = prefix ? `${prefix}.${name}` : name;
      if (depth < 1 && typeOf(p) === "object" && isObj(p) && isObj(p.properties))
        out.push(...fieldsOf(p, path, depth + 1));
      else out.push(path);
    }
    return out;
  };

  const shapeOf = (schema: unknown): Pick<Endpoint, "fields" | "recordsPath"> => {
    const s = resolve(schema);
    if (!isObj(s)) return { fields: [], recordsPath: null };
    if (typeOf(s) === "array") return { fields: fieldsOf(s.items), recordsPath: "" };
    const props = isObj(s.properties) ? s.properties : {};
    const lists = Object.entries(props).filter(([, p]) => typeOf(resolve(p)) === "array");
    const list = lists.find(([k]) => LIST_KEYS.includes(k.toLowerCase())) ?? lists[0];
    if (list) {
      const items = resolve(list[1]);
      const fields = fieldsOf(isObj(items) ? items.items : undefined);
      if (fields.length) return { fields, recordsPath: list[0] };
    }
    return { fields: fieldsOf(s), recordsPath: null };
  };

  const jsonSchemaOf = (content: unknown) => {
    if (!isObj(content)) return undefined;
    const key = Object.keys(content).find((k) => /json/i.test(k)) ?? Object.keys(content)[0];
    const media = key ? resolve(content[key]) : undefined;
    return isObj(media) ? media.schema : undefined;
  };

  const endpoints: Endpoint[] = [];
  for (const [path, rawItem] of Object.entries(doc.paths as Json)) {
    const item = resolve(rawItem);
    if (!isObj(item) || !path.startsWith("/")) continue;
    const shared = Array.isArray(item.parameters) ? item.parameters : [];
    for (const method of METHODS) {
      if (readOnly && method !== "get") continue;
      const op = resolve(item[method]);
      if (!isObj(op)) continue;
      if (endpoints.length >= MAX_ENDPOINTS) break;

      const params = new Map<string, ParamDef>();
      const own = Array.isArray(op.parameters) ? op.parameters : [];
      for (const raw of [...shared, ...own]) {
        const p = resolve(raw);
        if (!isObj(p) || !str(p.name, 80)) continue;
        const where = p.in;
        if (where === "body") {
          for (const b of bodyParams(resolve(p.schema))) params.set(`body:${b.name}`, b);
          continue;
        }
        if (where !== "path" && where !== "query" && where !== "formData") continue;
        const schema = resolve(p.schema ?? p);
        params.set(`${where}:${p.name}`, {
          name: str(p.name, 80)!,
          in: where === "formData" ? "body" : where,
          type: typeOf(schema),
          required: where === "path" || p.required === true,
          description: str(p.description, 200),
          enum: enumOf(schema),
        });
      }
      const body = resolve(op.requestBody);
      if (isObj(body)) {
        for (const b of bodyParams(resolve(jsonSchemaOf(body.content)), body.required === true))
          params.set(`body:${b.name}`, b);
      }

      const responses = isObj(op.responses) ? op.responses : {};
      const okKey =
        Object.keys(responses).find((k) => /^2\d\d$/.test(k)) ??
        (responses.default ? "default" : undefined);
      const ok = okKey ? resolve(responses[okKey]) : undefined;
      const schema = isObj(ok) ? (jsonSchemaOf(ok.content) ?? ok.schema) : undefined;
      const shape = shapeOf(schema);

      endpoints.push({
        key: `${method.toUpperCase()} ${path}`,
        method,
        path,
        operationId: str(op.operationId, 120),
        summary: str(op.summary, 200) ?? str(op.description, 200),
        params: [...params.values()].slice(0, 40),
        fields: [...new Set(shape.fields)].slice(0, MAX_FIELDS),
        recordsPath: shape.recordsPath,
      });
    }
  }
  if (endpoints.length === 0) throw new SpecError("Schemat nie ma żadnych operacji.");

  function bodyParams(schema: unknown, bodyRequired = true): ParamDef[] {
    if (!isObj(schema) || !isObj(schema.properties)) return [];
    const required = new Set(Array.isArray(schema.required) ? schema.required : []);
    return Object.entries(schema.properties)
      .filter(([, p]) => !(isObj(resolve(p)) && (resolve(p) as Json).readOnly === true))
      .map(([name, p]) => {
        const s = resolve(p);
        return {
          name: name.slice(0, 80),
          in: "body" as const,
          type: typeOf(s),
          required: bodyRequired && required.has(name),
          description: isObj(s) ? str(s.description, 200) : undefined,
          enum: enumOf(s),
        };
      });
  }

  return {
    title: str(info.title, 120),
    version: str(info.version, 40),
    servers: servers.slice(0, 5),
    ...(readOnly ? { readOnly: true } : {}),
    endpoints,
  };
}
