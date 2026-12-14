export function pickTopic(project, text) {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return (
    project.topics.find((t) =>
      t.terms.some((term) => words.includes(term.toLowerCase())),
    ) ?? null
  );
}
export function rowsFor(topic, body) {
  const value = topic.recordsPath
    ? topic.recordsPath.split(".").reduce((o, k) => o?.[k], body)
    : body;
  const rows = topic.recordsPath === null ? [value] : value;
  if (!Array.isArray(rows)) throw Error("Unexpected data");
  return rows.slice(0, 20).map((row) =>
    topic.fields
      .map((f) => {
        if (
          !row ||
          !Object.hasOwn(row, f) ||
          !["number", "boolean", "string"].includes(typeof row[f])
        )
          throw Error("Expected a public field");
        return String(row[f]).slice(0, 500);
      })
      .join(" · "),
  );
}
export function formatAnswer(topic, body) {
  if (topic.answer) return topic.answer;
  const rows = rowsFor(topic, body);
  return rows.length
    ? rows.join("\n") + "."
    : "There are no matching public records.";
}
export async function readPublic(url) {
  const r = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!r.ok) throw Error("Source unavailable");
  const reader = r.body.getReader(),
    chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 262144) throw Error("Source too large");
      chunks.push(value);
    }
    return JSON.parse(await new Blob(chunks).text());
  } finally {
    await reader.cancel();
  }
}
