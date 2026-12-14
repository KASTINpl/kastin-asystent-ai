import { pickTopic, readPublic } from "./answers.js";

export async function connectChat(id) {
  const [project, runtime] = await Promise.all([
    readPublic("/service/widget/" + encodeURIComponent(id)),
    readPublic("/runtime.json"),
  ]);
  return {
    project,
    model: runtime.model === true,
    async classify(text, consent) {
      if (!runtime.model || !consent) return pickTopic(project, text);
      const response = await fetch("/service/classify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        redirect: "error",
        body: JSON.stringify({ project: id, question: text }),
        signal: AbortSignal.timeout(32000),
      });
      if (!response.ok) throw Error("Model unavailable");
      const { title } = await response.json();
      return project.topics.find((t) => t.title === title);
    },
  };
}
