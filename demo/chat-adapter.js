import { pickTopic, readPublic } from "./answers.js";

const examples = {
  studio: [
    ["How much is a wheel lesson?", "Saturday classes"],
    ["Can I get my money back?", "Cancellation policy"],
    ["What time can I drop by?", "Opening hours"],
  ],
  garden: [["Can you teach me to repot a plant?", "Services"]],
  workshop: [["Can you fix my bike?", "Services"]],
};

export async function connectChat(id) {
  const catalog = await readPublic("/projects.json");
  if (!Object.hasOwn(catalog, id)) throw Error("Unknown project");
  const project = catalog[id];
  const questions = examples[id] || [];
  return {
    project,
    suggestions: questions.map(([question]) => question),
    classify(text) {
      const match = questions.find(
        ([q]) => q.toLowerCase() === text.toLowerCase(),
      );
      return match
        ? project.topics.find((t) => t.title === match[1])
        : pickTopic(project, text);
    },
  };
}
