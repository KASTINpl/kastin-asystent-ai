import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { baseProfile, profile } from "../site/profile.js";
import { projectId } from "../src/projects.mjs";
const hash = (s) => createHash("sha256").update(s).digest("hex");
export function openStore(file) {
  if (file !== ":memory:")
    mkdirSync(path.dirname(file), { mode: 0o700, recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, digest TEXT NOT NULL UNIQUE);
    CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), source TEXT NOT NULL, name TEXT NOT NULL, profile TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS usage(day TEXT NOT NULL, project TEXT NOT NULL, calls INTEGER DEFAULT 0, input INTEGER DEFAULT 0, output INTEGER DEFAULT 0, PRIMARY KEY(day,project));`);
  function owned(user, id) {
    return db
      .prepare("SELECT * FROM projects WHERE id=? AND owner=?")
      .get(id, user);
  }
  return {
    db,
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
    list(owner) {
      return db
        .prepare(
          "SELECT id,name,source,profile FROM projects WHERE owner=? ORDER BY id",
        )
        .all(owner)
        .map((r) => ({ ...r, profile: JSON.parse(r.profile) }));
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
      if (!owned(user, id)) throw Error("Unknown project");
      const p = profile(value);
      db.prepare("UPDATE projects SET profile=? WHERE id=? AND owner=?").run(
        JSON.stringify(p),
        id,
        user,
      );
    },
    publicCatalog(base) {
      const result = { ...base };
      for (const r of db
        .prepare("SELECT id,name,source,profile FROM projects")
        .all()) {
        if (!Object.hasOwn(base, r.source)) continue;
        const { name, tone, persona, seed, lead } = JSON.parse(r.profile);
        result[r.id] = {
          ...base[r.source],
          id: r.id,
          name: r.name,
          profile: { name, tone, persona, seed, lead },
        };
      }
      return result;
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
          "SELECT u.day,p.id AS project,u.calls,u.input,u.output FROM usage u JOIN projects p ON u.project=p.id WHERE p.owner=? ORDER BY u.day DESC LIMIT 100",
        )
        .all(user);
    },
    mailProfile(id) {
      const r = db.prepare("SELECT profile FROM projects WHERE id=?").get(id);
      return r ? JSON.parse(r.profile) : baseProfile();
    },
  };
}
