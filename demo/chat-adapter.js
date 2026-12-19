import { readPublic } from "./answers.js";

const questions = {
  studio: [
    ["How much is a wheel lesson?", "Saturday classes"],
    ["Can I get my money back?", "Cancellation policy"],
    ["What services do you offer?", "Services"],
  ],
  garden: [["Can you teach me to repot a plant?", "Services"]],
  workshop: [["Can you fix my bike?", "Services"]],
};

export async function connectChat(id) {
  const catalog = await readPublic("/projects.json");
  if (!Object.hasOwn(catalog, id)) throw Error("Unknown project");
  const project = catalog[id];
  const pairs = [
    ...questions[id],
    ["What time can I drop by?", "Opening hours"],
    ["Where are you located?", "Location"],
  ];
  return {
    project,
    questions: pairs.map(([question]) => question),
    classify(text) {
      const match = pairs.find(([q]) => q.toLowerCase() === text.toLowerCase());
      if (match) return project.topics.find((t) => t.title === match[1]);
    },
  };
}
