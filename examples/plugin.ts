import type { EnginePlugin } from "../backend/extensions.ts";

export default {
  apiVersion: 1,
  id: "opening-hours",
  async routes(server, context) {
    server.get<{ Params: { id: string } }>("/projects/:id", async (request) => {
      const project = await context.project(request, request.params.id);
      return { id: project.id, access: project.access };
    });
  },
  async classify(question, titles) {
    const title = /open|hours/i.test(question)
      ? titles.find((t) => t === "Opening hours")
      : null;
    return { title: title ?? null, input: 0, output: 0 };
  },
} satisfies EnginePlugin;
