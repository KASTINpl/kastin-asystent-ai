export function publicRoutes(catalog, origins = {}) {
  const routes = new Map();
  for (const [id, origin] of Object.entries(origins)) {
    const url = new URL(origin);
    if (
      url.protocol !== "https:" ||
      url.origin !== origin ||
      !Object.hasOwn(catalog, id)
    )
      throw Error("Invalid source origin");
  }
  for (const [id, project] of Object.entries(catalog)) {
    const origin = Object.hasOwn(origins, id) ? origins[id] : null;
    for (const t of project.topics.filter((t) => !t.answer)) {
      const prev = routes.get(t.source);
      if (
        prev &&
        (prev.origin !== origin || prev.recordsPath !== t.recordsPath)
      )
        throw Error("Conflicting public sources");
      routes.set(t.source, {
        origin,
        fields: [...new Set([...(prev?.fields || []), ...t.fields])],
        recordsPath: t.recordsPath,
      });
    }
  }
  return routes;
}
export function selectRecords(rule, body) {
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
