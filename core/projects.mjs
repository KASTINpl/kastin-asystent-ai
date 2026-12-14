import { readFile, readdir } from "node:fs/promises";
import { parseDocument, DomUtils } from "htmlparser2";
import { parseSpec, readSpecText } from "./openapi.ts";

export const projectId = /^[a-z][a-z0-9-]{0,39}$/;
function publicText(node) {
  if (node.type === "text") return node.data;
  if (
    !node.children ||
    ["script", "style", "noscript", "template", "input", "textarea"].includes(
      node.name,
    ) ||
    Object.hasOwn(node.attribs || {}, "hidden") ||
    node.attribs?.["aria-hidden"] === "true"
  )
    return "";
  return node.children.map(publicText).join("");
}
const pathPattern =
  /^\/api\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/;
export async function compileProject(
  config,
  dir = "demo/projects",
  site = "demo",
) {
  const { id, name, spec, topics } = config;
  if (
    typeof id !== "string" ||
    !projectId.test(id) ||
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 100 ||
    typeof spec !== "string" ||
    !/^[\w-]+\.openapi\.json$/.test(spec) ||
    !Array.isArray(topics) ||
    !topics.length ||
    topics.length > 32
  )
    throw Error("Invalid project");
  const catalog = parseSpec(
    readSpecText(await readFile(dir + "/" + spec, "utf8")),
    true,
  );
  const compiled = [];
  for (const t of topics) {
    if (
      typeof t.title !== "string" ||
      !t.title.trim() ||
      t.title.length > 120 ||
      !Array.isArray(t.terms) ||
      !t.terms.length ||
      t.terms.length > 64 ||
      t.terms.some((v) => typeof v !== "string" || !v.trim() || v.length > 100)
    )
      throw Error("Invalid topic");
    if (t.section) {
      if (
        typeof t.section !== "string" ||
        !/^\/[\w-]+\.html#[\w-]+$/.test(t.section)
      )
        throw Error("Invalid section");
      const [page, anchor] = t.section.split("#");
      const dom = parseDocument(await readFile(site + page, "utf8"));
      const section = DomUtils.findOne(
        (el) =>
          el.attribs.id === anchor &&
          el.name === "section" &&
          Object.hasOwn(el.attribs, "data-public-answer"),
        dom.children,
      );
      const paragraphs =
        section && section.children.filter((el) => el.name === "p");
      const answer = paragraphs
        ?.map((p) => publicText(p).trim())
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (!answer || answer.length > 1500)
        throw Error("Expected a short public section");
      compiled.push({
        title: t.title,
        terms: t.terms,
        source: t.section,
        answer,
      });
    } else {
      const endpoint = catalog.endpoints.find(
        (e) => e.method === "get" && e.path === t.path,
      );
      if (
        !endpoint ||
        !pathPattern.test(t.path) ||
        !Array.isArray(t.fields) ||
        !t.fields.length ||
        t.fields.some(
          (f) => !/^[a-zA-Z][\w]*$/.test(f) || !endpoint.fields.includes(f),
        )
      )
        throw Error("Unapproved GET operation or field");
      compiled.push({
        title: t.title,
        terms: t.terms,
        source: t.path,
        fields: t.fields,
        recordsPath: endpoint.recordsPath,
      });
    }
  }
  return { id, name, topics: compiled };
}
export async function allProjects(dir = "demo/projects", site = "demo") {
  const files = (await readdir(dir)).filter((f) => /^[\w-]+\.json$/.test(f));
  const result = {};
  for (const f of files) {
    const p = await compileProject(
      JSON.parse(await readFile(dir + "/" + f, "utf8")),
      dir,
      site,
    );
    if (Object.hasOwn(result, p.id)) throw Error("Duplicate project");
    result[p.id] = p;
  }
  return result;
}
