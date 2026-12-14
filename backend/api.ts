import type { FastifyInstance } from "fastify";
import { protect } from "./extensions.ts";
import { AccessError } from "./store.ts";
import type { Options } from "./types.ts";
import { tones, personas } from "../core/profile.js";

const id = { type: "string", pattern: "^[a-z][a-z0-9-]{0,39}$" };
function object(
  properties: Record<string, unknown>,
  required = Object.keys(properties),
) {
  return { type: "object", properties, required, additionalProperties: false };
}
const text = (maxLength: number) => ({
  type: "string",
  minLength: 1,
  maxLength,
});
const project = object({ id });
const member = object({ id, target: id });
const profile = object(
  {
    name: text(60),
    tone: { type: "string", enum: tones },
    persona: { type: "string", enum: personas },
    seed: { type: "integer", minimum: 0, maximum: 65535 },
    lead: { type: "string", maxLength: 100 },
    subject: text(120),
    body: text(1500),
  },
  [],
);
const security = [{ account: [] }];
type Project = { Params: { id: string } };
type Member = { Params: { id: string; target: string } };

export function registerApi(
  server: FastifyInstance,
  { store, base, model, dailyLimit = 100 }: Options,
) {
  server.get<Project>(
    "/service/widget/:id",
    { schema: { params: project } },
    async (request) => {
      const value = await store.publicProject(base, request.params.id);
      if (!value) throw new AccessError(404, "Project not found");
      return value;
    },
  );
  let active = 0,
    minute = 0,
    requests = 0;
  server.post<{ Body: { project: string; question: string } }>(
    "/service/classify",
    {
      schema: { body: object({ project: id, question: text(400) }) },
    },
    async (request) => {
      if (!model) throw new AccessError(503, "Model disabled");
      const { project: id, question } = request.body;
      const value = await store.publicProject(base, id);
      if (!value || !question.trim() || question.length > 400)
        throw new AccessError(400, "Invalid question");
      const now = Math.floor(Date.now() / 60000),
        day = new Date().toISOString().slice(0, 10);
      if (now !== minute) {
        minute = now;
        requests = 0;
      }
      const limited = new AccessError(429, "Installation limit reached");
      if (active >= 2 || requests >= 12) throw limited;
      active++;
      requests++;
      try {
        if (!(await store.reserve(day, id, dailyLimit))) throw limited;
        const titles = value.topics.map((topic) => topic.title);
        const result = await model(question, [...titles]).catch(() => {
          throw new AccessError(502, "Model unavailable");
        });
        if (
          !result ||
          (result.title !== null && !titles.includes(result.title)) ||
          ![result.input, result.output].every(
            (n) => Number.isSafeInteger(n) && n >= 0,
          )
        )
          throw new AccessError(502, "Invalid model response");
        await store.tokens(day, id, result.input, result.output);
        return { title: result.title };
      } finally {
        active--;
      }
    },
  );

  server.register(
    async (scope) => {
      const { account } = protect(scope, store);
      scope.get("/accounts", { schema: { security } }, async (request) => ({
        accounts: await store.accounts(account(request)),
      }));
      scope.get("/projects", { schema: { security } }, async (request) => {
        const user = account(request);
        return {
          account: { id: user, admin: await store.admin(user) },
          projects: await store.list(user),
          sources: Object.keys(base),
          usage: await store.usage(user),
        };
      });
      scope.post<{ Body: { id: string; name: string; source: string } }>(
        "/projects",
        {
          schema: {
            security,
            body: object({ id, name: text(60), source: id }),
            response: { 201: object({ created: { type: "boolean" } }) },
          },
        },
        async (request, reply) => {
          await store.create(account(request), request.body, base);
          return reply.code(201).send({ created: true });
        },
      );
      scope.put<Project>(
        "/projects/:id",
        { schema: { security, params: project, body: profile } },
        async (request) => {
          await store.save(account(request), request.params.id, request.body);
          return { saved: true };
        },
      );
      const path = "/projects/:id/members";
      scope.get<Project>(
        path,
        { schema: { security, params: project } },
        async (request) => ({
          members: await store.members(account(request), request.params.id),
        }),
      );
      scope.put<Member & { Body: { role: "viewer" | "editor" } }>(
        path + "/:target",
        {
          schema: {
            security,
            params: member,
            body: object({
              role: { type: "string", enum: ["viewer", "editor"] },
            }),
          },
        },
        async (request) => {
          const { id, target } = request.params;
          await store.share(account(request), id, target, request.body.role);
          return { saved: true };
        },
      );
      scope.delete<Member>(
        path + "/:target",
        { schema: { security, params: member } },
        async (request) => {
          const { id, target } = request.params;
          await store.share(account(request), id, target, null);
          return { removed: true };
        },
      );
    },
    { prefix: "/service" },
  );
}
