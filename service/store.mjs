import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { baseProfile, profile } from "../site/profile.js";
import { projectId } from "../src/projects.mjs";
import { canShare, canEdit } from "../site/roles.js";
export class AccessError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const hash = (s) => createHash("sha256").update(s).digest("hex");
export function openStore(file) {
  if (file !== ":memory:")
    mkdirSync(path.dirname(file), { mode: 0o700, recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, digest TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), source TEXT NOT NULL, name TEXT NOT NULL, profile TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS usage(day TEXT NOT NULL, project TEXT NOT NULL, calls INTEGER DEFAULT 0, input INTEGER DEFAULT 0, output INTEGER DEFAULT 0, PRIMARY KEY(day,project));
    CREATE TABLE IF NOT EXISTS admins(user TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS members(project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL CHECK(role IN ('viewer','editor')), PRIMARY KEY(project,user));
    CREATE INDEX IF NOT EXISTS members_by_user ON members(user,project);
    CREATE INDEX IF NOT EXISTS projects_by_owner ON projects(owner);`);
  const query = `SELECT p.*, CASE WHEN EXISTS(SELECT 1 FROM admins WHERE user=$user) THEN 'admin' WHEN p.owner=$user THEN 'owner' ELSE m.role END AS access
    FROM projects p LEFT JOIN members m ON m.project=p.id AND m.user=$user`;
  const exists = (id) =>
    typeof id === "string" &&
    projectId.test(id) &&
    !!db.prepare("SELECT 1 FROM users WHERE id=?").get(id);
  const admin = (user) =>
    !!db.prepare("SELECT 1 FROM admins WHERE user=?").get(user);
  function allowed(user, id, check) {
    const row = db
      .prepare(
        "SELECT * FROM (" + query + ") WHERE id=$id AND access IS NOT NULL",
      )
      .get({ user, id });
    if (!row) throw new AccessError(404, "Project not found");
    if (!check(row.access))
      throw new AccessError(403, "Your role does not allow this action");
    return row;
  }
  function change(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      fn();
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  return {
    db,
    admin,
    setAdmin(id, enable) {
      if (!exists(id) || typeof enable !== "boolean")
        throw Error("Unknown user or role");
      if (enable) db.prepare("INSERT OR IGNORE INTO admins VALUES(?)").run(id);
      else db.prepare("DELETE FROM admins WHERE user=?").run(id);
    },
    addUser(id) {
      if (!projectId.test(id)) throw Error("Invalid user ID");
      const token = randomBytes(32).toString("base64url");
      db.prepare("INSERT INTO users VALUES(?,?)").run(id, hash(token));
      return token;
    },
    user(token) {
      return (
        token &&
        db.prepare("SELECT id FROM users WHERE digest=?").get(hash(token))?.id
      );
    },
    list(user) {
      return db
        .prepare(
          "SELECT * FROM (" + query + ") WHERE access IS NOT NULL ORDER BY id",
        )
        .all({ user })
        .map((r) => ({ ...r, profile: JSON.parse(r.profile) }));
    },
    accounts(user) {
      if (!admin(user))
        throw new AccessError(403, "Administrator access required");
      return db
        .prepare(
          "SELECT u.id, EXISTS(SELECT 1 FROM admins a WHERE a.user=u.id) AS admin, (SELECT count(*) FROM projects p WHERE p.owner=u.id) AS owned FROM users u ORDER BY u.id",
        )
        .all();
    },
    members(user, id) {
      allowed(user, id, canShare);
      return db
        .prepare("SELECT user,role FROM members WHERE project=? ORDER BY user")
        .all(id);
    },
    share(user, id, target, role) {
      change(() => {
        const row = allowed(user, id, canShare);
        if (
          !exists(target) ||
          target === row.owner ||
          (role !== null && admin(target))
        )
          throw new AccessError(400, "Choose an existing project collaborator");
        if (role === null)
          db.prepare("DELETE FROM members WHERE project=? AND user=?").run(
            id,
            target,
          );
        else if (role === "viewer" || role === "editor")
          db.prepare(
            "INSERT INTO members VALUES(?,?,?) ON CONFLICT(project,user) DO UPDATE SET role=excluded.role",
          ).run(id, target, role);
        else throw new AccessError(400, "Choose read only or read and write");
      });
    },
    create(user, { id, name, source, ...extra }, catalog) {
      if (
        Object.keys(extra).length ||
        typeof id !== "string" ||
        !projectId.test(id) ||
        typeof name !== "string" ||
        !name.trim() ||
        name.length > 60 ||
        !Object.hasOwn(catalog, source) ||
        Object.hasOwn(catalog, id)
      )
        throw Error("Invalid project");
      db.prepare("INSERT INTO projects VALUES(?,?,?,?,?)").run(
        id,
        user,
        source,
        name.trim(),
        JSON.stringify(baseProfile()),
      );
    },
    save(user, id, value) {
      change(() => {
        allowed(user, id, canEdit);
        db.prepare("UPDATE projects SET profile=? WHERE id=?").run(
          JSON.stringify(profile(value)),
          id,
        );
      });
    },
    publicProject(base, id) {
      if (typeof id !== "string" || !projectId.test(id)) return null;
      if (Object.hasOwn(base, id)) return base[id];
      const r = db
        .prepare("SELECT name,source,profile FROM projects WHERE id=?")
        .get(id);
      if (!r || !Object.hasOwn(base, r.source)) return null;
      const { name, tone, persona, seed, lead } = JSON.parse(r.profile);
      return {
        ...base[r.source],
        id,
        name: r.name,
        profile: { name, tone, persona, seed, lead },
      };
    },
    reserve(day, id, limit) {
      const result = db
        .prepare(
          `INSERT INTO usage(day,project,calls) SELECT ?,?,1 WHERE (SELECT coalesce(sum(calls),0) FROM usage WHERE day=?) < ? ON CONFLICT(day,project) DO UPDATE SET calls=calls+1`,
        )
        .run(day, id, day, limit);
      return !!result.changes;
    },
    tokens(day, id, input, output) {
      db.prepare(
        "UPDATE usage SET input=input+?,output=output+? WHERE day=? AND project=?",
      ).run(input, output, day, id);
    },
    usage(user) {
      return db
        .prepare(
          "SELECT u.* FROM usage u WHERE EXISTS(SELECT 1 FROM admins WHERE user=$user) OR u.project IN (SELECT id FROM (" +
            query +
            ") WHERE access IS NOT NULL) ORDER BY u.day DESC,u.project LIMIT 100",
        )
        .all({ user });
    },
    mailProfile(id) {
      const r = db.prepare("SELECT profile FROM projects WHERE id=?").get(id);
      return r ? JSON.parse(r.profile) : baseProfile();
    },
  };
}
