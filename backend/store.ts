import type { Database, Query } from "./database.ts";
import type { Catalog } from "./types.ts";
import { createHash, randomBytes } from "node:crypto";
import { baseProfile, profile } from "../core/profile.js";
import { projectId } from "../core/projects.mjs";
import { canShare, canEdit } from "../core/roles.js";
import { connect, sqlite } from "./database.ts";

type ProjectInput = { id: string; name: string; source: string };
type Project = ProjectInput & {
  owner: string;
  access: "admin" | "owner" | "viewer" | "editor";
  profile: string;
};
type Member = { user: string; role: "viewer" | "editor" };
type Usage = {
  day: string;
  project: string;
  calls: number;
  input: number | string;
  output: number | string;
};

export class AccessError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const validId = (id: unknown): id is string =>
  typeof id === "string" && projectId.test(id);
const visible = `SELECT p.*, CASE WHEN EXISTS(SELECT 1 FROM admins WHERE "user"=:actor)
  THEN 'admin' WHEN p.owner=:actor THEN 'owner' ELSE m.role END AS access
  FROM projects p LEFT JOIN members m ON m.project=p.id AND m."user"=:actor`;
const exists = async (q: Query, id: string) =>
  validId(id) && !!(await q("SELECT 1 FROM users WHERE id=:id", { id })).length;
const admin = async (q: Query, actor: string) =>
  !!(await q('SELECT 1 FROM admins WHERE "user"=:actor', { actor })).length;
async function allowed(
  q: Query,
  actor: string,
  id: string,
  check: (role: string) => boolean,
) {
  const [row] = await q<Project>(
    `SELECT * FROM (${visible}) AS access_list WHERE id=:id AND access IS NOT NULL`,
    { actor, id },
  );
  if (!row) throw new AccessError(404, "Project not found");
  if (!check(row.access))
    throw new AccessError(403, "Your role does not allow this action");
  return row;
}
export const openStore = (file: string) => repository(sqlite(file));
export const installationStore = async (env = process.env) =>
  repository(await connect(env));

export function repository({ run, close }: Database) {
  const change = <T>(fn: (q: Query) => Promise<T>) => run(fn, true);
  return {
    close,
    admin: (actor: string) => run((q) => admin(q, actor)),
    setAdmin: (id: string, enable: boolean) =>
      change(async (q) => {
        if (!(await exists(q, id)) || typeof enable !== "boolean")
          throw Error("Unknown user or role");
        await q(
          enable
            ? "INSERT INTO admins VALUES(:id) ON CONFLICT DO NOTHING"
            : 'DELETE FROM admins WHERE "user"=:id',
          { id },
        );
      }),
    addUser: (id: string) =>
      change(async (q) => {
        if (!validId(id)) throw Error("Invalid user ID");
        const token = randomBytes(32).toString("base64url");
        await q("INSERT INTO users VALUES(:id,:digest)", {
          id,
          digest: hash(token),
        });
        return token;
      }),
    user: (token: string) =>
      token &&
      run(
        async (q) =>
          (
            await q<{ id: string }>(
              "SELECT id FROM users WHERE digest=:digest",
              {
                digest: hash(token),
              },
            )
          )[0]?.id,
      ),
    list: (actor: string) =>
      run(async (q) =>
        (
          await q<Project>(
            `SELECT * FROM (${visible}) AS access_list WHERE access IS NOT NULL ORDER BY id`,
            { actor },
          )
        ).map((r) => ({ ...r, profile: JSON.parse(r.profile) })),
      ),
    accounts: (actor: string) =>
      run(async (q) => {
        if (!(await admin(q, actor)))
          throw new AccessError(403, "Administrator access required");
        const rows = await q<{
          id: string;
          admin: boolean;
          owned: string | number;
        }>(`SELECT u.id, EXISTS(SELECT 1 FROM admins a WHERE a."user"=u.id) AS admin,
        (SELECT count(*) FROM projects p WHERE p.owner=u.id) AS owned FROM users u ORDER BY u.id`);
        return rows.map((r) => ({
          id: r.id,
          admin: !!r.admin,
          owned: Number(r.owned),
        }));
      }),
    projectAccess: (actor: string, id: string) =>
      run(async (q) => {
        if (!validId(id)) throw new AccessError(404, "Project not found");
        const row = await allowed(q, actor, id, () => true);
        return { id: row.id, name: row.name, access: row.access };
      }),
    members: (actor: string, id: string) =>
      run(async (q) => {
        await allowed(q, actor, id, canShare);
        return q<Member>(
          'SELECT "user",role FROM members WHERE project=:id ORDER BY "user"',
          { id },
        );
      }),
    share: (
      actor: string,
      id: string,
      target: string,
      role: Member["role"] | null,
    ) =>
      change(async (q) => {
        const row = await allowed(q, actor, id, canShare);
        if (
          !(await exists(q, target)) ||
          target === row.owner ||
          (role !== null && (await admin(q, target)))
        )
          throw new AccessError(400, "Choose an existing project collaborator");
        if (role === null)
          await q('DELETE FROM members WHERE project=:id AND "user"=:target', {
            id,
            target,
          });
        else if (role === "viewer" || role === "editor")
          await q(
            'INSERT INTO members VALUES(:id,:target,:role) ON CONFLICT(project,"user") DO UPDATE SET role=excluded.role',
            { id, target, role },
          );
        else throw new AccessError(400, "Choose read only or read and write");
      }),
    create: (
      actor: string,
      { id, name, source, ...extra }: ProjectInput,
      catalog: Catalog,
    ) =>
      change(async (q) => {
        if (
          Object.keys(extra).length ||
          !validId(id) ||
          typeof name !== "string" ||
          !name.trim() ||
          name.length > 60 ||
          typeof source !== "string" ||
          !Object.hasOwn(catalog, source) ||
          Object.hasOwn(catalog, id)
        )
          throw new AccessError(400, "Invalid project");
        const rows = await q(
          "INSERT INTO projects VALUES(:id,:actor,:source,:name,:value) ON CONFLICT(id) DO NOTHING RETURNING id",
          {
            id,
            actor,
            source,
            name: name.trim(),
            value: JSON.stringify(baseProfile()),
          },
        );
        if (!rows.length)
          throw new AccessError(409, "Choose another project ID");
      }),
    save: (actor: string, id: string, value: unknown) =>
      change(async (q) => {
        await allowed(q, actor, id, canEdit);
        let settings;
        try {
          settings = profile(value);
        } catch {
          throw new AccessError(400, "Invalid project settings");
        }
        await q("UPDATE projects SET profile=:value WHERE id=:id", {
          id,
          value: JSON.stringify(settings),
        });
      }),
    async publicProject(base: Catalog, id: string) {
      if (!validId(id)) return null;
      if (Object.hasOwn(base, id)) return base[id];
      const [r] = await run((q) =>
        q<Pick<Project, "name" | "source" | "profile">>(
          "SELECT name,source,profile FROM projects WHERE id=:id",
          { id },
        ),
      );
      if (!r || !Object.hasOwn(base, r.source)) return null;
      const { name, tone, persona, seed, lead } = JSON.parse(r.profile);
      return {
        ...base[r.source],
        id,
        name: r.name,
        profile: { name, tone, persona, seed, lead },
      };
    },
    reserve: (day: string, id: string, limit: number) =>
      change(
        async (q) =>
          !!(
            await q(
              `INSERT INTO usage(day,project,calls)
      SELECT :day,:id,1 WHERE (SELECT coalesce(sum(calls),0) FROM usage WHERE day=:day) < :limit
      ON CONFLICT(day,project) DO UPDATE SET calls=usage.calls+1 RETURNING calls`,
              { day, id, limit },
            )
          ).length,
      ),
    tokens: (day: string, id: string, input: number, output: number) =>
      change((q) =>
        q(
          "UPDATE usage SET input=input+:input,output=output+:output WHERE day=:day AND project=:id",
          { day, id, input, output },
        ),
      ),
    usage: (actor: string) =>
      run(async (q) =>
        (
          await q<Usage>(
            `SELECT u.* FROM usage u WHERE EXISTS(SELECT 1 FROM admins WHERE "user"=:actor)
      OR u.project IN (SELECT id FROM (${visible}) AS access_list WHERE access IS NOT NULL) ORDER BY u.day DESC,u.project LIMIT 100`,
            { actor },
          )
        ).map((r) => ({
          ...r,
          input: Number(r.input),
          output: Number(r.output),
        })),
      ),
    mailProfile: (id: string) =>
      run(async (q) => {
        const [r] = await q<{ profile: string }>(
          "SELECT profile FROM projects WHERE id=:id",
          {
            id,
          },
        );
        return r ? JSON.parse(r.profile) : baseProfile();
      }),
    receipt: (id: string) =>
      run(
        async (q) =>
          (
            await q<{ state: string }>(
              "SELECT state FROM mail_receipts WHERE id=:id",
              { id },
            )
          )[0]?.state,
      ),
    claim: (id: string) =>
      change(
        async (q) =>
          !!(
            await q(
              "INSERT INTO mail_receipts VALUES(:id,'pending') ON CONFLICT DO NOTHING RETURNING id",
              { id },
            )
          ).length,
      ),
    delivered: (id: string) =>
      change((q) =>
        q("UPDATE mail_receipts SET state='sent' WHERE id=:id", { id }),
      ),
  };
}
